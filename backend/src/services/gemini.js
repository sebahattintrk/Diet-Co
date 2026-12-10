// backend/src/services/gemini.js
// Tüm Gemini çağrıları için ortak, zaman aşımı korumalı yardımcı.
// - Model adı tek yerden (GEMINI_MODEL / GEMINI_CHAT_MODEL) yönetilir.
// - Gemini 3.x için thinkingLevel=LOW (GEMINI_THINKING_LEVEL ile değiştirilebilir),
//   2.x için thinkingBudget=0 kullanılır. Düşünme token'ları maxOutputTokens'tan düştüğü için
//   düşünme açıkken çıktı bütçesine THINKING_HEADROOM eklenir (aksi halde JSON yarıda kesilir).
// - Yapılandırılmış çıktı için standart JSON Schema (responseJsonSchema) kullanılır.

const { GoogleGenAI, ThinkingLevel } = require('@google/genai');

const DEFAULT_MODEL = 'gemini-3.8-flash';
let client = null;

function isGeminiConfigured() {
  return Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim());
}

function getClient() {
  if (!isGeminiConfigured()) throw new Error('GEMINI_NOT_CONFIGURED');
  if (!client) client = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY.trim() });
  return client;
}

function modelFor(kind = 'default') {
  if (kind === 'chat' && process.env.GEMINI_CHAT_MODEL) return process.env.GEMINI_CHAT_MODEL.trim();
  return (process.env.GEMINI_MODEL || DEFAULT_MODEL).trim();
}

const THINKING_HEADROOM = 1024;

function thinkingLevelFromEnv() {
  const raw = String(process.env.GEMINI_THINKING_LEVEL || 'low').trim().toUpperCase();
  return ThinkingLevel[raw] || ThinkingLevel.LOW;
}

function thinkingConfigFor(model) {
  if (/^gemini-2\./.test(model)) return { thinkingBudget: 0 };
  return { thinkingLevel: thinkingLevelFromEnv() };
}

function extractText(response) {
  if (!response) return '';
  if (typeof response.text === 'string') return response.text;
  if (typeof response.text === 'function') return response.text();
  return response?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
}

function parseJsonLoose(rawText) {
  if (!rawText || typeof rawText !== 'string') return null;
  let cleaned = rawText.trim();
  const fence = cleaned.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (fence) cleaned = fence[1].trim();
  try {
    return JSON.parse(cleaned);
  } catch (_) {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1));
      } catch (__) {
        return null;
      }
    }
    return null;
  }
}

class GeminiError extends Error {
  constructor(code, message) {
    super(message || code);
    this.code = code;
  }
}

/**
 * @param {object} opts
 * @param {string|Array} opts.contents  prompt metni veya [{role, parts:[{text}]}]
 * @param {string} [opts.systemInstruction]
 * @param {object} [opts.schema]        JSON Schema → JSON yanıt
 * @param {number} [opts.timeoutMs]
 * @param {number} [opts.maxOutputTokens]
 * @param {string} [opts.kind]          'chat' | 'default'
 */
async function generate({ contents, systemInstruction, schema, timeoutMs = 20000, maxOutputTokens = 2048, kind = 'default' }) {
  const ai = getClient();
  const model = modelFor(kind);
  const controller = new AbortController();
  let timer;

  const thinkingConfig = thinkingConfigFor(model);
  const config = {
    maxOutputTokens: thinkingConfig.thinkingLevel ? maxOutputTokens + THINKING_HEADROOM : maxOutputTokens,
    thinkingConfig,
    abortSignal: controller.signal,
  };
  if (systemInstruction) config.systemInstruction = systemInstruction;
  if (schema) {
    config.responseMimeType = 'application/json';
    config.responseJsonSchema = schema;
  }

  const call = async (cfg) => ai.models.generateContent({ model, contents, config: cfg });

  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new GeminiError('AI_TIMEOUT', `Gemini ${timeoutMs}ms içinde yanıt vermedi`));
    }, timeoutMs);
  });

  try {
    let response;
    try {
      response = await Promise.race([call(config), timeout]);
    } catch (err) {
      // Model thinking yapılandırmasını desteklemiyorsa bir kez thinking olmadan dene
      const msg = String(err?.message || '');
      if (err?.code !== 'AI_TIMEOUT' && /thinking/i.test(msg)) {
        const { thinkingConfig: _omit, ...rest } = config;
        response = await Promise.race([call({ ...rest, maxOutputTokens }), timeout]);
      } else {
        throw err;
      }
    }

    const finishReason = response?.candidates?.[0]?.finishReason;
    if (finishReason === 'SAFETY' || finishReason === 'PROHIBITED_CONTENT') {
      throw new GeminiError('AI_BLOCKED', 'Yanıt güvenlik filtresine takıldı');
    }
    const text = extractText(response);
    if (!text) throw new GeminiError('AI_EMPTY', 'Boş yanıt');

    if (!schema) return { text: text.trim(), model };
    const json = parseJsonLoose(text);
    if (!json) throw new GeminiError('AI_INVALID_JSON', 'Geçersiz JSON yanıtı');
    return { json, text, model };
  } catch (err) {
    if (err instanceof GeminiError) throw err;
    const status = err?.status || err?.code;
    if (status === 429 || /429|RESOURCE_EXHAUSTED/i.test(String(err?.message))) {
      throw new GeminiError('AI_RATE_LIMITED', 'Gemini kota sınırı');
    }
    if (err?.name === 'AbortError') throw new GeminiError('AI_TIMEOUT', 'İstek iptal edildi');
    throw new GeminiError('AI_ERROR', String(err?.message || err).slice(0, 300));
  } finally {
    clearTimeout(timer);
  }
}

module.exports = {
  thinkingConfigFor,
  DEFAULT_MODEL,
  GeminiError,
  isGeminiConfigured,
  modelFor,
  generate,
  parseJsonLoose,
};

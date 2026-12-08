// backend/src/routes/chat.js
const express = require('express');
const router = express.Router();
const db = require('../db');
const { GoogleGenAI } = require('@google/genai');
const checkLimit = require('../middleware/checkLimit');

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

function resolveLang(req) {
  const raw =
    req.body?.language ||
    req.query?.lang ||
    req.headers['accept-language'] ||
    'tr';
  return String(raw).toLowerCase().startsWith('en') ? 'en' : 'tr';
}

// ============================================================================
// 1. ZAMAN VE TARİH YARDIMCISI (Gece 03:00 İstanbul Döngüsü)
// ============================================================================
function getIstanbulDateString() {
  const now = new Date();
  const istanbulTime = new Date(now.getTime() + 3 * 60 * 60 * 1000);
  if (istanbulTime.getUTCHours() < 3) {
    istanbulTime.setUTCDate(istanbulTime.getUTCDate() - 1);
  }
  return istanbulTime.toISOString().split('T')[0];
}

// ============================================================================
// 2. CANLI KİLO TAKİBİ ALGILAYICI (TR & EN)
// ============================================================================
async function checkAndApplyWeightUpdate(userMessage, userObj) {
  const norm = userMessage
    .replace(/İ/g, 'i')
    .replace(/I/g, 'ı')
    .toLowerCase()
    .replace(/ı/g, 'i')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .replace(/,/g, '.');

  const currentWeight = parseFloat(userObj.weight_kg || userObj.weight || 60);
  let newWeight = null;

  const directMatchTr = norm.match(
    /(?:guncel\s+kilom|kilom|agirligim)?\s*(\d{2,3}(?:\.\d+)?)\s*(?:kiloya\s+(?:dustum|ciktim|ulastim|geldim)|kilo\s+oldum|kiloyum|kg\s+oldum)/i
  );
  if (directMatchTr) {
    const val = parseFloat(directMatchTr[1]);
    if (val >= 30 && val <= 250) newWeight = val;
  }

  if (newWeight === null) {
    const directMatchEn = norm.match(
      /(?:my\s+(?:current\s+)?weight\s+is|i\s+weigh|down\s+to|up\s+to|reached|i\s+am\s+now)\s*(\d{2,3}(?:\.\d+)?)\s*(?:kg|kgs|kilograms)?\b/i
    );
    if (directMatchEn) {
      const val = parseFloat(directMatchEn[1]);
      if (val >= 30 && val <= 250) newWeight = val;
    }
  }

  if (newWeight === null) {
    const diffMatchTr = norm.match(
      /(\d+(?:\.\d+)?)\s*(?:kilo|kg)\s*(verdim|kaybettim|dustum|aldim|kazandim|ciktim)/i
    );
    if (diffMatchTr) {
      const diff = parseFloat(diffMatchTr[1]);
      const action = diffMatchTr[2];
      if (diff > 0 && diff <= 50) {
        if (['verdim', 'kaybettim', 'dustum'].includes(action)) {
          newWeight = Number((currentWeight - diff).toFixed(1));
        } else {
          newWeight = Number((currentWeight + diff).toFixed(1));
        }
      }
    }
  }

  if (newWeight === null) {
    const diffMatchEn = norm.match(
      /\b(lost|dropped|gained|put\s+on)\s+(\d+(?:\.\d+)?)\s*(?:kg|kgs|kilos|kilograms)\b/i
    );
    if (diffMatchEn) {
      const action = diffMatchEn[1];
      const diff = parseFloat(diffMatchEn[2]);
      if (diff > 0 && diff <= 50) {
        if (action.startsWith('lost') || action.startsWith('dropped')) {
          newWeight = Number((currentWeight - diff).toFixed(1));
        } else {
          newWeight = Number((currentWeight + diff).toFixed(1));
        }
      }
    }
  }

  if (newWeight !== null && newWeight >= 30 && newWeight <= 250) {
    try {
      const updateRes = await db.query(
        `UPDATE users SET weight_kg = $1 WHERE id = $2 RETURNING *`,
        [newWeight, userObj.id]
      );
      if (updateRes.rows.length > 0) {
        return updateRes.rows[0];
      }
    } catch (e) {
      console.error('Kilo güncelleme hatası:', e.message);
    }
  }
  return null;
}

// ============================================================================
// 3. GEMINI 3.8 FLASH STRUCTURED OUTPUT ŞEMASI
// ============================================================================
const CHAT_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    is_food_log: {
      type: 'BOOLEAN',
      description:
        'True if the user wants to log food or drink they consumed; false if asking a question, seeking advice, or updating weight.',
    },
    reply: {
      type: 'STRING',
      description:
        'Short, warm, and natural coaching/confirmation message strictly in the requested language.',
    },
    items: {
      type: 'ARRAY',
      description:
        'If is_food_log is true, each individual food/drink item with calculated macros in the requested language. Empty array [] if false.',
      items: {
        type: 'OBJECT',
        properties: {
          food_name: {
            type: 'STRING',
            description:
              'Single food name and portion in parentheses in the requested language. Never group with "/".',
          },
          calories: {
            type: 'NUMBER',
            description: 'Calculated calories (kcal).',
          },
          protein_g: {
            type: 'NUMBER',
            description: 'Calculated protein (g).',
          },
          carbs_g: {
            type: 'NUMBER',
            description: 'Calculated carbs (g).',
          },
          fats_g: {
            type: 'NUMBER',
            description: 'Calculated fats (g).',
          },
        },
        required: ['food_name', 'calories', 'protein_g', 'carbs_g', 'fats_g'],
      },
    },
  },
  required: ['is_food_log', 'reply', 'items'],
};

function parseStructuredAIResponse(rawText) {
  if (!rawText || typeof rawText !== 'string') return null;

  let cleaned = rawText.trim();
  const fenceMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (fenceMatch) {
    cleaned = fenceMatch[1].trim();
  }

  try {
    return JSON.parse(cleaned);
  } catch (_) {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start !== -1 && end !== -1 && end > start) {
      try {
        return JSON.parse(cleaned.substring(start, end + 1));
      } catch (__) {
        return null;
      }
    }
    return null;
  }
}

function sanitizeItems(rawItems) {
  if (!Array.isArray(rawItems)) return [];
  return rawItems
    .filter((it) => it && typeof it.food_name === 'string' && it.food_name.trim().length > 0)
    .map((it) => {
      let cleanName = it.food_name.trim();
      if (cleanName.includes('/')) {
        const parenMatch = cleanName.match(/(\([^)]+\))$/);
        const firstPart = cleanName.split('/')[0].trim();
        cleanName =
          parenMatch && !firstPart.includes('(') ? `${firstPart} ${parenMatch[1]}` : firstPart;
      }

      return {
        food_name: cleanName,
        calories: Math.max(0, Math.round(Number(it.calories) || 0)),
        protein_g: Math.max(0, Number((Number(it.protein_g) || 0).toFixed(1))),
        carbs_g: Math.max(0, Number((Number(it.carbs_g) || 0).toFixed(1))),
        fats_g: Math.max(0, Number((Number(it.fats_g) || 0).toFixed(1))),
      };
    });
}

function summarizeLoggedItems(items) {
  if (!items || items.length === 0) return null;
  return {
    food_name: items.map((i) => i.food_name).join(' + '),
    calories: Math.round(items.reduce((sum, i) => sum + i.calories, 0)),
    protein_g: Number(items.reduce((sum, i) => sum + i.protein_g, 0).toFixed(1)),
    carbs_g: Number(items.reduce((sum, i) => sum + i.carbs_g, 0).toFixed(1)),
    fats_g: Number(items.reduce((sum, i) => sum + i.fats_g, 0).toFixed(1)),
  };
}

function buildMacroSummary(items) {
  const total = summarizeLoggedItems(items);
  if (!total) return null;
  return {
    items,
    total: {
      calories: total.calories,
      protein_g: total.protein_g,
      carbs_g: total.carbs_g,
      fats_g: total.fats_g,
    },
  };
}

// ============================================================================
// 4. ANA CHAT ENDPOINT'İ (checkLimit + gemini-3.8-flash Hızlı Otomatik Analiz)
// ============================================================================
router.post('/', checkLimit, async (req, res) => {
  const message = req.body?.message;
  const targetUserId = Number(req.body?.userId || req.user?.id);
  const lang = resolveLang(req);

  if (!message || !message.trim()) {
    return res.status(400).json({
      error: lang === 'en' ? 'Message cannot be empty.' : 'Mesaj boş olamaz.',
    });
  }

  try {
    const userRes = await db.query('SELECT * FROM users WHERE id = $1 LIMIT 1', [targetUserId]);
    if (userRes.rows.length === 0) {
      return res.status(404).json({
        error: lang === 'en' ? 'User not found.' : 'Kullanıcı bulunamadı.',
      });
    }

    let u = userRes.rows[0];
    const displayName = u.name ? u.name.trim() : lang === 'en' ? 'Friend' : 'Dostum';
    const logDateStr = getIstanbulDateString();

    // 1. Canlı Kilo Güncellemesi Kontrolü
    const updatedUserFromWeight = await checkAndApplyWeightUpdate(message, u);
    if (updatedUserFromWeight) {
      u = updatedUserFromWeight;
    }

    let reply = '';
    let itemsToInsert = [];
    let loggedItem = null;
    let macroSummary = null;

    // 2. Doğrudan Gemini 3.8 Flash ile Otomatik Algılama ve Hesaplama
    try {
      const timeoutLimit = new Promise((_, reject) =>
        setTimeout(() => reject(new Error('AI_TIMEOUT_12S')), 12000)
      );

      const userProfileContext = [
        `Name: ${displayName}`,
        u.weight_kg ? `Weight: ${u.weight_kg} kg` : null,
        u.height_cm ? `Height: ${u.height_cm} cm` : null,
        u.goal ? `Goal: ${u.goal}` : null,
        u.calorie_target ? `Daily Calorie Target: ${u.calorie_target} kcal` : null,
        u.protein_target ? `Daily Protein Target: ${u.protein_target}g` : null,
      ]
        .filter(Boolean)
        .join(' | ');

      const prompt =
        lang === 'en'
          ? updatedUserFromWeight
            ? `You are DietCo, a professional nutrition and fitness coach.
LANGUAGE RULE: Respond strictly in natural, fluent ENGLISH.
Client Info: ${userProfileContext}
The client updated their weight and the new weight has been saved as ${u.weight_kg} kg.
Rules:
- Set is_food_log strictly to false and items to [].
- Congratulate the client on their updated weight (${u.weight_kg} kg) and give brief motivation in English.

Client Message: "${message}"`
            : `You are DietCo, a professional nutrition and fitness coach.
LANGUAGE RULE: Respond strictly in natural, fluent ENGLISH (both "reply" and every "food_name" in "items" must be in English).

Client Info: ${userProfileContext}

Tasks & Rules:
1. MEAL LOG DETECTION:
   - If the client states foods or drinks they ate/drank (e.g., "I ate", "I had", "drank", "log", "add", or listed food items), set "is_food_log": true.
   - If the client is only asking a question or seeking advice, set "is_food_log": false and "items": [].

2. AUTOMATIC NUTRITION & MACRO CALCULATION (when is_food_log is true):
   - Detect EVERY individual food and drink in the message and add each as a separate object in "items".
   - Auto-correct minor typos from context.
   - Account for cooking method and portion units (grams, ml, piece, slice, tablespoon, teaspoon, cup, bowl, serving, scoop) to calculate accurate calories (kcal), protein_g, carbs_g, and fats_g.
   - NEVER group food names with "/"; write the single food name in English with its portion in parentheses.

3. RESPONSE ("reply") FORMAT:
   - For meal logs, do not ask for confirmation; write a short, friendly confirmation note in English (do not repeat long macro lists in "reply" since the UI renders a macro card).
   - For questions/chat, give a concise, science-backed, motivating answer in English (max 3-4 sentences).

Client Message: "${message}"`
          : updatedUserFromWeight
          ? `Sen DietCo profesyonel beslenme ve fitness koçusun.
DİL KURALI: Yanıtını kesinlikle akıcı TÜRKÇE ver.
Danışan Bilgileri: ${userProfileContext}
Danışan kilosunu güncelledi ve yeni kilosu veritabanına ${u.weight_kg} kg olarak işlendi.
Kurallar:
- is_food_log kesinlikle false, items kesinlikle [] olsun.
- Danışanı yeni kilosu (${u.weight_kg} kg) için tebrik et ve kısa motivasyon ver.

Danışan Mesajı: "${message}"`
          : `Sen DietCo profesyonel beslenme ve fitness koçusun.
DİL KURALI: Yanıtını ("reply") ve "items" içindeki tüm "food_name" alanlarını kesinlikle TÜRKÇE üret.
Danışan Bilgileri: ${userProfileContext}

Görev ve Kurallar:
1. ÖĞÜN KAYDI ALGILAMA:
   - Danışan yediği veya içtiği besinleri belirtiyorsa (örneğin "yedim", "içtim", "tükettim", "kaydet", "ekle" veya öğün listesi yazdıysa) "is_food_log": true yap.
   - Danışan sadece bilgi soruyorsa veya tavsiye istiyorsa "is_food_log": false ve "items": [] yap.

2. OTOMATİK BESİN VE MAKRO HESAPLAMA (is_food_log true ise):
   - Mesajdaki HER BİR yiyecek ve içeceği kendi başına tespit edip "items" dizisine ayrı ayrı ekle; hiçbirini atlama.
   - Olası klavye/yazım hatalarını bağlamdan otomatik düzelt.
   - Pişirme yöntemini ve Türk mutfağı porsiyon/ölçü birimlerini (gram, ml, adet, dilim, yemek kaşığı, tatlı kaşığı, su bardağı, çay bardağı, kase, porsiyon, kepçe, ölçek) dikkate alarak kalori (kcal), protein (g), karbonhidrat (g) ve yağ (g) değerlerini hassasça hesapla.
   - Besin isimlerini ASLA "/" işaretiyle gruplama; kullanıcının yazdığı tekil besin adını ve miktarını parantez içinde yaz.

3. YANIT ("reply") FORMATI:
   - Öğün kaydında onay sorma, doğrudan kaydettiğini belirten kısa ve samimi bir not yaz (değerler arayüzde ayrıca görsel kartta gösterileceği için "reply" içinde uzun makro satırları tekrarına gerek yok).
   - Soru/sohbet mesajlarında kısa, bilimsel ve motive edici yanıt ver (en fazla 3-4 cümle).

Danışan Mesajı: "${message}"`;

      const aiCall = ai.models.generateContent({
        model: 'gemini-3.8-flash',
        contents: prompt,
        config: {
          temperature: 0.2,
          maxOutputTokens: 600,
          thinkingConfig: { thinkingBudget: 0 },
          responseMimeType: 'application/json',
          responseSchema: CHAT_RESPONSE_SCHEMA,
        },
      });

      const response = await Promise.race([aiCall, timeoutLimit]);

      let rawText = '';
      if (response && response.text) {
        rawText = typeof response.text === 'function' ? response.text() : response.text;
      } else if (response?.candidates?.[0]?.content?.parts?.[0]?.text) {
        rawText = response.candidates[0].content.parts[0].text;
      }

      const parsed = parseStructuredAIResponse(rawText);
      if (!parsed || typeof parsed.reply !== 'string') {
        throw new Error('INVALID_STRUCTURED_JSON');
      }

      reply = parsed.reply.trim();

      if (!updatedUserFromWeight && parsed.is_food_log === true) {
        itemsToInsert = sanitizeItems(parsed.items);
        loggedItem = summarizeLoggedItems(itemsToInsert);
        macroSummary = buildMacroSummary(itemsToInsert);
      }
    } catch (err) {
      console.error('⚠️ Gemini Flash Hatası:', err.message);

      if (updatedUserFromWeight) {
        reply =
          lang === 'en'
            ? `Awesome ${displayName}! I've updated your current weight to ${u.weight_kg} kg in your profile. Keep up the great progress! 💪`
            : `Harika ${displayName}! Güncel kilonu ${u.weight_kg} kg olarak profiline işledim. Hedefine adım adım ilerliyorsun! 💪`;
      } else {
        reply =
          lang === 'en'
            ? `The AI service is experiencing brief high traffic right now, ${displayName}. Please resend your message in a few seconds and I'll calculate and log it right away.`
            : `Şu an yapay zeka servisinde kısa bir yoğunluk yaşanıyor ${displayName}. Lütfen birkaç saniye içinde mesajını tekrar gönder, hemen hesaplayıp kaydedeyim.`;
      }
    }

    // 3. Veritabanına Paralel Çoklu Öğün Kaydı + Sohbet Geçmişi Kaydı
    const dbTasks = [];

    if (itemsToInsert.length > 0) {
      for (const item of itemsToInsert) {
        dbTasks.push(
          db
            .query(
              `INSERT INTO food_logs (
                user_id, food_name, calories, protein_g, carbs_g, fats_g, log_date, created_at
              )
              VALUES ($1, $2, $3, $4, $5, $6, $7::date, NOW())`,
              [
                targetUserId,
                item.food_name || (lang === 'en' ? 'Meal' : 'Öğün'),
                Math.round(item.calories || 0),
                parseFloat(item.protein_g || 0),
                parseFloat(item.carbs_g || 0),
                parseFloat(item.fats_g || 0),
                logDateStr,
              ]
            )
            .catch((dbErr) => {
              console.error(`🚨 [food_logs INSERT Hatası]:`, dbErr.message);
            })
        );
      }
    }

    dbTasks.push(
      db
        .query(
          `INSERT INTO chat_messages (user_id, message, sender, created_at)
           VALUES ($1, $2, 'user', NOW()), ($1, $3, 'model', NOW())`,
          [targetUserId, message.trim(), reply]
        )
        .catch(() => {})
    );

    await Promise.all(dbTasks);

    // 4. Frontend Yanıtı
    return res.status(200).json({
      reply,
      loggedItem,
      macroSummary,
      user: u,
      remainingQuestions: req.remainingQuestions,
      isPro: req.userIsPro,
    });
  } catch (fatalError) {
    console.error('Fatal Chat Error:', fatalError);
    return res.status(500).json({
      error: lang === 'en' ? 'Server error occurred.' : 'Sunucu hatası oluştu.',
    });
  }
});

module.exports = router;
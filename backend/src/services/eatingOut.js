// Premium feature: Dışarıda Ne Yiyeyim?
//
// Given a venue type (döner, kebap, kahvaltı, market, fast food, ev yemeği) and
// the user's REMAINING macros for the day, returns a single concrete order with
// portion guidance.
//
// Output framing: this is *guidance*, not a precise calorie calculator. We say
// "yaklaşık" everywhere because restaurant portions vary.

const { generate, isGeminiConfigured } = require('./gemini');
const { buildSafetyProfile, buildSafetyPromptBlock, findMealViolations } = require('./healthFilter');

const TIMEOUT_MS = 16_000;

const VENUES = {
  doner:       'Dönerci (et döner, tavuk döner, lavaş, dürüm, pilav-tavuk)',
  kebap:       'Kebapçı (adana, urfa, beyti, kuzu şiş, lahmacun, pide, salatalar)',
  ev_yemegi:   'Ev yemeği lokantası (kuru fasulye, tavuklu nohut, izgara köfte, sebze yemeği, mercimek)',
  market:      'Market (hazır ürünler: ton balığı, süzme yoğurt, kıymalı dürüm, salata kase)',
  kahvalti:    'Kahvaltıcı (serpme kahvaltı, peynir, zeytin, omlet, menemen, simit)',
  fast_food:   'Fast food (burger, tavuk wrap, sandviç, McDonald\'s/Burger King benzeri)',
};

const REC_SCHEMA = {
  type: 'object',
  properties: {
    headline:        { type: 'string' }, // 1-line decision
    order_items:     { type: 'array', items: { type: 'string' } },
    estimated_kcal:  { type: 'integer' },
    estimated_protein_g: { type: 'integer' },
    advice:          { type: 'string' },
    avoid:           { type: 'string' },
  },
  required: ['headline', 'order_items', 'estimated_kcal', 'estimated_protein_g', 'advice'],
};

async function recommendEatingOut({ user, venue, remainingCal, remainingProtein, language = 'tr' }) {
  if (!VENUES[venue]) {
    return { error: 'invalid_venue' };
  }
  if (!isGeminiConfigured()) {
    return { error: 'ai_offline' };
  }

  const profile = buildSafetyProfile(user);
  const isEn = String(language).toLowerCase().startsWith('en');
  let feedback = '';

  // Öneri sağlık/alerji kısıtını ihlal ederse bir kez daha, ihlal edilen terimlerle denenir.
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const { json: parsed } = await generate({
        contents: buildPrompt(user, venue, remainingCal, remainingProtein, language, profile) + feedback,
        schema: REC_SCHEMA,
        timeoutMs: attempt === 0 ? TIMEOUT_MS : 10_000,
        maxOutputTokens: 700,
      });
      const result = {
        venue,
        headline:            String(parsed.headline || '').trim().slice(0, 120),
        order_items:         Array.isArray(parsed.order_items)
                                ? parsed.order_items.slice(0, 6).map(String)
                                : [],
        estimated_kcal:      clampInt(parsed.estimated_kcal, 50, 2000),
        estimated_protein_g: clampInt(parsed.estimated_protein_g, 0, 150),
        advice:              String(parsed.advice || '').trim().slice(0, 220),
        avoid:               parsed.avoid ? String(parsed.avoid).trim().slice(0, 180) : null,
      };
      // "avoid" alanı yasaklı besinleri ANMAK için kullanılabilir; doğrulamaya dahil edilmez.
      const violations = findMealViolations(
        { name: result.headline, description: result.advice, ingredients: result.order_items },
        profile
      );
      if (violations.length === 0) return result;
      const terms = [...new Set(violations.map((v) => v.term))].join(', ');
      console.warn('[eatingOut] öneri güvenlik kontrolünden geçemedi →', terms);
      feedback = isEn
        ? `\n\nYour previous suggestion contained forbidden items (${terms}). Suggest a different order without them.`
        : `\n\nÖnceki önerin yasaklı içerik barındırıyordu (${terms}). Bunları içermeyen farklı bir sipariş öner.`;
    } catch (err) {
      if (err?.code === 'AI_RATE_LIMITED') return { error: 'rate_limited' };
      console.warn('[eatingOut] failed:', err.code || err.message);
      return { error: 'ai_error' };
    }
  }
  return { error: 'no_safe_option' };
}

function buildPrompt(user, venueKey, remainingCal, remainingProtein, language, profile) {
  const venueDesc = VENUES[venueKey];
  const safety = buildSafetyPromptBlock(profile, language);
  const isEn = String(language).toLowerCase().startsWith('en');

  if (isEn) {
    return [
      'You are the "What should I eat out?" engine of the DietCo app. The user is about to order; give ONE concrete order. Write all text in fluent ENGLISH.',
      '',
      safety,
      '',
      `VENUE TYPE: ${venueDesc}`,
      `Goal: ${user.goal} | Remaining today: ~${remainingCal} kcal, ~${remainingProtein} g protein`,
      '',
      'RULES:',
      '- ONE order; list its parts in order_items. Use real Turkish menu items.',
      '- estimated_kcal/protein are approximate. Do not exceed the remaining calorie budget; prioritise protein if it is low.',
      '- headline: one-line decision. advice: 1-2 sentences. avoid: optional, what to skip.',
      '- Never include anything forbidden by the safety constraints above.',
    ].join('\n');
  }
  return [
    'Sen DietCo uygulamasının "Dışarıda Ne Yiyeyim?" motorusun. Kullanıcı şu an dışarıda yemek seçecek; ona TEK bir sipariş önerisi vereceksin. Tüm metinleri akıcı TÜRKÇE yaz.',
    '',
    safety,
    '',
    `MEKAN TÜRÜ: ${venueDesc}`,
    `Hedef: ${user.goal} | Bugünün kalanı: ~${remainingCal} kcal, ~${remainingProtein} g protein`,
    '',
    'KURALLAR:',
    '- TEK bir sipariş öner; order_items dizisinde sıralı maddeler olarak ver. Gerçek menü ürünleri kullan.',
    '- estimated_kcal/protein yaklaşıktır. Kalori bütçesini aşma; protein düşükse bir protein kaynağını öne çıkar.',
    '- headline: tek satır karar. advice: 1-2 cümle. avoid: opsiyonel, nelerden kaçınmalı.',
    '- Yukarıdaki güvenlik kısıtlarında yasaklanan hiçbir şeyi önerme.',
  ].join('\n');
}

function clampInt(v, lo, hi) {
  const n = Math.round(Number(v) || 0);
  return Math.max(lo, Math.min(hi, n));
}

module.exports = { recommendEatingOut, VENUES };

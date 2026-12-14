// backend/src/services/mealGenerator.js
// Günlük 4 öğünlük plan üretimi.
// 1) Gemini ile, kullanıcının sağlık/alerji/sevmediği besin kısıtları prompt'a eklenerek üretilir.
// 2) Üretilen HER öğün healthFilter ile doğrulanır; ihlal eden öğün güvenli yedekle değiştirilir.
// 3) AI yoksa / başarısızsa yedek havuzdan, kullanıcıya göre filtrelenmiş öğünler seçilir.

const { buildSafetyProfile, buildSafetyPromptBlock, findMealViolations } = require('./healthFilter');
const { generate, isGeminiConfigured } = require('./gemini');
const { bodyProfileText } = require('./bodyMetrics');

const SLOTS = ['breakfast', 'lunch', 'dinner', 'snack'];
const SLOT_SHARE = { breakfast: 0.25, lunch: 0.32, dinner: 0.33, snack: 0.1 };

const GOAL_TR = {
  fat_loss: 'yağ kaybı',
  weight_loss: 'kilo verme',
  muscle_gain: 'kas kazanımı',
  weight_gain: 'kilo alma',
  maintain: 'kiloyu koruma',
  recomp: 'vücut yenileme',
};
const GOAL_EN = {
  fat_loss: 'fat loss',
  weight_loss: 'weight loss',
  muscle_gain: 'muscle gain',
  weight_gain: 'weight gain',
  maintain: 'weight maintenance',
  recomp: 'body recomposition',
};

const MEAL_JSON_SCHEMA = {
  type: 'object',
  properties: {
    meals: {
      type: 'array',
      minItems: 4,
      maxItems: 4,
      items: {
        type: 'object',
        properties: {
          slot: { type: 'string', enum: SLOTS },
          name: { type: 'string' },
          description: { type: 'string' },
          calories: { type: 'integer' },
          protein_g: { type: 'number' },
          carbs_g: { type: 'number' },
          fats_g: { type: 'number' },
          serving_size_g: { type: 'integer' },
          prep_time_min: { type: 'integer' },
          ingredients: { type: 'array', items: { type: 'string' } },
          rationale: { type: 'string' },
          tags: { type: 'array', items: { type: 'string' } },
        },
        required: ['slot', 'name', 'description', 'calories', 'protein_g', 'carbs_g', 'fats_g', 'serving_size_g', 'prep_time_min', 'ingredients', 'rationale'],
      },
    },
  },
  required: ['meals'],
};

// ---------------------------------------------------------------------------
// Yedek öğün havuzu (her slot için farklı alerjen profilleri; son eleman her zaman
// gluten/süt/yumurta/balık/kuruyemiş/susam/soya içermeyen en güvenli seçenektir)
// ---------------------------------------------------------------------------
const FALLBACK_POOL = {
  breakfast: [
    {
      tr: { name: 'Yulaflı ve Lor Peynirli Sporcu Kahvaltısı', description: 'Omlet, yulaf ve zeytinle dengeli protein başlangıcı.', ingredients: ['3 adet yumurta', '60g lor peyniri', '50g yulaf ezmesi', '5 adet zeytin', 'Domates, salatalık'] },
      en: { name: 'Oats & Cottage Cheese Athlete Breakfast', description: 'Omelet, oats and olives for a balanced protein start.', ingredients: ['3 eggs', '60g cottage cheese', '50g rolled oats', '5 olives', 'Tomato & cucumber'] },
      macro: { p: 0.3, c: 0.4, f: 0.3 }, serving: 350, prep: 15,
    },
    {
      tr: { name: 'Menemen ve Glutensiz Ekmek', description: 'Domatesli, biberli yumurta ve glutensiz ekmek.', ingredients: ['2 adet yumurta', '1 adet domates', '1 adet yeşil biber', '1 dilim glutensiz ekmek', '1 tatlı kaşığı zeytinyağı'] },
      en: { name: 'Menemen with Gluten-Free Bread', description: 'Turkish scrambled eggs with tomato and pepper.', ingredients: ['2 eggs', '1 tomato', '1 green pepper', '1 slice gluten-free bread', '1 tsp olive oil'] },
      macro: { p: 0.25, c: 0.4, f: 0.35 }, serving: 300, prep: 12,
    },
    {
      tr: { name: 'Hindi Füme ve Avokadolu Pirinç Patlağı', description: 'Yumurtasız, sütsüz, glutensiz pratik kahvaltı.', ingredients: ['4 adet pirinç patlağı', '60g hindi füme', '1/2 avokado', 'Domates, salatalık', 'Maydanoz'] },
      en: { name: 'Turkey & Avocado Rice Cakes', description: 'Egg-free, dairy-free, gluten-free quick breakfast.', ingredients: ['4 rice cakes', '60g smoked turkey', '1/2 avocado', 'Tomato & cucumber', 'Parsley'] },
      macro: { p: 0.3, c: 0.4, f: 0.3 }, serving: 280, prep: 7,
    },
    {
      tr: { name: 'Patatesli ve Sebzeli Tavuk Sote Kahvaltı Tabağı', description: 'Alerjen dostu, glutensiz ve sütsüz kahvaltı.', ingredients: ['100g tavuk göğsü', '1 orta boy haşlanmış patates', 'Kabak', 'Havuç', '1 tatlı kaşığı zeytinyağı'] },
      en: { name: 'Chicken, Potato & Vegetable Breakfast Plate', description: 'Allergen-friendly, gluten-free, dairy-free breakfast.', ingredients: ['100g chicken breast', '1 medium boiled potato', 'Zucchini', 'Carrot', '1 tsp olive oil'] },
      macro: { p: 0.3, c: 0.45, f: 0.25 }, serving: 330, prep: 20,
    },
  ],
  lunch: [
    {
      tr: { name: 'Izgara Tavuklu Basmati Pilav ve Mevsim Salata', description: 'Temiz karbonhidrat ve yağsız protein.', ingredients: ['180g tavuk göğsü', '1 su bardağı pişmiş basmati pirinç', '1 tatlı kaşığı zeytinyağı', 'Akdeniz yeşillikleri'] },
      en: { name: 'Grilled Chicken with Basmati Rice & Greens', description: 'Clean carbs paired with lean protein.', ingredients: ['180g chicken breast', '1 cup cooked basmati rice', '1 tsp olive oil', 'Mixed greens'] },
      macro: { p: 0.35, c: 0.45, f: 0.2 }, serving: 450, prep: 25,
    },
    {
      tr: { name: 'Etli Kuru Fasulye ve Pirinç Pilavı', description: 'Lif ve protein dengesi yüksek klasik öğle yemeği.', ingredients: ['120g pişmiş kuru fasulye', '60g yağsız dana kuşbaşı', '1 su bardağı pirinç pilavı', 'Salatalık'] },
      en: { name: 'White Bean Stew with Beef & Rice', description: 'Classic high-fibre, high-protein lunch.', ingredients: ['120g cooked white beans', '60g lean beef', '1 cup rice pilaf', 'Cucumber'] },
      macro: { p: 0.28, c: 0.5, f: 0.22 }, serving: 480, prep: 35,
    },
    {
      tr: { name: 'Hindi Köfte, Fırın Patates ve Yeşil Salata', description: 'Ekmeksiz, sütsüz, yumurtasız köfte tabağı.', ingredients: ['150g hindi kıyma', '1 orta boy fırın patates', 'Yeşil salata', '1 tatlı kaşığı zeytinyağı', 'Kimyon, kekik'] },
      en: { name: 'Turkey Meatballs, Baked Potato & Green Salad', description: 'Bread-free, dairy-free, egg-free meatball plate.', ingredients: ['150g ground turkey', '1 medium baked potato', 'Green salad', '1 tsp olive oil', 'Cumin, thyme'] },
      macro: { p: 0.35, c: 0.4, f: 0.25 }, serving: 430, prep: 30,
    },
  ],
  dinner: [
    {
      tr: { name: 'Fırında Somon ve Fırın Patates', description: 'Omega-3 ve kompleks karbonhidrat.', ingredients: ['160g somon', '1 orta boy fırın patates', 'Kuşkonmaz', '1 tatlı kaşığı zeytinyağı'] },
      en: { name: 'Baked Salmon with Roasted Potatoes', description: 'Omega-3 and complex carbs.', ingredients: ['160g salmon fillet', '1 medium roasted potato', 'Asparagus', '1 tsp olive oil'] },
      macro: { p: 0.33, c: 0.35, f: 0.32 }, serving: 400, prep: 30,
    },
    {
      tr: { name: 'Fırında Tavuk Baget ve Sebze Graten (Sütsüz)', description: 'Hafif ve doyurucu akşam tabağı.', ingredients: ['2 adet derisiz tavuk baget', 'Kabak', 'Havuç', 'Patates', '1 tatlı kaşığı zeytinyağı'] },
      en: { name: 'Baked Chicken Drumsticks & Roasted Vegetables', description: 'Light and filling evening plate.', ingredients: ['2 skinless chicken drumsticks', 'Zucchini', 'Carrot', 'Potato', '1 tsp olive oil'] },
      macro: { p: 0.35, c: 0.35, f: 0.3 }, serving: 420, prep: 40,
    },
    {
      tr: { name: 'Mercimek Çorbası ve Sebzeli Pirinç Pilavı', description: 'Glutensiz, sütsüz, yumurtasız ve kuruyemişsiz akşam yemeği.', ingredients: ['1 kase kırmızı mercimek çorbası', '1 su bardağı sebzeli pirinç pilavı', 'Havuç', 'Bezelye', '1 tatlı kaşığı zeytinyağı'] },
      en: { name: 'Lentil Soup with Vegetable Rice', description: 'Gluten-, dairy-, egg- and nut-free dinner.', ingredients: ['1 bowl red lentil soup', '1 cup vegetable rice', 'Carrot', 'Peas', '1 tsp olive oil'] },
      macro: { p: 0.2, c: 0.58, f: 0.22 }, serving: 450, prep: 35,
    },
  ],
  snack: [
    {
      tr: { name: 'Muzlu ve Fıstık Ezmeli Yoğurt Kasesi', description: 'Tatlı ihtiyacını temiz makrolarla karşılar.', ingredients: ['150g süzme yoğurt', '1 adet muz', '1 tatlı kaşığı şekersiz fıstık ezmesi', 'Tarçın'] },
      en: { name: 'Banana & Peanut Butter Yogurt Bowl', description: 'Satisfies sweet cravings with clean macros.', ingredients: ['150g Greek yogurt', '1 banana', '1 tsp peanut butter', 'Cinnamon'] },
      macro: { p: 0.3, c: 0.45, f: 0.25 }, serving: 220, prep: 5,
    },
    {
      tr: { name: 'Elma ve Haşlanmış Yumurta', description: 'Pratik, glutensiz ara öğün.', ingredients: ['1 adet elma', '2 adet haşlanmış yumurta'] },
      en: { name: 'Apple & Boiled Eggs', description: 'Practical gluten-free snack.', ingredients: ['1 apple', '2 boiled eggs'] },
      macro: { p: 0.3, c: 0.45, f: 0.25 }, serving: 230, prep: 10,
    },
    {
      tr: { name: 'Fırın Nohut ve Mevsim Meyvesi', description: 'Alerjen dostu, lif ve bitkisel protein kaynağı.', ingredients: ['60g fırınlanmış nohut', '1 porsiyon mevsim meyvesi', 'Kimyon'] },
      en: { name: 'Roasted Chickpeas & Seasonal Fruit', description: 'Allergen-friendly fibre and plant protein.', ingredients: ['60g roasted chickpeas', '1 serving seasonal fruit', 'Cumin'] },
      macro: { p: 0.2, c: 0.6, f: 0.2 }, serving: 200, prep: 5,
    },
  ],
};

// Hiçbir havuz öğesi uygun değilse kullanılacak nötr öğün (kullanıcının sevmediği besinler hariç).
const LAST_RESORT = {
  tr: { name: 'Sebzeli Pirinç Pilavı ve Haşlanmış Tavuk', description: 'Kısıtlarınıza uygun sade ve dengeli öğün. Lütfen içerikleri kendi durumunuza göre kontrol edin.', ingredients: ['Pirinç', 'Tavuk göğsü', 'Havuç', 'Kabak', 'Zeytinyağı'] },
  en: { name: 'Vegetable Rice with Poached Chicken', description: 'Simple balanced meal fitting your restrictions. Please double-check ingredients for your condition.', ingredients: ['Rice', 'Chicken breast', 'Carrot', 'Zucchini', 'Olive oil'] },
  macro: { p: 0.3, c: 0.5, f: 0.2 }, serving: 380, prep: 25,
};

function buildMealFromTemplate(tpl, slot, user, language) {
  const isEn = String(language).toLowerCase().startsWith('en');
  const text = isEn ? tpl.en : tpl.tr;
  const kcal = Math.round((Number(user?.calorie_target) || 2200) * SLOT_SHARE[slot]);
  return {
    slot,
    category: slot,
    name: text.name,
    description: text.description,
    calories: kcal,
    protein_g: Math.round((kcal * tpl.macro.p) / 4),
    carbs_g: Math.round((kcal * tpl.macro.c) / 4),
    fats_g: Math.round((kcal * tpl.macro.f) / 9),
    serving_size_g: tpl.serving,
    prep_time_min: tpl.prep,
    ingredients: text.ingredients,
    rationale: isEn
      ? 'Selected from a safety-checked backup menu matching your profile.'
      : 'Profilinize göre güvenlik kontrolünden geçmiş yedek menüden seçildi.',
    tags: [isEn ? 'Safety-checked' : 'Güvenlik kontrollü'],
  };
}

// Belirli slot için kullanıcıya uygun güvenli yedek öğün
function pickSafeFallback(slot, user, language = 'tr', profile = buildSafetyProfile(user), avoidNames = []) {
  const pool = FALLBACK_POOL[slot] || [];
  const dayIndex = Math.floor(Date.now() / 86400000);
  const ordered = pool.map((_, i) => pool[(i + dayIndex) % pool.length]);
  const avoid = new Set(avoidNames.map((n) => String(n).toLowerCase()));
  for (const tpl of ordered) {
    const meal = buildMealFromTemplate(tpl, slot, user, language);
    if (avoid.has(meal.name.toLowerCase())) continue;
    if (findMealViolations(meal, profile).length === 0) return meal;
  }
  for (const tpl of ordered) {
    const meal = buildMealFromTemplate(tpl, slot, user, language);
    if (findMealViolations(meal, profile).length === 0) return meal;
  }
  // Son çare öğün de doğrulanır: kullanıcıya uymayan malzemeler çıkarılır, ad/açıklama ihlal
  // ediyorsa nötr bir başlık kullanılır (alerjik/sevmediği besin ASLA önerilmez).
  const isEn = String(language).toLowerCase().startsWith('en');
  const last = buildMealFromTemplate(LAST_RESORT, slot, user, language);
  last.ingredients = last.ingredients.filter((ing) => findMealViolations({ name: ing }, profile).length === 0);
  if (findMealViolations({ name: last.name, description: last.description }, profile).length > 0) {
    last.name = isEn ? 'Simple Vegetable Plate' : 'Sade Sebze Tabağı';
    last.description = isEn
      ? 'A simple plate built only from ingredients that fit your restrictions. Please check with your dietitian.'
      : 'Yalnızca kısıtlarınıza uyan malzemelerle hazırlanmış sade tabak. Lütfen diyetisyeninize danışın.';
  }
  last.tags = [...last.tags, isEn ? 'Check ingredients' : 'İçerikleri kontrol edin'];
  return last;
}

function generateFallbackMeals(user, language = 'tr') {
  const profile = buildSafetyProfile(user);
  return SLOTS.map((slot) => pickSafeFallback(slot, user, language, profile));
}

function normalizeMeal(m, language = 'tr') {
  if (!m || !m.slot || !m.name) return null;
  const slot = String(m.slot).toLowerCase();
  if (!SLOTS.includes(slot)) return null;
  const isEn = String(language).toLowerCase().startsWith('en');
  return {
    slot,
    category: slot,
    name: String(m.name).trim().slice(0, 90),
    description: String(m.description || '').trim().slice(0, 280),
    calories: Math.max(0, Math.round(Number(m.calories) || 400)),
    protein_g: Math.max(0, Math.round(Number(m.protein_g) || 20)),
    carbs_g: Math.max(0, Math.round(Number(m.carbs_g) || 40)),
    fats_g: Math.max(0, Math.round(Number(m.fats_g) || 12)),
    serving_size_g: Math.max(0, Math.round(Number(m.serving_size_g) || 300)),
    prep_time_min: Math.max(0, Math.round(Number(m.prep_time_min) || 20)),
    ingredients: Array.isArray(m.ingredients) ? m.ingredients.map((x) => String(x).trim()).filter(Boolean).slice(0, 12) : [],
    rationale: String(m.rationale || '').trim().slice(0, 220),
    tags: Array.isArray(m.tags) ? m.tags.slice(0, 4).map(String) : [isEn ? 'Balanced' : 'Dengeli'],
  };
}

function buildPrompt(user, excludeNames, feedback, language, profile) {
  const isEn = String(language).toLowerCase().startsWith('en');
  const goal = (isEn ? GOAL_EN : GOAL_TR)[user.goal] || user.goal || (isEn ? 'healthy eating' : 'sağlıklı beslenme');
  const budget = user.budget ? (isEn ? `${user.budget} TRY monthly` : `${user.budget} TL aylık`) : isEn ? 'not specified' : 'belirtilmemiş';
  const safety = buildSafetyPromptBlock(profile, language);
  // Ölçülerden hesaplanan vücut profili (BMI, tahmini yağ oranı, bel/boy, bölgesel yağlanma)
  const body = bodyProfileText(user, isEn ? 'en' : 'tr');
  const exclude = excludeNames.length
    ? (isEn ? 'RECENTLY SUGGESTED (DO NOT REPEAT):\n' : 'SON ZAMANLARDA ÖNERİLEN (TEKRAR ETME):\n') + excludeNames.map((n) => `- ${n}`).join('\n')
    : '';

  if (isEn) {
    return [
      'You are DietCo, an expert nutrition coach.',
      'LANGUAGE RULE: All text fields MUST be in fluent ENGLISH.',
      'Create a complete 1-day plan with exactly 4 meals: breakfast, lunch, dinner, snack.',
      '',
      safety,
      exclude,
      '',
      'USER PROFILE:',
      `- Daily calories: ~${user.calorie_target || 2200} kcal`,
      `- Protein: ~${user.protein_target || 120} g | Carbs: ~${user.carbs_target || 250} g | Fats: ~${user.fats_target || 65} g`,
      `- Goal: ${goal}`,
      body ? `- Body: ${body}` : '',
      `- Budget: ${budget}`,
      feedback ? `NOTE: ${feedback}` : '',
      '',
      'RULES: exactly one meal per slot; 4–8 realistic ingredients with amounts; 1-sentence rationale that refers to the user\'s body profile/goal; macros consistent with calories.',
    ].join('\n');
  }
  return [
    'Sen DietCo uygulamasının uzman Türk beslenme koçusun.',
    'DİL KURALI: Tüm metin alanlarını kesinlikle TÜRKÇE üret.',
    'Tam olarak 4 öğünlük (breakfast, lunch, dinner, snack) 1 günlük plan oluştur.',
    '',
    safety,
    exclude,
    '',
    'KULLANICI BİLGİLERİ:',
    `- Günlük kalori: ~${user.calorie_target || 2200} kcal`,
    `- Protein: ~${user.protein_target || 120} g | Karbonhidrat: ~${user.carbs_target || 250} g | Yağ: ~${user.fats_target || 65} g`,
    `- Hedef: ${goal}`,
    body ? `- Vücut: ${body}` : '',
    `- Bütçe: ${budget}`,
    feedback ? `NOT: ${feedback}` : '',
    '',
    'KURALLAR: Her slot için tam bir öğün; miktarlı 4–8 gerçekçi malzeme; kullanıcının vücut profiline/hedefine değinen 1 cümlelik gerekçe; makrolar kaloriyle tutarlı olsun.',
  ].join('\n');
}

async function callGemini({ user, excludeNames, feedback, language, profile, timeoutMs }) {
  const prompt = buildPrompt(user, excludeNames, feedback, language, profile);
  const { json } = await generate({ contents: prompt, schema: MEAL_JSON_SCHEMA, timeoutMs, maxOutputTokens: 4096 });
  const arr = Array.isArray(json?.meals) ? json.meals : [];
  return arr.map((m) => normalizeMeal(m, language)).filter(Boolean);
}

/**
 * Güvenli 4 öğün döndürür. Asla hata fırlatmaz.
 * @returns {Promise<{meals: object[], source: 'ai'|'ai_partial'|'fallback'}>}
 */
async function generateSafeMeals({ user, excludeNames = [], language = 'tr', timeoutMs = 15000 }) {
  const profile = buildSafetyProfile(user);
  if (!isGeminiConfigured()) {
    return { meals: generateFallbackMeals(user, language), source: 'fallback' };
  }

  const started = Date.now();
  let aiMeals = [];
  for (let attempt = 0; attempt < 2; attempt++) {
    const remaining = timeoutMs - (Date.now() - started);
    if (remaining < 3000) break;
    try {
      aiMeals = await callGemini({
        user,
        excludeNames,
        language,
        profile,
        timeoutMs: remaining,
        feedback:
          attempt === 0
            ? null
            : String(language).startsWith('en')
              ? 'Previous answer was invalid or violated the safety rules. Return EXACTLY 4 compliant meals.'
              : 'Önceki yanıt geçersizdi veya güvenlik kurallarını ihlal etti. TAM 4 adet kurallara uygun öğün üret.',
      });
      const bySlotCount = new Set(aiMeals.map((m) => m.slot)).size;
      const safeCount = aiMeals.filter((m) => findMealViolations(m, profile).length === 0).length;
      if (bySlotCount === 4 && safeCount === 4) break;
    } catch (err) {
      console.warn(`[mealGenerator] Gemini denemesi ${attempt + 1} başarısız:`, err.code || err.message);
    }
  }

  const result = [];
  let replaced = 0;
  for (const slot of SLOTS) {
    const candidate = aiMeals.find((m) => m.slot === slot);
    if (candidate && findMealViolations(candidate, profile).length === 0) {
      result.push(candidate);
    } else {
      if (candidate) {
        console.warn(`[mealGenerator] ${slot} öğünü güvenlik kontrolünden geçemedi →`, findMealViolations(candidate, profile).map((v) => v.term));
      }
      replaced++;
      result.push(pickSafeFallback(slot, user, language, profile, excludeNames));
    }
  }
  const source = replaced === 0 ? 'ai' : replaced === 4 ? 'fallback' : 'ai_partial';
  return { meals: result, source };
}

// Geriye dönük uyumluluk
async function generateMeals({ user, excludeNames = [], language = 'tr' }) {
  const { meals } = await generateSafeMeals({ user, excludeNames, language });
  return meals;
}

module.exports = {
  SLOTS,
  SLOT_SHARE,
  generateMeals,
  generateSafeMeals,
  generateFallbackMeals,
  pickSafeFallback,
  normalizeMeal,
};

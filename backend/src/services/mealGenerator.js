// backend/src/services/mealGenerator.js
const { generateMedicalConstraints, HEALTH_RESTRICTIONS } = require('./healthFilter');

const GOAL_TR = {
  fat_loss: 'yağ kaybı',
  muscle_gain: 'kas kazanımı',
  recomp: 'vücut yenileme',
};
const GOAL_EN = {
  fat_loss: 'fat loss',
  muscle_gain: 'muscle gain',
  recomp: 'body recomposition',
};

const ACTIVITY_TR = {
  sedentary: 'hareketsiz',
  light: 'hafif aktif',
  moderate: 'orta aktif',
  active: 'aktif',
  very_active: 'çok aktif',
};
const ACTIVITY_EN = {
  sedentary: 'sedentary',
  light: 'lightly active',
  moderate: 'moderately active',
  active: 'active',
  very_active: 'very active',
};

const TIMEOUT_MS = 35_000;
const SLOT_SHARE = { breakfast: 0.25, lunch: 0.32, dinner: 0.33, snack: 0.10 };

const MEAL_SCHEMA = {
  type: 'object',
  properties: {
    meals: {
      type: 'array',
      minItems: 4,
      maxItems: 4,
      items: {
        type: 'object',
        properties: {
          slot: { type: 'string', enum: ['breakfast', 'lunch', 'dinner', 'snack'] },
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
        required: [
          'slot',
          'name',
          'description',
          'calories',
          'protein_g',
          'carbs_g',
          'fats_g',
          'serving_size_g',
          'prep_time_min',
          'ingredients',
          'rationale',
        ],
      },
    },
  },
  required: ['meals'],
};

function generateFallbackMeals(user, language = 'tr') {
  const isEn = String(language).toLowerCase().startsWith('en');
  const targetKcal = user.calorie_target || 2500;
  const targetProt = user.protein_target || 130;

  if (isEn) {
    return [
      {
        slot: 'breakfast',
        category: 'breakfast',
        name: 'Oats & Cottage Cheese Athlete Breakfast',
        description:
          'A balanced high-protein omelet and oats plate to kick off your morning with sustained energy.',
        calories: Math.round(targetKcal * 0.25),
        protein_g: Math.round(targetProt * 0.25),
        carbs_g: Math.round((targetKcal * 0.25 * 0.5) / 4),
        fats_g: Math.round((targetKcal * 0.25 * 0.25) / 9),
        serving_size_g: 350,
        prep_time_min: 15,
        ingredients: [
          '3 whole eggs',
          '60g cottage cheese',
          '50g rolled oats',
          '5 olives',
          'Tomatoes & cucumber',
        ],
        rationale: 'Protein-rich morning start to support muscle synthesis and satiety.',
        tags: ['Breakfast', 'High Protein', 'Energy'],
      },
      {
        slot: 'lunch',
        category: 'lunch',
        name: 'Grilled Chicken Breast with Basmati Rice & Greens',
        description: 'Clean complex carbs paired with lean, easy-to-digest grilled chicken breast.',
        calories: Math.round(targetKcal * 0.35),
        protein_g: Math.round(targetProt * 0.35),
        carbs_g: Math.round((targetKcal * 0.35 * 0.5) / 4),
        fats_g: Math.round((targetKcal * 0.35 * 0.2) / 9),
        serving_size_g: 450,
        prep_time_min: 25,
        ingredients: [
          '180g chicken breast',
          '1 cup cooked basmati rice',
          '1 tsp olive oil',
          'Mediterranean mixed greens',
        ],
        rationale: 'Replenishes midday glycogen stores and fuels muscle recovery.',
        tags: ['Lunch', 'Balanced', 'Lean'],
      },
      {
        slot: 'dinner',
        category: 'dinner',
        name: 'Baked Salmon & Roasted Potatoes with Vegetables',
        description: 'Light yet nutrient-dense evening plate that supports overnight recovery.',
        calories: Math.round(targetKcal * 0.30),
        protein_g: Math.round(targetProt * 0.30),
        carbs_g: Math.round((targetKcal * 0.30 * 0.4) / 4),
        fats_g: Math.round((targetKcal * 0.30 * 0.3) / 9),
        serving_size_g: 400,
        prep_time_min: 30,
        ingredients: [
          '160g salmon fillet',
          '1 medium roasted potato',
          'Asparagus & zucchini',
          '1 bowl plain yogurt',
        ],
        rationale: 'Provides omega-3 fatty acids and slow-digesting protein for overnight recovery.',
        tags: ['Dinner', 'Omega 3', 'Gluten-Free'],
      },
      {
        slot: 'snack',
        category: 'snack',
        name: 'Banana & Peanut Butter Greek Yogurt Bowl',
        description: 'Quick snack that satisfies sweet cravings with clean macros.',
        calories: Math.round(targetKcal * 0.10),
        protein_g: Math.round(targetProt * 0.10),
        carbs_g: Math.round((targetKcal * 0.10 * 0.6) / 4),
        fats_g: Math.round((targetKcal * 0.10 * 0.25) / 9),
        serving_size_g: 220,
        prep_time_min: 5,
        ingredients: [
          '150g Greek yogurt',
          '1 medium banana',
          '1 tsp natural peanut butter',
          'Pinch of cinnamon',
        ],
        rationale: 'Stabilizes blood sugar and keeps energy steady around workouts.',
        tags: ['Snack', 'Quick', 'Sweet Craving'],
      },
    ];
  }

  return [
    {
      slot: 'breakfast',
      category: 'breakfast',
      name: 'Yulaflı ve Peynirli Sporcu Kahvaltısı',
      description:
        'Güne yüksek enerji ve dengeli protein ile başlaman için tam kıvamında omlet ve zeytin tabağı.',
      calories: Math.round(targetKcal * 0.25),
      protein_g: Math.round(targetProt * 0.25),
      carbs_g: Math.round((targetKcal * 0.25 * 0.5) / 4),
      fats_g: Math.round((targetKcal * 0.25 * 0.25) / 9),
      serving_size_g: 350,
      prep_time_min: 15,
      ingredients: [
        '3 adet yumurta',
        '60g lor peyniri',
        '50g yulaf ezmesi',
        '5 adet zeytin',
        'Domates, salatalık',
      ],
      rationale: 'Hedeflenen kas kazanımı ve tokluk hissi için zengin proteinli başlangıç.',
      tags: ['Kahvaltı', 'Yüksek Protein', 'Enerji'],
    },
    {
      slot: 'lunch',
      category: 'lunch',
      name: 'Izgara Tavuklu Basmati Pilav ve Mevsim Salata',
      description: 'Temiz karbonhidrat ve sindirimi kolay yağsız tavuk göğsü kombinasyonu.',
      calories: Math.round(targetKcal * 0.35),
      protein_g: Math.round(targetProt * 0.35),
      carbs_g: Math.round((targetKcal * 0.35 * 0.5) / 4),
      fats_g: Math.round((targetKcal * 0.35 * 0.2) / 9),
      serving_size_g: 450,
      prep_time_min: 25,
      ingredients: [
        '180g tavuk göğsü',
        '1 su bardağı pişmiş basmati pirinç',
        '1 tatlı kaşığı zeytinyağı',
        'Akdeniz yeşillikleri',
      ],
      rationale: 'Gün ortasında glikojen depolarını tazelemek ve kas onarımını desteklemek için.',
      tags: ['Öğle Yemeği', 'Dengeli', 'Fit'],
    },
    {
      slot: 'dinner',
      category: 'dinner',
      name: 'Fırında Sebzeli Somon / Köfte ve Fırın Patates',
      description: 'Hafif ama besleyici, akşam saatlerinde sindirimi yormayan zengin tabak.',
      calories: Math.round(targetKcal * 0.30),
      protein_g: Math.round(targetProt * 0.30),
      carbs_g: Math.round((targetKcal * 0.30 * 0.4) / 4),
      fats_g: Math.round((targetKcal * 0.30 * 0.3) / 9),
      serving_size_g: 400,
      prep_time_min: 30,
      ingredients: [
        '160g somon veya yağsız köfte',
        '1 adet orta boy fırınlanmış patates',
        'Kuşkonmaz / Kabak',
        '1 kase yoğurt',
      ],
      rationale: 'Gece boyunca protein sentezini sürdürecek sağlıklı yağ ve mineral desteği.',
      tags: ['Akşam Yemeği', 'Omega 3', 'Glutensiz'],
    },
    {
      slot: 'snack',
      category: 'snack',
      name: 'Muzlu ve Fıstık Ezmeli Yoğurt Kasesi',
      description: 'Hızlıca hazırlanan, tatlı ihtiyacını temiz makrolarla karşılayan ara öğün.',
      calories: Math.round(targetKcal * 0.10),
      protein_g: Math.round(targetProt * 0.10),
      carbs_g: Math.round((targetKcal * 0.10 * 0.6) / 4),
      fats_g: Math.round((targetKcal * 0.10 * 0.25) / 9),
      serving_size_g: 220,
      prep_time_min: 5,
      ingredients: [
        '150g süzme yoğurt',
        '1 adet yerli muz',
        '1 tatlı kaşığı şekersiz fıstık ezmesi',
        '1 tutam tarçın',
      ],
      rationale: 'Kan şekerini dengede tutarak antrenman öncesi veya sonrası metabolizmayı canlı tutar.',
      tags: ['Ara Öğün', 'Pratik', 'Tatlı Krizine'],
    },
  ];
}

async function generateMeals({ user, excludeNames = [], language = 'tr' }) {
  const isEn = String(language).toLowerCase().startsWith('en');
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey.trim().length === 0) {
    console.warn('[mealGenerator] API Key bulunamadı, güvenli fallback üretiliyor.');
    return generateFallbackMeals(user, language);
  }

  try {
    let result = await tryOnce({ user, excludeNames, feedback: null, language });
    if (result.ok && result.meals && result.meals.length === 4) {
      return result.meals;
    }

    console.warn('[mealGenerator] 1. deneme başarısız:', result.reason, '→ 2. deneme yapılıyor...');
    result = await tryOnce({
      user,
      excludeNames,
      feedback: isEn
        ? 'Please generate valid JSON containing EXACTLY 4 meals in English.'
        : 'Lütfen TAM OLARAK 4 adet Türk öğünü içeren geçerli JSON üret.',
      language,
    });
    if (result.ok && result.meals && result.meals.length === 4) {
      return result.meals;
    }
  } catch (e) {
    console.error('[mealGenerator Hatası]:', e.message);
  }

  console.log('[mealGenerator] Akıllı Fallback planı devreye girdi.');
  return generateFallbackMeals(user, language);
}

async function tryOnce({ user, excludeNames, feedback, language }) {
  let meals;
  try {
    meals = await callGemini({ user, excludeNames, feedback, language });
  } catch (err) {
    return { ok: false, reason: `api_error: ${err.message}` };
  }
  if (!meals || meals.length !== 4) {
    return { ok: false, reason: 'bad_meal_count' };
  }

  return { ok: true, meals };
}

async function callGemini({ user, excludeNames, feedback, language }) {
  const apiKey = process.env.GEMINI_API_KEY;
  const model = process.env.GEMINI_MODEL || 'gemini-3.8-flash';
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

  const prompt = buildPrompt(user, excludeNames, feedback, language);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.5,
          maxOutputTokens: 4096,
          responseMimeType: 'application/json',
          responseSchema: MEAL_SCHEMA,
        },
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      const txt = await res.text();
      throw new Error(`HTTP ${res.status}: ${txt.slice(0, 150)}`);
    }
    const json = await res.json();
    const text = json?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) throw new Error('empty_response');

    let cleanText = text.replace(/```json/gi, '').replace(/```/gi, '').trim();
    const parsed = JSON.parse(cleanText);
    const arr = Array.isArray(parsed?.meals) ? parsed.meals : null;
    if (!arr) return null;
    return arr.map((m) => normalizeMeal(m, language)).filter(Boolean);
  } finally {
    clearTimeout(timeout);
  }
}

function buildPrompt(user, excludeNames, feedback, language = 'tr') {
  const isEn = String(language).toLowerCase().startsWith('en');
  const dislikedList = Array.isArray(user.disliked_foods) ? user.disliked_foods.filter(Boolean) : [];
  const medicalBlock = generateMedicalConstraints(user.health_conditions);

  if (isEn) {
    const goal = GOAL_EN[user.goal] || user.goal;
    const activity = ACTIVITY_EN[user.activity_level] || user.activity_level;
    const budget = user.budget ? `${user.budget} monthly` : 'not specified';

    const excludeBlock = excludeNames.length
      ? `\nRECENTLY SUGGESTED (DO NOT REPEAT):\n${excludeNames.map((n) => `- ${n}`).join('\n')}`
      : '';

    const dislikedRules = dislikedList.length
      ? `\nDISLIKED FOODS (STRICTLY EXCLUDE):\n${dislikedList.map((d) => `- ${d}`).join('\n')}`
      : '';

    return [
      'You are DietCo, an expert nutrition coach.',
      'LANGUAGE RULE: All text fields (name, description, ingredients, rationale, tags) MUST be written in fluent ENGLISH.',
      'Create a complete 1-day meal plan with 4 meals (breakfast, lunch, dinner, snack).',
      '',
      medicalBlock,
      dislikedRules,
      excludeBlock,
      '',
      'USER PROFILE:',
      `- Daily Calorie Target: ~${user.calorie_target || 2500} kcal`,
      `- Protein Target: ~${user.protein_target || 130} g`,
      `- Carbs Target: ~${user.carbs_target || 300} g`,
      `- Fats Target: ~${user.fats_target || 65} g`,
      `- Goal: ${goal}`,
      `- Activity Level: ${activity}`,
      `- Budget: ${budget}`,
      feedback ? `\nNOTE: ${feedback}` : '',
      '',
      'RULES:',
      '1. Generate EXACTLY ONE meal per slot (breakfast, lunch, dinner, snack).',
      '2. Meal names should be appetizing, practical, and accurate to the macro targets.',
      '3. Provide 4-8 realistic ingredients in English.',
      '4. Explain in 1 English sentence in "rationale" why this meal fits the user.',
    ].join('\n');
  }

  const goal = GOAL_TR[user.goal] || user.goal;
  const activity = ACTIVITY_TR[user.activity_level] || user.activity_level;
  const budget = user.budget ? `${user.budget} TL aylık` : 'belirtilmemiş';

  const excludeBlock = excludeNames.length
    ? `\nSON ZAMANLARDA ÖNERİLEN (TEKRAR ETME):\n${excludeNames.map((n) => `- ${n}`).join('\n')}`
    : '';

  const dislikedRules = dislikedList.length
    ? `\nSEVMEDİĞİ YİYECEKLER (KESİNLİKLE KULLANMA):\n${dislikedList.map((d) => `- ${d}`).join('\n')}`
    : '';

  return [
    'Sen DietCo uygulamasının uzman Türk beslenme koçusun.',
    'DİL KURALI: Tüm metin alanlarını (name, description, ingredients, rationale, tags) kesinlikle TÜRKÇE üret.',
    'Kullanıcı için 4 öğünlük (breakfast, lunch, dinner, snack) tam 1 günlük beslenme planı oluştur.',
    '',
    medicalBlock,
    dislikedRules,
    excludeBlock,
    '',
    `KULLANICI BİLGİLERİ:`,
    `- Günlük Kalori Hedefi: ~${user.calorie_target || 2500} kcal`,
    `- Protein Hedefi: ~${user.protein_target || 130} g`,
    `- Karbonhidrat Hedefi: ~${user.carbs_target || 300} g`,
    `- Yağ Hedefi: ~${user.fats_target || 65} g`,
    `- Hedef: ${goal}`,
    `- Aktivite: ${activity}`,
    `- Bütçe: ${budget}`,
    feedback ? `\nNOT: ${feedback}` : '',
    '',
    'KURALLAR:',
    '1. Her slot için (breakfast, lunch, dinner, snack) TAM BİRER adet öğün üret.',
    '2. Yemek isimleri iştah açıcı ve Türk damak tadına uygun olsun.',
    '3. ingredients alanında 4-8 maddelik gerçekçi malzeme listesi ver.',
    '4. rationale alanında bu öğünün neden bu kullanıcıya uygun olduğunu 1 cümleyle açıkla.',
  ].join('\n');
}

function normalizeMeal(m, language = 'tr') {
  if (!m || !m.slot || !m.name) return null;
  const slot = String(m.slot).toLowerCase();
  if (!['breakfast', 'lunch', 'dinner', 'snack'].includes(slot)) return null;
  const isEn = String(language).toLowerCase().startsWith('en');

  return {
    slot,
    category: slot,
    name: String(m.name).trim().slice(0, 90),
    description: String(m.description || '').trim().slice(0, 280),
    calories: Math.round(Number(m.calories) || 400),
    protein_g: Math.round(Number(m.protein_g) || 20),
    carbs_g: Math.round(Number(m.carbs_g) || 40),
    fats_g: Math.round(Number(m.fats_g) || 12),
    serving_size_g: Math.round(Number(m.serving_size_g) || 300),
    prep_time_min: Math.round(Number(m.prep_time_min) || 20),
    ingredients: Array.isArray(m.ingredients)
      ? m.ingredients.map((x) => String(x).trim()).filter(Boolean)
      : [],
    rationale: String(m.rationale || '').trim().slice(0, 220),
    tags: Array.isArray(m.tags)
      ? m.tags.slice(0, 4).map(String)
      : [isEn ? 'Balanced' : 'Dengeli'],
  };
}

module.exports = { generateMeals, generateFallbackMeals };
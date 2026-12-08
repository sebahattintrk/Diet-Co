// backend/src/routes/mealPlan.js
const router = require('express').Router();
const db = require('../db');
const { generateMeals, turkishLower } = require('../services/mealGenerator');
const { generateMedicalConstraints } = require('../services/healthFilter');
const { GoogleGenAI } = require('@google/genai');

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
const SLOTS = ['breakfast', 'lunch', 'dinner', 'snack'];
const RECENT_NAMES_TO_EXCLUDE = 16;

const inFlightPlans = new Map();

function resolveLang(req) {
  const raw =
    req.body?.language ||
    req.query?.lang ||
    req.headers['accept-language'] ||
    'tr';
  return String(raw).toLowerCase().startsWith('en') ? 'en' : 'tr';
}

function getIstanbulTodayStr() {
  const now = new Date(Date.now() + 3 * 60 * 60 * 1000);
  return now.toISOString().split('T')[0];
}

// GET /api/meal-plan/:userId
router.get('/:userId', async (req, res) => {
  const { userId } = req.params;
  const targetUserId = Number(userId) || 1;
  const lang = resolveLang(req);

  try {
    const userR = await db.query(
      'SELECT id, name, goal, calorie_target, protein_target, carbs_target, fats_target, health_conditions, is_premium, created_at FROM users WHERE id = $1',
      [targetUserId]
    );
    if (userR.rows.length === 0) {
      return res.status(404).json({
        error: lang === 'en' ? 'User not found' : 'Kullanıcı bulunamadı',
      });
    }
    const user = userR.rows[0];

    const userCreatedAt = new Date(user.created_at || Date.now());
    const diffDays = Math.floor((Date.now() - userCreatedAt.getTime()) / (1000 * 60 * 60 * 24));
    const trialDaysLeft = Math.max(0, 14 - diffDays);
    const isPro = Boolean(user.is_premium);

    if (!isPro && diffDays > 14) {
      return res.status(403).json({
        error:
          lang === 'en'
            ? 'Your 14-day free meal plan trial has ended. Please upgrade to PRO for new meals.'
            : '14 günlük ücretsiz beslenme planı süreniz doldu. Yeni öğünler için lütfen PRO üyeliğe geçin.',
        code: 'TRIAL_EXPIRED',
        isPro: false,
        trialDaysLeft: 0,
        meals: [],
      });
    }

    const todayStr = getIstanbulTodayStr();

    let planRes = await db.query(
      'SELECT * FROM meal_plans WHERE user_id = $1 AND plan_date = $2::date ORDER BY id DESC LIMIT 1',
      [targetUserId, todayStr]
    );

    let planData;
    if (planRes.rows.length === 0) {
      const lockKey = `${targetUserId}_${todayStr}_${lang}`;
      if (inFlightPlans.has(lockKey)) {
        planData = await inFlightPlans.get(lockKey);
      } else {
        console.log(
          `\n📅 [YENİ PLAN]: ${user.name || targetUserId} için ${todayStr} (${lang}) AI beslenme planı üretiliyor...\n`
        );
        const promise = generatePlan(user, todayStr, lang).finally(() => {
          inFlightPlans.delete(lockKey);
        });
        inFlightPlans.set(lockKey, promise);
        planData = await promise;
      }
    } else {
      planData = planRes.rows[0];
    }

    return res.status(200).json({
      ...planData,
      isPro,
      trialDaysLeft,
    });
  } catch (error) {
    console.error('MealPlan Hatası:', error);
    return res.status(500).json({
      error: lang === 'en' ? 'Could not load plan' : 'Plan yüklenemedi',
    });
  }
});

// POST /meal-plan/:userId/custom-slot - Elindeki malzemelere göre güvenli öğün uyarlama
router.post('/:userId/custom-slot', async (req, res, next) => {
  try {
    const userId = Number(req.params.userId);
    const { slot, ingredients } = req.body;
    const lang = resolveLang(req);

    if (!userId || !SLOTS.includes(slot) || !ingredients?.trim()) {
      return res.status(400).json({
        error:
          lang === 'en'
            ? 'Invalid parameters or empty ingredient list.'
            : 'Geçersiz parametreler veya boş malzeme listesi.',
      });
    }

    const userR = await db.query('SELECT * FROM users WHERE id = $1', [userId]);
    if (userR.rows.length === 0) {
      return res.status(404).json({
        error: lang === 'en' ? 'User not found.' : 'Kullanıcı bulunamadı.',
      });
    }
    const user = userR.rows[0];

    const userCreatedAt = new Date(user.created_at || Date.now());
    const diffDays = Math.floor((Date.now() - userCreatedAt.getTime()) / (1000 * 60 * 60 * 24));
    if (!user.is_premium && diffDays > 14) {
      return res.status(403).json({
        error:
          lang === 'en'
            ? 'Your 14-day free trial for meal customization has ended. Please upgrade to PRO.'
            : 'Öğün uyarlama özelliği için 14 günlük deneme süreniz doldu. Lütfen PRO üyeliğe geçin.',
        code: 'TRIAL_EXPIRED',
      });
    }

    const todayStr = getIstanbulTodayStr();
    let planRow = await getTodayPlan(userId, todayStr);
    if (!planRow) planRow = await generatePlan(user, todayStr, lang);

    const slotShare = { breakfast: 0.25, lunch: 0.32, dinner: 0.33, snack: 0.10 };
    const targetKcal = Math.round((user.calorie_target || 2500) * (slotShare[slot] || 0.25));
    const targetPro = Math.round((user.protein_target || 120) * (slotShare[slot] || 0.25));

    const medicalBlock = generateMedicalConstraints(user.health_conditions);

    const prompt =
      lang === 'en'
        ? `
You are DietCo, a personal nutrition coach.
LANGUAGE RULE: All output fields (name, description, ingredients, rationale) MUST be written in fluent ENGLISH.
Client: ${user.name} | Goal: ${user.goal}
Meal Slot: ${slot}
Target Macros: Approximately ${targetKcal} kcal, ${targetPro}g Protein.

${medicalBlock}

Ingredients available in the client's kitchen:
"${ingredients}"

TASK:
Create 1 balanced meal matching their goal and macros using the available ingredients.
CRITICAL RULE: If any ingredient conflicts with their health condition/allergy, DO NOT use that ingredient! Replace it with a safe alternative and politely explain this protective swap in the 'rationale' field in English.

Return ONLY valid JSON in the following format:
{
  "name": "Meal Name",
  "description": "Short and practical preparation instructions",
  "calories": ${targetKcal},
  "protein_g": ${targetPro},
  "carbs_g": 35,
  "fats_g": 14,
  "serving_size_g": 300,
  "prep_time_min": 15,
  "ingredients": ["ingredient 1", "ingredient 2"],
  "rationale": "Tailored to your health profile and macro targets."
}
`
        : `
Sen DietCo kişisel beslenme koçusun.
DİL KURALI: Tüm çıktı alanlarını (name, description, ingredients, rationale) kesinlikle TÜRKÇE üret.
Danışanın: ${user.name} | Hedef: ${user.goal}
Öğün: ${slot}
Hedef Değerler: Yaklaşık ${targetKcal} kcal, ${targetPro}g Protein.

${medicalBlock}

Danışanın elinde bulunan malzemeler:
"${ingredients}"

GÖREV:
Danışanının evinde bulunan bu malzemeleri kullanarak hedefine ve makrolarına uygun 1 Türk öğünü oluştur.
ÇOK ÖNEMLİ KURAL: Eğer kullanıcının girdiği malzemelerden herhangi biri sağlık durumuna/alerjisine aykırıysa, o zararlı malzemeyi KESİNLİKLE kullanma! Onu güvenli bir alternatifle değiştir ve 'rationale' alanında kullanıcının sağlığını korumak için bu değişikliği yaptığını nazikçe belirt.

SADECE aşağıdaki JSON formatında geçerli bir JSON döndür:
{
  "name": "Yemek Adı",
  "description": "Yemeğin kısa ve pratik hazırlanış açıklaması",
  "calories": ${targetKcal},
  "protein_g": ${targetPro},
  "carbs_g": 35,
  "fats_g": 14,
  "serving_size_g": 300,
  "prep_time_min": 15,
  "ingredients": ["malzeme 1", "malzeme 2"],
  "rationale": "Sağlık durumuna ve hedeflerine uygun olarak uyarlandı."
}
`;

    const response = await ai.models.generateContent({
      model: 'gemini-3.8-flash',
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        thinkingConfig: { thinkingBudget: 0 },
      },
    });

    let cleanJson = response.text.replace(/```json/g, '').replace(/```/g, '').trim();
    const newMeal = JSON.parse(cleanJson);
    newMeal.slot = slot;
    newMeal.category = slot;
    newMeal.tags =
      lang === 'en' ? ['custom-for-you', 'pantry-ingredients'] : ['sana-özel', 'evdeki-malzemeler'];

    const snapshot = mealToSnapshot(newMeal, 'ai_customized');

    const updateRes = await db.query(
      `UPDATE meal_plans
       SET ${slot}_snapshot = $1
       WHERE user_id = $2 AND plan_date = $3::date
       RETURNING *`,
      [snapshot, userId, todayStr]
    );

    return res.json(serializePlan(user, updateRes.rows[0]));
  } catch (err) {
    console.error('Custom slot error:', err);
    next(err);
  }
});

router.patch('/:userId/meal', async (req, res, next) => {
  try {
    const userId = Number(req.params.userId);
    const { slot, done } = req.body || {};
    if (!userId) return res.status(400).json({ error: 'invalid_user_id' });
    if (!SLOTS.includes(slot)) return res.status(400).json({ error: 'invalid_slot' });
    if (typeof done !== 'boolean') return res.status(400).json({ error: 'invalid_done' });

    const todayStr = getIstanbulTodayStr();
    const column = `${slot}_done`;
    const r = await db.query(
      `UPDATE meal_plans
          SET ${column} = $1
        WHERE user_id = $2 AND plan_date = $3::date
        RETURNING *`,
      [done, userId, todayStr]
    );
    if (r.rows.length === 0) return res.status(404).json({ error: 'plan_not_found' });

    const plan = r.rows[0];
    const snap = plan[`${slot}_snapshot`];
    const cal = Math.round(Number(snap?.calories || 0));
    const pro = Math.round(Number(snap?.protein_g || 0));

    const calDiff = done ? cal : -cal;
    const proDiff = done ? pro : -pro;

    await db.query(
      `INSERT INTO daily_logs (user_id, log_date, calories_eaten, protein_eaten)
       VALUES ($1, $2::date, GREATEST(0, $3), GREATEST(0, $4))
       ON CONFLICT (user_id, log_date)
       DO UPDATE SET 
         calories_eaten = GREATEST(0, daily_logs.calories_eaten + $3),
         protein_eaten = GREATEST(0, daily_logs.protein_eaten + $4);`,
      [userId, todayStr, calDiff, proDiff]
    );

    res.json({ slot, done, calDiff, proDiff });
  } catch (err) {
    next(err);
  }
});

async function getTodayPlan(userId, todayStr = getIstanbulTodayStr()) {
  const r = await db.query(
    `SELECT * FROM meal_plans WHERE user_id = $1 AND plan_date = $2::date ORDER BY id DESC LIMIT 1`,
    [userId, todayStr]
  );
  return r.rows[0] || null;
}

async function generatePlan(user, todayStr = getIstanbulTodayStr(), lang = 'tr') {
  const exclude = await recentMealNames(user.id, RECENT_NAMES_TO_EXCLUDE);

  let aiMeals;
  try {
    const timeoutPromise = new Promise((_, reject) =>
      setTimeout(() => reject(new Error('timeout')), 5000)
    );
    aiMeals = await Promise.race([
      generateMeals({ user, excludeNames: exclude, language: lang }),
      timeoutPromise,
    ]);
  } catch (e) {
    const { generateFallbackMeals } = require('../services/mealGenerator');
    aiMeals = generateFallbackMeals(user, lang);
  }

  let bySlot = {};
  let idsBySlot = { breakfast: null, lunch: null, dinner: null, snack: null };

  if (aiMeals && aiMeals.length === 4) {
    for (const m of aiMeals) {
      bySlot[m.slot] = mealToSnapshot(m, 'ai');
    }
  }

  const r = await db.query(
    `INSERT INTO meal_plans (
        user_id, plan_date,
        breakfast_id, lunch_id, dinner_id, snack_id,
        breakfast_snapshot, lunch_snapshot, dinner_snapshot, snack_snapshot
     ) VALUES ($1, $2::date, $3, $4, $5, $6, $7, $8, $9, $10)
     ON CONFLICT (user_id, plan_date) DO UPDATE SET
       breakfast_snapshot = EXCLUDED.breakfast_snapshot,
       lunch_snapshot     = EXCLUDED.lunch_snapshot,
       dinner_snapshot    = EXCLUDED.dinner_snapshot,
       snack_snapshot     = EXCLUDED.snack_snapshot
     RETURNING *`,
    [
      user.id,
      todayStr,
      idsBySlot.breakfast,
      idsBySlot.lunch,
      idsBySlot.dinner,
      idsBySlot.snack,
      bySlot.breakfast ?? null,
      bySlot.lunch ?? null,
      bySlot.dinner ?? null,
      bySlot.snack ?? null,
    ]
  );
  return r.rows[0];
}

async function recentMealNames(userId, limit) {
  const todayStr = getIstanbulTodayStr();
  const r = await db.query(
    `SELECT DISTINCT name FROM (
        SELECT COALESCE(mp.breakfast_snapshot->>'name', '') AS name
          FROM meal_plans mp WHERE mp.user_id = $1 AND mp.plan_date >= $2::date - INTERVAL '14 days'
        UNION
        SELECT COALESCE(mp.lunch_snapshot->>'name', '') FROM meal_plans mp WHERE mp.user_id = $1 AND mp.plan_date >= $2::date - INTERVAL '14 days'
        UNION
        SELECT COALESCE(mp.dinner_snapshot->>'name', '') FROM meal_plans mp WHERE mp.user_id = $1 AND mp.plan_date >= $2::date - INTERVAL '14 days'
        UNION
        SELECT COALESCE(mp.snack_snapshot->>'name', '') FROM meal_plans mp WHERE mp.user_id = $1 AND mp.plan_date >= $2::date - INTERVAL '14 days'
     ) t WHERE name IS NOT NULL AND name <> ''
     ORDER BY name LIMIT $3`,
    [userId, todayStr, limit]
  );
  return r.rows.map((row) => row.name);
}

function mealToSnapshot(m, source) {
  return {
    slot: m.slot,
    category: m.category,
    name: m.name,
    description: m.description,
    calories: m.calories,
    protein_g: m.protein_g,
    carbs_g: m.carbs_g,
    fats_g: m.fats_g,
    tags: m.tags || [],
    image_url: null,
    serving_size_g: m.serving_size_g ?? null,
    prep_time_min: m.prep_time_min ?? null,
    ingredients: m.ingredients ?? [],
    rationale: m.rationale ?? null,
    source,
  };
}

function totalsFor(meals) {
  return meals.reduce(
    (acc, m) => ({
      calories: acc.calories + Number(m.calories || 0),
      protein: acc.protein + Number(m.protein_g || 0),
      carbs: acc.carbs + Number(m.carbs_g || 0),
      fats: acc.fats + Number(m.fats_g || 0),
    }),
    { calories: 0, protein: 0, carbs: 0, fats: 0 }
  );
}

function serializePlan(user, planRow) {
  const meals = SLOTS.map((slot) => {
    const snap = planRow[`${slot}_snapshot`];
    const done = !!planRow[`${slot}_done`];
    const id = planRow[`${slot}_id`];
    if (!snap) return null;
    const effectiveId = id != null ? id : -(planRow.id * 10 + SLOTS.indexOf(slot));
    return {
      slot,
      id: effectiveId,
      category: snap.category,
      name: snap.name,
      description: snap.description,
      calories: snap.calories,
      protein_g: snap.protein_g,
      carbs_g: snap.carbs_g,
      fats_g: snap.fats_g,
      image_url: snap.image_url || '',
      tags: snap.tags || [],
      serving_size_g: snap.serving_size_g ?? null,
      prep_time_min: snap.prep_time_min ?? null,
      ingredients: Array.isArray(snap.ingredients) ? snap.ingredients : [],
      rationale: snap.rationale ?? null,
      done,
    };
  }).filter(Boolean);

  return {
    date: planRow.plan_date,
    targets: {
      calories: user.calorie_target,
      protein: user.protein_target,
      carbs: user.carbs_target,
      fats: user.fats_target,
    },
    totals: totalsFor(meals),
    meals,
  };
}

module.exports = router;
// Premium & Plus automation endpoints.
// Plus (179.99 TL/mo, 15 daily chats) & Pro (359.99 TL/mo, 30 daily chats).

const router = require('express').Router();
const db = require('../db');
const { effectiveTier, PLAN_LIMITS } = require('../services/subscription');
const { handleSync } = require('./subscription');
const { ACTIVE_DATE_SQL } = require('../utils/time');
const { publicUser } = require('../middleware/auth');
const { buildSafetyProfile, findMealViolations } = require('../services/healthFilter');
const { computePlanAdjustment } = require('../services/planAdjustment');
const { buildWeeklyReport } = require('../services/weeklyReport');
const { loadDailySeries, toLegacyRows } = require('../services/dailySeries');
const { suggestSwap } = require('../services/mealSwap');
const { recommendEatingOut } = require('../services/eatingOut');
const { buildPlanRationale } = require('../services/planRationale');
const { simulate } = require('../services/goalSimulation');
const { buildCrisisResponse } = require('../services/crisisMode');

const SLOTS = ['breakfast', 'lunch', 'dinner', 'snack'];

const SUBSCRIPTION_PLANS = {
  plus: {
    id: 'plus',
    productId: 'dietco_plus_monthly',
    name: 'DietCo Plus',
    priceTry: 179.99,
    currency: 'TRY',
    period: 'monthly',
    dailyChatLimit: PLAN_LIMITS.plus.dailyChatLimit,
    maxTurnsPerChat: PLAN_LIMITS.plus.maxTurnsPerChat,
  },
  pro: {
    id: 'pro',
    productId: 'dietco_pro_monthly',
    name: 'DietCo Pro',
    priceTry: 359.99,
    currency: 'TRY',
    period: 'monthly',
    dailyChatLimit: PLAN_LIMITS.pro.dailyChatLimit,
    maxTurnsPerChat: PLAN_LIMITS.pro.maxTurnsPerChat,
  },
};

function resolveUserTier(user) {
  return effectiveTier(user);
}

function resolveLang(req) {
  const raw = req.body?.language || req.query?.lang || req.headers['accept-language'] || 'tr';
  return String(raw).toLowerCase().startsWith('en') ? 'en' : 'tr';
}

// App Store 5.1.2(i): kullanıcı verisi Google Gemini'ye yalnızca açık rıza varsa gönderilir.
function consentGuard(user, req, res) {
  if (user?.ai_consent_at) return true;
  const en = resolveLang(req) === 'en';
  res.status(403).json({
    error: en
      ? 'To use AI features, please allow your nutrition data to be processed by Google Gemini (Profile → Privacy).'
      : 'AI özelliklerini kullanmak için beslenme verilerinin Google Gemini tarafından işlenmesine izin vermelisin (Profil → Gizlilik).',
    code: 'AI_CONSENT_REQUIRED',
  });
  return false;
}

async function loadUser(userId) {
  const r = await db.query('SELECT * FROM users WHERE id = $1', [userId]);
  return r.rows[0] || null;
}

// Son 7 günün VERİ OLAN günleri. Yenen kalori/protein food_logs'tan, uyum gerçek alım/hedeften
// hesaplanır (daily_logs.calories_eaten/compliance pratikte hiç dolmuyordu → rapor "veri yok" diyordu).
async function loadLast7(user) {
  const series = await loadDailySeries(db, user.id, 7);
  return toLegacyRows(series, user);
}

function paidGuard(user, res) {
  if (!user) {
    res.status(404).json({ error: 'user_not_found' });
    return false;
  }
  const tier = resolveUserTier(user);
  if (tier !== 'plus' && tier !== 'pro') {
    res.status(402).json({
      error: 'premium_required',
      message: 'Bu özellik DietCo Plus veya Pro üyelerine açıktır.',
    });
    return false;
  }
  return true;
}

function proOnlyGuard(user, res) {
  if (!user) {
    res.status(404).json({ error: 'user_not_found' });
    return false;
  }
  const tier = resolveUserTier(user);
  if (tier !== 'pro') {
    res.status(402).json({
      error: 'pro_required',
      message: 'Bu gelişmiş analiz özelliği DietCo Pro üyelerine özeldir.',
    });
    return false;
  }
  return true;
}

// GET /premium/plans — Plus & Pro paket detayları
router.get('/plans', (_req, res) => {
  res.json({
    plans: [SUBSCRIPTION_PLANS.plus, SUBSCRIPTION_PLANS.pro],
  });
});

// POST /api/premium/upgrade/:userId — eski istemci yolu.
// Artık gövdedeki "tier" değerine GÜVENMEZ; RevenueCat'ten doğrulayıp yazar.
router.post('/upgrade/:userId', handleSync);

// GET /premium/plan-adjustment/:userId
router.get('/plan-adjustment/:userId', async (req, res, next) => {
  try {
    const userId = req.user.id;
    if (!userId) return res.status(400).json({ error: 'invalid_user_id' });
    const user = await loadUser(userId);
    if (!paidGuard(user, res)) return;
    const last7 = await loadLast7(user);
    res.json(computePlanAdjustment(user, last7));
  } catch (err) { next(err); }
});

// POST /premium/plan-adjustment/:userId/apply
//   body: { calorie_target, protein_target }  — both required, must match the suggestion
router.post('/plan-adjustment/:userId/apply', async (req, res, next) => {
  try {
    const userId = req.user.id;
    if (!userId) return res.status(400).json({ error: 'invalid_user_id' });

    const user = await loadUser(userId);
    if (!paidGuard(user, res)) return;

    const calorie_target = Math.round(Number(req.body?.calorie_target));
    const protein_target = Math.round(Number(req.body?.protein_target));
    if (!Number.isFinite(calorie_target) || !Number.isFinite(protein_target)) {
      return res.status(400).json({ error: 'invalid_targets' });
    }
    // Güvenlik sınırları: 1200 kcal altı ve aşırı protein hedefleri kabul edilmez
    if (calorie_target < 1200 || calorie_target > 5000 || protein_target < 30 || protein_target > 350) {
      return res.status(400).json({ error: 'targets_out_of_safe_range' });
    }

    // Recompute carbs target from the calorie + protein + fat split (mirrors the
    // nutrition.js logic so the plan-generator still gets sensible macros).
    const fatRatio = user.goal === 'fat_loss' ? 0.30 : 0.25;
    const fats = Math.round((calorie_target * fatRatio) / 9);
    const remaining = calorie_target - protein_target * 4 - fats * 9;
    const carbs = Math.max(0, Math.round(remaining / 4));

    const r = await db.query(
      `UPDATE users
          SET calorie_target = $1, protein_target = $2, carbs_target = $3, fats_target = $4
        WHERE id = $5
        RETURNING *`,
      [calorie_target, protein_target, carbs, fats, userId]
    );
    res.json({ ok: true, user: publicUser(r.rows[0]) });
  } catch (err) { next(err); }
});

// POST /premium/meal-swap/:userId/:slot
//   body: { reason?: string }  → returns 3 alternative meals (no DB write)
router.post('/meal-swap/:userId/:slot', async (req, res, next) => {
  try {
    const userId = req.user.id;
    const slot = String(req.params.slot);
    if (!userId)                return res.status(400).json({ error: 'invalid_user_id' });
    if (!SLOTS.includes(slot))  return res.status(400).json({ error: 'invalid_slot' });

    const user = await loadUser(userId);
    if (!paidGuard(user, res)) return;
    if (!consentGuard(user, req, res)) return;

    const planR = await db.query(
      `SELECT ${slot}_snapshot AS snap FROM meal_plans
        WHERE user_id = $1 AND plan_date = ${ACTIVE_DATE_SQL}`,
      [userId]
    );
    const snap = planR.rows[0]?.snap;
    if (!snap) {
      return res.status(404).json({ error: 'meal_not_found_for_slot' });
    }

    const reason = (req.body && typeof req.body.reason === 'string') ? req.body.reason.slice(0, 200) : null;
    const result = await suggestSwap({ user, slot, currentMeal: snap, reason, language: resolveLang(req) });

    if (!result || result.source === 'error') {
      return res.status(503).json({ error: 'swap_unavailable' });
    }
    if (result.source === 'rate_limited') {
      return res.status(200).json({
        alternatives: [],
        status: 'rate_limited',
        message: 'AI günlük kullanım limiti doldu. Birkaç saat sonra dene.',
      });
    }
    // Sağlık / alerji / sevmediği besin güvenlik filtresi
    const safetyProfile = buildSafetyProfile(user);
    result.alternatives = (result.alternatives || []).filter((m) => findMealViolations(m, safetyProfile).length === 0);
    if (result.alternatives.length === 0) {
      return res.status(200).json({
        alternatives: [],
        status: 'no_valid_alternatives',
        message: 'Uygun alternatif üretilemedi. Tekrar dene.',
      });
    }
    res.json({ alternatives: result.alternatives, source: result.source });
  } catch (err) { next(err); }
});

// POST /premium/meal-swap/:userId/:slot/apply
//   body: { meal: { name, description, calories, protein_g, carbs_g, fats_g, tags? } }
router.post('/meal-swap/:userId/:slot/apply', async (req, res, next) => {
  try {
    const userId = req.user.id;
    const slot = String(req.params.slot);
    if (!userId)                return res.status(400).json({ error: 'invalid_user_id' });
    if (!SLOTS.includes(slot))  return res.status(400).json({ error: 'invalid_slot' });

    const user = await loadUser(userId);
    if (!paidGuard(user, res)) return;

    const meal = req.body?.meal;
    if (!meal || !meal.name) return res.status(400).json({ error: 'meal_required' });
    const violations = findMealViolations(meal, buildSafetyProfile(user));
    if (violations.length > 0) {
      return res.status(422).json({ error: 'unsafe_meal', conflicts: violations.map((v) => v.term) });
    }

    const snapshot = {
      slot,
      category: slot,
      name: String(meal.name).slice(0, 80),
      description: String(meal.description || '').slice(0, 240),
      calories: Math.round(Number(meal.calories) || 0),
      protein_g: Number(meal.protein_g) || 0,
      carbs_g: Number(meal.carbs_g) || 0,
      fats_g: Number(meal.fats_g) || 0,
      tags: Array.isArray(meal.tags) ? meal.tags.slice(0, 4).map(String) : [],
      ingredients: Array.isArray(meal.ingredients) ? meal.ingredients.map(String).slice(0, 12) : [],
      image_url: null,
      source: 'ai_swap',
    };

    // Grow the catalog (best-effort, never overwrite an existing canonical row).
    await db.query(
      `INSERT INTO meals (name, category, calories, protein_g, carbs_g, fats_g, description, tags)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (name) DO NOTHING`,
      [snapshot.name, slot, snapshot.calories, snapshot.protein_g, snapshot.carbs_g, snapshot.fats_g, snapshot.description, snapshot.tags]
    );

    // Update today's plan snapshot for this slot. Reset the slot's done flag since
    // we just swapped the meal — it counts as not-eaten again.
    const r = await db.query(
      `UPDATE meal_plans
          SET ${slot}_snapshot = $1,
              ${slot}_id = NULL,
              ${slot}_done = FALSE
        WHERE user_id = $2 AND plan_date = ${ACTIVE_DATE_SQL}
        RETURNING *`,
      [snapshot, userId]
    );
    if (r.rows.length === 0) return res.status(404).json({ error: 'plan_not_found' });

    res.json({ ok: true, slot, snapshot });
  } catch (err) { next(err); }
});

// POST /premium/eating-out/:userId  body: { venue: 'doner' | 'kebap' | ... }
router.post('/eating-out/:userId', async (req, res, next) => {
  try {
    const userId = req.user.id;
    if (!userId) return res.status(400).json({ error: 'invalid_user_id' });
    const user = await loadUser(userId);
    if (!paidGuard(user, res)) return;
    if (!consentGuard(user, req, res)) return;

    const venue = String(req.body?.venue || '');
    if (!venue) return res.status(400).json({ error: 'venue_required' });

    // Compute today's remaining macros from completed meals.
    const planR = await db.query(
      `SELECT
         breakfast_done, lunch_done, dinner_done, snack_done,
         breakfast_snapshot, lunch_snapshot, dinner_snapshot, snack_snapshot
       FROM meal_plans WHERE user_id = $1 AND plan_date = ${ACTIVE_DATE_SQL}`,
      [userId]
    );
    const eaten = planR.rows[0] ? sumCompletedFromPlan(planR.rows[0]) : { calories: 0, protein: 0 };
    const remainingCal     = Math.max(0, (user.calorie_target || 0) - eaten.calories);
    const remainingProtein = Math.max(0, (user.protein_target || 0) - eaten.protein);

    const result = await recommendEatingOut({
      user, venue,
      remainingCal,
      remainingProtein: Math.round(remainingProtein),
      language: resolveLang(req),
    });

    if (result.error) {
      if (result.error === 'rate_limited') {
        return res.status(200).json({
          status: 'rate_limited',
          message: 'AI günlük kullanım limiti doldu. Birkaç saat sonra dene.',
        });
      }
      if (result.error === 'invalid_venue') {
        return res.status(400).json({ error: 'invalid_venue' });
      }
      if (result.error === 'no_safe_option') {
        return res.status(200).json({
          status: 'no_safe_option',
          message: resolveLang(req) === 'en'
            ? 'No option at this venue fits your allergies/health conditions safely. Try another venue.'
            : 'Bu mekânda alerjine/sağlık durumuna güvenle uyan bir seçenek bulunamadı. Başka bir mekân dene.',
        });
      }
      return res.status(503).json({ error: result.error });
    }

    res.json({
      ...result,
      context: { remaining_kcal: remainingCal, remaining_protein_g: Math.round(remainingProtein) },
    });
  } catch (err) { next(err); }
});

// GET /premium/plan-rationale/:userId  — pure deterministic explanation
router.get('/plan-rationale/:userId', async (req, res, next) => {
  try {
    const userId = req.user.id;
    if (!userId) return res.status(400).json({ error: 'invalid_user_id' });
    const user = await loadUser(userId);
    if (!paidGuard(user, res)) return;
    res.json(buildPlanRationale(user, resolveLang(req)));
  } catch (err) { next(err); }
});

// GET /premium/goal-simulation/:userId  — projection at current pace (PRO)
router.get('/goal-simulation/:userId', async (req, res, next) => {
  try {
    const userId = req.user.id;
    if (!userId) return res.status(400).json({ error: 'invalid_user_id' });
    const user = await loadUser(userId);
    if (!proOnlyGuard(user, res)) return;

    const r = await db.query(
      `SELECT log_date, weight_kg FROM daily_logs
        WHERE user_id = $1 AND weight_kg IS NOT NULL
          AND log_date >= ${ACTIVE_DATE_SQL} - INTERVAL '14 days'
        ORDER BY log_date ASC`,
      [userId]
    );
    res.json(simulate(user, r.rows));
  } catch (err) { next(err); }
});

// POST /premium/goal-simulation/:userId/target  — set target_weight_kg (PRO)
router.post('/goal-simulation/:userId/target', async (req, res, next) => {
  try {
    const userId = req.user.id;
    if (!userId) return res.status(400).json({ error: 'invalid_user_id' });
    const user = await loadUser(userId);
    if (!proOnlyGuard(user, res)) return;

    const raw = req.body?.target_weight_kg;
    const n = Number(raw);
    if (!Number.isFinite(n) || n < 30 || n > 250) {
      return res.status(400).json({ error: 'target_out_of_range', message: 'Hedef kilo 30 – 250 kg arasında olmalı.' });
    }
    await db.query('UPDATE users SET target_weight_kg = $1 WHERE id = $2', [n, userId]);
    res.json({ ok: true, target_weight_kg: n });
  } catch (err) { next(err); }
});

// POST /premium/crisis/:userId  body: { kind: 'ate_out' | 'cheat_meal' | ... }
router.post('/crisis/:userId', async (req, res, next) => {
  try {
    const userId = req.user.id;
    if (!userId) return res.status(400).json({ error: 'invalid_user_id' });
    const user = await loadUser(userId);
    if (!paidGuard(user, res)) return;

    const kind = String(req.body?.kind || '');
    if (!kind) return res.status(400).json({ error: 'kind_required' });

    // Remaining macros from today's plan completion
    const planR = await db.query(
      `SELECT
         breakfast_done, lunch_done, dinner_done, snack_done,
         breakfast_snapshot, lunch_snapshot, dinner_snapshot, snack_snapshot
       FROM meal_plans WHERE user_id = $1 AND plan_date = ${ACTIVE_DATE_SQL}`,
      [userId]
    );
    const eaten = planR.rows[0] ? sumCompletedFromPlan(planR.rows[0]) : { calories: 0, protein: 0 };
    const remainingCal     = Math.max(0, (user.calorie_target || 0) - eaten.calories);
    const remainingProtein = Math.max(0, (user.protein_target || 0) - Math.round(eaten.protein));

    const result = await buildCrisisResponse({
      user,
      kind,
      remainingCal,
      remainingProtein,
      allowAi: Boolean(user.ai_consent_at),
      language: resolveLang(req),
    });
    if (result.error) {
      return res.status(400).json({ error: result.error });
    }
    res.json(result);
  } catch (err) { next(err); }
});

function sumCompletedFromPlan(plan) {
  let cal = 0, pro = 0;
  for (const slot of SLOTS) {
    if (!plan[`${slot}_done`]) continue;
    const snap = plan[`${slot}_snapshot`];
    if (snap && typeof snap === 'object') {
      cal += Number(snap.calories  || 0);
      pro += Number(snap.protein_g || 0);
    }
  }
  return { calories: cal, protein: pro };
}

// GET /premium/weekly-report/:userId (PRO)
router.get('/weekly-report/:userId', async (req, res, next) => {
  try {
    const userId = req.user.id;
    if (!userId) return res.status(400).json({ error: 'invalid_user_id' });
    const user = await loadUser(userId);
    if (!proOnlyGuard(user, res)) return;
    const last7 = await loadLast7(user);
    const report = await buildWeeklyReport(user, last7, {
      allowAi: Boolean(user.ai_consent_at),
      language: resolveLang(req),
    });
    res.json(report);
  } catch (err) { next(err); }
});

module.exports = router;
// backend/src/routes/dashboard.js
const express = require('express');
const db = require('../db');
const { ACTIVE_DATE_SQL } = require('../utils/time');
const { effectiveTier } = require('../services/subscription');

const router = express.Router();

// GET /api/dashboard?userId=...   (userId, token'daki kullanıcıya bağlanır — bkz. bindUserScope)
router.get('/', async (req, res) => {
  const userId = req.user.id;

  try {
    const userRes = await db.query(
      `SELECT id, name, email, calorie_target, protein_target, carbs_target, fats_target, goal,
              COALESCE(weight_kg, 70.0)::numeric(5,1) AS weight_kg,
              COALESCE(height_cm, 175.0)::numeric(5,1) AS height_cm,
              birth_date,
              COALESCE(EXTRACT(YEAR FROM AGE(CURRENT_DATE, birth_date))::INT, age, 25) AS age,
              gender, occupation, is_premium, subscription_tier, subscription_expires_at, premium_expires_at,
              subscription_source, -- effectiveTier bu kolon olmadan her ücretli planı 'free' sayar
              is_admin, ai_consent_at, auth_provider,
              health_conditions, allergies, disliked_foods,
              waist_cm, arm_cm, shoulder_cm, right_leg_cm, left_leg_cm, chest_cm, hip_cm, workout_days_per_week
         FROM users WHERE id = $1`,
      [userId]
    );
    if (userRes.rows.length === 0) return res.status(404).json({ error: 'Kullanıcı bulunamadı.' });

    const raw = userRes.rows[0];
    const tier = effectiveTier(raw);
    const user = {
      ...raw,
      subscription_tier: tier,
      is_premium: tier !== 'free',
      isPro: tier === 'pro',
      is_admin: Boolean(raw.is_admin),
    };
    delete user.premium_expires_at;
    delete user.subscription_source;

    const [mealsSum, water] = await Promise.all([
      db.query(
        `SELECT COALESCE(SUM(calories), 0)::int AS total_calories,
                COALESCE(SUM(protein_g), 0)::numeric(7,1) AS total_protein,
                COALESCE(SUM(carbs_g), 0)::numeric(7,1) AS total_carbs,
                COALESCE(SUM(fats_g), 0)::numeric(7,1) AS total_fats
           FROM food_logs
          WHERE user_id = $1 AND log_date = ${ACTIVE_DATE_SQL}`,
        [userId]
      ),
      db.query(
        `SELECT COALESCE(water_ml, 0) AS water_ml FROM daily_logs
          WHERE user_id = $1 AND log_date = ${ACTIVE_DATE_SQL} LIMIT 1`,
        [userId]
      ),
    ]);

    const row = mealsSum.rows[0] || {};
    return res.json({
      user,
      waterConsumed: Number(water.rows[0]?.water_ml || 0),
      caloriesConsumed: Math.round(Number(row.total_calories || 0)),
      proteinConsumed: Math.round(Number(row.total_protein || 0)),
      carbsConsumed: Math.round(Number(row.total_carbs || 0)),
      fatConsumed: Math.round(Number(row.total_fats || 0)),
      caloriesTarget: Number(user.calorie_target || 2200),
      proteinTarget: Number(user.protein_target || 120),
      carbsTarget: Number(user.carbs_target || 250),
      fatTarget: Number(user.fats_target || 70),
    });
  } catch (err) {
    console.error('Dashboard getirme kritik hatası:', err.message);
    return res.status(500).json({ error: 'Dashboard verisi alınamadı.' });
  }
});

// POST /api/dashboard/water/add  body: { amount }
router.post('/water/add', async (req, res) => {
  const amount = Math.round(Number(req.body?.amount ?? 250));
  if (!Number.isFinite(amount) || amount <= 0 || amount > 2000) {
    return res.status(400).json({ error: 'Geçersiz su miktarı (1–2000 ml).' });
  }
  try {
    const result = await db.query(
      `INSERT INTO daily_logs (user_id, log_date, water_ml)
       VALUES ($1, ${ACTIVE_DATE_SQL}, $2)
       ON CONFLICT (user_id, log_date)
       DO UPDATE SET water_ml = COALESCE(daily_logs.water_ml, 0) + EXCLUDED.water_ml, updated_at = NOW()
       RETURNING water_ml`,
      [req.user.id, amount]
    );
    const updated = Number(result.rows[0]?.water_ml || 0);
    return res.json({ success: true, water_ml: updated, waterConsumed: updated });
  } catch (err) {
    console.error('Su ekleme hatası:', err.message);
    return res.status(500).json({ error: 'Su kaydedilemedi.' });
  }
});

module.exports = router;

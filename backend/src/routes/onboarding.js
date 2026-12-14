// backend/src/routes/onboarding.js
// Eski sürüm var olmayan kolonlara (height, weight, target_weight) yazıyor ve 500 dönüyordu.
const express = require('express');
const db = require('../db');
const { ACTIVE_DATE_SQL } = require('../utils/time');
const { publicUser } = require('../middleware/auth');
const { recalculateUserTargets } = require('../services/bodyMetrics');

const router = express.Router();

function num(v) {
  if (v === undefined || v === null || v === '') return null;
  const n = parseFloat(String(v).replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

router.post('/complete', async (req, res) => {
  const b = req.body || {};
  const userId = req.user.id;
  const height = num(b.height_cm ?? b.height);
  const weight = num(b.weight_kg ?? b.weight);
  const target = num(b.target_weight_kg ?? b.target_weight);

  try {
    const result = await db.query(
      `UPDATE users SET
         gender = COALESCE($1, gender),
         height_cm = COALESCE($2, height_cm),
         weight_kg = COALESCE($3, weight_kg),
         target_weight_kg = COALESCE($4, target_weight_kg),
         goal = COALESCE($5, goal),
         birth_date = COALESCE($6, birth_date),
         waist_cm = COALESCE($7, waist_cm),
         arm_cm = COALESCE($8, arm_cm),
         shoulder_cm = COALESCE($9, shoulder_cm),
         right_leg_cm = COALESCE($10, right_leg_cm),
         left_leg_cm = COALESCE($11, left_leg_cm),
         chest_cm = COALESCE($12, chest_cm),
         hip_cm = COALESCE($13, hip_cm),
         workout_days_per_week = COALESCE($14, workout_days_per_week),
         workout_hours_per_day = COALESCE($15, workout_hours_per_day),
         occupation = COALESCE($16, occupation),
         work_activity_level = COALESCE($17, work_activity_level),
         is_onboarded = TRUE,
         updated_at = NOW()
       WHERE id = $18
       RETURNING *`,
      [
        b.gender || null,
        height,
        weight,
        target,
        b.goal || null,
        b.birth_date || null,
        num(b.waist_cm),
        num(b.arm_cm),
        num(b.shoulder_cm),
        num(b.right_leg_cm),
        num(b.left_leg_cm),
        num(b.chest_cm),
        num(b.hip_cm),
        b.workout_days_per_week != null ? parseInt(b.workout_days_per_week, 10) : null,
        num(b.workout_hours_per_day),
        b.occupation || null,
        b.work_activity_level || null,
        userId,
      ]
    );

    // Kilo ve bel günlük kayda da yazılır (haftalık/aylık raporlardaki kilo-bel trendi için)
    const waist = num(b.waist_cm);
    if (weight || waist) {
      await db.query(
        `INSERT INTO daily_logs (user_id, log_date, weight_kg, waist_cm)
         VALUES ($1, ${ACTIVE_DATE_SQL}, $2, $3)
         ON CONFLICT (user_id, log_date) DO UPDATE
           SET weight_kg = COALESCE(EXCLUDED.weight_kg, daily_logs.weight_kg),
               waist_cm  = COALESCE(EXCLUDED.waist_cm, daily_logs.waist_cm),
               updated_at = NOW()`,
        [userId, weight, waist]
      );
    }

    // Onboarding'de girilen boy/kilo/bel/kalça/hedef ile kalori ve makro hedefleri hesaplanır
    const user = result.rows[0] ? await recalculateUserTargets(db, result.rows[0]) : result.rows[0];
    return res.json({ success: true, user: publicUser(user) });
  } catch (error) {
    console.error('Onboarding hata:', error.message);
    return res.status(500).json({ error: 'Profil kaydedilemedi.' });
  }
});

module.exports = router;

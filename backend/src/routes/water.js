// backend/src/routes/water.js
const express = require('express');
const router = express.Router();
const db = require('../db');

router.post('/add', async (req, res) => {
  const userId = Number(req.body?.userId);
  const amount = Number(req.body?.amount) || 250;

  if (!userId) {
    return res.status(400).json({ error: 'userId gerekli' });
  }

  try {
    const today = new Date().toISOString().split('T')[0];

    const result = await db.query(
      `INSERT INTO daily_logs (user_id, log_date, water_ml)
       VALUES ($1, $2::date, $3)
       ON CONFLICT (user_id, log_date)
       DO UPDATE SET water_ml = COALESCE(daily_logs.water_ml, 0) + EXCLUDED.water_ml
       RETURNING water_ml`,
      [userId, today, amount]
    );

    return res.json({
      success: true,
      waterConsumed: result.rows[0]?.water_ml ?? amount,
    });
  } catch (err) {
    console.error('Su ekleme hatası:', err.message);
    return res.status(500).json({ error: 'Su kaydedilemedi' });
  }
});

module.exports = router;
// backend/src/routes/water.js
// iPhone (HomeScreen) ve Apple Watch bu yolu kullanır. Gün, 03:00 Europe/Istanbul kuralıyla hesaplanır
// (dashboard ile birebir aynı ifade), userId token'dan gelir.
const express = require('express');
const db = require('../db');
const { ACTIVE_DATE_SQL } = require('../utils/time');

const router = express.Router();

router.post('/add', async (req, res) => {
  const amount = Math.round(Number(req.body?.amount ?? 200));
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
    const water = Number(result.rows[0]?.water_ml ?? amount);
    return res.json({ success: true, waterConsumed: water, water_ml: water });
  } catch (err) {
    console.error('Su ekleme hatası:', err.message);
    return res.status(500).json({ error: 'Su kaydedilemedi' });
  }
});

module.exports = router;

// backend/src/routes/progress.js
const express = require('express');
const db = require('../db');
const { ACTIVE_DATE_SQL, APP_TIME_ZONE } = require('../utils/time');
const { generate, isGeminiConfigured } = require('../services/gemini');
const { toList } = require('../services/healthFilter');

const router = express.Router();

function resolveLang(req) {
  const raw = req.body?.language || req.query?.lang || req.headers['accept-language'] || 'tr';
  return String(raw).toLowerCase().startsWith('en') ? 'en' : 'tr';
}

const LOCAL_TIME_SQL = `to_char(created_at AT TIME ZONE '${APP_TIME_ZONE}', 'HH24:MI')`;

// DELETE /api/progress/meal/:id — yalnızca kendi kaydını silebilir
// (/:userId'den ÖNCE tanımlanmalı ki "meal" bir userId gibi yakalanmasın)
router.delete('/meal/:id', async (req, res) => {
  const mealId = Number(req.params.id);
  if (!mealId) return res.status(400).json({ error: 'Geçersiz öğün kimliği.' });
  try {
    const result = await db.query('DELETE FROM food_logs WHERE id = $1 AND user_id = $2 RETURNING *', [mealId, req.user.id]);
    if (result.rows.length === 0) return res.status(404).json({ error: 'Öğün bulunamadı.' });
    return res.json({ success: true, message: 'Öğün başarıyla kaldırıldı.', deletedMeal: result.rows[0] });
  } catch (error) {
    console.error('Öğün silme hatası:', error.message);
    return res.status(500).json({ error: 'Öğün silinirken hata oluştu.' });
  }
});

// GET /api/progress/:userId — günlük, haftalık ve aylık özet (iPhone + Apple Watch)
router.get('/:userId', async (req, res) => {
  const userId = req.user.id;
  const lang = resolveLang(req);

  try {
    const userRes = await db.query(
      'SELECT calorie_target, protein_target, carbs_target, fats_target, goal, name, weight_kg FROM users WHERE id = $1',
      [userId]
    );
    if (userRes.rows.length === 0) {
      return res.status(404).json({ error: lang === 'en' ? 'User not found.' : 'Kullanıcı bulunamadı.' });
    }
    const targets = userRes.rows[0];

    const [totals, meals, weekly, monthly] = await Promise.all([
      db.query(
        `SELECT COALESCE(SUM(calories), 0)::int AS total_calories,
                COALESCE(SUM(protein_g), 0)::numeric(7,1) AS total_protein,
                COALESCE(SUM(carbs_g), 0)::numeric(7,1) AS total_carbs,
                COALESCE(SUM(fats_g), 0)::numeric(7,1) AS total_fats
           FROM food_logs WHERE user_id = $1 AND log_date = ${ACTIVE_DATE_SQL}`,
        [userId]
      ),
      db.query(
        `SELECT id, food_name, calories, protein_g, carbs_g, fats_g, ${LOCAL_TIME_SQL} AS time
           FROM food_logs WHERE user_id = $1 AND log_date = ${ACTIVE_DATE_SQL}
          ORDER BY created_at DESC`,
        [userId]
      ),
      db.query(
        `SELECT log_date, COALESCE(SUM(calories), 0)::int AS calories, COALESCE(SUM(protein_g), 0)::numeric(7,1) AS protein
           FROM food_logs WHERE user_id = $1 AND log_date >= ${ACTIVE_DATE_SQL} - INTERVAL '6 days'
          GROUP BY log_date ORDER BY log_date ASC`,
        [userId]
      ),
      db.query(
        `SELECT COUNT(DISTINCT log_date)::int AS logged_days,
                COALESCE(AVG(day_cals), 0)::int AS avg_daily_calories,
                COALESCE(AVG(day_pro), 0)::numeric(7,1) AS avg_daily_protein
           FROM (
             SELECT log_date, SUM(calories) AS day_cals, SUM(protein_g) AS day_pro
               FROM food_logs WHERE user_id = $1 AND log_date >= ${ACTIVE_DATE_SQL} - INTERVAL '30 days'
              GROUP BY log_date
           ) sub`,
        [userId]
      ),
    ]);

    return res.json({
      targets,
      today: { totals: totals.rows[0], meals: meals.rows },
      weeklyTrend: weekly.rows,
      monthlyStats: monthly.rows[0],
    });
  } catch (error) {
    console.error('Progress API Error:', error.message);
    return res.status(500).json({ error: lang === 'en' ? 'Could not fetch progress data.' : 'Gelişim verisi alınamadı.' });
  }
});

// POST /api/progress/:userId/ai-report  body: { period: 'daily' | 'weekly' | 'monthly' }
router.post('/:userId/ai-report', async (req, res) => {
  const userId = req.user.id;
  const lang = resolveLang(req);
  const period = ['daily', 'weekly', 'monthly'].includes(req.body?.period) ? req.body.period : 'daily';

  try {
    const uRes = await db.query('SELECT * FROM users WHERE id = $1', [userId]);
    const u = uRes.rows[0];
    if (!u) return res.status(404).json({ error: lang === 'en' ? 'User not found.' : 'Kullanıcı bulunamadı.' });

    if (!u.ai_consent_at) {
      return res.status(403).json({
        error: lang === 'en' ? 'Please allow AI processing in Profile → Privacy to generate reports.' : 'Rapor için Profil → Gizlilik bölümünden AI işleme iznini vermelisin.',
        code: 'AI_CONSENT_REQUIRED',
      });
    }
    if (!isGeminiConfigured()) {
      return res.status(503).json({ error: lang === 'en' ? 'AI service unavailable.' : 'AI servisi şu an kullanılamıyor.', code: 'AI_UNAVAILABLE' });
    }

    let dataBlock;
    if (period === 'daily') {
      const [t, m] = await Promise.all([
        db.query(
          `SELECT COALESCE(SUM(calories),0)::int AS total_calories, COALESCE(SUM(protein_g),0)::numeric(7,1) AS total_protein
             FROM food_logs WHERE user_id = $1 AND log_date = ${ACTIVE_DATE_SQL}`,
          [userId]
        ),
        db.query(
          `SELECT food_name, calories, protein_g, carbs_g, fats_g, ${LOCAL_TIME_SQL} AS time
             FROM food_logs WHERE user_id = $1 AND log_date = ${ACTIVE_DATE_SQL} ORDER BY created_at ASC`,
          [userId]
        ),
      ]);
      const totals = t.rows[0];
      const calRemaining = Math.max(0, Number(u.calorie_target || 0) - Number(totals.total_calories));
      const proRemaining = Math.max(0, Number(u.protein_target || 0) - Number(totals.total_protein));
      dataBlock = `Daily target: ${u.calorie_target} kcal, ${u.protein_target} g protein
Consumed today: ${totals.total_calories} kcal, ${totals.total_protein} g protein
Remaining: ${calRemaining} kcal, ${proRemaining.toFixed(1)} g protein
Meals today: ${JSON.stringify(m.rows)}`;
    } else {
      const days = period === 'monthly' ? 30 : 7;
      const logs = await db.query(
        `SELECT log_date, SUM(calories)::int AS calories, SUM(protein_g)::numeric(7,1) AS protein
           FROM food_logs WHERE user_id = $1 AND log_date >= ${ACTIVE_DATE_SQL} - ($2 || ' days')::interval
          GROUP BY log_date ORDER BY log_date ASC`,
        [userId, days]
      );
      dataBlock = `Daily target: ${u.calorie_target} kcal, ${u.protein_target} g protein
Last ${days} days: ${JSON.stringify(logs.rows)}`;
    }

    const instruction =
      lang === 'en'
        ? `You are DietCo, a nutrition coach. Write the whole ${period} report in fluent ENGLISH with bold bullet headers (Summary, Remaining Need / Consistency, Recommendation, Reminder). Keep it concise. Respect any allergies/conditions: ${u.health_conditions || 'none'}; allergies: ${toList(u.allergies).join(', ') || 'none'}; disliked: ${toList(u.disliked_foods).join(', ') || 'none'}. Never diagnose.`
        : `Sen DietCo beslenme koçusun. ${period === 'daily' ? 'Günlük' : period === 'weekly' ? 'Haftalık' : 'Aylık'} raporu tamamen akıcı TÜRKÇE, kalın madde başlıklarıyla (Özet, Kalan İhtiyaç / Tutarlılık, Öneri, Hatırlatma) ve kısa yaz. Sağlık durumu: ${u.health_conditions || 'yok'}; alerjiler: ${toList(u.allergies).join(', ') || 'yok'}; sevmediği besinler: ${toList(u.disliked_foods).join(', ') || 'yok'} — bunlara kesinlikle uy. Asla teşhis koyma.`;

    const { text } = await generate({
      contents: `${instruction}\n\nClient: ${u.name || ''} | Goal: ${u.goal || ''}\n${dataBlock}`,
      timeoutMs: 22000,
      maxOutputTokens: 1200,
    });
    return res.json({ report: text });
  } catch (error) {
    console.error('AI Report Error:', error.code || error.message);
    return res.status(503).json({
      error: lang === 'en' ? 'Could not generate the report right now. Please try again.' : 'Rapor şu an üretilemedi. Lütfen tekrar dene.',
      code: 'AI_UNAVAILABLE',
    });
  }
});

module.exports = router;

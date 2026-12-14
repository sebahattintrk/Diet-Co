// backend/src/routes/progress.js
const express = require('express');
const db = require('../db');
const { ACTIVE_DATE_SQL, APP_TIME_ZONE } = require('../utils/time');
const { generate, isGeminiConfigured } = require('../services/gemini');
const { loadDailySeries, summarizeSeries } = require('../services/dailySeries');
const {
  PERIOD_DAYS,
  REPORT_SCHEMA,
  buildPrompt,
  ruleBasedSections,
  sanitizeSections,
  sectionsToText,
} = require('../services/progressReport');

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

    const [totals, meals, series30] = await Promise.all([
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
      // Tek seri: son 30 gün (bugün dahil). Haftalık = son 7 gün. Önceki aylık sorgu 31 gün kapsıyordu.
      loadDailySeries(db, userId, 30),
    ]);

    const series7 = series30.slice(-7);
    const weekly = summarizeSeries(targets, series7, { partialLastDay: true });
    const monthly = summarizeSeries(targets, series30, { partialLastDay: true });

    return res.json({
      targets,
      today: { totals: totals.rows[0], meals: meals.rows },
      // Eski biçim (yalnızca kayıtlı günler) korunur: iPhone + Apple Watch grafiği
      weeklyTrend: series7
        .filter((r) => r.calories > 0)
        .map((r) => ({ log_date: r.log_date, calories: r.calories, protein: r.protein })),
      monthlyStats: {
        logged_days: monthly.logged_days,
        avg_daily_calories: monthly.avg_calories || 0,
        avg_daily_protein: monthly.avg_protein || 0,
      },
      // Yeni: hesaplanmış haftalık / aylık özet (kilo, bel, uyum, makrolar)
      weeklySummary: weekly,
      monthlySummary: monthly,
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

    // Sayılar her zaman sunucuda hesaplanır (gün gün seri: food_logs + kilo/bel/su)
    const series = await loadDailySeries(db, userId, PERIOD_DAYS[period]);
    const summary = summarizeSeries(u, series, { partialLastDay: period !== 'daily' });
    let today = null;
    if (period === 'daily') {
      const m = await db.query(
        `SELECT food_name, calories, protein_g, carbs_g, fats_g, ${LOCAL_TIME_SQL} AS time
           FROM food_logs WHERE user_id = $1 AND log_date = ${ACTIVE_DATE_SQL} ORDER BY created_at ASC`,
        [userId]
      );
      const row = series[series.length - 1] || {};
      today = {
        calories: Number(row.calories) || 0,
        protein: Number(row.protein) || 0,
        carbs: Number(row.carbs) || 0,
        fats: Number(row.fats) || 0,
        meals: m.rows,
      };
    }
    const ctx = { period, user: u, summary, today, lang };

    // AI izni yoksa / AI yapılandırılmamışsa / yanıt vermezse kural tabanlı rapor (ekran hata vermez)
    let sections = null;
    let source = 'gemini';
    let notice = null;
    if (!u.ai_consent_at) {
      notice =
        lang === 'en'
          ? 'Allow AI processing in Profile → Privacy for personalised AI commentary.'
          : 'Kişiselleştirilmiş AI yorumu için Profil → Gizlilik bölümünden AI işleme iznini verebilirsin.';
    } else if (isGeminiConfigured()) {
      try {
        const { json } = await generate({
          contents: buildPrompt(ctx),
          schema: REPORT_SCHEMA,
          timeoutMs: 22000,
          maxOutputTokens: 1200,
        });
        sections = sanitizeSections(json);
        if (!sections.length) sections = null;
      } catch (aiErr) {
        console.warn('AI Report fallback:', aiErr.code || aiErr.message);
      }
    }
    if (!sections) {
      sections = ruleBasedSections(ctx);
      source = 'rule_engine';
    }

    return res.json({
      period,
      source,
      notice,
      sections,
      metrics: summary,
      // Eski uygulama sürümleri bu metni "* **Başlık**:" satırlarına bölerek gösterir
      report: sectionsToText(sections),
    });
  } catch (error) {
    console.error('AI Report Error:', error.code || error.message);
    return res.status(503).json({
      error: lang === 'en' ? 'Could not generate the report right now. Please try again.' : 'Rapor şu an üretilemedi. Lütfen tekrar dene.',
      code: 'AI_UNAVAILABLE',
    });
  }
});

module.exports = router;

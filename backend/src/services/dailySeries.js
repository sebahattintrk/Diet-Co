// backend/src/services/dailySeries.js
// Günlük / haftalık / aylık raporların ORTAK veri kaynağı.
//
// Sorun: yenen besinler food_logs'a (AI Koç, Plan "hızlı öğün", fotoğraf) yazılıyor; premium haftalık
// rapor, plan ayarlaması ve bildirimler ise daily_logs.calories_eaten / protein_eaten / compliance
// kolonlarını okuyordu. Bu kolonlara pratikte hiç yazılmadığından (compliance'a hiç yazılmıyordu)
// protein ortalaması ve uyum hep "veri yok" çıkıyordu.
//
// Çözüm: her gün için food_logs toplamı + daily_logs (kilo, bel, su) tek seride birleştirilir;
// uyum (compliance) gerçek alım ile hedeften hesaplanır.

const { ACTIVE_DATE_SQL } = require('../utils/time');

/**
 * Son `days` günün (bugün dahil) gün gün serisi. Veri olmayan günler de sıfır/null ile döner.
 */
async function loadDailySeries(db, userId, days) {
  const n = Math.max(1, Math.min(366, parseInt(days, 10) || 7));
  const r = await db.query(
    `WITH bounds AS (SELECT ${ACTIVE_DATE_SQL} AS today),
          days AS (
            SELECT gs::date AS log_date
              FROM bounds, generate_series(bounds.today - ($2::int - 1), bounds.today, INTERVAL '1 day') gs
          ),
          food AS (
            SELECT log_date,
                   SUM(calories)::int                 AS calories,
                   COALESCE(SUM(protein_g), 0)::float AS protein,
                   COALESCE(SUM(carbs_g), 0)::float   AS carbs,
                   COALESCE(SUM(fats_g), 0)::float    AS fats,
                   COUNT(*)::int                      AS items
              FROM food_logs, bounds
             WHERE user_id = $1 AND log_date BETWEEN bounds.today - ($2::int - 1) AND bounds.today
             GROUP BY log_date
          )
     SELECT to_char(d.log_date, 'YYYY-MM-DD')                       AS log_date,
            COALESCE(f.calories, l.calories_eaten, 0)::int           AS calories,
            ROUND(COALESCE(f.protein, l.protein_eaten, 0)::numeric, 1)::float AS protein,
            ROUND(COALESCE(f.carbs, 0)::numeric, 1)::float           AS carbs,
            ROUND(COALESCE(f.fats, 0)::numeric, 1)::float            AS fats,
            COALESCE(f.items, 0)::int                                AS items,
            l.weight_kg::float                                       AS weight_kg,
            l.waist_cm::float                                        AS waist_cm,
            COALESCE(l.water_ml, 0)::int                             AS water_ml
       FROM days d
       LEFT JOIN food f       ON f.log_date = d.log_date
       LEFT JOIN daily_logs l ON l.user_id = $1 AND l.log_date = d.log_date
      ORDER BY d.log_date ASC`,
    [userId, n]
  );
  return r.rows;
}

/** Bir günün uyum skoru (0–100): kalori hedefine yakınlık %60 + protein hedefine ulaşma %40. */
function dayCompliance(row, user) {
  const cal = Number(row.calories) || 0;
  if (cal <= 0) return null;
  const calT = Number(user.calorie_target) || 0;
  const proT = Number(user.protein_target) || 0;
  const calScore = calT > 0 ? (Math.min(cal, calT) / Math.max(cal, calT)) * 100 : 100;
  const proScore = proT > 0 ? Math.min(1, (Number(row.protein) || 0) / proT) * 100 : 100;
  return Math.round(calScore * 0.6 + proScore * 0.4);
}

const hasData = (r) =>
  (Number(r.calories) || 0) > 0 || r.weight_kg != null || r.waist_cm != null || (Number(r.water_ml) || 0) > 0;

/**
 * daily_logs biçiminde (premium haftalık rapor / plan ayarlaması / bildirim kuralları için)
 * yalnızca veri olan günler.
 */
function toLegacyRows(series, user) {
  return series.filter(hasData).map((r) => ({
    log_date: r.log_date,
    weight_kg: r.weight_kg,
    waist_cm: r.waist_cm,
    water_ml: r.water_ml,
    calories_eaten: r.calories,
    protein_eaten: Math.round(Number(r.protein) || 0),
    compliance: dayCompliance(r, user),
  }));
}

const avg = (arr) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null);
const r0 = (n) => (n == null ? null : Math.round(n));
const r1 = (n) => (n == null ? null : Math.round(n * 10) / 10);

/**
 * Rapor metrikleri. Sayılar BURADA hesaplanır; AI yalnızca yorumlar.
 * partialLastDay: serinin son günü (bugün) henüz bitmedi → başka kayıtlı gün varsa ortalamalara,
 * uyuma ve en iyi/en kötü güne katılmaz (yarım gün haftalık ortalamayı düşürmesin).
 */
function summarizeSeries(user, series, { partialLastDay = false } = {}) {
  const days = series.length;
  const allFood = series.filter((r) => (Number(r.calories) || 0) > 0);
  const last = series[series.length - 1];
  const food =
    partialLastDay && last && allFood.length > 1 ? allFood.filter((r) => r !== last) : allFood;
  const calT = Number(user.calorie_target) || 0;
  const proT = Number(user.protein_target) || 0;
  const weights = series.filter((r) => r.weight_kg != null).map((r) => ({ d: r.log_date, v: Number(r.weight_kg) }));
  const waists = series.filter((r) => r.waist_cm != null).map((r) => ({ d: r.log_date, v: Number(r.waist_cm) }));
  const waterDays = series.filter((r) => (Number(r.water_ml) || 0) > 0);
  const compliances = food.map((r) => dayCompliance(r, user)).filter((v) => v != null);

  // Hedefe yakın gün: kalori hedefin ±%10'u içinde
  const onTargetDays = calT > 0 ? food.filter((r) => Math.abs(r.calories - calT) <= calT * 0.1).length : 0;
  const proteinHitDays = proT > 0 ? food.filter((r) => Number(r.protein) >= proT * 0.9).length : 0;

  const sorted = [...food].sort((a, b) => dayCompliance(b, user) - dayCompliance(a, user));
  const delta = (arr) => (arr.length >= 2 ? r1(arr[arr.length - 1].v - arr[0].v) : null);

  return {
    days,
    logged_days: allFood.length,
    missing_days: days - allFood.length,
    today_excluded: food.length !== allFood.length,
    targets: {
      calories: calT,
      protein: proT,
      carbs: Number(user.carbs_target) || 0,
      fats: Number(user.fats_target) || 0,
    },
    avg_calories: r0(avg(food.map((r) => Number(r.calories)))),
    avg_protein: r1(avg(food.map((r) => Number(r.protein)))),
    avg_carbs: r1(avg(food.map((r) => Number(r.carbs)))),
    avg_fats: r1(avg(food.map((r) => Number(r.fats)))),
    avg_water_ml: r0(avg(waterDays.map((r) => Number(r.water_ml)))),
    calorie_ratio_pct: calT > 0 && food.length ? r0((avg(food.map((r) => Number(r.calories))) / calT) * 100) : null,
    on_target_days: onTargetDays,
    protein_hit_days: proteinHitDays,
    compliance_avg: r0(avg(compliances)),
    weight_start: weights[0]?.v ?? null,
    weight_end: weights.length ? weights[weights.length - 1].v : null,
    weight_delta_kg: delta(weights),
    waist_start: waists[0]?.v ?? null,
    waist_end: waists.length ? waists[waists.length - 1].v : null,
    waist_delta_cm: delta(waists),
    best_day: sorted[0] ? { date: sorted[0].log_date, calories: sorted[0].calories, protein: r1(Number(sorted[0].protein)) } : null,
    worst_day:
      sorted.length > 1
        ? { date: sorted[sorted.length - 1].log_date, calories: sorted[sorted.length - 1].calories, protein: r1(Number(sorted[sorted.length - 1].protein)) }
        : null,
  };
}

module.exports = { loadDailySeries, summarizeSeries, toLegacyRows, dayCompliance, hasData };

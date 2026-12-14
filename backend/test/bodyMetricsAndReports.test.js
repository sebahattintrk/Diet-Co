// Vücut ölçüsü tabanlı hedefler + günlük/haftalık/aylık rapor hesapları (saf fonksiyonlar, DB yok).
const test = require('node:test');
const assert = require('node:assert/strict');

const { bodyComposition, computeTargets, bodyProfileText } = require('../src/services/bodyMetrics');
const { buildPlanRationale } = require('../src/services/planRationale');
const { summarizeSeries, toLegacyRows, dayCompliance } = require('../src/services/dailySeries');
const { ruleBasedSections, sanitizeSections, sectionsToText, buildPrompt } = require('../src/services/progressReport');
const { computePlanAdjustment } = require('../src/services/planAdjustment');

const base = {
  gender: 'male', age: 30, height_cm: 180, weight_kg: 90,
  goal: 'fat_loss', workout_days_per_week: 3, work_activity_level: 'sedentary',
};

test('ölçü yoksa Mifflin tabanlı hedef; boy/kilo yoksa null', () => {
  const t = computeTargets(base);
  assert.ok(t.calorie_target > 1500 && t.calorie_target < 3000);
  assert.equal(t.breakdown.bmrMethod, 'mifflin');
  assert.equal(computeTargets({ ...base, weight_kg: null }), null);
  assert.equal(computeTargets({ ...base, height_cm: null }), null);
});

test('bel ölçüsü hedefleri değiştirir: yüksek yağ → daha büyük açık, yağsız kütleye göre protein', () => {
  const lean = computeTargets({ ...base, waist_cm: 82 });
  const high = computeTargets({ ...base, waist_cm: 112 });
  assert.equal(lean.breakdown.bmrMethod, 'mifflin_katch_avg');
  assert.ok(lean.breakdown.composition.bodyFatPct < high.breakdown.composition.bodyFatPct);
  assert.ok(high.calorie_target < lean.calorie_target, 'yüksek yağ oranında açık daha büyük');
  assert.equal(high.breakdown.adjustPct, -22);
  assert.equal(high.breakdown.proteinBasis, 'lean_mass');
  assert.ok(high.protein_target < lean.protein_target, 'protein yağ kütlesine değil yağsız kütleye göre');
});

test('kas kazanımı fazla verir; kalori tabanı korunur; makrolar kaloriyle tutarlı', () => {
  const gain = computeTargets({ ...base, goal: 'muscle_gain', waist_cm: 80 });
  assert.ok(gain.calorie_target > gain.tdee);
  const tiny = computeTargets({ gender: 'female', age: 60, height_cm: 150, weight_kg: 45, goal: 'weight_loss', workout_days_per_week: 0 });
  assert.ok(tiny.calorie_target >= 1200, 'kadın tabanı 1200 kcal');
  for (const t of [gain, tiny, computeTargets({ ...base, waist_cm: 95 })]) {
    const kcal = t.protein_target * 4 + t.carbs_target * 4 + t.fats_target * 9;
    assert.ok(Math.abs(kcal - t.calorie_target) <= 40, `makrolar ${kcal} ≈ ${t.calorie_target}`);
  }
});

test('geçersiz bel ölçüsü (boyun %30\'undan küçük) yok sayılır', () => {
  const c = bodyComposition({ ...base, waist_cm: 20 });
  assert.equal(c.bodyFatPct, null);
  assert.ok(c.bmi > 27 && c.bmi < 28);
});

test('vücut profili metni AI koç ve plan üreticisine ölçüleri taşır', () => {
  const txt = bodyProfileText({ ...base, waist_cm: 100, hip_cm: 104 }, 'tr');
  assert.match(txt, /bel 100 cm/i);
  assert.match(txt, /%\d/);
});

test('Plan Neden Böyle? kayıtlı hedefleri ve gerçek formülü anlatır', () => {
  const t = computeTargets({ ...base, waist_cm: 95 });
  const user = { ...base, waist_cm: 95, ...t };
  const r = buildPlanRationale(user, 'tr');
  assert.equal(r.steps.length, 7);
  assert.equal(r.steps[3].value, `${t.calorie_target} kcal`);
  assert.equal(r.steps[4].value, `${t.protein_target} g`);
  assert.match(r.steps[0].formula, /RFM/);
  const en = buildPlanRationale(user, 'en');
  assert.match(en.summary, /[a-z]/i);
  assert.notEqual(en.steps[0].title, r.steps[0].title);
});

// ── Raporlar ─────────────────────────────────────────────
const user = { ...base, calorie_target: 2000, protein_target: 150, carbs_target: 200, fats_target: 60, waist_cm: 95 };
const day = (d, calories, protein, extra = {}) => ({
  log_date: d, calories, protein, carbs: calories ? 200 : 0, fats: calories ? 60 : 0, items: calories ? 2 : 0,
  weight_kg: null, waist_cm: null, water_ml: 0, ...extra,
});
const week = [
  day('2026-12-08', 0, 0, { weight_kg: 91, waist_cm: 96, water_ml: 2000 }),
  day('2026-12-09', 2000, 150),
  day('2026-12-10', 0, 0),
  day('2026-12-11', 2400, 100),
  day('2026-12-12', 1900, 140, { weight_kg: 90.2, waist_cm: 95 }),
  day('2026-12-13', 0, 0),
  day('2026-12-14', 400, 20), // bugün, gün yarım
];

test('dönem özeti: kayıtlı gün, ortalama, trend, bugünün yarım günü hariç', () => {
  const s = summarizeSeries(user, week, { partialLastDay: true });
  assert.equal(s.days, 7);
  assert.equal(s.logged_days, 4);
  assert.equal(s.missing_days, 3);
  assert.equal(s.today_excluded, true);
  assert.equal(s.avg_calories, 2100); // (2000+2400+1900)/3 — bugünkü 400 kcal hariç
  assert.equal(s.on_target_days, 2);
  assert.equal(s.protein_hit_days, 2);
  assert.equal(s.weight_delta_kg, -0.8);
  assert.equal(s.waist_delta_cm, -1);
  assert.equal(s.best_day.date, '2026-12-09');
  const inc = summarizeSeries(user, week);
  assert.equal(inc.avg_calories, 1675);
});

test('uyum skoru gerçek alımdan hesaplanır (premium rapor / plan ayarlaması artık "veri yok" demez)', () => {
  assert.equal(dayCompliance(day('x', 2000, 150), user), 100);
  assert.equal(dayCompliance(day('x', 0, 0), user), null);
  const rows = toLegacyRows(week, user);
  assert.equal(rows.length, 5, 'yalnızca verisi olan günler');
  assert.ok(rows.filter((r) => r.compliance != null).length === 4);
  const adj = computePlanAdjustment(user, rows);
  assert.ok(adj && typeof adj === 'object');
});

test('kural tabanlı rapor: günlük/haftalık/aylık her zaman başlıklı bölümler üretir', () => {
  const s = summarizeSeries(user, week, { partialLastDay: true });
  const weekly = ruleBasedSections({ period: 'weekly', user, summary: s, today: null, lang: 'tr' });
  assert.deepEqual(weekly.map((x) => x.kind), ['summary', 'consistency', 'body', 'recommendation', 'reminder']);
  assert.match(weekly[0].body, /7 günün 4 gününde/);
  assert.match(weekly[2].body, /kilo -0\.8 kg/);

  const today = { calories: 400, protein: 20, carbs: 40, fats: 10, meals: [{ food_name: 'Yulaf' }] };
  const daily = ruleBasedSections({ period: 'daily', user, summary: summarizeSeries(user, week.slice(-1)), today, lang: 'en' });
  assert.equal(daily[0].kind, 'summary');
  assert.match(daily[1].body, /1600 kcal and 130 g protein left/);

  const empty = ruleBasedSections({ period: 'monthly', user, summary: summarizeSeries(user, [day('a', 0, 0)]), today: null, lang: 'tr' });
  assert.match(empty[0].body, /öğün kaydı yok/);
});

test('AI çıktısı temizlenir; eski istemciler için "* **Başlık**:" metni üretilir', () => {
  const clean = sanitizeSections({
    sections: [
      { kind: 'summary', title: '**Özet**', body: '**İyi** gidiyorsun' },
      { kind: 'bogus', title: 'x', body: 'y' },
      { kind: 'reminder', title: 'Hatırlatma', body: '   ' },
    ],
  });
  assert.deepEqual(clean, [{ kind: 'summary', title: 'Özet', body: 'İyi gidiyorsun' }]);
  assert.equal(sectionsToText(clean), '* **Özet**: İyi gidiyorsun');
  assert.deepEqual(sanitizeSections(null), []);
});

test('AI istemi hesaplanmış sayıları ve vücut profilini içerir', () => {
  const s = summarizeSeries(user, week, { partialLastDay: true });
  const p = buildPrompt({ period: 'weekly', user, summary: s, today: null, lang: 'tr' });
  assert.match(p, /Kayıtlı gün ortalaması: 2100 kcal/);
  assert.match(p, /Kilo: 91 kg → 90\.2 kg/);
  assert.match(p, /Vücut profili:/);
});

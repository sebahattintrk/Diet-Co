// backend/src/services/bodyMetrics.js
// Kalori / makro hedeflerinin TEK hesaplama noktası. Kayıt, onboarding, ölçü güncelleme ve AI Koç'ta
// kilo bildirimi bunu kullanır; "Plan Neden Böyle?" açıklaması da aynı dökümden üretilir.
//
// Kullanılan veriler: cinsiyet, yaş, boy, kilo, bel, kalça, haftalık antrenman günü, iş aktivitesi, hedef.
//  - Vücut yağ oranı: RFM (Relative Fat Mass; Woolcott & Guenther, Sci Rep 2018)
//        RFM = 64 − 20 × (boy / bel) + 12 × (kadın ? 1 : 0)
//    Boyun ölçüsü alınmadığı için US Navy formülü yerine yalnızca boy+bel gerektiren RFM seçildi.
//  - BMR: yağ oranı biliniyorsa Mifflin-St Jeor ile Katch-McArdle (370 + 21.6 × yağsız kütle) ortalaması,
//    bilinmiyorsa Mifflin-St Jeor. (RFM tahmini hatasının tek başına hedefi saptırmaması için ortalama.)
//  - Kalori açığı/fazlası yağ oranına göre ölçeklenir; protein yağsız kütleye göre verilir.
//  - Bel/boy (WHtR ≥ 0.5) ve bel/kalça (WHR ≥ 0.90 E / 0.85 K) bölgesel yağlanma riskini işaretler (WHO).

const GOAL_KIND = {
  weight_loss: 'loss',
  fat_loss: 'loss',
  weight_gain: 'gain',
  muscle_gain: 'gain',
  maintain: 'maintain',
  maintenance: 'maintain',
  recomp: 'maintain',
};

function num(v) {
  if (v === undefined || v === null || v === '') return null;
  const n = typeof v === 'number' ? v : parseFloat(String(v).replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : null;
}

const round = (n) => Math.round(n);
const round1 = (n) => Math.round(n * 10) / 10;

function isFemale(user) {
  return String(user?.gender || '').toLowerCase() === 'female';
}

function ageOf(user, now = new Date()) {
  if (user?.birth_date) {
    const b = new Date(user.birth_date);
    if (!Number.isNaN(b.getTime())) {
      let a = now.getFullYear() - b.getFullYear();
      const m = now.getMonth() - b.getMonth();
      if (m < 0 || (m === 0 && now.getDate() < b.getDate())) a--;
      if (a > 0 && a < 120) return a;
    }
  }
  const a = num(user?.age);
  return a && a < 120 ? a : 24;
}

/** Ölçülerden vücut kompozisyonu. Eksik/uç ölçüde ilgili alan null döner. */
function bodyComposition(user) {
  const female = isFemale(user);
  const height = num(user?.height_cm);
  const weight = num(user?.weight_kg);
  const waist = num(user?.waist_cm);
  const hip = num(user?.hip_cm);

  const bmi = height && weight ? round1(weight / (height / 100) ** 2) : null;
  // Uç değer koruması: bel boyun %30'undan az ya da boydan fazlaysa ölçü hatalıdır
  const waistValid = waist && height && waist >= height * 0.3 && waist <= height;
  const whtr = waistValid ? Math.round((waist / height) * 100) / 100 : null;
  const whr = waistValid && hip && hip >= waist * 0.6 && hip <= waist * 2 ? Math.round((waist / hip) * 100) / 100 : null;

  let bodyFatPct = null;
  if (waistValid) {
    const rfm = 64 - 20 * (height / waist) + (female ? 12 : 0);
    bodyFatPct = round1(Math.min(60, Math.max(female ? 10 : 5, rfm)));
  }
  const leanMassKg = bodyFatPct != null && weight ? round1(weight * (1 - bodyFatPct / 100)) : null;
  const fatMassKg = leanMassKg != null ? round1(weight - leanMassKg) : null;

  // Yağ oranı sınıfı (ACE aralıklarına yakın)
  let fatCategory = null;
  if (bodyFatPct != null) {
    const [lean, fit, avg] = female ? [21, 25, 32] : [14, 18, 25];
    fatCategory = bodyFatPct < lean ? 'athletic' : bodyFatPct < fit ? 'fit' : bodyFatPct < avg ? 'average' : 'high';
  }

  const centralAdiposity =
    (whtr != null && whtr >= 0.5) || (whr != null && whr >= (female ? 0.85 : 0.9));

  return {
    bmi,
    whtr,
    whr,
    bodyFatPct,
    leanMassKg,
    fatMassKg,
    fatCategory,
    centralAdiposity: whtr != null || whr != null ? centralAdiposity : null,
    method: bodyFatPct != null ? 'rfm' : null,
  };
}

function activityMultiplier(user) {
  const days = parseInt(user?.workout_days_per_week, 10) || 0;
  let m = 1.2;
  if (days >= 1 && days <= 2) m = 1.375;
  else if (days >= 3 && days <= 4) m = 1.55;
  else if (days >= 5) m = 1.725;
  const work = String(user?.work_activity_level || '').toLowerCase();
  if (work === 'heavy') m = Math.max(m, 1.725);
  else if (work === 'moderate') m = Math.max(m, 1.55);
  else if (work === 'light') m = Math.max(m, 1.375);
  return { multiplier: m, workoutDays: days, work: work || 'sedentary' };
}

/**
 * Kişiye özel hedefler + her adımın dökümü.
 * Boy/kilo yoksa null döner (hedefler değiştirilmez).
 */
function computeTargets(user, now = new Date()) {
  const weight = num(user?.weight_kg);
  const height = num(user?.height_cm);
  if (!weight || !height) return null;

  const female = isFemale(user);
  const age = ageOf(user, now);
  const comp = bodyComposition(user);
  const goalKind = GOAL_KIND[String(user?.goal || '').toLowerCase()] || 'maintain';

  // 1) BMR
  const mifflin = 10 * weight + 6.25 * height - 5 * age + (female ? -161 : 5);
  const katch = comp.leanMassKg != null ? 370 + 21.6 * comp.leanMassKg : null;
  const bmr = round(katch != null ? (mifflin + katch) / 2 : mifflin);

  // 2) TDEE
  const act = activityMultiplier(user);
  const tdee = round(bmr * act.multiplier);

  // 3) Kalori: açık/fazla yağ oranına göre
  const bf = comp.bodyFatPct;
  const highFat = bf != null && bf >= (female ? 32 : 25);
  const lean = bf != null && bf < (female ? 22 : 15);
  let adjustPct = 0;
  let adjustReason = 'maintain';
  if (goalKind === 'loss') {
    adjustPct = highFat ? -22 : lean ? -12 : -18;
    adjustReason = highFat ? 'loss_high_fat' : lean ? 'loss_lean' : bf != null ? 'loss_moderate' : 'loss_default';
  } else if (goalKind === 'gain') {
    adjustPct = highFat ? 5 : lean ? 15 : 12;
    adjustReason = highFat ? 'gain_high_fat' : lean ? 'gain_lean' : bf != null ? 'gain_moderate' : 'gain_default';
  }
  const floor = female ? 1200 : 1500;
  let calories = round(tdee * (1 + adjustPct / 100));
  const flooredCalories = calories < floor;
  calories = Math.max(floor, calories);

  // 4) Protein: yağsız kütleye göre; bilinmiyorsa BMI>30 için düzeltilmiş kilo
  let proteinBasis;
  let proteinPerKg;
  let proteinBasisKg;
  if (comp.leanMassKg != null) {
    proteinBasis = 'lean_mass';
    proteinBasisKg = comp.leanMassKg;
    proteinPerKg = goalKind === 'loss' ? 2.4 : goalKind === 'gain' ? 2.2 : 2.0;
  } else {
    const bmi = comp.bmi || 0;
    proteinBasis = bmi > 30 ? 'adjusted_weight' : 'body_weight';
    proteinBasisKg = bmi > 30 ? round1(27 * (height / 100) ** 2) : weight;
    proteinPerKg = goalKind === 'maintain' ? 1.6 : 1.8;
  }
  let protein = round(proteinBasisKg * proteinPerKg);
  protein = Math.min(protein, round(weight * 2.2)); // toplam kilo başına üst sınır

  // 5) Yağ: kalorinin %25'i (yağ kaybında %28), en az 0.6 g/kg
  const fatRatio = goalKind === 'loss' ? 0.28 : 0.25;
  let fats = Math.max(round((calories * fatRatio) / 9), round(weight * 0.6));

  // 6) Karbonhidrat: kalan; en az 50 g (gerekirse yağ tabana çekilir)
  let carbs = round((calories - protein * 4 - fats * 9) / 4);
  if (carbs < 50) {
    fats = Math.max(round(weight * 0.6), round((calories - protein * 4 - 50 * 4) / 9));
    carbs = Math.max(0, round((calories - protein * 4 - fats * 9) / 4));
  }

  return {
    bmr,
    tdee,
    calorie_target: calories,
    protein_target: protein,
    carbs_target: carbs,
    fats_target: fats,
    breakdown: {
      age,
      female,
      weight,
      height,
      goalKind,
      bmrMethod: katch != null ? 'mifflin_katch_avg' : 'mifflin',
      mifflin: round(mifflin),
      katch: katch != null ? round(katch) : null,
      activity: act,
      adjustPct,
      adjustReason,
      floor,
      flooredCalories,
      proteinBasis,
      proteinBasisKg,
      proteinPerKg,
      fatRatio,
      composition: comp,
    },
  };
}

// Hedef hesaplamasını etkileyen kullanıcı alanları
const TARGET_INPUT_FIELDS = [
  'weight_kg',
  'height_cm',
  'waist_cm',
  'hip_cm',
  'gender',
  'birth_date',
  'age',
  'goal',
  'workout_days_per_week',
  'work_activity_level',
];

/** Kullanıcının hedeflerini ölçülerine göre yeniden hesaplar ve kaydeder. Güncel satırı döndürür. */
async function recalculateUserTargets(client, userRow) {
  const t = computeTargets(userRow);
  if (!t) return userRow;
  const r = await client.query(
    `UPDATE users
        SET bmr = $1, tdee = $2, calorie_target = $3, protein_target = $4,
            carbs_target = $5, fats_target = $6, updated_at = NOW()
      WHERE id = $7
      RETURNING *`,
    [t.bmr, t.tdee, t.calorie_target, t.protein_target, t.carbs_target, t.fats_target, userRow.id]
  );
  return r.rows[0] || userRow;
}

/** AI istemleri için kısa vücut profili (sayılar hesaplanmış, model uydurmaz). */
function bodyProfileText(user, lang = 'tr') {
  const en = lang === 'en';
  const c = bodyComposition(user);
  const parts = [];
  const cm = (label, v) => (num(v) ? `${label} ${num(v)} cm` : null);
  const measurements = [
    cm(en ? 'waist' : 'bel', user?.waist_cm),
    cm(en ? 'hip' : 'kalça', user?.hip_cm),
    cm(en ? 'chest' : 'göğüs', user?.chest_cm),
    cm(en ? 'arm' : 'kol', user?.arm_cm),
    cm(en ? 'shoulder' : 'omuz', user?.shoulder_cm),
  ].filter(Boolean);
  if (measurements.length) parts.push(`${en ? 'Measurements' : 'Ölçüler'}: ${measurements.join(', ')}`);
  if (c.bmi != null) parts.push(`BMI ${c.bmi}`);
  if (c.bodyFatPct != null) {
    parts.push(
      en
        ? `estimated body fat ${c.bodyFatPct}% (RFM), lean mass ${c.leanMassKg} kg`
        : `tahmini vücut yağı %${c.bodyFatPct} (RFM), yağsız kütle ${c.leanMassKg} kg`
    );
  }
  if (c.whtr != null) parts.push(`${en ? 'waist-to-height' : 'bel/boy'} ${c.whtr}`);
  if (c.whr != null) parts.push(`${en ? 'waist-to-hip' : 'bel/kalça'} ${c.whr}`);
  if (c.centralAdiposity) {
    parts.push(
      en
        ? 'central (abdominal) fat is elevated → favour fibre, low-GI carbs, lean protein; limit added sugar and refined flour'
        : 'bölgesel (karın) yağlanma yüksek → lif, düşük glisemik karbonhidrat ve yağsız proteini öne çıkar; eklenmiş şeker ve rafine unu sınırla'
    );
  }
  return parts.join(' | ');
}

module.exports = {
  bodyComposition,
  computeTargets,
  recalculateUserTargets,
  bodyProfileText,
  activityMultiplier,
  TARGET_INPUT_FIELDS,
  GOAL_KIND,
};

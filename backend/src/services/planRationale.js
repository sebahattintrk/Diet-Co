// Premium feature: Plan Neden Böyle?
//
// Hedeflerin nasıl hesaplandığını, hesabı YAPAN fonksiyonun (services/bodyMetrics.computeTargets)
// kendi dökümünden anlatır. Böylece açıklama ile gerçek sayılar asla ayrışmaz (önceki sürüm
// 2 g/kg, TDEE×0.85, %30 yağ anlatıyor ama 1.8 g/kg, TDEE−450, %25 yağ hesaplıyordu).

const { computeTargets } = require('./bodyMetrics');

const T = {
  tr: {
    goal: { loss: 'yağ / kilo kaybı', gain: 'kas / kilo kazanımı', maintain: 'kilonu koruma' },
    body: 'Vücut Kompozisyonu',
    bodyFormula: 'RFM = 64 − 20 × (boy / bel)' ,
    bodyFormulaFemale: 'RFM = 64 − 20 × (boy / bel) + 12',
    bodyNoWaist: 'Bel ölçüsü girilmediği için yağ oranı tahmin edilemedi; hesap boy ve kilodan yapıldı. Profil → Vücut Ölçüleri’nden belini eklersen plan yağsız kütlene göre kişiselleşir.',
    bmr: 'BMR (Bazal Metabolizma)',
    bmrAvg: 'Mifflin-St Jeor ile Katch-McArdle (yağsız kütle) ortalaması',
    bmrMifflin: 'Mifflin-St Jeor (yaş, kilo, boy, cinsiyet)',
    bmrExp: 'Hiçbir şey yapmadan yaktığın kalori.',
    tdee: 'TDEE (Toplam Günlük Enerji)',
    tdeeExp: (d, w) => `Haftada ${d} gün antrenman ve iş temposu (${w}) için aktivite katsayısı. Bunu yersen kilon sabit kalır.`,
    cal: 'Kalori Hedefi',
    calExp: {
      loss_high_fat: 'Yağ oranın yüksek olduğu için daha geniş (%22) açık güvenli ve hızlı ilerleme sağlar.',
      loss_moderate: 'Orta yağ oranında %18 açık, kas kaybı olmadan haftada ~0.5 kg kayıp hedefler.',
      loss_lean: 'Yağ oranın düşük; kas kaybını önlemek için açığı %12 ile sınırladık.',
      loss_default: '%18 açık uyguladık (bel ölçün girilirse yağ oranına göre ayarlanır).',
      gain_high_fat: 'Yağ oranın yüksek; yağ eklemeden kas için küçük (%5) fazla verdik.',
      gain_moderate: 'Orta yağ oranında %12 fazla, yağsız kas kazanımını destekler.',
      gain_lean: 'Yağ oranın düşük; kas inşası için %15 fazla verdik.',
      gain_default: '%12 fazla uyguladık (bel ölçün girilirse yağ oranına göre ayarlanır).',
      maintain: 'Koruma hedefinde TDEE ile aynı tutuldu.',
    },
    floor: (f) => ` Güvenlik için günlük alt sınır ${f} kcal uygulandı.`,
    protein: 'Protein Hedefi',
    proteinBasis: { lean_mass: 'yağsız kütle', adjusted_weight: 'düzeltilmiş kilo (BMI 27)', body_weight: 'vücut ağırlığı' },
    proteinExp: (basis) =>
      basis === 'lean_mass'
        ? 'Protein yağ dokusuna değil, yağsız kütlene göre verildi: kas korunur/inşa edilir, gereksiz fazla protein olmaz.'
        : basis === 'adjusted_weight'
        ? 'BMI 30 üstünde protein toplam kiloya değil düzeltilmiş kiloya göre verilir (aşırı yüksek hedefi önler).'
        : 'Bel ölçün eklenirse protein yağsız kütlene göre hassaslaşır.',
    fat: 'Yağ Hedefi',
    fatExp: 'Hormonal sağlık için en az 0.6 g/kg korunur.',
    carbs: 'Karbonhidrat Hedefi',
    carbsFormula: 'Kalan kalori (kalori − protein×4 − yağ×9) / 4',
    carbsExp: 'Protein ve yağ sabitlendikten sonra kalan enerji; bulgur, yulaf, tam tahıl, meyve, sebze.',
    custom: ' Not: hedeflerin daha sonra plan ayarlamasıyla güncellendi; gösterilen değerler güncel hedeflerindir.',
    central: ' Bel/boy veya bel/kalça oranın bölgesel (karın) yağlanmaya işaret ediyor; plan lifli ve düşük glisemik karbonhidratlara ağırlık verir.',
    summary: (g, c) => `${g} hedefin için boy, kilo, yaş, aktivite${c ? ' ve bel/kalça ölçülerinden hesaplanan vücut yağ oranını' : 'yı'} kullandık.`,
  },
  en: {
    goal: { loss: 'fat / weight loss', gain: 'muscle / weight gain', maintain: 'weight maintenance' },
    body: 'Body Composition',
    bodyFormula: 'RFM = 64 − 20 × (height / waist)',
    bodyFormulaFemale: 'RFM = 64 − 20 × (height / waist) + 12',
    bodyNoWaist: 'No waist measurement yet, so body fat could not be estimated; targets use height and weight. Add your waist in Profile → Body Measurements to personalise by lean mass.',
    bmr: 'BMR (Basal Metabolic Rate)',
    bmrAvg: 'Average of Mifflin-St Jeor and Katch-McArdle (lean mass)',
    bmrMifflin: 'Mifflin-St Jeor (age, weight, height, sex)',
    bmrExp: 'Calories you burn at rest.',
    tdee: 'TDEE (Total Daily Energy)',
    tdeeExp: (d, w) => `Activity factor for ${d} training days/week and work level (${w}). Eating this keeps your weight stable.`,
    cal: 'Calorie Target',
    calExp: {
      loss_high_fat: 'With higher body fat a larger (22%) deficit is safe and effective.',
      loss_moderate: 'At moderate body fat an 18% deficit targets ~0.5 kg/week without muscle loss.',
      loss_lean: 'You are lean, so the deficit is capped at 12% to protect muscle.',
      loss_default: '18% deficit (adjusted to your body fat once a waist measurement is added).',
      gain_high_fat: 'With higher body fat a small (5%) surplus builds muscle without adding fat.',
      gain_moderate: 'A 12% surplus supports lean muscle gain.',
      gain_lean: 'You are lean, so a 15% surplus supports muscle building.',
      gain_default: '12% surplus (adjusted to your body fat once a waist measurement is added).',
      maintain: 'Kept equal to TDEE for maintenance.',
    },
    floor: (f) => ` A safety minimum of ${f} kcal/day was applied.`,
    protein: 'Protein Target',
    proteinBasis: { lean_mass: 'lean mass', adjusted_weight: 'adjusted weight (BMI 27)', body_weight: 'body weight' },
    proteinExp: (basis) =>
      basis === 'lean_mass'
        ? 'Protein is based on lean mass, not fat tissue: muscle is protected/built without excess protein.'
        : basis === 'adjusted_weight'
        ? 'Above BMI 30 protein uses an adjusted weight to avoid an excessive target.'
        : 'Add your waist measurement to base protein on lean mass.',
    fat: 'Fat Target',
    fatExp: 'At least 0.6 g/kg is kept for hormonal health.',
    carbs: 'Carb Target',
    carbsFormula: 'Remaining calories (kcal − protein×4 − fat×9) / 4',
    carbsExp: 'Energy left after protein and fat; oats, whole grains, fruit and vegetables.',
    custom: ' Note: your targets were later updated by a plan adjustment; the values shown are your current targets.',
    central: ' Your waist-to-height or waist-to-hip ratio indicates central (abdominal) fat, so the plan favours fibre and low-GI carbs.',
    summary: (g, c) => `For your ${g} goal we used height, weight, age, activity${c ? ' and the body-fat estimate from your waist/hip measurements' : ''}.`,
  },
};

function buildPlanRationale(user, language = 'tr') {
  const L = String(language).startsWith('en') ? T.en : T.tr;
  const t = computeTargets(user);
  if (!t) {
    return { summary: L.bodyNoWaist, steps: [] };
  }
  const b = t.breakdown;
  const c = b.composition;
  // Gösterilen değerler kullanıcının GÜNCEL hedefleridir (plan ayarlaması sonrası farklı olabilir)
  const cur = {
    calories: Number(user.calorie_target) || t.calorie_target,
    protein: Number(user.protein_target) || t.protein_target,
    carbs: Number(user.carbs_target) || t.carbs_target,
    fats: Number(user.fats_target) || t.fats_target,
    bmr: Number(user.bmr) || t.bmr,
    tdee: Number(user.tdee) || t.tdee,
  };
  const customized = cur.calories !== t.calorie_target || cur.protein !== t.protein_target;

  const steps = [];
  steps.push(
    c.bodyFatPct != null
      ? {
          title: L.body,
          formula: b.female ? L.bodyFormulaFemale : L.bodyFormula,
          value: `%${c.bodyFatPct} · ${c.leanMassKg} kg`,
          explanation:
            (String(language).startsWith('en')
              ? `Estimated body fat ${c.bodyFatPct}%, lean mass ${c.leanMassKg} kg, BMI ${c.bmi}, waist-to-height ${c.whtr}${c.whr != null ? `, waist-to-hip ${c.whr}` : ''}.`
              : `Tahmini vücut yağı %${c.bodyFatPct}, yağsız kütle ${c.leanMassKg} kg, BMI ${c.bmi}, bel/boy ${c.whtr}${c.whr != null ? `, bel/kalça ${c.whr}` : ''}.`) +
            (c.centralAdiposity ? L.central : ''),
        }
      : { title: L.body, formula: c.bmi != null ? `BMI ${c.bmi}` : '—', value: '—', explanation: L.bodyNoWaist }
  );
  steps.push({
    title: L.bmr,
    formula: b.bmrMethod === 'mifflin_katch_avg' ? L.bmrAvg : L.bmrMifflin,
    value: `${cur.bmr} kcal`,
    explanation:
      L.bmrExp + (b.katch != null ? ` (Mifflin ${b.mifflin} · Katch-McArdle ${b.katch})` : ''),
  });
  steps.push({
    title: L.tdee,
    formula: `BMR × ${b.activity.multiplier}`,
    value: `${cur.tdee} kcal`,
    explanation: L.tdeeExp(b.activity.workoutDays, b.activity.work),
  });
  steps.push({
    title: L.cal,
    formula: `TDEE ${b.adjustPct > 0 ? '+' : b.adjustPct < 0 ? '−' : '±'}${Math.abs(b.adjustPct)}%`,
    value: `${cur.calories} kcal`,
    explanation: L.calExp[b.adjustReason] + (b.flooredCalories ? L.floor(b.floor) : ''),
  });
  steps.push({
    title: L.protein,
    formula: `${b.proteinPerKg} g/kg × ${b.proteinBasisKg} kg (${L.proteinBasis[b.proteinBasis]})`,
    value: `${cur.protein} g`,
    explanation: L.proteinExp(b.proteinBasis),
  });
  steps.push({
    title: L.fat,
    formula: `kcal × ${Math.round(b.fatRatio * 100)}% / 9`,
    value: `${cur.fats} g`,
    explanation: L.fatExp,
  });
  steps.push({ title: L.carbs, formula: L.carbsFormula, value: `${cur.carbs} g`, explanation: L.carbsExp });

  return {
    summary: L.summary(L.goal[b.goalKind], c.bodyFatPct != null) + (customized ? L.custom : ''),
    steps,
    body: c,
  };
}

module.exports = { buildPlanRationale };

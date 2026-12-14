// backend/src/services/progressReport.js
// Gelişim ekranının günlük / haftalık / aylık raporu.
//  - Sayılar dailySeries.summarizeSeries ile HESAPLANIR; AI yalnızca yorumlar (sayı uydurmaz).
//  - Yapılandırılmış çıktı (bölümler) → ekranda her zaman başlıklı kartlar; eski uygulama sürümleri
//    için aynı içerik "* **Başlık**: metin" biçiminde `report` alanında da döner.
//  - AI izni yoksa veya AI yanıt vermezse kural tabanlı rapor döner (rapor ekranı hata vermez).

const { bodyComposition, bodyProfileText } = require('./bodyMetrics');
const { toList } = require('./healthFilter');

const PERIOD_DAYS = { daily: 1, weekly: 7, monthly: 30 };

const REPORT_SCHEMA = {
  type: 'object',
  properties: {
    sections: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          kind: { type: 'string', enum: ['summary', 'consistency', 'body', 'recommendation', 'reminder'] },
          title: { type: 'string' },
          body: { type: 'string' },
        },
        required: ['kind', 'title', 'body'],
      },
    },
  },
  required: ['sections'],
};

const TITLES = {
  tr: { summary: 'Özet', consistency: 'Tutarlılık', remaining: 'Kalan İhtiyaç', body: 'Vücut', recommendation: 'Öneri', reminder: 'Hatırlatma' },
  en: { summary: 'Summary', consistency: 'Consistency', remaining: 'Remaining Need', body: 'Body', recommendation: 'Recommendation', reminder: 'Reminder' },
};

const fmt = (v, unit = '') => (v == null ? '—' : `${v}${unit}`);
const signed = (v) => (v == null ? null : v > 0 ? `+${v}` : `${v}`);

/** AI'a verilen, hesaplanmış veri bloğu */
function buildDataBlock({ period, user, summary, today, lang }) {
  const en = lang === 'en';
  const s = summary;
  const lines = [];
  lines.push(
    `${en ? 'Targets' : 'Hedefler'}: ${s.targets.calories} kcal, P ${s.targets.protein} g, C ${s.targets.carbs} g, F ${s.targets.fats} g`
  );
  const body = bodyProfileText(user, lang);
  if (body) lines.push(`${en ? 'Body profile' : 'Vücut profili'}: ${body}`);
  if (period === 'daily') {
    lines.push(
      `${en ? 'Eaten today' : 'Bugün yenen'}: ${today.calories} kcal, P ${today.protein} g, C ${today.carbs} g, F ${today.fats} g`,
      `${en ? 'Remaining' : 'Kalan'}: ${Math.max(0, s.targets.calories - today.calories)} kcal, P ${Math.max(0, Math.round(s.targets.protein - today.protein))} g`,
      `${en ? 'Meals today' : 'Bugünkü öğünler'}: ${JSON.stringify(today.meals || [])}`
    );
  } else {
    lines.push(
      `${en ? 'Period' : 'Dönem'}: ${s.days} ${en ? 'days' : 'gün'}, ${en ? 'logged days' : 'kayıtlı gün'} ${s.logged_days}, ${en ? 'missing' : 'eksik'} ${s.missing_days}`,
      `${en ? 'Averages per logged day' : 'Kayıtlı gün ortalaması'}: ${fmt(s.avg_calories, ' kcal')} (${en ? 'target' : 'hedefin'} %${fmt(s.calorie_ratio_pct)}), P ${fmt(s.avg_protein, ' g')}, C ${fmt(s.avg_carbs, ' g')}, F ${fmt(s.avg_fats, ' g')}`,
      `${en ? 'Days within ±10% of calorie target' : 'Kalori hedefinin ±%10 içinde olan gün'}: ${s.on_target_days}; ${en ? 'protein target hit (≥90%)' : 'protein hedefine ulaşılan gün (≥%90)'}: ${s.protein_hit_days}`,
      `${en ? 'Compliance score' : 'Uyum skoru'}: ${fmt(s.compliance_avg, '/100')}`,
      `${en ? 'Weight' : 'Kilo'}: ${fmt(s.weight_start, ' kg')} → ${fmt(s.weight_end, ' kg')} (Δ ${fmt(signed(s.weight_delta_kg), ' kg')})`,
      `${en ? 'Waist' : 'Bel'}: ${fmt(s.waist_start, ' cm')} → ${fmt(s.waist_end, ' cm')} (Δ ${fmt(signed(s.waist_delta_cm), ' cm')})`,
      `${en ? 'Water avg' : 'Su ortalaması'}: ${fmt(s.avg_water_ml, ' ml')}`,
      s.best_day ? `${en ? 'Best day' : 'En iyi gün'}: ${s.best_day.date} (${s.best_day.calories} kcal, P ${s.best_day.protein} g)` : '',
      s.worst_day ? `${en ? 'Weakest day' : 'En zayıf gün'}: ${s.worst_day.date} (${s.worst_day.calories} kcal, P ${s.worst_day.protein} g)` : ''
    );
  }
  return lines.filter(Boolean).join('\n');
}

function buildPrompt({ period, user, summary, today, lang }) {
  const en = lang === 'en';
  const periodName = en ? period : { daily: 'Günlük', weekly: 'Haftalık', monthly: 'Aylık' }[period];
  const restrictions = en
    ? `Conditions: ${user.health_conditions || 'none'}; allergies: ${toList(user.allergies).join(', ') || 'none'}; disliked: ${toList(user.disliked_foods).join(', ') || 'none'}.`
    : `Sağlık durumu: ${user.health_conditions || 'yok'}; alerjiler: ${toList(user.allergies).join(', ') || 'yok'}; sevmediği besinler: ${toList(user.disliked_foods).join(', ') || 'yok'}.`;
  const rules = en
    ? [
        `You are DietCo, a nutrition coach. Write the ${period} report in fluent ENGLISH.`,
        'The DATA below is computed and exact: use its numbers verbatim, never invent new numbers or trends.',
        'Return 4–5 sections with kinds: summary, consistency (or remaining need for daily), body (weight/waist/body-composition; skip if no data), recommendation (1–2 concrete actions tailored to the body profile and goal), reminder.',
        'Each body max 3 short sentences. No clichés. Never diagnose; respect the restrictions.',
        restrictions,
      ]
    : [
        `Sen DietCo beslenme koçusun. ${periodName} raporu tamamen akıcı TÜRKÇE yaz.`,
        'Aşağıdaki VERİ hesaplanmıştır ve kesindir: sayıları AYNEN kullan, yeni sayı veya trend uydurma.',
        "4–5 bölüm döndür, kind değerleri: summary (Özet), consistency (Tutarlılık; günlükte Kalan İhtiyaç), body (kilo/bel/vücut kompozisyonu; veri yoksa atla), recommendation (vücut profiline ve hedefe göre 1–2 somut adım), reminder (Hatırlatma).",
        'Her bölüm en fazla 3 kısa cümle. Klişe yok. Asla teşhis koyma; kısıtlara kesinlikle uy.',
        restrictions,
      ];
  return `${rules.join('\n')}\n\n${en ? 'CLIENT' : 'DANIŞAN'}: ${user.name || ''} | ${en ? 'Goal' : 'Hedef'}: ${user.goal || ''}\n${en ? 'DATA' : 'VERİ'}:\n${buildDataBlock({ period, user, summary, today, lang })}`;
}

/** AI kullanılamadığında: aynı hesaplanmış verilerden kural tabanlı rapor */
function ruleBasedSections({ period, user, summary, today, lang }) {
  const en = lang === 'en';
  const L = TITLES[en ? 'en' : 'tr'];
  const s = summary;
  const sections = [];
  const comp = bodyComposition(user);

  if (period === 'daily') {
    const remCal = Math.max(0, s.targets.calories - today.calories);
    const remPro = Math.max(0, Math.round(s.targets.protein - today.protein));
    sections.push({
      kind: 'summary',
      title: L.summary,
      body: en
        ? `Today you logged ${today.calories} kcal and ${today.protein} g protein (${today.meals.length} items).`
        : `Bugün ${today.calories} kcal ve ${today.protein} g protein kaydettin (${today.meals.length} kayıt).`,
    });
    sections.push({
      kind: 'consistency',
      title: L.remaining,
      body: en
        ? `${remCal} kcal and ${remPro} g protein left to reach your targets.`
        : `Hedeflerine ulaşmak için ${remCal} kcal ve ${remPro} g protein kaldı.`,
    });
    sections.push({
      kind: 'recommendation',
      title: L.recommendation,
      body:
        remPro > 25
          ? en
            ? 'Make your next meal protein-led: chicken, fish, eggs, cottage cheese or strained yoghurt.'
            : 'Sıradaki öğünü proteinle kur: tavuk, balık, yumurta, lor veya süzme yoğurt.'
          : en
          ? 'Protein is on track; fill the rest with vegetables and whole grains.'
          : 'Protein yolunda; kalanını sebze ve tam tahılla tamamla.',
    });
  } else {
    sections.push({
      kind: 'summary',
      title: L.summary,
      body: s.logged_days
        ? en
          ? `You logged food on ${s.logged_days}/${s.days} days, averaging ${s.avg_calories} kcal (${s.calorie_ratio_pct}% of target) and ${s.avg_protein} g protein.`
          : `${s.days} günün ${s.logged_days} gününde kayıt girdin; ortalama ${s.avg_calories} kcal (hedefin %${s.calorie_ratio_pct}'i) ve ${s.avg_protein} g protein.`
        : en
        ? `No food was logged in the last ${s.days} days.`
        : `Son ${s.days} günde öğün kaydı yok.`,
    });
    sections.push({
      kind: 'consistency',
      title: L.consistency,
      body: en
        ? `${s.on_target_days} days within ±10% of your calorie target, protein target hit on ${s.protein_hit_days} days. Compliance score ${fmt(s.compliance_avg, '/100')}.`
        : `${s.on_target_days} gün kalori hedefinin ±%10'u içinde, ${s.protein_hit_days} gün protein hedefine ulaştın. Uyum skoru ${fmt(s.compliance_avg, '/100')}.`,
    });
  }

  const bodyBits = [];
  if (s.weight_delta_kg != null) bodyBits.push(en ? `weight ${signed(s.weight_delta_kg)} kg` : `kilo ${signed(s.weight_delta_kg)} kg`);
  if (s.waist_delta_cm != null) bodyBits.push(en ? `waist ${signed(s.waist_delta_cm)} cm` : `bel ${signed(s.waist_delta_cm)} cm`);
  if (comp.bodyFatPct != null) bodyBits.push(en ? `estimated body fat ${comp.bodyFatPct}%` : `tahmini yağ oranı %${comp.bodyFatPct}`);
  if (bodyBits.length) {
    sections.push({
      kind: 'body',
      title: L.body,
      body:
        (en ? 'This period: ' : 'Bu dönem: ') +
        bodyBits.join(', ') +
        '.' +
        (comp.centralAdiposity
          ? en
            ? ' Waist ratio is elevated; prioritise fibre and low-GI carbs.'
            : ' Bel oranın yüksek; lif ve düşük glisemik karbonhidrata öncelik ver.'
          : ''),
    });
  }
  if (period !== 'daily') {
    const lowProtein = s.avg_protein != null && s.targets.protein && s.avg_protein < s.targets.protein * 0.85;
    sections.push({
      kind: 'recommendation',
      title: L.recommendation,
      body:
        s.missing_days > s.days / 2
          ? en
            ? 'Log every meal for the next week; trends need at least 5 logged days.'
            : 'Önümüzdeki hafta her öğünü kaydet; trend için en az 5 kayıtlı gün gerekiyor.'
          : lowProtein
          ? en
            ? `Protein averages ${s.avg_protein} g vs ${s.targets.protein} g: add one protein snack (yoghurt, eggs, cottage cheese) daily.`
            : `Protein ortalaman ${s.avg_protein} g, hedef ${s.targets.protein} g: her gün bir protein ara öğünü (yoğurt, yumurta, lor) ekle.`
          : en
          ? 'Keep the current plan; adjust only if weight and waist stall for two weeks.'
          : 'Mevcut plana devam; kilo ve bel iki hafta sabit kalırsa ayarlama yaparız.',
    });
  }
  sections.push({
    kind: 'reminder',
    title: L.reminder,
    body: en
      ? 'Update weight and waist weekly in Profile → Body Measurements so your targets stay personal.'
      : 'Hedeflerinin kişisel kalması için kilo ve belini haftada bir Profil → Vücut Ölçüleri’nden güncelle.',
  });
  return sections;
}

const KINDS = new Set(['summary', 'consistency', 'body', 'recommendation', 'reminder']);

function sanitizeSections(raw) {
  const list = Array.isArray(raw?.sections) ? raw.sections : [];
  return list
    .filter((x) => x && KINDS.has(x.kind) && String(x.body || '').trim())
    .slice(0, 6)
    .map((x) => ({
      kind: x.kind,
      title: String(x.title || '').replace(/[*#]/g, '').trim().slice(0, 40),
      body: String(x.body || '').replace(/\*\*/g, '').trim().slice(0, 600),
    }));
}

/** Eski istemciler (ReportCardsViewer "* **Başlık**:" biçimini böler) için metin */
function sectionsToText(sections) {
  return sections.map((s) => `* **${s.title}**: ${s.body}`).join('\n');
}

module.exports = {
  PERIOD_DAYS,
  REPORT_SCHEMA,
  buildPrompt,
  buildDataBlock,
  ruleBasedSections,
  sanitizeSections,
  sectionsToText,
};

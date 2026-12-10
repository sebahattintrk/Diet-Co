// Premium feature: Kriz Modu.
//
// Six common "slipped from the plan" scenarios. For each, a deterministic Turkish
// guidance string PLUS (optionally) a Gemini-generated specific food suggestion
// tuned to the user's remaining macros for the day.
//
// The deterministic message is the source of truth — Gemini just adds a concrete
// next-meal idea. If Gemini fails, we still return the deterministic advice.

const { generate, isGeminiConfigured } = require('./gemini');
const { buildSafetyProfile, buildSafetyPromptBlock, findTextViolations } = require('./healthFilter');

const TIMEOUT_MS = 12_000;

const SCENARIOS = {
  ate_out: {
    title: 'Dışarıda yedim, makro takibi yapamadım',
    advice:
      'Önce panik yapma — bir öğün veriyi bozmaz, tutarlılık bozar. Bugünün geri kalanını tahmini olarak hesapla, kalan kalori varsa hafif protein-ağırlıklı bir öğün, yoksa sadece su ve sebze ile günü kapat.',
    action: 'Yarın olağan plana dön; ekstra "telafi" için aç kalma.',
  },
  cheat_meal: {
    title: 'Tatlı / cheat kaçtı',
    advice:
      'Bir tatlı haftalık ilerlemeyi geri almaz — yıkıcı olan bunu "günüm gitti, devam edeyim" diye sürdürmek. Şu an mide doluysa hareket et (15-20 dk yürüyüş). Bir sonraki öğünü protein + sebze yap, karbonhidrat hafif tut.',
    action: 'Aynı gün ikinci tatlıya gitme. Yarın plana dön.',
  },
  late_hungry: {
    title: 'Geç saatte acıktım',
    advice:
      'Gece acıkmak normal — özellikle yağ kaybı hedefindeyseniz. Aç yatmak da kötü uyku = kötü hormon. 200-250 kcal civarı bir öğün: süzme yoğurt + 1 yemek kaşığı bal, lor peyniri + domates, ya da 1 yumurta + 1 dilim ekmek.',
    action: 'Hafif protein + biraz karbonhidrat, sonra direkt yat.',
  },
  protein_low: {
    title: 'Protein hedefim çok aşağıda',
    advice:
      'Bir gün düşük protein bir hafta üzerinde fark yaratmaz, ama tekrarlarsa kas/uyum bozulur. Şu an hızlı kapatma kaynakları: süzme yoğurt (1 kase ~25 g), whey shake (1 ölçek ~24 g), 3 yumurtalı omlet (~21 g), 100 g tavuk göğüs (~31 g).',
    action: 'Akşam öğününe protein eklemekten kaçınma, yarın da öncelikle protein.',
  },
  skipped_meal: {
    title: 'Bir öğünü atlattım',
    advice:
      'Bir öğün atlamak kalori açığını derinleştirir ama bunu "kazanç" sanmak hata — bir sonraki öğünü AŞIRI yeme riskini artırır. Bir sonraki öğüne **normalde yiyeceğinden biraz daha fazla protein** ekle, kaloriyi ikiye katlama.',
    action: 'Sonraki öğüne git, planı sürdür.',
  },
  post_workout: {
    title: 'Antrenmandan çıktım, ne yiyeyim?',
    advice:
      'İdeal: 30-60 dk içinde protein + karbonhidrat. Pratik: tavuk + bulgur, somon + pirinç, whey + muz + yulaf. Yağsız değil — kompleks karbonhidratla kasa glikojen geri yüklensin.',
    action: 'Eğer kalori hedefin bittiyse ara öğünü düşür (200-300 kcal yeter).',
  },
};

// allowAi=false → kullanıcı AI veri paylaşımına izin vermemiş; yalnızca sabit tavsiye döner.
async function buildCrisisResponse({ user, kind, remainingCal, remainingProtein, allowAi = true, language = 'tr' }) {
  const base = SCENARIOS[kind];
  if (!base) return { error: 'invalid_kind' };

  const profile = buildSafetyProfile(user);
  const isEn = String(language).toLowerCase().startsWith('en');

  // Sabit tavsiyede kullanıcının alerjisi/sağlık durumu/sevmediği bir besin geçiyorsa açıkça uyar.
  const adviceConflicts = [...new Set(findTextViolations(`${base.advice} ${base.action}`, profile).map((v) => v.term))];
  const safetyNote = adviceConflicts.length
    ? isEn
      ? `Note: skip any example above that doesn't fit your allergies/health conditions (${adviceConflicts.join(', ')}).`
      : `Not: Yukarıdaki örneklerden alerjine/sağlık durumuna uymayanları (${adviceConflicts.join(', ')}) atla.`
    : null;

  let suggested = null;
  let source = 'rule_engine';
  if (allowAi && isGeminiConfigured()) {
    try {
      const ai = await geminiSuggestion(user, base, remainingCal, remainingProtein, profile, language);
      if (ai && findTextViolations(ai, profile).length === 0) {
        suggested = ai;
        source = 'gemini';
      } else if (ai) {
        console.warn('[crisisMode] AI önerisi güvenlik kontrolünden geçemedi, gösterilmedi.');
      }
    } catch {
      /* sabit tavsiyeye düş */
    }
  }

  return {
    kind,
    title: base.title,
    advice: base.advice,
    action: base.action,
    safety_note: safetyNote,
    suggested_food: suggested,
    source,
    context: { remaining_kcal: remainingCal, remaining_protein_g: remainingProtein },
  };
}

async function geminiSuggestion(user, base, remainingCal, remainingProtein, profile, language) {
  const isEn = String(language).toLowerCase().startsWith('en');
  const safety = buildSafetyPromptBlock(profile, language);
  const prompt = isEn
    ? [
        'You are the "Crisis Mode" helper of the DietCo app. Situation:',
        `- ${base.title}`,
        `- Remaining today: ~${remainingCal} kcal, ~${remainingProtein} g protein`,
        '',
        safety,
        '',
        'Suggest ONE specific food/meal (Turkish cuisine preferred) in a single sentence of max 25 words, with ~kcal and ~protein in parentheses. Never include anything forbidden above. Write in ENGLISH.',
      ].join('\n')
    : [
        'Sen DietCo uygulamasının "Kriz Modu" yardımcısısın. Kullanıcının durumu:',
        `- ${base.title}`,
        `- Bugünün kalanı: ~${remainingCal} kcal, ~${remainingProtein} g protein`,
        '',
        safety,
        '',
        'Bu duruma uygun TEK bir Türk mutfağı ürünü/öğün öner: tek cümle, en fazla 25 kelime, sayıları parantez içinde ver: "1 kase mercimek çorbası + 1 dilim tam buğday ekmeği (~250 kcal, 12 g protein)". Yukarıda yasaklanan hiçbir şeyi önerme. Sade TÜRKÇE yaz.',
      ].join('\n');

  const { text } = await generate({ contents: prompt, timeoutMs: TIMEOUT_MS, maxOutputTokens: 200 });
  const out = String(text || '').trim();
  return out ? out.slice(0, 200) : null;
}

module.exports = { buildCrisisResponse, SCENARIOS };

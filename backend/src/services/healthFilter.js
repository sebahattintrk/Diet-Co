// backend/src/services/healthFilter.js
// Sağlık durumu, alerji ve sevilmeyen besinler için TEK güvenlik katmanı.
// - Prompt'a eklenecek kısıt bloğunu üretir (AI sohbet, öğün planı, öğün uyarlama, öğün değişimi).
// - AI ya da fallback tarafından üretilen her öğünü yasaklı içeriğe karşı DOĞRULAR.
// Not: Önceki sürümde "Çölyak Hastalığı", "Reflü", "Gastrit", "İnsülin Direnci" seçimleri
// anahtar kelime uyuşmazlığı yüzünden hiç eşleşmiyordu; burada Türkçe karakterler normalize edilir.

function normalizeTr(input) {
  return String(input || '')
    .replace(/İ/g, 'i')
    .replace(/I/g, 'ı')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/ı/g, 'i')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Dizi, Postgres dizi metni ("{a,b}") veya virgüllü metni listeye çevirir.
function toList(value) {
  if (!value) return [];
  if (Array.isArray(value)) return value.map((v) => String(v || '').trim()).filter(Boolean);
  const s = String(value).trim();
  if (!s) return [];
  const inner = s.startsWith('{') && s.endsWith('}') ? s.slice(1, -1) : s;
  return inner
    .split(/[,;\n]/)
    .map((v) => v.replace(/^"|"$/g, '').trim())
    .filter(Boolean);
}

// ---------------------------------------------------------------------------
// Sağlık durumları
// ---------------------------------------------------------------------------
const HEALTH_RESTRICTIONS = {
  gluten: {
    title: { tr: 'Çölyak / Gluten Hassasiyeti', en: 'Celiac disease / Gluten sensitivity' },
    triggers: ['colyak', 'gluten', 'celiac', 'coeliac', 'bugday alerjisi', 'wheat allergy'],
    banned: [
      'bugday', 'beyaz ekmek', 'tam bugday', 'ekmek', 'simit', 'makarna', 'eriste', 'bulgur', 'un ',
      'arpa', 'cavdar', 'borek', 'pogaca', 'lavas', 'pide', 'irmik', 'yulaf', 'kuskus', 'galeta',
      'wheat', 'bread', 'pasta', 'barley', 'rye', 'couscous', 'oat', 'semolina', 'tortilla',
    ],
    safe: {
      tr: 'Glutensiz ekmek, karabuğday, kinoa, pirinç, patates, glutensiz sertifikalı yulaf.',
      en: 'Gluten-free bread, buckwheat, quinoa, rice, potatoes, certified gluten-free oats.',
    },
  },
  laktoz: {
    title: { tr: 'Laktoz İntoleransı', en: 'Lactose intolerance' },
    triggers: ['laktoz', 'lactose'],
    banned: ['inek sutu', 'sut ', 'kaymak', 'krema', 'dondurma', 'sutlac', 'milk', 'cream', 'ice cream'],
    safe: {
      tr: 'Laktozsuz süt/yoğurt/peynir, bitkisel sütler.',
      en: 'Lactose-free milk/yogurt/cheese, plant-based milks.',
    },
  },
  insulin: {
    title: { tr: 'İnsülin Direnci', en: 'Insulin resistance' },
    triggers: ['insulin'],
    banned: ['seker', 'sofra sekeri', 'bal', 'recel', 'pekmez', 'patates kizartmasi', 'meyve suyu', 'kola', 'gazoz', 'sugar', 'honey', 'jam', 'soda', 'juice'],
    safe: { tr: 'Tam tahıllar, lifli sebzeler, baklagiller.', en: 'Whole grains, fibrous vegetables, legumes.' },
  },
  diyabet: {
    title: { tr: 'Diyabet', en: 'Diabetes' },
    triggers: ['diyabet', 'diabet', 'seker hastal'],
    banned: ['seker', 'sofra sekeri', 'serbetli', 'baklava', 'cikolata', 'meyve suyu', 'glikoz surubu', 'bal', 'recel', 'sugar', 'syrup', 'chocolate', 'juice', 'honey', 'jam'],
    safe: { tr: 'Yüksek lifli sebzeler, baklagiller, kompleks karbonhidratlar.', en: 'High-fibre vegetables, legumes, complex carbs.' },
  },
  tansiyon: {
    title: { tr: 'Hipertansiyon', en: 'Hypertension' },
    triggers: ['tansiyon', 'hypertension', 'high blood pressure'],
    banned: ['tursu', 'salamura', 'salgam', 'sucuk', 'salam', 'sosis', 'pastirma', 'bulyon', 'pickle', 'salami', 'sausage', 'bouillon'],
    safe: { tr: 'Tuzsuz baharatlar, sarımsak, taze sebzeler.', en: 'Salt-free spices, garlic, fresh vegetables.' },
  },
  kolesterol: {
    title: { tr: 'Yüksek Kolesterol', en: 'High cholesterol' },
    triggers: ['kolesterol', 'cholesterol'],
    banned: ['kuyruk yagi', 'ic yagi', 'kokorec', 'kizartma', 'sakatat', 'ciger', 'deep fried', 'fried'],
    safe: { tr: 'Zeytinyağı, avokado, somon, derisiz tavuk.', en: 'Olive oil, avocado, salmon, skinless chicken.' },
  },
  tiroid: {
    title: { tr: 'Haşimato / Hipotiroidi', en: "Hashimoto's / Hypothyroidism" },
    triggers: ['tiroid', 'hasimato', 'hashimoto', 'thyroid'],
    banned: ['cig brokoli', 'cig karnabahar', 'cig lahana', 'soya', 'soy', 'tofu', 'raw broccoli', 'raw cabbage'],
    safe: { tr: 'Pişmiş sebzeler, deniz balıkları, kabak çekirdeği.', en: 'Cooked vegetables, sea fish, pumpkin seeds.' },
  },
  reflu: {
    title: { tr: 'Reflü / Gastrit', en: 'Reflux / Gastritis' },
    triggers: ['reflu', 'gastrit', 'reflux', 'gastritis', 'ulser', 'ulcer'],
    banned: ['aci biber', 'pul biber', 'cig sogan', 'cig sarimsak', 'sirke', 'kizartma', 'gazli icecek', 'kahve', 'domates sosu', 'chili', 'vinegar', 'fried', 'coffee', 'soda'],
    safe: { tr: 'Haşlanmış sebzeler, muz, tatlı patates, ızgara beyaz et.', en: 'Steamed vegetables, banana, sweet potato, grilled white meat.' },
  },
};

// ---------------------------------------------------------------------------
// Alerjenler (sağlık metninde, alerji listesinde veya özel notta geçerse etkinleşir)
// ---------------------------------------------------------------------------
const ALLERGENS = {
  peanut: {
    title: { tr: 'Yer fıstığı', en: 'Peanut' },
    triggers: ['yer fistig', 'yerfistig', 'fistik ezmesi', 'peanut', 'fistik alerji'],
    banned: ['yer fistigi', 'yerfistigi', 'fistik ezmesi', 'fistik', 'peanut'],
  },
  tree_nut: {
    title: { tr: 'Kabuklu yemişler (fındık, ceviz, badem, kaju, antep fıstığı)', en: 'Tree nuts' },
    triggers: ['findik', 'ceviz', 'badem', 'kaju', 'antep fistig', 'kuruyemis', 'tree nut', 'hazelnut', 'walnut', 'almond', 'cashew', 'pistachio', 'nut allergy'],
    banned: ['findik', 'ceviz', 'badem', 'kaju', 'antep fistigi', 'fistik', 'kuruyemis', 'pralin', 'nutella', 'hazelnut', 'walnut', 'almond', 'cashew', 'pistachio', 'pecan', 'nut '],
  },
  milk: {
    title: { tr: 'Süt (inek sütü proteini)', en: 'Milk / dairy' },
    triggers: ['sut alerji', 'sut protein', 'inek sutu alerji', 'milk allergy', 'dairy allergy', 'sut urunleri alerji', 'kazein', 'casein'],
    banned: ['sut', 'sutlac', 'yogurt', 'peynir', 'lor', 'kefir', 'ayran', 'tereyagi', 'krema', 'kaymak', 'labne', 'whey', 'milk', 'yoghurt', 'cheese', 'butter', 'cream', 'casein'],
  },
  egg: {
    title: { tr: 'Yumurta', en: 'Egg' },
    triggers: ['yumurta', 'egg'],
    banned: ['yumurta', 'omlet', 'menemen', 'mayonez', 'egg', 'omelet', 'omelette', 'mayonnaise'],
  },
  fish: {
    title: { tr: 'Balık', en: 'Fish' },
    triggers: ['balik', 'fish', 'somon', 'ton baligi', 'salmon', 'tuna'],
    banned: ['balik', 'somon', 'ton baligi', 'levrek', 'cipura', 'hamsi', 'sardalya', 'uskumru', 'fish', 'salmon', 'tuna', 'cod', 'sardine', 'mackerel', 'anchovy'],
  },
  shellfish: {
    title: { tr: 'Kabuklu deniz ürünleri', en: 'Shellfish' },
    triggers: ['karides', 'midye', 'kalamar', 'kabuklu deniz', 'shellfish', 'shrimp', 'seafood'],
    banned: ['karides', 'midye', 'kalamar', 'ahtapot', 'istakoz', 'yengec', 'shrimp', 'prawn', 'mussel', 'squid', 'octopus', 'lobster', 'crab'],
  },
  sesame: {
    title: { tr: 'Susam', en: 'Sesame' },
    triggers: ['susam', 'tahin', 'sesame', 'tahini'],
    banned: ['susam', 'tahin', 'simit', 'humus', 'sesame', 'tahini', 'hummus'],
  },
  soy: {
    title: { tr: 'Soya', en: 'Soy' },
    triggers: ['soya', 'soy allergy', 'soy'],
    banned: ['soya', 'soy', 'tofu', 'edamame', 'tempeh'],
  },
};

// "glutensiz makarna", "laktozsuz süt", "şekersiz", "tuzsuz" gibi nitelemeler yasak eşleşmesi sayılmaz.
const NEGATING_QUALIFIER = /(siz|suz|free)$/;
const SHORT_TERM_SUFFIXES = ['', 's', 'i', 'u', 'li', 'lu', 'la', 'le', 'lar', 'ler', 'si', 'su', 'in', 'un', 'yla', 'yle'];

function termMatches(normText, rawTerm) {
  const term = normalizeTr(rawTerm);
  if (!term) return false;
  const words = normText.split(' ');
  const termWords = term.split(' ');
  const isShort = term.length <= 3 && termWords.length === 1;

  for (let i = 0; i <= words.length - termWords.length; i++) {
    let ok = true;
    for (let j = 0; j < termWords.length; j++) {
      const w = words[i + j];
      const t = termWords[j];
      const last = j === termWords.length - 1;
      if (!last) {
        if (w !== t) { ok = false; break; }
      } else if (isShort) {
        if (!w.startsWith(t) || !SHORT_TERM_SUFFIXES.includes(w.slice(t.length))) { ok = false; break; }
      } else if (!w.startsWith(t)) {
        ok = false;
        break;
      }
    }
    if (!ok) continue;
    const lastWord = words[i + termWords.length - 1];
    if (NEGATING_QUALIFIER.test(lastWord) && !NEGATING_QUALIFIER.test(termWords[termWords.length - 1])) continue;
    const prev = words[i - 1];
    if (prev && /(siz|suz)$/.test(prev) && termWords.length === 1 && i > 0) {
      // "glutensiz makarna" → makarna glutensizdir
      continue;
    }
    return true;
  }
  return false;
}

function detectKeys(normSource, catalog) {
  const keys = [];
  for (const [key, def] of Object.entries(catalog)) {
    if (def.triggers.some((trig) => normSource.includes(normalizeTr(trig)))) keys.push(key);
  }
  return keys;
}

// Kullanıcı satırından güvenlik profili çıkarır.
function buildSafetyProfile(user) {
  const conditionText = String(user?.health_conditions || '').trim();
  const allergyList = toList(user?.allergies);
  const dislikedList = toList(user?.disliked_foods).filter((d) => normalizeTr(d).length >= 3);

  const normConditions = normalizeTr(conditionText);
  const normAllergySource = normalizeTr([conditionText, ...allergyList].join(' , '));

  const conditionKeys = detectKeys(normConditions, HEALTH_RESTRICTIONS);
  const allergenKeys = detectKeys(normAllergySource, ALLERGENS);

  // Alerji listesine yazılmış ama katalogda olmayan maddeler de birebir yasaklanır
  const extraAllergyTerms = allergyList.filter(
    (a) => !Object.values(ALLERGENS).some((def) => def.triggers.some((t) => normalizeTr(a).includes(normalizeTr(t))))
  );

  const bannedTerms = new Set();
  for (const k of conditionKeys) HEALTH_RESTRICTIONS[k].banned.forEach((t) => bannedTerms.add(t));
  for (const k of allergenKeys) ALLERGENS[k].banned.forEach((t) => bannedTerms.add(t));
  for (const a of extraAllergyTerms) bannedTerms.add(a);

  return {
    conditionText,
    conditionKeys,
    allergenKeys,
    allergyList,
    extraAllergyTerms,
    dislikedList,
    bannedTerms: [...bannedTerms],
    hasAny: Boolean(conditionText || allergyList.length || dislikedList.length),
  };
}

function mealText(meal) {
  if (!meal) return '';
  const parts = [meal.name, meal.description, meal.food_name];
  if (Array.isArray(meal.ingredients)) parts.push(...meal.ingredients);
  else if (meal.ingredients) parts.push(String(meal.ingredients));
  return normalizeTr(parts.filter(Boolean).join(' , '));
}

// Bir öğünün kullanıcı profiline göre yasaklı içerik barındırıp barındırmadığını kontrol eder.
function findMealViolations(meal, profile) {
  const text = ` ${mealText(meal)} `;
  const violations = [];
  for (const term of profile.bannedTerms) {
    if (termMatches(text.trim(), term)) violations.push({ type: 'medical_or_allergy', term });
  }
  for (const disliked of profile.dislikedList) {
    if (termMatches(text.trim(), disliked)) violations.push({ type: 'disliked', term: disliked });
  }
  return violations;
}

function isMealSafe(meal, profile) {
  return findMealViolations(meal, profile).length === 0;
}

// AI prompt'una eklenecek kısıt bloğu
function buildSafetyPromptBlock(profile, language = 'tr') {
  const en = String(language).toLowerCase().startsWith('en');
  if (!profile || !profile.hasAny) {
    return en
      ? 'SAFETY: No health conditions, allergies or disliked foods were reported. Still avoid extreme diets and never give medical diagnoses.'
      : 'GÜVENLİK: Bildirilmiş sağlık durumu, alerji veya sevilmeyen besin yok. Yine de aşırı diyet önermeyin ve asla tıbbi teşhis koymayın.';
  }

  const lines = [];
  lines.push(en ? '🚨 MANDATORY SAFETY CONSTRAINTS (never violate):' : '🚨 ZORUNLU GÜVENLİK KISITLARI (asla ihlal etme):');

  if (profile.conditionText) {
    lines.push(en ? `- Reported health conditions: "${profile.conditionText}"` : `- Bildirilen sağlık durumları: "${profile.conditionText}"`);
    for (const k of profile.conditionKeys) {
      const def = HEALTH_RESTRICTIONS[k];
      lines.push(
        en
          ? `  • ${def.title.en}: NEVER use ${def.banned.join(', ')}. Prefer: ${def.safe.en}`
          : `  • ${def.title.tr}: ASLA kullanma → ${def.banned.join(', ')}. Tercih et: ${def.safe.tr}`
      );
    }
  }

  const allergyTitles = profile.allergenKeys.map((k) => ALLERGENS[k].title[en ? 'en' : 'tr']);
  const allAllergies = [...allergyTitles, ...profile.extraAllergyTerms];
  if (allAllergies.length) {
    lines.push(
      en
        ? `- ALLERGIES (life-threatening, zero tolerance, including traces and derivatives): ${allAllergies.join(', ')}`
        : `- ALERJİLER (hayati risk, iz miktarı ve türevleri dahil sıfır tolerans): ${allAllergies.join(', ')}`
    );
  }

  if (profile.dislikedList.length) {
    lines.push(
      en
        ? `- Disliked foods (never include): ${profile.dislikedList.join(', ')}`
        : `- Sevmediği besinler (asla ekleme): ${profile.dislikedList.join(', ')}`
    );
  }

  lines.push(
    en
      ? '- If the user asks for something that conflicts with these rules, refuse politely, explain why, and offer a safe alternative. Never diagnose; for medical questions recommend a doctor or registered dietitian.'
      : '- Kullanıcı bu kurallarla çelişen bir şey isterse kibarca reddet, nedenini açıkla ve güvenli bir alternatif öner. Asla teşhis koyma; tıbbi sorularda doktor veya diyetisyene yönlendir.'
  );
  return lines.join('\n');
}

// Geriye dönük uyumluluk: eski çağrılar yalnızca sağlık metnini gönderiyordu.
function generateMedicalConstraints(healthConditionsText, language = 'tr') {
  return buildSafetyPromptBlock(buildSafetyProfile({ health_conditions: healthConditionsText }), language);
}

module.exports = {
  normalizeTr,
  toList,
  HEALTH_RESTRICTIONS,
  ALLERGENS,
  buildSafetyProfile,
  buildSafetyPromptBlock,
  findMealViolations,
  isMealSafe,
  generateMedicalConstraints,
};

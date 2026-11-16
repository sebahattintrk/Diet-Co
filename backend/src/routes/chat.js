// backend/src/routes/chat.js
const express = require('express');
const router = express.Router();
const db = require('../db');
const { GoogleGenAI } = require('@google/genai');
const checkLimit = require('../middleware/checkLimit');

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

// ============================================================================
// 1. GIDA.JSON VERİTABANINI YÜKLE VE İNDEKSLE
// ============================================================================
let RAW_GIDA_LIST = [];
try {
  RAW_GIDA_LIST = require('../data/gida.json');
  console.log(`✅ [gida.json] ${RAW_GIDA_LIST.length} adet besin başarıyla yüklendi.`);
} catch (err) {
  console.error('⚠️ [gida.json Yükleme Hatası]: Dosya bulunamadı veya JSON formatı bozuk:', err.message);
}

const GIDA_BY_EN = new Map();
const GIDA_BY_FR = new Map();

for (const item of RAW_GIDA_LIST) {
  if (item.english_name) {
    GIDA_BY_EN.set(item.english_name.toLowerCase().trim(), item);
  }
  if (item.name) {
    GIDA_BY_FR.set(item.name.toLowerCase().trim(), item);
  }
}

// gida.json içinden İngilizce adına göre kalori ve birim gramajı çeken yardımcı
function getGidaRef(englishName, fallbackKcal, fallbackUnitWeight = 0) {
  const found = GIDA_BY_EN.get(englishName.toLowerCase().trim());
  return {
    kcal: found ? Number(found.kcal_per_100g) : fallbackKcal,
    unitWeight: found && Number(found.weight_per_unit) > 0 ? Number(found.weight_per_unit) : fallbackUnitWeight,
    type: found ? found.type : 'solid',
  };
}

// ============================================================================
// 2. ZAMAN VE TÜRKÇE METİN NORMALİZASYONU
// ============================================================================
function getIstanbulDateString() {
  const now = new Date();
  const istanbulTime = new Date(now.getTime() + 3 * 60 * 60 * 1000);
  if (istanbulTime.getUTCHours() < 3) {
    istanbulTime.setUTCDate(istanbulTime.getUTCDate() - 1);
  }
  return istanbulTime.toISOString().split('T')[0];
}

function normalizeTurkish(str) {
  if (!str) return '';
  let s = str
    .replace(/İ/g, 'i')
    .replace(/I/g, 'ı')
    .toLowerCase()
    .replace(/ı/g, 'i')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c');

  const typoFixes = [
    [/\bsut\s+misin\b/g, 'sut misir'],
    [/\bsut\s+misiri\b/g, 'sut misir'],
    [/\bmisin\s+yedim\b/g, 'misir yedim'],
    [/\byunurta\b/g, 'yumurta'],
    [/\byumrta\b/g, 'yumurta'],
    [/\byumuta\b/g, 'yumurta'],
    [/\bgogus\b/g, 'gogsu'],
    [/\bgogusu\b/g, 'gogsu'],
    [/\byaninsa\s+sa\b/g, ' ve '],
    [/\byaninda\s+da\b/g, ' ve '],
    [/\byanina\s+da\b/g, ' ve '],
    [/\bbir\s+bucuk\b/g, '1.5'],
    [/\biki\s+bucuk\b/g, '2.5'],
    [/\buc\s+bucuk\b/g, '3.5'],
    [/\b1,5\b/g, '1.5'],
    [/\b2,5\b/g, '2.5'],
    [/\b0,5\b/g, '0.5'],
  ];

  for (const [pattern, replacement] of typoFixes) {
    s = s.replace(pattern, replacement);
  }

  return s;
}

const WORD_NUMBERS = {
  yarim: 0.5,
  ceyrek: 0.25,
  bir: 1,
  iki: 2,
  uc: 3,
  dort: 4,
  bes: 5,
  alti: 6,
  yedi: 7,
  sekiz: 8,
  dokuz: 9,
  on: 10,
  duble: 2,
  tek: 1,
};

// ============================================================================
// 3. TÜRKÇE BESİN EŞLEŞTİRME & GIDA.JSON ENTEGRASYON KATMANI
// ============================================================================
// Her kayıt gida.json'daki gerçek kcal_per_100g ve weight_per_unit değerini çeker
// ve üzerine makro (protein, karbonhidrat, yağ) oranlarını ekler.
function buildNutritionDictionary() {
  const entries = [
    // --- TAVUK & HİNDİ ---
    {
      gidaEn: 'Chicken breast',
      fallbackKcal: 110,
      macros: { pro: 23.1, carb: 0.0, fat: 1.2 },
      keywords: ['haslanmis tavuk gogsu', 'izgara tavuk gogsu', 'tavuk gogsu', 'tavuk bonfile', 'tavuk fileto'],
      titles: {
        'haslanmis tavuk gogsu': 'Haşlanmış Tavuk Göğsü',
        'izgara tavuk gogsu': 'Izgara Tavuk Göğsü',
        'tavuk gogsu': 'Tavuk Göğsü',
        'tavuk bonfile': 'Tavuk Bonfile',
        'tavuk fileto': 'Tavuk Fileto',
      },
      defaultGrams: 150,
      defaultUnit: 'g',
      units: { porsiyon: 150, adet: 150, tabak: 200 },
    },
    {
      gidaEn: 'Roasted chicken breast',
      fallbackKcal: 150,
      macros: { pro: 29.0, carb: 0.0, fat: 3.5 },
      keywords: ['firinda tavuk', 'kizarmis tavuk', 'tavuk sote', 'tavuk'],
      titles: {
        'firinda tavuk': 'Fırında Tavuk',
        'kizarmis tavuk': 'Kızarmış Tavuk',
        'tavuk sote': 'Tavuk Sote',
        tavuk: 'Tavuk',
      },
      defaultGrams: 150,
      defaultUnit: 'g',
      units: { porsiyon: 150, adet: 150, tabak: 200 },
    },
    {
      gidaEn: 'Chicken thigh',
      fallbackKcal: 177,
      macros: { pro: 24.0, carb: 0.0, fat: 8.5 },
      keywords: ['tavuk but', 'tavuk pirzola', 'tavuk baget'],
      titles: {
        'tavuk but': 'Tavuk But',
        'tavuk pirzola': 'Tavuk Pirzola',
        'tavuk baget': 'Tavuk Baget',
      },
      defaultGrams: 150,
      defaultUnit: 'g',
      units: { adet: 150, porsiyon: 150 },
    },
    {
      gidaEn: 'Chicken wing',
      fallbackKcal: 203,
      macros: { pro: 22.0, carb: 0.0, fat: 12.5 },
      keywords: ['tavuk kanat', 'izgara kanat'],
      titles: {
        'tavuk kanat': 'Tavuk Kanat',
        'izgara kanat': 'Izgara Kanat',
      },
      defaultGrams: 160,
      defaultUnit: 'g',
      units: { adet: 40, porsiyon: 200 },
    },
    {
      gidaEn: 'Turkey breast',
      fallbackKcal: 104,
      macros: { pro: 22.5, carb: 0.0, fat: 1.0 },
      keywords: ['hindi gogsu', 'hindi fume', 'hindi eti', 'hindi'],
      titles: {
        'hindi gogsu': 'Hindi Göğsü',
        'hindi fume': 'Hindi Füme',
        'hindi eti': 'Hindi Eti',
        hindi: 'Hindi',
      },
      defaultGrams: 150,
      defaultUnit: 'g',
      units: { dilim: 20, porsiyon: 150 },
    },

    // --- KIRMIZI ET & KÖFTE & KEBAP ---
    {
      gidaEn: 'Ground beef 5%',
      fallbackKcal: 125,
      macros: { pro: 21.4, carb: 0.0, fat: 4.3 },
      keywords: ['yagsiz kiyma', 'az yagli kiyma'],
      titles: {
        'yagsiz kiyma': 'Yağsız Kıyma',
        'az yagli kiyma': 'Az Yağlı Kıyma',
      },
      defaultGrams: 100,
      defaultUnit: 'g',
      units: { porsiyon: 150, yemek_kasigi: 25 },
    },
    {
      gidaEn: 'Ground beef 15%',
      fallbackKcal: 212,
      macros: { pro: 20.0, carb: 0.0, fat: 14.5 },
      keywords: ['dana kiyma', 'kavrulmus kiyma', 'kiyma'],
      titles: {
        'dana kiyma': 'Dana Kıyma',
        'kavrulmus kiyma': 'Kavrulmuş Kıyma',
        kiyma: 'Kıyma',
      },
      defaultGrams: 100,
      defaultUnit: 'g',
      units: { adet: 100, porsiyon: 150, yemek_kasigi: 25 },
    },
    {
      gidaEn: 'Beef tenderloin',
      fallbackKcal: 150,
      macros: { pro: 26.0, carb: 0.0, fat: 5.0 },
      keywords: ['dana bonfile', 'bonfile', 'biftek', 'steak', 'antrikot', 'et kavurma', 'kirmizi et'],
      titles: {
        'dana bonfile': 'Dana Bonfile',
        bonfile: 'Bonfile',
        biftek: 'Biftek',
        steak: 'Steak',
        antrikot: 'Antrikot',
        'et kavurma': 'Et Kavurma',
        'kirmizi et': 'Kırmızı Et',
      },
      defaultGrams: 180,
      defaultUnit: 'g',
      units: { porsiyon: 180, adet: 180 },
    },
    {
      gidaEn: 'Kofte',
      fallbackKcal: 250,
      macros: { pro: 19.5, carb: 5.5, fat: 16.5 },
      keywords: ['izgara kofte', 'anne koftesi', 'kasap kofte', 'kofte'],
      titles: {
        'izgara kofte': 'Izgara Köfte',
        'anne koftesi': 'Anne Köftesi',
        'kasap kofte': 'Kasap Köfte',
        kofte: 'Köfte',
      },
      defaultGrams: 150,
      defaultUnit: 'g',
      units: { adet: 50, tane: 50, porsiyon: 150 },
    },
    {
      gidaEn: 'Doner Kebab',
      fallbackKcal: 250,
      macros: { pro: 18.0, carb: 14.0, fat: 13.5 },
      keywords: ['et doner', 'tavuk doner', 'doner', 'iskender', 'adana kebap', 'urfa kebap', 'kebap'],
      titles: {
        'et doner': 'Et Döner',
        'tavuk doner': 'Tavuk Döner',
        doner: 'Döner',
        iskender: 'İskender',
        'adana kebap': 'Adana Kebap',
        'urfa kebap': 'Urfa Kebap',
        kebap: 'Kebap',
      },
      defaultGrams: 200,
      defaultUnit: 'g',
      units: { porsiyon: 200, durum: 250, adet: 200 },
    },

    // --- BALIK ---
    {
      gidaEn: 'Salmon',
      fallbackKcal: 208,
      macros: { pro: 20.4, carb: 0.0, fat: 13.4 },
      keywords: ['somon baligi', 'izgara somon', 'somon'],
      titles: {
        'somon baligi': 'Somon Balığı',
        'izgara somon': 'Izgara Somon',
        somon: 'Somon',
      },
      defaultGrams: 180,
      defaultUnit: 'g',
      units: { porsiyon: 180, dilim: 160, adet: 180 },
    },
    {
      gidaEn: 'Canned tuna (water)',
      fallbackKcal: 110,
      macros: { pro: 25.0, carb: 0.0, fat: 1.0 },
      keywords: ['light ton baligi', 'ton baligi', 'ton balik'],
      titles: {
        'light ton baligi': 'Light Ton Balığı',
        'ton baligi': 'Ton Balığı',
        'ton balik': 'Ton Balığı',
      },
      defaultGrams: 80,
      defaultUnit: 'g',
      units: { kutu: 80, paket: 80, konserve: 80, porsiyon: 100 },
    },
    {
      gidaEn: 'Sea bass',
      fallbackKcal: 97,
      macros: { pro: 19.5, carb: 0.0, fat: 2.0 },
      keywords: ['levrek', 'cipura', 'hamsi', 'istavrit', 'balik'],
      titles: {
        levrek: 'Levrek',
        cipura: 'Çipura',
        hamsi: 'Hamsi',
        istavrit: 'İstavrit',
        balik: 'Balık',
      },
      defaultGrams: 200,
      defaultUnit: 'g',
      units: { adet: 220, porsiyon: 200 },
    },

    // --- PİLAV, MAKARNA, YULAF, BAKLİYAT ---
    {
      gidaEn: 'White rice (cooked)',
      fallbackKcal: 130,
      macros: { pro: 2.7, carb: 28.2, fat: 0.3 },
      keywords: [
        'haslanmis baldo pirinc',
        'baldo pirinc pilavi',
        'baldo pirinc',
        'haslanmis pirinc',
        'pirinc pilavi',
        'beyaz pirinc',
        'basmati pirinc',
        'pilav',
        'pirinc',
      ],
      titles: {
        'haslanmis baldo pirinc': 'Haşlanmış Baldo Pirinç',
        'baldo pirinc pilavi': 'Baldo Pirinç Pilavı',
        'baldo pirinc': 'Baldo Pirinç',
        'haslanmis pirinc': 'Haşlanmış Pirinç',
        'pirinc pilavi': 'Pirinç Pilavı',
        'beyaz pirinc': 'Beyaz Pirinç',
        'basmati pirinc': 'Basmati Pirinç',
        pilav: 'Pilav',
        pirinc: 'Pirinç',
      },
      defaultGrams: 150,
      defaultUnit: 'g',
      units: { porsiyon: 150, tabak: 180, kase: 160, yemek_kasigi: 20, kepce: 100 },
    },
    {
      gidaEn: 'Brown rice (cooked)',
      fallbackKcal: 111,
      macros: { pro: 2.6, carb: 23.0, fat: 0.9 },
      keywords: ['esmer pirinc', 'kepekli pirinc', 'bulgur pilavi', 'bulgur'],
      titles: {
        'esmer pirinc': 'Esmer Pirinç',
        'kepekli pirinc': 'Kepekli Pirinç',
        'bulgur pilavi': 'Bulgur Pilavı',
        bulgur: 'Bulgur',
      },
      defaultGrams: 150,
      defaultUnit: 'g',
      units: { porsiyon: 150, tabak: 180, kase: 160, yemek_kasigi: 20 },
    },
    {
      gidaEn: 'Pasta (cooked)',
      fallbackKcal: 150,
      macros: { pro: 5.5, carb: 30.0, fat: 0.9 },
      keywords: ['haslanmis makarna', 'kepekli makarna', 'spagetti', 'penne', 'makarna', 'eriste'],
      titles: {
        'haslanmis makarna': 'Haşlanmış Makarna',
        'kepekli makarna': 'Kepekli Makarna',
        spagetti: 'Spagetti',
        penne: 'Penne',
        makarna: 'Makarna',
        eriste: 'Erişte',
      },
      defaultGrams: 180,
      defaultUnit: 'g',
      units: { porsiyon: 180, tabak: 200, kase: 160, yemek_kasigi: 20 },
    },
    {
      gidaEn: 'Manti',
      fallbackKcal: 240,
      macros: { pro: 8.5, carb: 36.0, fat: 6.5 },
      keywords: ['kayseri mantisi', 'manti'],
      titles: {
        'kayseri mantisi': 'Kayseri Mantısı',
        manti: 'Mantı',
      },
      defaultGrams: 200,
      defaultUnit: 'g',
      units: { porsiyon: 200, tabak: 220, kase: 180 },
    },
    {
      gidaEn: 'Rolled oats',
      fallbackKcal: 370,
      macros: { pro: 13.2, carb: 63.0, fat: 6.5 },
      keywords: ['yulaf ezmesi', 'yulaf lapasi', 'yulaf'],
      titles: {
        'yulaf ezmesi': 'Yulaf Ezmesi',
        'yulaf lapasi': 'Yulaf Lapası',
        yulaf: 'Yulaf',
      },
      defaultGrams: 50,
      defaultUnit: 'g',
      units: { yemek_kasigi: 12, kase: 60, bardak: 80, su_bardagi: 80, porsiyon: 50 },
    },
    {
      gidaEn: 'Quinoa (cooked)',
      fallbackKcal: 120,
      macros: { pro: 4.4, carb: 21.3, fat: 1.9 },
      keywords: ['kinoa', 'karabugday', 'grecka'],
      titles: {
        kinoa: 'Kinoa',
        karabugday: 'Karabuğday',
        grecka: 'Greçka',
      },
      defaultGrams: 150,
      defaultUnit: 'g',
      units: { porsiyon: 150, tabak: 160, yemek_kasigi: 20 },
    },
    {
      gidaEn: 'Lentils (cooked)',
      fallbackKcal: 116,
      macros: { pro: 9.0, carb: 20.1, fat: 0.4 },
      keywords: ['yesil mercimek', 'kirmizi mercimek', 'mercimek', 'nohut', 'kuru fasulye', 'fasulye'],
      titles: {
        'yesil mercimek': 'Yeşil Mercimek',
        'kirmizi mercimek': 'Kırmızı Mercimek',
        mercimek: 'Mercimek',
        nohut: 'Nohut',
        'kuru fasulye': 'Kuru Fasulye',
        fasulye: 'Fasulye',
      },
      defaultGrams: 200,
      defaultUnit: 'g',
      units: { tabak: 220, porsiyon: 200, kase: 200, yemek_kasigi: 30 },
    },

    // --- YUMURTA, PEYNİR, KAHVALTILIKLAR ---
    {
      gidaEn: 'Egg (whole)',
      fallbackKcal: 143,
      macros: { pro: 12.6, carb: 0.7, fat: 9.5 },
      keywords: ['haslanmis yumurta', 'sahanda yumurta', 'tavada yumurta', 'omlet', 'menemen', 'yumurta'],
      titles: {
        'haslanmis yumurta': 'Haşlanmış Yumurta',
        'sahanda yumurta': 'Sahanda Yumurta',
        'tavada yumurta': 'Tavada Yumurta',
        omlet: 'Omlet',
        menemen: 'Menemen',
        yumurta: 'Yumurta',
      },
      defaultGrams: 50,
      defaultUnit: 'adet',
      units: { adet: 50, tane: 50, porsiyon: 100 },
    },
    {
      gidaEn: 'Feta',
      fallbackKcal: 264,
      macros: { pro: 14.2, carb: 4.1, fat: 21.3 },
      keywords: ['ezine peyniri', 'ezine peynir', 'ezine', 'beyaz peynir', 'suzme peynir', 'peynir'],
      titles: {
        'ezine peyniri': 'Ezine Peyniri',
        'ezine peynir': 'Ezine Peyniri',
        ezine: 'Ezine Peyniri',
        'beyaz peynir': 'Beyaz Peynir',
        'suzme peynir': 'Süzme Peynir',
        peynir: 'Peynir',
      },
      defaultGrams: 40,
      defaultUnit: 'g',
      units: { dilim: 30, kalip: 35, adet: 30, yemek_kasigi: 25, porsiyon: 50 },
    },
    {
      gidaEn: 'Cheddar',
      fallbackKcal: 402,
      macros: { pro: 24.9, carb: 1.3, fat: 33.1 },
      keywords: ['kasar peyniri', 'eski kasar', 'taze kasar', 'kasar', 'cedar'],
      titles: {
        'kasar peyniri': 'Kaşar Peyniri',
        'eski kasar': 'Eski Kaşar',
        'taze kasar': 'Taze Kaşar',
        kasar: 'Kaşar Peyniri',
        cedar: 'Çedar Peyniri',
      },
      defaultGrams: 30,
      defaultUnit: 'g',
      units: { dilim: 25, adet: 25, porsiyon: 40 },
    },
    {
      gidaEn: 'Cottage cheese',
      fallbackKcal: 98,
      macros: { pro: 11.1, carb: 3.4, fat: 4.3 },
      keywords: ['lor peyniri', 'lor', 'cokelek', 'labne'],
      titles: {
        'lor peyniri': 'Lor Peyniri',
        lor: 'Lor Peyniri',
        cokelek: 'Çökelek',
        labne: 'Labne',
      },
      defaultGrams: 50,
      defaultUnit: 'g',
      units: { yemek_kasigi: 20, kase: 100, porsiyon: 60 },
    },
    {
      gidaEn: 'Black olive',
      fallbackKcal: 116,
      macros: { pro: 0.8, carb: 6.0, fat: 10.7 },
      keywords: ['siyah zeytin', 'yesil zeytin', 'zeytin'],
      titles: {
        'siyah zeytin': 'Siyah Zeytin',
        'yesil zeytin': 'Yeşil Zeytin',
        zeytin: 'Zeytin',
      },
      defaultGrams: 30,
      defaultUnit: 'adet',
      units: { adet: 4, tane: 4, yemek_kasigi: 15, porsiyon: 30 },
    },
    {
      gidaEn: 'Peanut butter',
      fallbackKcal: 588,
      macros: { pro: 25.0, carb: 20.0, fat: 50.0 },
      keywords: ['fistik ezmesi', 'yer fistigi ezmesi', 'badem ezmesi', 'findik ezmesi'],
      titles: {
        'fistik ezmesi': 'Fıstık Ezmesi',
        'yer fistigi ezmesi': 'Yer Fıstığı Ezmesi',
        'badem ezmesi': 'Badem Ezmesi',
        'findik ezmesi': 'Fındık Ezmesi',
      },
      defaultGrams: 20,
      defaultUnit: 'g',
      units: { tatli_kasigi: 10, yemek_kasigi: 20, cay_kasigi: 5 },
    },
    {
      gidaEn: 'Honey',
      fallbackKcal: 304,
      macros: { pro: 0.3, carb: 82.4, fat: 0.0 },
      keywords: ['suzme bal', 'cicek bali', 'bal', 'recel', 'pekmez'],
      titles: {
        'suzme bal': 'Süzme Bal',
        'cicek bali': 'Çiçek Balı',
        bal: 'Bal',
        recel: 'Reçel',
        pekmez: 'Pekmez',
      },
      defaultGrams: 15,
      defaultUnit: 'g',
      units: { tatli_kasigi: 10, yemek_kasigi: 20, cay_kasigi: 5 },
    },
    {
      gidaEn: 'Unsalted butter',
      fallbackKcal: 717,
      macros: { pro: 0.9, carb: 0.1, fat: 81.1 },
      keywords: ['tereyagi', 'kaymak'],
      titles: {
        tereyagi: 'Tereyağı',
        kaymak: 'Kaymak',
      },
      defaultGrams: 10,
      defaultUnit: 'g',
      units: { tatli_kasigi: 5, yemek_kasigi: 14, cay_kasigi: 3 },
    },
    {
      gidaEn: 'Olive oil',
      fallbackKcal: 900,
      macros: { pro: 0.0, carb: 0.0, fat: 100.0 },
      keywords: ['zeytinyagi', 'sivi yag'],
      titles: {
        zeytinyagi: 'Zeytinyağı',
        'sivi yag': 'Sıvı Yağ',
      },
      defaultGrams: 10,
      defaultUnit: 'ml',
      units: { yemek_kasigi: 14, tatli_kasigi: 5, cay_kasigi: 3 },
    },
    {
      gidaEn: 'Sujuk',
      fallbackKcal: 400,
      macros: { pro: 19.0, carb: 2.0, fat: 35.0 },
      keywords: ['dana sucuk', 'sucuk', 'salam', 'sosis', 'pastirma'],
      titles: {
        'dana sucuk': 'Dana Sucuk',
        sucuk: 'Sucuk',
        salam: 'Salam',
        sosis: 'Sosis',
        pastirma: 'Pastırma',
      },
      defaultGrams: 50,
      defaultUnit: 'g',
      units: { dilim: 12, adet: 40, porsiyon: 60 },
    },

    // --- SEBZELER & MEYVELER ---
    {
      gidaEn: 'Sweet corn',
      fallbackKcal: 86,
      macros: { pro: 3.3, carb: 18.7, fat: 1.4 },
      keywords: ['sut misir', 'haslanmis misir', 'konserve misir', 'misir'],
      titles: {
        'sut misir': 'Süt Mısır',
        'haslanmis misir': 'Haşlanmış Mısır',
        'konserve misir': 'Konserve Mısır',
        misir: 'Mısır',
      },
      defaultGrams: 75,
      defaultUnit: 'g',
      units: { yemek_kasigi: 25, tatli_kasigi: 10, bardak: 140, kase: 120, kutu: 150, adet: 120 },
    },
    {
      gidaEn: 'Potato',
      fallbackKcal: 80,
      macros: { pro: 2.0, carb: 17.5, fat: 0.1 },
      keywords: ['haslanmis patates', 'firinda patates', 'patates puresi', 'patates'],
      titles: {
        'haslanmis patates': 'Haşlanmış Patates',
        'firinda patates': 'Fırında Patates',
        'patates puresi': 'Patates Püresi',
        patates: 'Patates',
      },
      defaultGrams: 150,
      defaultUnit: 'g',
      units: { adet: 150, tane: 150, porsiyon: 180, yemek_kasigi: 30 },
    },
    {
      gidaEn: 'French fries (Portion)',
      fallbackKcal: 312,
      macros: { pro: 3.4, carb: 41.4, fat: 14.7 },
      keywords: ['patates kizartmasi', 'kizarmis patates'],
      titles: {
        'patates kizartmasi': 'Patates Kızartması',
        'kizarmis patates': 'Kızarmış Patates',
      },
      defaultGrams: 115,
      defaultUnit: 'g',
      units: { porsiyon: 115, tabak: 150 },
    },
    {
      gidaEn: 'Broccoli',
      fallbackKcal: 34,
      macros: { pro: 2.8, carb: 6.6, fat: 0.4 },
      keywords: ['haslanmis brokoli', 'brokoli', 'karnabahar'],
      titles: {
        'haslanmis brokoli': 'Haşlanmış Brokoli',
        brokoli: 'Brokoli',
        karnabahar: 'Karnabahar',
      },
      defaultGrams: 150,
      defaultUnit: 'g',
      units: { porsiyon: 150, tabak: 180, kase: 140 },
    },
    {
      gidaEn: 'Tomato',
      fallbackKcal: 18,
      macros: { pro: 0.9, carb: 3.9, fat: 0.2 },
      keywords: ['ceri domates', 'domates'],
      titles: {
        'ceri domates': 'Çeri Domates',
        domates: 'Domates',
      },
      defaultGrams: 120,
      defaultUnit: 'g',
      units: { adet: 120, tane: 120 },
    },
    {
      gidaEn: 'Cucumber',
      fallbackKcal: 15,
      macros: { pro: 0.7, carb: 3.6, fat: 0.1 },
      keywords: ['salatalik', 'hiyar'],
      titles: {
        salatalik: 'Salatalık',
        hiyar: 'Salatalık',
      },
      defaultGrams: 120,
      defaultUnit: 'g',
      units: { adet: 120, tane: 120 },
    },
    {
      gidaEn: 'Salad',
      fallbackKcal: 15,
      macros: { pro: 1.2, carb: 2.8, fat: 0.2 },
      keywords: ['coban salata', 'mevsim salata', 'yesil salata', 'salata', 'marul', 'roka', 'yesillik'],
      titles: {
        'coban salata': 'Çoban Salata',
        'mevsim salata': 'Mevsim Salata',
        'yesil salata': 'Yeşil Salata',
        salata: 'Salata',
        marul: 'Marul',
        roka: 'Roka',
        yesillik: 'Yeşillik',
      },
      defaultGrams: 180,
      defaultUnit: 'g',
      units: { kase: 180, tabak: 200, porsiyon: 180 },
    },
    {
      gidaEn: 'Avocado',
      fallbackKcal: 160,
      macros: { pro: 2.0, carb: 8.5, fat: 14.7 },
      keywords: ['avokado'],
      titles: { avokado: 'Avokado' },
      defaultGrams: 150,
      defaultUnit: 'g',
      units: { adet: 150, tane: 150, dilim: 25 },
    },
    {
      gidaEn: 'Banana',
      fallbackKcal: 89,
      macros: { pro: 1.1, carb: 22.8, fat: 0.3 },
      keywords: ['yerli muz', 'ithal muz', 'muz'],
      titles: {
        'yerli muz': 'Yerli Muz',
        'ithal muz': 'İthal Muz',
        muz: 'Muz',
      },
      defaultGrams: 120,
      defaultUnit: 'adet',
      units: { adet: 120, tane: 120 },
    },
    {
      gidaEn: 'Apple',
      fallbackKcal: 52,
      macros: { pro: 0.3, carb: 13.8, fat: 0.2 },
      keywords: ['yesil elma', 'kirmizi elma', 'elma', 'armut', 'portakal', 'mandalina', 'cilek', 'karpuz', 'kavun'],
      titles: {
        'yesil elma': 'Yeşil Elma',
        'kirmizi elma': 'Kırmızı Elma',
        elma: 'Elma',
        armut: 'Armut',
        portakal: 'Portakal',
        mandalina: 'Mandalina',
        cilek: 'Çilek',
        karpuz: 'Karpuz',
        kavun: 'Kavun',
      },
      defaultGrams: 150,
      defaultUnit: 'adet',
      units: { adet: 150, tane: 150, dilim: 180, kase: 150 },
    },

    // --- İÇECEKLER & SÜT ÜRÜNLERİ ---
    {
      gidaEn: 'Ayran',
      fallbackKcal: 40,
      macros: { pro: 2.1, carb: 3.1, fat: 2.1 },
      keywords: ['acik ayran', 'yayik ayrani', 'ayran'],
      titles: {
        'acik ayran': 'Açık Ayran',
        'yayik ayrani': 'Yayık Ayranı',
        ayran: 'Ayran',
      },
      defaultGrams: 200,
      defaultUnit: 'ml',
      units: { bardak: 200, su_bardagi: 200, kupa: 250, kutu: 250, sise: 250, adet: 200 },
    },
    {
      gidaEn: 'Semi-skimmed milk',
      fallbackKcal: 47,
      macros: { pro: 3.4, carb: 4.9, fat: 1.5 },
      keywords: ['yarim yagli sut', 'laktozsuz sut', 'sut'],
      titles: {
        'yarim yagli sut': 'Yarım Yağlı Süt',
        'laktozsuz sut': 'Laktozsuz Süt',
        sut: 'Süt',
      },
      defaultGrams: 200,
      defaultUnit: 'ml',
      units: { bardak: 200, su_bardagi: 200, kupa: 250, kutu: 200 },
    },
    {
      gidaEn: 'Plain yogurt',
      fallbackKcal: 61,
      macros: { pro: 3.5, carb: 4.7, fat: 3.3 },
      keywords: ['suzme yogurt', 'ev yogurdu', 'yogurt', 'cacik', 'kefir'],
      titles: {
        'suzme yogurt': 'Süzme Yoğurt',
        'ev yogurdu': 'Ev Yoğurdu',
        yogurt: 'Yoğurt',
        cacik: 'Cacık',
        kefir: 'Kefir',
      },
      defaultGrams: 150,
      defaultUnit: 'g',
      units: { kase: 180, yemek_kasigi: 30, bardak: 200, porsiyon: 150 },
    },
    {
      gidaEn: 'Black tea (no sugar)',
      fallbackKcal: 1,
      macros: { pro: 0.0, carb: 0.2, fat: 0.0 },
      keywords: ['yesil cay', 'sekersiz cay', 'cay'],
      titles: {
        'yesil cay': 'Yeşil Çay',
        'sekersiz cay': 'Şekersiz Çay',
        cay: 'Çay',
      },
      defaultGrams: 150,
      defaultUnit: 'ml',
      units: { cay_bardagi: 100, bardak: 150, fincan: 120, kupa: 220 },
    },
    {
      gidaEn: 'Black coffee (no sugar)',
      fallbackKcal: 2,
      macros: { pro: 0.1, carb: 0.0, fat: 0.0 },
      keywords: ['turk kahvesi', 'filtre kahve', 'americano', 'espresso', 'kahve'],
      titles: {
        'turk kahvesi': 'Türk Kahvesi',
        'filtre kahve': 'Filtre Kahve',
        americano: 'Americano',
        espresso: 'Espresso',
        kahve: 'Kahve',
      },
      defaultGrams: 150,
      defaultUnit: 'ml',
      units: { fincan: 90, bardak: 180, kupa: 240 },
    },
    {
      gidaEn: 'Cappuccino',
      fallbackKcal: 45,
      macros: { pro: 2.4, carb: 4.5, fat: 2.0 },
      keywords: ['iced latte', 'latte', 'cappuccino', 'flat white', 'sutlu kahve'],
      titles: {
        'iced latte': 'Iced Latte',
        latte: 'Latte',
        cappuccino: 'Cappuccino',
        'flat white': 'Flat White',
        'sutlu kahve': 'Sütlü Kahve',
      },
      defaultGrams: 250,
      defaultUnit: 'ml',
      units: { bardak: 250, kupa: 250, fincan: 200, adet: 250 },
    },
    {
      gidaEn: 'Whey protein',
      fallbackKcal: 380,
      macros: { pro: 78.0, carb: 7.0, fat: 5.0 },
      keywords: ['whey protein', 'protein tozu', 'protein shake'],
      titles: {
        'whey protein': 'Whey Protein',
        'protein tozu': 'Protein Tozu',
        'protein shake': 'Protein Shake',
      },
      defaultGrams: 30,
      defaultUnit: 'ölçek',
      units: { olcek: 30, scoop: 30, porsiyon: 30, yemek_kasigi: 15 },
    },

    // --- EKMEK, UNLU MAMÜLLER, KURUYEMİŞ, TATLI ---
    {
      gidaEn: 'Whole wheat bread',
      fallbackKcal: 247,
      macros: { pro: 10.0, carb: 43.0, fat: 3.4 },
      keywords: ['tam bugday ekmegi', 'cavdar ekmegi', 'kepek ekmegi', 'tam bugday'],
      titles: {
        'tam bugday ekmegi': 'Tam Buğday Ekmeği',
        'cavdar ekmegi': 'Çavdar Ekmeği',
        'kepek ekmegi': 'Kepek Ekmeği',
        'tam bugday': 'Tam Buğday Ekmeği',
      },
      defaultGrams: 35,
      defaultUnit: 'dilim',
      units: { dilim: 35, adet: 35 },
    },
    {
      gidaEn: 'Sliced bread (slice)',
      fallbackKcal: 260,
      macros: { pro: 8.5, carb: 50.0, fat: 2.5 },
      keywords: ['beyaz ekmek', 'somun ekmek', 'ekmek', 'lavas', 'simit'],
      titles: {
        'beyaz ekmek': 'Beyaz Ekmek',
        'somun ekmek': 'Somun Ekmek',
        ekmek: 'Ekmek',
        lavas: 'Lavaş',
        simit: 'Simit',
      },
      defaultGrams: 35,
      defaultUnit: 'dilim',
      units: { dilim: 35, adet: 100, ceyrek: 60, yarim: 125 },
    },
    {
      gidaEn: 'Almonds',
      fallbackKcal: 579,
      macros: { pro: 21.2, carb: 21.6, fat: 49.9 },
      keywords: ['cig badem', 'badem', 'ceviz', 'findik', 'kaju', 'antep fistigi', 'kuruyemis'],
      titles: {
        'cig badem': 'Çiğ Badem',
        badem: 'Badem',
        ceviz: 'Ceviz',
        findik: 'Fındık',
        kaju: 'Kaju',
        'antep fistigi': 'Antep Fıstığı',
        kuruyemis: 'Kuruyemiş',
      },
      defaultGrams: 30,
      defaultUnit: 'g',
      units: { avuc: 30, adet: 2.5, tane: 2.5, porsiyon: 30 },
    },
    {
      gidaEn: 'Dark chocolate 70%',
      fallbackKcal: 598,
      macros: { pro: 7.8, carb: 45.9, fat: 42.6 },
      keywords: ['bitter cikolata', 'sutlu cikolata', 'cikolata', 'baklava'],
      titles: {
        'bitter cikolata': 'Bitter Çikolata',
        'sutlu cikolata': 'Sütlü Çikolata',
        cikolata: 'Çikolata',
        baklava: 'Baklava',
      },
      defaultGrams: 30,
      defaultUnit: 'g',
      units: { kare: 6, parca: 15, dilim: 45, adet: 40, paket: 60 },
    },
  ];

  // gida.json içindeki gerçek kcal_per_100g ve weight_per_unit değerlerini her kayda bağla
  const compiled = entries.map((e) => {
    const ref = getGidaRef(e.gidaEn, e.fallbackKcal, e.defaultGrams);
    return {
      ...e,
      per100: {
        cal: ref.kcal,
        pro: e.macros.pro,
        carb: e.macros.carb,
        fat: e.macros.fat,
      },
      defaultGrams: ref.unitWeight > 0 ? ref.unitWeight : e.defaultGrams,
    };
  });

  // Ek olarak gida.json içindeki 700+ besinin tamamını (İngilizce ve Fransızca isimleriyle) otomatik ekle
  for (const raw of RAW_GIDA_LIST) {
    const kcal = Number(raw.kcal_per_100g || 0);
    if (kcal <= 0) continue;
    const enName = (raw.english_name || '').trim();
    const frName = (raw.name || '').trim();
    const enLower = enName.toLowerCase();
    const frLower = frName.toLowerCase();

    const kws = [];
    const titles = {};
    if (enLower.length >= 3) {
      kws.push(enLower);
      titles[enLower] = enName;
    }
    if (frLower.length >= 3 && frLower !== enLower) {
      kws.push(frLower);
      titles[frLower] = enName || frName;
    }

    if (kws.length > 0) {
      // Kalori yoğunluğuna göre dengeli makro tahmini
      const estPro = Number(((kcal * 0.14) / 4).toFixed(1));
      const estCarb = Number(((kcal * 0.50) / 4).toFixed(1));
      const estFat = Number(((kcal * 0.36) / 9).toFixed(1));
      const unitW = Number(raw.weight_per_unit) > 0 ? Number(raw.weight_per_unit) : 100;

      compiled.push({
        title: enName || frName,
        keywords: kws,
        titles,
        per100: { cal: kcal, pro: estPro, carb: estCarb, fat: estFat },
        defaultGrams: unitW,
        defaultUnit: raw.type === 'unit' ? 'adet' : raw.type === 'liquid' ? 'ml' : 'g',
        units: { adet: unitW, tane: unitW, porsiyon: unitW },
      });
    }
  }

  return compiled;
}

const NUTRITION_DB = buildNutritionDictionary();

const SORTED_FOOD_MATCHERS = [];
for (const item of NUTRITION_DB) {
  for (const kw of item.keywords) {
    SORTED_FOOD_MATCHERS.push({
      keyword: kw,
      item,
      length: kw.length,
    });
  }
}
SORTED_FOOD_MATCHERS.sort((a, b) => b.length - a.length);

// ============================================================================
// 4. BİRİM VE MİKTAR AYRIŞTIRICI
// ============================================================================
function parseQuantityAndUnitFromWindow(windowText, foodItem) {
  let clean = windowText.trim();

  for (const [word, val] of Object.entries(WORD_NUMBERS)) {
    const wordRegex = new RegExp(`\\b${word}\\b`, 'g');
    clean = clean.replace(wordRegex, String(val));
  }

  const unitRegex =
    /(\d+(?:\.\d+)?)\s*(gram|gr|g|ml|mililitre|litre|lt|yemek\s+kasigi|yk|corba\s+kasigi|tatli\s+kasigi|tk|cay\s+kasigi|su\s+bardagi|cay\s+bardagi|bardak|kupa|fincan|kase|tabak|porsiyon|dilim|adet|tane|avuc|kepce|olcek|scoop|paket|kutu|sise|durum|sis|kalip|sikim|parca|kare|top)?/gi;

  const matches = [...clean.matchAll(unitRegex)];

  if (matches.length === 0) {
    const grams = foodItem.defaultGrams;
    const label =
      foodItem.defaultUnit === 'adet'
        ? '1 Adet'
        : foodItem.defaultUnit === 'ml'
        ? `${grams}ml`
        : `${grams}g`;
    return { grams, label };
  }

  const lastMatch = matches[matches.length - 1];
  const rawQty = parseFloat(lastMatch[1]);
  const rawUnit = (lastMatch[2] || '').trim().replace(/\s+/g, '_');
  const qty = rawQty > 0 ? rawQty : 1;

  if (['gram', 'gr', 'g'].includes(rawUnit)) return { grams: qty, label: `${qty}g` };
  if (['ml', 'mililitre'].includes(rawUnit)) return { grams: qty, label: `${qty}ml` };
  if (['litre', 'lt'].includes(rawUnit)) return { grams: qty * 1000, label: `${qty}L` };

  const unitWeights = {
    yemek_kasigi: foodItem.units?.yemek_kasigi || 20,
    yk: foodItem.units?.yemek_kasigi || 20,
    corba_kasigi: foodItem.units?.yemek_kasigi || 20,
    tatli_kasigi: foodItem.units?.tatli_kasigi || 10,
    tk: foodItem.units?.tatli_kasigi || 10,
    cay_kasigi: foodItem.units?.cay_kasigi || 5,
    su_bardagi: foodItem.units?.su_bardagi || foodItem.units?.bardak || 200,
    bardak: foodItem.units?.bardak || 200,
    cay_bardagi: 100,
    kupa: foodItem.units?.kupa || 250,
    fincan: foodItem.units?.fincan || 90,
    kase: foodItem.units?.kase || 180,
    tabak: foodItem.units?.tabak || 200,
    porsiyon: foodItem.units?.porsiyon || foodItem.defaultGrams,
    dilim: foodItem.units?.dilim || 30,
    adet: foodItem.units?.adet || foodItem.defaultGrams,
    tane: foodItem.units?.tane || foodItem.units?.adet || foodItem.defaultGrams,
    avuc: foodItem.units?.avuc || 30,
    kepce: foodItem.units?.kepce || 100,
    olcek: foodItem.units?.olcek || 30,
    scoop: foodItem.units?.scoop || 30,
    paket: foodItem.units?.paket || 60,
    kutu: foodItem.units?.kutu || 150,
    sise: foodItem.units?.sise || 250,
    durum: foodItem.units?.durum || 240,
    sis: foodItem.units?.sis || 100,
    kalip: foodItem.units?.kalip || 35,
    sikim: foodItem.units?.sikim || 25,
    parca: foodItem.units?.parca || 30,
    kare: foodItem.units?.kare || 6,
    top: foodItem.units?.top || 50,
  };

  const unitDisplayNames = {
    yemek_kasigi: 'Yemek Kaşığı',
    yk: 'Yemek Kaşığı',
    corba_kasigi: 'Yemek Kaşığı',
    tatli_kasigi: 'Tatlı Kaşığı',
    tk: 'Tatlı Kaşığı',
    cay_kasigi: 'Çay Kaşığı',
    su_bardagi: 'Su Bardağı',
    bardak: 'Bardak',
    cay_bardagi: 'Çay Bardağı',
    kupa: 'Kupa',
    fincan: 'Fincan',
    kase: 'Kase',
    tabak: 'Tabak',
    porsiyon: 'Porsiyon',
    dilim: 'Dilim',
    adet: 'Adet',
    tane: 'Adet',
    avuc: 'Avuç',
    kepce: 'Kepçe',
    olcek: 'Ölçek',
    scoop: 'Ölçek',
    paket: 'Paket',
    kutu: 'Kutu',
    sise: 'Şişe',
    durum: 'Dürüm',
    sis: 'Şiş',
    kalip: 'Kalıp',
    sikim: 'Sıkım',
    parca: 'Parça',
    kare: 'Kare',
    top: 'Top',
  };

  if (rawUnit && unitWeights[rawUnit]) {
    const grams = Math.round(qty * unitWeights[rawUnit]);
    const prettyUnit = unitDisplayNames[rawUnit] || rawUnit;
    return { grams, label: `${qty} ${prettyUnit}` };
  }

  if (qty >= 25) {
    const unitSuffix = foodItem.defaultUnit === 'ml' ? 'ml' : 'g';
    return { grams: qty, label: `${qty}${unitSuffix}` };
  } else {
    const singleWeight = foodItem.units?.adet || foodItem.units?.porsiyon || foodItem.defaultGrams;
    const grams = Math.round(qty * singleWeight);
    const unitName = foodItem.defaultUnit === 'adet' ? 'Adet' : 'Porsiyon';
    return { grams, label: `${qty} ${unitName}` };
  }
}

// ============================================================================
// 5. ÇOKLU BESİN TARAYICI
// ============================================================================
function parseMultiFoodsLocally(userMessage) {
  const normalized = normalizeTurkish(userMessage);
  let maskedText = normalized;
  const detectedMatches = [];

  for (const matcher of SORTED_FOOD_MATCHERS) {
    const kw = matcher.keyword;
    const escapedKw = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(
      `(?:^|\\s|[.,;+()\\-])${escapedKw}(?=$|\\s|[.,;+()\\-]|i\\b|u\\b|a\\b|e\\b|yi\\b|yu\\b|ya\\b|ye\\b|ni\\b|nu\\b|na\\b|ne\\b|si\\b|su\\b)`,
      'g'
    );

    let match;
    while ((match = regex.exec(maskedText)) !== null) {
      const fullMatchStr = match[0];
      const kwStartOffset = fullMatchStr.indexOf(kw);
      const startIdx = match.index + kwStartOffset;
      const endIdx = startIdx + kw.length;

      detectedMatches.push({
        startIdx,
        endIdx,
        keyword: kw,
        foodItem: matcher.item,
      });

      maskedText =
        maskedText.substring(0, startIdx) +
        '#'.repeat(kw.length) +
        maskedText.substring(endIdx);
    }
  }

  detectedMatches.sort((a, b) => a.startIdx - b.startIdx);

  const items = [];
  for (let i = 0; i < detectedMatches.length; i++) {
    const current = detectedMatches[i];
    const prevEnd = i === 0 ? 0 : detectedMatches[i - 1].endIdx;

    let prefixWindow = normalized.substring(prevEnd, current.startIdx);

    if (!/\d/.test(prefixWindow) && !/\b(bir|iki|uc|dort|bes|yarim|ceyrek)\b/.test(prefixWindow)) {
      const nextStart = i + 1 < detectedMatches.length ? detectedMatches[i + 1].startIdx : normalized.length;
      const suffixWindow = normalized.substring(current.endIdx, Math.min(current.endIdx + 20, nextStart));
      if (/^\s*\(?\d+\s*(?:g|gr|gram|ml|adet)/i.test(suffixWindow)) {
        prefixWindow = suffixWindow;
      }
    }

    const { grams, label } = parseQuantityAndUnitFromWindow(prefixWindow, current.foodItem);
    const ratio = grams / 100.0;

    const calories = Math.max(1, Math.round(current.foodItem.per100.cal * ratio));
    const protein_g = Number((current.foodItem.per100.pro * ratio).toFixed(1));
    const carbs_g = Number((current.foodItem.per100.carb * ratio).toFixed(1));
    const fats_g = Number((current.foodItem.per100.fat * ratio).toFixed(1));

    const resolvedTitle =
      (current.foodItem.titles && current.foodItem.titles[current.keyword]) ||
      current.foodItem.title;

    items.push({
      food_name: `${resolvedTitle} (${label})`,
      calories,
      protein_g,
      carbs_g,
      fats_g,
      grams,
    });
  }

  return items;
}

function parseFoodLocally(userMessage) {
  const items = parseMultiFoodsLocally(userMessage);

  if (items.length > 0) {
    const totalCalories = items.reduce((acc, it) => acc + it.calories, 0);
    const totalProtein = Number(items.reduce((acc, it) => acc + it.protein_g, 0).toFixed(1));
    const totalCarbs = Number(items.reduce((acc, it) => acc + it.carbs_g, 0).toFixed(1));
    const totalFats = Number(items.reduce((acc, it) => acc + it.fats_g, 0).toFixed(1));
    const combinedName = items.map((it) => it.food_name).join(' + ');

    return {
      food_name: combinedName,
      calories: totalCalories,
      protein_g: totalProtein,
      carbs_g: totalCarbs,
      fats_g: totalFats,
      items,
    };
  }

  const clean = userMessage
    .replace(/yedim|içtim|ictim|tükettim|bunu ekler misin\??|bunları kaydet|kaydet|öğünlerime ekle|öğünüme ekle|listeye ekle|ekle|az önce|lütfen/gi, '')
    .trim();
  const fallbackName = clean ? clean.charAt(0).toUpperCase() + clean.slice(1) : 'Öğün';

  const singleFallback = {
    food_name: fallbackName,
    calories: 180,
    protein_g: 8.0,
    carbs_g: 20.0,
    fats_g: 6.0,
  };

  return {
    ...singleFallback,
    items: [singleFallback],
  };
}

// ============================================================================
// 6. AI VE YEREL BESİN ÇIKARICI
// ============================================================================
function extractFoodLog(replyText, userMessage) {
  const localResult = parseFoodLocally(userMessage);
  const tagMatch = replyText ? replyText.match(/\[BESIN_KAYIT:\s*(\{[\s\S]*?\}|\[[\s\S]*?\])\s*\]/i) : null;

  if (tagMatch) {
    try {
      const parsed = JSON.parse(tagMatch[1]);

      if (Array.isArray(parsed) && parsed.length > 0) {
        if (localResult.items && localResult.items.length > parsed.length) {
          return localResult;
        }
        const cleanedParsed = parsed.map((item, idx) => {
          const hasSlashGroup = typeof item.food_name === 'string' && item.food_name.includes('/');
          const fallbackTitle = localResult.items?.[idx]?.food_name;
          return {
            ...item,
            food_name: hasSlashGroup && fallbackTitle ? fallbackTitle : item.food_name || fallbackTitle || 'Öğün',
          };
        });
        const totalCal = cleanedParsed.reduce((s, i) => s + Number(i.calories || 0), 0);
        const totalPro = Number(cleanedParsed.reduce((s, i) => s + Number(i.protein_g || 0), 0).toFixed(1));
        const totalCarb = Number(cleanedParsed.reduce((s, i) => s + Number(i.carbs_g || 0), 0).toFixed(1));
        const totalFat = Number(cleanedParsed.reduce((s, i) => s + Number(i.fats_g || 0), 0).toFixed(1));
        return {
          food_name: cleanedParsed.map((i) => i.food_name).join(' + '),
          calories: totalCal,
          protein_g: totalPro,
          carbs_g: totalCarb,
          fats_g: totalFat,
          items: cleanedParsed,
        };
      }

      if (parsed && parsed.calories !== undefined && Number(parsed.calories) > 0) {
        if (
          localResult.items &&
          localResult.items.length > 1 &&
          Math.abs(Number(parsed.calories) - localResult.calories) > 80
        ) {
          return localResult;
        }

        const hasSlashGroup = typeof parsed.food_name === 'string' && parsed.food_name.includes('/');
        const resolvedFoodName = hasSlashGroup ? localResult.food_name : parsed.food_name || localResult.food_name;

        const resolvedItems =
          Array.isArray(parsed.items) && parsed.items.length > 0
            ? parsed.items
            : localResult.items && localResult.items.length > 1
            ? localResult.items
            : [{ ...parsed, food_name: resolvedFoodName }];

        return {
          food_name: resolvedFoodName,
          calories: Math.round(Number(parsed.calories)),
          protein_g: Number(Number(parsed.protein_g || 0).toFixed(1)),
          carbs_g: Number(Number(parsed.carbs_g || 0).toFixed(1)),
          fats_g: Number(Number(parsed.fats_g || 0).toFixed(1)),
          items: resolvedItems,
        };
      }
    } catch (_) {}
  }

  return localResult;
}

// ============================================================================
// 7. CANLI KİLO TAKİBİ ALGILAYICI
// ============================================================================
async function checkAndApplyWeightUpdate(userMessage, userObj) {
  const norm = normalizeTurkish(userMessage);
  const currentWeight = parseFloat(userObj.weight_kg || userObj.weight || 60);
  let newWeight = null;

  const directMatch = norm.match(
    /(?:guncel\s+kilom|kilom|agirligim)?\s*(\d{2,3}(?:\.\d+)?)\s*(?:kiloya\s+(?:dustum|ciktim|ulastim|geldim)|kilo\s+oldum|kiloyum|kg\s+oldum)/i
  );
  if (directMatch) {
    const val = parseFloat(directMatch[1]);
    if (val >= 30 && val <= 250) newWeight = val;
  }

  if (newWeight === null) {
    const diffMatch = norm.match(/(\d+(?:\.\d+)?)\s*(?:kilo|kg)\s*(verdim|kaybettim|dustum|aldim|kazandim|ciktim)/i);
    if (diffMatch) {
      const diff = parseFloat(diffMatch[1]);
      const action = diffMatch[2];
      if (diff > 0 && diff <= 50) {
        if (['verdim', 'kaybettim', 'dustum'].includes(action)) {
          newWeight = Number((currentWeight - diff).toFixed(1));
        } else {
          newWeight = Number((currentWeight + diff).toFixed(1));
        }
      }
    }
  }

  if (newWeight !== null && newWeight >= 30 && newWeight <= 250) {
    try {
      const updateRes = await db.query(
        `UPDATE users SET weight_kg = $1 WHERE id = $2 RETURNING *`,
        [newWeight, userObj.id]
      );
      if (updateRes.rows.length > 0) {
        return updateRes.rows[0];
      }
    } catch (e) {
      console.error('Kilo güncelleme hatası:', e.message);
    }
  }
  return null;
}

// ============================================================================
// 8. ANA CHAT ENDPOINT'İ
// ============================================================================
router.post('/', checkLimit, async (req, res) => {
  const message = req.body?.message;
  const targetUserId = Number(req.body?.userId || req.user?.id);

  if (!message || !message.trim()) {
    return res.status(400).json({ error: 'Mesaj boş olamaz.' });
  }

  try {
    const userRes = await db.query('SELECT * FROM users WHERE id = $1 LIMIT 1', [targetUserId]);
    if (userRes.rows.length === 0) {
      return res.status(404).json({ error: 'Kullanıcı bulunamadı.' });
    }

    let u = userRes.rows[0];
    const displayName = u.name ? u.name.trim() : 'Dostum';
    const logDateStr = getIstanbulDateString();

    const updatedUserFromWeight = await checkAndApplyWeightUpdate(message, u);
    if (updatedUserFromWeight) {
      u = updatedUserFromWeight;
    }

    const localPreCheck = parseMultiFoodsLocally(message);
    const hasActionVerb =
      /yedim|içtim|ictim|tükettim|tukettim|ekle|kaydet|atıştırdım|atistirdim|kahvaltıda|öğlen|akşam|ara öğün/i.test(
        message
      );
    const isFoodAction = !updatedUserFromWeight && (localPreCheck.length > 0 || hasActionVerb);

    const preCalculatedFood = isFoodAction ? parseFoodLocally(message) : null;

    let reply = '';
    let loggedItem = null;

    try {
      const timeoutLimit = new Promise((_, reject) =>
        setTimeout(() => reject(new Error('AI_TIMEOUT_8S')), 8000)
      );

      const prompt = isFoodAction
        ? `Sen DietCo fitness ve beslenme koçusun. Danışan: ${displayName}.
Danışan yediği/içtiği besinleri söylediğinde:
1. Kesinlikle onay sorma, mesajdaki TÜM besinleri eksiksiz topladığını ve öğünlerine kaydettiğini samimi bir dille belirt.
2. Mesajda birden fazla yiyecek/içecek varsa HİÇBİRİNİ ATLAMA, her birinin kalorisini ve makrolarını ayrı ayrı hesaplayıp topla.
3. Besin isimlerini ASLA "/" ile gruplama. Kullanıcının söylediği tam besin adını yaz (örneğin "Ezine Peyniri", "Çay", "Türk Kahvesi").
4. Doğrulanmış besin tablosu verisi: ${JSON.stringify(preCalculatedFood)}
5. Yanıtının en sonuna mutlaka şu etiketi tek satırda bas:
[BESIN_KAYIT: {"food_name": "${preCalculatedFood.food_name}", "calories": ${preCalculatedFood.calories}, "protein_g": ${preCalculatedFood.protein_g}, "carbs_g": ${preCalculatedFood.carbs_g}, "fats_g": ${preCalculatedFood.fats_g}}]

Danışan Mesajı: ${message}`
        : updatedUserFromWeight
        ? `Sen DietCo fitness ve beslenme koçusun. Danışan: ${displayName}.
Danışan kilosunu güncelledi ve veritabanında yeni kilosu ${u.weight_kg} kg olarak kaydedildi. Onu tebrik et ve motivasyon ver.
Danışan Mesajı: ${message}`
        : `Sen DietCo fitness ve beslenme koçusun. Danışan: ${displayName} (Kilo: ${u.weight_kg || 60} kg, Boy: ${u.height_cm || 175} cm).
Danışanın sorusuna kısa, bilimsel, samimi ve motive edici bir yanıt ver.
Danışan Mesajı: ${message}`;

      const aiCall = ai.models.generateContent({
        model: 'gemini-3.8-flash',
        contents: prompt,
      });

      const response = await Promise.race([aiCall, timeoutLimit]);

      if (response && response.text) {
        reply = typeof response.text === 'function' ? response.text() : response.text;
      } else if (response?.candidates?.[0]?.content?.parts?.[0]?.text) {
        reply = response.candidates[0].content.parts[0].text;
      }
    } catch (err) {
      console.warn('⚠️ Model gecikmesi veya yanıt hatası, yerel motor devrede:', err.message);

      if (updatedUserFromWeight) {
        reply = `Harika ${displayName}! Güncel kilonu ${u.weight_kg} kg olarak profiline ve veritabanına işledim. Hedefine adım adım ilerliyorsun! 💪`;
      } else if (isFoodAction && preCalculatedFood) {
        if (preCalculatedFood.items && preCalculatedFood.items.length > 1) {
          const breakdownLines = preCalculatedFood.items
            .map(
              (it) =>
                `• ${it.food_name}: ${it.calories} kcal (${it.protein_g}g protein, ${it.carbs_g}g karb, ${it.fats_g}g yağ)`
            )
            .join('\n');

          reply = `Afiyet olsun ${displayName}! Söylediğin tüm besinleri ayrı ayrı hesaplayıp öğünlerine kaydettim:\n\n${breakdownLines}\n\n🔥 Toplam: ${preCalculatedFood.calories} kcal | ${preCalculatedFood.protein_g}g Protein | ${preCalculatedFood.carbs_g}g Karbonhidrat | ${preCalculatedFood.fats_g}g Yağ 💪`;
        } else {
          reply = `Afiyet olsun ${displayName}! ${preCalculatedFood.food_name} öğününü kaydettim (${preCalculatedFood.calories} kcal, ${preCalculatedFood.protein_g}g protein, ${preCalculatedFood.carbs_g}g karb, ${preCalculatedFood.fats_g}g yağ). 💪`;
        }
      } else {
        reply = `Merhaba ${displayName}! Beslenme, antrenman veya günlük öğün kaydı için ne yediğini doğrudan yazabilirsin, anında hesaplayıp kaydederim. 💪`;
      }
    }

    if (isFoodAction) {
      const food = extractFoodLog(reply, message);
      if (food && food.calories !== undefined) {
        loggedItem = {
          food_name: food.food_name,
          calories: Math.round(food.calories),
          protein_g: parseFloat(food.protein_g || 0),
          carbs_g: parseFloat(food.carbs_g || 0),
          fats_g: parseFloat(food.fats_g || 0),
        };

        const itemsToInsert =
          Array.isArray(food.items) && food.items.length > 0 ? food.items : [loggedItem];

        for (const item of itemsToInsert) {
          try {
            await db.query(
              `
              INSERT INTO food_logs (
                user_id, food_name, calories, protein_g, carbs_g, fats_g, log_date, created_at
              )
              VALUES ($1, $2, $3, $4, $5, $6, $7::date, NOW())
            `,
              [
                targetUserId,
                item.food_name || 'Öğün',
                Math.round(item.calories || 0),
                parseFloat(item.protein_g || 0),
                parseFloat(item.carbs_g || 0),
                parseFloat(item.fats_g || 0),
                logDateStr,
              ]
            );
            console.log(`✅ [food_logs INSERT BAŞARILI]: ${item.food_name} (${item.calories} kcal)`);
          } catch (dbErr) {
            console.error(`🚨 [food_logs INSERT Hatası]:`, dbErr.message);
          }
        }
      }
    }

    reply = reply
      .replace(/\[BESIN_KAYIT:\s*[\s\S]*?\]/gi, '')
      .replace(/```(?:json:food_log|json)?[\s\S]*?(?:```|$)/gi, '')
      .trim();

    await db
      .query(
        `INSERT INTO chat_messages (user_id, message, sender, created_at) VALUES ($1, $2, 'user', NOW())`,
        [targetUserId, message.trim()]
      )
      .catch(() => {});
    await db
      .query(
        `INSERT INTO chat_messages (user_id, message, sender, created_at) VALUES ($1, $2, 'model', NOW())`,
        [targetUserId, reply]
      )
      .catch(() => {});

    return res.status(200).json({
      reply,
      loggedItem,
      user: u,
      remainingQuestions: req.remainingQuestions,
      isPro: req.userIsPro,
    });
  } catch (fatalError) {
    console.error('Fatal Chat Error:', fatalError);
    return res.status(500).json({ error: 'Sunucu hatası oluştu.' });
  }
});

module.exports = router;
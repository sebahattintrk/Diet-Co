// backend/src/routes/chat.js
const express = require('express');
const router = express.Router();
const db = require('../db');
const { GoogleGenAI } = require('@google/genai');
const checkLimit = require('../middleware/checkLimit'); // 🛡️ Middleware import edildi

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

// ============================================================================
// 1. ZAMAN VE TARİH YARDIMCISI (Gece 03:00 İstanbul Döngüsü)
// ============================================================================
function getIstanbulDateString() {
  const now = new Date();
  const istanbulTime = new Date(now.getTime() + 3 * 60 * 60 * 1000);
  if (istanbulTime.getUTCHours() < 3) {
    istanbulTime.setUTCDate(istanbulTime.getUTCDate() - 1);
  }
  return istanbulTime.toISOString().split('T')[0];
}

// ============================================================================
// 2. TÜRKÇE METİN NORMALİZASYONU VE YAZIM HATASI DÜZELTİCİ
// ============================================================================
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

  // Yaygın klavye ve sesli dikte hatalarını düzelt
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

// Yazıyla yazılan sayıları rakama çevirir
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
// 3. KAPSAMLI TÜRK BESİN VE YEMEK VERİTABANI (100g / 100ml baz değerleri + Birim Ağırlıkları)
// ============================================================================
// per100: { cal, pro, carb, fat }
// defaultGrams: Miktar belirtilmediğinde varsayılan gramaj
// units: Özel birim karşılıkları (gram cinsinden)
const NUTRITION_DB = [
  // --- KÜMES HAYVANLARI ---
  {
    id: 'haslanmis_tavuk_gogsu',
    title: 'Haşlanmış Tavuk Göğsü',
    keywords: ['haslanmis tavuk gogsu', 'haslama tavuk gogsu', 'tavuk gogsu haslama', 'tavuk gogsu'],
    per100: { cal: 165, pro: 31.0, carb: 0.0, fat: 3.6 },
    defaultGrams: 150,
    defaultUnit: 'g',
    units: { porsiyon: 150, adet: 150, parca: 100, tabak: 200 },
  },
  {
    id: 'izgara_tavuk_gogsu',
    title: 'Izgara Tavuk Göğsü',
    keywords: ['izgara tavuk gogsu', 'tavuk izgara', 'izgara tavuk', 'tavuk bonfile', 'tavuk fileto'],
    per100: { cal: 172, pro: 30.5, carb: 0.0, fat: 4.5 },
    defaultGrams: 150,
    defaultUnit: 'g',
    units: { porsiyon: 150, adet: 150, tabak: 200 },
  },
  {
    id: 'tavuk_sote',
    title: 'Tavuk Sote',
    keywords: ['tavuk sote', 'sote tavuk', 'kori soslu tavuk', 'sebzeli tavuk sote'],
    per100: { cal: 145, pro: 18.5, carb: 3.5, fat: 6.2 },
    defaultGrams: 200,
    defaultUnit: 'g',
    units: { porsiyon: 200, tabak: 220, yemek_kasigi: 30 },
  },
  {
    id: 'tavuk_pirzola_but',
    title: 'Tavuk But / Pirzola',
    keywords: ['tavuk pirzola', 'tavuk but', 'tavuk baget', 'firinda tavuk', 'haslanmis tavuk but'],
    per100: { cal: 209, pro: 26.0, carb: 0.0, fat: 10.9 },
    defaultGrams: 150,
    defaultUnit: 'g',
    units: { adet: 110, porsiyon: 180, parca: 100 },
  },
  {
    id: 'tavuk_kanat',
    title: 'Tavuk Kanat',
    keywords: ['tavuk kanat', 'izgara kanat', 'kanat izgara'],
    per100: { cal: 240, pro: 23.0, carb: 0.0, fat: 16.0 },
    defaultGrams: 180,
    defaultUnit: 'g',
    units: { adet: 40, porsiyon: 200 },
  },
  {
    id: 'tavuk_doner',
    title: 'Tavuk Döner',
    keywords: ['tavuk doner', 'tavuk durum', 'zurna doner', 'ekmek arasi tavuk doner'],
    per100: { cal: 195, pro: 21.0, carb: 8.0, fat: 8.5 },
    defaultGrams: 150,
    defaultUnit: 'g',
    units: { porsiyon: 150, adet: 220, durum: 250 },
  },
  {
    id: 'tavuk_sis',
    title: 'Tavuk Şiş',
    keywords: ['tavuk sis', 'sis tavuk'],
    per100: { cal: 175, pro: 28.0, carb: 1.0, fat: 6.0 },
    defaultGrams: 160,
    defaultUnit: 'g',
    units: { porsiyon: 160, sis: 80, adet: 80 },
  },
  {
    id: 'tavuk_genel',
    title: 'Tavuk Eti',
    keywords: ['tavuk eti', 'haslanmis tavuk', 'tavuk'],
    per100: { cal: 165, pro: 31.0, carb: 0.0, fat: 3.6 },
    defaultGrams: 100,
    defaultUnit: 'g',
    units: { porsiyon: 150, adet: 120, tabak: 180 },
  },
  {
    id: 'hindi_gogsu',
    title: 'Hindi Göğsü',
    keywords: ['hindi gogsu', 'hindi eti', 'izgara hindi', 'haslanmis hindi'],
    per100: { cal: 135, pro: 30.0, carb: 0.0, fat: 1.5 },
    defaultGrams: 150,
    defaultUnit: 'g',
    units: { porsiyon: 150, dilim: 40 },
  },
  {
    id: 'hindi_fume',
    title: 'Hindi Füme',
    keywords: ['hindi fume', 'fume hindi'],
    per100: { cal: 112, pro: 19.0, carb: 2.0, fat: 3.0 },
    defaultGrams: 60,
    defaultUnit: 'g',
    units: { dilim: 15, adet: 15, paket: 60 },
  },

  // --- KIRMIZI ET, KÖFTE VE KEBAP ---
  {
    id: 'dana_bonfile_antrikot',
    title: 'Dana Biftek / Bonfile',
    keywords: ['dana bonfile', 'dana antrikot', 'dana biftek', 'bonfile', 'antrikot', 'biftek', 'steak'],
    per100: { cal: 215, pro: 27.5, carb: 0.0, fat: 11.0 },
    defaultGrams: 180,
    defaultUnit: 'g',
    units: { porsiyon: 180, adet: 180, dilim: 150 },
  },
  {
    id: 'dana_kiyma',
    title: 'Dana Kıyma (Pişmiş)',
    keywords: ['dana kiyma', 'kavrulmus kiyma', 'kiyma kavurma', 'az yagli kiyma', 'kiyma'],
    per100: { cal: 210, pro: 26.0, carb: 0.0, fat: 11.5 },
    defaultGrams: 100,
    defaultUnit: 'g',
    units: { porsiyon: 150, yemek_kasigi: 25 },
  },
  {
    id: 'dana_kusbasi_kavurma',
    title: 'Et Kavurma / Kuşbaşı',
    keywords: ['et kavurma', 'dana kavurma', 'sac kavurma', 'et sote', 'dana kusbasi', 'haslama et', 'kirmizi et'],
    per100: { cal: 225, pro: 26.0, carb: 1.0, fat: 13.0 },
    defaultGrams: 150,
    defaultUnit: 'g',
    units: { porsiyon: 150, tabak: 180, yemek_kasigi: 30 },
  },
  {
    id: 'izgara_kofte',
    title: 'Izgara Köfte',
    keywords: ['izgara kofte', 'anne koftesi', 'kasap kofte', 'inegol kofte', 'akcaabat kofte', 'kofte'],
    per100: { cal: 245, pro: 20.0, carb: 5.0, fat: 16.0 },
    defaultGrams: 150,
    defaultUnit: 'g',
    units: { adet: 35, tane: 35, porsiyon: 160 },
  },
  {
    id: 'et_doner',
    title: 'Et Döner',
    keywords: ['et doner', 'yaprak doner', 'et durum', 'pilav ustu doner'],
    per100: { cal: 255, pro: 22.0, carb: 4.0, fat: 17.0 },
    defaultGrams: 150,
    defaultUnit: 'g',
    units: { porsiyon: 150, durum: 240, adet: 220 },
  },
  {
    id: 'iskender',
    title: 'İskender Kebap',
    keywords: ['iskender kebap', 'iskender'],
    per100: { cal: 235, pro: 14.0, carb: 18.0, fat: 12.5 },
    defaultGrams: 350,
    defaultUnit: 'g',
    units: { porsiyon: 350, bucuk: 500 },
  },
  {
    id: 'adana_urfa_kebap',
    title: 'Adana / Urfa Kebap',
    keywords: ['adana kebap', 'urfa kebap', 'adana durum', 'urfa durum', 'beyti kebap', 'kebap'],
    per100: { cal: 270, pro: 21.0, carb: 3.0, fat: 19.5 },
    defaultGrams: 180,
    defaultUnit: 'g',
    units: { porsiyon: 180, sis: 140, adet: 180 },
  },
  {
    id: 'kuzu_eti_pirzola',
    title: 'Kuzu Pirzola / Kuzu Eti',
    keywords: ['kuzu pirzola', 'kuzu sis', 'kuzu eti', 'kuzu tandir'],
    per100: { cal: 280, pro: 24.0, carb: 0.0, fat: 20.0 },
    defaultGrams: 150,
    defaultUnit: 'g',
    units: { kalem: 45, adet: 45, porsiyon: 160 },
  },
  {
    id: 'ciger',
    title: 'Ciğer (Izgara / Tava)',
    keywords: ['arnavut cigeri', 'ciger sis', 'dana ciger', 'kuzu ciger', 'ciger'],
    per100: { cal: 190, pro: 25.0, carb: 4.0, fat: 8.0 },
    defaultGrams: 150,
    defaultUnit: 'g',
    units: { porsiyon: 150, sis: 60 },
  },

  // --- BALIK VE DENİZ ÜRÜNLERİ ---
  {
    id: 'somon',
    title: 'Somon Balığı',
    keywords: ['somon baligi', 'izgara somon', 'firinda somon', 'somon'],
    per100: { cal: 208, pro: 22.0, carb: 0.0, fat: 13.0 },
    defaultGrams: 180,
    defaultUnit: 'g',
    units: { porsiyon: 180, dilim: 160, adet: 180 },
  },
  {
    id: 'ton_baligi',
    title: 'Ton Balığı',
    keywords: ['ton baligi', 'konserve ton baligi', 'light ton baligi', 'ton balik'],
    per100: { cal: 130, pro: 25.0, carb: 0.0, fat: 3.2 },
    defaultGrams: 80,
    defaultUnit: 'g',
    units: { kutu: 80, paket: 80, konserve: 80, porsiyon: 100, yemek_kasigi: 25 },
  },
  {
    id: 'levrek_cipura',
    title: 'Izgara Balık (Levrek / Çipura)',
    keywords: ['levrek', 'cipura', 'cupra', 'alabalik', 'izgara balik', 'firinda balik', 'balik'],
    per100: { cal: 148, pro: 23.5, carb: 0.0, fat: 5.5 },
    defaultGrams: 200,
    defaultUnit: 'g',
    units: { adet: 220, porsiyon: 200 },
  },
  {
    id: 'hamsi_istavrit',
    title: 'Hamsi / İstavrit',
    keywords: ['hamsi tava', 'firinda hamsi', 'hamsi', 'istavrit', 'mezgit', 'sardalya'],
    per100: { cal: 185, pro: 21.0, carb: 4.0, fat: 9.5 },
    defaultGrams: 200,
    defaultUnit: 'g',
    units: { porsiyon: 200, tabak: 200 },
  },

  // --- PİLAVLAR, TAHILLAR VE MAKARNALAR ---
  {
    id: 'haslanmis_baldo_pirinc',
    title: 'Haşlanmış Baldo Pirinç / Pilav',
    keywords: [
      'haslanmis baldo pirinc',
      'baldo pirinc pilavi',
      'baldo pirinc',
      'haslanmis pirinc',
      'lapa pirinc',
      'pirinc lapasi',
      'pirinc pilavi',
      'sehriyeli pirinc pilavi',
      'tereyagli pirinc pilavi',
      'beyaz pirinc',
      'basmati pirinc',
      'jasmin pirinc',
      'pilav',
      'pirinc',
    ],
    per100: { cal: 130, pro: 2.7, carb: 28.0, fat: 0.4 },
    defaultGrams: 150,
    defaultUnit: 'g',
    units: { porsiyon: 150, tabak: 180, kase: 160, yemek_kasigi: 20, kepce: 100 },
  },
  {
    id: 'bulgur_pilavi',
    title: 'Bulgur Pilavı',
    keywords: ['bulgur pilavi', 'haslanmis bulgur', 'meyhane pilavi', 'siyez bulguru', 'bulgur'],
    per100: { cal: 115, pro: 4.2, carb: 23.0, fat: 0.8 },
    defaultGrams: 150,
    defaultUnit: 'g',
    units: { porsiyon: 150, tabak: 180, kase: 160, yemek_kasigi: 20, kepce: 100 },
  },
  {
    id: 'karabugday_kinoa',
    title: 'Karabuğday (Greçka) / Kinoa',
    keywords: ['karabugday', 'grecka', 'kinoa'],
    per100: { cal: 118, pro: 4.5, carb: 21.5, fat: 1.5 },
    defaultGrams: 150,
    defaultUnit: 'g',
    units: { porsiyon: 150, tabak: 160, yemek_kasigi: 20 },
  },
  {
    id: 'makarna',
    title: 'Makarna',
    keywords: [
      'haslanmis makarna',
      'soslu makarna',
      'domates soslu makarna',
      'kiymali makarna',
      'peynirli makarna',
      'kepekli makarna',
      'tam bugday makarna',
      'spagetti',
      'penne',
      'eriste',
      'makarna',
    ],
    per100: { cal: 145, pro: 5.2, carb: 29.0, fat: 1.1 },
    defaultGrams: 180,
    defaultUnit: 'g',
    units: { porsiyon: 180, tabak: 200, kase: 160, yemek_kasigi: 20 },
  },
  {
    id: 'manti',
    title: 'Mantı',
    keywords: ['kayseri mantisi', 'yogurtlu manti', 'manti'],
    per100: { cal: 185, pro: 7.5, carb: 26.0, fat: 5.5 },
    defaultGrams: 220,
    defaultUnit: 'g',
    units: { porsiyon: 220, tabak: 240, kase: 200 },
  },
  {
    id: 'yulaf_ezmesi',
    title: 'Yulaf Ezmesi',
    keywords: ['yulaf ezmesi', 'yulaf lapasi', 'sutlu yulaf', 'yulaf'],
    per100: { cal: 375, pro: 13.0, carb: 64.0, fat: 6.5 },
    defaultGrams: 50,
    defaultUnit: 'g',
    units: { yemek_kasigi: 12, kase: 60, su_bardagi: 80, bardak: 80, porsiyon: 50 },
  },
  {
    id: 'granola_muesli',
    title: 'Granola / Müsli',
    keywords: ['granola', 'musli', 'muesli', 'misir gevregi', 'cornflakes'],
    per100: { cal: 410, pro: 9.5, carb: 68.0, fat: 11.0 },
    defaultGrams: 50,
    defaultUnit: 'g',
    units: { yemek_kasigi: 15, kase: 60, porsiyon: 50 },
  },
  {
    id: 'pirinc_patlagi',
    title: 'Pirinç Patlağı (Rice Cake)',
    keywords: ['pirinc patlagi', 'rice cake', 'karabugday patlagi', 'misir patlagi'],
    per100: { cal: 380, pro: 8.0, carb: 81.0, fat: 2.5 },
    defaultGrams: 20,
    defaultUnit: 'g',
    units: { adet: 10, tane: 10, dilim: 10, paket: 100 },
  },

  // --- YUMURTA VE KAHVALTILIKLAR ---
  {
    id: 'yumurta_beyazi',
    title: 'Yumurta Beyazı',
    keywords: ['yumurta beyazi', 'yumurta aki'],
    per100: { cal: 52, pro: 11.0, carb: 0.7, fat: 0.2 },
    defaultGrams: 33,
    defaultUnit: 'adet',
    units: { adet: 33, tane: 33 },
  },
  {
    id: 'sucuklu_yumurta',
    title: 'Sucuklu Yumurta',
    keywords: ['sucuklu yumurta', 'sucuklu omlet'],
    per100: { cal: 245, pro: 14.5, carb: 1.5, fat: 19.5 },
    defaultGrams: 160,
    defaultUnit: 'g',
    units: { porsiyon: 160, sahan: 180, tabak: 160 },
  },
  {
    id: 'menemen',
    title: 'Menemen',
    keywords: ['kasarli menemen', 'menemen'],
    per100: { cal: 115, pro: 6.5, carb: 4.5, fat: 8.0 },
    defaultGrams: 200,
    defaultUnit: 'g',
    units: { porsiyon: 200, sahan: 220, tabak: 200, yemek_kasigi: 30 },
  },
  {
    id: 'omlet',
    title: 'Omlet',
    keywords: ['kasarli omlet', 'peynirli omlet', 'sebzeli omlet', 'yulafli omlet', 'omlet'],
    per100: { cal: 168, pro: 12.5, carb: 1.8, fat: 12.2 },
    defaultGrams: 130,
    defaultUnit: 'g',
    units: { porsiyon: 130, adet: 130 },
  },
  {
    id: 'yumurta',
    title: 'Yumurta',
    keywords: ['haslanmis yumurta', 'sahanda yumurta', 'tavada yumurta', 'rafadan yumurta', 'yumurta'],
    per100: { cal: 150, pro: 13.0, carb: 1.2, fat: 10.0 },
    defaultGrams: 50,
    defaultUnit: 'adet',
    units: { adet: 50, tane: 50, porsiyon: 100 },
  },
  {
    id: 'lor_peyniri',
    title: 'Lor Peyniri',
    keywords: ['lor peyniri', 'cokelek', 'lor'],
    per100: { cal: 98, pro: 14.0, carb: 3.2, fat: 3.0 },
    defaultGrams: 50,
    defaultUnit: 'g',
    units: { yemek_kasigi: 20, kase: 100, porsiyon: 60 },
  },
  {
    id: 'kasar_peyniri',
    title: 'Kaşar Peyniri',
    keywords: ['kasar peyniri', 'eski kasar', 'taze kasar', 'cedar peyniri', 'hellim', 'mozzarella', 'kasar'],
    per100: { cal: 335, pro: 24.0, carb: 1.8, fat: 25.5 },
    defaultGrams: 30,
    defaultUnit: 'g',
    units: { dilim: 25, adet: 25, kibrit_kutusu: 30, porsiyon: 40 },
  },
  {
    id: 'beyaz_peynir',
    title: 'Beyaz Peynir / Süzme Peynir',
    keywords: ['beyaz peynir', 'suzme peynir', 'ezine peyniri', 'tulum peyniri', 'labne', 'krem peynir', 'peynir'],
    per100: { cal: 260, pro: 17.5, carb: 2.0, fat: 20.5 },
    defaultGrams: 40,
    defaultUnit: 'g',
    units: { dilim: 30, kalip: 35, adet: 30, yemek_kasigi: 25, porsiyon: 50 },
  },
  {
    id: 'zeytin',
    title: 'Zeytin',
    keywords: ['siyah zeytin', 'yesil zeytin', 'izgara zeytin', 'zeytin'],
    per100: { cal: 175, pro: 1.2, carb: 3.5, fat: 17.0 },
    defaultGrams: 30,
    defaultUnit: 'adet',
    units: { adet: 4, tane: 4, porsiyon: 30, yemek_kasigi: 15 },
  },
  {
    id: 'fistik_ezmesi',
    title: 'Fıstık Ezmesi (Peanut Butter)',
    keywords: ['fistik ezmesi', 'yer fistigi ezmesi', 'findik ezmesi', 'badem ezmesi', 'peanut butter'],
    per100: { cal: 588, pro: 25.0, carb: 20.0, fat: 50.0 },
    defaultGrams: 20,
    defaultUnit: 'g',
    units: { tatli_kasigi: 10, yemek_kasigi: 20, cay_kasigi: 5 },
  },
  {
    id: 'tahin_pekmez',
    title: 'Tahin / Pekmez',
    keywords: ['tahin pekmez', 'tahin', 'uzum pekmezi', 'keciboynuzu pekmezi', 'pekmez'],
    per100: { cal: 420, pro: 9.0, carb: 42.0, fat: 24.0 },
    defaultGrams: 20,
    defaultUnit: 'g',
    units: { yemek_kasigi: 15, tatli_kasigi: 8 },
  },
  {
    id: 'bal_recel',
    title: 'Bal / Reçel',
    keywords: ['suzme bal', 'cicek bali', 'cam bali', 'cilek receli', 'visne receli', 'recel', 'bal'],
    per100: { cal: 304, pro: 0.3, carb: 80.0, fat: 0.0 },
    defaultGrams: 15,
    defaultUnit: 'g',
    units: { tatli_kasigi: 10, yemek_kasigi: 20, cay_kasigi: 5 },
  },
  {
    id: 'tereyagi_kaymak',
    title: 'Tereyağı / Kaymak',
    keywords: ['tereyagi', 'kaymak', 'zeytinyagi', 'sivi yag'],
    per100: { cal: 717, pro: 0.8, carb: 0.6, fat: 81.0 },
    defaultGrams: 10,
    defaultUnit: 'g',
    units: { tatli_kasigi: 5, yemek_kasigi: 14, cay_kasigi: 3, porsiyon: 15 },
  },
  {
    id: 'sucuk_salam_sosis',
    title: 'Sucuk / Salam / Sosis / Pastırma',
    keywords: ['dana sucuk', 'sucuk', 'pastirma', 'salam', 'sosis'],
    per100: { cal: 330, pro: 18.0, carb: 2.0, fat: 28.0 },
    defaultGrams: 50,
    defaultUnit: 'g',
    units: { dilim: 12, adet: 40, kangal: 200, porsiyon: 60 },
  },

  // --- SEBZELER, GARNİTÜRLER VE SALATALAR ---
  {
    id: 'sut_misir',
    title: 'Süt Mısır / Haşlanmış Mısır',
    keywords: ['sut misir', 'haslanmis misir', 'konserve misir', 'bardak misir', 'misir'],
    per100: { cal: 86, pro: 3.2, carb: 19.0, fat: 1.2 },
    defaultGrams: 75,
    defaultUnit: 'g',
    units: { yemek_kasigi: 25, tatli_kasigi: 10, bardak: 140, kase: 120, kutu: 150, adet: 120, koçan: 120 },
  },
  {
    id: 'avokado',
    title: 'Avokado',
    keywords: ['avokado'],
    per100: { cal: 160, pro: 2.0, carb: 8.5, fat: 14.7 },
    defaultGrams: 100,
    defaultUnit: 'g',
    units: { adet: 140, tane: 140, dilim: 25 },
  },
  {
    id: 'haslanmis_patates',
    title: 'Haşlanmış / Fırın Patates',
    keywords: ['haslanmis patates', 'firinda patates', 'patates puresi', 'kumpir', 'patates'],
    per100: { cal: 87, pro: 1.9, carb: 20.1, fat: 0.1 },
    defaultGrams: 150,
    defaultUnit: 'g',
    units: { adet: 130, tane: 130, porsiyon: 180, yemek_kasigi: 30 },
  },
  {
    id: 'patates_kizartmasi',
    title: 'Patates Kızartması',
    keywords: ['patates kizartmasi', 'kizarmis patates', 'parmak patates'],
    per100: { cal: 312, pro: 3.4, carb: 41.0, fat: 15.0 },
    defaultGrams: 120,
    defaultUnit: 'g',
    units: { porsiyon: 120, tabak: 150, avuc: 40 },
  },
  {
    id: 'salata',
    title: 'Salata (Çoban / Mevsim / Yeşillik)',
    keywords: ['coban salata', 'mevsim salata', 'yesil salata', 'ton balikli salata', 'sezar salata', 'gavurdagi salatasi', 'salata'],
    per100: { cal: 45, pro: 1.5, carb: 5.0, fat: 2.2 },
    defaultGrams: 180,
    defaultUnit: 'g',
    units: { kase: 180, tabak: 200, porsiyon: 180, yemek_kasigi: 25 },
  },
  {
    id: 'brokoli_karnabahar',
    title: 'Brokoli / Karnabahar / Brüksel Lahanası',
    keywords: ['haslanmis brokoli', 'brokoli', 'karnabahar', 'bruksel lahanasi', 'kuskonmaz', 'mantar sote', 'mantar'],
    per100: { cal: 34, pro: 2.8, carb: 6.6, fat: 0.4 },
    defaultGrams: 150,
    defaultUnit: 'g',
    units: { porsiyon: 150, tabak: 180, kase: 140 },
  },
  {
    id: 'domates_salatalik_yesillik',
    title: 'Domates / Salatalık / Yeşillik',
    keywords: ['ceri domates', 'domates', 'salatalik', 'hiyar', 'marul', 'roka', 'maydanoz', 'yesillik', 'havuc', 'biber'],
    per100: { cal: 20, pro: 0.9, carb: 4.0, fat: 0.2 },
    defaultGrams: 100,
    defaultUnit: 'g',
    units: { adet: 100, tane: 100, porsiyon: 120, kase: 100 },
  },

  // --- SÜT ÜRÜNLERİ VE İÇECEKLER ---
  {
    id: 'ayran',
    title: 'Ayran',
    keywords: ['acik ayran', 'yayik ayrani', 'kapali ayran', 'buyuk ayran', 'kucuk ayran', 'ayran'],
    per100: { cal: 37, pro: 2.0, carb: 3.0, fat: 2.0 },
    defaultGrams: 200,
    defaultUnit: 'ml',
    units: { bardak: 200, su_bardagi: 200, kupa: 250, kutu: 250, sise: 250, adet: 200, buyuk: 300 },
  },
  {
    id: 'kefir',
    title: 'Kefir',
    keywords: ['meyveli kefir', 'sade kefir', 'kefir'],
    per100: { cal: 52, pro: 3.3, carb: 4.5, fat: 2.4 },
    defaultGrams: 200,
    defaultUnit: 'ml',
    units: { bardak: 200, su_bardagi: 200, sise: 250, kutu: 250 },
  },
  {
    id: 'yogurt',
    title: 'Yoğurt / Cacık',
    keywords: ['suzme yogurt', 'ev yogurdu', 'tam yagli yogurt', 'yarim yagli yogurt', 'cacik', 'yogurt'],
    per100: { cal: 65, pro: 4.0, carb: 4.7, fat: 3.3 },
    defaultGrams: 150,
    defaultUnit: 'g',
    units: { kase: 180, yemek_kasigi: 30, bardak: 200, porsiyon: 150 },
  },
  {
    id: 'protein_sutu',
    title: 'Protein Sütü / Shake',
    keywords: ['proteinli sut', 'protein sutu', 'high protein sut'],
    per100: { cal: 56, pro: 6.8, carb: 5.0, fat: 0.9 },
    defaultGrams: 500,
    defaultUnit: 'ml',
    units: { kutu: 500, paket: 500, sise: 500, bardak: 250 },
  },
  {
    id: 'sut',
    title: 'Süt',
    keywords: ['laktozsuz sut', 'yarim yagli sut', 'tam yagli sut', 'badem sutu', 'yulaf sutu', 'sut'],
    per100: { cal: 60, pro: 3.3, carb: 4.8, fat: 3.2 },
    defaultGrams: 200,
    defaultUnit: 'ml',
    units: { bardak: 200, su_bardagi: 200, kupa: 250, kutu: 200 },
  },
  {
    id: 'whey_protein',
    title: 'Whey Protein Tozu',
    keywords: ['whey protein', 'protein tozu', 'izole protein', 'protein shake'],
    per100: { cal: 390, pro: 78.0, carb: 7.0, fat: 5.5 },
    defaultGrams: 30,
    defaultUnit: 'ölçek',
    units: { olcek: 30, scoop: 30, porsiyon: 30, paket: 30, yemek_kasigi: 15 },
  },
  {
    id: 'gainer',
    title: 'Mass Gainer (Karbonhidrat Tozu)',
    keywords: ['mass gainer', 'gainer', 'karbonhidrat tozu'],
    per100: { cal: 385, pro: 18.0, carb: 72.0, fat: 2.5 },
    defaultGrams: 100,
    defaultUnit: 'g',
    units: { olcek: 50, scoop: 50, porsiyon: 100 },
  },
  {
    id: 'protein_bar',
    title: 'Protein Bar',
    keywords: ['protein bar', 'fistikli bar', 'fit bar'],
    per100: { cal: 360, pro: 30.0, carb: 35.0, fat: 11.0 },
    defaultGrams: 50,
    defaultUnit: 'adet',
    units: { adet: 50, paket: 50, tane: 50 },
  },
  {
    id: 'kahve_latte_cappuccino',
    title: 'Sütlü Kahve (Latte / Cappuccino)',
    keywords: ['iced latte', 'latte', 'cappuccino', 'flat white', 'mocha', 'macchiato', '3u1 arada'],
    per100: { cal: 48, pro: 2.5, carb: 4.8, fat: 2.1 },
    defaultGrams: 250,
    defaultUnit: 'ml',
    units: { bardak: 250, kupa: 250, fincan: 200, adet: 250 },
  },
  {
    id: 'sade_kahve_cay',
    title: 'Sade Kahve / Türk Kahvesi / Çay',
    keywords: ['turk kahvesi', 'filtre kahve', 'americano', 'espresso', 'yesil cay', 'sekersiz cay', 'kahve', 'cay'],
    per100: { cal: 2, pro: 0.2, carb: 0.3, fat: 0.0 },
    defaultGrams: 150,
    defaultUnit: 'ml',
    units: { fincan: 90, bardak: 150, kupa: 220, cay_bardagi: 100 },
  },
  {
    id: 'meyve_suyu_ mesrubat',
    title: 'Meyve Suyu / Meşrubat',
    keywords: ['portakal suyu', 'meyve suyu', 'kola', 'gazoz', 'soguk cay', 'ice tea', 'limonata'],
    per100: { cal: 45, pro: 0.4, carb: 10.8, fat: 0.1 },
    defaultGrams: 250,
    defaultUnit: 'ml',
    units: { bardak: 200, kutu: 330, sise: 330 },
  },

  // --- BAKLİYATLAR VE SULU EV YEMEKLERİ ---
  {
    id: 'kuru_fasulye_nohut',
    title: 'Kuru Fasulye / Nohut Yemeği',
    keywords: ['etli kuru fasulye', 'kuru fasulye', 'etli nohut', 'nohut yemegi', 'haslanmis nohut', 'barbunya', 'nohut'],
    per100: { cal: 135, pro: 7.8, carb: 18.5, fat: 3.5 },
    defaultGrams: 200,
    defaultUnit: 'g',
    units: { tabak: 220, porsiyon: 200, kase: 200, yemek_kasigi: 30, kepce: 120 },
  },
  {
    id: 'yesil_mercimek',
    title: 'Yeşil Mercimek Yemeği',
    keywords: ['yesil mercimek yemegi', 'yesil mercimek', 'haslanmis mercimek'],
    per100: { cal: 122, pro: 8.5, carb: 17.5, fat: 2.2 },
    defaultGrams: 200,
    defaultUnit: 'g',
    units: { tabak: 220, porsiyon: 200, kase: 200, yemek_kasigi: 30 },
  },
  {
    id: 'sulu_sebze_yemegi',
    title: 'Zeytinyağlı / Kıymalı Sebze Yemeği',
    keywords: [
      'taze fasulye',
      'kiymali ispanak',
      'ispanak yemegi',
      'pirasa',
      'kabak yemegi',
      'bezelye yemegi',
      'patlican musakka',
      'karniyarik',
      'turlu',
      'bamya',
      'kereviz',
      'enginar',
    ],
    per100: { cal: 95, pro: 4.2, carb: 8.5, fat: 5.0 },
    defaultGrams: 200,
    defaultUnit: 'g',
    units: { tabak: 220, porsiyon: 200, yemek_kasigi: 30 },
  },
  {
    id: 'sarma_dolma',
    title: 'Yaprak Sarma / Biber Dolması',
    keywords: ['yaprak sarma', 'zeytinyagli sarma', 'etli sarma', 'biber dolmasi', 'dolma', 'sarma'],
    per100: { cal: 155, pro: 4.5, carb: 21.0, fat: 6.0 },
    defaultGrams: 150,
    defaultUnit: 'g',
    units: { adet: 28, tane: 28, porsiyon: 180, tabak: 200 },
  },

  // --- ÇORBALAR ---
  {
    id: 'corba',
    title: 'Çorba (Mercimek / Ezogelin / Tavuk Suyu)',
    keywords: [
      'mercimek corbasi',
      'ezogelin corbasi',
      'tarhana corbasi',
      'yayla corbasi',
      'tavuk suyu corba',
      'domates corbasi',
      'sehriye corbasi',
      'kelle paca',
      'iskembe corbasi',
      'corba',
    ],
    per100: { cal: 62, pro: 3.5, carb: 8.2, fat: 1.8 },
    defaultGrams: 250,
    defaultUnit: 'ml',
    units: { kase: 250, tabak: 250, porsiyon: 250, kepce: 120 },
  },

  // --- EKMEK, UNLU MAMÜLLER VE FAST FOOD ---
  {
    id: 'tam_bugday_ekmegi',
    title: 'Tam Buğday / Çavdar Ekmeği',
    keywords: ['tam bugday ekmegi', 'cavdar ekmegi', 'kepek ekmegi', 'eksi mayali ekmek', 'tam bugday'],
    per100: { cal: 247, pro: 9.5, carb: 43.0, fat: 3.2 },
    defaultGrams: 30,
    defaultUnit: 'dilim',
    units: { dilim: 30, adet: 30 },
  },
  {
    id: 'beyaz_ekmek_lavas',
    title: 'Ekmek / Lavaş / Pide',
    keywords: ['beyaz ekmek', 'somun ekmek', 'lavas', 'bazlama', 'ramazan pidesi', 'simit', 'ekmek'],
    per100: { cal: 266, pro: 8.2, carb: 53.0, fat: 2.0 },
    defaultGrams: 30,
    defaultUnit: 'dilim',
    units: { dilim: 25, adet: 100, ceyrek: 60, yarim: 120 },
  },
  {
    id: 'tost',
    title: 'Tost (Kaşarlı / Karışık)',
    keywords: ['karisik tost', 'kasarli tost', 'ayvalik tostu', 'bazlama tost', 'tost'],
    per100: { cal: 285, pro: 13.0, carb: 30.0, fat: 12.5 },
    defaultGrams: 160,
    defaultUnit: 'adet',
    units: { adet: 160, porsiyon: 160, yarim: 100 },
  },
  {
    id: 'borek_pogaca',
    title: 'Börek / Poğaça / Gözleme',
    keywords: ['su boregi', 'sigara boregi', 'kiymali borek', 'peynirli borek', 'gozleme', 'pogaca', 'acma', 'borek'],
    per100: { cal: 310, pro: 8.5, carb: 34.0, fat: 15.5 },
    defaultGrams: 120,
    defaultUnit: 'porsiyon',
    units: { adet: 90, dilim: 120, porsiyon: 150 },
  },
  {
    id: 'lahmacun',
    title: 'Lahmacun',
    keywords: ['lahmacun'],
    per100: { cal: 235, pro: 10.5, carb: 29.0, fat: 8.5 },
    defaultGrams: 110,
    defaultUnit: 'adet',
    units: { adet: 110, tane: 110 },
  },
  {
    id: 'kiymali_kasarli_pide',
    title: 'Pide (Kıymalı / Kuşbaşılı / Kaşarlı)',
    keywords: ['kiymali pide', 'kusbasili pide', 'kasarli pide', 'karisik pide'],
    per100: { cal: 265, pro: 12.5, carb: 31.0, fat: 10.0 },
    defaultGrams: 300,
    defaultUnit: 'porsiyon',
    units: { porsiyon: 300, adet: 300, dilim: 50 },
  },
  {
    id: 'hamburger_pizza',
    title: 'Hamburger / Pizza',
    keywords: ['cheeseburger', 'hamburger', 'burger', 'karisik pizza', 'pizza'],
    per100: { cal: 275, pro: 12.5, carb: 29.0, fat: 12.0 },
    defaultGrams: 220,
    defaultUnit: 'adet',
    units: { adet: 220, dilim: 110, porsiyon: 250 },
  },
  {
    id: 'cig_kofte',
    title: 'Çiğ Köfte',
    keywords: ['cig kofte durum', 'cig kofte', 'icli kofte'],
    per100: { cal: 195, pro: 4.5, carb: 34.0, fat: 4.5 },
    defaultGrams: 160,
    defaultUnit: 'porsiyon',
    units: { sikim: 25, adet: 25, tane: 25, durum: 220, porsiyon: 180 },
  },

  // --- MEYVELER ---
  {
    id: 'muz',
    title: 'Muz',
    keywords: ['yerli muz', 'ithal muz', 'muz'],
    per100: { cal: 89, pro: 1.1, carb: 22.8, fat: 0.3 },
    defaultGrams: 120,
    defaultUnit: 'adet',
    units: { adet: 120, tane: 120, porsiyon: 120 },
  },
  {
    id: 'elma_armut_portakal',
    title: 'Meyve (Elma / Portakal / Mandalina / Çilek)',
    keywords: ['yesil elma', 'kirmizi elma', 'elma', 'portakal', 'mandalina', 'armut', 'seftali', 'kivi', 'cilek', 'kiraz', 'karpuz', 'kavun', 'uzum', 'ananas', 'hurma'],
    per100: { cal: 52, pro: 0.5, carb: 13.5, fat: 0.2 },
    defaultGrams: 150,
    defaultUnit: 'adet',
    units: { adet: 150, tane: 150, porsiyon: 150, kase: 150, dilim: 180 },
  },

  // --- KURUYEMİŞLER ---
  {
    id: 'kuruyemis',
    title: 'Kuruyemiş (Badem / Ceviz / Fındık / Kaju)',
    keywords: ['cig badem', 'badem', 'ceviz ici', 'ceviz', 'kavrulmus findik', 'findik', 'kaju', 'antep fistigi', 'yer fistigi', 'kabak cekirdegi', 'kuruyemis'],
    per100: { cal: 595, pro: 19.0, carb: 16.0, fat: 52.0 },
    defaultGrams: 30,
    defaultUnit: 'g',
    units: { avuc: 30, adet: 2.5, tane: 2.5, porsiyon: 30, paket: 40 },
  },

  // --- TATLILAR VE ATIŞTIRMALIKLAR ---
  {
    id: 'sutlu_tatli',
    title: 'Sütlü Tatlı (Sütlaç / Magnolia / Güllaç)',
    keywords: ['firin sutlac', 'sutlac', 'kazandibi', 'muhallebi', 'magnolia', 'gullac', 'profiterol', 'supangle', 'pudding', 'puding', 'dondurma'],
    per100: { cal: 155, pro: 4.2, carb: 25.0, fat: 4.5 },
    defaultGrams: 180,
    defaultUnit: 'kase',
    units: { kase: 180, porsiyon: 180, adet: 180, top: 50 },
  },
  {
    id: 'cikolata_baklava_kek',
    title: 'Çikolata / Tatlı / Kurabiye',
    keywords: ['bitter cikolata', 'sutlu cikolata', 'cikolata', 'baklava', 'kunefe', 'kek', 'brownie', 'kurabiye', 'biskuvi', 'gofret', 'cips'],
    per100: { cal: 485, pro: 6.5, carb: 56.0, fat: 26.0 },
    defaultGrams: 50,
    defaultUnit: 'porsiyon',
    units: { kare: 6, parca: 15, dilim: 45, adet: 40, paket: 60, porsiyon: 80 },
  },
];

// Uzun anahtar kelimelerin önce eşleşmesi için çalışma zamanında sıralama (örn: "sut misir" -> "sut"tan önce eşleşir)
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
// 4. BİRİM VE MİKTAR AYRIŞTIRICI (Gram, Kaşık, Bardak, Adet, Porsiyon)
// ============================================================================
function parseQuantityAndUnitFromWindow(windowText, foodItem) {
  let clean = windowText.trim();

  // Metin içindeki yazılı sayıları ("bir", "iki", "uc", "yarim") rakama çevir
  for (const [word, val] of Object.entries(WORD_NUMBERS)) {
    const wordRegex = new RegExp(`\\b${word}\\b`, 'g');
    clean = clean.replace(wordRegex, String(val));
  }

  // En yakın sayı + opsiyonel birim eşleşmesini bul
  const unitRegex =
    /(\d+(?:\.\d+)?)\s*(gram|gr|g|ml|mililitre|litre|lt|yemek\s+kasigi|yk|corba\s+kasigi|tatli\s+kasigi|tk|cay\s+kasigi|su\s+bardagi|cay\s+bardagi|bardak|kupa|fincan|kase|tabak|porsiyon|dilim|adet|tane|avuc|kepce|olcek|scoop|paket|kutu|sise|durum|sis|kalip|sikim|parca|kare|top)?/gi;

  const matches = [...clean.matchAll(unitRegex)];

  if (matches.length === 0) {
    // Sayı belirtilmemişse varsayılan porsiyonu dön
    const grams = foodItem.defaultGrams;
    const label =
      foodItem.defaultUnit === 'adet'
        ? '1 Adet'
        : foodItem.defaultUnit === 'ml'
        ? `${grams}ml`
        : `${grams}g`;
    return { grams, label };
  }

  // Besine en yakın olan (pencerenin sonundaki) sayı ve birimi al
  const lastMatch = matches[matches.length - 1];
  const rawQty = parseFloat(lastMatch[1]);
  const rawUnit = (lastMatch[2] || '').trim().replace(/\s+/g, '_');

  const qty = rawQty > 0 ? rawQty : 1;

  // 1. Doğrudan gram / ml ise
  if (['gram', 'gr', 'g'].includes(rawUnit)) {
    return { grams: qty, label: `${qty}g` };
  }
  if (['ml', 'mililitre'].includes(rawUnit)) {
    return { grams: qty, label: `${qty}ml` };
  }
  if (['litre', 'lt'].includes(rawUnit)) {
    return { grams: qty * 1000, label: `${qty}L` };
  }

  // 2. Özel birim (yemek kaşığı, bardak, kase, porsiyon, adet vb.)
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

  // 3. Birim yazılmamış ama sadece sayı varsa (Örn: "3 yumurta" veya "150 tavuk")
  if (qty >= 25) {
    // 25 ve üzeri rakamlar doğrudan gram/ml kabul edilir
    const unitSuffix = foodItem.defaultUnit === 'ml' ? 'ml' : 'g';
    return { grams: qty, label: `${qty}${unitSuffix}` };
  } else {
    // Küçük sayılar (1, 2, 3...) adet veya porsiyon kabul edilir
    const singleWeight = foodItem.units?.adet || foodItem.units?.porsiyon || foodItem.defaultGrams;
    const grams = Math.round(qty * singleWeight);
    const unitName = foodItem.defaultUnit === 'adet' ? 'Adet' : 'Porsiyon';
    return { grams, label: `${qty} ${unitName}` };
  }
}

// ============================================================================
// 5. ÇOKLU BESİN TARAYICI (MULTI-ITEM FOOD PARSER)
// ============================================================================
function parseMultiFoodsLocally(userMessage) {
  const normalized = normalizeTurkish(userMessage);
  let maskedText = normalized;
  const detectedMatches = [];

  for (const matcher of SORTED_FOOD_MATCHERS) {
    const kw = matcher.keyword;
    const escapedKw = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`(?:^|\\s|[.,;+()\\-])${escapedKw}(?=$|\\s|[.,;+()\\-]|i\\b|u\\b|a\\b|e\\b|yi\\b|yu\\b|ya\\b|ye\\b)`, 'g');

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

      // Eşleşen karakterleri '#' ile maskele ki alt kelimeler ("sut misir" içindeki "sut") tekrar eşleşmesin
      maskedText =
        maskedText.substring(0, startIdx) +
        '#'.repeat(kw.length) +
        maskedText.substring(endIdx);
    }
  }

  // Cümledeki sırasına göre diz
  detectedMatches.sort((a, b) => a.startIdx - b.startIdx);

  const items = [];
  for (let i = 0; i < detectedMatches.length; i++) {
    const current = detectedMatches[i];
    const prevEnd = i === 0 ? 0 : detectedMatches[i - 1].endIdx;

    // Besinin hemen önündeki metin penceresini al
    let prefixWindow = normalized.substring(prevEnd, current.startIdx);

    // Eğer önünde sayı yoksa ve hemen arkasında parantez/gram varsa ("tavuk 100g" gibi) arkasına da bak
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

    items.push({
      food_name: `${current.foodItem.title} (${label})`,
      calories,
      protein_g,
      carbs_g,
      fats_g,
      grams,
    });
  }

  return items;
}

// Geriye dönük uyumluluk ve tekli/çoklu özet döndüren sarmalayıcı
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

  // Sözlükte hiç bulunamayan özel bir yemek adı yazıldıysa temizleyip tahmin et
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
// 6. AI VE YEREL BESİN ÇIKARICI (Akıllı Doğrulama ve Birleştirme)
// ============================================================================
function extractFoodLog(replyText, userMessage) {
  const localResult = parseFoodLocally(userMessage);
  const tagMatch = replyText ? replyText.match(/\[BESIN_KAYIT:\s*(\{[\s\S]*?\}|\[[\s\S]*?\])\s*\]/i) : null;

  if (tagMatch) {
    try {
      const parsed = JSON.parse(tagMatch[1]);

      // AI dizi döndürdüyse
      if (Array.isArray(parsed) && parsed.length > 0) {
        // Eğer yerel tarayıcı AI'dan daha fazla kalem bulduysa yerel tarayıcıyı baz al
        if (localResult.items && localResult.items.length > parsed.length) {
          return localResult;
        }
        const totalCal = parsed.reduce((s, i) => s + Number(i.calories || 0), 0);
        const totalPro = Number(parsed.reduce((s, i) => s + Number(i.protein_g || 0), 0).toFixed(1));
        const totalCarb = Number(parsed.reduce((s, i) => s + Number(i.carbs_g || 0), 0).toFixed(1));
        const totalFat = Number(parsed.reduce((s, i) => s + Number(i.fats_g || 0), 0).toFixed(1));
        return {
          food_name: parsed.map((i) => i.food_name || 'Öğün').join(' + '),
          calories: totalCal,
          protein_g: totalPro,
          carbs_g: totalCarb,
          fats_g: totalFat,
          items: parsed,
        };
      }

      // AI tek obje döndürdüyse
      if (parsed && parsed.calories !== undefined && Number(parsed.calories) > 0) {
        // Mesajda birden fazla besin varsa ve AI sadece tek besin (örn: sadece tavuk 165 kcal) hesapladıysa
        // yerel çoklu hesaplayıcının tam sonucunu kullan!
        if (
          localResult.items &&
          localResult.items.length > 1 &&
          Math.abs(Number(parsed.calories) - localResult.calories) > 80
        ) {
          return localResult;
        }

        return {
          food_name: parsed.food_name || localResult.food_name,
          calories: Math.round(Number(parsed.calories)),
          protein_g: Number(Number(parsed.protein_g || 0).toFixed(1)),
          carbs_g: Number(Number(parsed.carbs_g || 0).toFixed(1)),
          fats_g: Number(Number(parsed.fats_g || 0).toFixed(1)),
          items: Array.isArray(parsed.items) && parsed.items.length > 0 ? parsed.items : [parsed],
        };
      }
    } catch (_) {}
  }

  return localResult;
}

// ============================================================================
// 7. CANLI KİLO TAKİBİ ALGILAYICI ("2 kilo verdim", "55 kiloya düştüm")
// ============================================================================
async function checkAndApplyWeightUpdate(userMessage, userObj) {
  const norm = normalizeTurkish(userMessage);
  const currentWeight = parseFloat(userObj.weight_kg || userObj.weight || 60);
  let newWeight = null;

  // 1. Doğrudan hedef kilo belirtme: "55 kiloya dustum", "62 kiloyum", "guncel kilom 58.5"
  const directMatch = norm.match(
    /(?:guncel\s+kilom|kilom|agirligim)?\s*(\d{2,3}(?:\.\d+)?)\s*(?:kiloya\s+(?:dustum|ciktim|ulastim|geldim)|kilo\s+oldum|kiloyum|kg\s+oldum)/i
  );
  if (directMatch) {
    const val = parseFloat(directMatch[1]);
    if (val >= 30 && val <= 250) newWeight = val;
  }

  // 2. Göreli kilo değişimi: "2 kilo verdim", "1.5 kilo aldim"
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
// 8. ANA CHAT ENDPOINT'İ (checkLimit + gemini-3.8-flash + Çoklu Besin Kaydı)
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

    // 1. Önce Canlı Kilo Güncellemesi var mı kontrol et
    const updatedUserFromWeight = await checkAndApplyWeightUpdate(message, u);
    if (updatedUserFromWeight) {
      u = updatedUserFromWeight;
    }

    // 2. Mesajda besin / öğün bildirimi var mı kontrol et
    const localPreCheck = parseMultiFoodsLocally(message);
    const hasActionVerb =
      /yedim|içtim|ictim|tükettim|tukettim|ekle|kaydet|atıştırdım|atistirdim|kahvaltıda|öğlen|akşam|ara öğün/i.test(
        message
      );
    const isFoodAction = !updatedUserFromWeight && (localPreCheck.length > 0 || hasActionVerb);

    // Yerel motorun hesapladığı kesin referans değerler (AI prompt'una da yardımcı olarak verilir)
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
2. Mesajda birden fazla yiyecek/içecek varsa (örneğin tavuk, pilav, mısır, ayran vb.) HİÇBİRİNİ ATLAMA, her birinin kalorisini ve makrolarını ayrı ayrı hesaplayıp topla.
3. Referans ön hesaplama verisi: ${JSON.stringify(preCalculatedFood)}
4. Yanıtının en sonuna mutlaka tüm besinlerin toplamını içeren şu etiketi tek satırda bas:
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

    // 3. Öğün Kaydı (Çoklu besin varsa her birini ayrı ayrı veya tam toplamıyla veritabanına yazar)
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

    // Yanıt içindeki teknik etiketleri temizle
    reply = reply
      .replace(/\[BESIN_KAYIT:\s*[\s\S]*?\]/gi, '')
      .replace(/```(?:json:food_log|json)?[\s\S]*?(?:```|$)/gi, '')
      .trim();

    // 4. Sohbet geçmişini kaydet (Limit sayımı için bu kayıtlar şarttır)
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

    // 🛡️ checkLimit'ten gelen gerçek değerleri ve güncellenmiş kullanıcıyı frontend'e iletiyoruz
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
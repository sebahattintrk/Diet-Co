// backend/src/utils/time.js
// Tek doğruluk kaynağı: DietCo gün kuralları (Europe/Istanbul).
//
//  - Uygulama "aktif günü" (öğün planı, su, Watch, günlük kayıtlar): 03:00'te başlar
//    (00:00–02:59 arası bir önceki güne sayılır).
//  - AI Koç günlük mesaj kotası: tam gece yarısı 00:00'da yenilenir.
//
// Sunucunun (Render) veya veritabanının saat dilimi ne olursa olsun doğru çalışması için
// hesaplama açıkça Europe/Istanbul üzerinden yapılır.

const APP_TIME_ZONE = 'Europe/Istanbul';
const DAY_RESET_HOUR = 3;
const AI_QUOTA_RESET_HOUR = 0;

// SQL içinde kullanılacak aktif gün ifadesi (veritabanı TimeZone ayarından bağımsız).
const ACTIVE_DATE_SQL = `((NOW() AT TIME ZONE '${APP_TIME_ZONE}') - INTERVAL '${DAY_RESET_HOUR} hours')::date`;

function istanbulParts(date = new Date()) {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: APP_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = {};
  for (const p of fmt.formatToParts(date)) {
    if (p.type !== 'literal') parts[p.type] = p.value;
  }
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour === '24' ? '0' : parts.hour),
    minute: Number(parts.minute),
  };
}

// Istanbul yerel saatinin UTC farkı (dakika). Türkiye 2016'dan beri sabit UTC+3;
// yine de Intl üzerinden hesaplanır.
function istanbulOffsetMinutes(date) {
  const p = istanbulParts(date);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
  return Math.round((asUtc - Math.floor(date.getTime() / 60000) * 60000) / 60000);
}

function dateStringForReset(date, resetHour) {
  const shifted = new Date(date.getTime() - resetHour * 60 * 60 * 1000);
  const p = istanbulParts(shifted);
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

function nextResetIsoFor(date, resetHour) {
  const p = istanbulParts(date);
  const offsetMs = istanbulOffsetMinutes(date) * 60 * 1000;
  // Istanbul yerel saatinde bugünün resetHour'u → UTC
  const todayResetUtc = Date.UTC(p.year, p.month - 1, p.day, resetHour, 0, 0) - offsetMs;
  const next = date.getTime() < todayResetUtc ? todayResetUtc : todayResetUtc + 24 * 60 * 60 * 1000;
  return new Date(next).toISOString();
}

// "YYYY-MM-DD" — uygulama aktif günü (03:00 kuralı)
function getActiveDateString(date = new Date()) {
  return dateStringForReset(date, DAY_RESET_HOUR);
}

// Uygulama aktif gününün bir sonraki başlangıcı (ISO)
function getNextResetIso(date = new Date()) {
  return nextResetIsoFor(date, DAY_RESET_HOUR);
}

// "YYYY-MM-DD" — AI Koç kota günü (Istanbul takvim günü, 00:00'da yenilenir)
function getAiQuotaDateString(date = new Date()) {
  return dateStringForReset(date, AI_QUOTA_RESET_HOUR);
}

// AI Koç kotasının bir sonraki yenilenme anı (ISO) — Istanbul 00:00
function getNextAiQuotaResetIso(date = new Date()) {
  return nextResetIsoFor(date, AI_QUOTA_RESET_HOUR);
}

// Istanbul duvar saati: { date: 'YYYY-MM-DD' (takvim günü), hour, minute, minutesOfDay }
function getIstanbulClock(date = new Date()) {
  const p = istanbulParts(date);
  return {
    date: `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`,
    hour: p.hour,
    minute: p.minute,
    minutesOfDay: p.hour * 60 + p.minute,
  };
}

module.exports = {
  getIstanbulClock,
  APP_TIME_ZONE,
  DAY_RESET_HOUR,
  AI_QUOTA_RESET_HOUR,
  ACTIVE_DATE_SQL,
  getActiveDateString,
  getNextResetIso,
  getAiQuotaDateString,
  getNextAiQuotaResetIso,
};

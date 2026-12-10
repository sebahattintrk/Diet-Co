// backend/src/utils/time.js
// Tek doğruluk kaynağı: DietCo "aktif gün" kuralı.
// Gün, Europe/Istanbul saatiyle 03:00'te başlar (00:00–02:59 arası bir önceki güne sayılır).
// Türkiye yıl boyu UTC+3 olduğu için bu, UTC takvim gününe denk gelir; yine de
// sunucunun (Render) veya veritabanının saat dilimi ne olursa olsun doğru çalışması için
// hesaplama açıkça Europe/Istanbul üzerinden yapılır.

const APP_TIME_ZONE = 'Europe/Istanbul';
const DAY_RESET_HOUR = 3;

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

// "YYYY-MM-DD" — 03:00 kuralına göre aktif gün
function getActiveDateString(date = new Date()) {
  const shifted = new Date(date.getTime() - DAY_RESET_HOUR * 60 * 60 * 1000);
  const p = istanbulParts(shifted);
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

// Bir sonraki sıfırlama anı (ISO). İstemciye "hakkın şu saatte yenilenir" bilgisi için.
function getNextResetIso(date = new Date()) {
  const p = istanbulParts(date);
  // Istanbul yerel saatinde bugünün 03:00'ü (UTC+3 sabit) = UTC 00:00
  const todayResetUtc = Date.UTC(p.year, p.month - 1, p.day, DAY_RESET_HOUR - 3, 0, 0);
  const next = date.getTime() < todayResetUtc ? todayResetUtc : todayResetUtc + 24 * 60 * 60 * 1000;
  return new Date(next).toISOString();
}

module.exports = {
  APP_TIME_ZONE,
  DAY_RESET_HOUR,
  ACTIVE_DATE_SQL,
  getActiveDateString,
  getNextResetIso,
};

// backend/src/services/emailCodes.js
// 6 haneli tek kullanımlık e-posta kodları (kayıt doğrulama, eski hesap doğrulama, şifre sıfırlama).
//
// Güvenlik:
//  - Kod veritabanında DÜZ METİN tutulmaz: HMAC-SHA256(JWT_SECRET, amaç|e-posta|kod).
//  - 10 dakika geçerli; 5 yanlış denemeden sonra kod tamamen geçersiz olur (yeni kod istenmeli).
//  - Aynı e-posta + amaç için tek aktif kod: yeni kod gönderilince eskisi geçersizleşir.
//  - Yeniden gönderme 60 sn beklemeli; e-posta başına saatte en fazla 6 gönderim.
//  - Doğrulanan kod bir kez "tüketilir" (consumed_at); tekrar kullanılamaz.

const crypto = require('crypto');
const db = require('../db');
const { getJwtSecret } = require('../middleware/auth');

const CODE_TTL_MIN = 10;
const MAX_ATTEMPTS = 5;
const RESEND_COOLDOWN_SEC = 60;
const MAX_SENDS_PER_HOUR = 6;
// Kod doğrulandıktan sonra kaydın tamamlanması / şifrenin belirlenmesi için süre
const VERIFIED_WINDOW_MIN = 60;

const PURPOSES = new Set(['register', 'login', 'reset']);

function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

function hashCode(purpose, email, code) {
  return crypto
    .createHmac('sha256', getJwtSecret())
    .update(`${purpose}|${normalizeEmail(email)}|${String(code)}`)
    .digest('hex');
}

function safeEqualHex(a, b) {
  const ba = Buffer.from(String(a || ''), 'hex');
  const bb = Buffer.from(String(b || ''), 'hex');
  return ba.length === bb.length && ba.length > 0 && crypto.timingSafeEqual(ba, bb);
}

// Kaydı başlatan istemciye özel gizli değer (pendingId). Sunucuda yalnızca özeti tutulur.
// Böylece başka biri aynı e-posta için kendi şifresiyle kayıt başlatsa bile, gerçek kullanıcının
// cihazında girilen kod o kişinin bekleyen kaydını tamamlayamaz (ve tersi).
function newClientSecret() {
  return crypto.randomBytes(24).toString('hex');
}

function hashClientSecret(secret) {
  return crypto.createHash('sha256').update(String(secret || '')).digest('hex');
}

function generateCode() {
  return String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
}

function secondsUntil(date) {
  return Math.max(0, Math.ceil((new Date(date).getTime() - Date.now()) / 1000));
}

/**
 * Yeni kod üretir ve kaydeder. E-postayı GÖNDERMEZ (çağıran gönderir).
 * @returns {Promise<{ok:true, code:string, rowId:number} | {ok:false, reason:'cooldown'|'hourly_limit', retryAfter:number}>}
 */
async function issueCode({ email, purpose, payload = null }) {
  if (!PURPOSES.has(purpose)) throw new Error('invalid_purpose');
  const em = normalizeEmail(email);
  const code = generateCode();
  const codeHash = hashCode(purpose, em, code);

  return db.withTransaction(async (client) => {
    // Aynı e-posta için eşzamanlı istekleri sırala
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`email_code:${purpose}:${em}`]);
    // Süreler JS saatiyle değil PostgreSQL NOW() ile hesaplanır (UTC/İstanbul ve sunucu saati farkı etkilemez)
    const cur = (
      await client.query(
        `SELECT id, send_count,
                EXTRACT(EPOCH FROM (NOW() - last_sent_at))::float AS since_last_sec,
                EXTRACT(EPOCH FROM (NOW() - window_start))::float AS window_age_sec
           FROM email_codes WHERE email = $1 AND purpose = $2 FOR UPDATE`,
        [em, purpose]
      )
    ).rows[0];

    let sendCount = 1;
    let keepWindow = false;
    if (cur) {
      const sinceLast = Number(cur.since_last_sec);
      if (sinceLast < RESEND_COOLDOWN_SEC) {
        return { ok: false, reason: 'cooldown', retryAfter: Math.max(1, Math.ceil(RESEND_COOLDOWN_SEC - sinceLast)) };
      }
      const windowAge = Number(cur.window_age_sec);
      if (windowAge < 3600) {
        if (cur.send_count >= MAX_SENDS_PER_HOUR) {
          return { ok: false, reason: 'hourly_limit', retryAfter: Math.max(1, Math.ceil(3600 - windowAge)) };
        }
        sendCount = cur.send_count + 1;
        keepWindow = true;
      }
    }

    // Yeni kod: bekleyen kayıt (payload) korunur; yalnızca kod, süre (+10 dk) ve deneme sayacı yenilenir
    const r = await client.query(
      `INSERT INTO email_codes (email, purpose, code_hash, attempts, payload, expires_at, last_sent_at,
                                send_count, window_start, verified_at, consumed_at)
       VALUES ($1, $2, $3, 0, $4, NOW() + ($5 || ' minutes')::interval, NOW(), $6, NOW(), NULL, NULL)
       ON CONFLICT (email, purpose) DO UPDATE SET
         code_hash = EXCLUDED.code_hash, attempts = 0,
         payload = COALESCE(EXCLUDED.payload, email_codes.payload),
         expires_at = EXCLUDED.expires_at, last_sent_at = NOW(),
         send_count = EXCLUDED.send_count,
         window_start = CASE WHEN $7::boolean THEN email_codes.window_start ELSE NOW() END,
         verified_at = NULL, consumed_at = NULL
       RETURNING id`,
      [em, purpose, codeHash, payload ? JSON.stringify(payload) : null, String(CODE_TTL_MIN), sendCount, keepWindow]
    );
    return { ok: true, code, rowId: r.rows[0].id };
  });
}

/**
 * Kodu doğrular. Başarılıysa satırı "doğrulandı" işaretler (henüz tüketmez).
 * @returns {Promise<{ok:true,row:object} | {ok:false, reason:'not_found'|'expired'|'too_many_attempts'|'invalid', attemptsLeft?:number}>}
 */
async function verifyCode({ email, purpose, code, clientSecret }) {
  if (!PURPOSES.has(purpose)) return { ok: false, reason: 'not_found' };
  const em = normalizeEmail(email);
  // Boşluk, tire vb. temizlenir; tip farkı (sayı/metin) önemsizdir
  const clean = String(code ?? '').trim().replace(/\D/g, '');
  if (clean.length !== 6) return { ok: false, reason: 'invalid', attemptsLeft: undefined };

  return db.withTransaction(async (client) => {
    // Satır kilitlenir: aynı anda gelen iki istek sırayla işlenir. Süre kontrolü DB saatiyle.
    const row = (
      await client.query(
        `SELECT *, (expires_at <= NOW()) AS is_expired
           FROM email_codes WHERE email = $1 AND purpose = $2 AND consumed_at IS NULL FOR UPDATE`,
        [em, purpose]
      )
    ).rows[0];
    if (!row) return { ok: false, reason: 'not_found' };
    if (row.payload?.client_hash && !safeEqualHex(row.payload.client_hash, hashClientSecret(clientSecret))) {
      return { ok: false, reason: 'session_mismatch' };
    }
    const matches = safeEqualHex(row.code_hash, hashCode(purpose, em, clean));

    // Zaten doğrulanmış (ör. otomatik gönderim + buton ile ÇİFT istek, ya da ağ kesintisinde tekrar):
    // aynı doğru kod yine başarılı sayılır. Tek kullanımlık olma, kaydın tamamlanmasında (consumed_at) sağlanır.
    if (row.verified_at && !row.is_expired && matches) return { ok: true, row, alreadyVerified: true };

    if (row.attempts >= MAX_ATTEMPTS) return { ok: false, reason: 'too_many_attempts' };
    if (row.is_expired) return { ok: false, reason: 'expired' };

    if (!matches) {
      const attempts = row.attempts + 1;
      await client.query('UPDATE email_codes SET attempts = $1 WHERE id = $2', [attempts, row.id]);
      if (attempts >= MAX_ATTEMPTS) return { ok: false, reason: 'too_many_attempts' };
      return { ok: false, reason: 'invalid', attemptsLeft: MAX_ATTEMPTS - attempts };
    }

    // Doğru kod: doğrulama penceresi başlar (profil sihirbazı / yeni şifre için 60 dk)
    const upd = await client.query(
      `UPDATE email_codes SET verified_at = NOW(), expires_at = NOW() + ($1 || ' minutes')::interval
       WHERE id = $2 RETURNING *`,
      [String(VERIFIED_WINDOW_MIN), row.id]
    );
    return { ok: true, row: upd.rows[0] };
  });
}

/** Doğrulanmış ve henüz tüketilmemiş satırı (id ile) getirir. */
async function getVerifiedRow({ id, email, purpose }, client = db) {
  const r = await client.query(
    `SELECT * FROM email_codes
      WHERE id = $1 AND email = $2 AND purpose = $3
        AND verified_at IS NOT NULL AND consumed_at IS NULL AND expires_at > NOW()
      FOR UPDATE`,
    [Number(id) || 0, normalizeEmail(email), purpose]
  );
  return r.rows[0] || null;
}

/** Tüketilmemiş bekleyen satır (yeniden gönderim için). */
async function getPendingRow({ email, purpose }) {
  const r = await db.query(
    'SELECT * FROM email_codes WHERE email = $1 AND purpose = $2 AND consumed_at IS NULL',
    [normalizeEmail(email), purpose]
  );
  return r.rows[0] || null;
}

function clientMatches(row, clientSecret) {
  if (!row?.payload?.client_hash) return true;
  return safeEqualHex(row.payload.client_hash, hashClientSecret(clientSecret));
}

/** E-posta gönderilemediyse bekleme süresini kaldır (kullanıcı hemen tekrar deneyebilsin). */
async function releaseCooldown(id) {
  await db.query(
    `UPDATE email_codes SET last_sent_at = NOW() - interval '1 hour', send_count = GREATEST(send_count - 1, 0)
      WHERE id = $1`,
    [id]
  );
}

async function consumeRow(id, client = db) {
  await client.query('UPDATE email_codes SET consumed_at = NOW(), payload = NULL WHERE id = $1', [id]);
}

/** Bu e-postanın tüm bekleyen kodlarını geçersiz kılar (hesap silme, şifre sıfırlama sonrası). */
async function invalidateAllForEmail(email, client = db) {
  await client.query('DELETE FROM email_codes WHERE email = $1', [normalizeEmail(email)]);
}

/** Süresi çoktan dolmuş kayıtları temizler (index.js zamanlayıcısından çağrılabilir). */
async function purgeExpired() {
  await db.query(
    `DELETE FROM email_codes WHERE (consumed_at IS NOT NULL AND consumed_at < NOW() - interval '1 day')
        OR expires_at < NOW() - interval '1 day'`
  );
}

module.exports = {
  CODE_TTL_MIN,
  MAX_ATTEMPTS,
  RESEND_COOLDOWN_SEC,
  VERIFIED_WINDOW_MIN,
  normalizeEmail,
  issueCode,
  verifyCode,
  getVerifiedRow,
  getPendingRow,
  clientMatches,
  newClientSecret,
  hashClientSecret,
  releaseCooldown,
  consumeRow,
  invalidateAllForEmail,
  purgeExpired,
  secondsUntil,
};

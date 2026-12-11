// backend/src/middleware/auth.js
// JWT doğrulama + kullanıcı kapsamı (IDOR) koruması.
// Kural: İstemcinin gönderdiği userId'ye ASLA güvenilmez. Token'daki kullanıcı esas alınır;
// istek gövdesinde / sorguda / yolda farklı bir userId varsa 403 döner.

const jwt = require('jsonwebtoken');
const db = require('../db');

const isProduction = process.env.NODE_ENV === 'production' || Boolean(process.env.RENDER);
const DEV_FALLBACK_SECRET = 'dietco_local_dev_only_secret_change_me';

function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (secret && secret.length >= 32) return secret;
  if (isProduction) {
    throw new Error('JWT_SECRET en az 32 karakter olmalı ve canlı ortamda tanımlı olmalıdır.');
  }
  return secret || DEV_FALLBACK_SECRET;
}

const SESSION_TTL = process.env.JWT_TTL || '180d';
const REGISTRATION_TTL = '30m';

// sv = users.session_version. Şifre sıfırlama / doğrulanmamış hesabın gerçek sahibince
// devralınması sürümü artırır → eski cihazlardaki tüm oturumlar anında geçersiz olur.
function signSessionToken(userId, sessionVersion = 0) {
  return jwt.sign(
    { userId: Number(userId), typ: 'session', sv: Number(sessionVersion) || 0 },
    getJwtSecret(),
    { expiresIn: SESSION_TTL }
  );
}

// Şifre sıfırlama kodu doğrulandıktan sonra yeni şifreyi belirlemek için tek kullanımlık izin.
// Tek kullanımlık olması email_codes satırının consumed_at alanıyla sağlanır.
function signResetToken({ email, codeId }) {
  return jwt.sign({ typ: 'password_reset', email, cid: Number(codeId) }, getJwtSecret(), { expiresIn: '30m' });
}

function verifyResetToken(token) {
  const payload = jwt.verify(String(token || ''), getJwtSecret());
  if (payload.typ !== 'password_reset' || !payload.email || !payload.cid) throw new Error('invalid_reset_token');
  return payload;
}

// Google/Apple ile ilk girişte, profil sihirbazı tamamlanana kadar doğrulanmış kimliği taşıyan kısa ömürlü token.
function signRegistrationToken(identity, expiresIn = REGISTRATION_TTL) {
  return jwt.sign(
    {
      typ: 'registration',
      provider: identity.provider,
      sub: identity.sub || null,
      email: identity.email || null,
      name: identity.name || null,
      appleRefreshToken: identity.appleRefreshToken || null,
      // provider === 'email': doğrulanmış email_codes satırı (şifre özeti sunucuda, token'da değil)
      cid: identity.codeId ? Number(identity.codeId) : undefined,
    },
    getJwtSecret(),
    { expiresIn }
  );
}

function verifyRegistrationToken(token) {
  const payload = jwt.verify(String(token || ''), getJwtSecret());
  if (payload.typ !== 'registration') throw new Error('invalid_registration_token');
  return payload;
}

function extractBearer(req) {
  const header = req.headers.authorization || '';
  const m = header.match(/^Bearer\s+(.+)$/i);
  return m ? m[1].trim() : null;
}

async function requireAuth(req, res, next) {
  const token = extractBearer(req);
  if (!token) {
    return res.status(401).json({ error: 'Oturum gerekli. Lütfen tekrar giriş yapın.', code: 'AUTH_REQUIRED' });
  }
  let payload;
  try {
    payload = jwt.verify(token, getJwtSecret());
    if (!Number(payload.userId) || (payload.typ && payload.typ !== 'session')) throw new Error('bad_payload');
  } catch (_) {
    return res.status(401).json({ error: 'Oturumun süresi doldu. Lütfen tekrar giriş yapın.', code: 'TOKEN_INVALID' });
  }
  const userId = Number(payload.userId);

  // Oturum iptali: hesap silindiyse ya da session_version değiştiyse token geçersizdir.
  try {
    const r = await db.query('SELECT session_version FROM users WHERE id = $1', [userId]);
    const row = r.rows[0];
    if (!row || (Number(row.session_version) || 0) !== (Number(payload.sv) || 0)) {
      return res.status(401).json({ error: 'Oturumun sona erdi. Lütfen tekrar giriş yapın.', code: 'TOKEN_INVALID' });
    }
  } catch (err) {
    // Kolon henüz yoksa (migration çalışmadan önceki ilk açılış) eski davranışla devam et
    if (err?.code !== '42703') {
      console.error('Oturum doğrulama hatası:', err?.message || err);
      return res.status(503).json({ error: 'Sunucu geçici olarak yanıt veremiyor. Lütfen tekrar dene.', code: 'AUTH_UNAVAILABLE' });
    }
  }
  req.user = { id: userId };
  return next();
}

function isNumericId(v) {
  return v !== undefined && v !== null && v !== '' && /^\d+$/.test(String(v));
}

// Gövde ve sorgudaki userId'yi token'daki kullanıcıya bağlar.
function bindUserScope(req, res, next) {
  const uid = req.user?.id;
  if (!uid) return next();

  const bodyUid = req.body && typeof req.body === 'object' ? req.body.userId : undefined;
  const queryUid = req.query ? req.query.userId : undefined;

  for (const candidate of [bodyUid, queryUid]) {
    if (isNumericId(candidate) && Number(candidate) !== uid) {
      return res.status(403).json({ error: 'Bu kaynağa erişim yetkin yok.', code: 'FORBIDDEN_USER_SCOPE' });
    }
  }

  if (req.body && typeof req.body === 'object' && !Array.isArray(req.body)) {
    req.body.userId = uid;
  }
  if (req.query) {
    req.query.userId = String(uid);
  }
  return next();
}

// Yol parametresindeki :userId'yi doğrular (app.use('/api/x/:userId', userParamGuard)).
function userParamGuard(req, res, next) {
  const raw = req.params?.userId;
  if (isNumericId(raw) && Number(raw) !== req.user?.id) {
    return res.status(403).json({ error: 'Bu kaynağa erişim yetkin yok.', code: 'FORBIDDEN_USER_SCOPE' });
  }
  return next();
}

const PRIVATE_USER_FIELDS = [
  'password_hash',
  'apple_refresh_token',
  'apple_sub',
  'google_sub',
  'revenuecat_app_user_id',
  'daily_ai_count',
  'last_ai_date',
  'session_version',
];

function publicUser(user) {
  if (!user) return user;
  const copy = { ...user };
  for (const f of PRIVATE_USER_FIELDS) delete copy[f];
  // İstemci her zaman GEÇERLİ planı görür (süresi dolmuş / doğrulanmamış kayıt → free).
  // Ekranlar (rozet, profil, paywall) bu alanı kullanır; kota zaten sunucuda aynı kuralla uygulanır.
  if ('subscription_tier' in copy) {
    const tier = require('../services/subscription').effectiveTier(user);
    copy.subscription_tier = tier;
    copy.is_premium = tier !== 'free';
  }
  return copy;
}

// Basit bellek içi hız sınırlayıcı (tek instance için yeterli; çoklu instance'ta Redis tercih edin).
function rateLimit({ windowMs, max, keyPrefix }) {
  const hits = new Map();
  setInterval(() => {
    const now = Date.now();
    for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k);
  }, Math.max(10_000, windowMs)).unref();

  return (req, res, next) => {
    // app.set('trust proxy', 1) sayesinde req.ip, Render proxy'sinin eklediği GERÇEK istemci IP'sidir.
    // x-forwarded-for'un ilk değeri istemci tarafından sahtelenebilir (hız sınırı atlatılırdı).
    const ip = String(req.ip || req.socket?.remoteAddress || 'unknown');
    const key = `${keyPrefix}:${ip}`;
    const now = Date.now();
    const entry = hits.get(key);
    if (!entry || entry.resetAt <= now) {
      hits.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }
    entry.count += 1;
    if (entry.count > max) {
      return res.status(429).json({ error: 'Çok fazla deneme. Lütfen biraz sonra tekrar dene.', code: 'RATE_LIMITED' });
    }
    return next();
  };
}

module.exports = {
  getJwtSecret,
  signSessionToken,
  signRegistrationToken,
  verifyRegistrationToken,
  signResetToken,
  verifyResetToken,
  requireAuth,
  bindUserScope,
  userParamGuard,
  publicUser,
  rateLimit,
};

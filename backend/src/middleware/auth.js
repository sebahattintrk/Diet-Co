// backend/src/middleware/auth.js
// JWT doğrulama + kullanıcı kapsamı (IDOR) koruması.
// Kural: İstemcinin gönderdiği userId'ye ASLA güvenilmez. Token'daki kullanıcı esas alınır;
// istek gövdesinde / sorguda / yolda farklı bir userId varsa 403 döner.

const jwt = require('jsonwebtoken');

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

function signSessionToken(userId) {
  return jwt.sign({ userId: Number(userId), typ: 'session' }, getJwtSecret(), {
    expiresIn: SESSION_TTL,
  });
}

// Google/Apple ile ilk girişte, profil sihirbazı tamamlanana kadar doğrulanmış kimliği taşıyan kısa ömürlü token.
function signRegistrationToken(identity) {
  return jwt.sign(
    {
      typ: 'registration',
      provider: identity.provider,
      sub: identity.sub || null,
      email: identity.email || null,
      name: identity.name || null,
      appleRefreshToken: identity.appleRefreshToken || null,
    },
    getJwtSecret(),
    { expiresIn: REGISTRATION_TTL }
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

function requireAuth(req, res, next) {
  const token = extractBearer(req);
  if (!token) {
    return res.status(401).json({ error: 'Oturum gerekli. Lütfen tekrar giriş yapın.', code: 'AUTH_REQUIRED' });
  }
  try {
    const payload = jwt.verify(token, getJwtSecret());
    const userId = Number(payload.userId);
    if (!userId || payload.typ === 'registration') throw new Error('bad_payload');
    req.user = { id: userId };
    return next();
  } catch (_) {
    return res.status(401).json({ error: 'Oturumun süresi doldu. Lütfen tekrar giriş yapın.', code: 'TOKEN_INVALID' });
  }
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
];

function publicUser(user) {
  if (!user) return user;
  const copy = { ...user };
  for (const f of PRIVATE_USER_FIELDS) delete copy[f];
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
  requireAuth,
  bindUserScope,
  userParamGuard,
  publicUser,
  rateLimit,
};

// backend/src/services/socialAuth.js
// Google ve Apple kimlik doğrulama (sunucu tarafında, token'ın DietCo uygulamasına ait olduğu
// "aud" kontrolüyle). Apple hesap silmede token iptali (App Store 5.1.1(v)) için yardımcılar.

const crypto = require('crypto');
const jwt = require('jsonwebtoken');

const FETCH_TIMEOUT_MS = 8000;

// Info.plist'teki iOS OAuth istemcisi varsayılan olarak kabul edilir; Render'da GOOGLE_CLIENT_IDS ile genişletin.
const DEFAULT_GOOGLE_CLIENT_IDS = ['1029988101157-04qjq3mml3kfotpvic8ga9iskovjkq5m.apps.googleusercontent.com'];

function csv(value) {
  return String(value || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

function allowedGoogleClientIds() {
  const ids = new Set([
    ...DEFAULT_GOOGLE_CLIENT_IDS,
    ...csv(process.env.GOOGLE_CLIENT_IDS),
    ...csv(process.env.GOOGLE_IOS_CLIENT_ID),
    ...csv(process.env.GOOGLE_WEB_CLIENT_ID),
  ]);
  return [...ids];
}

async function fetchJson(url, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    const text = await res.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch (_) {
      json = null;
    }
    return { ok: res.ok, status: res.status, json, text };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Google idToken veya accessToken'ı doğrular.
 * @returns {Promise<{sub:string,email:string,emailVerified:boolean,name:string}>}
 */
async function verifyGoogleToken({ idToken, accessToken }) {
  const allowed = allowedGoogleClientIds();

  if (idToken) {
    const r = await fetchJson(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`);
    if (r.ok && r.json) {
      const p = r.json;
      const audOk = allowed.includes(p.aud) || allowed.includes(p.azp);
      const issOk = ['accounts.google.com', 'https://accounts.google.com'].includes(p.iss);
      const notExpired = Number(p.exp) * 1000 > Date.now();
      if (audOk && issOk && notExpired && p.email) {
        return {
          sub: String(p.sub),
          email: String(p.email).toLowerCase().trim(),
          emailVerified: p.email_verified === true || p.email_verified === 'true',
          name: p.name || String(p.email).split('@')[0],
        };
      }
    }
  }

  if (accessToken) {
    const info = await fetchJson(`https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(accessToken)}`);
    if (!info.ok || !info.json) throw new Error('google_token_invalid');
    const audOk = allowed.includes(info.json.aud) || allowed.includes(info.json.azp) || allowed.includes(info.json.issued_to);
    if (!audOk) throw new Error('google_token_audience_mismatch');

    const userinfo = await fetchJson('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!userinfo.ok || !userinfo.json?.email) throw new Error('google_userinfo_failed');
    const p = userinfo.json;
    return {
      sub: String(p.sub),
      email: String(p.email).toLowerCase().trim(),
      emailVerified: p.email_verified === true || p.email_verified === 'true',
      name: p.name || String(p.email).split('@')[0],
    };
  }

  throw new Error('google_token_missing');
}

// ---------------------------------------------------------------------------
// Apple
// ---------------------------------------------------------------------------
let appleKeysCache = { keys: null, fetchedAt: 0 };

function appleAudiences() {
  return csv(process.env.APPLE_BUNDLE_IDS || process.env.APPLE_BUNDLE_ID || 'com.dietco.app');
}

async function getAppleKeys(force = false) {
  const fresh = Date.now() - appleKeysCache.fetchedAt < 6 * 60 * 60 * 1000;
  if (!force && appleKeysCache.keys && fresh) return appleKeysCache.keys;
  const r = await fetchJson('https://appleid.apple.com/auth/keys');
  if (!r.ok || !Array.isArray(r.json?.keys)) throw new Error('apple_jwks_unavailable');
  appleKeysCache = { keys: r.json.keys, fetchedAt: Date.now() };
  return r.json.keys;
}

/**
 * Sign in with Apple identityToken doğrulaması.
 * @returns {Promise<{sub:string,email:string|null,emailVerified:boolean,isPrivateEmail:boolean}>}
 */
async function verifyAppleIdentityToken(identityToken) {
  const decoded = jwt.decode(identityToken, { complete: true });
  if (!decoded?.header?.kid) throw new Error('apple_token_malformed');

  let keys = await getAppleKeys();
  let jwk = keys.find((k) => k.kid === decoded.header.kid);
  if (!jwk) {
    keys = await getAppleKeys(true);
    jwk = keys.find((k) => k.kid === decoded.header.kid);
  }
  if (!jwk) throw new Error('apple_key_not_found');

  const publicKey = crypto.createPublicKey({ key: jwk, format: 'jwk' });
  const payload = jwt.verify(identityToken, publicKey, {
    algorithms: ['RS256'],
    issuer: 'https://appleid.apple.com',
    audience: appleAudiences(),
  });

  return {
    sub: String(payload.sub),
    email: payload.email ? String(payload.email).toLowerCase().trim() : null,
    emailVerified: payload.email_verified === true || payload.email_verified === 'true',
    isPrivateEmail: payload.is_private_email === true || payload.is_private_email === 'true',
  };
}

function appleRevocationConfigured() {
  return Boolean(process.env.APPLE_TEAM_ID && process.env.APPLE_KEY_ID && process.env.APPLE_PRIVATE_KEY);
}

function appleClientSecret() {
  const privateKey = String(process.env.APPLE_PRIVATE_KEY).replace(/\\n/g, '\n');
  return jwt.sign({}, privateKey, {
    algorithm: 'ES256',
    keyid: process.env.APPLE_KEY_ID,
    issuer: process.env.APPLE_TEAM_ID,
    audience: 'https://appleid.apple.com',
    subject: appleAudiences()[0],
    expiresIn: '10m',
  });
}

// Giriş sırasında alınan authorizationCode → refresh_token (hesap silmede iptal için saklanır)
async function exchangeAppleAuthorizationCode(code) {
  if (!code || !appleRevocationConfigured()) return null;
  const body = new URLSearchParams({
    client_id: appleAudiences()[0],
    client_secret: appleClientSecret(),
    code,
    grant_type: 'authorization_code',
  });
  const r = await fetchJson('https://appleid.apple.com/auth/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
  if (!r.ok) {
    console.warn('Apple token değişimi başarısız:', r.status, r.text?.slice(0, 160));
    return null;
  }
  return r.json?.refresh_token || null;
}

async function revokeAppleToken(refreshToken) {
  if (!refreshToken || !appleRevocationConfigured()) return false;
  const body = new URLSearchParams({
    client_id: appleAudiences()[0],
    client_secret: appleClientSecret(),
    token: refreshToken,
    token_type_hint: 'refresh_token',
  });
  const r = await fetchJson('https://appleid.apple.com/auth/revoke', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
  return r.ok;
}

module.exports = {
  verifyGoogleToken,
  verifyAppleIdentityToken,
  exchangeAppleAuthorizationCode,
  revokeAppleToken,
  appleRevocationConfigured,
};

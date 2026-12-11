// backend/src/routes/auth.js
const express = require('express');
const bcrypt = require('bcryptjs');
const fs = require('fs');
const path = require('path');
const db = require('../db');
const {
  signSessionToken,
  signRegistrationToken,
  verifyRegistrationToken,
  signResetToken,
  verifyResetToken,
  requireAuth,
  bindUserScope,
  publicUser,
  rateLimit,
} = require('../middleware/auth');
const { generateFallbackMeals } = require('../services/mealGenerator');
const { toList } = require('../services/healthFilter');
const {
  verifyGoogleToken,
  verifyAppleIdentityToken,
  exchangeAppleAuthorizationCode,
  revokeAppleToken,
} = require('../services/socialAuth');
const { effectiveTier, isRevenueCatConfigured } = require('../services/subscription');
const { handleSync } = require('./subscription');
const { getActiveDateString } = require('../utils/time');
const codes = require('../services/emailCodes');
const { sendCodeEmail } = require('../services/mailer');

const router = express.Router();

const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 30, keyPrefix: 'auth' });
// Kod GÖNDEREN uçlar (kayıt başlat, yeniden gönder, şifremi unuttum): IP başına 15 dk'da 10
const codeSendLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 10, keyPrefix: 'code_send' });
// Kod DOĞRULAYAN uçlar: IP başına 15 dk'da 30 (ayrıca kod başına 5 yanlış deneme sınırı)
const codeVerifyLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 30, keyPrefix: 'code_verify' });
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const EMAIL_REG_TTL = `${codes.VERIFIED_WINDOW_MIN}m`;

// 500 yanıtlarında gerçek nedeni kaybetmemek için: loga tam ayrıntı, kullanıcıya kısa hata kodu
// (SQLSTATE ör. 42703 / bağlantı kodu ör. ECONNRESET). Kod, hassas veri içermez.
function serverFailure(res, err, { label, tr, en }) {
  const ref = String((err && (err.code || err.name)) || 'ERR').slice(0, 24);
  const describe = typeof db.describeDbError === 'function' ? db.describeDbError(err) : String(err?.message || err);
  console.error(`${label}: ${describe}`, err && err.stack ? `\n${err.stack}` : '');
  return res.status(500).json({
    error: `${en ? en : tr} (${en ? 'error code' : 'hata kodu'}: ${ref})`,
    code: 'SERVER_ERROR',
    ref,
  });
}

function sessionFor(user) {
  return signSessionToken(user.id, user.session_version);
}

function isVerified(user) {
  return Boolean(user && user.email_verified_at);
}

function langOf(req) {
  return isEn(req) ? 'en' : 'tr';
}

// Yeni şifre kuralı: 8–128 karakter, en az bir harf ve bir rakam
function validatePassword(pw, en) {
  const p = String(pw || '');
  if (p.length < 8) return en ? 'Password must be at least 8 characters.' : 'Şifre en az 8 karakter olmalıdır.';
  if (p.length > 128) return en ? 'Password is too long.' : 'Şifre çok uzun.';
  if (!/[A-Za-zÇĞİÖŞÜçğıöşü]/.test(p) || !/\d/.test(p)) {
    return en ? 'Password must contain at least one letter and one number.' : 'Şifre en az bir harf ve bir rakam içermelidir.';
  }
  return null;
}

function codeErrorResponse(res, result, en) {
  const map = {
    invalid: {
      code: 'INVALID_CODE',
      tr: result.attemptsLeft ? `Kod hatalı. ${result.attemptsLeft} deneme hakkın kaldı.` : 'Kod hatalı.',
      en: result.attemptsLeft ? `Incorrect code. ${result.attemptsLeft} attempt(s) left.` : 'Incorrect code.',
    },
    too_many_attempts: {
      code: 'TOO_MANY_ATTEMPTS',
      tr: 'Çok fazla hatalı deneme yapıldı. Lütfen yeni kod iste.',
      en: 'Too many incorrect attempts. Please request a new code.',
    },
    expired: { code: 'CODE_EXPIRED', tr: 'Kodun süresi doldu. Lütfen yeni kod iste.', en: 'This code has expired. Please request a new one.' },
    not_found: { code: 'CODE_NOT_FOUND', tr: 'Geçerli bir kod bulunamadı. Lütfen yeni kod iste.', en: 'No valid code found. Please request a new one.' },
    session_mismatch: {
      code: 'REGISTRATION_RESTARTED',
      tr: 'Bu e-posta için yeni bir kayıt isteği başlatıldı. Lütfen kayıt işlemini yeniden başlat.',
      en: 'A newer sign-up was started for this e-mail. Please start the sign-up again.',
    },
  };
  const m = map[result.reason] || map.not_found;
  return res.status(400).json({ error: en ? m.en : m.tr, code: m.code, attemptsLeft: result.attemptsLeft });
}

function cooldownResponse(res, issued, en) {
  const wait = issued.retryAfter;
  const msg =
    issued.reason === 'hourly_limit'
      ? en ? 'Too many codes requested. Please try again later.' : 'Çok fazla kod istendi. Lütfen daha sonra tekrar dene.'
      : en ? `Please wait ${wait} seconds before requesting a new code.` : `Yeni kod istemeden önce ${wait} saniye beklemelisin.`;
  return res.status(429).json({ error: msg, code: 'CODE_COOLDOWN', retryAfter: wait });
}

// Kod üretir + e-postayla gönderir. Gönderim başarısızsa bekleme süresini geri alır.
async function issueAndSend({ email, purpose, payload, language }) {
  const issued = await codes.issueCode({ email, purpose, payload });
  if (!issued.ok) return issued;
  try {
    await sendCodeEmail({ to: email, purpose, code: issued.code, language, minutes: codes.CODE_TTL_MIN });
  } catch (err) {
    console.error(`E-posta gönderilemedi (${purpose}):`, err?.message || err);
    await codes.releaseCooldown(issued.rowId).catch(() => {});
    return { ok: false, reason: 'mail_failed' };
  }
  return { ok: true };
}

function mailFailedResponse(res, en) {
  return res.status(503).json({
    error: en
      ? "We couldn't send the e-mail right now. Please try again in a moment."
      : 'E-posta şu anda gönderilemedi. Lütfen biraz sonra tekrar dene.',
    code: 'MAIL_SEND_FAILED',
  });
}

// E-posta sahipliği kanıtlandı (OTP / Google / Apple) ve bu e-postayla DOĞRULANMAMIŞ bir kayıt var:
// bu kayıt başkası tarafından (sahte) açılmış olabilir. Gerçek sahip devralır:
//  - eski şifre geçersiz olur (yerine yeni şifre ya da şifresiz sosyal giriş),
//  - session_version artar → sahte kaydı açanın tüm oturumları anında düşer.
async function claimUnverifiedAccount(user, { passwordHash = null, provider, googleSub = null, appleSub = null, appleRefreshToken = null }) {
  const r = await db.query(
    `UPDATE users SET
       email_verified_at = NOW(),
       session_version = COALESCE(session_version, 0) + 1,
       password_hash = $1::text,
       password_changed_at = CASE WHEN $1::text IS NULL THEN password_changed_at ELSE NOW() END,
       auth_provider = $2::text,
       google_sub = COALESCE($3::text, google_sub),
       apple_sub = COALESCE($4::text, apple_sub),
       apple_refresh_token = COALESCE($5::text, apple_refresh_token),
       updated_at = NOW()
     WHERE id = $6 AND email_verified_at IS NULL
     RETURNING *`,
    [passwordHash, provider, googleSub, appleSub, appleRefreshToken, user.id]
  );
  if (r.rows[0]) {
    console.log(`🔐 Doğrulanmamış hesap gerçek e-posta sahibince devralındı (user ${user.id}, ${provider}).`);
    await codes.invalidateAllForEmail(user.email).catch(() => {});
    return r.rows[0];
  }
  // Bu arada doğrulanmışsa güncel kaydı döndür
  return (await db.query('SELECT * FROM users WHERE id = $1', [user.id])).rows[0];
}

// Sosyal sağlayıcı e-postayı doğruladığında: doğrulanmamış kayıt → devral; doğrulanmış → bağla.
async function linkSocialToEmailAccount(user, { provider, googleSub = null, appleSub = null, appleRefreshToken = null }) {
  if (!isVerified(user)) {
    return claimUnverifiedAccount(user, { provider, googleSub, appleSub, appleRefreshToken });
  }
  const r = await db.query(
    `UPDATE users SET google_sub = COALESCE(google_sub, $1), apple_sub = COALESCE(apple_sub, $2), updated_at = NOW()
      WHERE id = $3 RETURNING *`,
    [googleSub, appleSub, user.id]
  );
  return r.rows[0] || user;
}

function isEn(req) {
  return String(req.body?.language || req.headers['accept-language'] || 'tr').toLowerCase().startsWith('en');
}

function withTier(user) {
  if (!user) return user;
  const tier = effectiveTier(user);
  return { ...publicUser(user), subscription_tier: tier, is_premium: tier !== 'free', isPro: tier === 'pro' };
}

function num(v) {
  if (v === undefined || v === null || v === '') return null;
  const n = parseFloat(String(v).replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

// ---------------------------------------------------------------------------
// Profil + ilk plan oluşturma
// ---------------------------------------------------------------------------
async function createProfileAndInitialPlan(data, { passwordHash = null, provider = 'email', googleSub = null, appleSub = null, appleRefreshToken = null, email, emailVerified = false }) {
  const {
    name,
    goal,
    gender,
    birth_date,
    age: providedAge,
    height_cm,
    weight_kg,
    waist_cm,
    arm_cm,
    shoulder_cm,
    right_leg_cm,
    left_leg_cm,
    chest_cm,
    hip_cm,
    workout_days_per_week,
    workout_hours_per_day,
    occupation,
    work_activity_level,
    health_conditions,
    allergies,
    disliked_foods,
    budget,
    language = 'tr',
  } = data;

  let calculatedAge = providedAge ? parseInt(providedAge, 10) : null;
  if (!calculatedAge && birth_date) {
    const birth = new Date(birth_date);
    if (!Number.isNaN(birth.getTime())) {
      const today = new Date();
      calculatedAge = today.getFullYear() - birth.getFullYear();
      const m = today.getMonth() - birth.getMonth();
      if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) calculatedAge--;
    }
  }
  const finalAge = calculatedAge && calculatedAge > 0 && calculatedAge < 120 ? calculatedAge : 24;

  const weight = num(weight_kg);
  const height = num(height_cm);
  const isFemale = String(gender || '').toLowerCase() === 'female';

  let bmr = 10 * weight + 6.25 * height - 5 * finalAge;
  bmr += isFemale ? -161 : 5;

  const days = parseInt(workout_days_per_week, 10) || 0;
  let multiplier = 1.2;
  if (days >= 1 && days <= 2) multiplier = 1.375;
  else if (days >= 3 && days <= 4) multiplier = 1.55;
  else if (days >= 5) multiplier = 1.725;
  if (work_activity_level === 'heavy') multiplier = Math.max(multiplier, 1.725);
  else if (work_activity_level === 'moderate') multiplier = Math.max(multiplier, 1.55);
  else if (work_activity_level === 'light') multiplier = Math.max(multiplier, 1.375);

  const tdee = Math.round(bmr * multiplier);
  let calories = tdee;
  if (goal === 'weight_gain' || goal === 'muscle_gain') calories = tdee + 400;
  else if (goal === 'weight_loss' || goal === 'fat_loss') calories = Math.max(isFemale ? 1200 : 1500, tdee - 450);

  const protein = Math.round(weight * 1.8);
  const fats = Math.round((calories * 0.25) / 9);
  const carbs = Math.max(0, Math.round((calories - protein * 4 - fats * 9) / 4));

  const insert = await db.query(
    `INSERT INTO users (
       name, email, password_hash, auth_provider, google_sub, apple_sub, apple_refresh_token,
       is_premium, subscription_tier, language,
       goal, gender, birth_date, age, height_cm, weight_kg,
       waist_cm, starting_waist_cm, arm_cm, shoulder_cm, right_leg_cm, left_leg_cm, chest_cm, hip_cm,
       workout_days_per_week, workout_hours_per_day, occupation, work_activity_level,
       health_conditions, allergies, disliked_foods, budget,
       bmr, tdee, calorie_target, protein_target, carbs_target, fats_target,
       email_verified_at, password_changed_at
     ) VALUES (
       $1, $2, $3::text, $4, $5, $6, $7,
       FALSE, 'free', $8,
       $9, $10, $11, $12, $13, $14,
       $15::numeric, $15::numeric, $16, $17, $18, $19, $20, $21,
       $22, $23, $24, $25,
       $26, $27, $28, $29,
       $30, $31, $32, $33, $34, $35,
       CASE WHEN $36::boolean THEN NOW() ELSE NULL END,
       CASE WHEN $3::text IS NULL THEN NULL ELSE NOW() END
     ) RETURNING *`,
    [
      String(name).trim().slice(0, 80),
      email,
      passwordHash,
      provider,
      googleSub,
      appleSub,
      appleRefreshToken,
      String(language).startsWith('en') ? 'en' : 'tr',
      goal || 'fat_loss',
      gender || 'male',
      birth_date || null,
      finalAge,
      height,
      weight,
      num(waist_cm),
      num(arm_cm),
      num(shoulder_cm),
      num(right_leg_cm),
      num(left_leg_cm),
      num(chest_cm),
      num(hip_cm),
      days,
      num(workout_hours_per_day) || 1.0,
      occupation || null,
      work_activity_level || 'sedentary',
      String(health_conditions || '').slice(0, 1000),
      toList(allergies).slice(0, 30),
      toList(disliked_foods).slice(0, 50),
      num(budget),
      Math.round(bmr),
      tdee,
      calories,
      protein,
      carbs,
      fats,
      Boolean(emailVerified),
    ]
  );
  const user = insert.rows[0];

  try {
    const meals = generateFallbackMeals(user, language);
    const bySlot = {};
    for (const m of meals) bySlot[m.slot] = { ...m, image_url: null, source: 'initial_safe' };
    await db.query(
      `INSERT INTO meal_plans (user_id, plan_date, language, breakfast_snapshot, lunch_snapshot, dinner_snapshot, snack_snapshot)
       VALUES ($1, $2::date, $3, $4, $5, $6, $7)
       ON CONFLICT (user_id, plan_date) DO NOTHING`,
      [user.id, getActiveDateString(), String(language).startsWith('en') ? 'en' : 'tr', bySlot.breakfast, bySlot.lunch, bySlot.dinner, bySlot.snack]
    );
  } catch (planErr) {
    console.warn('İlk plan oluşturma uyarısı:', planErr.message);
  }

  return { token: sessionFor(user), user: withTier(user) };
}

function validateProfilePayload(body, en) {
  if (!body.name || !String(body.name).trim()) return en ? 'Name is required.' : 'Ad Soyad zorunludur.';
  const h = num(body.height_cm);
  const w = num(body.weight_kg);
  if (!h || h < 100 || h > 250) return en ? 'Please enter a valid height (100–250 cm).' : 'Lütfen geçerli bir boy girin (100–250 cm).';
  if (!w || w < 30 || w > 300) return en ? 'Please enter a valid weight (30–300 kg).' : 'Lütfen geçerli bir kilo girin (30–300 kg).';
  return null;
}

async function findUserByEmail(email) {
  const r = await db.query('SELECT * FROM users WHERE lower(email) = lower($1) ORDER BY id ASC LIMIT 1', [email]);
  return r.rows[0] || null;
}

// ---------------------------------------------------------------------------
// POST /api/auth/google
// ---------------------------------------------------------------------------
router.post('/google', authLimiter, async (req, res) => {
  const en = isEn(req);
  const { accessToken, idToken } = req.body || {};
  if (!accessToken && !idToken) {
    return res.status(400).json({ error: en ? 'Google token is required.' : 'Google doğrulama anahtarı eksik.' });
  }

  try {
    const g = await verifyGoogleToken({ idToken, accessToken });
    if (!g.emailVerified) {
      return res.status(401).json({ error: en ? 'Your Google e-mail is not verified.' : 'Google e-posta adresin doğrulanmamış.' });
    }

    let user = (await db.query('SELECT * FROM users WHERE google_sub = $1 LIMIT 1', [g.sub])).rows[0] || null;
    if (!user) {
      user = await findUserByEmail(g.email);
      if (user && user.google_sub && user.google_sub !== g.sub) {
        // Bu e-postalı hesap başka bir Google kimliğine bağlı → e-posta eşleşmesiyle devralınamaz
        return res.status(409).json({
          error: en
            ? 'This e-mail is linked to a different Google account. Please sign in with that account.'
            : 'Bu e-posta farklı bir Google hesabına bağlı. Lütfen o hesapla giriş yap.',
          code: 'ACCOUNT_LINK_CONFLICT',
        });
      }
      if (user && !user.google_sub) {
        // Google e-postayı doğruladı: doğrulanmamış (olası sahte) kayıt devralınır, doğrulanmış kayda bağlanır
        user = await linkSocialToEmailAccount(user, { provider: 'google', googleSub: g.sub });
      }
    }

    if (user) {
      return res.json({ success: true, isNewUser: false, token: sessionFor(user), user: withTier(user) });
    }

    return res.json({
      success: true,
      isNewUser: true,
      registrationToken: signRegistrationToken({ provider: 'google', sub: g.sub, email: g.email, name: g.name }),
      googleUser: { email: g.email, name: g.name },
    });
  } catch (err) {
    console.error('Google Auth Hatası:', err.message);
    return res.status(401).json({ error: en ? 'Could not verify Google account.' : 'Google hesabı doğrulanamadı.' });
  }
});

// ---------------------------------------------------------------------------
// POST /api/auth/apple   (Sign in with Apple — App Store 4.8)
// body: { identityToken, authorizationCode?, fullName?: {givenName, familyName}, email? }
// ---------------------------------------------------------------------------
router.post('/apple', authLimiter, async (req, res) => {
  const en = isEn(req);
  const { identityToken, authorizationCode, fullName } = req.body || {};
  if (!identityToken) {
    return res.status(400).json({ error: en ? 'Apple identity token is required.' : 'Apple kimlik anahtarı eksik.' });
  }

  try {
    const a = await verifyAppleIdentityToken(identityToken);
    const refreshToken = await exchangeAppleAuthorizationCode(authorizationCode).catch(() => null);

    let user = (await db.query('SELECT * FROM users WHERE apple_sub = $1 LIMIT 1', [a.sub])).rows[0] || null;
    if (!user && a.email && a.emailVerified) {
      user = await findUserByEmail(a.email);
      if (user && user.apple_sub && user.apple_sub !== a.sub) {
        return res.status(409).json({
          error: en
            ? 'This e-mail is linked to a different Apple ID. Please sign in with that Apple ID.'
            : 'Bu e-posta farklı bir Apple kimliğine bağlı. Lütfen o Apple kimliğiyle giriş yap.',
          code: 'ACCOUNT_LINK_CONFLICT',
        });
      }
      if (user && !user.apple_sub) {
        user = await linkSocialToEmailAccount(user, { provider: 'apple', appleSub: a.sub, appleRefreshToken: refreshToken });
      }
    }

    if (user) {
      if (refreshToken) {
        await db.query('UPDATE users SET apple_refresh_token = $1 WHERE id = $2', [refreshToken, user.id]);
      }
      return res.json({ success: true, isNewUser: false, token: sessionFor(user), user: withTier(user) });
    }

    const name =
      [fullName?.givenName, fullName?.familyName].filter(Boolean).join(' ').trim() ||
      (a.email ? a.email.split('@')[0] : en ? 'DietCo User' : 'DietCo Kullanıcısı');

    return res.json({
      success: true,
      isNewUser: true,
      registrationToken: signRegistrationToken({
        provider: 'apple',
        sub: a.sub,
        email: a.emailVerified ? a.email : null,
        name,
        appleRefreshToken: refreshToken,
      }),
      appleUser: { email: a.email, name, isPrivateEmail: a.isPrivateEmail },
    });
  } catch (err) {
    console.error('Apple Auth Hatası:', err.message);
    return res.status(401).json({ error: en ? 'Could not verify Apple ID.' : 'Apple kimliği doğrulanamadı.' });
  }
});

// ---------------------------------------------------------------------------
// POST /api/auth/complete-social-registration  (Google & Apple ilk kayıt)
// POST /api/auth/complete-google-registration  (eski istemci yolu — aynı işlem)
// Kimlik bilgisi istemci gövdesinden DEĞİL, imzalı registrationToken'dan okunur.
// ---------------------------------------------------------------------------
async function completeSocialRegistration(req, res) {
  const en = isEn(req);
  let identity;
  try {
    identity = verifyRegistrationToken(req.body?.registrationToken);
    if (identity.provider !== 'google' && identity.provider !== 'apple') throw new Error('wrong_provider');
  } catch (_) {
    return res.status(401).json({
      error: en
        ? 'Your sign-in session expired. Please sign in with Google/Apple again (update the app if this persists).'
        : 'Giriş oturumunun süresi doldu. Lütfen Google/Apple ile tekrar giriş yap (devam ederse uygulamayı güncelle).',
      code: 'REGISTRATION_TOKEN_INVALID',
    });
  }

  const validation = validateProfilePayload(req.body, en);
  if (validation) return res.status(400).json({ error: validation });

  try {
    const subCol = identity.provider === 'apple' ? 'apple_sub' : 'google_sub';
    let existing = (await db.query(`SELECT * FROM users WHERE ${subCol} = $1 LIMIT 1`, [identity.sub])).rows[0] || null;
    if (!existing && identity.email) existing = await findUserByEmail(identity.email);
    if (existing && existing[subCol] && identity.sub && existing[subCol] !== identity.sub) {
      return res.status(409).json({
        error: en
          ? 'This e-mail is already linked to another account. Please sign in with that account.'
          : 'Bu e-posta başka bir hesaba bağlı. Lütfen o hesapla giriş yap.',
        code: 'ACCOUNT_LINK_CONFLICT',
      });
    }
    if (existing) {
      if (!existing[subCol]) {
        existing = await linkSocialToEmailAccount(existing, {
          provider: identity.provider,
          googleSub: identity.provider === 'google' ? identity.sub : null,
          appleSub: identity.provider === 'apple' ? identity.sub : null,
          appleRefreshToken: identity.appleRefreshToken || null,
        });
      }
      return res.json({ success: true, token: sessionFor(existing), user: withTier(existing) });
    }

    const { token, user } = await createProfileAndInitialPlan(req.body, {
      provider: identity.provider,
      email: identity.email,
      emailVerified: Boolean(identity.email),
      googleSub: identity.provider === 'google' ? identity.sub : null,
      appleSub: identity.provider === 'apple' ? identity.sub : null,
      appleRefreshToken: identity.appleRefreshToken || null,
    });
    return res.status(201).json({ success: true, token, user });
  } catch (err) {
    console.error('Sosyal kayıt hatası:', err.message);
    return res.status(500).json({ error: en ? 'Registration failed. Please try again.' : 'Kayıt tamamlanamadı. Lütfen tekrar dene.' });
  }
}
router.post('/complete-social-registration', authLimiter, completeSocialRegistration);
router.post('/complete-google-registration', authLimiter, completeSocialRegistration);

// ---------------------------------------------------------------------------
// E-POSTA DOĞRULAMALI KAYIT
//   1) POST /register/start    { name, email, password, language }  → kod e-postaya gider, { pendingId }
//   2) POST /register/verify   { email, code, pendingId }            → { registrationToken } (profil sihirbazı)
//                                                                      ya da doğrulanmamış eski kayıt devralındıysa { token, user }
//      POST /register/resend   { email, pendingId }                  → yeni kod (60 sn bekleme)
//   3) POST /complete-registration { registrationToken, ...profil }  → { token, user } (otomatik oturum)
// Doğrulanana kadar users tablosuna HİÇBİR kayıt yazılmaz → doğrulanmamış biri e-postayı kilitleyemez.
// ---------------------------------------------------------------------------
router.post('/register/start', codeSendLimiter, async (req, res) => {
  const en = isEn(req);
  const name = String(req.body?.name || '').trim().slice(0, 80);
  const email = codes.normalizeEmail(req.body?.email);
  const password = String(req.body?.password || '');

  if (!name) return res.status(400).json({ error: en ? 'Name is required.' : 'Ad Soyad zorunludur.' });
  if (!EMAIL_RE.test(email) || email.length > 200) {
    return res.status(400).json({ error: en ? 'Please enter a valid e-mail.' : 'Lütfen geçerli bir e-posta adresi girin.' });
  }
  const pwErr = validatePassword(password, en);
  if (pwErr) return res.status(400).json({ error: pwErr, code: 'WEAK_PASSWORD' });

  try {
    const existing = await findUserByEmail(email);
    if (existing && isVerified(existing)) {
      const social = !existing.password_hash && (existing.google_sub || existing.apple_sub);
      return res.status(409).json({
        error: social
          ? en
            ? 'This e-mail is registered with Google/Apple. Please use that sign-in option.'
            : 'Bu e-posta Google/Apple ile kayıtlı. Lütfen o giriş seçeneğini kullan.'
          : en
            ? 'This e-mail is already registered. Sign in or reset your password.'
            : 'Bu e-posta zaten kayıtlı. Giriş yap ya da şifreni sıfırla.',
        code: 'EMAIL_IN_USE',
      });
    }
    // existing && !verified → doğrulanmamış (olası sahte) kayıt: kodu doğrulayan gerçek sahip devralacak.

    const pendingId = codes.newClientSecret();
    const payload = {
      client_hash: codes.hashClientSecret(pendingId),
      name,
      password_hash: await bcrypt.hash(password, 10),
      language: langOf(req),
    };
    const sent = await issueAndSend({ email, purpose: 'register', payload, language: langOf(req) });
    if (!sent.ok) {
      if (sent.reason === 'mail_failed') return mailFailedResponse(res, en);
      return cooldownResponse(res, sent, en);
    }
    return res.json({
      success: true,
      email,
      pendingId,
      expiresIn: codes.CODE_TTL_MIN * 60,
      resendIn: codes.RESEND_COOLDOWN_SEC,
    });
  } catch (err) {
    return serverFailure(res, err, {
      label: 'Kayıt başlatma hatası',
      tr: 'Kayıt başlatılamadı. Lütfen tekrar dene.',
      en: en ? 'Could not start sign-up. Please try again.' : null,
    });
  }
});

router.post('/register/resend', codeSendLimiter, async (req, res) => {
  const en = isEn(req);
  const email = codes.normalizeEmail(req.body?.email);
  try {
    const row = await codes.getPendingRow({ email, purpose: 'register' });
    if (!row || !row.payload || !codes.clientMatches(row, req.body?.pendingId)) {
      return res.status(400).json({
        error: en ? 'Sign-up session not found. Please start again.' : 'Kayıt oturumu bulunamadı. Lütfen baştan başla.',
        code: 'REGISTRATION_RESTARTED',
      });
    }
    const sent = await issueAndSend({ email, purpose: 'register', payload: row.payload, language: row.payload.language || langOf(req) });
    if (!sent.ok) {
      if (sent.reason === 'mail_failed') return mailFailedResponse(res, en);
      return cooldownResponse(res, sent, en);
    }
    return res.json({ success: true, resendIn: codes.RESEND_COOLDOWN_SEC, expiresIn: codes.CODE_TTL_MIN * 60 });
  } catch (err) {
    return serverFailure(res, err, {
      label: 'Kod yeniden gönderme hatası',
      tr: 'Kod gönderilemedi.',
      en: en ? 'Could not send the code.' : null,
    });
  }
});

router.post('/register/verify', codeVerifyLimiter, async (req, res) => {
  const en = isEn(req);
  const email = codes.normalizeEmail(req.body?.email);
  try {
    const result = await codes.verifyCode({ email, purpose: 'register', code: req.body?.code, clientSecret: req.body?.pendingId });
    if (!result.ok) return codeErrorResponse(res, result, en);
    const row = result.row;

    const existing = await findUserByEmail(email);
    if (existing && isVerified(existing)) {
      await codes.consumeRow(row.id);
      return res.status(409).json({
        error: en ? 'This e-mail is already registered. Please sign in.' : 'Bu e-posta zaten kayıtlı. Lütfen giriş yap.',
        code: 'EMAIL_IN_USE',
      });
    }
    if (existing) {
      // Doğrulanmamış eski kayıt: gerçek sahip yeni şifresiyle devralır, eski oturumlar düşer
      const user = await claimUnverifiedAccount(existing, { passwordHash: row.payload?.password_hash, provider: 'email' });
      await codes.consumeRow(row.id);
      return res.json({ success: true, verified: true, claimed: true, token: sessionFor(user), user: withTier(user) });
    }

    return res.json({
      success: true,
      verified: true,
      email,
      name: row.payload?.name || '',
      registrationToken: signRegistrationToken({ provider: 'email', email, name: row.payload?.name, codeId: row.id }, EMAIL_REG_TTL),
    });
  } catch (err) {
    return serverFailure(res, err, {
      label: 'Kayıt doğrulama hatası',
      tr: 'Doğrulama yapılamadı. Lütfen tekrar dene.',
      en: en ? 'Verification failed. Please try again.' : null,
    });
  }
});

// ---------------------------------------------------------------------------
// POST /api/auth/complete-registration  (e-posta + şifre, profil sihirbazı sonrası)
// Yeni istemci: registrationToken (doğrulanmış e-posta) zorunlu, şifre sunucudaki bekleyen kayıttan alınır.
// Eski istemci (registrationToken yok): hesap DOĞRULANMAMIŞ açılır; ilk girişte kodla doğrulanır,
// gerçek e-posta sahibi kod/Google/Apple ile her zaman devralabilir.
// ---------------------------------------------------------------------------
router.post('/complete-registration', authLimiter, async (req, res) => {
  const en = isEn(req);
  const validation = validateProfilePayload(req.body, en);

  if (req.body?.registrationToken) {
    let identity;
    try {
      identity = verifyRegistrationToken(req.body.registrationToken);
      if (identity.provider !== 'email' || !identity.email || !identity.cid) throw new Error('wrong_provider');
    } catch (_) {
      return res.status(401).json({
        error: en
          ? 'Your verification expired. Please sign up again.'
          : 'Doğrulama süren doldu. Lütfen kayıt işlemini yeniden başlat.',
        code: 'REGISTRATION_TOKEN_INVALID',
      });
    }
    if (validation) return res.status(400).json({ error: validation });

    try {
      const row = await codes.getVerifiedRow({ id: identity.cid, email: identity.email, purpose: 'register' });
      if (!row || !row.payload?.password_hash) {
        return res.status(401).json({
          error: en ? 'Your verification expired. Please sign up again.' : 'Doğrulama süren doldu. Lütfen kayıt işlemini yeniden başlat.',
          code: 'REGISTRATION_TOKEN_INVALID',
        });
      }
      const existing = await findUserByEmail(identity.email);
      if (existing && isVerified(existing)) {
        await codes.consumeRow(row.id);
        return res.status(409).json({
          error: en ? 'This e-mail is already registered. Please sign in.' : 'Bu e-posta zaten kayıtlı. Lütfen giriş yap.',
          code: 'EMAIL_IN_USE',
        });
      }
      if (existing) {
        const user = await claimUnverifiedAccount(existing, { passwordHash: row.payload.password_hash, provider: 'email' });
        await codes.consumeRow(row.id);
        return res.json({ success: true, claimed: true, token: sessionFor(user), user: withTier(user) });
      }

      const { token, user } = await createProfileAndInitialPlan(
        { ...req.body, name: req.body.name || row.payload.name },
        { passwordHash: row.payload.password_hash, provider: 'email', email: identity.email, emailVerified: true }
      );
      await codes.consumeRow(row.id);
      return res.status(201).json({ success: true, token, user });
    } catch (err) {
      if (err.code === '23505') {
        return res.status(409).json({ error: en ? 'This e-mail is already registered.' : 'Bu e-posta adresi zaten kullanımda.', code: 'EMAIL_IN_USE' });
      }
      return serverFailure(res, err, { label: 'Kayıt Tamamlama Hatası', tr: 'Kayıt tamamlanamadı.', en: en ? 'Registration failed.' : null });
    }
  }

  // --- Eski istemci yolu (geriye dönük uyumluluk) ---
  const email = codes.normalizeEmail(req.body?.email);
  const password = String(req.body?.password || '');
  if (!EMAIL_RE.test(email)) return res.status(400).json({ error: en ? 'Please enter a valid e-mail.' : 'Lütfen geçerli bir e-posta adresi girin.' });
  if (password.length < 6) return res.status(400).json({ error: en ? 'Password must be at least 6 characters.' : 'Şifre en az 6 karakter olmalıdır.' });
  if (validation) return res.status(400).json({ error: validation });

  try {
    if (await findUserByEmail(email)) {
      return res.status(400).json({ error: en ? 'This e-mail is already registered.' : 'Bu e-posta adresi zaten kullanımda.' });
    }
    const hash = await bcrypt.hash(password, 10);
    const { token, user } = await createProfileAndInitialPlan(req.body, { passwordHash: hash, provider: 'email', email, emailVerified: false });
    return res.status(201).json({ success: true, token, user });
  } catch (err) {
    console.error('Kayıt Tamamlama Hatası:', err.message);
    if (err.code === '23505') {
      return res.status(400).json({ error: en ? 'This e-mail is already registered.' : 'Bu e-posta adresi zaten kullanımda.' });
    }
    return res.status(500).json({ error: en ? 'Registration failed.' : 'Kayıt tamamlanamadı.' });
  }
});

// ---------------------------------------------------------------------------
// Doğrulanmamış (eski) hesapla giriş: /login 403 EMAIL_NOT_VERIFIED döndürüp kod gönderir.
//   POST /login/verify  { email, code }  → { token, user }
//   POST /login/resend  { email }        → yeni kod (yalnızca bekleyen bir giriş doğrulaması varsa)
// ---------------------------------------------------------------------------
router.post('/login/verify', codeVerifyLimiter, async (req, res) => {
  const en = isEn(req);
  const email = codes.normalizeEmail(req.body?.email);
  try {
    const result = await codes.verifyCode({ email, purpose: 'login', code: req.body?.code });
    if (!result.ok) return codeErrorResponse(res, result, en);
    const user = await findUserByEmail(email);
    await codes.consumeRow(result.row.id);
    if (!user) return codeErrorResponse(res, { reason: 'not_found' }, en);
    const r = await db.query(
      'UPDATE users SET email_verified_at = COALESCE(email_verified_at, NOW()), updated_at = NOW() WHERE id = $1 RETURNING *',
      [user.id]
    );
    return res.json({ success: true, token: sessionFor(r.rows[0]), user: withTier(r.rows[0]) });
  } catch (err) {
    return serverFailure(res, err, {
      label: 'Giriş doğrulama hatası',
      tr: 'Doğrulama yapılamadı. Lütfen tekrar dene.',
      en: en ? 'Verification failed. Please try again.' : null,
    });
  }
});

router.post('/login/resend', codeSendLimiter, async (req, res) => {
  const en = isEn(req);
  const email = codes.normalizeEmail(req.body?.email);
  try {
    const row = await codes.getPendingRow({ email, purpose: 'login' });
    if (!row) {
      return res.status(400).json({
        error: en ? 'Please sign in again to get a new code.' : 'Yeni kod almak için lütfen tekrar giriş yap.',
        code: 'CODE_NOT_FOUND',
      });
    }
    const sent = await issueAndSend({ email, purpose: 'login', payload: null, language: langOf(req) });
    if (!sent.ok) {
      if (sent.reason === 'mail_failed') return mailFailedResponse(res, en);
      return cooldownResponse(res, sent, en);
    }
    return res.json({ success: true, resendIn: codes.RESEND_COOLDOWN_SEC });
  } catch (err) {
    console.error('Giriş kodu yeniden gönderme hatası:', err.message);
    return res.status(500).json({ error: en ? 'Could not send the code.' : 'Kod gönderilemedi.' });
  }
});

// ---------------------------------------------------------------------------
// ŞİFREMİ UNUTTUM
//   POST /password/forgot       { email }             → her durumda aynı yanıt (hesap varlığı sızdırılmaz)
//   POST /password/verify-code  { email, code }       → { resetToken } (30 dk, tek kullanımlık)
//   POST /password/reset        { resetToken, password } → { token, user } (eski oturumlar düşer)
// ---------------------------------------------------------------------------
router.post('/password/forgot', codeSendLimiter, async (req, res) => {
  const en = isEn(req);
  const email = codes.normalizeEmail(req.body?.email);
  if (!EMAIL_RE.test(email) || email.length > 200) {
    return res.status(400).json({ error: en ? 'Please enter a valid e-mail.' : 'Lütfen geçerli bir e-posta adresi girin.' });
  }
  const generic = {
    success: true,
    message: en
      ? 'If an account exists for this e-mail, we sent a 6-digit reset code.'
      : 'Bu e-postaya ait bir hesap varsa 6 haneli sıfırlama kodu gönderdik.',
    resendIn: codes.RESEND_COOLDOWN_SEC,
    expiresIn: codes.CODE_TTL_MIN * 60,
  };
  try {
    const user = await findUserByEmail(email);
    if (user) {
      const issued = await codes.issueCode({ email, purpose: 'reset' });
      if (issued.ok) {
        // Yanıt süresi hesabın varlığını ele vermesin diye gönderim beklenmez
        sendCodeEmail({ to: email, purpose: 'reset', code: issued.code, language: user.language || langOf(req), minutes: codes.CODE_TTL_MIN })
          .catch((err) => {
            console.error('Şifre sıfırlama e-postası gönderilemedi:', err?.message || err);
            codes.releaseCooldown(issued.rowId).catch(() => {});
          });
      }
    }
  } catch (err) {
    console.error('Şifremi unuttum hatası:', err.message);
  }
  return res.json(generic);
});

router.post('/password/verify-code', codeVerifyLimiter, async (req, res) => {
  const en = isEn(req);
  const email = codes.normalizeEmail(req.body?.email);
  try {
    const result = await codes.verifyCode({ email, purpose: 'reset', code: req.body?.code });
    if (!result.ok) return codeErrorResponse(res, result, en);
    return res.json({ success: true, resetToken: signResetToken({ email, codeId: result.row.id }) });
  } catch (err) {
    return serverFailure(res, err, {
      label: 'Sıfırlama kodu doğrulama hatası',
      tr: 'Doğrulama yapılamadı. Lütfen tekrar dene.',
      en: en ? 'Verification failed. Please try again.' : null,
    });
  }
});

router.post('/password/reset', authLimiter, async (req, res) => {
  const en = isEn(req);
  let t;
  try {
    t = verifyResetToken(req.body?.resetToken);
  } catch (_) {
    return res.status(401).json({
      error: en ? 'Your reset session expired. Please request a new code.' : 'Sıfırlama oturumunun süresi doldu. Lütfen yeni kod iste.',
      code: 'RESET_TOKEN_INVALID',
    });
  }
  const password = String(req.body?.password || '');
  if (req.body?.passwordConfirm !== undefined && req.body.passwordConfirm !== password) {
    return res.status(400).json({ error: en ? 'Passwords do not match.' : 'Şifreler eşleşmiyor.', code: 'PASSWORD_MISMATCH' });
  }
  const pwErr = validatePassword(password, en);
  if (pwErr) return res.status(400).json({ error: pwErr, code: 'WEAK_PASSWORD' });

  try {
    const hash = await bcrypt.hash(password, 10);
    const updated = await db.withTransaction(async (client) => {
      const row = await codes.getVerifiedRow({ id: t.cid, email: t.email, purpose: 'reset' }, client);
      if (!row) return null;
      const u = await client.query(
        `UPDATE users SET password_hash = $1, password_changed_at = NOW(),
                email_verified_at = COALESCE(email_verified_at, NOW()),
                session_version = COALESCE(session_version, 0) + 1, updated_at = NOW()
          WHERE lower(email) = lower($2) RETURNING *`,
        [hash, t.email]
      );
      await codes.consumeRow(row.id, client);
      return u.rows[0] || null;
    });
    if (!updated) {
      return res.status(401).json({
        error: en ? 'This reset code was already used or expired. Please request a new one.' : 'Bu sıfırlama kodu kullanılmış ya da süresi dolmuş. Lütfen yeni kod iste.',
        code: 'RESET_TOKEN_INVALID',
      });
    }
    // Bu e-postaya ait diğer bekleyen kodlar da geçersiz
    await codes.invalidateAllForEmail(t.email).catch(() => {});
    return res.json({ success: true, token: sessionFor(updated), user: withTier(updated) });
  } catch (err) {
    console.error('Şifre sıfırlama hatası:', err.message);
    return res.status(500).json({ error: en ? 'Could not reset password.' : 'Şifre sıfırlanamadı.' });
  }
});

// ---------------------------------------------------------------------------
// POST /api/auth/login
// ---------------------------------------------------------------------------
router.post('/login', authLimiter, async (req, res) => {
  const en = isEn(req);
  const email = String(req.body?.email || '').toLowerCase().trim();
  const password = String(req.body?.password || '');
  if (!email || !password) return res.status(400).json({ error: en ? 'E-mail and password are required.' : 'E-posta ve şifre gereklidir.' });

  try {
    const user = await findUserByEmail(email);
    const wrong = en ? 'E-mail or password is incorrect.' : 'E-posta veya şifre hatalı.';
    if (!user) return res.status(400).json({ error: wrong });
    if (!user.password_hash) {
      return res.status(400).json({
        error: en
          ? 'This account was created with Google/Apple. Please use that sign-in option.'
          : 'Bu hesap Google/Apple ile oluşturuldu. Lütfen o giriş seçeneğini kullan.',
      });
    }
    const ok = await bcrypt.compare(password, user.password_hash);
    if (!ok) return res.status(400).json({ error: wrong });

    if (!isVerified(user)) {
      // E-posta doğrulanmadan oturum verilmez. Kod e-postaya gönderilir (bekleme süresindeyse yeniden gönderilmez).
      const sent = await issueAndSend({ email: user.email, purpose: 'login', payload: null, language: langOf(req) });
      if (!sent.ok && sent.reason === 'mail_failed') return mailFailedResponse(res, en);
      return res.status(403).json({
        error: en
          ? 'Please verify your e-mail. We sent a 6-digit code to your inbox.'
          : 'Lütfen e-posta adresini doğrula. Gelen kutuna 6 haneli bir kod gönderdik.',
        code: 'EMAIL_NOT_VERIFIED',
        email: user.email,
        resendIn: sent.ok ? codes.RESEND_COOLDOWN_SEC : sent.retryAfter || codes.RESEND_COOLDOWN_SEC,
      });
    }
    return res.json({ token: sessionFor(user), user: withTier(user) });
  } catch (err) {
    console.error('Login Hatası:', err.message);
    return res.status(500).json({ error: en ? 'Sign-in failed.' : 'Giriş yapılırken bir hata oluştu.' });
  }
});

// ---------------------------------------------------------------------------
// Buradan sonrası oturum gerektirir
// ---------------------------------------------------------------------------
router.get('/me', requireAuth, bindUserScope, async (req, res) => {
  try {
    const r = await db.query('SELECT * FROM users WHERE id = $1', [req.user.id]);
    if (!r.rows[0]) return res.status(404).json({ error: 'Kullanıcı bulunamadı.' });
    return res.json({ success: true, user: withTier(r.rows[0]) });
  } catch (err) {
    return res.status(500).json({ error: 'Kullanıcı bilgisi alınamadı.' });
  }
});

// Eski istemci yolları: artık İSTEMCİYE GÜVENMEZ, RevenueCat'ten doğrular.
router.post('/upgrade', requireAuth, bindUserScope, handleSync);
router.post('/sync-subscription', requireAuth, bindUserScope, handleSync);

// Üçüncü taraf AI (Google Gemini) veri paylaşımı rızası — App Store 5.1.2(i)
router.post('/ai-consent', requireAuth, bindUserScope, async (req, res) => {
  const granted = req.body?.granted !== false;
  try {
    const r = await db.query(
      `UPDATE users SET ai_consent_at = ${granted ? 'NOW()' : 'NULL'}, updated_at = NOW() WHERE id = $1 RETURNING *`,
      [req.user.id]
    );
    return res.json({ success: true, granted, user: withTier(r.rows[0]) });
  } catch (err) {
    return res.status(500).json({ error: 'Tercih kaydedilemedi.' });
  }
});

// ---------------------------------------------------------------------------
// DELETE /api/auth/delete-account  — App Store 5.1.1(v): hesabı ve TÜM verileri siler
// ---------------------------------------------------------------------------
router.delete('/delete-account', requireAuth, bindUserScope, async (req, res) => {
  const userId = req.user.id;
  try {
    const uRes = await db.query('SELECT id, email, apple_refresh_token FROM users WHERE id = $1', [userId]);
    const user = uRes.rows[0];
    if (!user) return res.json({ success: true, message: 'Hesap zaten silinmiş.' });

    await db.withTransaction(async (client) => {
      const tables = [
        'food_logs',
        'chat_messages',
        'ai_turns',
        'ai_usage',
        'push_tokens',
        'push_deliveries',
        'push_receipts',
        'daily_logs',
        'meal_plans',
        'progress_photos',
        'meal_photos',
        'coupon_usages',
      ];
      for (const t of tables) {
        await client.query('SAVEPOINT sp');
        try {
          await client.query(`DELETE FROM ${t} WHERE user_id = $1`, [userId]);
          await client.query('RELEASE SAVEPOINT sp');
        } catch (e) {
          // Tablo eski veritabanında yoksa diğerlerini silmeye devam et
          await client.query('ROLLBACK TO SAVEPOINT sp');
        }
      }
      await client.query('UPDATE support_messages SET user_id = NULL, email = NULL, name = NULL WHERE user_id = $1', [userId]);
      await client.query('UPDATE subscription_events SET user_id = NULL WHERE user_id = $1', [userId]);
      await client.query('DELETE FROM users WHERE id = $1', [userId]);
    });
    if (user.email) await codes.invalidateAllForEmail(user.email).catch(() => {});

    // Yüklenen fotoğraf dosyaları
    try {
      const dir = path.join(__dirname, '..', '..', 'uploads', 'users', String(userId));
      fs.rmSync(dir, { recursive: true, force: true });
    } catch (_) {}

    // Sign in with Apple token iptali
    if (user.apple_refresh_token) {
      revokeAppleToken(user.apple_refresh_token).catch((e) => console.warn('Apple token iptali başarısız:', e.message));
    }

    // RevenueCat müşteri verisini sil (abonelik faturalaması Apple'da devam eder; kullanıcı App Store'dan iptal etmeli)
    if (isRevenueCatConfigured()) {
      fetch(`https://api.revenuecat.com/v1/subscribers/${encodeURIComponent(String(userId))}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${process.env.REVENUECAT_SECRET_API_KEY}` },
      }).catch(() => {});
    }

    return res.json({ success: true, message: 'Hesap ve tüm veriler kalıcı olarak silindi.' });
  } catch (err) {
    console.error('Hesap silme hatası:', err.message);
    return res.status(500).json({ error: 'Hesap silinirken hata oluştu. Lütfen tekrar dene.' });
  }
});

// ---------------------------------------------------------------------------
// PUT /api/auth/measurements  (+ isteğe bağlı sağlık/alerji/sevmediği besin güncellemesi)
// ---------------------------------------------------------------------------
router.put('/measurements', requireAuth, bindUserScope, async (req, res) => {
  const b = req.body || {};
  try {
    const sets = [];
    const values = [];
    const add = (col, val) => {
      values.push(val);
      sets.push(`${col} = $${values.length}`);
    };
    for (const col of ['waist_cm', 'arm_cm', 'shoulder_cm', 'right_leg_cm', 'left_leg_cm', 'chest_cm', 'hip_cm', 'weight_kg', 'height_cm']) {
      if (b[col] !== undefined) add(col, num(b[col]));
    }
    if (b.workout_days_per_week !== undefined) add('workout_days_per_week', parseInt(b.workout_days_per_week, 10) || 0);
    if (b.health_conditions !== undefined) add('health_conditions', String(b.health_conditions || '').slice(0, 1000));
    if (b.allergies !== undefined) add('allergies', toList(b.allergies).slice(0, 30));
    if (b.disliked_foods !== undefined) add('disliked_foods', toList(b.disliked_foods).slice(0, 50));

    if (!sets.length) return res.status(400).json({ error: 'Güncellenecek alan yok.' });
    values.push(req.user.id);
    const r = await db.query(
      `UPDATE users SET ${sets.join(', ')}, updated_at = NOW() WHERE id = $${values.length} RETURNING *`,
      values
    );
    if (b.weight_kg !== undefined || b.waist_cm !== undefined) {
      await db.query(
        `INSERT INTO daily_logs (user_id, log_date, weight_kg, waist_cm)
         VALUES ($1, $2::date, $3, $4)
         ON CONFLICT (user_id, log_date) DO UPDATE
           SET weight_kg = COALESCE(EXCLUDED.weight_kg, daily_logs.weight_kg),
               waist_cm  = COALESCE(EXCLUDED.waist_cm, daily_logs.waist_cm),
               updated_at = NOW()`,
        [req.user.id, getActiveDateString(), num(b.weight_kg), num(b.waist_cm)]
      );
    }
    return res.json({ success: true, message: 'Vücut ölçüleri başarıyla güncellendi!', user: withTier(r.rows[0]) });
  } catch (err) {
    console.error('[Ölçü Güncelleme Hatası]:', err.message);
    return res.status(500).json({ error: 'Ölçüler güncellenemedi.' });
  }
});

// ---------------------------------------------------------------------------
// POST /api/auth/send-feedback
// ---------------------------------------------------------------------------
function escapeHtml(s) {
  return String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

router.post('/send-feedback', requireAuth, bindUserScope, async (req, res) => {
  const subject = String(req.body?.subject || '').trim().slice(0, 200);
  const message = String(req.body?.message || '').trim().slice(0, 5000);
  if (!subject || !message) return res.status(400).json({ error: 'Konu ve mesaj alanları zorunludur.' });

  const senderName = String(req.body?.name || 'Kullanıcı').slice(0, 120);
  const senderEmail = String(req.body?.email || '').slice(0, 200);

  try {
    await db.query(
      'INSERT INTO support_messages (user_id, name, email, subject, message) VALUES ($1, $2, $3, $4, $5)',
      [req.user.id, senderName, senderEmail || null, subject, message]
    );
  } catch (dbErr) {
    console.warn('Destek mesajı kayıt uyarısı:', dbErr.message);
  }

  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return res.json({ success: true, message: 'Geri bildiriminiz kaydedildi.' });

  try {
    const { Resend } = require('resend');
    const resend = new Resend(apiKey);
    await resend.emails.send({
      from: process.env.SUPPORT_FROM_EMAIL || 'DietCo Destek <destek@dietcoapp.com>',
      to: [process.env.SUPPORT_TO_EMAIL || 'kurumsal@dietcoapp.com'],
      reply_to: EMAIL_RE.test(senderEmail) ? senderEmail : undefined,
      subject: `[DietCo Bildirim] ${subject}`,
      html: `
        <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #111827;">
          <h2 style="color: #059669;">DietCo Yeni Kullanıcı Bildirimi</h2>
          <p><strong>Gönderen:</strong> ${escapeHtml(senderName)}</p>
          <p><strong>E-Posta:</strong> ${escapeHtml(senderEmail || 'Belirtilmedi')}</p>
          <p><strong>Kullanıcı ID:</strong> ${req.user.id}</p>
          <p><strong>Konu:</strong> ${escapeHtml(subject)}</p>
          <hr style="border: 0; border-top: 1px solid #E5E7EB; margin: 16px 0;" />
          <p style="background: #F9FAFB; padding: 14px; border-radius: 8px; white-space: pre-wrap;">${escapeHtml(message)}</p>
        </div>`,
    });
    return res.json({ success: true, message: 'Geri bildiriminiz başarıyla iletildi.' });
  } catch (err) {
    console.error('🔥 [RESEND GÖNDERİM HATASI]:', err?.message || err);
    return res.json({ success: true, message: 'Geri bildiriminiz kaydedildi.' });
  }
});

module.exports = router;

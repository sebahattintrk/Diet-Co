// backend/src/services/subscription.js
// Abonelik doğrulamanın TEK kaynağı: RevenueCat (App Store Connect makbuzlarını RevenueCat doğrular).
// İstemcinin gönderdiği "tier" değerine asla güvenilmez; tier her zaman RevenueCat REST API'den
// (veya imzası doğrulanmış webhook olayından) türetilir.

const db = require('../db');
const { getAiQuotaDateString } = require('../utils/time');

const RC_API_BASE = 'https://api.revenuecat.com/v1';
const RC_TIMEOUT_MS = 8000;
// Faturalama sorunu / saat farkı için kısa tolerans
const EXPIRY_GRACE_MS = 6 * 60 * 60 * 1000;

const TIERS = ['free', 'plus', 'pro'];
const TIER_RANK = { free: 0, plus: 1, pro: 2 };

const PLAN_LIMITS = {
  free: { dailyChatLimit: 3, maxTurnsPerChat: 10 },
  plus: { dailyChatLimit: 15, maxTurnsPerChat: 10 },
  pro: { dailyChatLimit: 30, maxTurnsPerChat: 10 },
};

function csvEnv(name, fallback) {
  return String(process.env[name] || fallback)
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

const PRO_PRODUCT_IDS = () => csvEnv('RC_PRO_PRODUCT_IDS', 'dietco_pro_monthly');
const PLUS_PRODUCT_IDS = () => csvEnv('RC_PLUS_PRODUCT_IDS', 'dietco_plus_monthly');
const PRO_ENTITLEMENT_IDS = () =>
  csvEnv('RC_PRO_ENTITLEMENT_IDS', 'pro,diet_co_pro,dietco_pro,dietco pro');
const PLUS_ENTITLEMENT_IDS = () =>
  csvEnv('RC_PLUS_ENTITLEMENT_IDS', 'plus,diet_co_plus,dietco_plus,dietco plus');

function isRevenueCatConfigured() {
  return Boolean(process.env.REVENUECAT_SECRET_API_KEY);
}

function normalizeProductId(productId) {
  // Google Play "product:base-plan" biçimini sadeleştir
  return String(productId || '').toLowerCase().split(':')[0].trim();
}

function tierFromProductId(productId) {
  const pid = normalizeProductId(productId);
  if (!pid) return null;
  if (PRO_PRODUCT_IDS().includes(pid)) return 'pro';
  if (PLUS_PRODUCT_IDS().includes(pid)) return 'plus';
  // Son çare: kelime sınırına göre eşleşme (ör. "dietco_pro_yearly")
  if (/(^|[_.\-])pro([_.\-]|$)/.test(pid)) return 'pro';
  if (/(^|[_.\-])plus([_.\-]|$)/.test(pid)) return 'plus';
  return null;
}

function tierFromEntitlementId(entitlementId) {
  const eid = String(entitlementId || '').toLowerCase().trim().replace(/[\s\-]+/g, '_');
  if (PRO_ENTITLEMENT_IDS().map((s) => s.replace(/[\s\-]+/g, '_')).includes(eid)) return 'pro';
  if (PLUS_ENTITLEMENT_IDS().map((s) => s.replace(/[\s\-]+/g, '_')).includes(eid)) return 'plus';
  return null;
}

function maxTier(a, b) {
  return TIER_RANK[a || 'free'] >= TIER_RANK[b || 'free'] ? a || 'free' : b || 'free';
}

// RevenueCat /v1/subscribers yanıtından aktif tier'ı çıkarır.
function resolveTierFromSubscriber(subscriber, now = Date.now()) {
  let tier = 'free';
  let productId = null;
  let expiresAt = null;
  let isSandbox = null;

  const entitlements = subscriber?.entitlements || {};
  for (const [entId, ent] of Object.entries(entitlements)) {
    const exp = ent?.expires_date ? Date.parse(ent.expires_date) : null;
    const grace = ent?.grace_period_expires_date ? Date.parse(ent.grace_period_expires_date) : null;
    const active = exp === null || exp > now || (grace !== null && grace > now);
    if (!active) continue;
    // İade edilmiş aboneliğe bağlı entitlement (RevenueCat önbelleği gecikirse) plan vermez
    if (ent.product_identifier && subscriber?.subscriptions?.[ent.product_identifier]?.refunded_at) continue;

    // Eşleme sırası: önce ürün kimliği (dietco_plus_monthly → plus), sonra entitlement adı.
    // Böylece yanlışlıkla "pro" entitlement'ına bağlanmış Plus ürünü de 'plus' çıkar.
    // Aynı anda iki ücretli entitlement aktifse en yüksek plan seçilir: aynı abonelik
    // grubunda Pro → Plus geçişini Apple dönem sonuna erteler, o güne kadar Pro hakkı sürer.
    const t = tierFromProductId(ent.product_identifier) || tierFromEntitlementId(entId);
    if (!t) continue;
    if (TIER_RANK[t] > TIER_RANK[tier] || (t === tier && exp && (!expiresAt || exp > Date.parse(expiresAt)))) {
      tier = t;
      productId = ent.product_identifier || productId;
      expiresAt = exp ? new Date(Math.max(exp, grace || 0)).toISOString() : null;
    }
  }

  // Entitlement yapılandırması eksikse abonelikler üzerinden ikinci kontrol
  if (tier === 'free') {
    const subs = subscriber?.subscriptions || {};
    for (const [pid, sub] of Object.entries(subs)) {
      if (sub?.refunded_at) continue;
      const exp = sub?.expires_date ? Date.parse(sub.expires_date) : null;
      const grace = sub?.grace_period_expires_date ? Date.parse(sub.grace_period_expires_date) : null;
      const active = (exp !== null && exp > now) || (grace !== null && grace > now);
      if (!active) continue;
      const t = tierFromProductId(pid);
      if (t && TIER_RANK[t] > TIER_RANK[tier]) {
        tier = t;
        productId = pid;
        expiresAt = new Date(Math.max(exp || 0, grace || 0)).toISOString();
        isSandbox = Boolean(sub.is_sandbox);
      }
    }
  }

  if (productId && isSandbox === null) {
    const sub = subscriber?.subscriptions?.[productId];
    if (sub) isSandbox = Boolean(sub.is_sandbox);
  }

  return { tier, productId, expiresAt, isSandbox };
}

async function fetchRevenueCatSubscriber(appUserId) {
  const key = process.env.REVENUECAT_SECRET_API_KEY;
  if (!key) throw new Error('REVENUECAT_NOT_CONFIGURED');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), RC_TIMEOUT_MS);
  try {
    const res = await fetch(`${RC_API_BASE}/subscribers/${encodeURIComponent(String(appUserId))}`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
        'X-Platform': 'ios',
      },
      signal: controller.signal,
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`REVENUECAT_HTTP_${res.status}: ${text.slice(0, 160)}`);
    }
    const json = await res.json();
    return json?.subscriber || null;
  } finally {
    clearTimeout(timer);
  }
}

// Kupon ile daha önce verilmiş (süreli) Pro hakkı varsa korunur.
function legacyCouponTier(userRow, now = Date.now()) {
  const exp = userRow?.premium_expires_at ? Date.parse(userRow.premium_expires_at) : null;
  if (exp && exp > now) return { tier: 'pro', expiresAt: new Date(exp).toISOString() };
  return null;
}

// AI kota rezervasyonuyla (middleware/checkLimit.js) aynı advisory kilit ad alanı:
// tier değişimi ve sayaç sıfırlama, aynı kullanıcının mesaj rezervasyonlarıyla sıralı çalışır.
const AI_QUOTA_LOCK_NAMESPACE = 734512;

// Tier değişiminden ÖNCEKİ katman: süresi dolmuş görünse bile doğrulanmış kaynaktan yazılmış
// son tier esas alınır. Böylece kaçırılmış bir yenileme (lazy resync) "yükseltme" sayılmaz.
function previousTierForUpgrade(userRow) {
  if (!userRow) return 'free';
  const raw = String(userRow.subscription_tier || '').toLowerCase();
  const verified = VERIFIED_SOURCES.has(String(userRow.subscription_source || '').toLowerCase());
  const stored = (raw === 'plus' || raw === 'pro') && verified ? raw : 'free';
  return maxTier(stored, effectiveTier(userRow));
}

/**
 * Doğrulanmış tier'ı yazar. Gerçek bir ÜST plana geçişte (free→plus, free→pro, plus→pro)
 * bugünkü AI Koç mesaj sayacını sıfırlar; yeni planın tam günlük kotası hemen kullanılabilir.
 *
 * Kötüye kullanım koruması:
 *  - Aynı planın geri yüklenmesi (restore), yenileme veya düşüş sayacı SIFIRLAMAZ.
 *  - Aynı gün aynı plana yükseltme için sıfırlama en fazla BİR kez yapılır
 *    (ai_usage.upgrade_reset_tier); iade → yeniden satın alma döngüsü kotayı tekrar açmaz.
 */
async function applyTier(userId, { tier, productId, expiresAt, source }) {
  const safeTier = TIERS.includes(tier) ? tier : 'free';
  return db.withTransaction(async (client) => {
    await client.query('SELECT pg_advisory_xact_lock($1, $2)', [AI_QUOTA_LOCK_NAMESPACE, Number(userId)]);
    const before = await client.query('SELECT * FROM users WHERE id = $1 FOR UPDATE', [userId]);
    const previousTier = previousTierForUpgrade(before.rows[0]);

    const r = await client.query(
      `UPDATE users
          SET subscription_tier       = $1::text,
              is_premium              = $2,
              subscription_product_id = $3::text,
              subscription_expires_at = $4::timestamptz,
              subscription_source     = $5::text,
              subscription_synced_at  = NOW(),
              revenuecat_app_user_id  = COALESCE(revenuecat_app_user_id, $6::text),
              updated_at              = NOW()
        WHERE id = $7
        RETURNING *`,
      [safeTier, safeTier !== 'free', productId || null, expiresAt || null, source || null, String(userId), userId]
    );
    const updated = r.rows[0] || null;
    if (!updated) return null;

    const verifiedNow = VERIFIED_SOURCES.has(String(source || '').toLowerCase());
    if (verifiedNow && safeTier !== 'free' && TIER_RANK[safeTier] > TIER_RANK[previousTier]) {
      const usageDate = getAiQuotaDateString();
      const reset = await client.query(
        `INSERT INTO ai_usage (user_id, usage_date, chats_started, messages_sent, upgrade_reset_tier, updated_at)
         VALUES ($1, $2::date, 0, 0, $3::text, NOW())
         ON CONFLICT (user_id, usage_date) DO UPDATE
           SET messages_sent      = 0,
               upgrade_reset_tier = EXCLUDED.upgrade_reset_tier,
               updated_at         = NOW()
         WHERE ai_usage.upgrade_reset_tier IS NULL
            OR (CASE ai_usage.upgrade_reset_tier WHEN 'pro' THEN 2 WHEN 'plus' THEN 1 ELSE 0 END)
             < (CASE EXCLUDED.upgrade_reset_tier WHEN 'pro' THEN 2 WHEN 'plus' THEN 1 ELSE 0 END)
         RETURNING messages_sent`,
        [userId, usageDate, safeTier]
      );
      if (reset.rows.length) {
        console.log(`⬆️  Plan yükseltmesi (kullanıcı ${userId}): ${previousTier} → ${safeTier}; bugünkü AI Koç sayacı sıfırlandı.`);
      }
      Object.defineProperty(updated, '_aiQuotaReset', { value: reset.rows.length > 0, enumerable: false });
    }
    Object.defineProperty(updated, '_previousTier', { value: previousTier, enumerable: false });
    return updated;
  });
}

// Kullanıcının aboneliğini RevenueCat'ten doğrulayıp veritabanına yazar.
async function syncUserSubscription(userId) {
  const uRes = await db.query('SELECT * FROM users WHERE id = $1', [userId]);
  const userRow = uRes.rows[0];
  if (!userRow) return { ok: false, reason: 'user_not_found' };

  if (!isRevenueCatConfigured()) {
    return { ok: false, reason: 'not_configured', user: userRow, tier: effectiveTier(userRow) };
  }

  const subscriber = await fetchRevenueCatSubscriber(userId);
  let resolved = resolveTierFromSubscriber(subscriber);
  let source = 'revenuecat';

  if (resolved.tier === 'free') {
    const coupon = legacyCouponTier(userRow);
    if (coupon) {
      resolved = { tier: coupon.tier, productId: null, expiresAt: coupon.expiresAt };
      source = 'coupon';
    }
  }

  const updated = await applyTier(userId, { ...resolved, source });
  return {
    ok: true,
    tier: resolved.tier,
    previousTier: updated?._previousTier ?? null,
    upgraded: Boolean(updated?._aiQuotaReset),
    productId: resolved.productId,
    expiresAt: resolved.expiresAt,
    isSandbox: resolved.isSandbox ?? null,
    user: updated,
  };
}

// Ücretli tier'ı yalnızca bu kaynaklar yazabilir. Kaynağı boş olan ücretli kayıtlar eski
// ödemesiz yükseltme açığından (POST /api/auth/upgrade) veya geliştirme varsayılanından
// (is_premium DEFAULT TRUE) kalmıştır → RevenueCat doğrulayana kadar 'free' sayılır.
const VERIFIED_SOURCES = new Set(['revenuecat', 'revenuecat_webhook', 'coupon']);

// Veritabanı satırından geçerli tier (süre dolmuşsa veya doğrulanmamışsa free).
// Not: is_premium tek başına ASLA ücretli tier vermez (eski varsayılan TRUE idi).
function effectiveTier(userRow, now = Date.now()) {
  if (!userRow) return 'free';
  const raw = String(userRow.subscription_tier || '').toLowerCase();
  let tier = raw === 'pro' || raw === 'plus' ? raw : 'free';

  // Sorgu subscription_source'u seçmediyse doğrulanmış ücretli plan sessizce 'free' görünür
  // (GET /api/dashboard hatası: profil rozeti her sekme değişiminde ÜCRETSİZ'e düşüyordu).
  if (tier !== 'free' && !('subscription_source' in userRow)) {
    const msg = 'effectiveTier: users satırında subscription_source kolonu yok (SELECT listesine ekleyin).';
    if (process.env.NODE_ENV !== 'production' && !process.env.RENDER) throw new Error(msg);
    console.error(`🚨 ${msg}`);
  }

  if (tier !== 'free' && !VERIFIED_SOURCES.has(String(userRow.subscription_source || '').toLowerCase())) {
    tier = 'free';
  }

  if (tier !== 'free' && userRow.subscription_expires_at) {
    const exp = Date.parse(userRow.subscription_expires_at);
    if (Number.isFinite(exp) && exp + EXPIRY_GRACE_MS < now) tier = 'free';
  }
  if (tier === 'free') {
    const coupon = legacyCouponTier(userRow, now);
    if (coupon) tier = 'pro';
  }
  return tier;
}

// Süresi dolmuş görünen ücretli kullanıcıyı (yenileme webhook'u kaçmış olabilir) arka planda yeniden doğrular.
async function effectiveTierWithLazyResync(userRow) {
  const tier = effectiveTier(userRow);
  const raw = String(userRow?.subscription_tier || '').toLowerCase();
  const looksExpired = (raw === 'plus' || raw === 'pro') && tier === 'free';
  if (!looksExpired || !isRevenueCatConfigured()) return tier;
  try {
    const result = await Promise.race([
      syncUserSubscription(userRow.id),
      new Promise((_, reject) => setTimeout(() => reject(new Error('resync_timeout')), 4000)),
    ]);
    return result?.ok ? result.tier : tier;
  } catch (_) {
    return tier;
  }
}

// Webhook olayından (RevenueCat anahtarı yoksa) doğrudan tier çıkarımı.
function resolveTierFromWebhookEvent(event) {
  const type = String(event?.type || '').toUpperCase();
  if (['EXPIRATION', 'SUBSCRIPTION_PAUSED'].includes(type)) {
    return { tier: 'free', productId: event?.product_id || null, expiresAt: null };
  }
  let tier = tierFromProductId(event?.new_product_id || event?.product_id);
  for (const ent of event?.entitlement_ids || []) tier = maxTier(tier, tierFromEntitlementId(ent));
  const expMs = Number(event?.expiration_at_ms) || null;
  if (expMs && expMs + EXPIRY_GRACE_MS < Date.now()) tier = 'free';
  return {
    tier: tier || 'free',
    productId: event?.new_product_id || event?.product_id || null,
    expiresAt: expMs ? new Date(expMs).toISOString() : null,
  };
}

function limitsForTier(tier) {
  return PLAN_LIMITS[TIERS.includes(tier) ? tier : 'free'];
}

module.exports = {
  PLAN_LIMITS,
  TIERS,
  isRevenueCatConfigured,
  tierFromProductId,
  resolveTierFromSubscriber,
  resolveTierFromWebhookEvent,
  syncUserSubscription,
  applyTier,
  effectiveTier,
  effectiveTierWithLazyResync,
  limitsForTier,
};

// backend/src/routes/subscription.js
//   POST /api/subscription/sync     (auth)  → RevenueCat'ten doğrula, DB'ye yaz, güncel kullanıcıyı döndür
//   GET  /api/subscription/status   (auth)  → geçerli tier + günlük limitler + bugünkü kullanım
//   POST /api/subscription/webhook  (RevenueCat Authorization başlığı ile)

const express = require('express');
const crypto = require('crypto');
const db = require('../db');
const { requireAuth, publicUser } = require('../middleware/auth');
const {
  syncUserSubscription,
  isRevenueCatConfigured,
  resolveTierFromWebhookEvent,
  applyTier,
  effectiveTier,
  limitsForTier,
} = require('../services/subscription');
const { getAiQuotaStatus } = require('../middleware/checkLimit');

const router = express.Router();

async function handleSync(req, res) {
  try {
    const result = await syncUserSubscription(req.user.id);
    if (!result.ok && result.reason === 'user_not_found') {
      return res.status(404).json({ error: 'Kullanıcı bulunamadı.', code: 'USER_NOT_FOUND' });
    }
    if (!result.ok && result.reason === 'not_configured') {
      console.error('🚨 REVENUECAT_SECRET_API_KEY tanımlı değil: abonelik doğrulanamıyor.');
      return res.status(503).json({
        error: 'Abonelik doğrulama servisi şu an kullanılamıyor. Lütfen birazdan "Geri Yükle" ile tekrar dene.',
        code: 'SUBSCRIPTION_VERIFICATION_UNAVAILABLE',
        tier: result.tier,
        user: publicUser(result.user),
      });
    }
    const tier = result.tier;
    // Yükseltmeden sonra istemci kota göstergesini sayfa yenilemeden güncelleyebilsin
    const quota = await getAiQuotaStatus(req.user.id, tier).catch(() => null);
    return res.json({
      success: true,
      ok: true,
      tier,
      previousTier: result.previousTier || null,
      upgraded: Boolean(result.upgraded),
      quota,
      productId: result.productId || null,
      expiresAt: result.expiresAt || null,
      limits: limitsForTier(tier),
      user: publicUser(result.user),
    });
  } catch (err) {
    console.error('🔥 [Abonelik senkronizasyon hatası]:', err.message);
    return res.status(502).json({
      error: 'Mağaza doğrulaması şu an tamamlanamadı. Lütfen birazdan tekrar dene.',
      code: 'SUBSCRIPTION_SYNC_FAILED',
    });
  }
}

router.post('/sync', requireAuth, handleSync);

router.get('/status', requireAuth, async (req, res) => {
  try {
    const uRes = await db.query('SELECT * FROM users WHERE id = $1', [req.user.id]);
    const user = uRes.rows[0];
    if (!user) return res.status(404).json({ error: 'Kullanıcı bulunamadı.' });
    const tier = effectiveTier(user);
    const limits = limitsForTier(tier);
    const quota = await getAiQuotaStatus(user.id, tier);
    return res.json({
      tier,
      limits,
      quota,
      usage: {
        date: quota.date,
        messagesSent: quota.usedToday,
        remainingMessages: quota.remaining,
        // eski istemciler: "kalan hak" artık mesaj cinsinden
        remainingChats: quota.remaining,
        resetsAt: quota.resetsAt,
      },
      expiresAt: user.subscription_expires_at,
    });
  } catch (err) {
    console.error('Abonelik durumu hatası:', err.message);
    return res.status(500).json({ error: 'Abonelik durumu alınamadı.' });
  }
});

function safeEqual(a, b) {
  const ba = Buffer.from(String(a || ''));
  const bb = Buffer.from(String(b || ''));
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

function isAuthorizedWebhook(req) {
  const expected = process.env.REVENUECAT_WEBHOOK_AUTH;
  if (!expected) return false;
  const header = String(req.headers.authorization || '');
  const stripped = header.replace(/^Bearer\s+/i, '');
  const expectedStripped = expected.replace(/^Bearer\s+/i, '');
  return safeEqual(header, expected) || safeEqual(stripped, expectedStripped);
}

function collectUserIds(event) {
  const ids = new Set();
  const push = (v) => {
    if (v !== undefined && v !== null && /^\d+$/.test(String(v))) ids.add(Number(v));
  };
  push(event?.app_user_id);
  push(event?.original_app_user_id);
  for (const a of event?.aliases || []) push(a);
  for (const a of event?.transferred_from || []) push(a);
  for (const a of event?.transferred_to || []) push(a);
  return [...ids];
}

router.post('/webhook', async (req, res) => {
  if (!process.env.REVENUECAT_WEBHOOK_AUTH) {
    console.error('🚨 REVENUECAT_WEBHOOK_AUTH tanımlı değil: webhook reddedildi.');
    return res.status(503).json({ error: 'webhook_not_configured' });
  }
  if (!isAuthorizedWebhook(req)) {
    return res.status(401).json({ error: 'unauthorized' });
  }

  const event = req.body?.event;
  if (!event || !event.type) return res.status(400).json({ error: 'invalid_event' });

  const userIds = collectUserIds(event);
  const eventId = String(event.id || `${event.type}:${event.app_user_id}:${event.event_timestamp_ms || Date.now()}`);

  try {
    const ins = await db.query(
      `INSERT INTO subscription_events (event_id, user_id, app_user_id, event_type, environment, payload)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (event_id) DO NOTHING
       RETURNING id`,
      [eventId, userIds[0] || null, String(event.app_user_id || ''), event.type, event.environment || null, event]
    );
    if (ins.rows.length === 0) {
      return res.json({ ok: true, duplicate: true });
    }

    if (event.type === 'TEST') return res.json({ ok: true, test: true });

    for (const uid of userIds) {
      const exists = await db.query('SELECT id FROM users WHERE id = $1', [uid]);
      if (exists.rows.length === 0) continue;

      if (isRevenueCatConfigured()) {
        try {
          await syncUserSubscription(uid);
          continue;
        } catch (syncErr) {
          console.error(`Webhook → REST senkronizasyon hatası (user ${uid}):`, syncErr.message);
        }
      }
      // REST erişilemezse imzası doğrulanmış olay verisiyle güncelle
      if (event.type === 'TRANSFER') continue;
      const resolved = resolveTierFromWebhookEvent(event);
      await applyTier(uid, { ...resolved, source: 'revenuecat_webhook' });
    }

    return res.json({ ok: true, users: userIds });
  } catch (err) {
    console.error('🔥 [RevenueCat webhook hatası]:', err.message);
    // Olay kaydını geri al ki RevenueCat'in tekrar denemesi "duplicate" sayılmasın
    await db.query('DELETE FROM subscription_events WHERE event_id = $1', [eventId]).catch(() => {});
    // 5xx → RevenueCat olayı otomatik olarak tekrar gönderir
    return res.status(500).json({ error: 'webhook_processing_failed' });
  }
});

module.exports = router;
module.exports.handleSync = handleSync;

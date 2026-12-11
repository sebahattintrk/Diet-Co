// backend/src/routes/notifications.js
// Push bildirimleri. /api/notifications altında, requireAuth ile korunur (cron uç noktası hariç).
//
//  POST   /register-token   { token, platform, deviceName?, appVersion? }  → cihaz token'ını kaydet / güncelle
//  DELETE /register-token   { token }                                      → çıkışta token'ı bu hesaptan kaldır
//  POST   /test                                                            → kendi cihazlarına test bildirimi (Expo yanıtıyla)
//  GET    /status                                                          → token / tercih / zamanlayıcı durumu
//  PUT    /preferences      { enabled }                                    → bildirimleri aç / kapat
//  GET    /schedule[/:userId]                                              → bugünün kalan bildirimleri (yerel planlama yedeği)
//  POST   /cron             (X-Cron-Secret, oturumsuz)                     → harici cron ile zamanlayıcı adımı

const express = require('express');
const crypto = require('crypto');
const db = require('../db');
const { rateLimit } = require('../middleware/auth');
const { isExpoPushToken, sendToUser, checkPushReceipts } = require('../services/push');
const { computeTodayNotifications, upcomingOnly, guardedTick, schedulerStatus } = require('../services/notificationScheduler');
const { getIstanbulClock } = require('../utils/time');

const router = express.Router();
const testLimiter = rateLimit({ windowMs: 10 * 60 * 1000, max: 5, keyPrefix: 'push-test' });

function lang(req) {
  const raw = req.body?.language || req.query?.lang || req.headers['accept-language'] || 'tr';
  return String(raw).toLowerCase().startsWith('en') ? 'en' : 'tr';
}

router.post('/register-token', async (req, res, next) => {
  try {
    const token = String(req.body?.token || '').trim();
    if (!isExpoPushToken(token)) {
      return res.status(400).json({ error: 'Geçersiz push token.', code: 'INVALID_PUSH_TOKEN' });
    }
    const platform = ['ios', 'android'].includes(req.body?.platform) ? req.body.platform : null;
    const deviceName = req.body?.deviceName ? String(req.body.deviceName).slice(0, 120) : null;
    const appVersion = req.body?.appVersion ? String(req.body.appVersion).slice(0, 40) : null;

    // Aynı cihaz başka hesapla açıldıysa token yeni hesaba geçer; pasif token yeniden etkinleşir
    await db.query(
      `INSERT INTO push_tokens (user_id, token, platform, device_name, app_version)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (token) DO UPDATE
         SET user_id = EXCLUDED.user_id,
             platform = COALESCE(EXCLUDED.platform, push_tokens.platform),
             device_name = COALESCE(EXCLUDED.device_name, push_tokens.device_name),
             app_version = COALESCE(EXCLUDED.app_version, push_tokens.app_version),
             disabled_at = NULL,
             last_error = NULL,
             updated_at = NOW()`,
      [req.user.id, token, platform, deviceName, appVersion]
    );
    const active = await db.query('SELECT COUNT(*)::int AS n FROM push_tokens WHERE user_id = $1 AND disabled_at IS NULL', [req.user.id]);
    return res.json({ ok: true, activeTokens: active.rows[0].n });
  } catch (err) {
    next(err);
  }
});

router.delete('/register-token', async (req, res, next) => {
  try {
    const token = String(req.body?.token || '').trim();
    if (!token) return res.status(400).json({ error: 'token gerekli', code: 'TOKEN_REQUIRED' });
    await db.query('DELETE FROM push_tokens WHERE token = $1 AND user_id = $2', [token, req.user.id]);
    return res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.post('/test', testLimiter, async (req, res, next) => {
  try {
    const en = lang(req) === 'en';
    const results = await sendToUser(req.user.id, {
      title: en ? 'DietCo notifications are on ✅' : 'DietCo bildirimleri açık ✅',
      body: en ? 'This is a test notification. Your reminders will arrive like this.' : 'Bu bir test bildirimidir. Hatırlatmaların bu şekilde gelecek.',
      data: { type: 'test' },
    });
    if (!results.length) {
      return res.status(404).json({
        ok: false,
        code: 'NO_PUSH_TOKEN',
        error: en
          ? 'No device is registered for notifications. Allow notifications and reopen the app.'
          : 'Bildirim için kayıtlı cihaz yok. Bildirim iznini verip uygulamayı yeniden aç.',
      });
    }
    const ok = results.some((r) => r.ok);
    const firstError = results.find((r) => !r.ok);
    return res.status(ok ? 200 : 502).json({
      ok,
      sent: results.filter((r) => r.ok).length,
      results: results.map((r) => ({ ok: r.ok, error: r.error || null, message: r.message || null })),
      code: ok ? undefined : firstError?.error || 'PUSH_FAILED',
      error: ok ? undefined : firstError?.message || firstError?.error,
    });
  } catch (err) {
    next(err);
  }
});

router.get('/status', async (req, res, next) => {
  try {
    const [u, t] = await Promise.all([
      db.query('SELECT notifications_enabled FROM users WHERE id = $1', [req.user.id]),
      db.query(
        `SELECT platform, last_success_at, last_error, disabled_at IS NULL AS active, updated_at
           FROM push_tokens WHERE user_id = $1 ORDER BY updated_at DESC`,
        [req.user.id]
      ),
    ]);
    return res.json({
      enabled: u.rows[0]?.notifications_enabled !== false,
      devices: t.rows,
      scheduler: schedulerStatus(),
    });
  } catch (err) {
    next(err);
  }
});

router.put('/preferences', async (req, res, next) => {
  try {
    const enabled = req.body?.enabled !== false;
    await db.query('UPDATE users SET notifications_enabled = $2, updated_at = NOW() WHERE id = $1', [req.user.id, enabled]);
    return res.json({ ok: true, enabled });
  } catch (err) {
    next(err);
  }
});

// Push kullanılamadığında (simülatör, izin yok) cihazda yerel planlama yedeği
async function scheduleHandler(req, res, next) {
  try {
    const userId = req.user.id;
    if (req.params.userId && Number(req.params.userId) !== Number(userId)) {
      return res.status(403).json({ error: 'forbidden', code: 'FORBIDDEN' });
    }
    const userR = await db.query('SELECT * FROM users WHERE id = $1', [userId]);
    const user = userR.rows[0];
    if (!user) return res.status(404).json({ error: 'user_not_found' });
    const clock = getIstanbulClock();
    const items = user.notifications_enabled === false ? [] : upcomingOnly(await computeTodayNotifications(user), clock);
    return res.json({ date: clock.date, timeZone: 'Europe/Istanbul', items });
  } catch (err) {
    next(err);
  }
}
router.get('/schedule', scheduleHandler);
router.get('/schedule/:userId', scheduleHandler);

// ---- Harici cron (oturumsuz, gizli anahtarla) ----
const cronRouter = express.Router();
function safeEqual(a, b) {
  const ba = Buffer.from(String(a || ''));
  const bb = Buffer.from(String(b || ''));
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}
cronRouter.post('/cron', async (req, res) => {
  const secret = process.env.CRON_SECRET;
  if (!secret) return res.status(503).json({ error: 'cron_not_configured' });
  const provided = req.headers['x-cron-secret'] || String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!safeEqual(provided, secret)) return res.status(401).json({ error: 'unauthorized' });
  const stats = await guardedTick();
  const receipts = await checkPushReceipts().catch((e) => {
    console.error('Push receipt kontrolü hatası:', e.message);
    return null;
  });
  return res.json({ ok: true, stats, receipts });
});

module.exports = router;
module.exports.cronRouter = cronRouter;

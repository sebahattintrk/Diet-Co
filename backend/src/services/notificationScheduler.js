// backend/src/services/notificationScheduler.js
// Sunucu taraflı bildirim zamanlayıcısı (Europe/Istanbul).
//
// Her dakika çalışır; bir kural saatine (RULE_TIMES) ulaşıldığında, aktif push token'ı olan ve
// bildirimleri açık kullanıcılar için günün kurallarını hesaplar, vakti gelenleri gönderir.
// push_deliveries (user_id, local_date, tag) benzersizliği sayesinde her bildirim günde en fazla
// bir kez gider — zamanlayıcı birden çok kez tetiklense (harici cron + iç zamanlayıcı) bile.
//
// Render ücretsiz planında servis 15 dk istek almayınca UYUR ve setInterval durur. Bu durumda
// POST /api/notifications/cron (X-Cron-Secret) uç noktasını harici bir cron (Render Cron Job,
// cron-job.org) ile her 5 dakikada bir çağırın; kaçırılan bildirimler DUE_WINDOW içinde telafi edilir.

const db = require('../db');
const { buildDailyNotifications, RULE_TIMES } = require('./notificationRules');
const { computeStreak } = require('./streak');
const { loadDailySeries, toLegacyRows } = require('./dailySeries');
const { sendPush, checkPushReceipts } = require('./push');
const { getIstanbulClock, ACTIVE_DATE_SQL } = require('../utils/time');

const TICK_MS = 60 * 1000;
const RECEIPT_EVERY_MS = 15 * 60 * 1000;
// Vakti geçmiş bir bildirim en fazla bu kadar dakika sonra gönderilir (uyuyan sunucu / gecikmeli cron)
const DUE_WINDOW_MIN = Number(process.env.PUSH_DUE_WINDOW_MIN) || 25;
const SLOTS = ['breakfast', 'lunch', 'dinner', 'snack'];

const RULE_MINUTES = RULE_TIMES.map(([h, m]) => h * 60 + m);

function sumCompletedFromPlan(plan) {
  let cal = 0;
  let pro = 0;
  for (const slot of SLOTS) {
    if (!plan[`${slot}_done`]) continue;
    const snap = plan[`${slot}_snapshot`];
    if (snap && typeof snap === 'object') {
      cal += Number(snap.calories || 0);
      pro += Number(snap.protein_g || 0);
    }
  }
  return { calories: cal, protein: pro };
}

/** Kullanıcının bugünkü (Istanbul) bildirim listesi: [{hour, minute, tag, title, body}] */
async function computeTodayNotifications(user) {
  const userId = user.id;
  const [todayLogR, series, planR] = await Promise.all([
    db.query(`SELECT * FROM daily_logs WHERE user_id = $1 AND log_date = ${ACTIVE_DATE_SQL}`, [userId]),
    loadDailySeries(db, userId, 7),
    db.query(
      `SELECT breakfast_done, lunch_done, dinner_done, snack_done,
              breakfast_snapshot, lunch_snapshot, dinner_snapshot, snack_snapshot
         FROM meal_plans WHERE user_id = $1 AND plan_date = ${ACTIVE_DATE_SQL}`,
      [userId]
    ),
  ]);
  const plan = planR.rows[0] || null;
  // Bugün yenen: AI Koç / hızlı öğün kayıtları (food_logs) ile plan tikleri, hangisi büyükse
  // (önceden yalnızca plan tikleri sayılıyordu; öğün kaydeden kullanıcıya da "protein eksik" gidiyordu)
  const fromPlan = plan ? sumCompletedFromPlan(plan) : { calories: 0, protein: 0 };
  const today = series[series.length - 1] || {};
  const eaten = {
    calories: Math.max(fromPlan.calories, Number(today.calories) || 0),
    protein: Math.max(fromPlan.protein, Number(today.protein) || 0),
  };
  const streak = await computeStreak(db, userId);
  const last7 = toLegacyRows(series, user);
  return buildDailyNotifications({ user, last7, todayLog: todayLogR.rows[0] || null, plan, eaten, streak });
}

/** Istanbul saatine göre henüz zamanı gelmemiş bildirimler (cihazda yerel planlama yedeği için) */
function upcomingOnly(items, clock = getIstanbulClock()) {
  return items.filter((i) => i.hour * 60 + i.minute > clock.minutesOfDay);
}

function dueItems(items, clock) {
  return items.filter((i) => {
    const t = i.hour * 60 + i.minute;
    return t <= clock.minutesOfDay && clock.minutesOfDay - t < DUE_WINDOW_MIN;
  });
}

/**
 * Tek zamanlayıcı adımı. now parametresi testler için.
 * Dönüş: { considered, sent, failed, skipped }
 */
async function runPushTick(now = new Date()) {
  const clock = getIstanbulClock(now);
  const stats = { considered: 0, sent: 0, failed: 0, skipped: false, at: `${clock.date} ${clock.hour}:${String(clock.minute).padStart(2, '0')}` };

  // Pencerede hiçbir kural saati yoksa kullanıcı verisini hesaplamaya gerek yok
  const anyDue = RULE_MINUTES.some((t) => t <= clock.minutesOfDay && clock.minutesOfDay - t < DUE_WINDOW_MIN);
  if (!anyDue) {
    stats.skipped = true;
    return stats;
  }

  const users = await db.query(
    `SELECT u.* FROM users u
      WHERE u.notifications_enabled IS NOT FALSE
        AND EXISTS (SELECT 1 FROM push_tokens t WHERE t.user_id = u.id AND t.disabled_at IS NULL)`
  );

  for (const user of users.rows) {
    stats.considered++;
    let items;
    try {
      items = dueItems(await computeTodayNotifications(user), clock);
    } catch (err) {
      console.error(`Bildirim kuralları hesaplanamadı (kullanıcı ${user.id}):`, err.message);
      continue;
    }
    if (!items.length) continue;

    const tokensR = await db.query('SELECT token FROM push_tokens WHERE user_id = $1 AND disabled_at IS NULL', [user.id]);
    for (const item of items) {
      // Önce teslim kaydı (en fazla bir kez); başka bir tetikleme aynı bildirimi göndermez
      const claim = await db.query(
        `INSERT INTO push_deliveries (user_id, local_date, tag) VALUES ($1, $2::date, $3)
         ON CONFLICT (user_id, local_date, tag) DO NOTHING RETURNING id`,
        [user.id, clock.date, item.tag]
      );
      if (!claim.rows.length) continue;
      const results = await sendPush(
        tokensR.rows.map((t) => ({
          to: t.token,
          title: item.title,
          body: item.body,
          data: { tag: item.tag, type: 'daily_rule' },
          userId: user.id,
        }))
      );
      const okCount = results.filter((r) => r.ok).length;
      stats.sent += okCount;
      stats.failed += results.length - okCount;
      if (!okCount) {
        // Hiçbir cihaza gidemediyse kaydı geri al: sonraki adımda (pencere içinde) yeniden denenir
        await db.query('DELETE FROM push_deliveries WHERE id = $1', [claim.rows[0].id]).catch(() => {});
      }
    }
  }
  if (stats.sent || stats.failed) {
    console.log(`🔔 Push zamanlayıcı ${stats.at}: ${stats.sent} gönderildi, ${stats.failed} başarısız (${stats.considered} kullanıcı).`);
  }
  return stats;
}

let tickTimer = null;
let receiptTimer = null;
let running = false;
let lastTickAt = null;
let lastTickStats = null;

async function guardedTick() {
  if (running) return lastTickStats;
  running = true;
  try {
    lastTickStats = await runPushTick();
    lastTickAt = new Date().toISOString();
    return lastTickStats;
  } catch (err) {
    console.error('🔥 Push zamanlayıcı hatası:', err.message);
    return null;
  } finally {
    running = false;
  }
}

function startPushScheduler() {
  if (String(process.env.PUSH_SCHEDULER || '').toLowerCase() === 'off') {
    console.log('🔕 Push zamanlayıcı kapalı (PUSH_SCHEDULER=off).');
    return;
  }
  if (tickTimer) return;
  tickTimer = setInterval(guardedTick, TICK_MS);
  receiptTimer = setInterval(() => {
    checkPushReceipts().catch((e) => console.error('Push receipt kontrolü hatası:', e.message));
  }, RECEIPT_EVERY_MS);
  // İlk adım açılışta (uyanınca kaçırılan bildirimler telafi edilsin)
  setTimeout(guardedTick, 5000).unref?.();
  console.log(`🔔 Push zamanlayıcı başladı (Europe/Istanbul, her dakika; telafi penceresi ${DUE_WINDOW_MIN} dk).`);
}

function stopPushScheduler() {
  if (tickTimer) clearInterval(tickTimer);
  if (receiptTimer) clearInterval(receiptTimer);
  tickTimer = null;
  receiptTimer = null;
}

function schedulerStatus() {
  return { running: Boolean(tickTimer), lastTickAt, lastTickStats };
}

module.exports = {
  computeTodayNotifications,
  upcomingOnly,
  runPushTick,
  guardedTick,
  startPushScheduler,
  stopPushScheduler,
  schedulerStatus,
  DUE_WINDOW_MIN,
};

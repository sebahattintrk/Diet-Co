// backend/src/services/push.js
// Expo Push API istemcisi (https://docs.expo.dev/push-notifications/sending-notifications/).
//  - Mesajlar 100'lük parçalar hâlinde gönderilir.
//  - Her "ticket" kaydedilir; ~15 dk sonra receipt ile APNs/FCM teslim sonucu kontrol edilir.
//  - DeviceNotRegistered → token pasifleştirilir (uygulama silinmiş / izin kapatılmış).
//  - InvalidCredentials → APNs anahtarı / FCM kimliği Expo'ya yüklenmemiş: hiçbir iOS bildirimi
//    teslim edilemez; bu durum yüksek sesle loglanır (eskiden sessizce yutuluyordu).

const db = require('../db');

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
const EXPO_RECEIPTS_URL = 'https://exp.host/--/api/v2/push/getReceipts';
const CHUNK_SIZE = 100;
const RECEIPT_CHUNK_SIZE = 300;
const REQUEST_TIMEOUT_MS = 15000;

const EXPO_TOKEN_RE = /^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_\-]+\]$/;

function isExpoPushToken(token) {
  return EXPO_TOKEN_RE.test(String(token || '').trim());
}

function expoHeaders() {
  const h = {
    Accept: 'application/json',
    'Accept-Encoding': 'gzip, deflate',
    'Content-Type': 'application/json',
  };
  // Expo hesabında "Enhanced push security" açıksa zorunlu
  if (process.env.EXPO_ACCESS_TOKEN) h.Authorization = `Bearer ${process.env.EXPO_ACCESS_TOKEN}`;
  return h;
}

async function postJson(url, body) {
  const res = await fetch(url, {
    method: 'POST',
    headers: expoHeaders(),
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch (_) {}
  if (!res.ok) {
    const err = new Error(`EXPO_PUSH_HTTP_${res.status}: ${text.slice(0, 300)}`);
    err.status = res.status;
    err.body = json;
    throw err;
  }
  return json || {};
}

function chunk(arr, size) {
  const out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

async function disableToken(token, reason) {
  await db
    .query('UPDATE push_tokens SET disabled_at = NOW(), last_error = $2, updated_at = NOW() WHERE token = $1', [token, reason])
    .catch((e) => console.error('Push token pasifleştirilemedi:', e.message));
}

function logCredentialProblem(code, message) {
  console.error(
    `🚨 Expo Push ${code}: ${message || ''} → iOS için APNs anahtarı (veya Android için FCM) Expo projesine ` +
      'yüklenmemiş/geçersiz. "eas credentials" ile Push Notifications anahtarını ekleyin. Bu düzelmeden hiçbir bildirim teslim edilmez.'
  );
}

/**
 * messages: [{ to, title, body, data?, userId? }]
 * Dönüş: [{ token, ok, ticketId?, error?, message? }]
 */
async function sendPush(messages) {
  const results = [];
  const valid = [];
  for (const m of messages) {
    if (!isExpoPushToken(m.to)) {
      results.push({ token: m.to, ok: false, error: 'InvalidToken' });
      continue;
    }
    valid.push(m);
  }

  for (const part of chunk(valid, CHUNK_SIZE)) {
    const payload = part.map((m) => ({
      to: m.to,
      title: m.title,
      body: m.body,
      data: m.data || {},
      sound: 'default',
      priority: 'high',
      channelId: 'default',
    }));

    let response;
    try {
      response = await postJson(EXPO_PUSH_URL, payload);
    } catch (err) {
      console.error('🔥 Expo Push isteği başarısız:', err.message);
      for (const m of part) results.push({ token: m.to, ok: false, error: 'RequestFailed', message: err.message });
      continue;
    }

    if (Array.isArray(response.errors) && response.errors.length) {
      // İstek düzeyi hata (ör. PUSH_TOO_MANY_EXPERIENCE_IDS, yetkisiz erişim token'ı)
      console.error('🔥 Expo Push istek hatası:', JSON.stringify(response.errors).slice(0, 500));
    }

    const tickets = Array.isArray(response.data) ? response.data : [];
    for (let i = 0; i < part.length; i++) {
      const m = part[i];
      const t = tickets[i];
      if (!t) {
        results.push({ token: m.to, ok: false, error: 'NoTicket' });
        continue;
      }
      if (t.status === 'ok') {
        results.push({ token: m.to, ok: true, ticketId: t.id });
        await db
          .query(
            `INSERT INTO push_receipts (ticket_id, token, user_id) VALUES ($1, $2, $3) ON CONFLICT (ticket_id) DO NOTHING`,
            [t.id, m.to, m.userId || null]
          )
          .catch(() => {});
        await db
          .query('UPDATE push_tokens SET last_success_at = NOW(), last_error = NULL WHERE token = $1', [m.to])
          .catch(() => {});
        continue;
      }
      const code = t.details?.error || 'UnknownError';
      results.push({ token: m.to, ok: false, error: code, message: t.message });
      if (code === 'DeviceNotRegistered') {
        await disableToken(m.to, code);
      } else if (code === 'InvalidCredentials') {
        logCredentialProblem(code, t.message);
        await db.query('UPDATE push_tokens SET last_error = $2 WHERE token = $1', [m.to, code]).catch(() => {});
      } else {
        console.error(`⚠️ Expo Push ticket hatası (${code}):`, t.message);
        await db.query('UPDATE push_tokens SET last_error = $2 WHERE token = $1', [m.to, code]).catch(() => {});
      }
    }
  }
  return results;
}

/** Bekleyen ticket'ların teslim sonuçlarını (receipt) kontrol eder. */
async function checkPushReceipts() {
  const pending = await db.query(
    `SELECT ticket_id, token FROM push_receipts
      WHERE checked_at IS NULL AND created_at < NOW() - INTERVAL '15 minutes'
      ORDER BY created_at LIMIT 1000`
  );
  let errors = 0;
  for (const part of chunk(pending.rows, RECEIPT_CHUNK_SIZE)) {
    let response;
    try {
      response = await postJson(EXPO_RECEIPTS_URL, { ids: part.map((r) => r.ticket_id) });
    } catch (err) {
      console.error('🔥 Expo receipt isteği başarısız:', err.message);
      continue;
    }
    const receipts = response.data || {};
    for (const row of part) {
      const rc = receipts[row.ticket_id];
      if (rc && rc.status === 'error') {
        errors++;
        const code = rc.details?.error || 'UnknownError';
        if (code === 'DeviceNotRegistered') await disableToken(row.token, code);
        else if (code === 'InvalidCredentials') logCredentialProblem(code, rc.message);
        else console.error(`⚠️ Push teslim hatası (${code}):`, rc.message);
        await db.query('UPDATE push_tokens SET last_error = $2 WHERE token = $1', [row.token, code]).catch(() => {});
      }
    }
    await db.query('UPDATE push_receipts SET checked_at = NOW() WHERE ticket_id = ANY($1::text[])', [
      part.map((r) => r.ticket_id),
    ]);
  }
  await db.query(`DELETE FROM push_receipts WHERE created_at < NOW() - INTERVAL '3 days'`).catch(() => {});
  return { checked: pending.rows.length, errors };
}

/** Kullanıcının aktif cihazlarına bildirim gönderir. */
async function sendToUser(userId, { title, body, data }) {
  const r = await db.query('SELECT token FROM push_tokens WHERE user_id = $1 AND disabled_at IS NULL', [userId]);
  if (!r.rows.length) return [];
  return sendPush(r.rows.map((row) => ({ to: row.token, title, body, data, userId })));
}

module.exports = { sendPush, sendToUser, checkPushReceipts, isExpoPushToken, EXPO_PUSH_URL, EXPO_RECEIPTS_URL };

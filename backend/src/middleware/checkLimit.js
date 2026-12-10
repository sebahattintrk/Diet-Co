// backend/src/middleware/checkLimit.js
// AI Koç kota kontrolü — tek ve atomik kaynak: ai_usage (günlük) + ai_turns (sohbet başı tur).
//
// Kurallar (PLAN_LIMITS, services/subscription.js):
//   Free: günde 3 sohbet · Plus: günde 15 sohbet · Pro: günde 30 sohbet
//   Her sohbette en fazla 10 kullanıcı mesajı (tur).
// Gün, Europe/Istanbul 03:00'te sıfırlanır.
//
// AI_DAILY_LIMIT_MODE:
//   'chat'    (varsayılan) → günlük limit yeni başlatılan SOHBET sayısını sayar.
//   'message'              → günlük limit gönderilen her MESAJI sayar.
//
// Rezervasyon atomiktir (kullanıcı başına pg_advisory_xact_lock). AI yanıtı başarısız olursa
// chat route'u refundAiReservation() ile hakkı iade eder.

const crypto = require('crypto');
const db = require('../db');
const { effectiveTierWithLazyResync, limitsForTier } = require('../services/subscription');
const { getActiveDateString, getNextResetIso } = require('../utils/time');

const MODE = String(process.env.AI_DAILY_LIMIT_MODE || 'chat').toLowerCase() === 'message' ? 'message' : 'chat';
const ADVISORY_NAMESPACE = 734512; // ai kota kilitleri için sabit ad alanı

function sanitizeSessionId(raw) {
  const s = String(raw || '').trim();
  if (/^[A-Za-z0-9_\-:.]{4,80}$/.test(s)) return s;
  return null;
}

function limitPayload(tier, dailyLimit, lang) {
  const en = lang === 'en';
  if (tier === 'free') {
    return {
      error: en
        ? `You've used today's ${dailyLimit} free AI Coach chats. Upgrade to Plus (15/day) or Pro (30/day). Resets at 03:00 (Istanbul).`
        : `Bugünkü ${dailyLimit} ücretsiz AI Koç sohbet hakkını doldurdun. Günde 15 sohbet için Plus, 30 sohbet için Pro'ya geçebilirsin. Hakların gece 03:00'te yenilenir.`,
      code: 'DAILY_LIMIT_REACHED',
      isPro: false,
      isPaid: false,
    };
  }
  if (tier === 'plus') {
    return {
      error: en
        ? `You've used today's ${dailyLimit} DietCo Plus chats. Pro gives you 30 chats per day. Resets at 03:00 (Istanbul).`
        : `Bugünkü ${dailyLimit} DietCo Plus sohbet hakkını doldurdun. Günde 30 sohbet için Pro'ya geçebilirsin. Hakların gece 03:00'te yenilenir.`,
      code: 'PLUS_LIMIT_REACHED',
      isPro: false,
      isPaid: true,
    };
  }
  return {
    error: en
      ? `You've used today's ${dailyLimit} DietCo Pro chats. Your quota resets at 03:00 (Istanbul).`
      : `Bugünkü ${dailyLimit} DietCo Pro sohbet hakkını doldurdun. Hakların gece 03:00'te yenilenir.`,
    code: 'PRO_LIMIT_REACHED',
    isPro: true,
    isPaid: true,
  };
}

function resolveLang(req) {
  const raw = req.body?.language || req.query?.lang || req.headers['accept-language'] || 'tr';
  return String(raw).toLowerCase().startsWith('en') ? 'en' : 'tr';
}

async function reserve({ userId, sessionId, dailyLimit, maxTurns }) {
  const usageDate = getActiveDateString();
  return db.withTransaction(async (client) => {
    await client.query('SELECT pg_advisory_xact_lock($1, $2)', [ADVISORY_NAMESPACE, userId]);

    const turnRes = await client.query(
      `SELECT id, turn_count, (last_charged_date IS NOT DISTINCT FROM $3::date) AS charged_today
         FROM ai_turns WHERE user_id = $1 AND session_id = $2`,
      [userId, sessionId, usageDate]
    );
    const existing = turnRes.rows[0] || null;
    const currentTurns = existing ? Number(existing.turn_count) : 0;

    if (currentTurns >= maxTurns) {
      return { blocked: 'turns', turnCount: currentTurns };
    }

    const chargeDaily = MODE === 'message' || !existing || !existing.charged_today;

    const usageRes = await client.query(
      'SELECT chats_started, messages_sent FROM ai_usage WHERE user_id = $1 AND usage_date = $2::date',
      [userId, usageDate]
    );
    const usage = usageRes.rows[0] || { chats_started: 0, messages_sent: 0 };
    const usedToday = MODE === 'message' ? Number(usage.messages_sent) : Number(usage.chats_started);

    if (chargeDaily && usedToday >= dailyLimit) {
      return { blocked: 'daily', usedToday };
    }

    await client.query(
      `INSERT INTO ai_usage (user_id, usage_date, chats_started, messages_sent, updated_at)
       VALUES ($1, $2::date, $3, 1, NOW())
       ON CONFLICT (user_id, usage_date) DO UPDATE
         SET chats_started = ai_usage.chats_started + EXCLUDED.chats_started,
             messages_sent = ai_usage.messages_sent + 1,
             updated_at    = NOW()`,
      [userId, usageDate, MODE === 'chat' && chargeDaily ? 1 : 0]
    );

    if (existing) {
      await client.query(
        `UPDATE ai_turns
            SET turn_count = turn_count + 1,
                last_charged_date = CASE WHEN $2 THEN $3::date ELSE last_charged_date END,
                updated_at = NOW()
          WHERE id = $1`,
        [existing.id, chargeDaily, usageDate]
      );
    } else {
      await client.query(
        `INSERT INTO ai_turns (user_id, session_id, turn_count, last_charged_date)
         VALUES ($1, $2, 1, $3::date)`,
        [userId, sessionId, usageDate]
      );
    }

    return {
      blocked: null,
      usageDate,
      chargedDaily: chargeDaily,
      isNewSession: !existing,
      turnCount: currentTurns + 1,
      usedTodayAfter: chargeDaily ? usedToday + 1 : usedToday,
    };
  });
}

// AI başarısız olduğunda hakkı iade eder (idempotent).
async function refundAiReservation(reservation) {
  if (!reservation || reservation.refunded) return;
  reservation.refunded = true;
  const { userId, sessionId, usageDate, chargedDaily, isNewSession } = reservation;
  try {
    await db.withTransaction(async (client) => {
      await client.query('SELECT pg_advisory_xact_lock($1, $2)', [ADVISORY_NAMESPACE, userId]);
      await client.query(
        `UPDATE ai_usage
            SET chats_started = GREATEST(0, chats_started - $3),
                messages_sent = GREATEST(0, messages_sent - 1),
                updated_at = NOW()
          WHERE user_id = $1 AND usage_date = $2::date`,
        [userId, usageDate, MODE === 'chat' && chargedDaily ? 1 : 0]
      );
      if (isNewSession) {
        await client.query(
          'DELETE FROM ai_turns WHERE user_id = $1 AND session_id = $2 AND turn_count <= 1',
          [userId, sessionId]
        );
      }
      await client.query(
        `UPDATE ai_turns
            SET turn_count = GREATEST(0, turn_count - 1),
                last_charged_date = CASE WHEN $3 THEN NULL ELSE last_charged_date END,
                updated_at = NOW()
          WHERE user_id = $1 AND session_id = $2`,
        [userId, sessionId, Boolean(chargedDaily && !isNewSession)]
      );
    });
  } catch (err) {
    console.error('AI hak iadesi başarısız:', err.message);
  }
}

module.exports = async function checkLimit(req, res, next) {
  const userId = Number(req.user?.id);
  const lang = resolveLang(req);
  if (!userId) {
    return res.status(401).json({ error: 'Oturum gerekli.', code: 'AUTH_REQUIRED' });
  }

  try {
    const userRes = await db.query('SELECT * FROM users WHERE id = $1', [userId]);
    const user = userRes.rows[0];
    if (!user) return res.status(404).json({ error: 'Kullanıcı bulunamadı.', code: 'USER_NOT_FOUND' });

    const tier = await effectiveTierWithLazyResync(user);
    const { dailyChatLimit, maxTurnsPerChat } = limitsForTier(tier);

    const providedSession = sanitizeSessionId(req.body?.sessionId);
    const sessionId = providedSession || `oneshot-${crypto.randomUUID()}`;

    const r = await reserve({ userId, sessionId, dailyLimit: dailyChatLimit, maxTurns: maxTurnsPerChat });

    if (r.blocked === 'turns') {
      return res.status(429).json({
        error:
          lang === 'en'
            ? `This chat reached its ${maxTurnsPerChat}-message limit. Start a new chat to continue.`
            : `Bu sohbet ${maxTurnsPerChat} konuşma sınırına ulaştı. Devam etmek için yeni bir sohbet başlat.`,
        code: 'CHAT_TURN_LIMIT_REACHED',
        tier,
        maxTurnsPerChat,
        turnCount: r.turnCount,
      });
    }
    if (r.blocked === 'daily') {
      return res.status(429).json({
        ...limitPayload(tier, dailyChatLimit, lang),
        tier,
        dailyLimit: dailyChatLimit,
        remainingQuestions: 0,
        remainingChats: 0,
        resetsAt: getNextResetIso(),
      });
    }

    req.dbUser = user;
    req.userTier = tier;
    req.userIsPaid = tier === 'plus' || tier === 'pro';
    req.userIsPro = tier === 'pro';
    req.dailyLimit = dailyChatLimit;
    req.maxTurnsPerChat = maxTurnsPerChat;
    req.aiReservation = { ...r, userId, sessionId, mode: MODE };
    req.remainingQuestions = Math.max(0, dailyChatLimit - r.usedTodayAfter);
    return next();
  } catch (error) {
    // Kota sistemi çalışmıyorsa ücretsiz kullanım açılmaz (fail-closed)
    console.error('🚨 [checkLimit Hatası]:', error.message || error);
    return res.status(503).json({
      error:
        lang === 'en'
          ? 'AI Coach is temporarily unavailable. Please try again shortly.'
          : 'AI Koç şu an geçici olarak kullanılamıyor. Lütfen birazdan tekrar dene.',
      code: 'QUOTA_SERVICE_UNAVAILABLE',
    });
  }
};

module.exports.refundAiReservation = refundAiReservation;
module.exports.sanitizeSessionId = sanitizeSessionId;
module.exports.AI_LIMIT_MODE = MODE;

// backend/src/middleware/checkLimit.js
// AI Koç kota kontrolü — tek ve atomik kaynak: ai_usage (günlük mesaj sayacı) + ai_turns (sohbet başı tur).
//
// Kurallar (PLAN_LIMITS, services/subscription.js):
//   Free: günde 3 mesaj · Plus: günde 15 mesaj · Pro: günde 30 mesaj
//   Her sohbette en fazla 10 kullanıcı mesajı (tur).
//
// Günlük kota, o gün TÜM sohbetlerde gönderilen toplam kullanıcı mesajıdır (sohbet sayısı değil).
// Sayaç ai_usage.messages_sent'tir: sohbet geçmişi silinse de azalmaz (sohbetler cihazda tutulur,
// bu tabloya yalnızca hesap silinince dokunulur). Satır anahtarı Istanbul takvim günüdür →
// sayaç her gün 00:00'da (Europe/Istanbul) kendiliğinden sıfırlanır.
//
// Rezervasyon atomiktir (kullanıcı başına pg_advisory_xact_lock). AI yanıtı başarısız olursa
// chat route'u refundAiReservation() ile hakkı iade eder.

const crypto = require('crypto');
const db = require('../db');
const { effectiveTierWithLazyResync, limitsForTier } = require('../services/subscription');
const { APP_TIME_ZONE, getAiQuotaDateString, getNextAiQuotaResetIso } = require('../utils/time');

const ADVISORY_NAMESPACE = 734512; // ai kota kilitleri için sabit ad alanı
const UPGRADE_TARGET = { free: 'plus', plus: 'pro', pro: null };

function sanitizeSessionId(raw) {
  const s = String(raw || '').trim();
  if (/^[A-Za-z0-9_\-:.]{4,80}$/.test(s)) return s;
  return null;
}

function dailyLimitMessage(tier, dailyLimit, lang) {
  const en = lang === 'en';
  if (tier === 'free') {
    return en
      ? `You've used all ${dailyLimit} free AI Coach messages for today. Upgrade to Plus (15/day) or Pro (30/day). Your messages renew at midnight (Istanbul time).`
      : `Bugünkü ${dailyLimit} ücretsiz AI Koç mesaj hakkını kullandın. Günde 15 mesaj için Plus, 30 mesaj için Pro'ya geçebilirsin. Hakların gece 00:00'da yenilenir.`;
  }
  if (tier === 'plus') {
    return en
      ? `You've used all ${dailyLimit} DietCo Plus messages for today. Pro gives you 30 messages per day. Your messages renew at midnight (Istanbul time).`
      : `Bugünkü ${dailyLimit} DietCo Plus mesaj hakkını kullandın. Günde 30 mesaj için Pro'ya geçebilirsin. Hakların gece 00:00'da yenilenir.`;
  }
  return en
    ? `You've used all ${dailyLimit} DietCo Pro messages for today. Your messages renew at midnight (Istanbul time).`
    : `Bugünkü ${dailyLimit} DietCo Pro mesaj hakkını kullandın. Hakların gece 00:00'da yenilenir.`;
}

// Eski uygulama sürümleri için katmana özel kod (yeni istemciler `code` alanını kullanır)
const LEGACY_LIMIT_CODE = { free: 'DAILY_LIMIT_REACHED', plus: 'PLUS_LIMIT_REACHED', pro: 'PRO_LIMIT_REACHED' };

function quotaSnapshot({ tier, dailyLimit, maxTurnsPerChat, usedToday, usageDate }) {
  const used = Math.max(0, Number(usedToday) || 0);
  const remaining = Math.max(0, dailyLimit - used);
  return {
    tier,
    dailyLimit,
    maxTurnsPerChat,
    usedToday: Math.min(used, dailyLimit),
    remaining,
    date: usageDate,
    resetsAt: getNextAiQuotaResetIso(),
    timeZone: APP_TIME_ZONE,
    upgradeTier: UPGRADE_TARGET[tier] || null,
  };
}

function resolveLang(req) {
  const raw = req.body?.language || req.query?.lang || req.headers['accept-language'] || 'tr';
  return String(raw).toLowerCase().startsWith('en') ? 'en' : 'tr';
}

async function reserve({ userId, sessionId, dailyLimit, maxTurns }) {
  const usageDate = getAiQuotaDateString();
  return db.withTransaction(async (client) => {
    await client.query('SELECT pg_advisory_xact_lock($1, $2)', [ADVISORY_NAMESPACE, userId]);

    // 1) Günlük toplam mesaj kotası (tüm sohbetler)
    const usageRes = await client.query(
      'SELECT messages_sent FROM ai_usage WHERE user_id = $1 AND usage_date = $2::date',
      [userId, usageDate]
    );
    const usedToday = Number(usageRes.rows[0]?.messages_sent || 0);
    if (usedToday >= dailyLimit) {
      return { blocked: 'daily', usedToday, usageDate };
    }

    // 2) Sohbet başına tur sınırı
    const turnRes = await client.query(
      'SELECT id, turn_count FROM ai_turns WHERE user_id = $1 AND session_id = $2',
      [userId, sessionId]
    );
    const existing = turnRes.rows[0] || null;
    const currentTurns = existing ? Number(existing.turn_count) : 0;
    if (currentTurns >= maxTurns) {
      return { blocked: 'turns', turnCount: currentTurns, usedToday, usageDate };
    }

    // 3) Rezervasyon: her kullanıcı mesajı günlük kotadan 1 düşer
    await client.query(
      `INSERT INTO ai_usage (user_id, usage_date, chats_started, messages_sent, updated_at)
       VALUES ($1, $2::date, $3, 1, NOW())
       ON CONFLICT (user_id, usage_date) DO UPDATE
         SET chats_started = ai_usage.chats_started + EXCLUDED.chats_started,
             messages_sent = ai_usage.messages_sent + 1,
             updated_at    = NOW()`,
      [userId, usageDate, existing ? 0 : 1]
    );

    if (existing) {
      await client.query(
        `UPDATE ai_turns
            SET turn_count = turn_count + 1,
                last_charged_date = $2::date,
                updated_at = NOW()
          WHERE id = $1`,
        [existing.id, usageDate]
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
      chargedDaily: true,
      isNewSession: !existing,
      turnCount: currentTurns + 1,
      usedTodayAfter: usedToday + 1,
    };
  });
}

// AI başarısız olduğunda hakkı iade eder (idempotent).
async function refundAiReservation(reservation) {
  if (!reservation || reservation.refunded) return;
  reservation.refunded = true;
  const { userId, sessionId, usageDate, isNewSession } = reservation;
  try {
    await db.withTransaction(async (client) => {
      await client.query('SELECT pg_advisory_xact_lock($1, $2)', [ADVISORY_NAMESPACE, userId]);
      await client.query(
        `UPDATE ai_usage
            SET chats_started = GREATEST(0, chats_started - $3),
                messages_sent = GREATEST(0, messages_sent - 1),
                updated_at = NOW()
          WHERE user_id = $1 AND usage_date = $2::date`,
        [userId, usageDate, isNewSession ? 1 : 0]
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
                updated_at = NOW()
          WHERE user_id = $1 AND session_id = $2`,
        [userId, sessionId]
      );
    });
  } catch (err) {
    console.error('AI hak iadesi başarısız:', err.message);
  }
}

// Kota durumu (sayaç değiştirmeden) — /api/chat/quota ve /api/subscription/status için
async function getAiQuotaStatus(userId, tier) {
  const { dailyChatLimit, maxTurnsPerChat } = limitsForTier(tier);
  const usageDate = getAiQuotaDateString();
  const r = await db.query('SELECT messages_sent FROM ai_usage WHERE user_id = $1 AND usage_date = $2::date', [
    userId,
    usageDate,
  ]);
  return quotaSnapshot({
    tier,
    dailyLimit: dailyChatLimit,
    maxTurnsPerChat,
    usedToday: r.rows[0]?.messages_sent || 0,
    usageDate,
  });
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

    if (r.blocked === 'daily') {
      const quota = quotaSnapshot({
        tier,
        dailyLimit: dailyChatLimit,
        maxTurnsPerChat,
        usedToday: r.usedToday,
        usageDate: r.usageDate,
      });
      return res.status(429).json({
        error: dailyLimitMessage(tier, dailyChatLimit, lang),
        code: 'DAILY_LIMIT_REACHED',
        limitCode: LEGACY_LIMIT_CODE[tier] || 'DAILY_LIMIT_REACHED',
        isPro: tier === 'pro',
        isPaid: tier === 'plus' || tier === 'pro',
        quota,
        // Düz alanlar (eski istemciler için)
        tier,
        dailyLimit: dailyChatLimit,
        usedToday: quota.usedToday,
        remaining: 0,
        remainingQuestions: 0,
        remainingChats: 0,
        resetsAt: quota.resetsAt,
        upgradeTier: quota.upgradeTier,
      });
    }

    if (r.blocked === 'turns') {
      return res.status(429).json({
        error:
          lang === 'en'
            ? `This chat reached its ${maxTurnsPerChat}-message limit. Start a new chat to continue.`
            : `Bu sohbet ${maxTurnsPerChat} mesaj sınırına ulaştı. Devam etmek için yeni bir sohbet başlat.`,
        code: 'CHAT_TURN_LIMIT_REACHED',
        tier,
        maxTurnsPerChat,
        turnCount: r.turnCount,
        quota: quotaSnapshot({
          tier,
          dailyLimit: dailyChatLimit,
          maxTurnsPerChat,
          usedToday: r.usedToday,
          usageDate: r.usageDate,
        }),
      });
    }

    req.dbUser = user;
    req.userTier = tier;
    req.userIsPaid = tier === 'plus' || tier === 'pro';
    req.userIsPro = tier === 'pro';
    req.dailyLimit = dailyChatLimit;
    req.maxTurnsPerChat = maxTurnsPerChat;
    req.aiReservation = { ...r, userId, sessionId };
    req.usedToday = r.usedTodayAfter;
    req.remainingQuestions = Math.max(0, dailyChatLimit - r.usedTodayAfter);
    req.aiQuota = quotaSnapshot({
      tier,
      dailyLimit: dailyChatLimit,
      maxTurnsPerChat,
      usedToday: r.usedTodayAfter,
      usageDate: r.usageDate,
    });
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
module.exports.getAiQuotaStatus = getAiQuotaStatus;
module.exports.quotaSnapshot = quotaSnapshot;

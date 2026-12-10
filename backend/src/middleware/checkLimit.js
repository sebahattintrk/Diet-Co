// backend/src/middleware/checkLimit.js
const db = require('../db');

let tierColumnChecked = false;
async function ensureTierColumn() {
  if (tierColumnChecked) return;
  try {
    await db.query(
      `ALTER TABLE users ADD COLUMN IF NOT EXISTS subscription_tier VARCHAR(20) DEFAULT 'free'`
    );
    await db.query(
      `UPDATE users SET subscription_tier = 'pro' WHERE is_premium = TRUE AND (subscription_tier IS NULL OR subscription_tier = 'free')`
    );
  } catch (_) {}
  tierColumnChecked = true;
}

module.exports = async function checkLimit(req, res, next) {
  const targetUserId = Number(req.body?.userId || req.user?.id);

  if (!targetUserId || isNaN(targetUserId)) {
    return res.status(400).json({ error: 'Geçersiz kullanıcı oturumu.' });
  }

  try {
    await ensureTierColumn();

    // 1. Kullanıcı ve Üyelik Katmanı (free | plus | pro)
    const userRes = await db.query(
      `SELECT id, is_premium, COALESCE(subscription_tier, CASE WHEN is_premium THEN 'pro' ELSE 'free' END) AS subscription_tier
         FROM users
        WHERE id = $1
        LIMIT 1`,
      [targetUserId]
    );

    if (userRes.rows.length === 0) {
      return res.status(404).json({ error: 'Kullanıcı bulunamadı.' });
    }

    const user = userRes.rows[0];
    const rawTier = String(user.subscription_tier || '').toLowerCase();
    const tier =
      rawTier === 'pro'
        ? 'pro'
        : rawTier === 'plus'
          ? 'plus'
          : user.is_premium
            ? 'pro'
            : 'free';

    const DAILY_LIMITS = {
      free: 3,
      plus: 15,
      pro: 30,
    };
    const dailyLimit = DAILY_LIMITS[tier];

    // 2. Günün başlangıç zamanını JS tarafında belirle (DB fonksiyon kilidini engeller)
    const now = new Date();
    // Gece 03:00 döngüsü: Saat 03:00'ten önceyse bir önceki günün 03:00'ü, sonraysa bugünün 03:00'ü
    const cutoff = new Date(now);
    if (cutoff.getHours() < 3) {
      cutoff.setDate(cutoff.getDate() - 1);
    }
    cutoff.setHours(3, 0, 0, 0);

    const countRes = await db.query(
      `SELECT COUNT(*)::int AS count 
       FROM chat_messages 
       WHERE user_id = $1 
         AND sender = 'user' 
         AND created_at >= $2`,
      [targetUserId, cutoff.toISOString()]
    );

    const todayUsed = Number(countRes.rows[0]?.count || 0);

    console.log(`[Limit Kontrolü] User: ${targetUserId} | Paket: ${tier.toUpperCase()} | Bugün: ${todayUsed} / ${dailyLimit}`);

    if (todayUsed >= dailyLimit) {
      if (tier === 'free') {
        return res.status(429).json({
          error: 'Bugünkü 3 ücretsiz AI Koç hakkınızı doldurdunuz. Günlük 15 mesaj için Plus veya 30 mesaj için Pro üyeliğe geçin.',
          code: 'DAILY_LIMIT_REACHED',
          tier: 'free',
          isPro: false,
          isPaid: false,
          dailyLimit,
          remainingQuestions: 0,
        });
      }

      if (tier === 'plus') {
        return res.status(429).json({
          error: 'Bugünkü 15 DietCo Plus AI Koç hakkınızı doldurdunuz. Günlük 30 mesaj ve tüm gelişmiş raporlar için Pro üyeliğe geçebilirsiniz.',
          code: 'PLUS_LIMIT_REACHED',
          tier: 'plus',
          isPro: false,
          isPaid: true,
          dailyLimit,
          remainingQuestions: 0,
        });
      }

      return res.status(429).json({
        error: 'Bugünkü 30 DietCo Pro AI Koç hakkınızı doldurdunuz. Hakkınız gece 03:00’te yenilenecektir.',
        code: 'PRO_LIMIT_REACHED',
        tier: 'pro',
        isPro: true,
        isPaid: true,
        dailyLimit,
        remainingQuestions: 0,
      });
    }

    req.userTier = tier;
    req.userIsPaid = tier === 'plus' || tier === 'pro';
    req.userIsPro = tier === 'pro';
    req.dailyLimit = dailyLimit;
    req.remainingQuestions = Math.max(0, dailyLimit - (todayUsed + 1));
    return next();
  } catch (error) {
    console.error('🚨 [checkLimit Hatası]:', error.message || error);
    // Hata durumunda isteğin askıda kalmaması için akışı kesme
    req.userTier = 'free';
    req.userIsPaid = false;
    req.userIsPro = false;
    req.dailyLimit = 3;
    req.remainingQuestions = 1;
    return next();
  }
};
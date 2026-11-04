// backend/src/middleware/checkLimit.js
const db = require('../db');

module.exports = async function checkLimit(req, res, next) {
  const targetUserId = Number(req.body?.userId || req.user?.id);

  if (!targetUserId || isNaN(targetUserId)) {
    return res.status(400).json({ error: 'Geçersiz kullanıcı oturumu.' });
  }

  try {
    // 1. Kullanıcı ve Premium durumu
    const userRes = await db.query(
      `SELECT id, is_premium FROM users WHERE id = $1 LIMIT 1`,
      [targetUserId]
    );

    if (userRes.rows.length === 0) {
      return res.status(404).json({ error: 'Kullanıcı bulunamadı.' });
    }

    const user = userRes.rows[0];

    // PRO Kullanıcılar Sınırsız
    if (user.is_premium) {
      req.userIsPro = true;
      req.remainingQuestions = 25;
      return next();
    }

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
    const DAILY_FREE_QUESTIONS = 3;

    console.log(`[Limit Kontrolü] User: ${targetUserId} | Bugün: ${todayUsed} / ${DAILY_FREE_QUESTIONS}`);

    if (todayUsed >= DAILY_FREE_QUESTIONS) {
      return res.status(429).json({
        error: 'Bugünkü 3 ücretsiz AI Koç hakkınızı doldurdunuz. Sınırsız koçluk için PRO üyeliğe geçin.',
        code: 'DAILY_LIMIT_REACHED',
        isPro: false,
        remainingQuestions: 0,
      });
    }

    req.userIsPro = false;
    req.remainingQuestions = Math.max(0, DAILY_FREE_QUESTIONS - (todayUsed + 1));
    return next();
  } catch (error) {
    console.error('🚨 [checkLimit Hatası]:', error.message || error);
    // Hata durumunda isteğin askıda kalmaması için akışı kesme
    req.userIsPro = false;
    req.remainingQuestions = 1;
    return next();
  }
};
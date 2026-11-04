// backend/src/routes/coupon.js
const express = require('express');
const router = express.Router();
const db = require('../db');

// 1. Kupon Doğrulama
router.post('/apply-discount', async (req, res) => {
  const { code, userId } = req.body;
  const targetUserId = userId ? Number(userId) : null;

  if (!code || !code.trim()) {
    return res.status(400).json({ error: 'Lütfen bir kupon kodu giriniz.' });
  }

  const cleanCode = code.trim().toUpperCase();

  try {
    const couponRes = await db.query(
      `SELECT * FROM coupons WHERE UPPER(code) = $1 AND is_active = TRUE LIMIT 1`,
      [cleanCode]
    );

    if (couponRes.rows.length === 0) {
      return res.status(404).json({ error: 'Geçersiz veya süresi dolmuş kupon kodu.' });
    }

    const coupon = couponRes.rows[0];

    // Kota kontrolü
    if (coupon.max_uses && coupon.used_count >= coupon.max_uses) {
      return res.status(400).json({ error: 'Bu kuponun genel kullanım kotası dolmuştur.' });
    }

    // Kullanıcı daha önce kullandı mı?
    if (targetUserId) {
      const usageCheck = await db.query(
        `SELECT id FROM coupon_usages WHERE user_id = $1 AND coupon_id = $2 LIMIT 1`,
        [targetUserId, coupon.id]
      );
      if (usageCheck.rows.length > 0) {
        return res.status(400).json({ error: 'Bu kupon kodunu daha önce kullandınız.' });
      }
    }

    return res.status(200).json({
      success: true,
      message: `${coupon.code} kuponu geçerli! İndirim uygulandı.`,
      couponCode: coupon.code,
    });
  } catch (err) {
    console.error('Kupon doğrulama hatası:', err);
    return res.status(500).json({ error: 'Sunucu hatası oluştu.' });
  }
});

// 2. Satın Alma Tamamlandığında Sayacı Kesin Artıran Endpoint
router.post('/record-usage', async (req, res) => {
  console.log('>>> RECORD USAGE ÇAĞRILDI:', req.body);
  const { code, userId } = req.body;
  const targetUserId = userId ? Number(userId) : null;

  if (!code || !code.trim()) {
    return res.status(400).json({ error: 'Kupon kodu belirtilmedi.' });
  }

  const cleanCode = code.trim().toUpperCase();

  try {
    const couponRes = await db.query(
      `SELECT id FROM coupons WHERE UPPER(code) = $1 LIMIT 1`,
      [cleanCode]
    );

    if (couponRes.rows.length === 0) {
      return res.status(404).json({ error: 'Kupon bulunamadı.' });
    }

    const couponId = couponRes.rows[0].id;

    // Kullanıcı kaydı ekle (aynı kullanıcı birden fazla tetiklese bile patlamasın)
    if (targetUserId) {
      await db.query(
        `INSERT INTO coupon_usages (user_id, coupon_id, used_at) 
         VALUES ($1, $2, NOW()) 
         ON CONFLICT DO NOTHING`,
        [targetUserId, couponId]
      );
    }

    // Kupon kullanım sayacını 1 artır
    await db.query(
      `UPDATE coupons SET used_count = COALESCE(used_count, 0) + 1 WHERE id = $1`,
      [couponId]
    );

    console.log(`>>> KUPON SAYAÇ ARTIRILDI: ${cleanCode}`);
    return res.status(200).json({ success: true, message: 'Kullanım işlendi.' });
  } catch (err) {
    console.error('Kupon sayaç artırma hatası:', err);
    return res.status(500).json({ error: 'Sunucu hatası oluştu.' });
  }
});

// 3. Ücretsiz Gün Veren Kuponları Kullanma (Redeem)
router.post('/redeem', async (req, res) => {
  const { code, userId } = req.body;
  const targetUserId = userId ? Number(userId) : null;

  if (!code || !code.trim()) {
    return res.status(400).json({ error: 'Lütfen bir kupon kodu giriniz.' });
  }

  const cleanCode = code.trim().toUpperCase();

  try {
    const couponRes = await db.query(
      `SELECT * FROM coupons WHERE UPPER(code) = $1 AND is_active = TRUE LIMIT 1`,
      [cleanCode]
    );

    if (couponRes.rows.length === 0) {
      return res.status(404).json({ error: 'Geçersiz veya süresi dolmuş kupon kodu.' });
    }

    const coupon = couponRes.rows[0];

    if (coupon.max_uses && coupon.used_count >= coupon.max_uses) {
      return res.status(400).json({ error: 'Bu kuponun kullanım kotası dolmuştur.' });
    }

    if (targetUserId) {
      const usageCheck = await db.query(
        `SELECT id FROM coupon_usages WHERE user_id = $1 AND coupon_id = $2 LIMIT 1`,
        [targetUserId, coupon.id]
      );
      if (usageCheck.rows.length > 0) {
        return res.status(400).json({ error: 'Bu kupon kodunu daha önce kullandınız.' });
      }

      await db.query(
        `INSERT INTO coupon_usages (user_id, coupon_id, used_at) VALUES ($1, $2, NOW())`,
        [targetUserId, coupon.id]
      );
    }

    await db.query(
      `UPDATE coupons SET used_count = COALESCE(used_count, 0) + 1 WHERE id = $1`,
      [coupon.id]
    );

    const days = coupon.days_granted || 30;
    const userUpdate = await db.query(
      `UPDATE users 
       SET is_premium = TRUE, 
           premium_expires_at = NOW() + INTERVAL '${days} days' 
       WHERE id = $1 
       RETURNING *`,
      [targetUserId]
    );

    return res.status(200).json({
      success: true,
      message: `Tebrikler! ${days} günlük PRO üyeliğiniz aktif edildi.`,
      user: userUpdate.rows[0],
    });
  } catch (err) {
    console.error('Kupon redeem hatası:', err);
    return res.status(500).json({ error: 'Sunucu hatası oluştu.' });
  }
});

// 4. Admin Paneli İstatistikleri
router.get('/admin/stats', async (req, res) => {
  try {
    const stats = await db.query(
      `SELECT id, code, days_granted, max_uses, used_count, is_active, created_at 
       FROM coupons 
       ORDER BY created_at DESC`
    );
    return res.status(200).json({ success: true, coupons: stats.rows });
  } catch (err) {
    console.error('Kupon istatistik hatası:', err);
    return res.status(500).json({ error: 'İstatistikler alınamadı.' });
  }
});

module.exports = router;
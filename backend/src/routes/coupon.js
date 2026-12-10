// backend/src/routes/coupon.js
// App Store Review Guideline 3.1.1: Uygulama içi dijital özellikler (Plus/Pro) yalnızca
// Apple In-App Purchase ile açılabilir. Uygulamaya özel kupon/promosyon koduyla premium
// vermek veya indirimli ürün açmak RED sebebidir. Bu nedenle:
//   - /redeem, /apply-discount, /record-usage artık premium VERMEZ (410 Gone).
//   - İndirim/kampanya için App Store Connect "Offer Codes" kullanılır; uygulama içinde
//     Purchases.presentCodeRedemptionSheet() ile Apple'ın kendi ekranı açılır.
//   - Daha önce kuponla verilmiş süreli Pro hakları premium_expires_at'e kadar korunur.
//   - /admin/stats yalnızca veritabanında is_admin = TRUE olan kullanıcıya açıktır.

const express = require('express');
const db = require('../db');

const router = express.Router();

function goneResponse(req, res) {
  const en = String(req.body?.language || req.headers['accept-language'] || 'tr').toLowerCase().startsWith('en');
  return res.status(410).json({
    error: en
      ? 'Promo codes are now redeemed through the App Store. Tap "Redeem Offer Code" on the subscription screen.'
      : 'Kampanya kodları artık App Store üzerinden kullanılıyor. Abonelik ekranındaki "Teklif Kodunu Kullan" seçeneğine dokun.',
    code: 'USE_APP_STORE_OFFER_CODE',
  });
}

router.post('/apply-discount', goneResponse);
router.post('/record-usage', goneResponse);
router.post('/redeem', goneResponse);

router.get('/admin/stats', async (req, res) => {
  try {
    const me = await db.query('SELECT is_admin FROM users WHERE id = $1', [req.user.id]);
    if (!me.rows[0]?.is_admin) {
      return res.status(403).json({ error: 'Bu alan yalnızca yöneticilere açıktır.', code: 'ADMIN_ONLY' });
    }
    const stats = await db.query(
      `SELECT id, code, days_granted, max_uses, used_count, is_active, created_at
         FROM coupons
        ORDER BY created_at DESC`
    );
    return res.status(200).json({ success: true, coupons: stats.rows });
  } catch (err) {
    console.error('Kupon istatistik hatası:', err.message);
    return res.status(500).json({ error: 'İstatistikler alınamadı.' });
  }
});

module.exports = router;

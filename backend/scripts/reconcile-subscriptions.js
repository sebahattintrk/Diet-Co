// Tüm ücretli görünen kullanıcıların aboneliğini RevenueCat'ten yeniden doğrular.
// Deploy sonrası BİR KEZ çalıştırın: eski ödemesiz yükseltme açığıyla (POST /api/auth/upgrade)
// veya geliştirme varsayılanıyla (is_premium DEFAULT TRUE) Pro olmuş hesapları düzeltir.
//   npm run subscriptions:reconcile
//   npm run subscriptions:reconcile -- --dry-run

require('dotenv').config();
const db = require('../src/db');
const { syncUserSubscription, isRevenueCatConfigured } = require('../src/services/subscription');

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  if (!isRevenueCatConfigured()) {
    console.error('REVENUECAT_SECRET_API_KEY tanımlı değil.');
    process.exit(1);
  }

  const r = await db.query(
    `SELECT id, subscription_tier, is_premium FROM users
      WHERE is_premium = TRUE OR subscription_tier IN ('plus','pro')
      ORDER BY id ASC`
  );
  console.log(`> ${r.rows.length} kullanıcı kontrol edilecek${dryRun ? ' (dry-run)' : ''}`);

  let changed = 0;
  for (const row of r.rows) {
    if (dryRun) {
      console.log(`  user ${row.id}: mevcut=${row.subscription_tier}`);
      continue;
    }
    try {
      const result = await syncUserSubscription(row.id);
      if (result.ok && result.tier !== row.subscription_tier) {
        changed++;
        console.log(`  user ${row.id}: ${row.subscription_tier} → ${result.tier}`);
      }
    } catch (err) {
      console.error(`  user ${row.id}: hata → ${err.message}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  console.log(`✓ Bitti. Değişen: ${changed}`);
  await db.pool.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

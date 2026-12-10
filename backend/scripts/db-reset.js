// YALNIZCA YEREL GELİŞTİRME İÇİN: veritabanını sıfırdan kurar ve örnek verileri yükler.
//   npm run db:reset
// Canlı (Render / production) veritabanında çalışmayı REDDEDER. Canlı ortam için:
//   npm run db:migrate

require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { Client } = require('pg');

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error('DATABASE_URL is not set in .env');
    process.exit(1);
  }

  const isLocal = /localhost|127\.0\.0\.1/.test(url);
  const isProd = process.env.NODE_ENV === 'production' || Boolean(process.env.RENDER);
  if (!isLocal || isProd) {
    if (process.env.ALLOW_DB_RESET !== 'yes-destroy-all-data') {
      console.error(
        'db:reset yalnızca yerel veritabanında çalışır. Canlı ortam için "npm run db:migrate" kullanın.'
      );
      process.exit(1);
    }
  }

  const client = new Client({ connectionString: url, ssl: isLocal ? false : { rejectUnauthorized: false } });
  await client.connect();
  try {
    console.log('> Tüm tablolar siliniyor (yerel)…');
    await client.query(`
      DROP TABLE IF EXISTS subscription_events, support_messages, ai_turns, ai_usage,
        coupon_usages, coupons, chat_messages, food_logs, meal_photos, progress_photos,
        daily_logs, meal_plans, meals, supplements, users CASCADE;
    `);

    for (const file of ['schema.sql', 'migration.sql', 'seed.sql']) {
      const sql = fs.readFileSync(path.join(__dirname, '..', 'sql', file), 'utf8');
      console.log(`> ${file} yükleniyor…`);
      await client.query(sql);
    }

    const meals = await client.query('SELECT COUNT(*)::int AS n FROM meals');
    const supps = await client.query('SELECT COUNT(*)::int AS n FROM supplements');
    console.log(`✓ Tamam. meals=${meals.rows[0].n}  supplements=${supps.rows[0].n}`);
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error('DB reset failed:', err.message);
  process.exit(1);
});

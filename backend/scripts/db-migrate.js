// Canlı veritabanı için güvenli (idempotent, yıkıcı olmayan) şema güncellemesi.
//   npm run db:migrate
// Sırasıyla sql/schema.sql (CREATE TABLE IF NOT EXISTS) ve sql/migration.sql
// (ADD COLUMN IF NOT EXISTS, indeksler, veri düzeltmeleri) çalıştırır.

require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { Client } = require('pg');

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error('DATABASE_URL tanımlı değil.');
    process.exit(1);
  }

  const isLocal = /localhost|127\.0\.0\.1/.test(url);
  const client = new Client({
    connectionString: url,
    ssl: isLocal ? false : { rejectUnauthorized: false },
  });

  const files = ['schema.sql', 'migration.sql'];
  await client.connect();
  try {
    for (const file of files) {
      const sql = fs.readFileSync(path.join(__dirname, '..', 'sql', file), 'utf8');
      console.log(`> ${file} uygulanıyor…`);
      await client.query(sql);
    }
    const r = await client.query(
      `SELECT COUNT(*)::int AS users,
              COUNT(*) FILTER (WHERE subscription_tier = 'plus')::int AS plus,
              COUNT(*) FILTER (WHERE subscription_tier = 'pro')::int AS pro
         FROM users`
    );
    console.log('✓ Geçiş tamamlandı.', r.rows[0]);
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error('Geçiş başarısız:', err.message);
  process.exit(1);
});

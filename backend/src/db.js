// backend/src/db.js
const { Pool, types } = require('pg');
require('dotenv').config();

// DATE kolonlarını sunucu saat diliminden bağımsız 'YYYY-MM-DD' metni olarak döndür
// (aksi halde pg, DATE'i yerel gece yarısı Date nesnesine çevirip günü kaydırabilir).
types.setTypeParser(1082, (value) => value);

const connectionString = process.env.DATABASE_URL;
const isLocalDb = /localhost|127\.0\.0\.1/.test(String(connectionString || ''));
const isProduction = process.env.NODE_ENV === 'production' || Boolean(process.env.RENDER);

if (!connectionString) {
  console.error('🚨 DATABASE_URL tanımlı değil. Render → Environment bölümünden ekleyin.');
}

const pool = new Pool({
  connectionString,
  // Render PostgreSQL TLS ister; yerel geliştirmede kapalı.
  ssl: isProduction && !isLocalDb ? { rejectUnauthorized: false } : false,
  max: Number(process.env.DB_POOL_MAX) || 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000,
  statement_timeout: 15000,
});

pool.on('error', (err) => {
  console.error('Beklenmeyen PostgreSQL havuz hatası:', err.message);
});

// Tek bağlantı üzerinde transaction çalıştırır. fn(client) hata atarsa ROLLBACK yapılır.
async function withTransaction(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch (_) {}
    throw err;
  } finally {
    client.release();
  }
}

module.exports = {
  query: (text, params) => pool.query(text, params),
  withTransaction,
  pool,
};

// backend/src/db.js
const { Pool } = require('pg');
require('dotenv').config();

const isProduction = process.env.NODE_ENV === 'production' || Boolean(process.env.RENDER);

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: isProduction ? { rejectUnauthorized: false } : false,
  max: Number(process.env.DB_POOL_MAX) || 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
  statement_timeout: 15000,
});

pool.on('error', (err) => {
  console.error('Beklenmeyen PostgreSQL havuz hatası:', err.message);
});

module.exports = {
  query: (text, params) => pool.query(text, params),
  pool,
};
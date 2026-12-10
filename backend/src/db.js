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
  // Neon boşta kalan veritabanını uyutur; uyanma birkaç saniye sürebilir. 12 sn + 1 yeniden deneme
  // = en fazla ~24 sn (uygulamanın 30 sn istek zaman aşımının altında).
  connectionTimeoutMillis: Number(process.env.DB_CONNECT_TIMEOUT_MS) || 12000,
  // Boştaki bağlantıların ağ/ara katman tarafından sessizce düşürülmesini önler
  keepAlive: true,
  keepAliveInitialDelayMillis: 10000,
  statement_timeout: 15000,
});

pool.on('error', (err) => {
  console.error('Beklenmeyen PostgreSQL havuz hatası:', err.message);
});

// Neon (sunucusuz PostgreSQL) boşta kalan hesaplamayı uyutur; havuzdaki bağlantı bu sırada kopabilir
// ve sonraki ilk istek "Connection terminated unexpectedly" gibi bir hatayla düşer. Bu tür GEÇİCİ
// bağlantı hatalarında yalnızca güvenli durumlarda bir kez yeniden denenir:
//   - tek başına SELECT sorguları (yan etkisiz),
//   - COMMIT gönderilmeden önce kopan transaction'lar (değişiklik zaten geri alınmıştır).
const TRANSIENT_CODES = new Set([
  'ECONNRESET', 'ECONNREFUSED', 'ETIMEDOUT', 'EPIPE', 'EAI_AGAIN',
  '57P01', '57P02', '57P03', '08000', '08001', '08003', '08004', '08006',
]);

function isTransientDbError(err) {
  if (!err) return false;
  if (TRANSIENT_CODES.has(err.code)) return true;
  return /Connection terminated|connection timeout|timeout exceeded when trying to connect|Client has encountered a connection error|server closed the connection|terminating connection|Connection ended/i.test(
    String(err.message || '')
  );
}

// Loglar için okunur hata özeti (SQLSTATE, tablo/kolon, ayrıntı)
function describeDbError(err) {
  if (!err) return 'bilinmeyen hata';
  const parts = [`[${err.code || err.name || 'ERR'}] ${err.message}`];
  if (err.table) parts.push(`tablo=${err.table}`);
  if (err.column) parts.push(`kolon=${err.column}`);
  if (err.constraint) parts.push(`kısıt=${err.constraint}`);
  if (err.detail) parts.push(`ayrıntı=${err.detail}`);
  if (err.hint) parts.push(`ipucu=${err.hint}`);
  return parts.join(' | ');
}

// Bağlantı alma (connect) aşamasındaki hata HER sorgu için güvenle yeniden denenebilir:
// sorgu sunucuya hiç gönderilmemiştir. Sorgu sırasında kopan bağlantıda ise yalnızca SELECT
// yeniden denenir (yazma işleminin uygulanıp uygulanmadığı bilinemez).
async function acquire(attempt = 1) {
  try {
    return await pool.connect();
  } catch (err) {
    if (attempt === 1 && isTransientDbError(err)) {
      console.warn('↻ Veritabanına bağlanılamadı, yeniden deneniyor:', describeDbError(err));
      return acquire(2);
    }
    throw err;
  }
}

async function query(text, params, attempt = 1) {
  const client = await acquire();
  try {
    const result = await client.query(text, params);
    client.release();
    return result;
  } catch (err) {
    const transient = isTransientDbError(err);
    client.release(transient ? err : undefined);
    if (attempt === 1 && transient && /^\s*SELECT\b/i.test(String(text))) {
      console.warn('↻ Geçici veritabanı bağlantı hatası, sorgu yeniden deneniyor:', describeDbError(err));
      return query(text, params, 2);
    }
    throw err;
  }
}

// Tek bağlantı üzerinde transaction çalıştırır. fn(client) hata atarsa ROLLBACK yapılır.
// fn yalnızca client üzerinden veritabanı işi yapmalıdır (yeniden denenebilir olmalı).
async function withTransaction(fn, attempt = 1) {
  const client = await acquire();

  let commitSent = false;
  let released = false;
  const release = (err) => {
    if (released) return;
    released = true;
    client.release(err);
  };

  try {
    await client.query('BEGIN');
    const result = await fn(client);
    commitSent = true;
    await client.query('COMMIT');
    release();
    return result;
  } catch (err) {
    const transient = isTransientDbError(err);
    if (!transient) {
      try {
        await client.query('ROLLBACK');
      } catch (_) {}
    }
    // Kopmuş bağlantı havuza geri konmaz (release(err) bağlantıyı yok eder)
    release(transient ? err : undefined);
    if (attempt === 1 && transient && !commitSent) {
      console.warn('↻ Transaction sırasında bağlantı koptu, yeniden deneniyor:', describeDbError(err));
      return withTransaction(fn, 2);
    }
    throw err;
  }
}

module.exports = {
  query,
  withTransaction,
  isTransientDbError,
  describeDbError,
  pool,
};

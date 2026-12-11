// backend/src/index.js
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const express = require('express');
const cors = require('cors');

const db = require('./db');
const { getJwtSecret, requireAuth, bindUserScope, userParamGuard } = require('./middleware/auth');
const { isRevenueCatConfigured } = require('./services/subscription');
const { isGeminiConfigured, modelFor } = require('./services/gemini');

// Canlı ortamda JWT_SECRET yoksa sunucu hiç başlamasın (sahte token üretilebilirdi).
getJwtSecret();

const app = express();
const PORT = Number(process.env.PORT) || 5001;

app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(cors());
app.use(express.json({ limit: '1mb' }));

// Basit istek günlüğü (sorgu dizesi ve gövde yazılmaz → token/kişisel veri sızmaz)
app.use((req, res, next) => {
  const started = Date.now();
  res.on('finish', () => {
    console.log(`📡 ${req.method} ${req.path} → ${res.statusCode} (${Date.now() - started}ms)`);
  });
  next();
});

// Güvenlik başlıkları
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  next();
});

app.get('/', (_req, res) => res.send('DietCo API çalışıyor'));
app.get('/health', async (_req, res) => {
  try {
    await db.query('SELECT 1');
    res.json({ ok: true, db: true, gemini: isGeminiConfigured(), revenuecat: isRevenueCatConfigured() });
  } catch (err) {
    res.status(503).json({ ok: false, db: false });
  }
});

// ---------------------------------------------------------------------------
// Herkese açık: kimlik doğrulama (router içinde korumalı uçlar ayrıca requireAuth kullanır)
// ve RevenueCat webhook'u (Authorization başlığıyla doğrulanır)
// ---------------------------------------------------------------------------
app.use('/api/auth', require('./routes/auth'));
app.use('/api/subscription', require('./routes/subscription'));
// Harici cron tetikleyicisi (oturumsuz, CRON_SECRET ile) - korumali oneklerden ONCE baglanmali
app.use('/api/notifications', require('./routes/notifications').cronRouter);

// ---------------------------------------------------------------------------
// Oturum gerektiren tüm uçlar
// ---------------------------------------------------------------------------
const PROTECTED_PREFIXES = [
  '/api/onboarding',
  '/api/dashboard',
  '/api/chat',
  '/api/meal-plan',
  '/api/progress',
  '/api/water',
  '/api/coupon',
  '/api/premium',
  '/api/exercises',
  '/api/supplements',
  '/api/notifications',
];
app.use(PROTECTED_PREFIXES, requireAuth, bindUserScope);

// Yol parametresindeki :userId başka bir kullanıcıya aitse 403
app.use(
  [
    '/api/meal-plan/:userId',
    '/api/progress/:userId',
    '/api/premium/:action/:userId',
    '/api/exercises/recommendations/:userId',
  ],
  userParamGuard
);

app.use('/api/onboarding', require('./routes/onboarding'));
app.use('/api/dashboard', require('./routes/dashboard'));
app.use('/api/chat', require('./routes/chat'));
app.use('/api/meal-plan', require('./routes/mealPlan'));
app.use('/api/progress', require('./routes/progress'));
app.use('/api/water', require('./routes/water'));
app.use('/api/coupon', require('./routes/coupon'));
app.use('/api/premium', require('./routes/premium'));
app.use('/api/exercises', require('./routes/exercises'));
app.use('/api/supplements', require('./routes/supplements'));
app.use('/api/notifications', require('./routes/notifications'));

// 404
app.use((req, res) => {
  res.status(404).json({ error: 'Bulunamadı', code: 'NOT_FOUND', path: req.path });
});

// Hata yakalayıcı (listen'dan önce kayıtlı olmalı)
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error('🔥 [BACKEND HATA]:', err?.message || err);
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Geçersiz JSON gövdesi.', code: 'BAD_JSON' });
  }
  return res.status(500).json({ error: 'Sunucu hatası', code: 'SERVER_ERROR' });
});

async function autoMigrate() {
  if (String(process.env.AUTO_MIGRATE || '').toLowerCase() !== 'true') return;
  for (const file of ['schema.sql', 'migration.sql']) {
    const sql = fs.readFileSync(path.join(__dirname, '..', 'sql', file), 'utf8');
    console.log(`> AUTO_MIGRATE: ${file} uygulanıyor…`);
    await db.query(sql);
  }
  console.log('✓ AUTO_MIGRATE tamamlandı');
}

// Kimlik doğrulama tablolarının canlı şemasını denetler (yalnızca okur, değiştirmez).
// Elle oluşturulmuş / farklı tipte bir kolon varsa Render loguna tam olarak hangisi olduğu yazılır.
const AUTH_SCHEMA = {
  users: {
    email: 'text', password_hash: 'text', auth_provider: 'text', google_sub: 'text', apple_sub: 'text',
    email_verified_at: 'timestamp with time zone', session_version: 'integer', password_changed_at: 'timestamp with time zone',
    updated_at: 'timestamp with time zone',
  },
  email_codes: {
    id: 'integer', email: 'text', purpose: 'text', code_hash: 'text', attempts: 'integer', payload: 'jsonb',
    expires_at: 'timestamp with time zone', last_sent_at: 'timestamp with time zone', send_count: 'integer',
    window_start: 'timestamp with time zone', verified_at: 'timestamp with time zone', consumed_at: 'timestamp with time zone',
  },
};

async function checkAuthSchema() {
  try {
    const r = await db.query(
      `SELECT table_name, column_name, data_type FROM information_schema.columns
        WHERE table_schema = current_schema() AND table_name = ANY($1::text[])`,
      [Object.keys(AUTH_SCHEMA)]
    );
    const actual = {};
    for (const row of r.rows) (actual[row.table_name] ||= {})[row.column_name] = row.data_type;
    const problems = [];
    for (const [table, cols] of Object.entries(AUTH_SCHEMA)) {
      if (!actual[table]) {
        problems.push(`${table} tablosu YOK`);
        continue;
      }
      for (const [col, type] of Object.entries(cols)) {
        if (!actual[table][col]) problems.push(`${table}.${col} kolonu YOK`);
        else if (actual[table][col] !== type) problems.push(`${table}.${col} tipi "${actual[table][col]}" (beklenen "${type}")`);
      }
    }
    if (problems.length) {
      console.error('🚨 Kimlik doğrulama şeması uyumsuz → e-posta doğrulama/kayıt hata verebilir:\n   - ' + problems.join('\n   - '));
    } else {
      console.log('✓ Kimlik doğrulama şeması (users, email_codes) uyumlu');
    }
  } catch (err) {
    console.warn('Şema denetimi yapılamadı:', err.message);
  }
}

async function start() {
  try {
    await autoMigrate();
  } catch (err) {
    console.error('🚨 Otomatik veritabanı geçişi başarısız:', err.message);
    process.exit(1);
  }

  await checkAuthSchema();
  if (!isGeminiConfigured()) console.warn('⚠️ GEMINI_API_KEY tanımlı değil → AI Koç kapalı, öğün planları güvenli yedek menüden.');
  else console.log(`🤖 Gemini modeli: ${modelFor('default')} (sohbet: ${modelFor('chat')})`);
  if (!isRevenueCatConfigured()) console.warn('⚠️ REVENUECAT_SECRET_API_KEY tanımlı değil → satın alımlar sunucuda DOĞRULANAMAZ.');
  if (!process.env.REVENUECAT_WEBHOOK_AUTH) console.warn('⚠️ REVENUECAT_WEBHOOK_AUTH tanımlı değil → abonelik yenileme/iptal webhook’ları reddedilir.');
  if (!require('./services/mailer').isMailConfigured()) {
    console.warn('⚠️ SMTP_HOST / RESEND_API_KEY tanımlı değil → doğrulama ve şifre sıfırlama kodları GÖNDERİLEMEZ (e-posta ile kayıt çalışmaz).');
  }
  // Süresi dolmuş / kullanılmış e-posta kodlarını saatte bir temizle
  const purgeCodes = () => require('./services/emailCodes').purgeExpired().catch(() => {});
  setInterval(purgeCodes, 60 * 60 * 1000).unref();
  purgeCodes();

  // Push bildirim zamanlayicisi (Europe/Istanbul)
  if (!process.env.CRON_SECRET) {
    console.warn('⚠️ CRON_SECRET tanımlı değil → POST /api/notifications/cron kapalı. Render ücretsiz planında servis uyuduğunda bildirimler gecikir.');
  }
  require('./services/notificationScheduler').startPushScheduler();

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`> DietCo API ${PORT} portunda dinliyor`);
  });
}

if (require.main === module) {
  start();
}

module.exports = app;
module.exports.checkAuthSchema = checkAuthSchema;

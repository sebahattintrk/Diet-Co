-- DietCo / FitIntel — kanonik veritabanı şeması (PostgreSQL 13+)
-- ÖNEMLİ: Bu dosya YIKICI DEĞİLDİR. Hiçbir tabloyu DROP etmez, tekrar tekrar
-- çalıştırılabilir (idempotent). Canlı veritabanında güvenle çalışır.
-- Mevcut (eski) veritabanlarındaki eksik kolonlar için ayrıca sql/migration.sql çalıştırılır.
--
-- Çalıştırma:  npm run db:migrate   (schema.sql + migration.sql sırasıyla uygulanır)

CREATE TABLE IF NOT EXISTS users (
  id                      SERIAL PRIMARY KEY,
  name                    TEXT,
  email                   TEXT,
  password_hash           TEXT,
  auth_provider           TEXT DEFAULT 'email',
  google_sub              TEXT,
  apple_sub               TEXT,
  apple_refresh_token     TEXT,
  is_admin                BOOLEAN DEFAULT FALSE,
  -- E-posta sahipliği kanıtlandığında (OTP kodu veya Google/Apple) dolar. NULL = doğrulanmamış.
  email_verified_at       TIMESTAMPTZ,
  -- Artırıldığında bu kullanıcıya ait tüm oturum token'ları geçersiz olur
  session_version         INT NOT NULL DEFAULT 0,
  password_changed_at     TIMESTAMPTZ,

  -- Abonelik (tek doğruluk kaynağı: RevenueCat → /api/subscription/sync + webhook)
  is_premium              BOOLEAN DEFAULT FALSE,
  subscription_tier       VARCHAR(20) DEFAULT 'free',
  subscription_source     TEXT,
  subscription_product_id TEXT,
  subscription_expires_at TIMESTAMPTZ,
  subscription_synced_at  TIMESTAMPTZ,
  premium_expires_at      TIMESTAMPTZ,
  trial_ends_at           TIMESTAMPTZ,
  revenuecat_app_user_id  TEXT,

  -- Üçüncü taraf yapay zekâ (Google Gemini) ile veri paylaşımı için açık rıza (App Store 5.1.2(i))
  ai_consent_at           TIMESTAMPTZ,
  language                TEXT DEFAULT 'tr',

  -- Profil
  goal                    TEXT,
  gender                  TEXT,
  birth_date              DATE,
  age                     INT,
  height_cm               NUMERIC(5,2),
  weight_kg               NUMERIC(5,2),
  target_weight_kg        NUMERIC(5,2),
  waist_cm                NUMERIC(5,2),
  starting_waist_cm       NUMERIC(5,2),
  arm_cm                  NUMERIC(5,2),
  shoulder_cm             NUMERIC(5,2),
  right_leg_cm            NUMERIC(5,2),
  left_leg_cm             NUMERIC(5,2),
  chest_cm                NUMERIC(5,2),
  hip_cm                  NUMERIC(5,2),
  workout_days_per_week   INT DEFAULT 0,
  workout_hours_per_day   NUMERIC(4,2) DEFAULT 1.0,
  occupation              TEXT,
  work_activity_level     TEXT DEFAULT 'sedentary',
  activity_level          TEXT,

  -- Sağlık / güvenlik
  health_conditions       TEXT DEFAULT '',
  allergies               TEXT[] DEFAULT '{}',
  disliked_foods          TEXT[] DEFAULT '{}',
  budget                  NUMERIC(10,2),

  -- Hedefler
  bmr                     INT,
  tdee                    INT,
  calorie_target          INT,
  protein_target          INT,
  carbs_target            INT,
  fats_target             INT,

  -- Eski sayaç kolonları (geriye dönük uyumluluk; artık ai_usage tablosu kullanılır)
  daily_ai_count          INT DEFAULT 0,
  last_ai_date            DATE,

  is_onboarded            BOOLEAN DEFAULT TRUE,
  created_at              TIMESTAMPTZ DEFAULT NOW(),
  updated_at              TIMESTAMPTZ DEFAULT NOW()
);

-- 6 haneli e-posta kodları (kayıt doğrulama / eski hesap doğrulama / şifre sıfırlama).
-- Kodun kendisi değil HMAC özeti saklanır. Her e-posta + amaç için tek aktif satır.
CREATE TABLE IF NOT EXISTS email_codes (
  id            SERIAL PRIMARY KEY,
  email         TEXT NOT NULL,
  purpose       TEXT NOT NULL CHECK (purpose IN ('register', 'login', 'reset')),
  code_hash     TEXT NOT NULL,
  attempts      INT NOT NULL DEFAULT 0,
  payload       JSONB,
  expires_at    TIMESTAMPTZ NOT NULL,
  last_sent_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  send_count    INT NOT NULL DEFAULT 1,
  window_start  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  verified_at   TIMESTAMPTZ,
  consumed_at   TIMESTAMPTZ,
  created_at    TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (email, purpose)
);

CREATE TABLE IF NOT EXISTS meals (
  id              SERIAL PRIMARY KEY,
  name            TEXT NOT NULL UNIQUE,
  category        TEXT NOT NULL,
  calories        INT  NOT NULL,
  protein_g       NUMERIC(6,1) NOT NULL,
  carbs_g         NUMERIC(6,1) NOT NULL,
  fats_g          NUMERIC(6,1) NOT NULL,
  description     TEXT,
  image_url       TEXT,
  tags            TEXT[] DEFAULT '{}',
  serving_size_g  NUMERIC(6,1),
  prep_time_min   INT,
  ingredients     TEXT[] DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS meal_plans (
  id                  SERIAL PRIMARY KEY,
  user_id             INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan_date           DATE NOT NULL,
  breakfast_id        INT REFERENCES meals(id) ON DELETE SET NULL,
  lunch_id            INT REFERENCES meals(id) ON DELETE SET NULL,
  dinner_id           INT REFERENCES meals(id) ON DELETE SET NULL,
  snack_id            INT REFERENCES meals(id) ON DELETE SET NULL,
  breakfast_snapshot  JSONB,
  lunch_snapshot      JSONB,
  dinner_snapshot     JSONB,
  snack_snapshot      JSONB,
  breakfast_done      BOOLEAN DEFAULT FALSE,
  lunch_done          BOOLEAN DEFAULT FALSE,
  dinner_done         BOOLEAN DEFAULT FALSE,
  snack_done          BOOLEAN DEFAULT FALSE,
  language            TEXT DEFAULT 'tr',
  created_at          TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (user_id, plan_date)
);

CREATE TABLE IF NOT EXISTS daily_logs (
  id              SERIAL PRIMARY KEY,
  user_id         INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  log_date        DATE NOT NULL,
  weight_kg       NUMERIC(5,2),
  waist_cm        NUMERIC(5,2),
  water_ml        INT DEFAULT 0,
  calories_eaten  INT DEFAULT 0,
  protein_eaten   INT DEFAULT 0,
  compliance      INT DEFAULT 0,
  created_at      TIMESTAMPTZ DEFAULT NOW(),
  updated_at      TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (user_id, log_date)
);

CREATE TABLE IF NOT EXISTS food_logs (
  id          SERIAL PRIMARY KEY,
  user_id     INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  food_name   TEXT NOT NULL,
  calories    INT DEFAULT 0,
  protein_g   NUMERIC(7,1) DEFAULT 0,
  carbs_g     NUMERIC(7,1) DEFAULT 0,
  fats_g      NUMERIC(7,1) DEFAULT 0,
  log_date    DATE NOT NULL,
  source      TEXT DEFAULT 'ai_chat',
  session_id  TEXT,
  created_at  TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS chat_messages (
  id          SERIAL PRIMARY KEY,
  user_id     INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  session_id  TEXT,
  message     TEXT NOT NULL,
  sender      TEXT NOT NULL,
  created_at  TIMESTAMPTZ DEFAULT NOW()
);

-- Günlük yapay zekâ kullanım sayacı (03:00 Europe/Istanbul gün kuralı)
CREATE TABLE IF NOT EXISTS ai_usage (
  user_id        INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  usage_date     DATE NOT NULL,
  chats_started  INT NOT NULL DEFAULT 0,
  messages_sent  INT NOT NULL DEFAULT 0,
  updated_at     TIMESTAMPTZ DEFAULT NOW(),
  PRIMARY KEY (user_id, usage_date)
);

-- Sohbet (oturum) başına tur sayacı — tek sohbette en fazla 10 kullanıcı mesajı
CREATE TABLE IF NOT EXISTS ai_turns (
  id                 SERIAL PRIMARY KEY,
  user_id            INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  session_id         TEXT NOT NULL,
  turn_count         INT NOT NULL DEFAULT 0,
  last_charged_date  DATE,
  created_at         TIMESTAMPTZ DEFAULT NOW(),
  updated_at         TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (user_id, session_id)
);

-- Destek / geri bildirim mesajları (artık chat_messages tablosunu ve AI kotasını kirletmez)
CREATE TABLE IF NOT EXISTS support_messages (
  id          SERIAL PRIMARY KEY,
  user_id     INT REFERENCES users(id) ON DELETE SET NULL,
  name        TEXT,
  email       TEXT,
  subject     TEXT NOT NULL,
  message     TEXT NOT NULL,
  created_at  TIMESTAMPTZ DEFAULT NOW()
);

-- RevenueCat webhook kayıtları (tekrar eden olayları idempotent işlemek için)
CREATE TABLE IF NOT EXISTS subscription_events (
  id           SERIAL PRIMARY KEY,
  event_id     TEXT UNIQUE,
  user_id      INT REFERENCES users(id) ON DELETE SET NULL,
  app_user_id  TEXT,
  event_type   TEXT,
  environment  TEXT,
  payload      JSONB,
  created_at   TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS coupons (
  id            SERIAL PRIMARY KEY,
  code          TEXT NOT NULL UNIQUE,
  days_granted  INT DEFAULT 30,
  max_uses      INT,
  used_count    INT DEFAULT 0,
  is_active     BOOLEAN DEFAULT TRUE,
  created_at    TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS coupon_usages (
  id         SERIAL PRIMARY KEY,
  user_id    INT REFERENCES users(id) ON DELETE CASCADE,
  coupon_id  INT REFERENCES coupons(id) ON DELETE CASCADE,
  used_at    TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (user_id, coupon_id)
);

CREATE TABLE IF NOT EXISTS supplements (
  id                  SERIAL PRIMARY KEY,
  brand               TEXT NOT NULL,
  product_name        TEXT NOT NULL,
  category            TEXT NOT NULL,
  protein_per_serving NUMERIC(5,1),
  serving_size_g      NUMERIC(5,1),
  servings_per_pack   INT,
  price               NUMERIC(8,2) NOT NULL,
  currency            TEXT DEFAULT 'TRY',
  quality_score       NUMERIC(3,1) NOT NULL,
  price_performance   NUMERIC(4,2) NOT NULL,
  image_url           TEXT,
  tags                TEXT[] DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS progress_photos (
  id              SERIAL PRIMARY KEY,
  user_id         INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  photo_date      DATE NOT NULL DEFAULT CURRENT_DATE,
  file_path       TEXT NOT NULL,
  waist_cm        NUMERIC(5,2),
  notes           TEXT,
  ai_analysis     TEXT,
  ai_analysis_at  TIMESTAMPTZ,
  created_at      TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS meal_photos (
  id                  SERIAL PRIMARY KEY,
  user_id             INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  photo_date          DATE NOT NULL DEFAULT CURRENT_DATE,
  file_path           TEXT NOT NULL,
  ai_label            TEXT,
  estimated_kcal      INT,
  estimated_protein_g NUMERIC(5,1),
  estimated_carbs_g   NUMERIC(5,1),
  estimated_fats_g    NUMERIC(5,1),
  ai_notes            TEXT,
  user_label          TEXT,
  user_kcal           INT,
  user_protein_g      NUMERIC(5,1),
  created_at          TIMESTAMPTZ DEFAULT NOW()
);

-- Aynı gün plan yükseltmesinde AI Koç sayacı en fazla bir kez sıfırlanır (applyTier)
ALTER TABLE ai_usage ADD COLUMN IF NOT EXISTS upgrade_reset_tier TEXT;

-- ---------------------------------------------------------------------------
-- Push bildirimleri (Expo Push API → APNs / FCM)
-- ---------------------------------------------------------------------------
ALTER TABLE users ADD COLUMN IF NOT EXISTS notifications_enabled BOOLEAN NOT NULL DEFAULT TRUE;

-- Cihaz başına Expo push token'ı. Aynı token başka hesaba geçerse (çıkış → başka hesapla giriş)
-- sahibi güncellenir. DeviceNotRegistered alınan token'lar disabled_at ile pasifleşir.
CREATE TABLE IF NOT EXISTS push_tokens (
  id               SERIAL PRIMARY KEY,
  user_id          INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token            TEXT NOT NULL UNIQUE,
  platform         TEXT,
  device_name      TEXT,
  app_version      TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_success_at  TIMESTAMPTZ,
  last_error       TEXT,
  disabled_at      TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_push_tokens_active_user ON push_tokens (user_id) WHERE disabled_at IS NULL;

-- Aynı gün aynı bildirim bir kez gönderilir (zamanlayıcı birden fazla kez tetiklense de)
CREATE TABLE IF NOT EXISTS push_deliveries (
  id          BIGSERIAL PRIMARY KEY,
  user_id     INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  local_date  DATE NOT NULL,
  tag         TEXT NOT NULL,
  sent_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, local_date, tag)
);

-- Expo "ticket" kimlikleri: ~15 dk sonra receipt ile teslim durumu (DeviceNotRegistered,
-- InvalidCredentials vb.) kontrol edilir.
CREATE TABLE IF NOT EXISTS push_receipts (
  ticket_id   TEXT PRIMARY KEY,
  token       TEXT NOT NULL,
  user_id     INT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  checked_at  TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_push_receipts_pending ON push_receipts (created_at) WHERE checked_at IS NULL;

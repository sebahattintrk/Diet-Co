-- DietCo / FitIntel — canlı veritabanı geçişi (idempotent, yıkıcı değil)
-- Render PostgreSQL üzerinde güvenle tekrar tekrar çalıştırılabilir:
--   npm run db:migrate
-- veya
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f sql/schema.sql -f sql/migration.sql

BEGIN;

-- ---------------------------------------------------------------------------
-- 1) users: eksik kolonlar
-- ---------------------------------------------------------------------------
ALTER TABLE users ADD COLUMN IF NOT EXISTS name                    TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS email                   TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS password_hash           TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS auth_provider           TEXT DEFAULT 'email';
ALTER TABLE users ADD COLUMN IF NOT EXISTS google_sub              TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS apple_sub               TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS apple_refresh_token     TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS is_admin                BOOLEAN DEFAULT FALSE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS is_premium              BOOLEAN DEFAULT FALSE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS subscription_tier       VARCHAR(20) DEFAULT 'free';
ALTER TABLE users ADD COLUMN IF NOT EXISTS subscription_source     TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS subscription_product_id TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS subscription_expires_at TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS subscription_synced_at  TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS premium_expires_at      TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS trial_ends_at           TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS revenuecat_app_user_id  TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS ai_consent_at           TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS language                TEXT DEFAULT 'tr';
ALTER TABLE users ADD COLUMN IF NOT EXISTS goal                    TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS gender                  TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS birth_date              DATE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS age                     INT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS height_cm               NUMERIC(5,2);
ALTER TABLE users ADD COLUMN IF NOT EXISTS weight_kg               NUMERIC(5,2);
ALTER TABLE users ADD COLUMN IF NOT EXISTS target_weight_kg        NUMERIC(5,2);
ALTER TABLE users ADD COLUMN IF NOT EXISTS waist_cm                NUMERIC(5,2);
ALTER TABLE users ADD COLUMN IF NOT EXISTS starting_waist_cm       NUMERIC(5,2);
ALTER TABLE users ADD COLUMN IF NOT EXISTS arm_cm                  NUMERIC(5,2);
ALTER TABLE users ADD COLUMN IF NOT EXISTS shoulder_cm             NUMERIC(5,2);
ALTER TABLE users ADD COLUMN IF NOT EXISTS right_leg_cm            NUMERIC(5,2);
ALTER TABLE users ADD COLUMN IF NOT EXISTS left_leg_cm             NUMERIC(5,2);
ALTER TABLE users ADD COLUMN IF NOT EXISTS chest_cm                NUMERIC(5,2);
ALTER TABLE users ADD COLUMN IF NOT EXISTS hip_cm                  NUMERIC(5,2);
ALTER TABLE users ADD COLUMN IF NOT EXISTS workout_days_per_week   INT DEFAULT 0;
ALTER TABLE users ADD COLUMN IF NOT EXISTS workout_hours_per_day   NUMERIC(4,2) DEFAULT 1.0;
ALTER TABLE users ADD COLUMN IF NOT EXISTS occupation              TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS work_activity_level     TEXT DEFAULT 'sedentary';
ALTER TABLE users ADD COLUMN IF NOT EXISTS activity_level          TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS health_conditions       TEXT DEFAULT '';
ALTER TABLE users ADD COLUMN IF NOT EXISTS allergies               TEXT[] DEFAULT '{}';
ALTER TABLE users ADD COLUMN IF NOT EXISTS disliked_foods          TEXT[] DEFAULT '{}';
ALTER TABLE users ADD COLUMN IF NOT EXISTS budget                  NUMERIC(10,2);
ALTER TABLE users ADD COLUMN IF NOT EXISTS bmr                     INT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS tdee                    INT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS calorie_target          INT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS protein_target          INT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS carbs_target            INT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS fats_target             INT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS daily_ai_count          INT DEFAULT 0;
ALTER TABLE users ADD COLUMN IF NOT EXISTS last_ai_date            DATE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS is_onboarded            BOOLEAN DEFAULT TRUE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS created_at              TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE users ADD COLUMN IF NOT EXISTS updated_at              TIMESTAMPTZ DEFAULT NOW();

-- Geliştirme dönemi varsayılanı (is_premium DEFAULT TRUE) canlıda ücretsiz Pro demekti → kapat.
ALTER TABLE users ALTER COLUMN is_premium SET DEFAULT FALSE;
ALTER TABLE users ALTER COLUMN subscription_tier SET DEFAULT 'free';
UPDATE users SET subscription_tier = 'free' WHERE subscription_tier IS NULL OR subscription_tier NOT IN ('free','plus','pro');
-- is_premium artık yalnızca subscription_tier'ın aynasıdır (tek başına yetki vermez).
-- Doğrulanmış kaynağı olmayan ücretli kayıtlar uygulama tarafından 'free' sayılır ve ilk
-- /api/subscription/sync çağrısında RevenueCat'ten yeniden doğrulanır.
UPDATE users SET is_premium = (subscription_tier IN ('plus','pro'))
 WHERE is_premium IS DISTINCT FROM (subscription_tier IN ('plus','pro'));

-- Eski şemadaki kayıt akışını kıran kısıtlar (goal: weight_gain/weight_loss, NOT NULL alanlar)
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_goal_check;
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_gender_check;
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_activity_level_check;
ALTER TABLE users ALTER COLUMN age DROP NOT NULL;
ALTER TABLE users ALTER COLUMN gender DROP NOT NULL;
ALTER TABLE users ALTER COLUMN weight_kg DROP NOT NULL;
ALTER TABLE users ALTER COLUMN height_cm DROP NOT NULL;
ALTER TABLE users ALTER COLUMN activity_level DROP NOT NULL;
ALTER TABLE users ALTER COLUMN goal DROP NOT NULL;

-- disliked_foods / allergies eski veritabanında TEXT olabilir → TEXT[]'e çevir
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_name = 'users' AND column_name = 'disliked_foods' AND data_type = 'text'
  ) THEN
    ALTER TABLE users ALTER COLUMN disliked_foods DROP DEFAULT;
    ALTER TABLE users ALTER COLUMN disliked_foods TYPE TEXT[]
      USING CASE
        WHEN disliked_foods IS NULL OR btrim(disliked_foods) = '' THEN '{}'::text[]
        WHEN left(btrim(disliked_foods), 1) = '{' THEN disliked_foods::text[]
        ELSE string_to_array(disliked_foods, ',')
      END;
    ALTER TABLE users ALTER COLUMN disliked_foods SET DEFAULT '{}';
  END IF;
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_name = 'users' AND column_name = 'allergies' AND data_type = 'text'
  ) THEN
    ALTER TABLE users ALTER COLUMN allergies DROP DEFAULT;
    ALTER TABLE users ALTER COLUMN allergies TYPE TEXT[]
      USING CASE
        WHEN allergies IS NULL OR btrim(allergies) = '' THEN '{}'::text[]
        WHEN left(btrim(allergies), 1) = '{' THEN allergies::text[]
        ELSE string_to_array(allergies, ',')
      END;
    ALTER TABLE users ALTER COLUMN allergies SET DEFAULT '{}';
  END IF;
END $$;

-- E-posta büyük/küçük harf duyarsız benzersizlik (çift kayıt varsa geçişi durdurmaz, uyarı verir)
DO $$
BEGIN
  BEGIN
    CREATE UNIQUE INDEX IF NOT EXISTS ux_users_email_lower ON users (lower(email)) WHERE email IS NOT NULL;
  EXCEPTION WHEN unique_violation THEN
    RAISE NOTICE 'ux_users_email_lower oluşturulamadı: aynı e-postaya sahip birden fazla kullanıcı var. Elle temizleyip tekrar çalıştırın.';
  END;
END $$;
CREATE UNIQUE INDEX IF NOT EXISTS ux_users_apple_sub  ON users (apple_sub)  WHERE apple_sub IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS ux_users_google_sub ON users (google_sub) WHERE google_sub IS NOT NULL;

-- ---------------------------------------------------------------------------
-- 2) food_logs / chat_messages / daily_logs / meal_plans: eksik kolonlar
-- ---------------------------------------------------------------------------
ALTER TABLE food_logs ADD COLUMN IF NOT EXISTS carbs_g    NUMERIC(7,1) DEFAULT 0;
ALTER TABLE food_logs ADD COLUMN IF NOT EXISTS fats_g     NUMERIC(7,1) DEFAULT 0;
ALTER TABLE food_logs ADD COLUMN IF NOT EXISTS log_date   DATE;
ALTER TABLE food_logs ADD COLUMN IF NOT EXISTS source     TEXT DEFAULT 'ai_chat';
ALTER TABLE food_logs ADD COLUMN IF NOT EXISTS session_id TEXT;
ALTER TABLE food_logs ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();
UPDATE food_logs
   SET log_date = ((created_at AT TIME ZONE 'Europe/Istanbul') - INTERVAL '3 hours')::date
 WHERE log_date IS NULL AND created_at IS NOT NULL;

ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS session_id TEXT;
ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();

ALTER TABLE daily_logs ADD COLUMN IF NOT EXISTS weight_kg      NUMERIC(5,2);
ALTER TABLE daily_logs ADD COLUMN IF NOT EXISTS waist_cm       NUMERIC(5,2);
ALTER TABLE daily_logs ADD COLUMN IF NOT EXISTS water_ml       INT DEFAULT 0;
ALTER TABLE daily_logs ADD COLUMN IF NOT EXISTS calories_eaten INT DEFAULT 0;
ALTER TABLE daily_logs ADD COLUMN IF NOT EXISTS protein_eaten  INT DEFAULT 0;
ALTER TABLE daily_logs ADD COLUMN IF NOT EXISTS compliance     INT DEFAULT 0;
ALTER TABLE daily_logs ADD COLUMN IF NOT EXISTS updated_at     TIMESTAMPTZ DEFAULT NOW();

ALTER TABLE meal_plans ADD COLUMN IF NOT EXISTS language TEXT DEFAULT 'tr';

-- ---------------------------------------------------------------------------
-- 3) Eski destek mesajlarını AI kotasından çıkar (send-feedback bunları 'user' olarak yazıyordu)
-- ---------------------------------------------------------------------------
INSERT INTO support_messages (user_id, subject, message, created_at)
SELECT user_id, 'legacy_feedback', message, created_at
  FROM chat_messages
 WHERE sender = 'user' AND message LIKE '[DESTEK / GERİ BİLDİRİM]%'
   AND NOT EXISTS (
     SELECT 1 FROM support_messages s
      WHERE s.user_id = chat_messages.user_id AND s.created_at = chat_messages.created_at
   );
DELETE FROM chat_messages WHERE sender = 'user' AND message LIKE '[DESTEK / GERİ BİLDİRİM]%';

-- ---------------------------------------------------------------------------
-- 4) coupon_usages: (user_id, coupon_id) benzersizliği (ON CONFLICT için şart)
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  BEGIN
    CREATE UNIQUE INDEX IF NOT EXISTS ux_coupon_usages_user_coupon ON coupon_usages (user_id, coupon_id);
  EXCEPTION WHEN unique_violation THEN
    RAISE NOTICE 'ux_coupon_usages_user_coupon oluşturulamadı: tekrar eden kupon kullanımları var.';
  END;
END $$;

-- ---------------------------------------------------------------------------
-- 5) Performans indeksleri
-- ---------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_food_logs_user_date     ON food_logs (user_id, log_date DESC);
CREATE INDEX IF NOT EXISTS idx_chat_messages_session   ON chat_messages (user_id, session_id, created_at);
CREATE INDEX IF NOT EXISTS idx_daily_logs_user_date    ON daily_logs (user_id, log_date DESC);
CREATE INDEX IF NOT EXISTS idx_meal_plans_user_date    ON meal_plans (user_id, plan_date DESC);
CREATE INDEX IF NOT EXISTS idx_ai_turns_user_updated   ON ai_turns (user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_sub_events_user         ON subscription_events (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_progress_photos_user    ON progress_photos (user_id, photo_date DESC);
CREATE INDEX IF NOT EXISTS idx_meal_photos_user        ON meal_photos (user_id, created_at DESC);

-- ---------------------------------------------------------------------------
-- 6) E-posta doğrulama, şifre sıfırlama ve oturum iptali
-- ---------------------------------------------------------------------------
ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified_at   TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS session_version     INT NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN IF NOT EXISTS password_changed_at TIMESTAMPTZ;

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
CREATE INDEX IF NOT EXISTS idx_email_codes_expires ON email_codes (expires_at);

-- Google/Apple'a bağlı hesapların e-postası sağlayıcı tarafından doğrulanmıştır.
-- Yalnızca şifreyle açılmış eski hesaplar doğrulanmamış kalır: ilk girişte bir kez kodla
-- doğrulanırlar; gerçek e-posta sahibi kod/Google/Apple ile bu kaydı devralabilir.
UPDATE users SET email_verified_at = COALESCE(created_at, NOW())
 WHERE email_verified_at IS NULL AND (google_sub IS NOT NULL OR apple_sub IS NOT NULL);

COMMIT;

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

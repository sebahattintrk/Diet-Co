// backend/test/helpers/harness.js
// Gerçek express route'larını (abonelik senkronu, dashboard, beslenme planı) bellek içi sahte
// Postgres ve sahte RevenueCat REST API'si ile ayağa kaldırır. Hem backend testleri hem de
// frontend entegrasyon testi (frontend/test) bunu kullanır.
'use strict';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_secret_test_secret_test_secret_0123';
process.env.REVENUECAT_SECRET_API_KEY = 'sk_test_fake';
delete process.env.RENDER;

const path = require('path');
const http = require('http');

const SRC = path.join(__dirname, '..', '..', 'src');
const DAY = 24 * 60 * 60 * 1000;

// ───────────────────────── Sahte Postgres ─────────────────────────
function createFakeDb() {
  const users = new Map();
  const mealPlans = new Map();
  const log = [];

  // Açık kolon listeli SELECT: yalnızca listede adı geçen kolonlar döner (gerçek Postgres gibi).
  function project(row, selectList) {
    const out = {};
    for (const key of Object.keys(row)) {
      if (new RegExp(`\\b${key}\\b`).test(selectList)) out[key] = row[key];
    }
    return out;
  }

  async function query(sql, params = []) {
    const s = String(sql).replace(/\s+/g, ' ').trim();
    log.push(s);

    if (/pg_advisory_xact_lock/.test(s)) return { rows: [] };
    if (/^SELECT session_version FROM users WHERE id = \$1/.test(s)) {
      const u = users.get(Number(params[0]));
      return { rows: u ? [{ session_version: 0 }] : [] };
    }
    if (/^SELECT \* FROM users WHERE id = \$1/.test(s)) {
      const u = users.get(Number(params[0]));
      return { rows: u ? [{ ...u }] : [] };
    }
    let m = s.match(/^SELECT (.+?) FROM users WHERE id = \$1/);
    if (m) {
      const u = users.get(Number(params[0]));
      return { rows: u ? [project(u, m[1])] : [] };
    }
    if (/^UPDATE users SET subscription_tier = \$1::text/.test(s)) {
      const [tier, isPremium, productId, expiresAt, source, rcId, userId] = params;
      const u = users.get(Number(userId));
      if (!u) return { rows: [] };
      Object.assign(u, {
        subscription_tier: tier,
        is_premium: isPremium,
        subscription_product_id: productId,
        subscription_expires_at: expiresAt ? new Date(expiresAt) : null,
        subscription_source: source,
        subscription_synced_at: new Date(),
        revenuecat_app_user_id: u.revenuecat_app_user_id || rcId,
      });
      return { rows: [{ ...u }] };
    }
    if (/^INSERT INTO ai_usage/.test(s)) return { rows: [{ messages_sent: 0 }] };
    if (/FROM ai_usage/.test(s)) return { rows: [] };
    if (/FROM food_logs/.test(s)) {
      return { rows: [{ total_calories: 0, total_protein: 0, total_carbs: 0, total_fats: 0 }] };
    }
    if (/FROM daily_logs/.test(s)) return { rows: [] };
    if (/^SELECT \* FROM meal_plans WHERE user_id = \$1/.test(s)) {
      const p = mealPlans.get(Number(params[0]));
      return { rows: p ? [{ ...p }] : [] };
    }
    throw new Error(`fake db: işlenmeyen sorgu → ${s.slice(0, 160)}`);
  }

  const db = {
    query,
    withTransaction: async (fn) => fn({ query }),
    isTransientDbError: () => false,
    describeDbError: (e) => String(e?.message || e),
    pool: { end: async () => {} },
  };

  return { db, users, mealPlans, log };
}

function baseUser(id, extra = {}) {
  return {
    id,
    name: 'Ali Yılmaz',
    email: `user${id}@example.com`,
    created_at: new Date(Date.now() - 60 * DAY), // 14 günlük deneme bitmiş: plan yalnızca ücretliye açılır
    calorie_target: 2200,
    protein_target: 140,
    carbs_target: 220,
    fats_target: 70,
    goal: 'fat_loss',
    weight_kg: 80,
    height_cm: 180,
    birth_date: null,
    age: 30,
    gender: 'male',
    occupation: null,
    is_premium: false,
    subscription_tier: 'free',
    subscription_expires_at: null,
    subscription_source: null,
    subscription_product_id: null,
    subscription_synced_at: null,
    premium_expires_at: null,
    revenuecat_app_user_id: null,
    is_admin: false,
    ai_consent_at: new Date(),
    auth_provider: 'email',
    health_conditions: null,
    allergies: null,
    disliked_foods: null,
    waist_cm: null,
    arm_cm: null,
    shoulder_cm: null,
    right_leg_cm: null,
    left_leg_cm: null,
    chest_cm: null,
    hip_cm: null,
    workout_days_per_week: 3,
    session_version: 0,
    ...extra,
  };
}

function storedPlan(userId) {
  const snap = (slot, name) => ({
    slot,
    category: slot,
    name,
    description: 'test',
    calories: 500,
    protein_g: 35,
    carbs_g: 50,
    fats_g: 15,
    ingredients: ['yulaf'],
    tags: [],
  });
  return {
    id: 7000 + userId,
    user_id: userId,
    plan_date: new Date().toISOString().slice(0, 10),
    breakfast_snapshot: snap('breakfast', 'Yulaf lapası'),
    lunch_snapshot: snap('lunch', 'Izgara tavuk'),
    dinner_snapshot: snap('dinner', 'Somon'),
    snack_snapshot: snap('snack', 'Yoğurt'),
  };
}

// ───────────────────────── Sahte RevenueCat ─────────────────────────
// Ürün → entitlement eşlemesi RevenueCat panelindeki yapılandırmayı taklit eder.
function createFakeRevenueCat() {
  const state = {
    subscribers: new Map(), // appUserId → { entitlements, subscriptions }
    entitlementForProduct: { dietco_plus_monthly: 'plus', dietco_pro_monthly: 'pro' },
    restLagCalls: 0, // >0: REST API satın almayı henüz göstermez (RevenueCat gecikmesi)
    restCalls: 0,
  };

  function subscriber(appUserId) {
    const id = String(appUserId);
    if (!state.subscribers.has(id)) state.subscribers.set(id, { entitlements: {}, subscriptions: {} });
    return state.subscribers.get(id);
  }

  function purchase(appUserId, productId, { days = 30, now = Date.now() } = {}) {
    const sub = subscriber(appUserId);
    const expires = new Date(now + days * DAY).toISOString();
    const purchased = new Date(now).toISOString();
    sub.subscriptions[productId] = { expires_date: expires, purchase_date: purchased, is_sandbox: true };
    const entId = state.entitlementForProduct[productId];
    sub.entitlements[entId] = { expires_date: expires, product_identifier: productId, purchase_date: purchased };
  }

  function expire(appUserId, productId) {
    const sub = subscriber(appUserId);
    const past = new Date(Date.now() - DAY).toISOString();
    if (sub.subscriptions[productId]) sub.subscriptions[productId].expires_date = past;
    for (const ent of Object.values(sub.entitlements)) {
      if (ent.product_identifier === productId) ent.expires_date = past;
    }
  }

  // SDK'nın (cihazın) gördüğü CustomerInfo: satın alma anında yansır (REST gecikmesinden bağımsız)
  function customerInfo(appUserId, now = Date.now()) {
    const sub = subscriber(appUserId);
    const active = {};
    for (const [entId, ent] of Object.entries(sub.entitlements)) {
      if (Date.parse(ent.expires_date) > now) {
        active[entId] = { identifier: entId, isActive: true, productIdentifier: ent.product_identifier, expirationDate: ent.expires_date };
      }
    }
    const activeSubscriptions = Object.entries(sub.subscriptions)
      .filter(([, s]) => Date.parse(s.expires_date) > now)
      .map(([pid]) => pid);
    return { entitlements: { active, all: active }, activeSubscriptions, originalAppUserId: String(appUserId) };
  }

  function restResponse(appUserId) {
    state.restCalls++;
    if (state.restLagCalls > 0) {
      state.restLagCalls--;
      return { subscriber: { entitlements: {}, subscriptions: {} } };
    }
    return { subscriber: JSON.parse(JSON.stringify(subscriber(appUserId))) };
  }

  return { state, purchase, expire, customerInfo, restResponse, subscriber };
}

// ───────────────────────── Sunucu ─────────────────────────
let installed = null;

function installModules() {
  if (installed) return installed;
  const fake = createFakeDb();
  const dbPath = require.resolve(path.join(SRC, 'db'));
  require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fake.db };

  const rc = createFakeRevenueCat();
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const u = String(url);
    const m = u.match(/^https:\/\/api\.revenuecat\.com\/v1\/subscribers\/([^/?]+)/);
    if (m) {
      const body = JSON.stringify(rc.restResponse(decodeURIComponent(m[1])));
      return new Response(body, { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    return realFetch(url, init);
  };

  installed = { fake, rc };
  return installed;
}

async function startServer() {
  const { fake, rc } = installModules();
  const express = require('express');
  const { requireAuth, bindUserScope, signSessionToken } = require(path.join(SRC, 'middleware', 'auth'));

  const app = express();
  app.use(express.json());
  app.use('/api/subscription', require(path.join(SRC, 'routes', 'subscription')));
  app.use(['/api/dashboard', '/api/meal-plan'], requireAuth, bindUserScope);
  app.use('/api/dashboard', require(path.join(SRC, 'routes', 'dashboard')));
  app.use('/api/meal-plan', require(path.join(SRC, 'routes', 'mealPlan')));

  const server = http.createServer(app);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  return {
    baseUrl,
    db: fake,
    rc,
    addUser(id, extra) {
      fake.users.set(id, baseUser(id, extra));
      fake.mealPlans.set(id, storedPlan(id));
      return fake.users.get(id);
    },
    tokenFor: (id) => signSessionToken(id, 0),
    close: () => new Promise((r) => server.close(r)),
  };
}

// src/db, src/services/* tarafından yüklenmeden ÖNCE sahte DB/RevenueCat kurulmalı
installModules();

module.exports = { startServer, installModules, baseUser, createFakeDb, createFakeRevenueCat, DAY };

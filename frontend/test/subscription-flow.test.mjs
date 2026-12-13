// frontend/test/subscription-flow.test.mjs
// Entegrasyon testi: GERÇEK frontend kodu (userStore, subscription.ts, subscriptionSync.ts)
// + sahte RevenueCat SDK  ⇄  GERÇEK backend route'ları (/api/subscription/sync, /api/dashboard,
// /api/meal-plan) + bellek içi Postgres + sahte RevenueCat REST.
// Çalıştırma: cd frontend && npm test
import { test, describe, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { startServer, DAY } = require('../../backend/test/helpers/harness.js');

let srv;
let nextUserId = 500;
const realNow = Date.now;

before(async () => {
  srv = await startServer();
  globalThis.__apiBase = srv.baseUrl;
  globalThis.__rc = srv.rc;
});
after(async () => {
  Date.now = realNow;
  await srv.close();
});

let app = null;
afterEach(() => {
  Date.now = realNow;
  srv.rc.state.restLagCalls = 0;
  app?.sync.resetSubscriptionSync();
});

/** Yeni cihaz: boş AsyncStorage, RevenueCat önbelleği yok */
function freshDevice() {
  globalThis.__asyncStorage?.clear();
  globalThis.__rcDevice = undefined;
}

/** App.tsx açılışı: modüller yeniden yüklenir, hydrate → RevenueCat kimliği → abonelik uzlaştırma */
async function bootApp() {
  globalThis.__appGen++;
  const storeMod = await import('@/store/userStore');
  const sync = await import('@/services/subscriptionSync');
  const sub = await import('@/services/subscription');
  const { api } = await import('@/api/client');
  app = { useUserStore: storeMod.useUserStore, resolveSubscriptionTier: storeMod.resolveSubscriptionTier, sync, sub, api };
  await app.useUserStore.getState().hydrate();
  const uid = app.useUserStore.getState().user?.id;
  if (uid) {
    await sub.identifyPurchasesUser(uid);
    await sync.reconcileSubscription({ checkStore: true });
  }
  return app;
}

/** Giriş (LoginScreen → userStore.setAuth) + App.tsx'in oturum efekti */
async function login(id, dbExtra) {
  srv.addUser(id, dbExtra);
  freshDevice();
  await bootApp();
  await app.useUserStore.getState().setAuth(srv.tokenFor(id), { id, name: 'Ali Yılmaz', subscription_tier: 'free' });
  await app.sub.identifyPurchasesUser(id);
  await app.sync.reconcileSubscription({ checkStore: true });
}

/** PaywallModal.handlePurchase */
async function buy(tier) {
  const { storeTier } = await app.sub.purchaseTier(tier);
  return app.sync.reconcileSubscription({ storeTier: storeTier !== 'free' ? storeTier : null });
}

const badge = () => app.resolveSubscriptionTier(app.useUserStore.getState().user);

/** ProfileScreen odaklandı: fetchLiveProfile (/api/dashboard → setUser) + rozet */
async function openProfile() {
  const uid = app.useUserStore.getState().user.id;
  const res = await app.api.get(`/api/dashboard?userId=${uid}`);
  const fresh = res.data?.user || res.data;
  await app.useUserStore.getState().setUser(fresh);
  return badge();
}

/** PlanScreen odaklandı: /api/meal-plan + isUserPro / kilit kartı mantığı (PlanScreen.tsx) */
async function openPlan() {
  const user = app.useUserStore.getState().user;
  let data = null;
  let code = null;
  try {
    data = (await app.api.get(`/api/meal-plan/${user.id}`)).data;
  } catch (e) {
    code = e.response?.data?.code;
  }
  const isUserPro = Boolean(user?.is_premium || data?.isPro);
  const trialDaysLeft = typeof data?.trialDaysLeft === 'number' ? data.trialDaysLeft : 14;
  const locked = (!isUserPro && trialDaysLeft === 0) || code === 'TRIAL_EXPIRED';
  return { locked, meals: data?.meals?.length || 0, serverTier: data?.tier ?? null };
}

const dbTier = (id) => srv.db.users.get(id).subscription_tier;
const jumpMinutes = (min) => {
  const offset = min * 60 * 1000;
  const prev = Date.now;
  Date.now = () => prev() + offset;
};

describe('Senaryo 1: Plus satın alındı, dashboard henüz güncellenmeden Profil\'e dönüldü', () => {
  test('rozet free\'ye düşmez, plus kalır (RevenueCat REST gecikmesi + 5 dk sonra tekrar)', async () => {
    const id = nextUserId++;
    await login(id);
    srv.rc.state.restLagCalls = 1000; // sunucu satın almayı henüz göremiyor

    const r = await buy('plus');
    assert.equal(r.tier, 'plus');
    assert.equal(dbTier(id), 'free', 'ön koşul: DB henüz güncellenmedi');
    assert.equal(badge(), 'plus');

    assert.equal(await openProfile(), 'plus', 'sekme değişip Profil\'e dönünce');
    jumpMinutes(5); // eski 3 dakikalık koruma penceresinin dışı
    assert.equal(await openProfile(), 'plus', '5 dk sonra Profil\'e dönünce');

    // RevenueCat yetişti → ön plana dönüş uzlaştırması → DB de plus
    srv.rc.state.restLagCalls = 0;
    await app.sync.reconcileSubscription({ checkStore: true });
    assert.equal(dbTier(id), 'plus');
    assert.equal(await openProfile(), 'plus');
  });

  test('sunucu doğruladıktan sonra Profil\'e her dönüşte plus kalır (dashboard ezmez)', async () => {
    const id = nextUserId++;
    await login(id);
    await buy('plus');
    assert.equal(dbTier(id), 'plus');
    for (let i = 0; i < 3; i++) assert.equal(await openProfile(), 'plus', `${i + 1}. dönüş`);
  });
});

describe('Senaryo 2: Plus satın alındı (Pro değil) → rozet ve DB plus, asla pro değil', () => {
  test('eski kupon Pro hakkı olan hesap (ör. admin) Plus aldı', async () => {
    const id = nextUserId++;
    await login(id, { premium_expires_at: new Date(Date.now() + 20 * DAY) });
    const seen = [];
    await buy('plus');
    seen.push(badge(), dbTier(id));
    for (let i = 0; i < 3; i++) seen.push(await openProfile());
    assert.deepEqual(seen, ['plus', 'plus', 'plus', 'plus', 'plus']);
  });

  test('sandbox\'tan kalan Pro bitti, ardından Plus alındı → pro\'da takılı kalmaz', async () => {
    const id = nextUserId++;
    await login(id);
    srv.rc.state.restLagCalls = 1000;
    await buy('pro'); // daha önceki test satın alımı
    assert.equal(badge(), 'pro');
    srv.rc.expire(String(id), 'dietco_pro_monthly'); // sandbox aboneliği sona erdi
    await buy('plus');
    assert.equal(badge(), 'plus');
    srv.rc.state.restLagCalls = 0;
    await app.sync.reconcileSubscription({ checkStore: true });
    assert.equal(dbTier(id), 'plus');
    assert.equal(await openProfile(), 'plus');
  });
});

describe('Senaryo 3: Pro satın alındı → rozet ve DB pro', () => {
  test('pro', async () => {
    const id = nextUserId++;
    await login(id);
    await buy('pro');
    assert.equal(badge(), 'pro');
    assert.equal(dbTier(id), 'pro');
    assert.equal(await openProfile(), 'pro');
  });
});

describe('Senaryo 4: Uygulama kapatılıp açıldı → Geri Yükle\'ye basmadan plan korunur', () => {
  for (const tier of ['plus', 'pro']) {
    test(`${tier}: açılışta, Profil'de ve Plan sayfasında`, async () => {
      const id = nextUserId++;
      await login(id);
      await buy(tier);
      await openProfile();
      const plan0 = await openPlan();
      assert.equal(plan0.locked, false);

      // Uygulamayı kapat-aç (3 kez)
      for (let i = 0; i < 3; i++) {
        globalThis.__appGen++;
        const storeMod = await import('@/store/userStore');
        await storeMod.useUserStore.getState().hydrate();
        assert.equal(
          storeMod.resolveSubscriptionTier(storeMod.useUserStore.getState().user),
          tier,
          'hydrate sonrası (sunucuya sormadan önce) kayıtlı plan'
        );
        await bootApp();
        assert.equal(badge(), tier, 'açılış uzlaştırması sonrası');
        assert.equal(await openProfile(), tier, 'Profil');
        const plan = await openPlan();
        assert.equal(plan.locked, false, 'Plan sayfası kilitli olmamalı');
        assert.equal(plan.meals, 4, 'öğün planları gelmeli');
        assert.equal(plan.serverTier, tier);
      }
      assert.equal(globalThis.__rcDevice.restoreCalls, 0, 'Geri Yükle hiç çağrılmadı');
      assert.equal(globalThis.__rcDevice.configureCalls.every((c) => c === String(id)), true,
        'RevenueCat her açılışta anonim değil kullanıcı kimliğiyle başlatıldı');
    });
  }
});

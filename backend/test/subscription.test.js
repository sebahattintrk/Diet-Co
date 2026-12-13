// backend/test/subscription.test.js
// Çalıştırma: cd backend && npm test
'use strict';

const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { startServer, DAY } = require('./helpers/harness');

const {
  resolveTierFromSubscriber,
  effectiveTier,
} = require('../src/services/subscription');

const iso = (ms) => new Date(ms).toISOString();
const NOW = Date.now();

describe('RevenueCat → tier eşlemesi (resolveTierFromSubscriber)', () => {
  test('yalnızca Plus ürünü aktif → plus (asla pro değil)', () => {
    const r = resolveTierFromSubscriber({
      entitlements: { plus: { product_identifier: 'dietco_plus_monthly', expires_date: iso(NOW + 30 * DAY) } },
      subscriptions: { dietco_plus_monthly: { expires_date: iso(NOW + 30 * DAY) } },
    });
    assert.equal(r.tier, 'plus');
    assert.equal(r.productId, 'dietco_plus_monthly');
  });

  test('yalnızca Pro ürünü aktif → pro', () => {
    const r = resolveTierFromSubscriber({
      entitlements: { pro: { product_identifier: 'dietco_pro_monthly', expires_date: iso(NOW + 30 * DAY) } },
      subscriptions: { dietco_pro_monthly: { expires_date: iso(NOW + 30 * DAY) } },
    });
    assert.equal(r.tier, 'pro');
  });

  test('Plus ürünü yanlışlıkla "pro" entitlement\'ına bağlı → ürün kimliği kazanır: plus', () => {
    const r = resolveTierFromSubscriber({
      entitlements: { pro: { product_identifier: 'dietco_plus_monthly', expires_date: iso(NOW + 30 * DAY) } },
      subscriptions: { dietco_plus_monthly: { expires_date: iso(NOW + 30 * DAY) } },
    });
    assert.equal(r.tier, 'plus');
  });

  test('süresi dolmuş eski Pro (sandbox) + yeni Plus → plus', () => {
    const r = resolveTierFromSubscriber({
      entitlements: {
        pro: { product_identifier: 'dietco_pro_monthly', expires_date: iso(NOW - 60_000) },
        plus: { product_identifier: 'dietco_plus_monthly', expires_date: iso(NOW + 30 * DAY) },
      },
      subscriptions: {},
    });
    assert.equal(r.tier, 'plus');
  });

  test('iade edilmiş Pro entitlement\'ı hâlâ listelense bile plan vermez → plus', () => {
    const r = resolveTierFromSubscriber({
      entitlements: {
        pro: { product_identifier: 'dietco_pro_monthly', expires_date: iso(NOW + 20 * DAY) },
        plus: { product_identifier: 'dietco_plus_monthly', expires_date: iso(NOW + 30 * DAY) },
      },
      subscriptions: {
        dietco_pro_monthly: { expires_date: iso(NOW + 20 * DAY), refunded_at: iso(NOW - DAY) },
        dietco_plus_monthly: { expires_date: iso(NOW + 30 * DAY) },
      },
    });
    assert.equal(r.tier, 'plus');
  });

  test('ikisi de gerçekten aktif (Pro→Plus geçişi dönem sonuna ertelendi) → dönem sonuna kadar pro', () => {
    const r = resolveTierFromSubscriber({
      entitlements: {
        pro: { product_identifier: 'dietco_pro_monthly', expires_date: iso(NOW + 5 * DAY) },
        plus: { product_identifier: 'dietco_plus_monthly', expires_date: iso(NOW + 30 * DAY) },
      },
      subscriptions: {},
    });
    assert.equal(r.tier, 'pro');
  });
});

describe('effectiveTier', () => {
  const paidRow = {
    subscription_tier: 'plus',
    subscription_source: 'revenuecat',
    subscription_expires_at: new Date(NOW + 30 * DAY),
    premium_expires_at: null,
  };

  test('doğrulanmış Plus satırı → plus', () => {
    assert.equal(effectiveTier(paidRow), 'plus');
  });

  test('eski kupon Pro hakkı olsa bile doğrulanmış Plus → plus', () => {
    assert.equal(effectiveTier({ ...paidRow, premium_expires_at: new Date(NOW + 10 * DAY) }), 'plus');
  });

  test('subscription_source kolonu seçilmemiş satır sessizce free/pro DÖNMEZ, hata verir', () => {
    const { subscription_source, ...partial } = paidRow;
    assert.throws(() => effectiveTier(partial), /subscription_source/);
  });
});

describe('SQL denetimi: tier hesaplanan her kullanıcı sorgusu subscription_source içerir', () => {
  test('backend/src içinde subscription_tier seçip subscription_source seçmeyen sorgu yok', () => {
    const offenders = [];
    const walk = (dir) => {
      for (const f of fs.readdirSync(dir)) {
        const p = path.join(dir, f);
        if (fs.statSync(p).isDirectory()) walk(p);
        else if (p.endsWith('.js')) {
          const src = fs.readFileSync(p, 'utf8');
          const re = /SELECT\s+([\s\S]*?)\s+FROM\s+users\b/gi;
          let m;
          while ((m = re.exec(src))) {
            const cols = m[1];
            if (/\bsubscription_tier\b/.test(cols) && !/\bsubscription_source\b/.test(cols)) {
              offenders.push(`${path.relative(process.cwd(), p)}: SELECT ${cols.replace(/\s+/g, ' ').slice(0, 80)}…`);
            }
          }
        }
      }
    };
    walk(path.join(__dirname, '..', 'src'));
    assert.deepEqual(offenders, []);
  });
});

describe('Uçtan uca: satın alma → /api/subscription/sync → /api/dashboard → /api/meal-plan', () => {
  let srv;
  before(async () => {
    srv = await startServer();
  });
  after(async () => {
    await srv.close();
  });

  async function call(method, uid, url) {
    const res = await fetch(srv.baseUrl + url, {
      method,
      headers: { Authorization: `Bearer ${srv.tokenFor(uid)}`, 'Content-Type': 'application/json' },
      body: method === 'POST' ? '{}' : undefined,
    });
    return { status: res.status, body: await res.json() };
  }

  test('Plus satın alındı → DB, sync yanıtı ve dashboard: plus (ÜCRETSİZ\'e düşmez)', async () => {
    srv.addUser(101);
    srv.rc.purchase('101', 'dietco_plus_monthly');
    const sync = await call('POST', 101, '/api/subscription/sync');
    assert.equal(sync.body.tier, 'plus');
    assert.equal(srv.db.users.get(101).subscription_tier, 'plus');

    const dash = await call('GET', 101, '/api/dashboard?userId=101');
    assert.equal(dash.status, 200);
    assert.equal(dash.body.user.subscription_tier, 'plus');
    assert.equal(dash.body.user.is_premium, true);
    assert.equal(dash.body.user.isPro, false);
    assert.equal('subscription_source' in dash.body.user, false, 'iç alan istemciye sızmaz');
  });

  test('Eski kupon Pro hakkı olan hesap Plus aldı → dashboard rozeti PRO değil plus', async () => {
    srv.addUser(102, { premium_expires_at: new Date(Date.now() + 20 * DAY) });
    srv.rc.purchase('102', 'dietco_plus_monthly');
    await call('POST', 102, '/api/subscription/sync');
    const dash = await call('GET', 102, '/api/dashboard?userId=102');
    assert.equal(dash.body.user.subscription_tier, 'plus');
    assert.equal(dash.body.user.isPro, false);
  });

  test('Pro satın alındı → DB ve dashboard: pro', async () => {
    srv.addUser(103);
    srv.rc.purchase('103', 'dietco_pro_monthly');
    const sync = await call('POST', 103, '/api/subscription/sync');
    assert.equal(sync.body.tier, 'pro');
    assert.equal(srv.db.users.get(103).subscription_tier, 'pro');
    const dash = await call('GET', 103, '/api/dashboard?userId=103');
    assert.equal(dash.body.user.subscription_tier, 'pro');
  });

  test('Plan sayfası: ücretli kullanıcıya plan döner (deneme bitmiş hesapta 403 değil)', async () => {
    const plan = await call('GET', 101, '/api/meal-plan/101');
    assert.equal(plan.status, 200);
    assert.equal(plan.body.isPro, true);
    assert.equal(plan.body.tier, 'plus');
    assert.equal(plan.body.meals.length, 4);
  });

  test('Plan sayfası: DB henüz "free" iken (sync gelmeden) RevenueCat\'ten doğrulanır ve plan açılır', async () => {
    srv.addUser(104);
    srv.rc.purchase('104', 'dietco_pro_monthly');
    const plan = await call('GET', 104, '/api/meal-plan/104');
    assert.equal(plan.status, 200);
    assert.equal(plan.body.tier, 'pro');
  });

  test('Ücretsiz ve denemesi bitmiş kullanıcı → plan kilitli (403 TRIAL_EXPIRED)', async () => {
    srv.addUser(105);
    const plan = await call('GET', 105, '/api/meal-plan/105');
    assert.equal(plan.status, 403);
    assert.equal(plan.body.code, 'TRIAL_EXPIRED');
  });

  test('Abonelik süresi bitince → free (kalıcılık süresi aboneliğe bağlı)', async () => {
    srv.addUser(106);
    srv.rc.purchase('106', 'dietco_plus_monthly');
    await call('POST', 106, '/api/subscription/sync');
    srv.rc.expire('106', 'dietco_plus_monthly');
    const sync = await call('POST', 106, '/api/subscription/sync');
    assert.equal(sync.body.tier, 'free');
    const dash = await call('GET', 106, '/api/dashboard?userId=106');
    assert.equal(dash.body.user.subscription_tier, 'free');
  });
});

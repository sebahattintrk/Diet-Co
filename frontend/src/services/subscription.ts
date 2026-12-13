// frontend/src/services/subscription.ts
// RevenueCat + App Store aboneliklerinin TEK yönetim noktası.
//  - SDK yalnızca bir kez yapılandırılır; logIn her zaman configure tamamlandıktan sonra çalışır.
//  - Paketler ürün kimliğine göre birebir eşlenir (dietco_plus_monthly / dietco_pro_monthly).
//  - Satın alma / geri yükleme / müşteri bilgisi güncellemesi sonrası backend
//    POST /api/subscription/sync çağrılır; backend tier'ı RevenueCat'ten doğrular.
import { Linking, Platform } from 'react-native';
import Purchases, {
  CustomerInfo,
  LOG_LEVEL,
  PurchasesOfferings,
  PurchasesPackage,
} from 'react-native-purchases';
import { api } from '@/api/client';

export type PaidTier = 'plus' | 'pro';
export type Tier = 'free' | PaidTier;

export const PRODUCT_IDS: Record<PaidTier, string> = {
  plus: 'dietco_plus_monthly',
  pro: 'dietco_pro_monthly',
};

const ENTITLEMENT_TIERS: Record<string, PaidTier> = {
  pro: 'pro',
  diet_co_pro: 'pro',
  dietco_pro: 'pro',
  plus: 'plus',
  diet_co_plus: 'plus',
  dietco_plus: 'plus',
};

const REVENUECAT_IOS_KEY = process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY || 'appl_arLqcBjRTENWqXqcRVbxTSRAsQb';
const REVENUECAT_ANDROID_KEY = process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY || '';

let configurePromise: Promise<boolean> | null = null;
let identifiedUserId: string | null = null;
// Devam eden logIn/logOut işlemi. Satın alma ve geri yükleme bunu BEKLER; aksi halde
// girişten hemen sonra yapılan satın alma anonim RevenueCat kimliğine yazılabilir ve
// backend (/api/subscription/sync) kullanıcıyı "free" görürdü.
let identityOp: Promise<void> = Promise.resolve();
let requestedUserId: string | null = null;

// appUserID biliniyorsa SDK doğrudan o kimlikle başlatılır: arada anonim bir RevenueCat
// kimliği oluşmaz. Anonim kimlik açılışta mağaza işlemlerini kendi adına gönderirse
// (RevenueCat "Transfer" davranışı) abonelik oturumdaki kullanıcıdan koparılıyor, sunucu
// kullanıcıyı "free" görüyordu ve kullanıcı her seferinde "Geri Yükle"ye basmak zorunda kalıyordu.
export function configurePurchases(appUserID?: string | null): Promise<boolean> {
  if (configurePromise) return configurePromise;
  configurePromise = (async () => {
    try {
      const apiKey = Platform.OS === 'ios' ? REVENUECAT_IOS_KEY : REVENUECAT_ANDROID_KEY;
      if (!apiKey) return false;
      if (__DEV__) Purchases.setLogLevel(LOG_LEVEL.DEBUG);
      Purchases.configure(appUserID ? { apiKey, appUserID } : { apiKey });
      return true;
    } catch (err) {
      console.log('RevenueCat başlatılamadı:', err);
      return false;
    }
  })();
  return configurePromise;
}

export function identifyPurchasesUser(userId: number | string | null | undefined): Promise<void> {
  if (!userId) return identityOp;
  const id = String(userId);
  requestedUserId = id;
  // Henüz yapılandırılmadıysa SDK'yı hemen bu kimlikle başlat (anonim ara kimlik yok)
  configurePurchases(id);
  identityOp = identityOp.then(async () => {
    const ok = await configurePurchases();
    if (!ok) return;
    try {
      if ((await Purchases.getAppUserID()) === id) {
        identifiedUserId = id;
        return;
      }
      await Purchases.logIn(id);
      identifiedUserId = id;
    } catch (err) {
      console.log('RevenueCat logIn hatası:', err);
    }
  });
  return identityOp;
}

export function logoutPurchasesUser(): Promise<void> {
  requestedUserId = null;
  identityOp = identityOp.then(async () => {
    identifiedUserId = null;
    const ok = await configurePurchases();
    if (!ok) return;
    try {
      const anonymous = await Purchases.isAnonymous();
      if (!anonymous) await Purchases.logOut();
    } catch (_) {
      // Zaten anonimse RevenueCat hata fırlatır; yok sayılır
    }
  });
  return identityOp;
}

// Satın alma / geri yükleme öncesi: RevenueCat kimliği oturumdaki kullanıcıyla eşleşmeli.
async function ensureIdentified(): Promise<void> {
  await identityOp;
  // logIn ağ hatasıyla başarısız olduysa bir kez daha dene
  if (!identifiedUserId && requestedUserId) await identifyPurchasesUser(requestedUserId);
  if (!identifiedUserId || identifiedUserId !== requestedUserId) {
    throw new Error('Mağaza hesabı oturumla eşleştirilemedi. Lütfen uygulamayı kapatıp açarak tekrar dene.');
  }
}

export function tierFromProductId(productId?: string | null): PaidTier | null {
  const pid = String(productId || '').toLowerCase().split(':')[0];
  if (!pid) return null;
  if (pid === PRODUCT_IDS.pro) return 'pro';
  if (pid === PRODUCT_IDS.plus) return 'plus';
  if (/(^|[_.\-])pro([_.\-]|$)/.test(pid)) return 'pro';
  if (/(^|[_.\-])plus([_.\-]|$)/.test(pid)) return 'plus';
  return null;
}

export function resolveTierFromCustomerInfo(info?: CustomerInfo | null): Tier {
  const active = info?.entitlements?.active || {};
  let tier: Tier = 'free';
  for (const [entId, ent] of Object.entries(active)) {
    const t = tierFromProductId((ent as any)?.productIdentifier) || ENTITLEMENT_TIERS[entId.toLowerCase()] || null;
    if (t === 'pro') return 'pro';
    if (t === 'plus') tier = 'plus';
  }
  if (tier === 'free') {
    for (const pid of info?.activeSubscriptions || []) {
      const t = tierFromProductId(pid);
      if (t === 'pro') return 'pro';
      if (t === 'plus') tier = 'plus';
    }
  }
  return tier;
}

function allPackages(offerings: PurchasesOfferings | null): PurchasesPackage[] {
  if (!offerings) return [];
  const list: PurchasesPackage[] = [...(offerings.current?.availablePackages || [])];
  for (const off of Object.values(offerings.all || {})) {
    for (const p of off.availablePackages || []) {
      if (!list.some((x) => x.product.identifier === p.product.identifier)) list.push(p);
    }
  }
  return list;
}

// Paketleri ürün kimliğine göre BİREBİR eşler (yanlış pakete ödeme alınmasını önler).
export async function loadTierPackages(): Promise<{ plus: PurchasesPackage | null; pro: PurchasesPackage | null }> {
  const ok = await configurePurchases();
  if (!ok) return { plus: null, pro: null };
  const offerings = await Purchases.getOfferings();
  const pkgs = allPackages(offerings);
  const find = (tier: PaidTier) =>
    pkgs.find((p) => p.product.identifier.toLowerCase().split(':')[0] === PRODUCT_IDS[tier]) || null;
  return { plus: find('plus'), pro: find('pro') };
}

export type SyncResult = {
  tier: Tier;
  user?: any;
  verified: boolean;
  /** Sunucudaki güncel AI Koç kotası (yükseltmede sayaç sıfırlanmış olarak döner) */
  quota?: any;
  /** Bu senkronizasyon gerçek bir üst plana geçişi kaydetti mi */
  upgraded?: boolean;
};

const TIER_RANK: Record<Tier, number> = { free: 0, plus: 1, pro: 2 };

// Backend'e "RevenueCat'ten doğrula ve kaydet" der. Backend istemciye değil RevenueCat'e güvenir.
export async function syncSubscriptionWithBackend(): Promise<SyncResult> {
  try {
    const res = await api.post('/api/subscription/sync', {});
    return {
      tier: (res.data?.tier as Tier) || 'free',
      user: res.data?.user,
      verified: true,
      quota: res.data?.quota,
      upgraded: Boolean(res.data?.upgraded),
    };
  } catch (err: any) {
    const data = err?.response?.data;
    return { tier: (data?.tier as Tier) || 'free', user: data?.user, verified: false };
  }
}

/**
 * Satın almadan hemen sonra RevenueCat yeni planı birkaç saniye geç gösterebilir
 * (özellikle Sandbox'ta Plus → Pro). Sunucu beklenen planı görene kadar kısa aralıklarla tekrar dener.
 */
export async function syncUntilTier(expected: Tier, attempts = 4): Promise<SyncResult> {
  let result = await syncSubscriptionWithBackend();
  for (let i = 1; i < attempts && TIER_RANK[result.tier] < TIER_RANK[expected]; i++) {
    await new Promise((r) => setTimeout(r, 1500 * i));
    result = await syncSubscriptionWithBackend();
  }
  return result;
}

export async function purchaseTier(tier: PaidTier, pkg?: PurchasesPackage | null) {
  const ok = await configurePurchases();
  if (!ok) throw new Error('Mağaza bağlantısı başlatılamadı.');
  await ensureIdentified();
  const target = pkg || (await loadTierPackages())[tier];
  if (!target) {
    throw new Error('Abonelik paketi şu an yüklenemedi. Lütfen birazdan tekrar dene.');
  }
  if (target.product.identifier.toLowerCase().split(':')[0] !== PRODUCT_IDS[tier]) {
    throw new Error('Paket eşleşmesi doğrulanamadı.');
  }
  const { customerInfo } = await Purchases.purchasePackage(target);
  return { customerInfo, storeTier: resolveTierFromCustomerInfo(customerInfo) };
}

export async function restorePurchases() {
  const ok = await configurePurchases();
  if (!ok) throw new Error('Mağaza bağlantısı başlatılamadı.');
  await ensureIdentified();
  const customerInfo = await Purchases.restorePurchases();
  return { customerInfo, storeTier: resolveTierFromCustomerInfo(customerInfo) };
}

/**
 * Cihazdaki mağazanın (RevenueCat SDK) bu oturumdaki kullanıcı için gördüğü plan.
 * SDK henüz oturumdaki kullanıcıyla eşleşmediyse veya okunamazsa null döner.
 */
export async function getStoreTier(): Promise<Tier | null> {
  try {
    if (!(await configurePurchases())) return null;
    await identityOp;
    if (!identifiedUserId || identifiedUserId !== requestedUserId) return null;
    return resolveTierFromCustomerInfo(await Purchases.getCustomerInfo());
  } catch (_) {
    return null;
  }
}

/**
 * "Geri Yükle"nin kullanıcıya hiçbir şey sormadan yapılan karşılığı: cihazdaki App Store
 * işlemlerini oturumdaki kullanıcı kimliğiyle RevenueCat'e yeniden gönderir. Abonelik başka
 * (ör. anonim) bir RevenueCat kimliğine bağlı kaldıysa bu kullanıcıya geri bağlanır ve
 * sunucu doğrulaması düzelir. Apple ID girişi istemez.
 */
export async function resyncStorePurchases(): Promise<Tier | null> {
  try {
    if (!(await configurePurchases())) return null;
    await ensureIdentified();
    await Purchases.syncPurchases();
    await Purchases.invalidateCustomerInfoCache().catch(() => {});
    return resolveTierFromCustomerInfo(await Purchases.getCustomerInfo());
  } catch (err) {
    console.log('RevenueCat sessiz senkronizasyon hatası:', err);
    return null;
  }
}

// ── Teklif kodları (App Store Connect "Offer Codes" / Google Play promosyon kodları) ──
// Kod uygulama içinde girilir, kullanım Apple/Google'ın resmi ekranında tamamlanır
// (App Store 3.1.1: uygulamaya özel kupon ile dijital içerik açılmaz).
// Not: Purchases.presentCodeRedemptionSheet() açık bir RN Modal (paywall) üzerindeyken
// iOS'ta sessizce hiçbir şey göstermiyordu; resmi kullanım bağlantısı her durumda açılır.
export const APP_STORE_APP_ID = '6811011668';
const ANDROID_PACKAGE = 'com.dietco.app';

export function normalizeOfferCode(raw: string): string {
  return String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 64);
}

export function offerCodeRedeemUrl(code: string): string {
  const c = encodeURIComponent(normalizeOfferCode(code));
  if (Platform.OS === 'android') {
    return c
      ? `https://play.google.com/redeem?code=${c}`
      : `https://play.google.com/store/apps/details?id=${ANDROID_PACKAGE}`;
  }
  return `https://apps.apple.com/redeem?ctx=offercodes&id=${APP_STORE_APP_ID}${c ? `&code=${c}` : ''}`;
}

/** Kodu Apple/Google'ın resmi kullanım ekranında açar. Açılamazsa false döner. */
export async function redeemOfferCode(code: string): Promise<boolean> {
  try {
    await Linking.openURL(offerCodeRedeemUrl(code));
    return true;
  } catch (_) {
    // Bağlantı açılamazsa iOS'un yerel ekranını dene
    if (Platform.OS !== 'ios') return false;
    return presentOfferCodeSheet();
  }
}

// iOS yerel teklif kodu ekranı (yalnızca üstte açık modal yokken görünür)
export async function presentOfferCodeSheet(): Promise<boolean> {
  if (Platform.OS !== 'ios') return false;
  const ok = await configurePurchases();
  if (!ok) return false;
  try {
    await Purchases.presentCodeRedemptionSheet();
    return true;
  } catch (_) {
    return false;
  }
}

/**
 * Kod mağazada kullanıldıktan sonra uygulamaya dönülünce çağrılır: RevenueCat önbelleğini
 * tazeler, yeni işlemi eşitler ve backend'in tier'ı RevenueCat'ten doğrulamasını ister.
 */
export async function refreshAfterOfferCode(): Promise<SyncResult> {
  try {
    if (await configurePurchases()) {
      await ensureIdentified();
      await Purchases.invalidateCustomerInfoCache().catch(() => {});
      await Purchases.syncPurchases().catch(() => {});
    }
  } catch (_) {}
  return syncSubscriptionWithBackend();
}

export async function openManageSubscriptions(): Promise<void> {
  const ok = await configurePurchases();
  if (ok) {
    try {
      await Purchases.showManageSubscriptions();
      return;
    } catch (_) {}
  }
  await Linking.openURL('https://apps.apple.com/account/subscriptions');
}

// Mağaza tarafında yenileme/iptal/aile paylaşımı değişikliklerinde backend'i güncel tutar.
// RevenueCat müşteri bilgisi her değiştiğinde (satın alma, yenileme, iptal, geri yükleme,
// uygulama dışında teklif kodu) mağazanın bildirdiği planla çağrılır. Senkronizasyonu çağıran
// taraf (subscriptionSync.reconcileSubscription) yapar.
export function addCustomerInfoSyncListener(onChange: (storeTier: Tier) => void): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const listener = (info: CustomerInfo) => {
    const storeTier = resolveTierFromCustomerInfo(info);
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => onChange(storeTier), 800);
  };
  let attached = false;
  let disposed = false;
  configurePurchases().then((ok) => {
    if (ok && !disposed) {
      Purchases.addCustomerInfoUpdateListener(listener);
      attached = true;
    }
  });
  return () => {
    disposed = true;
    if (timer) clearTimeout(timer);
    if (attached) Purchases.removeCustomerInfoUpdateListener(listener);
  };
}

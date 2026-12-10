// frontend/src/services/subscription.ts
// RevenueCat + App Store aboneliklerinin TEK yönetim noktası.
//  - SDK yalnızca bir kez yapılandırılır; logIn her zaman configure tamamlandıktan sonra çalışır.
//  - Paketler ürün kimliğine göre birebir eşlenir (dietco_plus_monthly / dietco_pro_monthly).
//  - Satın alma / geri yükleme / müşteri bilgisi güncellemesi sonrası backend
//    POST /api/subscription/sync çağrılır; backend tier'ı RevenueCat'ten doğrular.
import { Platform } from 'react-native';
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

export function configurePurchases(): Promise<boolean> {
  if (configurePromise) return configurePromise;
  configurePromise = (async () => {
    try {
      const apiKey = Platform.OS === 'ios' ? REVENUECAT_IOS_KEY : REVENUECAT_ANDROID_KEY;
      if (!apiKey) return false;
      if (__DEV__) Purchases.setLogLevel(LOG_LEVEL.DEBUG);
      Purchases.configure({ apiKey });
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
  identityOp = identityOp.then(async () => {
    const ok = await configurePurchases();
    if (!ok) return;
    try {
      if (identifiedUserId === id && (await Purchases.getAppUserID()) === id) return;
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
};

// Backend'e "RevenueCat'ten doğrula ve kaydet" der. Backend istemciye değil RevenueCat'e güvenir.
export async function syncSubscriptionWithBackend(): Promise<SyncResult> {
  try {
    const res = await api.post('/api/subscription/sync', {});
    return { tier: (res.data?.tier as Tier) || 'free', user: res.data?.user, verified: true };
  } catch (err: any) {
    const data = err?.response?.data;
    return { tier: (data?.tier as Tier) || 'free', user: data?.user, verified: false };
  }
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

// App Store Connect "Offer Codes" (kupon yerine Apple'ın resmi teklif kodu ekranı)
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

export async function openManageSubscriptions(): Promise<void> {
  const ok = await configurePurchases();
  if (ok) {
    try {
      await Purchases.showManageSubscriptions();
      return;
    } catch (_) {}
  }
  const { Linking } = require('react-native');
  await Linking.openURL('https://apps.apple.com/account/subscriptions');
}

// Mağaza tarafında yenileme/iptal/aile paylaşımı değişikliklerinde backend'i güncel tutar.
export function addCustomerInfoSyncListener(onSynced: (result: SyncResult) => void): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const listener = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(async () => {
      const result = await syncSubscriptionWithBackend();
      onSynced(result);
    }, 1500);
  };
  let attached = false;
  configurePurchases().then((ok) => {
    if (ok) {
      Purchases.addCustomerInfoUpdateListener(listener);
      attached = true;
    }
  });
  return () => {
    if (timer) clearTimeout(timer);
    if (attached) Purchases.removeCustomerInfoUpdateListener(listener);
  };
}

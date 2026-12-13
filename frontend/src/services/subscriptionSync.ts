// frontend/src/services/subscriptionSync.ts
// Abonelik durumunun TEK uzlaştırma noktası: satın alma, geri yükleme, uygulama açılışı,
// ön plana dönüş ve RevenueCat müşteri bilgisi değişikliği buradan geçer.
//
// Sorun: satın almanın hemen ardından RevenueCat REST API yeni planı birkaç saniye geç
// gösterebiliyor. Sunucu bu arada "doğrulandı: eski plan" döndürüyor ve ekranlar
// "Geri Yükle"ye basılana kadar eski planda kalıyordu.
//
// Çözüm: mağaza (StoreKit/RevenueCat SDK) yeni planı onayladıysa ekranda hemen o plan
// gösterilir; arka planda sunucu doğrulayana kadar artan aralıklarla yeniden senkronize edilir.
// AI kotası gibi yetkiler her zaman sunucuda uygulanır (istemci kendini Pro yapamaz).
import { useUserStore } from '@/store/userStore';
import { emitAppEvent } from '@/services/appEvents';
import {
  getStoreTier,
  resyncStorePurchases,
  syncSubscriptionWithBackend,
  type SyncResult,
  type Tier,
} from '@/services/subscription';

const RANK: Record<Tier, number> = { free: 0, plus: 1, pro: 2 };
const RETRY_DELAYS_MS = [2000, 4000, 8000, 15000, 30000, 60000];
// Sessiz mağaza senkronizasyonu (syncPurchases) en fazla bu sıklıkta yapılır
const HEAL_MIN_INTERVAL_MS = 60_000;
let lastHealAt = 0;

let retryTimer: ReturnType<typeof setTimeout> | null = null;
let pendingStoreTier: Tier | null = null;
let inFlight: Promise<ReconcileResult> | null = null;

export type ReconcileResult = {
  /** Ekranda gösterilen plan */
  tier: Tier;
  /** Sunucunun doğruladığı plan */
  verifiedTier: Tier;
  /** Sunucuya ulaşıldı mı */
  verified: boolean;
  /** Sunucu henüz mağazanın onayladığı plana yetişmedi */
  pendingVerification: boolean;
  sync: SyncResult;
};

async function applyResult(sync: SyncResult, storeTier: Tier | null): Promise<ReconcileResult> {
  const store = useUserStore.getState();
  const serverTier: Tier = sync.tier || 'free';
  const shownTier: Tier = storeTier && RANK[storeTier] > RANK[serverTier] ? storeTier : serverTier;
  store.setPendingTier(shownTier !== serverTier ? shownTier : null);

  // Abonelik alanlarını yazan TEK yer (bkz. userStore.SUBSCRIPTION_FIELDS)
  if (sync.user) {
    await store.setUser(
      { ...sync.user, subscription_tier: shownTier, is_premium: undefined, isPro: undefined },
      { subscription: true }
    );
  } else if (store.user && (sync.verified || (storeTier && storeTier !== 'free'))) {
    await store.setSubscriptionTier(shownTier);
  }

  emitAppEvent('subscriptionSynced', {
    tier: shownTier,
    verifiedTier: serverTier,
    quota: sync.quota,
    upgraded: sync.upgraded,
  });

  return {
    tier: shownTier,
    verifiedTier: serverTier,
    verified: sync.verified,
    pendingVerification: shownTier !== serverTier,
    sync,
  };
}

function scheduleRetry(attempt: number) {
  if (retryTimer) clearTimeout(retryTimer);
  if (!pendingStoreTier || attempt >= RETRY_DELAYS_MS.length) {
    pendingStoreTier = null;
    useUserStore.getState().setPendingTier(null);
    return;
  }
  retryTimer = setTimeout(async () => {
    retryTimer = null;
    const target = pendingStoreTier;
    if (!target || !useUserStore.getState().token) return;
    const sync = await syncWithSelfHeal(target);
    const r = await applyResult(sync, target);
    if (r.pendingVerification) scheduleRetry(attempt + 1);
    else pendingStoreTier = null;
  }, RETRY_DELAYS_MS[attempt]);
}

/**
 * Sunucu, mağazanın onayladığından düşük bir plan doğruladıysa (abonelik RevenueCat'te başka
 * bir kimliğe bağlı kalmış), "Geri Yükle"yi kullanıcı yerine sessizce yapar ve yeniden doğrular.
 * Kullanıcının her açılışta "Satın Alımları Geri Yükle"ye basması gerekmez.
 */
async function syncWithSelfHeal(storeTier: Tier | null): Promise<SyncResult> {
  const sync = await syncSubscriptionWithBackend();
  if (!sync.verified || !storeTier || RANK[storeTier] <= RANK[sync.tier || 'free']) return sync;
  if (Date.now() - lastHealAt < HEAL_MIN_INTERVAL_MS) return sync;
  lastHealAt = Date.now();
  const healedStoreTier = await resyncStorePurchases();
  if (!healedStoreTier || healedStoreTier === 'free') return sync;
  return syncSubscriptionWithBackend();
}

/**
 * Mağazanın SON raporu esas alınır (yalnızca yukarı giden "en yüksek plan" değil): daha önce görülen
 * bir Pro, ardından gelen Plus raporunu ezmez. null = bilinmiyor (mevcut bekleyen plan korunur).
 */
function noteStoreReport(tier: Tier | null | undefined) {
  if (tier === null || tier === undefined) return;
  pendingStoreTier = tier === 'free' ? null : tier;
}

/**
 * Sunucuyla abonelik durumunu uzlaştırır ve global store'a yazar.
 * storeTier: mağazanın (CustomerInfo / satın alma sonucu) bildirdiği plan, biliniyorsa.
 * checkStore: storeTier verilmediyse cihazdaki mağazaya (RevenueCat SDK) sorulur
 *             (uygulama açılışı / ön plana dönüş).
 */
export function reconcileSubscription(
  opts: { storeTier?: Tier | null; checkStore?: boolean } = {}
): Promise<ReconcileResult> {
  let storeTier = opts.storeTier ?? null;
  noteStoreReport(storeTier);

  const run = async () => {
    if (!storeTier && opts.checkStore) {
      storeTier = await getStoreTier();
      noteStoreReport(storeTier);
    }
    const effectiveStoreTier = pendingStoreTier && RANK[pendingStoreTier] > 0 ? pendingStoreTier : storeTier;
    const sync = await syncWithSelfHeal(effectiveStoreTier);
    const r = await applyResult(sync, effectiveStoreTier);
    if (r.pendingVerification) scheduleRetry(0);
    else {
      pendingStoreTier = null;
      if (retryTimer) clearTimeout(retryTimer);
      retryTimer = null;
    }
    return r;
  };

  // Aynı anda gelen çağrıları birleştir (dinleyici + paywall + AppState)
  const chained = (inFlight ? inFlight.catch(() => null).then(run) : run()).finally(() => {
    if (inFlight === chained) inFlight = null;
  });
  inFlight = chained;
  return chained;
}

/** Çıkışta bekleyen yeniden denemeleri iptal eder. */
export function resetSubscriptionSync() {
  if (retryTimer) clearTimeout(retryTimer);
  retryTimer = null;
  pendingStoreTier = null;
  lastHealAt = 0;
  useUserStore.getState().setPendingTier(null);
}

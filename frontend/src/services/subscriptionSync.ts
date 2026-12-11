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
import { syncSubscriptionWithBackend, type SyncResult, type Tier } from '@/services/subscription';

const RANK: Record<Tier, number> = { free: 0, plus: 1, pro: 2 };
const RETRY_DELAYS_MS = [2000, 4000, 8000, 15000, 30000, 60000];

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
  // Sunucu yetişene kadar diğer yanıtların planı geri düşürmesini engelle
  store.setPendingTier(shownTier !== serverTier ? shownTier : null);

  if (sync.user) {
    await store.setUser({ ...sync.user, subscription_tier: shownTier });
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
    const sync = await syncSubscriptionWithBackend();
    const r = await applyResult(sync, target);
    if (r.pendingVerification) scheduleRetry(attempt + 1);
    else pendingStoreTier = null;
  }, RETRY_DELAYS_MS[attempt]);
}

/**
 * Sunucuyla abonelik durumunu uzlaştırır ve global store'a yazar.
 * storeTier: mağazanın (CustomerInfo / satın alma sonucu) bildirdiği plan, biliniyorsa.
 */
export function reconcileSubscription(opts: { storeTier?: Tier | null } = {}): Promise<ReconcileResult> {
  const storeTier = opts.storeTier ?? null;
  if (storeTier && RANK[storeTier] > RANK[pendingStoreTier || 'free']) pendingStoreTier = storeTier;

  const run = async () => {
    const sync = await syncSubscriptionWithBackend();
    const r = await applyResult(sync, pendingStoreTier && RANK[pendingStoreTier] > 0 ? pendingStoreTier : storeTier);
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
  useUserStore.getState().setPendingTier(null);
}

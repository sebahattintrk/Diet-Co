// frontend/src/services/appEvents.ts
// Ekranlar arası hafif olay yayıcı. Abonelik doğrulandığında ChatScreen kota göstergesini,
// ProfileScreen ve diğer ekranlar planı mesaj göndermeye/yenilemeye gerek kalmadan günceller.

export type SubscriptionSyncedEvent = {
  /** Ekranda gösterilecek plan (sunucu doğrulaması gecikirse mağazanın onayladığı plan) */
  tier: 'free' | 'plus' | 'pro';
  /** Sunucunun doğruladığı plan */
  verifiedTier: 'free' | 'plus' | 'pro';
  /** Sunucudaki güncel AI Koç kotası (varsa) */
  quota?: any;
  upgraded?: boolean;
};

type EventMap = {
  subscriptionSynced: SubscriptionSyncedEvent;
};

type Handler<T> = (payload: T) => void;
const handlers: { [K in keyof EventMap]?: Set<Handler<EventMap[K]>> } = {};

export function onAppEvent<K extends keyof EventMap>(name: K, handler: Handler<EventMap[K]>): () => void {
  const set = (handlers[name] ||= new Set()) as Set<Handler<EventMap[K]>>;
  set.add(handler);
  return () => {
    set.delete(handler);
  };
}

export function emitAppEvent<K extends keyof EventMap>(name: K, payload: EventMap[K]) {
  const set = handlers[name] as Set<Handler<EventMap[K]>> | undefined;
  if (!set) return;
  for (const h of Array.from(set)) {
    try {
      h(payload);
    } catch (_) {}
  }
}

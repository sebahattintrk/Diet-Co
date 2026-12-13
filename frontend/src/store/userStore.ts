// frontend/src/store/userStore.ts
import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { NativeModules, Platform } from 'react-native';
import i18n from 'i18next';
import {
  api,
  API_BASE_URL,
  TOKEN_STORAGE_KEY,
  USER_STORAGE_KEY,
  setApiToken,
  setUnauthorizedHandler,
} from '@/api/client';
import { identifyPurchasesUser, logoutPurchasesUser } from '@/services/subscription';
import { unregisterPush } from '@/services/pushNotifications';

export type SubscriptionTier = 'free' | 'plus' | 'pro';

const PRIVATE_FIELDS = ['password_hash', 'apple_refresh_token', 'apple_sub', 'google_sub', 'revenuecat_app_user_id'];

export const resolveSubscriptionTier = (user?: any): SubscriptionTier => {
  if (!user) return 'free';
  const raw = String(user.subscription_tier || user.plan_tier || '').toLowerCase();
  if (raw === 'pro') return 'pro';
  if (raw === 'plus') return 'plus';
  if (raw === 'free') return 'free';
  // Tier alanı yoksa is_premium tek başına Pro DEĞİLDİR (Plus kullanıcı PRO rozeti görüyordu)
  if (user.isPro) return 'pro';
  if (user.is_premium) return 'plus';
  return 'free';
};

// Abonelik alanlarının TEK yazarı abonelik senkronizasyonudur (subscriptionSync.reconcileSubscription →
// POST /api/subscription/sync). Dashboard, ölçüm, AI Koç vb. yanıtlar bu alanlara dokunamaz;
// aksi halde Profil'e her dönüşte gelen yanıt satın alınan planı ezip rozeti ÜCRETSİZ yapıyordu.
export const SUBSCRIPTION_FIELDS = [
  'subscription_tier',
  'is_premium',
  'isPro',
  'subscription_expires_at',
  'subscription_product_id',
] as const;

export type SetUserOptions = {
  /** true: veri abonelik senkronizasyonundan geliyor, plan alanları da yazılır */
  subscription?: boolean;
};

export const calculateWaterTargetMl = (user?: any): number => {
  const weight = Number(user?.weight_kg || user?.weight) || 75;
  let base = (weight * 35) / 1000;
  if (user?.goal === 'weight_gain' || user?.goal === 'muscle_gain') base += 0.5;
  else if (user?.goal === 'fat_loss') base += 0.3;
  const liters = Math.round(base * 10) / 10;
  return Math.round(liters * 1000);
};

const currentLanguage = (): 'tr' | 'en' => (String(i18n.language || 'tr').startsWith('en') ? 'en' : 'tr');

// iPhone → Apple Watch oturum aktarımı (WatchBridge.swift)
export const syncWatchSession = (userId: number, token: string, language: string, waterTargetMl = 2500) => {
  if (Platform.OS !== 'ios') return;
  try {
    NativeModules.WatchBridge?.syncUserToWatch?.(userId, token, API_BASE_URL, language, waterTargetMl);
  } catch {
    // Watch modülü yoksa (simülatör / Watch eşleşmemiş) sessizce geç
  }
};

export const notifyWatchRefresh = () => {
  if (Platform.OS !== 'ios') return;
  try {
    NativeModules.WatchBridge?.notifyWatchRefresh?.();
  } catch {}
};

export interface User {
  id: number;
  name: string;
  email?: string;
  is_premium?: boolean;
  isPro?: boolean;
  is_admin?: boolean;
  subscription_tier?: SubscriptionTier;
  subscription_expires_at?: string | null;
  trial_ends_at?: string;
  ai_consent_at?: string | null;
  calorie_target?: number;
  protein_target?: number;
  weight_kg?: number;
  goal?: string;
  [key: string]: any;
}

function normalizeUser(user: any): User {
  const copy: any = { ...(user || {}) };
  for (const f of PRIVATE_FIELDS) delete copy[f];
  const tier = resolveSubscriptionTier(copy);
  return {
    ...copy,
    subscription_tier: tier,
    is_premium: tier === 'plus' || tier === 'pro',
    isPro: tier === 'pro',
  };
}

interface UserState {
  token: string | null;
  user: User | null;
  userId: number | null;
  hydrated: boolean;
  hydrate: () => Promise<void>;
  loadAuth: () => Promise<void>;
  setUser: (user: User, opts?: SetUserOptions) => Promise<void>;
  mergeUser: (partial: Partial<User>) => Promise<void>;
  setAuth: (token: string, user: User) => Promise<void>;
  setPremium: (active?: boolean, tier?: SubscriptionTier) => Promise<void>;
  setSubscriptionTier: (tier: SubscriptionTier) => Promise<void>;
  /** Mağazanın onayladığı ama sunucunun henüz doğrulamadığı plan (en fazla 3 dk korunur) */
  pendingTier: { tier: SubscriptionTier; until: number } | null;
  setPendingTier: (tier: SubscriptionTier | null) => void;
  refreshMe: () => Promise<User | null>;
  deleteAccount: () => Promise<void>;
  logout: () => Promise<void>;
  clearUser: () => Promise<void>;
}

let hydratePromise: Promise<void> | null = null;

export const useUserStore = create<UserState>((set, get) => ({
  token: null,
  user: null,
  userId: null,
  hydrated: false,

  hydrate: async () => {
    if (get().hydrated) return;
    if (hydratePromise) return hydratePromise;
    hydratePromise = (async () => {
      try {
        const [token, userStr] = await Promise.all([
          AsyncStorage.getItem(TOKEN_STORAGE_KEY),
          AsyncStorage.getItem(USER_STORAGE_KEY),
        ]);
        if (token && userStr) {
          const user = normalizeUser(JSON.parse(userStr));
          const uid = Number(user.id) || null;
          setApiToken(token);
          set({ token, user, userId: uid, hydrated: true });
          if (uid) {
            syncWatchSession(uid, token, currentLanguage(), calculateWaterTargetMl(user));
            identifyPurchasesUser(uid);
          }
        } else {
          setApiToken(null);
          set({ hydrated: true });
        }
      } catch {
        set({ hydrated: true });
      }
    })();
    return hydratePromise;
  },

  loadAuth: async () => {
    await get().hydrate();
  },

  pendingTier: null,
  setPendingTier: (tier) => {
    set({ pendingTier: tier && tier !== 'free' ? { tier, until: Date.now() + 3 * 60 * 1000 } : null });
  },

  setUser: async (user, opts) => {
    const current = get().user;
    const merged: any = { ...(current || {}), ...(user || {}) };
    const sameUser = current && (!user?.id || Number(user.id) === Number(current.id));
    if (sameUser && !opts?.subscription) {
      // Abonelik dışı yanıt: mevcut planı koru (tek kaynak: abonelik senkronizasyonu)
      for (const f of SUBSCRIPTION_FIELDS) {
        if (f in current) merged[f] = (current as any)[f];
        else delete merged[f];
      }
    }
    const normalized = normalizeUser(merged);
    await AsyncStorage.setItem(USER_STORAGE_KEY, JSON.stringify(normalized));
    set({ user: normalized, userId: Number(normalized.id) || get().userId });
  },

  mergeUser: async (partial) => {
    const current = get().user;
    if (!current) return;
    await get().setUser({ ...current, ...partial } as User);
  },

  setAuth: async (token, user) => {
    const normalized = normalizeUser(user);
    const uid = Number(normalized.id) || null;
    setApiToken(token);
    await AsyncStorage.multiSet([
      [TOKEN_STORAGE_KEY, token],
      [USER_STORAGE_KEY, JSON.stringify(normalized)],
    ]);
    set({ token, user: normalized, userId: uid, hydrated: true });
    if (uid) {
      syncWatchSession(uid, token, currentLanguage(), calculateWaterTargetMl(normalized));
      identifyPurchasesUser(uid);
    }
  },

  // Yalnızca sunucu doğrulamasından SONRA çağrılır (istemci kendi kendine Pro yapamaz)
  setPremium: async (active = true, tier?: SubscriptionTier) => {
    const current = get().user;
    if (!current) return;
    const resolvedTier: SubscriptionTier = !active ? 'free' : tier || resolveSubscriptionTier(current);
    await get().setUser(
      { ...current, subscription_tier: resolvedTier, is_premium: undefined, isPro: undefined },
      { subscription: true }
    );
    notifyWatchRefresh();
  },

  setSubscriptionTier: async (tier) => {
    const current = get().user;
    if (!current) return;
    await get().setUser(
      { ...current, subscription_tier: tier, is_premium: undefined, isPro: undefined },
      { subscription: true }
    );
    notifyWatchRefresh();
  },

  refreshMe: async () => {
    if (!get().token) return null;
    try {
      const res = await api.get('/api/auth/me');
      if (res.data?.user) {
        await get().setUser(res.data.user);
        return get().user;
      }
    } catch {}
    return null;
  },

  logout: async () => {
    await unregisterPush();
    set({ pendingTier: null });
    setApiToken(null);
    await AsyncStorage.multiRemove([TOKEN_STORAGE_KEY, USER_STORAGE_KEY]);
    set({ token: null, user: null, userId: null });
    syncWatchSession(0, '', currentLanguage(), 2500);
    await logoutPurchasesUser();
  },

  clearUser: async () => {
    await get().logout();
  },

  // Hata durumunda fırlatır; ekran kullanıcıya gösterir. Başarılıysa oturumu kapatır.
  // Hesap silinince bu kullanıcıya ait cihazdaki önbellekler (sohbet geçmişi, plan/alışveriş
  // listesi, dashboard önbelleği — sağlık verisi içerebilir) de silinir (App Store 5.1.1(v)).
  deleteAccount: async () => {
    const uid = get().userId;
    if (get().token) {
      await api.delete('/api/auth/delete-account');
    }
    if (uid) {
      try {
        const keys = await AsyncStorage.getAllKeys();
        const suffix = `_${uid}`;
        const own = keys.filter((k) => k.endsWith(suffix) || k.includes(`${suffix}_`));
        if (own.length) await AsyncStorage.multiRemove(own);
      } catch {}
    }
    await get().logout();
  },
}));

// Oturum süresi dolarsa otomatik çıkış
setUnauthorizedHandler(() => {
  const { token, logout } = useUserStore.getState();
  if (token) {
    logout();
  }
});

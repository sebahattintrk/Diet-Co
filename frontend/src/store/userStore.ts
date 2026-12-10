import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { NativeModules, Platform } from 'react-native';
import { api } from '@/api/client';

const API_BASE_URL = 'https://diet-co.onrender.com';

export type SubscriptionTier = 'free' | 'plus' | 'pro';

export const resolveSubscriptionTier = (user?: any): SubscriptionTier => {
  if (!user) return 'free';
  const raw = String(user.subscription_tier || user.plan_tier || '').toLowerCase();
  if (raw === 'pro') return 'pro';
  if (raw === 'plus') return 'plus';
  if (user.is_premium || user.isPro) return 'pro';
  return 'free';
};

export const calculateWaterTargetMl = (user?: any): number => {
  const weight = Number(user?.weight_kg || user?.weight) || 75;
  let base = (weight * 35) / 1000;

  if (user?.goal === 'weight_gain' || user?.goal === 'muscle_gain') {
    base += 0.5;
  } else if (user?.goal === 'fat_loss') {
    base += 0.3;
  }

  const liters = Math.round(base * 10) / 10;
  return Math.round(liters * 1000);
};

const syncWatchSession = (
  userId: number,
  token: string,
  language = 'tr',
  waterTargetMl = 2500
) => {
  if (Platform.OS !== 'ios') return;
  try {
    NativeModules.WatchBridge?.syncUserToWatch?.(
      userId,
      token,
      API_BASE_URL,
      language,
      waterTargetMl
    );
  } catch {
    // Watch modülü yoksa veya simülatörde desteklenmiyorsa sessizce geç
  }
};

export interface User {
  id: number;
  name: string;
  email?: string;
  is_premium?: boolean;
  isPro?: boolean;
  subscription_tier?: SubscriptionTier;
  trial_ends_at?: string;
  calorie_target?: number;
  protein_target?: number;
  weight_kg?: number;
  goal?: string;
}

interface UserState {
  token: string | null;
  user: User | null;
  userId: number | null;
  hydrated: boolean;
  hydrate: () => Promise<void>;
  loadAuth: () => Promise<void>;
  setUser: (user: User) => Promise<void>;
  setAuth: (token: string, user: User) => Promise<void>;
  setPremium: (active?: boolean, tier?: SubscriptionTier) => Promise<void>;
  setSubscriptionTier: (tier: SubscriptionTier) => Promise<void>;
  deleteAccount: () => Promise<void>;
  logout: () => Promise<void>;
  clearUser: () => Promise<void>;
}

export const useUserStore = create<UserState>((set, get) => ({
  token: null,
  user: null,
  userId: 1,
  hydrated: false,

  hydrate: async () => {
    try {
      const token = await AsyncStorage.getItem('fitintel_token');
      const userStr = await AsyncStorage.getItem('fitintel_user');
      if (token && userStr) {
        const parsedUser = JSON.parse(userStr);
        const tier = resolveSubscriptionTier(parsedUser);
        const normalizedUser: User = {
          ...parsedUser,
          subscription_tier: tier,
          is_premium: tier === 'plus' || tier === 'pro',
          isPro: tier === 'pro',
        };
        const uid = Number(normalizedUser.id) || 1;
        const targetMl = calculateWaterTargetMl(normalizedUser);
        set({
          token,
          user: normalizedUser,
          userId: uid,
          hydrated: true,
        });
        syncWatchSession(uid, token, 'tr', targetMl);
      } else {
        set({ hydrated: true });
      }
    } catch {
      set({ hydrated: true });
    }
  },

  loadAuth: async () => {
    await get().hydrate();
  },

  setUser: async (user) => {
    const tier = resolveSubscriptionTier(user);
    const normalized: User = {
      ...user,
      subscription_tier: tier,
      is_premium: tier === 'plus' || tier === 'pro',
      isPro: tier === 'pro',
    };
    await AsyncStorage.setItem('fitintel_user', JSON.stringify(normalized));
    set({ user: normalized, userId: Number(normalized.id) || 1 });
  },

  setAuth: async (token, user) => {
    const tier = resolveSubscriptionTier(user);
    const normalized: User = {
      ...user,
      subscription_tier: tier,
      is_premium: tier === 'plus' || tier === 'pro',
      isPro: tier === 'pro',
    };
    await AsyncStorage.setItem('fitintel_token', token);
    await AsyncStorage.setItem('fitintel_user', JSON.stringify(normalized));
    const uid = Number(normalized.id) || 1;
    const targetMl = calculateWaterTargetMl(normalized);
    set({ token, user: normalized, userId: uid });
    syncWatchSession(uid, token, 'tr', targetMl);
  },

  setPremium: async (active = true, tier?: SubscriptionTier) => {
    const current = get().user;
    if (!current) return;
    const resolvedTier: SubscriptionTier = !active
      ? 'free'
      : tier || (resolveSubscriptionTier(current) === 'plus' ? 'plus' : 'pro');
    const updated: User = {
      ...current,
      subscription_tier: resolvedTier,
      is_premium: resolvedTier === 'plus' || resolvedTier === 'pro',
      isPro: resolvedTier === 'pro',
    };
    await AsyncStorage.setItem('fitintel_user', JSON.stringify(updated));
    set({ user: updated });
  },

  setSubscriptionTier: async (tier) => {
    const current = get().user;
    if (!current) return;
    const updated: User = {
      ...current,
      subscription_tier: tier,
      is_premium: tier === 'plus' || tier === 'pro',
      isPro: tier === 'pro',
    };
    await AsyncStorage.setItem('fitintel_user', JSON.stringify(updated));
    set({ user: updated });
  },

  logout: async () => {
    await AsyncStorage.removeItem('fitintel_token');
    await AsyncStorage.removeItem('fitintel_user');
    set({ token: null, user: null, userId: null });
    syncWatchSession(0, '', 'tr', 2500);
  },

  clearUser: async () => {
    await get().logout();
  },

  deleteAccount: async () => {
    const uid = get().userId;
    if (uid) {
      await api.delete('/api/auth/delete-account', { data: { userId: uid } });
    }
    await get().logout();
  },
}));
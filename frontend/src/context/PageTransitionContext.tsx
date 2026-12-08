// frontend/src/context/PageTransitionContext.tsx
import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import * as Haptics from 'expo-haptics';
import type { TransitionVariant } from '../components/transitionVideo';

type Request = {
  targetRoute: string;
  params?: any;
  navigate?: () => void;
  variant?: TransitionVariant;
};
type Active = { id: number; variant: TransitionVariant } | null;
type Value = {
  active: Active;
  start: (navigate: () => void, variant?: TransitionVariant) => void;
  finish: () => void;
};

const Context = createContext<Value | null>(null);

export function PageTransitionProvider({ children }: { children: React.ReactNode }) {
  const [active, setActive] = useState<Active>(null);
  const busy = useRef(false);
  const pendingNavigateRef = useRef<(() => void) | null>(null);
  const didNavigateRef = useRef(false);
  const navTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const runNavigationOnce = useCallback(() => {
    if (didNavigateRef.current) return;
    didNavigateRef.current = true;
    const fn = pendingNavigateRef.current;
    pendingNavigateRef.current = null;
    if (fn) {
      fn();
    }
  }, []);

  const start = useCallback(
    async (navigate: () => void, variant: TransitionVariant = 'plan') => {
      if (busy.current) return;
      busy.current = true;
      didNavigateRef.current = false;
      pendingNavigateRef.current = navigate;

      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});

      const reduce = await AccessibilityInfo.isReduceMotionEnabled().catch(() => false);
      if (reduce) {
        busy.current = false;
        runNavigationOnce();
        return;
      }

      if (navTimerRef.current) {
        clearTimeout(navTimerRef.current);
      }

      navTimerRef.current = setTimeout(() => {
        runNavigationOnce();
      }, 950);

      setActive({ id: Date.now(), variant });
    },
    [runNavigationOnce]
  );

  const finish = useCallback(() => {
    if (navTimerRef.current) {
      clearTimeout(navTimerRef.current);
      navTimerRef.current = null;
    }
    runNavigationOnce();
    busy.current = false;
    setActive(null);
  }, [runNavigationOnce]);

  const value = useMemo(() => ({ active, start, finish }), [active, start, finish]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useTransitionState() {
  const value = useContext(Context);
  if (!value) throw new Error('PageTransitionProvider eksik');
  return value;
}

export function usePageTransition() {
  const navigation = useNavigation<any>();
  const { start, active } = useTransitionState();

  const triggerTransition = useCallback(
    ({ targetRoute, params, navigate, variant }: Request) => {
      const resolvedVariant: TransitionVariant =
        variant || (targetRoute === 'Chat' ? 'chat' : 'plan');

      start(() => {
        if (navigate) {
          navigate();
        } else {
          navigation.navigate(targetRoute, params);
        }
      }, resolvedVariant);
    },
    [navigation, start]
  );

  return { triggerTransition, isTransitioning: !!active };
}
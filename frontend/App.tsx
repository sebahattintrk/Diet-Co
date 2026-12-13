import React, { useEffect, useRef, useState } from 'react';
import {
  AppState,
  View,
  Text,
  StatusBar,
  StyleSheet,
  Animated,
  Easing,
  Dimensions,
} from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { LinearGradient } from 'expo-linear-gradient';
import { hydrateAppLanguage } from './src/i18n';
import { RootNavigator } from './src/navigation/RootNavigator';
import { useUserStore } from './src/store/userStore';
import DietCoLogo from './src/components/DietCoLogo';
import { PageTransitionProvider } from './src/context/PageTransitionContext';
import PageTransitionOverlay from './src/components/PageTransitionOverlay';
import { reconcileSubscription, resetSubscriptionSync } from './src/services/subscriptionSync';
import { startPushLifecycle } from './src/services/pushNotifications';
import { addCustomerInfoSyncListener, identifyPurchasesUser } from './src/services/subscription';

const TIER_RANK: Record<string, number> = { free: 0, plus: 1, pro: 2 };

const queryClient = new QueryClient();
const { width: WINDOW_WIDTH, height: WINDOW_HEIGHT } = Dimensions.get('window');

// RevenueCat burada anonim olarak YAPILANDIRILMAZ: oturum açıksa hydrate() SDK'yı doğrudan
// kullanıcı kimliğiyle başlatır (identifyPurchasesUser → configurePurchases(userId)).
// Anonim ara kimlik, aboneliği oturumdaki kullanıcıdan koparıp sunucuya "free" gösteriyordu.

const SPLASH_DURATION_MS = 1200;

function IntroSplashOverlay({ onFinish }: { onFinish: () => void }) {
  const opacity = useRef(new Animated.Value(0)).current;
  const logoScale = useRef(new Animated.Value(0.88)).current;
  const textTranslateY = useRef(new Animated.Value(10)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(opacity, {
        toValue: 1,
        duration: 240,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.spring(logoScale, {
        toValue: 1,
        speed: 20,
        bounciness: 6,
        useNativeDriver: true,
      }),
      Animated.timing(textTranslateY, {
        toValue: 0,
        duration: 320,
        delay: 80,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start();

    const exitTimer = setTimeout(() => {
      Animated.parallel([
        Animated.timing(opacity, {
          toValue: 0,
          duration: 240,
          easing: Easing.inOut(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(logoScale, {
          toValue: 1.05,
          duration: 240,
          easing: Easing.inOut(Easing.cubic),
          useNativeDriver: true,
        }),
      ]).start(({ finished }) => {
        if (finished) {
          onFinish();
        }
      });
    }, SPLASH_DURATION_MS);

    return () => clearTimeout(exitTimer);
  }, [onFinish, opacity, logoScale, textTranslateY]);

  return (
    <Animated.View
      pointerEvents="auto"
      style={[
        styles.splashOverlay,
        {
          width: WINDOW_WIDTH,
          height: WINDOW_HEIGHT,
          opacity,
        },
      ]}
    >
      <LinearGradient
        colors={['#F6FAF8', '#FFFFFF', '#ECFDF5']}
        locations={[0, 0.52, 1]}
        style={styles.fullScreenGradient}
      />

      <Animated.View
        style={[
          styles.splashCenter,
          {
            transform: [{ scale: logoScale }],
          },
        ]}
      >
        <LinearGradient
          colors={['#A7F3D0', '#FFFFFF', '#10B981']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.splashRing}
        >
          <View style={styles.splashInner}>
            <DietCoLogo size={76} width={76} height={76} />
          </View>
        </LinearGradient>

        <Animated.Text
          style={[
            styles.splashBrandText,
            {
              transform: [{ translateY: textTranslateY }],
            },
          ]}
        >
          DietCo
        </Animated.Text>
      </Animated.View>
    </Animated.View>
  );
}

export default function App() {
  const hydrate = useUserStore((state) => state.hydrate);
  const user = useUserStore((state) => state.user);
  const [showSplash, setShowSplash] = useState(true);

  const userId = user?.id;
  const tier = user?.subscription_tier || 'free';
  const prevTierRef = useRef<string | null>(null);

  useEffect(() => {
    hydrateAppLanguage();
    hydrate();
  }, [hydrate]);

  // Oturum açıkken: RevenueCat kimliğini bağla, mağazanın gördüğü planı oku ve sunucuda doğrulat.
  // Mağaza ücretli plan gösterip sunucu göstermiyorsa satın alımlar sessizce yeniden eşlenir.
  useEffect(() => {
    if (!userId) {
      // Çıkışta bekleyen doğrulama/yeniden denemeler bir sonraki hesaba taşınmasın
      resetSubscriptionSync();
      return;
    }
    (async () => {
      await identifyPurchasesUser(userId);
      await reconcileSubscription({ checkStore: true });
    })();
  }, [userId]);

  // Plan yükseldiğinde (ör. açılışta doğrulama tamamlandı) plan/dashboard gibi
  // ücretli içeriğe bağlı sorguları tazele; aksi halde plan sayfası boş kalırdı.
  useEffect(() => {
    const prev = prevTierRef.current;
    prevTierRef.current = tier;
    if (prev !== null && (TIER_RANK[tier] ?? 0) > (TIER_RANK[prev] ?? 0)) {
      queryClient.invalidateQueries();
    }
  }, [tier]);

  // Mağazadan gelen satın alma / yenileme / iptal / geri yükleme değişiklikleri → anında uzlaştır
  useEffect(() => {
    if (!userId) return;
    return addCustomerInfoSyncListener(async (storeTier) => {
      await reconcileSubscription({ storeTier });
      queryClient.invalidateQueries();
    });
  }, [userId]);

  // Ön plana dönüşte sessiz abonelik senkronizasyonu (en fazla 30 sn'de bir)
  useEffect(() => {
    if (!userId) return;
    let last = Date.now();
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active' || Date.now() - last < 30000) return;
      last = Date.now();
      reconcileSubscription({ checkStore: true }).catch(() => {});
    });
    return () => sub.remove();
  }, [userId]);

  // Push bildirimleri: izin, token kaydı, token yenileme
  useEffect(() => {
    if (!userId) return;
    return startPushLifecycle(Number(userId));
  }, [userId]);

  return (
    <SafeAreaProvider style={styles.container}>
      <QueryClientProvider client={queryClient}>
        <StatusBar barStyle="dark-content" />
        <PageTransitionProvider>
          <View style={styles.container}>
            <RootNavigator />
          </View>
          <PageTransitionOverlay />
        </PageTransitionProvider>
        {showSplash && <IntroSplashOverlay onFinish={() => setShowSplash(false)} />}
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    width: '100%',
    height: '100%',
    backgroundColor: '#F8FAF8',
  },
  splashOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 9999,
    elevation: 50,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F6FAF8',
  },
  fullScreenGradient: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    width: '100%',
    height: '100%',
  },
  splashCenter: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  splashRing: {
    width: 116,
    height: 116,
    borderRadius: 58,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#059669',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.24,
    shadowRadius: 24,
    elevation: 10,
  },
  splashInner: {
    width: 104,
    height: 104,
    borderRadius: 52,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  splashBrandText: {
    marginTop: 18,
    fontSize: 32,
    fontWeight: '900',
    color: '#0B172A',
    letterSpacing: -0.8,
  },
});

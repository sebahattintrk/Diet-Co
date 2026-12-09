// frontend/src/screens/HomeScreen.tsx
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  TextInput,
  ActivityIndicator,
  RefreshControl,
  Alert,
  Platform,
  Animated,
  Easing,
  Dimensions,
  KeyboardAvoidingView,
  StyleProp,
  ViewStyle,
  NativeEventEmitter,
  NativeModules,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { useTranslation } from 'react-i18next';

import { api } from '../api/client';
import { useUserStore } from '../store/userStore';
import DietCoLogo from '../components/DietCoLogo';
import { usePageTransition } from '../context/PageTransitionContext';
import i18n, { AppLanguage, changeAppLanguage } from '../i18n';

/* ────────────────────────────────────────────────────────────────────────────
 * Dil Sözlükleri (Eksiksiz TR & EN)
 * ────────────────────────────────────────────────────────────────────────── */

const HOME_TR = {
  home: {
    greetingMorning: 'Günaydın',
    greetingAfternoon: 'İyi günler',
    greetingEvening: 'İyi akşamlar',
    greetingNight: 'İyi geceler',
    weekdaysShort: ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'],
    monthsLong: ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'],
    weekTitle: 'Bu hafta',
    quickFoods: ['Yumurta', 'Yulaf', 'Tavuk', 'Yoğurt', 'Elma', 'Ekmek'],
    proteinLeft: '{{amount}} g protein kaldı',
    proteinDone: 'Protein hedefi tamam',
    waterLeft: '{{amount}} ml su kaldı',
    waterDone: 'Su hedefi tamam',
    kcalPerDay: 'günlük hedef',
    quoteBadge: 'GÜNÜN SÖZÜ',
    dayStreak: 'GÜN SERİ',
    streakMeta: '{{count}} gün seri',
    dailyCalorieBalance: 'GÜNLÜK KALORİ DENGESİ',
    calorieExceeded: 'KALORİ HEDEFİ AŞILDI',
    kcalLeft: 'kcal kaldı',
    kcalExceeded: 'kcal aşıldı',
    calorieExceededBanner: 'Günlük kalori bütçesi {{amount}} kcal aşıldı!',
    percentValue: '%{{percent}}',
    consumedKcal: 'Alınan kcal',
    targetKcal: 'Hedef kcal',
    protein: 'Protein',
    carbs: 'Karb',
    fat: 'Yağ',
    gramUnit: 'g',
    gramPlaceholder: 'Gram',
    waterTitle: 'SU',
    litersUnit: 'L',
    addWater: '+200 ml',
    glassesDrank: '{{count}} bardak içildi (%{{percent}})',
    waterLowWarning: 'Su tüketimin çok az!',
    waterTarget: 'Hedef: {{liters}} Litre',
    addWaterAccessibility: '200 mililitre su ekle',
    nextMealTitle: 'SIRADAKİ ÖĞÜN',
    nextMealTime: 'Saat {{time}}',
    reviewPlan: 'Planı İncele',
    quickMealTitle: 'HIZLI ÖĞÜN',
    quickMealPlaceholder: 'Ne yedin?',
    addMealAccessibility: 'Öğünü günlüğe ekle',
    loggedTitle: '✅ Günlüğe Eklendi',
    loggedMessage: '{{food}} (+{{calories}} kcal) eklendi!',
    mealProcessed: 'Öğününüz işlendi.',
    mealErrorTitle: 'Hata',
    mealErrorDesc: 'Öğün eklenemedi: {{error}}',
    unknownError: 'Hata oluştu',
    coachTitle: 'DietCo AI',
    personalCoachNote: 'Kişisel koç notu',
    talkToCoach: 'Koçla konuş',
    talkToCoachAccessibility: 'DietCo AI koç ile sohbet et',
    coachWaterLow:
      'Bugün hedeflenen su miktarının gerisindesin ({{liters}} L). Metabolizmanı canlı tutmak için hemen bir bardak su iç! 💧',
    coachCalorieExceeded:
      'Bugün kalori bütçeni {{amount}} kcal aştın. Kalan sürede bol su tüketip dinlenmeye odaklan!',
    coachRemaining:
      'Bugün hedefine ulaşmak için {{amount}} kcal kaldı. Su dengeni koruyarak tempoyu sürdür!',
    meals: {
      breakfast: 'Kahvaltı',
      lunch: 'Öğle Yemeği',
      snack: 'Ara Öğün',
      dinner: 'Akşam Yemeği',
    },
    quotes: [
      'Disiplin, motivasyonun bittiği yerde başlar.',
      'Küçük adımlar, büyük zaferler getirir.',
      'Bugün attığın her adım geleceğin için.',
      'Vücudun senin tek kalıcı evin, ona iyi bak.',
      'Zor olan başlamaktır, tempoyu koru!',
      'Kendine verdiğin sözü tutma vakti.',
      'Mükemmel olmana gerek yok, istikrarlı ol yeter.',
      'Bugün de hedefine bir adım daha yaklaştın.',
      'Erteleme, bugünün enerjisini hisset!',
      'Sağlıklı tercihler, güçlü yarınlar yaratır.',
    ],
  },
};

const HOME_EN = {
  home: {
    greetingMorning: 'Good morning',
    greetingAfternoon: 'Good afternoon',
    greetingEvening: 'Good evening',
    greetingNight: 'Good night',
    weekdaysShort: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
    monthsLong: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
    weekTitle: 'This week',
    quickFoods: ['Eggs', 'Oats', 'Chicken', 'Yogurt', 'Apple', 'Bread'],
    proteinLeft: '{{amount}} g protein left',
    proteinDone: 'Protein goal reached',
    waterLeft: '{{amount}} ml water left',
    waterDone: 'Water goal reached',
    kcalPerDay: 'daily target',
    quoteBadge: 'QUOTE OF THE DAY',
    dayStreak: 'DAY STREAK',
    streakMeta: '{{count}}-day streak',
    dailyCalorieBalance: 'DAILY CALORIE BALANCE',
    calorieExceeded: 'CALORIE TARGET EXCEEDED',
    kcalLeft: 'kcal left',
    kcalExceeded: 'kcal over',
    calorieExceededBanner: 'Daily calorie target exceeded by {{amount}} kcal!',
    percentValue: '{{percent}}%',
    consumedKcal: 'Consumed kcal',
    targetKcal: 'Target kcal',
    protein: 'Protein',
    carbs: 'Carbs',
    fat: 'Fat',
    gramUnit: 'g',
    gramPlaceholder: 'Grams',
    waterTitle: 'WATER',
    litersUnit: 'L',
    addWater: '+200 ml',
    glassesDrank: '{{count}} glasses drank ({{percent}}%)',
    waterLowWarning: 'Your water intake is low!',
    waterTarget: 'Target: {{liters}} Liters',
    addWaterAccessibility: 'Add 200 milliliters of water',
    nextMealTitle: 'NEXT MEAL',
    nextMealTime: 'At {{time}}',
    reviewPlan: 'View Plan',
    quickMealTitle: 'QUICK LOG',
    quickMealPlaceholder: 'What did you eat?',
    addMealAccessibility: 'Add meal to log',
    loggedTitle: '✅ Added to Log',
    loggedMessage: '{{food}} (+{{calories}} kcal) added!',
    mealProcessed: 'Your meal has been logged.',
    mealErrorTitle: 'Error',
    mealErrorDesc: 'Could not add meal: {{error}}',
    unknownError: 'An error occurred',
    coachTitle: 'DietCo AI',
    personalCoachNote: 'Personal coach note',
    talkToCoach: 'Talk to Coach',
    talkToCoachAccessibility: 'Chat with DietCo AI coach',
    coachWaterLow:
      'You are behind your daily water goal ({{liters}} L). Drink a glass of water now to keep your metabolism active! 💧',
    coachCalorieExceeded:
      'You exceeded your calorie budget by {{amount}} kcal today. Drink plenty of water and focus on recovery!',
    coachRemaining:
      '{{amount}} kcal left to reach your goal today. Keep your water balance and stay on track!',
    meals: {
      breakfast: 'Breakfast',
      lunch: 'Lunch',
      snack: 'Snack',
      dinner: 'Dinner',
    },
    quotes: [
      'Discipline begins where motivation ends.',
      'Small steps bring big victories.',
      'Every step you take today is for your future.',
      'Your body is your only permanent home, take care of it.',
      'The hard part is starting, keep the momentum!',
      'Time to keep the promise you made to yourself.',
      'You do not have to be perfect, just consistent.',
      'You moved one step closer to your goal today.',
      'Do not procrastinate, feel today’s energy!',
      'Healthy choices create strong tomorrows.',
    ],
  },
};

try {
  i18n.addResourceBundle('tr', 'translation', HOME_TR, true, true);
  i18n.addResourceBundle('en', 'translation', HOME_EN, true, true);
} catch (_) { }

/* ────────────────────────────────────────────────────────────────────────────
 * Tasarım Sistemi
 * ────────────────────────────────────────────────────────────────────────── */

const { width: SCREEN_W, height: SCREEN_H } = Dimensions.get('window');

type GradientColors = [string, string, ...string[]];
type IconName = React.ComponentProps<typeof Ionicons>['name'];

const C = {
  hairline: '#E5EAE8',
  track: '#EEF3F0',
  emerald: '#059669',
  emeraldDeep: '#047857',
  emeraldLight: '#10B981',
  emeraldMint: '#A7F3D0',
  sky: '#0284C7',
  skyDark: '#0369A1',
  textPrimary: '#0B172A',
  textStrong: '#111827',
  textSecondary: '#475569',
  textBody: '#374151',
  textMeta: '#64748B',
  textMeta2: '#6B7280',
  danger: '#DC2626',
  dangerLight: '#EF4444',
  amber: '#F59E0B',
  violet: '#7C3AED',
};

const GRAD_BG: GradientColors = ['#F6FAF8', '#FFFFFF', '#F1F7F4'];
const GRAD_HERO: GradientColors = ['#065F46', '#059669', '#10B981'];
const GRAD_HERO_DANGER: GradientColors = ['#991B1B', '#DC2626', '#EF4444'];
const GRAD_EMERALD: GradientColors = ['#34D399', '#059669'];
const GRAD_AMBER: GradientColors = ['#FCD34D', '#F59E0B'];
const GRAD_VIOLET: GradientColors = ['#A78BFA', '#7C3AED'];
const GRAD_DANGER: GradientColors = ['#F87171', '#DC2626'];
const GRAD_SKY: GradientColors = ['#38BDF8', '#0284C7'];
const GRAD_WHITE: GradientColors = ['#FFFFFF', '#E7FBF1'];

const SURFACE_EMERALD: GradientColors = ['#FFFFFF', '#F3FBF7', '#E6F8EF'];
const SURFACE_SKY: GradientColors = ['#FFFFFF', '#F2FAFF', '#E2F3FD'];
const SURFACE_WARM: GradientColors = ['#FFFFFF', '#FFF8F0', '#FFEFDD'];
const SURFACE_PLAIN: GradientColors = ['#FFFFFF', '#FFFFFF', '#F8FBFA'];

const TABULAR = { fontVariant: ['tabular-nums'] as ['tabular-nums'] };

/* ────────────────────────────────────────────────────────────────────────────
 * Bileşenler
 * ────────────────────────────────────────────────────────────────────────── */

function FadeInUp({
  delay = 0,
  children,
  style,
}: {
  delay?: number;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(progress, {
      toValue: 1,
      duration: 280,
      delay,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [progress, delay]);

  return (
    <Animated.View
      style={[
        style,
        {
          opacity: progress,
          transform: [
            {
              translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }),
            },
          ],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
}

/** Tek tip kart yüzeyi: renkli gölge + ince çerçeve + yumuşak gradyan. */
function Surface({
  children,
  gradient = SURFACE_PLAIN,
  border = '#E5EAE8',
  shadow = '#0B172A',
  radius = 22,
  fill = false,
  style,
  contentStyle,
}: {
  children: React.ReactNode;
  gradient?: GradientColors;
  border?: string;
  shadow?: string;
  radius?: number;
  fill?: boolean;
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
}) {
  return (
    <View
      style={[
        {
          borderRadius: radius,
          backgroundColor: '#FFFFFF',
          shadowColor: shadow,
          shadowOffset: { width: 0, height: 10 },
          shadowOpacity: 0.08,
          shadowRadius: 20,
          elevation: 3,
        },
        fill && { flex: 1 },
        style,
      ]}
    >
      <View
        style={[
          { borderRadius: radius, overflow: 'hidden', borderWidth: 1, borderColor: border },
          fill && { flex: 1 },
        ]}
      >
        <LinearGradient
          colors={gradient}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFillObject}
        />
        <View style={[fill && { flex: 1 }, contentStyle]}>{children}</View>
      </View>
    </View>
  );
}

function ProgressBar({
  percent,
  height = 8,
  colors: barColors = GRAD_EMERALD,
  track = C.track,
  minPercent = 0,
}: {
  percent: number;
  height?: number;
  colors?: GradientColors;
  track?: string;
  minPercent?: number;
}) {
  const anim = useRef(new Animated.Value(0)).current;
  const target = Math.max(minPercent, Math.min(100, percent));

  useEffect(() => {
    Animated.timing(anim, {
      toValue: target,
      duration: 420,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  }, [target, anim]);

  return (
    <View
      style={{ height, borderRadius: height / 2, backgroundColor: track, overflow: 'hidden' }}
    >
      <Animated.View
        style={{
          height,
          borderRadius: height / 2,
          overflow: 'hidden',
          width: anim.interpolate({
            inputRange: [0, 100],
            outputRange: ['0%', '100%'],
            extrapolate: 'clamp',
          }),
        }}
      >
        <LinearGradient
          colors={barColors}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={{ flex: 1 }}
        />
      </Animated.View>
    </View>
  );
}

function MacroTile({
  label,
  icon,
  consumed,
  target,
  unit,
  gradient,
  accent,
  over,
  last,
}: {
  label: string;
  icon: IconName;
  consumed: number;
  target: number;
  unit: string;
  gradient: GradientColors;
  accent: string;
  over?: boolean;
  last?: boolean;
}) {
  const pct = Math.min(100, Math.round((consumed / (target || 1)) * 100));
  const tone = over ? C.danger : accent;
  return (
    <View style={[styles.macroTile, !last && styles.macroTileDivider]}>
      <View style={styles.macroLabelRow}>
        <Ionicons name={icon} size={13} color={tone} />
        <Text style={styles.macroLabel} numberOfLines={1}>
          {label}
        </Text>
      </View>
      <Text style={styles.macroValueLine} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
        <Text style={[styles.macroConsumed, over && { color: C.danger }]}>
          {Math.round(consumed)}
        </Text>
        <Text style={styles.macroTarget}>
          {' / '}
          {Math.round(target)} {unit}
        </Text>
      </Text>
      <View style={{ marginTop: 9 }}>
        <ProgressBar percent={pct} height={5} colors={over ? GRAD_DANGER : gradient} minPercent={pct > 0 ? 4 : 0} />
      </View>
    </View>
  );
}

/** Bardak bazlı bölmeli su göstergesi. */
function GlassSegments({ total, filled }: { total: number; filled: number }) {
  return (
    <View style={{ flexDirection: 'row', gap: 3 }}>
      {Array.from({ length: total }).map((_, i) => (
        <View
          key={i}
          style={{
            flex: 1,
            height: 8,
            borderRadius: 4,
            backgroundColor: i < filled ? C.sky : '#DDEFFB',
            opacity: i < filled ? 1 - (total - 1 - i) * 0.0 : 1,
          }}
        />
      ))}
    </View>
  );
}

/** Statik, sakin renkli arka plan (animasyonsuz). */
function Orb({
  size,
  rgb,
  alpha,
  style,
}: {
  size: number;
  rgb: string;
  alpha: number;
  style: ViewStyle;
}) {
  return (
    <View pointerEvents="none" style={[{ position: 'absolute', width: size, height: size }, style]}>
      {[1, 0.72, 0.46].map((l, i) => {
        const s = size * l;
        return (
          <View
            key={i}
            style={{
              position: 'absolute',
              width: s,
              height: s,
              borderRadius: s / 2,
              top: (size - s) / 2,
              left: (size - s) / 2,
              backgroundColor: `rgba(${rgb},${alpha})`,
            }}
          />
        );
      })}
    </View>
  );
}

function Background() {
  return (
    <View style={StyleSheet.absoluteFillObject} pointerEvents="none">
      <LinearGradient colors={GRAD_BG} locations={[0, 0.45, 1]} style={StyleSheet.absoluteFillObject} />
      <Orb size={SCREEN_W * 1.1} rgb="16,185,129" alpha={0.025} style={{ top: -SCREEN_H * 0.06, right: -SCREEN_W * 0.4 }} />
      <Orb size={SCREEN_W * 0.9} rgb="186,230,253" alpha={0.04} style={{ bottom: SCREEN_H * 0.05, left: -SCREEN_W * 0.45 }} />
    </View>
  );
}

/* ────────────────────────────────────────────────────────────────────────────
 * Ana Ekran
 * ────────────────────────────────────────────────────────────────────────── */

export const HomeScreen = () => {
  const { t, i18n } = useTranslation();
  const currentLang: AppLanguage = i18n.language?.startsWith('en') ? 'en' : 'tr';
  const localeTag = currentLang === 'en' ? 'en-US' : 'tr-TR';

  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const { triggerTransition } = usePageTransition();
  const user = useUserStore((s) => s.user);
  const userId = Number(user?.id) || 1;

  const [refreshing, setRefreshing] = useState(false);
  const [data, setData] = useState<any>(null);

  const [waterMl, setWaterMl] = useState<number>(0);
  const [waterAdding, setWaterAdding] = useState(false);

  const [quickMeal, setQuickMeal] = useState('');
  const [quickAmount, setQuickAmount] = useState('');
  const [mealLogging, setMealLogging] = useState(false);

  const [mealFocused, setMealFocused] = useState(false);
  const [amountFocused, setAmountFocused] = useState(false);

  const notifyWatchRefresh = useCallback(() => {
    if (Platform.OS !== 'ios') return;
    try {
      NativeModules.WatchBridge?.notifyWatchRefresh?.();
    } catch (_) { }
  }, []);

  const handleSwitchLanguage = async (lang: AppLanguage) => {
    if (lang === currentLang) return;
    try {
      Haptics.selectionAsync();
    } catch (_) { }
    await changeAppLanguage(lang);
    if (Platform.OS === 'ios') {
      try {
        NativeModules.WatchBridge?.syncLanguageToWatch?.(lang);
      } catch (_) { }
    }
  };

  const dailyMotivation = useMemo(() => {
    const quotes = t('home.quotes', { returnObjects: true }) as string[];
    const list =
      Array.isArray(quotes) && quotes.length > 0
        ? quotes
        : currentLang === 'en'
          ? HOME_EN.home.quotes
          : HOME_TR.home.quotes;
    const dayOfYear = Math.floor(
      (new Date().getTime() - new Date(new Date().getFullYear(), 0, 0).getTime()) /
      (1000 * 60 * 60 * 24)
    );
    return list[dayOfYear % list.length];
  }, [t, currentLang]);

  const [streakCount, setStreakCount] = useState<number>(1);

  useEffect(() => {
    const updateStreak = async () => {
      try {
        const now = new Date();
        const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

        const STREAK_KEY = `@dietco_streak_${userId}`;
        const LAST_LOGIN_KEY = `@dietco_last_login_${userId}`;

        const lastLogin = await AsyncStorage.getItem(LAST_LOGIN_KEY);
        const savedStreak = await AsyncStorage.getItem(STREAK_KEY);
        let currentStreak = savedStreak ? parseInt(savedStreak, 10) : 1;

        if (!lastLogin) {
          currentStreak = 1;
          await AsyncStorage.setItem(LAST_LOGIN_KEY, todayStr);
          await AsyncStorage.setItem(STREAK_KEY, '1');
        } else if (lastLogin === todayStr) {
          currentStreak = Math.max(1, currentStreak);
        } else {
          const [lastY, lastM, lastD] = lastLogin.split('-').map(Number);
          const [todayY, todayM, todayD] = todayStr.split('-').map(Number);

          const lastDateUtc = Date.UTC(lastY, lastM - 1, lastD);
          const todayDateUtc = Date.UTC(todayY, todayM - 1, todayD);
          const diffDays = Math.round((todayDateUtc - lastDateUtc) / (1000 * 60 * 60 * 24));

          if (diffDays === 1) {
            currentStreak += 1;
          } else if (diffDays > 1) {
            currentStreak = 1;
          }

          await AsyncStorage.setItem(LAST_LOGIN_KEY, todayStr);
          await AsyncStorage.setItem(STREAK_KEY, currentStreak.toString());
        }

        setStreakCount(currentStreak);
      } catch (e) {
        console.error('Streak hesaplama hatası:', e);
      }
    };

    updateStreak();
  }, [userId]);

  const aiWaterTargetLiters = useMemo(() => {
    const weight = Number(user?.weight_kg || (user as any)?.weight) || 75;
    let base = (weight * 35) / 1000;

    if (user?.goal === 'weight_gain' || user?.goal === 'muscle_gain') {
      base += 0.5;
    } else if (user?.goal === 'fat_loss') {
      base += 0.3;
    }

    return Math.round(base * 10) / 10;
  }, [user?.weight_kg, (user as any)?.weight, user?.goal]);

  const aiWaterTargetMl = Math.round(aiWaterTargetLiters * 1000);

  const nextMeal = useMemo(() => {
    const h = new Date().getHours();
    if (h >= 6 && h < 11) {
      return { name: t('home.meals.breakfast'), time: '08:30', icon: 'sunny-outline' as IconName };
    }
    if (h >= 11 && h < 15) {
      return { name: t('home.meals.lunch'), time: '12:45', icon: 'restaurant-outline' as IconName };
    }
    if (h >= 15 && h < 18) {
      return { name: t('home.meals.snack'), time: '16:30', icon: 'nutrition-outline' as IconName };
    }
    return { name: t('home.meals.dinner'), time: '19:30', icon: 'moon-outline' as IconName };
  }, [t, currentLang]);

  const fetchDashboard = useCallback(
    async (silent = false) => {
      if (!userId) return;

      try {
        const res = await api.get(`/api/dashboard?userId=${userId}&lang=${currentLang}`, {
          headers: { 'Accept-Language': currentLang },
        });
        if (res?.data) {
          setData(res.data);
          if (res.data.waterConsumed !== undefined) {
            setWaterMl(Number(res.data.waterConsumed));
          }

          const now = new Date();
          const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
          await AsyncStorage.setItem(`@dietco_dashboard_cache_${userId}`, JSON.stringify(res.data));
          await AsyncStorage.setItem(`@dietco_dashboard_date_${userId}`, todayStr);
        }
      } catch (err) {
        console.error('Dashboard senkronizasyon hatası:', err);
      } finally {
        if (!silent) setRefreshing(false);
      }
    },
    [userId, currentLang]
  );

  // Apple Watch'tan su, öğün veya dil değişikliği geldiğinde iPhone ekranını canlı yenile
  useEffect(() => {
    if (Platform.OS !== 'ios' || !NativeModules.WatchBridge) return;
    const emitter = new NativeEventEmitter(NativeModules.WatchBridge);
    const sub = emitter.addListener('WatchDataUpdated', async (eventData: any) => {
      if (eventData?.type === 'language' && eventData?.language) {
        const nextLang: AppLanguage = String(eventData.language).toLowerCase().startsWith('en') ? 'en' : 'tr';
        if (nextLang !== currentLang) {
          await changeAppLanguage(nextLang);
          return;
        }
      }
      fetchDashboard(true);
    });
    return () => sub.remove();
  }, [fetchDashboard, currentLang]);

  // İlk yükleme + dil değişimi: önbellekten hızlı göster, sonra seçili dilde yenile.
  useEffect(() => {
    const initData = async () => {
      if (!userId) return;

      const now = new Date();
      const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      const CACHE_DATE_KEY = `@dietco_dashboard_date_${userId}`;

      try {
        const cachedDate = await AsyncStorage.getItem(CACHE_DATE_KEY);
        const cached = await AsyncStorage.getItem(`@dietco_dashboard_cache_${userId}`);

        if (cachedDate === todayStr && cached) {
          const parsed = JSON.parse(cached);
          setData(parsed);
          if (parsed?.waterConsumed !== undefined) {
            setWaterMl(Number(parsed.waterConsumed));
          }
        } else {
          setWaterMl(0);
        }
      } catch (_) { }

      fetchDashboard(true);
    };

    initData();
  }, [userId, fetchDashboard]);

  useFocusEffect(
    useCallback(() => {
      if (userId) {
        fetchDashboard(true);
      }
    }, [userId, fetchDashboard])
  );

  const onRefresh = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setRefreshing(true);
    fetchDashboard(false);
    notifyWatchRefresh();
  };

  const waterTick = useRef(new Animated.Value(1)).current;

  const tickWater = () => {
    Animated.sequence([
      Animated.timing(waterTick, {
        toValue: 1.05,
        duration: 140,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(waterTick, {
        toValue: 1,
        duration: 180,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start();
  };

  const handleAddWater = async () => {
    if (waterAdding) return;
    setWaterAdding(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    tickWater();

    const prevWater = waterMl;
    const optimisticWater = prevWater + 200;
    setWaterMl(optimisticWater);

    try {
      const res = await api.post(
        '/api/water/add',
        {
          userId,
          amount: 200,
          language: currentLang,
        },
        {
          headers: { 'Accept-Language': currentLang },
        }
      );

      if (res.data?.waterConsumed !== undefined) {
        const finalWater = Number(res.data.waterConsumed);
        setWaterMl(finalWater);

        setData((prev: any) => ({
          ...prev,
          waterConsumed: finalWater,
        }));
      }

      notifyWatchRefresh();
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (err) {
      setWaterMl(prevWater);
      console.log('Su kaydedilemedi:', err);
    } finally {
      setWaterAdding(false);
    }
  };

  const handleQuickMealSubmit = async () => {
    const meal = quickMeal.trim();
    if (!meal || mealLogging) return;

    setMealLogging(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

    const fullMessage =
      currentLang === 'en'
        ? quickAmount.trim()
          ? `I ate ${quickAmount.trim()} grams of ${meal}, please add this to my food log`
          : `I ate ${meal}, please add this to my food log`
        : quickAmount.trim()
          ? `${quickAmount.trim()} gram ${meal} yedim, bunu günlüğüme ekle`
          : `${meal} yedim, bunu günlüğüme ekle`;

    try {
      const res = await api.post(
        '/api/chat',
        {
          message: fullMessage,
          userId,
          language: currentLang,
        },
        {
          headers: { 'Accept-Language': currentLang },
        }
      );

      if (res.data?.loggedItem) {
        const addedCal = Number(res.data.loggedItem.calories) || 0;
        const addedProtein = Number(res.data.loggedItem.protein_g) || 0;
        const addedCarbs = Number(res.data.loggedItem.carbs_g) || 0;
        const addedFats = Number(res.data.loggedItem.fats_g) || 0;

        setData((prev: any) => ({
          ...prev,
          caloriesConsumed: (Number(prev?.caloriesConsumed) || 0) + addedCal,
          proteinConsumed: (Number(prev?.proteinConsumed) || 0) + addedProtein,
          carbsConsumed: (Number(prev?.carbsConsumed) || 0) + addedCarbs,
          fatConsumed: (Number(prev?.fatConsumed) || 0) + addedFats,
        }));
      }

      setQuickMeal('');
      setQuickAmount('');
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      Alert.alert(
        t('home.loggedTitle'),
        res.data?.loggedItem
          ? t('home.loggedMessage', {
            food: res.data.loggedItem.food_name,
            calories: res.data.loggedItem.calories,
          })
          : t('home.mealProcessed')
      );

      await fetchDashboard(true);
      notifyWatchRefresh();
    } catch (err: any) {
      Alert.alert(
        t('home.mealErrorTitle'),
        t('home.mealErrorDesc', { error: err?.message || t('home.unknownError') })
      );
    } finally {
      setMealLogging(false);
    }
  };

  /* ── Türetilmiş Değerler ──────────────────────────────────────────────── */

  const consumedCal = Number(data?.caloriesConsumed) || 0;
  const targetCal = Number(data?.caloriesTarget || user?.calorie_target) || 2200;
  const isExceeded = consumedCal > targetCal;
  const exceededAmount = Math.round(consumedCal - targetCal);
  const remainingCal = Math.max(0, Math.round(targetCal - consumedCal));
  const calPercent = Math.min(100, Math.round((consumedCal / (targetCal || 1)) * 100));

  const proteinConsumed = Number(data?.proteinConsumed) || 0;
  const proteinTarget = Number(data?.proteinTarget || user?.protein_target) || 120;
  const carbsConsumed = Number(data?.carbsConsumed) || 0;
  const carbsTarget = Number(data?.carbsTarget || user?.carbs_target) || 250;
  const fatConsumed = Number(data?.fatConsumed) || 0;
  const fatTarget = Number(data?.fatTarget || user?.fats_target) || 70;

  const waterPercent = Math.min(100, Math.round((waterMl / (aiWaterTargetMl || 1)) * 100));
  const waterLitersConsumed = (waterMl / 1000).toFixed(2);
  const isWaterLow = waterPercent < 40 && new Date().getHours() >= 14;

  const canSendMeal = !!quickMeal.trim() && !mealLogging;

  const barFocused = mealFocused || amountFocused;
  const focusAnim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(focusAnim, {
      toValue: barFocused ? 1 : 0,
      duration: 220,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  }, [barFocused, focusAnim]);

  const inputBorderColor = focusAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [C.hairline, '#A7F3D0'],
  });

  const coachNote =
    data?.aiRecommendation ||
    (isWaterLow
      ? t('home.coachWaterLow', { liters: waterLitersConsumed })
      : isExceeded
        ? t('home.coachCalorieExceeded', { amount: exceededAmount })
        : t('home.coachRemaining', { amount: remainingCal }));

  const fmt = (n: number) => Math.round(n).toLocaleString(localeTag);

  /* ── Türetilmiş görünüm verileri ───────────────────────────────────────── */

  const now = new Date();
  const hourNow = now.getHours();
  const greeting =
    hourNow >= 5 && hourNow < 12
      ? t('home.greetingMorning')
      : hourNow >= 12 && hourNow < 18
        ? t('home.greetingAfternoon')
        : hourNow >= 18 && hourNow < 22
          ? t('home.greetingEvening')
          : t('home.greetingNight');

  const userName: string = String((user as any)?.name || (user as any)?.first_name || '').trim();
  const firstName = userName.split(' ')[0];

  const weekdaysShort = t('home.weekdaysShort', { returnObjects: true }) as unknown as string[];
  const monthsLong = t('home.monthsLong', { returnObjects: true }) as unknown as string[];
  const dateLine =
    Array.isArray(monthsLong) && monthsLong.length === 12
      ? `${now.getDate()} ${monthsLong[now.getMonth()]}`
      : '';

  const weekDays = Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (6 - i));
    return {
      key: i,
      label: Array.isArray(weekdaysShort) ? weekdaysShort[d.getDay()] : '',
      day: d.getDate(),
      active: i >= 7 - Math.min(Math.max(streakCount, 1), 7),
      today: i === 6,
    };
  });

  const quickFoods = (t('home.quickFoods', { returnObjects: true }) as unknown as string[]) || [];

  const glassTotal = Math.min(15, Math.max(4, Math.ceil(aiWaterTargetMl / 200)));
  const glassFilled = Math.min(glassTotal, Math.floor(waterMl / 200));

  const proteinLeft = Math.max(0, Math.round(proteinTarget - proteinConsumed));
  const waterLeftMl = Math.max(0, Math.round(aiWaterTargetMl - waterMl));

  const heroGradient = isExceeded ? GRAD_HERO_DANGER : GRAD_HERO;
  const heroBase = isExceeded ? '#B91C1C' : '#047857';

  /* ── Render ───────────────────────────────────────────────────────────── */

  return (
    <View style={styles.root}>
      <Background />

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={{
            paddingTop: insets.top + 10,
            paddingBottom: 120,
            paddingHorizontal: 20,
          }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={C.emerald} />
          }
        >
          {/* ── Selamlama + dil seçici ─────────────────────────────────────── */}
          <FadeInUp delay={0} style={styles.topRow}>
            <View style={styles.greetingWrap}>
              <Text style={styles.greetingText} numberOfLines={1}>
                {firstName ? `${greeting}, ${firstName}` : greeting}
              </Text>
              {!!dateLine && (
                <Text style={styles.dateText} numberOfLines={1}>
                  {dateLine}
                </Text>
              )}
            </View>

            <View style={styles.langSwitch}>
              {(
                [
                  { code: 'tr', flag: '🇹🇷', label: 'TR' },
                  { code: 'en', flag: '🇬🇧', label: 'EN' },
                ] as const
              ).map((item) => {
                const active = currentLang === item.code;
                return (
                  <Pressable
                    key={item.code}
                    onPress={() => handleSwitchLanguage(item.code)}
                    accessibilityRole="button"
                    accessibilityLabel={item.label}
                    accessibilityState={{ selected: active }}
                    hitSlop={6}
                    style={[styles.langChip, active && styles.langChipActive]}
                  >
                    <Text style={styles.langFlag}>{item.flag}</Text>
                    <Text style={[styles.langCode, active && styles.langCodeActive]}>
                      {item.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </FadeInUp>

          {/* ── Günün sözü · Logo · Seri ───────────────────────────────────── */}
          <FadeInUp delay={40} style={styles.headerRow}>
            <Surface
              fill
              radius={20}
              gradient={SURFACE_EMERALD}
              border="#CDEFDD"
              shadow={C.emerald}
              style={styles.quoteCardWrap}
              contentStyle={styles.quoteContent}
            >
              <View style={styles.quoteBadge}>
                <Ionicons name="sparkles" size={11} color={C.emerald} />
                <Text style={styles.quoteBadgeText} numberOfLines={1}>
                  {t('home.quoteBadge')}
                </Text>
              </View>
              <Text style={styles.quoteText} numberOfLines={4}>
                “{dailyMotivation}”
              </Text>
            </Surface>

            <LinearGradient
              colors={['#A7F3D0', '#FFFFFF', '#10B981']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.logoRing}
            >
              <View style={styles.logoInner}>
                <DietCoLogo size={44} width={44} height={44} />
              </View>
            </LinearGradient>

            <Surface
              radius={20}
              gradient={SURFACE_WARM}
              border="#FBD9B5"
              shadow="#F97316"
              style={styles.streakCardWrap}
              contentStyle={styles.streakContent}
            >
              <LinearGradient
                colors={['#FB923C', '#EA580C']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.flameBadge}
              >
                <Ionicons name="flame" size={16} color="#FFFFFF" />
              </LinearGradient>
              <Text style={styles.streakNumber} numberOfLines={1}>
                {streakCount}
              </Text>
              <Text
                style={styles.streakSub}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.8}
              >
                {t('home.dayStreak')}
              </Text>
            </Surface>
          </FadeInUp>

          {/* ── Haftalık seri şeridi ───────────────────────────────────────── */}
          <FadeInUp delay={70} style={styles.sectionGap}>
            <Surface
              radius={20}
              gradient={SURFACE_PLAIN}
              border="#E5EAE8"
              shadow="#0B172A"
              contentStyle={styles.weekContent}
            >
              <View style={styles.weekHeader}>
                <Text style={styles.weekTitle} numberOfLines={1}>
                  {t('home.weekTitle')}
                </Text>
                <Text style={styles.weekMeta} numberOfLines={1}>
                  {t('home.streakMeta', { count: streakCount })}
                </Text>
              </View>
              <View style={styles.weekRow}>
                {weekDays.map((d) => (
                  <View key={d.key} style={styles.weekCol}>
                    <Text style={[styles.weekLabel, d.today && { color: C.emeraldDeep }]} numberOfLines={1}>
                      {d.label}
                    </Text>
                    {d.active ? (
                      <LinearGradient
                        colors={GRAD_EMERALD}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 1 }}
                        style={[styles.weekDot, d.today && styles.weekDotToday]}
                      >
                        <Ionicons name="checkmark" size={15} color="#FFFFFF" />
                      </LinearGradient>
                    ) : (
                      <View style={[styles.weekDot, styles.weekDotIdle]}>
                        <Text style={styles.weekDayNum}>{d.day}</Text>
                      </View>
                    )}
                  </View>
                ))}
              </View>
            </Surface>
          </FadeInUp>

          {/* ── 1. Hero: Günlük kalori ve makro dengesi ─────────────────────── */}
          <FadeInUp delay={110} style={styles.sectionGap}>
            <View
              style={[styles.heroShadow, { shadowColor: isExceeded ? C.danger : C.emeraldDeep }]}
            >
              <View style={[styles.heroClip, { backgroundColor: heroBase }]}>
                <LinearGradient
                  colors={heroGradient}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.heroTop}
                >
                  <View pointerEvents="none" style={styles.heroCircleA} />
                  <View pointerEvents="none" style={styles.heroCircleB} />

                  <View style={styles.heroHeader}>
                    <View style={styles.heroTitleRow}>
                      <View style={styles.heroDot} />
                      <Text style={styles.heroTitle} numberOfLines={1}>
                        {isExceeded ? t('home.calorieExceeded') : t('home.dailyCalorieBalance')}
                      </Text>
                    </View>
                    <View style={styles.heroPercentChip}>
                      <Text style={styles.heroPercentText}>
                        {t('home.percentValue', { percent: calPercent })}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.heroMid}>
                    <View style={styles.heroNumberCol}>
                      <Text
                        style={styles.heroNumber}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.6}
                      >
                        {isExceeded ? `+${fmt(exceededAmount)}` : fmt(remainingCal)}
                      </Text>
                      <Text style={styles.heroCaption} numberOfLines={1}>
                        {isExceeded ? t('home.kcalExceeded') : t('home.kcalLeft')}
                      </Text>
                    </View>

                    <View style={styles.heroStats}>
                      <View>
                        <Text style={styles.heroStatValue} numberOfLines={1}>
                          {fmt(consumedCal)}
                        </Text>
                        <Text style={styles.heroStatLabel} numberOfLines={1}>
                          {t('home.consumedKcal')}
                        </Text>
                      </View>
                      <View>
                        <Text style={styles.heroStatValue} numberOfLines={1}>
                          {fmt(targetCal)}
                        </Text>
                        <Text style={styles.heroStatLabel} numberOfLines={1}>
                          {t('home.targetKcal')}
                        </Text>
                      </View>
                    </View>
                  </View>

                  <ProgressBar
                    percent={calPercent}
                    height={10}
                    minPercent={calPercent > 0 ? 4 : 0}
                    colors={GRAD_WHITE}
                    track="rgba(255,255,255,0.25)"
                  />

                  {isExceeded && (
                    <View style={styles.exceededBanner}>
                      <Ionicons name="alert-circle" size={15} color="#FFFFFF" />
                      <Text style={styles.exceededText}>
                        {t('home.calorieExceededBanner', { amount: fmt(exceededAmount) })}
                      </Text>
                    </View>
                  )}
                </LinearGradient>

                <View style={styles.macroPanel}>
                  <MacroTile
                    label={t('home.protein')}
                    icon="barbell-outline"
                    consumed={proteinConsumed}
                    target={proteinTarget}
                    unit={t('home.gramUnit')}
                    gradient={GRAD_EMERALD}
                    accent={C.emerald}
                  />
                  <MacroTile
                    label={t('home.carbs')}
                    icon="nutrition-outline"
                    consumed={carbsConsumed}
                    target={carbsTarget}
                    unit={t('home.gramUnit')}
                    gradient={GRAD_AMBER}
                    accent={C.amber}
                  />
                  <MacroTile
                    label={t('home.fat')}
                    icon="pie-chart-outline"
                    consumed={fatConsumed}
                    target={fatTarget}
                    unit={t('home.gramUnit')}
                    gradient={GRAD_VIOLET}
                    accent={C.violet}
                    over={fatConsumed > fatTarget}
                    last
                  />
                </View>
              </View>
            </View>
          </FadeInUp>

          {/* ── 2. Su & sıradaki öğün ──────────────────────────────────────── */}
          <FadeInUp delay={150} style={[styles.bentoRow, styles.sectionGap]}>
            <Surface
              fill
              radius={22}
              gradient={SURFACE_SKY}
              border="#BAE6FD"
              shadow={C.sky}
              style={styles.bentoCell}
              contentStyle={styles.bentoContent}
            >
              <View style={styles.bentoHeader}>
                <View style={styles.bentoTitleRow}>
                  <LinearGradient colors={GRAD_SKY} style={styles.iconBadge}>
                    <Ionicons name="water" size={14} color="#FFFFFF" />
                  </LinearGradient>
                  <Text style={[styles.bentoTitle, { color: C.skyDark }]} numberOfLines={1}>
                    {t('home.waterTitle')}
                  </Text>
                </View>
              </View>

              <Animated.View
                style={{ transform: [{ scale: waterTick }], alignSelf: 'flex-start', marginTop: 14 }}
              >
                <View style={styles.waterAmountRow}>
                  <Text style={styles.waterAmount} numberOfLines={1}>
                    {waterLitersConsumed}
                  </Text>
                  <Text style={styles.waterUnit}> {t('home.litersUnit')}</Text>
                </View>
              </Animated.View>
              <Text style={styles.waterTarget} numberOfLines={1}>
                / {aiWaterTargetLiters} {t('home.litersUnit')}
              </Text>

              <View style={{ marginTop: 12 }}>
                <GlassSegments total={glassTotal} filled={glassFilled} />
              </View>

              <Text style={styles.waterGlasses} numberOfLines={2}>
                {t('home.glassesDrank', {
                  count: Math.round(waterMl / 200),
                  percent: waterPercent,
                })}
              </Text>

              {isWaterLow && (
                <View style={styles.warnRow}>
                  <Ionicons name="alert-circle" size={13} color={C.dangerLight} />
                  <Text style={styles.warnText} numberOfLines={2}>
                    {t('home.waterLowWarning')}
                  </Text>
                </View>
              )}

              <View style={{ flex: 1, minHeight: 10 }} />

              <Pressable
                onPress={handleAddWater}
                disabled={waterAdding}
                accessibilityRole="button"
                accessibilityLabel={t('home.addWaterAccessibility')}
                style={{ opacity: waterAdding ? 0.6 : 1, marginTop: 10 }}
              >
                <LinearGradient
                  colors={GRAD_SKY}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.waterBtn}
                >
                  <Ionicons name="add" size={16} color="#FFFFFF" />
                  <Text style={styles.waterBtnText} numberOfLines={1}>
                    {t('home.addWater')}
                  </Text>
                </LinearGradient>
              </Pressable>
            </Surface>

            <Pressable
              onPress={() => triggerTransition({ targetRoute: 'Plan' })}
              accessibilityRole="button"
              accessibilityLabel={`${nextMeal.name}, ${t('home.reviewPlan')}`}
              style={styles.bentoCell}
            >
              <Surface
                fill
                radius={22}
                gradient={SURFACE_EMERALD}
                border="#BFEBD6"
                shadow={C.emerald}
                contentStyle={styles.bentoContent}
              >
                <View style={styles.bentoHeader}>
                  <View style={styles.bentoTitleRow}>
                    <LinearGradient colors={GRAD_EMERALD} style={styles.iconBadge}>
                      <Ionicons name={nextMeal.icon} size={14} color="#FFFFFF" />
                    </LinearGradient>
                    <Text style={[styles.bentoTitle, { color: C.emeraldDeep }]} numberOfLines={1}>
                      {t('home.nextMealTitle')}
                    </Text>
                  </View>
                </View>

                <Text style={styles.mealName} numberOfLines={2}>
                  {nextMeal.name}
                </Text>
                <View style={styles.mealTimeRow}>
                  <Ionicons name="time-outline" size={14} color={C.textSecondary} />
                  <Text style={styles.mealTime} numberOfLines={1}>
                    {t('home.nextMealTime', { time: nextMeal.time })}
                  </Text>
                </View>

                <View style={{ flex: 1, minHeight: 10 }} />

                <View style={styles.mealAction}>
                  <Text style={styles.mealActionText} numberOfLines={1}>
                    {t('home.reviewPlan')}
                  </Text>
                  <Ionicons name="chevron-forward" size={14} color={C.emeraldDeep} />
                </View>
              </Surface>
            </Pressable>
          </FadeInUp>

          {/* ── 3. Hızlı öğün girişi ───────────────────────────────────────── */}
          <FadeInUp delay={190} style={styles.sectionGap}>
            {Array.isArray(quickFoods) && quickFoods.length > 0 && (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={styles.chipsRow}
                style={styles.chipsScroll}
              >
                {quickFoods.map((food) => (
                  <Pressable
                    key={food}
                    onPress={() => {
                      Haptics.selectionAsync();
                      setQuickMeal(food);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={food}
                    style={[styles.chip, quickMeal === food && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, quickMeal === food && styles.chipTextActive]}>
                      {food}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>
            )}

            <Surface
              radius={24}
              gradient={barFocused ? SURFACE_EMERALD : SURFACE_PLAIN}
              border="transparent"
              shadow={C.emerald}
              contentStyle={{ padding: 0 }}
            >
              <Animated.View style={[styles.inputBar, { borderColor: inputBorderColor }]}>
                <LinearGradient colors={['#ECFDF5', '#CFF5E2']} style={styles.foodIcon}>
                  <Ionicons name="restaurant" size={16} color={C.emerald} />
                </LinearGradient>

                <TextInput
                  style={styles.mealInput}
                  value={quickMeal}
                  onChangeText={setQuickMeal}
                  placeholder={t('home.quickMealPlaceholder')}
                  placeholderTextColor="#94A3B8"
                  onFocus={() => setMealFocused(true)}
                  onBlur={() => setMealFocused(false)}
                  returnKeyType="done"
                  editable={!mealLogging}
                  selectionColor={C.emerald}
                />

                <View style={[styles.amountWrap, amountFocused && styles.amountWrapFocused]}>
                  <TextInput
                    style={styles.amountInput}
                    value={quickAmount}
                    onChangeText={setQuickAmount}
                    placeholder={t('home.gramPlaceholder')}
                    placeholderTextColor="#94A3B8"
                    keyboardType="numeric"
                    onFocus={() => setAmountFocused(true)}
                    onBlur={() => setAmountFocused(false)}
                    onSubmitEditing={handleQuickMealSubmit}
                    editable={!mealLogging}
                    selectionColor={C.emerald}
                    maxLength={6}
                  />
                  {!!quickAmount && (
                    <Text style={[styles.amountSuffix, amountFocused && { color: C.emerald }]}>
                      {t('home.gramUnit')}
                    </Text>
                  )}
                </View>

                <Pressable
                  onPress={handleQuickMealSubmit}
                  disabled={!canSendMeal}
                  accessibilityRole="button"
                  accessibilityLabel={t('home.addMealAccessibility')}
                  accessibilityState={{ disabled: !canSendMeal }}
                  hitSlop={6}
                >
                  <LinearGradient
                    colors={canSendMeal ? ['#10B981', '#047857'] : ['#E5E7EB', '#CBD5E1']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={styles.sendBtn}
                  >
                    {mealLogging ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <Ionicons name="arrow-up" size={18} color="#FFFFFF" />
                    )}
                  </LinearGradient>
                </Pressable>
              </Animated.View>
            </Surface>
          </FadeInUp>

          {/* ── 4. DietCo AI koç notu ──────────────────────────────────────── */}
          <FadeInUp delay={230} style={styles.sectionGap}>
            <Pressable
              onPress={() => {
                Haptics.selectionAsync();
                triggerTransition({ targetRoute: 'Chat', variant: 'chat' });
              }}
              accessibilityRole="button"
              accessibilityLabel={t('home.talkToCoachAccessibility')}
            >
              <Surface
                radius={24}
                gradient={SURFACE_EMERALD}
                border="#CDEFDD"
                shadow={C.emerald}
                contentStyle={styles.coachContent}
              >
                <LinearGradient
                  colors={['#059669', '#10B981', '#A7F3D0']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={styles.coachStrip}
                />

                <View style={styles.coachHeader}>
                  <View style={styles.coachBadge}>
                    <LinearGradient
                      colors={['#10B981', '#047857']}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 1 }}
                      style={styles.coachAvatar}
                    >
                      <Ionicons name="sparkles" size={15} color="#FFFFFF" />
                    </LinearGradient>
                    <View style={{ flexShrink: 1 }}>
                      <Text style={styles.coachTitle} numberOfLines={1}>
                        {t('home.coachTitle')}
                      </Text>
                      <Text style={styles.coachSub} numberOfLines={1}>
                        {t('home.personalCoachNote')}
                      </Text>
                    </View>
                  </View>
                  <View style={styles.chevronCircle}>
                    <Ionicons name="chevron-forward" size={14} color={C.emerald} />
                  </View>
                </View>

                <Text style={styles.coachNote} numberOfLines={4}>
                  {coachNote}
                </Text>

                <View style={styles.insightRow}>
                  <View style={styles.insightPill}>
                    <Ionicons
                      name={proteinLeft > 0 ? 'barbell-outline' : 'checkmark-circle'}
                      size={13}
                      color={C.emeraldDeep}
                    />
                    <Text style={styles.insightText} numberOfLines={1}>
                      {proteinLeft > 0
                        ? t('home.proteinLeft', { amount: proteinLeft })
                        : t('home.proteinDone')}
                    </Text>
                  </View>
                  <View style={[styles.insightPill, styles.insightPillSky]}>
                    <Ionicons
                      name={waterLeftMl > 0 ? 'water-outline' : 'checkmark-circle'}
                      size={13}
                      color={C.skyDark}
                    />
                    <Text style={[styles.insightText, { color: C.skyDark }]} numberOfLines={1}>
                      {waterLeftMl > 0
                        ? t('home.waterLeft', { amount: waterLeftMl })
                        : t('home.waterDone')}
                    </Text>
                  </View>
                </View>

                <View style={styles.coachAction}>
                  <Ionicons name="chatbubble-ellipses-outline" size={14} color={C.emeraldDeep} />
                  <Text style={styles.coachActionText} numberOfLines={1}>
                    {t('home.talkToCoach')}
                  </Text>
                </View>
              </Surface>
            </Pressable>
          </FadeInUp>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
};

/* ────────────────────────────────────────────────────────────────────────────
 * Stiller
 * ────────────────────────────────────────────────────────────────────────── */

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F6FAF8' },
  scrollView: { flex: 1 },
  sectionGap: { marginTop: 16 },

  /* Selamlama + dil */
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 14,
  },
  greetingWrap: { flex: 1, minWidth: 0 },
  greetingText: { fontSize: 20, fontWeight: '800', letterSpacing: -0.4, color: C.textPrimary },
  dateText: { fontSize: 12.5, fontWeight: '600', color: C.textMeta, marginTop: 2 },
  langSwitch: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: C.hairline,
    borderRadius: 999,
    padding: 3,
    gap: 2,
  },
  langChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  langChipActive: { backgroundColor: '#D1FAE5' },
  langFlag: { fontSize: 13 },
  langCode: { fontSize: 12, fontWeight: '700', color: C.textMeta, letterSpacing: 0.4 },
  langCodeActive: { color: C.emeraldDeep },

  /* Üst bar */
  headerRow: { flexDirection: 'row', alignItems: 'stretch', gap: 10 },
  quoteCardWrap: { flex: 1, minWidth: 0 },
  quoteContent: { paddingHorizontal: 14, paddingVertical: 12, justifyContent: 'center' },
  quoteBadge: { flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 6 },
  quoteBadgeText: { flexShrink: 1, fontSize: 9.5, fontWeight: '800', color: C.emerald, letterSpacing: 0.9 },
  quoteText: { fontSize: 12.5, lineHeight: 18, fontWeight: '500', fontStyle: 'italic', color: C.textBody },
  logoRing: {
    width: 62,
    height: 62,
    borderRadius: 31,
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 2,
  },
  logoInner: {
    width: '100%',
    height: '100%',
    borderRadius: 29,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  streakCardWrap: { width: 84 },
  streakContent: { alignItems: 'center', justifyContent: 'center', paddingVertical: 12, paddingHorizontal: 6 },
  flameBadge: { width: 30, height: 30, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  streakNumber: { fontSize: 24, fontWeight: '800', color: '#9A3412', marginTop: 6, ...TABULAR },
  streakSub: { fontSize: 9.5, fontWeight: '800', color: '#C2410C', letterSpacing: 0.6, maxWidth: '100%' },

  /* Haftalık şerit */
  weekContent: { paddingHorizontal: 14, paddingTop: 12, paddingBottom: 12 },
  weekHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 10 },
  weekTitle: { flexShrink: 1, fontSize: 13, fontWeight: '800', color: C.textPrimary },
  weekMeta: { flexShrink: 1, fontSize: 12, fontWeight: '700', color: '#C2410C', ...TABULAR },
  weekRow: { flexDirection: 'row', gap: 4 },
  weekCol: { flex: 1, alignItems: 'center', gap: 6 },
  weekLabel: { fontSize: 11, fontWeight: '700', color: C.textMeta },
  weekDot: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  weekDotToday: { borderWidth: 2, borderColor: '#FFFFFF', shadowColor: C.emerald, shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.35, shadowRadius: 6, elevation: 3 },
  weekDotIdle: { backgroundColor: '#F1F5F4', borderWidth: 1, borderColor: '#E5EAE8' },
  weekDayNum: { fontSize: 12, fontWeight: '700', color: C.textMeta, ...TABULAR },

  /* Hero */
  heroShadow: {
    borderRadius: 28,
    backgroundColor: '#FFFFFF',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.22,
    shadowRadius: 24,
    elevation: 6,
  },
  heroClip: { borderRadius: 28, overflow: 'hidden' },
  heroCircleA: {
    position: 'absolute',
    width: 220,
    height: 220,
    borderRadius: 110,
    top: -90,
    right: -70,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  heroCircleB: {
    position: 'absolute',
    width: 150,
    height: 150,
    borderRadius: 75,
    bottom: -30,
    left: -60,
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  heroTop: { paddingHorizontal: 22, paddingTop: 20, paddingBottom: 22 },
  heroHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  heroTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1, minWidth: 0 },
  heroDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#FFFFFF' },
  heroTitle: { flexShrink: 1, fontSize: 11.5, fontWeight: '800', color: '#FFFFFF', letterSpacing: 0.9 },
  heroPercentChip: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.22)',
  },
  heroPercentText: { fontSize: 12.5, fontWeight: '800', color: '#FFFFFF', ...TABULAR },
  heroMid: { flexDirection: 'row', alignItems: 'flex-end', gap: 12, marginTop: 18, marginBottom: 18 },
  heroNumberCol: { flex: 1, minWidth: 0 },
  heroNumber: { fontSize: 58, lineHeight: 64, fontWeight: '800', color: '#FFFFFF', letterSpacing: -2, ...TABULAR },
  heroCaption: { fontSize: 14, fontWeight: '600', color: '#FFFFFF', opacity: 0.88 },
  heroStats: {
    flexShrink: 0,
    maxWidth: '44%',
    gap: 10,
    paddingLeft: 14,
    borderLeftWidth: 1,
    borderLeftColor: 'rgba(255,255,255,0.3)',
  },
  heroStatValue: { fontSize: 17, fontWeight: '800', color: '#FFFFFF', ...TABULAR },
  heroStatLabel: { fontSize: 11, fontWeight: '600', color: '#FFFFFF', opacity: 0.82, marginTop: 1 },
  exceededBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 14,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.2)',
  },
  exceededText: { flex: 1, fontSize: 12.5, fontWeight: '600', color: '#FFFFFF' },

  /* Makro paneli */
  macroPanel: { flexDirection: 'row', backgroundColor: '#FFFFFF', paddingVertical: 16, paddingHorizontal: 6 },
  macroTile: { flex: 1, minWidth: 0, paddingHorizontal: 12 },
  macroTileDivider: { borderRightWidth: 1, borderRightColor: '#EEF3F0' },
  macroLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 5 },
  macroLabel: { flexShrink: 1, fontSize: 12, fontWeight: '700', color: C.textSecondary },
  macroValueLine: { fontSize: 12, ...TABULAR },
  macroConsumed: { fontSize: 16, fontWeight: '800', color: C.textStrong, ...TABULAR },
  macroTarget: { fontSize: 12, fontWeight: '600', color: C.textMeta2, ...TABULAR },

  /* Bento */
  bentoRow: { flexDirection: 'row', gap: 12, alignItems: 'stretch' },
  bentoCell: { flex: 1, minWidth: 0 },
  bentoContent: { padding: 15, minHeight: 210, flexGrow: 1 },
  bentoHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  bentoTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 7, flexShrink: 1 },
  bentoTitle: { flexShrink: 1, fontSize: 10.5, fontWeight: '800', letterSpacing: 0.8 },
  iconBadge: { width: 26, height: 26, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  waterBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 9,
    borderRadius: 14,
    backgroundColor: C.sky,
  },
  waterBtnText: { fontSize: 12.5, fontWeight: '800', color: '#FFFFFF', ...TABULAR },
  waterAmountRow: { flexDirection: 'row', alignItems: 'baseline' },
  waterAmount: { fontSize: 30, lineHeight: 34, fontWeight: '800', letterSpacing: -1, color: C.skyDark, ...TABULAR },
  waterUnit: { fontSize: 14, fontWeight: '700', color: C.sky },
  waterTarget: { fontSize: 12, fontWeight: '600', color: C.textMeta, marginTop: 1, ...TABULAR },
  waterGlasses: { fontSize: 11.5, lineHeight: 16, fontWeight: '600', color: C.textSecondary, marginTop: 10 },
  warnRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 6 },
  warnText: { flexShrink: 1, fontSize: 11, fontWeight: '600', color: C.danger },
  mealName: { fontSize: 19, lineHeight: 24, fontWeight: '800', letterSpacing: -0.3, color: C.textPrimary, marginTop: 14 },
  mealTimeRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 5 },
  mealTime: { flexShrink: 1, fontSize: 13, fontWeight: '600', color: C.textSecondary, ...TABULAR },
  mealAction: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    maxWidth: '100%',
    gap: 4,
    paddingLeft: 11,
    paddingRight: 8,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    marginTop: 10,
  },
  mealActionText: { flexShrink: 1, fontSize: 11.5, fontWeight: '800', color: C.emeraldDeep },

  /* Hızlı giriş */
  chipsScroll: { marginHorizontal: -20, marginBottom: 10 },
  chipsRow: { paddingHorizontal: 20, gap: 8 },
  chip: {
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CDEFDD',
  },
  chipActive: { backgroundColor: '#D1FAE5', borderColor: '#34D399' },
  chipText: { fontSize: 12.5, fontWeight: '700', color: C.emeraldDeep },
  chipTextActive: { color: '#065F46' },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1.5,
    borderRadius: 24,
    paddingLeft: 10,
    paddingRight: 8,
    paddingVertical: 9,
  },
  foodIcon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  mealInput: {
    flex: 1,
    minWidth: 0,
    fontSize: 14.5,
    fontWeight: '500',
    color: C.textStrong,
    paddingVertical: Platform.OS === 'ios' ? 8 : 4,
  },
  amountWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    width: 74,
    backgroundColor: '#F4F7F6',
    borderWidth: 1,
    borderColor: '#E5EAE8',
    borderRadius: 14,
    paddingHorizontal: 8,
    paddingVertical: Platform.OS === 'ios' ? 8 : 5,
  },
  amountWrapFocused: { borderColor: C.emeraldLight, backgroundColor: '#ECFDF5' },
  amountInput: {
    flexShrink: 1,
    minWidth: 36,
    fontSize: 13,
    fontWeight: '700',
    color: C.textStrong,
    textAlign: 'center',
    padding: 0,
    ...TABULAR,
  },
  amountSuffix: { fontSize: 12, fontWeight: '700', color: C.textMeta, marginLeft: 2 },
  sendBtn: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },

  /* Koç */
  coachContent: { paddingHorizontal: 18, paddingTop: 20, paddingBottom: 16 },
  coachStrip: { position: 'absolute', top: 0, left: 0, right: 0, height: 3 },
  coachHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 12 },
  coachBadge: { flexDirection: 'row', alignItems: 'center', gap: 10, flexShrink: 1 },
  coachAvatar: { width: 34, height: 34, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  coachTitle: { fontSize: 13, fontWeight: '800', color: C.emeraldDeep, letterSpacing: 0.4 },
  coachSub: { fontSize: 11.5, fontWeight: '600', color: C.textMeta, marginTop: 1 },
  chevronCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  coachNote: { fontSize: 14, lineHeight: 21, fontWeight: '500', color: C.textBody },
  insightRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14 },
  insightPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    maxWidth: '100%',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: '#E3F8EE',
  },
  insightPillSky: { backgroundColor: '#E0F2FE' },
  insightText: { flexShrink: 1, fontSize: 11.5, fontWeight: '700', color: C.emeraldDeep },
  coachAction: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    maxWidth: '100%',
    gap: 6,
    marginTop: 14,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  coachActionText: { flexShrink: 1, fontSize: 12, fontWeight: '800', color: C.emeraldDeep },
});

export default HomeScreen;
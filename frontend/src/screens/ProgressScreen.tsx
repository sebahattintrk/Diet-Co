// frontend/src/screens/ProgressScreen.tsx
import React, { useEffect, useState, useCallback, useRef } from 'react';
import {
  View,
  Text,
  ScrollView,
  Pressable,
  TouchableOpacity,
  RefreshControl,
  ActivityIndicator,
  Alert,
  StyleSheet,
  Animated,
  Easing,
  Dimensions,
  StyleProp,
  ViewStyle,
  NativeEventEmitter,
  NativeModules,
  Platform,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { useTranslation } from 'react-i18next';

import { api } from '@/api/client';
import { useUserStore } from '@/store/userStore';
import i18n, { AppLanguage } from '@/i18n';

const PROGRESS_TR = {
  progress: {
    eyebrow: 'GELİŞİM & RAPORLAR',
    screenTitle: 'Günlük İlerleme',
    loading: 'Veriler yükleniyor…',
    deleteTitle: 'Öğünü Kaldır',
    deleteDesc:
      'Yanlış girdiğinizi düşünüyorsanız kaldırabilirsiniz öğünü.\n\n"{{food}}" öğününü kaldırmak istiyor musunuz?',
    cancel: 'Vazgeç',
    remove: 'Kaldır',
    errorTitle: 'Hata',
    deleteErrorDesc: 'Öğün silinemedi: {{url}}',
    reportErrorTitle: 'Rapor Hatası',
    reportErrorDesc: 'AI raporu oluşturulamadı: {{error}}',
    unknownError: 'Bilinmeyen hata',
    calorieExceeded: 'KALORİ HEDEFİ AŞILDI',
    dailyCalorieBalance: 'GÜNLÜK KALORİ DENGESİ',
    kcalConsumedSuffix: '/ {{target}} kcal tüketildi',
    kcalOverLabel: 'Aşılan kcal',
    kcalLeftLabel: 'Kalan kcal',
    loggedMealsLabel: 'Kayıtlı öğün',
    calorieExceededBanner: 'Günlük kalori hedefi {{amount}} kcal aşıldı!',
    goalReached: 'Hedefe tam ulaşıldı!',
    goalRemaining: 'Hedefe ulaşmak için {{amount}} kcal kaldı',
    protein: 'PROTEİN',
    carbs: 'KARB',
    healthyFat: 'SAĞLIKLI YAĞ',
    todaysMealsTitle: 'BUGÜN YENENLER (AI GÜNLÜK)',
    mealsCount: '{{count}} Öğün',
    mealMeta: 'Saat {{time}} · {{protein}}g Protein · {{carbs}}g Karb',
    emptyMealTitle: 'Bugün henüz bir öğün kaydetmedin.',
    emptyMealSub:
      'AI Koç\'a "150 gr tavuk pilav yedim" yaz, öğünün otomatik olarak buraya eklensin.',
    aiReportTitle: 'AI KOÇ ANALİZ RAPORU',
    reportIntro:
      'Beslenme disiplinini net veriler ve kişiselleştirilmiş koçluk geri bildirimiyle incele.',
    dailyReport: 'Günlük Rapor',
    weeklyReport: 'Haftalık Rapor',
    monthlyReport: 'Aylık Rapor',
    reportLoading: 'AI Koç verilerini analiz edip tabloyu hazırlıyor…',
    colMetric: 'METRİK',
    colTarget: 'HEDEF',
    colConsumed: 'ALINAN',
    colAverage: 'ORT.',
    periodAvgNote: 'Son {{days}} gün · {{logged}} kayıtlı günün ortalaması',
    periodNoData: 'Bu dönemde öğün kaydı yok.',
    colStatus: 'DURUM',
    rowCalories: '🔥 Kalori',
    rowProtein: '🥩 Protein',
    rowCarbs: '🌾 Karb',
    rowFat: '🥑 Yağ',
    statusBorderline: 'Sınırda',
    statusRemaining: '{{amount}} kaldı',
    statusOnTarget: 'Hedefte',
    statusHigh: 'Yüksek',
    statusBalanced: 'Dengeli',
  },
};

const PROGRESS_EN = {
  progress: {
    eyebrow: 'PROGRESS & REPORTS',
    screenTitle: 'Daily Progress',
    loading: 'Loading data…',
    deleteTitle: 'Remove Meal',
    deleteDesc:
      'If you think you logged this by mistake, you can remove it.\n\nDo you want to remove "{{food}}"?',
    cancel: 'Cancel',
    remove: 'Remove',
    errorTitle: 'Error',
    deleteErrorDesc: 'Could not delete meal: {{url}}',
    reportErrorTitle: 'Report Error',
    reportErrorDesc: 'Could not generate AI report: {{error}}',
    unknownError: 'Unknown error',
    calorieExceeded: 'CALORIE TARGET EXCEEDED',
    dailyCalorieBalance: 'DAILY CALORIE BALANCE',
    kcalConsumedSuffix: '/ {{target}} kcal consumed',
    kcalOverLabel: 'Over kcal',
    kcalLeftLabel: 'Left kcal',
    loggedMealsLabel: 'Logged meals',
    calorieExceededBanner: 'Daily calorie target exceeded by {{amount}} kcal!',
    goalReached: 'Daily target reached!',
    goalRemaining: '{{amount}} kcal left to reach your goal',
    protein: 'PROTEIN',
    carbs: 'CARBS',
    healthyFat: 'HEALTHY FAT',
    todaysMealsTitle: "TODAY'S LOGGED MEALS (AI LOG)",
    mealsCount: '{{count}} Meals',
    mealMeta: 'At {{time}} · {{protein}}g Protein · {{carbs}}g Carbs',
    emptyMealTitle: "You haven't logged any meals today.",
    emptyMealSub:
      'Tell AI Coach "I ate 150g chicken and rice" and your meal will appear here automatically.',
    aiReportTitle: 'AI COACH ANALYSIS REPORT',
    reportIntro:
      'Review your nutrition consistency with clear metrics and personalized coaching feedback.',
    dailyReport: 'Daily Report',
    weeklyReport: 'Weekly Report',
    monthlyReport: 'Monthly Report',
    reportLoading: 'AI Coach is analyzing your data and preparing the table…',
    colMetric: 'METRIC',
    colTarget: 'TARGET',
    colConsumed: 'CONSUMED',
    colAverage: 'AVG.',
    periodAvgNote: 'Last {{days}} days · average of {{logged}} logged days',
    periodNoData: 'No meals logged in this period.',
    colStatus: 'STATUS',
    rowCalories: '🔥 Calories',
    rowProtein: '🥩 Protein',
    rowCarbs: '🌾 Carbs',
    rowFat: '🥑 Fat',
    statusBorderline: 'On limit',
    statusRemaining: '{{amount}} left',
    statusOnTarget: 'On target',
    statusHigh: 'High',
    statusBalanced: 'Balanced',
  },
};

try {
  i18n.addResourceBundle('tr', 'translation', PROGRESS_TR, true, true);
  i18n.addResourceBundle('en', 'translation', PROGRESS_EN, true, true);
} catch (_) {}

interface ReportSection {
  kind: 'summary' | 'consistency' | 'body' | 'recommendation' | 'reminder';
  title: string;
  body: string;
}

interface ReportMetrics {
  days: number;
  logged_days: number;
  avg_calories: number | null;
  avg_protein: number | null;
  avg_carbs: number | null;
  avg_fats: number | null;
}

interface AiReportResponse {
  report: string;
  sections?: ReportSection[];
  metrics?: ReportMetrics;
  notice?: string | null;
  source?: 'gemini' | 'rule_engine';
  period?: 'daily' | 'weekly' | 'monthly';
}

interface ProgressData {
  targets: {
    calorie_target: number;
    protein_target: number;
    carbs_target: number;
    fats_target: number;
    goal: string;
    name: string;
  };
  today: {
    totals: {
      total_calories: number;
      total_protein: number;
      total_carbs: number;
      total_fats: number;
    };
    meals: Array<{
      id: number;
      food_name: string;
      calories: number;
      protein_g: number;
      carbs_g: number;
      fats_g: number;
      time: string;
    }>;
  };
  weeklyTrend: Array<{ log_date: string; calories: number; protein: number }>;
  monthlyStats: {
    logged_days: number;
    avg_daily_calories: number;
    avg_daily_protein: number;
  };
}

type GradientColors = [string, string, ...string[]];
type IconName = React.ComponentProps<typeof Ionicons>['name'];

const { width: SCREEN_W, height: SCREEN_H } = Dimensions.get('window');

const C = {
  hairline: '#E5EAE8',
  track: '#EEF3F0',
  emerald: '#059669',
  emeraldDeep: '#047857',
  emeraldLight: '#10B981',
  sky: '#0284C7',
  textPrimary: '#0B172A',
  textStrong: '#111827',
  textSecondary: '#475569',
  textBody: '#374151',
  textMeta: '#64748B',
  textMeta2: '#6B7280',
  danger: '#DC2626',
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
const GRAD_WHITE: GradientColors = ['#FFFFFF', '#E7FBF1'];

const SURFACE_WARM: GradientColors = ['#FFFFFF', '#FFF8F0', '#FFEFDD'];
const SURFACE_PLAIN: GradientColors = ['#FFFFFF', '#FFFFFF', '#F8FBFA'];

const TABULAR = { fontVariant: ['tabular-nums'] as ['tabular-nums'] };

/* ────────────────────────────────────────────────────────────────────────────
 * Tasarım Bileşenleri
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

function Surface({
  children,
  gradient = SURFACE_PLAIN,
  border = C.hairline,
  shadow = C.textPrimary,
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
          style={StyleSheet.absoluteFill}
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
  gradient,
  accent,
  over,
  last,
}: {
  label: string;
  icon: IconName;
  consumed: number;
  target: number;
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
          {Math.round(target)} g
        </Text>
      </Text>
      <View style={{ marginTop: 9 }}>
        <ProgressBar
          percent={pct}
          height={5}
          colors={over ? GRAD_DANGER : gradient}
          minPercent={pct > 0 ? 4 : 0}
        />
      </View>
    </View>
  );
}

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
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <LinearGradient colors={GRAD_BG} locations={[0, 0.45, 1]} style={StyleSheet.absoluteFill} />
      <Orb size={SCREEN_W * 1.1} rgb="16,185,129" alpha={0.025} style={{ top: -SCREEN_H * 0.06, right: -SCREEN_W * 0.4 }} />
      <Orb size={SCREEN_W * 0.9} rgb="186,230,253" alpha={0.04} style={{ bottom: SCREEN_H * 0.05, left: -SCREEN_W * 0.45 }} />
    </View>
  );
}

/* ────────────────────────────────────────────────────────────────────────────
 * Gelişim Ekranı
 * ────────────────────────────────────────────────────────────────────────── */

export function ProgressScreen() {
  const { t, i18n: i18nInstance } = useTranslation();
  const currentLang: AppLanguage = i18nInstance.language?.startsWith('en') ? 'en' : 'tr';
  const localeTag = currentLang === 'en' ? 'en-US' : 'tr-TR';

  const userId = useUserStore((s) => Number(s.user?.id) || 1);
  const insets = useSafeAreaInsets();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [data, setData] = useState<ProgressData | null>(null);

  const [reportPeriod, setReportPeriod] = useState<'daily' | 'weekly' | 'monthly'>('daily');
  const [reportLoading, setReportLoading] = useState(false);
  const [aiReport, setAiReport] = useState<AiReportResponse | null>(null);

  const fetchProgress = useCallback(
    async (silent = false) => {
      try {
        // Not: eski "/progress" yedeği kaldırıldı — o yol yok (404) ve asıl hatayı gizliyordu.
        const res = await api.get<ProgressData>(`/api/progress/${userId}?lang=${currentLang}`, {
          headers: { 'Accept-Language': currentLang },
        });
        setData(res.data);
      } catch (err) {
        console.error('Progress fetch error:', err);
      } finally {
        if (!silent) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [userId, currentLang]
  );

  useEffect(() => {
    fetchProgress(false);
  }, [fetchProgress]);

  useFocusEffect(
    useCallback(() => {
      if (userId) {
        fetchProgress(true);
      }
    }, [userId, fetchProgress])
  );

  useEffect(() => {
    if (Platform.OS !== 'ios' || !NativeModules.WatchBridge) return;
    const emitter = new NativeEventEmitter(NativeModules.WatchBridge);
    const sub = emitter.addListener('WatchDataUpdated', () => {
      fetchProgress(true);
    });
    return () => sub.remove();
  }, [fetchProgress]);

  const onRefresh = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setRefreshing(true);
    fetchProgress(false);
  };

  const handleDeleteMeal = async (mealId: number, foodName: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    Alert.alert(
      t('progress.deleteTitle'),
      t('progress.deleteDesc', { food: foodName }),
      [
        { text: t('progress.cancel'), style: 'cancel' },
        {
          text: t('progress.remove'),
          style: 'destructive',
          onPress: async () => {
            try {
              await api.delete(`/api/progress/meal/${mealId}`);
              Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
              fetchProgress(true);
              if (Platform.OS === 'ios') {
                NativeModules.WatchBridge?.notifyWatchRefresh?.();
              }
            } catch (err: any) {
              Alert.alert(
                t('progress.errorTitle'),
                t('progress.deleteErrorDesc', {
                  url: (err.config?.baseURL || '') + (err.config?.url || ''),
                })
              );
            }
          },
        },
      ]
    );
  };

  const handleGenerateReport = async (period: 'daily' | 'weekly' | 'monthly') => {
    setReportPeriod(period);
    setReportLoading(true);
    setAiReport(null);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

    try {
      const res = await api.post<AiReportResponse>(
        `/api/progress/${userId}/ai-report`,
        { period, language: currentLang },
        { headers: { 'Accept-Language': currentLang } }
      );
      setAiReport({ ...res.data, period });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (err: any) {
      Alert.alert(
        t('progress.reportErrorTitle'),
        t('progress.reportErrorDesc', {
          // Sunucunun açıklayıcı mesajını göster (axios'un "Request failed with status code 500" yerine)
          error: err?.response?.data?.error || err?.message || t('progress.unknownError'),
        })
      );
    } finally {
      setReportLoading(false);
    }
  };

  if (loading && !refreshing) {
    return (
      <View style={styles.root}>
        <Background />
        <View style={styles.center}>
          <ActivityIndicator size="large" color={C.emerald} />
          <Text style={styles.loadingText}>{t('progress.loading')}</Text>
        </View>
      </View>
    );
  }

  const totals = data?.today.totals || {
    total_calories: 0,
    total_protein: 0,
    total_carbs: 0,
    total_fats: 0,
  };
  const targets = data?.targets || {
    calorie_target: 2000,
    protein_target: 120,
    carbs_target: 250,
    fats_target: 60,
  };

  const currentEatenCal = Number(totals.total_calories || 0);
  const targetCal = Number(targets.calorie_target || 2000);
  const isCalExceeded = currentEatenCal > targetCal;
  const exceededAmount = Math.round(currentEatenCal - targetCal);

  const calProgress = Math.min(100, Math.round((currentEatenCal / (targetCal || 1)) * 100));
  const proteinDiff = Math.round(Number(targets.protein_target) - Number(totals.total_protein));
  const calDiff = Math.round(targetCal - currentEatenCal);

  // Rapor tablosu: günlükte bugün, haftalık/aylıkta dönem ortalaması (önceden hep bugünü gösteriyordu)
  const reportMetrics = aiReport?.period && aiReport.period !== 'daily' ? aiReport.metrics : undefined;
  const tbl = reportMetrics
    ? {
        cal: Math.round(Number(reportMetrics.avg_calories) || 0),
        protein: Number(reportMetrics.avg_protein) || 0,
        carbs: Number(reportMetrics.avg_carbs) || 0,
        fats: Number(reportMetrics.avg_fats) || 0,
      }
    : {
        cal: currentEatenCal,
        protein: Number(totals.total_protein) || 0,
        carbs: Number(totals.total_carbs) || 0,
        fats: Number(totals.total_fats) || 0,
      };
  const tblCalExceeded = tbl.cal > targetCal;
  const tblCalDiff = Math.round(targetCal - tbl.cal);
  const tblProteinDiff = Math.round(Number(targets.protein_target) - tbl.protein);

  const heroGradient = isCalExceeded ? GRAD_HERO_DANGER : GRAD_HERO;
  const heroBase = isCalExceeded ? '#B91C1C' : '#047857';

  return (
    <View style={styles.root}>
      <Background />

      <SafeAreaView edges={['top']} style={{ flex: 1 }}>
        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={{
            paddingTop: Math.max(insets.top * 0.1, 6),
            paddingBottom: 150,
            paddingHorizontal: 20,
          }}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={C.emerald} />
          }
        >
          {/* ── Üst Başlık ─────────────────────────────────────────────── */}
          <FadeInUp delay={0} style={styles.topRow}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.eyebrowText} numberOfLines={1}>
                {t('progress.eyebrow')}
              </Text>
              <Text style={styles.screenTitle} numberOfLines={1}>
                {t('progress.screenTitle')}
              </Text>
            </View>
          </FadeInUp>

          {/* ── 1. Hero: Günün Kalori & Makro Durumu Kartı ─────────────── */}
          <FadeInUp delay={50} style={styles.sectionGap}>
            <View
              style={[
                styles.heroShadow,
                { shadowColor: isCalExceeded ? C.danger : C.emeraldDeep },
              ]}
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
                        {isCalExceeded
                          ? t('progress.calorieExceeded')
                          : t('progress.dailyCalorieBalance')}
                      </Text>
                    </View>
                    <View style={styles.heroPercentChip}>
                      <Text style={styles.heroPercentText}>
                        {currentLang === 'en' ? `${calProgress}%` : `%${calProgress}`}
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
                        {currentEatenCal.toLocaleString(localeTag)}
                      </Text>
                      <Text style={styles.heroCaption} numberOfLines={1}>
                        {t('progress.kcalConsumedSuffix', {
                          target: targetCal.toLocaleString(localeTag),
                        })}
                      </Text>
                    </View>

                    <View style={styles.heroStats}>
                      <View>
                        <Text style={styles.heroStatValue} numberOfLines={1}>
                          {isCalExceeded ? `+${exceededAmount}` : Math.max(0, calDiff)}
                        </Text>
                        <Text style={styles.heroStatLabel} numberOfLines={1}>
                          {isCalExceeded
                            ? t('progress.kcalOverLabel')
                            : t('progress.kcalLeftLabel')}
                        </Text>
                      </View>
                      <View>
                        <Text style={styles.heroStatValue} numberOfLines={1}>
                          {data?.today.meals.length || 0}
                        </Text>
                        <Text style={styles.heroStatLabel} numberOfLines={1}>
                          {t('progress.loggedMealsLabel')}
                        </Text>
                      </View>
                    </View>
                  </View>

                  <ProgressBar
                    percent={calProgress}
                    height={10}
                    minPercent={calProgress > 0 ? 4 : 0}
                    colors={GRAD_WHITE}
                    track="rgba(255,255,255,0.25)"
                  />

                  {isCalExceeded ? (
                    <View style={styles.exceededBanner}>
                      <Ionicons name="alert-circle" size={15} color="#FFFFFF" />
                      <Text style={styles.exceededText}>
                        {t('progress.calorieExceededBanner', { amount: exceededAmount })}
                      </Text>
                    </View>
                  ) : (
                    <View style={styles.statusSubTextRow}>
                      <Text style={styles.heroSummaryText} numberOfLines={1}>
                        {calDiff === 0
                          ? t('progress.goalReached')
                          : t('progress.goalRemaining', { amount: calDiff })}
                      </Text>
                    </View>
                  )}
                </LinearGradient>

                <View style={styles.macroPanel}>
                  <MacroTile
                    label={t('progress.protein')}
                    icon="barbell-outline"
                    consumed={Number(totals.total_protein)}
                    target={Number(targets.protein_target)}
                    gradient={GRAD_EMERALD}
                    accent={C.emerald}
                    over={Number(totals.total_protein) > Number(targets.protein_target)}
                  />
                  <MacroTile
                    label={t('progress.carbs')}
                    icon="nutrition-outline"
                    consumed={Number(totals.total_carbs)}
                    target={Number(targets.carbs_target)}
                    gradient={GRAD_AMBER}
                    accent={C.amber}
                  />
                  <MacroTile
                    label={t('progress.healthyFat')}
                    icon="pie-chart-outline"
                    consumed={Number(totals.total_fats)}
                    target={Number(targets.fats_target)}
                    gradient={GRAD_VIOLET}
                    accent={C.violet}
                    over={Number(totals.total_fats) > Number(targets.fats_target)}
                    last
                  />
                </View>
              </View>
            </View>
          </FadeInUp>

          {/* ── 2. AI Tarafından Kaydedilen Yemekler ───────────────────── */}
          <FadeInUp delay={105} style={styles.sectionGap}>
            <Surface
              radius={24}
              gradient={SURFACE_PLAIN}
              border="#CDEFDD"
              shadow={C.emerald}
              contentStyle={styles.cardContent}
            >
              <LinearGradient
                colors={['#059669', '#10B981', '#A7F3D0']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.topAccentStrip}
              />

              <View style={styles.cardHeaderRow}>
                <View style={styles.liveIndicatorRow}>
                  <LinearGradient colors={GRAD_EMERALD} style={styles.iconBadge}>
                    <Ionicons name="restaurant-outline" size={14} color="#FFFFFF" />
                  </LinearGradient>
                  <Text style={styles.cardTagTitle} numberOfLines={1}>
                    {t('progress.todaysMealsTitle')}
                  </Text>
                </View>
                <View style={styles.countBadge}>
                  <Text style={styles.countBadgeText}>
                    {t('progress.mealsCount', { count: data?.today.meals.length || 0 })}
                  </Text>
                </View>
              </View>

              {data?.today.meals && data.today.meals.length > 0 ? (
                <View style={{ marginTop: 4 }}>
                  {data.today.meals.map((m, idx) => (
                    <View
                      key={m.id}
                      style={[
                        styles.mealItemRow,
                        idx === data.today.meals.length - 1 && {
                          borderBottomWidth: 0,
                          paddingBottom: 4,
                        },
                      ]}
                    >
                      <TouchableOpacity
                        activeOpacity={0.75}
                        hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                        onPress={() => handleDeleteMeal(m.id, m.food_name)}
                        style={styles.deleteCircleBtn}
                      >
                        <Ionicons name="remove" size={14} color="#FFFFFF" />
                      </TouchableOpacity>

                      <View style={styles.mealTextWrapper}>
                        <Text style={styles.mealItemTitle} numberOfLines={1}>
                          {m.food_name}
                        </Text>
                        <Text style={styles.mealItemMeta} numberOfLines={1}>
                          {t('progress.mealMeta', {
                            time: m.time,
                            protein: m.protein_g,
                            carbs: m.carbs_g,
                          })}
                        </Text>
                      </View>

                      <View style={styles.badgeCal}>
                        <Text style={styles.badgeCalText}>+{m.calories} kcal</Text>
                      </View>
                    </View>
                  ))}
                </View>
              ) : (
                <View style={styles.emptyMealBox}>
                  <View style={styles.emptyIconCircle}>
                    <Ionicons name="chatbubble-ellipses-outline" size={24} color={C.emerald} />
                  </View>
                  <Text style={styles.emptyMealTitle}>{t('progress.emptyMealTitle')}</Text>
                  <Text style={styles.emptyMealSub}>{t('progress.emptyMealSub')}</Text>
                </View>
              )}
            </Surface>
          </FadeInUp>

          {/* ── 3. AI Koç Dönemsel Raporu ──────────────────────────────── */}
          <FadeInUp delay={155} style={styles.sectionGap}>
            <Surface
              radius={24}
              gradient={SURFACE_WARM}
              border="#FBD9B5"
              shadow="#F97316"
              contentStyle={styles.cardContent}
            >
              <LinearGradient
                colors={['#F59E0B', '#EA580C', '#FDE68A']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.topAccentStrip}
              />

              <View style={styles.cardHeaderRow}>
                <View style={styles.liveIndicatorRow}>
                  <LinearGradient colors={GRAD_AMBER} style={styles.iconBadge}>
                    <Ionicons name="sparkles" size={14} color="#FFFFFF" />
                  </LinearGradient>
                  <Text style={[styles.cardTagTitle, { color: '#B45309' }]} numberOfLines={1}>
                    {t('progress.aiReportTitle')}
                  </Text>
                </View>
              </View>

              <Text style={styles.reportIntroText}>{t('progress.reportIntro')}</Text>

              <View style={styles.periodTabsRow}>
                {(
                  [
                    { key: 'daily', label: t('progress.dailyReport') },
                    { key: 'weekly', label: t('progress.weeklyReport') },
                    { key: 'monthly', label: t('progress.monthlyReport') },
                  ] as const
                ).map((item) => {
                  const active = reportPeriod === item.key;
                  return (
                    <Pressable
                      key={item.key}
                      onPress={() => handleGenerateReport(item.key)}
                      disabled={reportLoading}
                      style={[styles.periodTabBtn, active && styles.periodTabBtnActive]}
                    >
                      <Text
                        style={[
                          styles.periodTabBtnText,
                          active && styles.periodTabBtnTextActive,
                        ]}
                      >
                        {item.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {reportLoading && (
                <View style={styles.reportLoadingBox}>
                  <ActivityIndicator size="small" color={C.emerald} />
                  <Text style={styles.reportLoadingText}>{t('progress.reportLoading')}</Text>
                </View>
              )}

              {aiReport && !reportLoading && (
                <View style={{ marginTop: 12 }}>
                  {reportMetrics ? (
                    <Text style={styles.reportLoadingText}>
                      {reportMetrics.logged_days
                        ? t('progress.periodAvgNote', { days: reportMetrics.days, logged: reportMetrics.logged_days })
                        : t('progress.periodNoData')}
                    </Text>
                  ) : null}
                  <View style={styles.tableCard}>
                    <View style={styles.tableHeaderRow}>
                      <Text style={[styles.tableHeadCell, { flex: 1.2 }]}>
                        {t('progress.colMetric')}
                      </Text>
                      <Text style={styles.tableHeadCell}>{t('progress.colTarget')}</Text>
                      <Text style={styles.tableHeadCell}>
                        {reportMetrics ? t('progress.colAverage') : t('progress.colConsumed')}
                      </Text>
                      <Text style={[styles.tableHeadCell, { textAlign: 'right' }]}>
                        {t('progress.colStatus')}
                      </Text>
                    </View>

                    <View style={styles.tableBodyRow}>
                      <Text style={[styles.tableBodyName, { flex: 1.2 }]}>
                        {t('progress.rowCalories')}
                      </Text>
                      <Text style={styles.tableBodyVal}>{targetCal}</Text>
                      <Text style={styles.tableBodyVal}>{tbl.cal}</Text>
                      <View style={{ flex: 1, alignItems: 'flex-end' }}>
                        <View
                          style={[
                            styles.statusPill,
                            tblCalExceeded ? styles.pillRed : styles.pillGreen,
                          ]}
                        >
                          <Text
                            style={[
                              styles.statusPillText,
                              tblCalExceeded ? styles.pillTextRed : styles.pillTextGreen,
                            ]}
                          >
                            {tblCalExceeded
                              ? `+${-tblCalDiff}`
                              : tblCalDiff === 0
                              ? t('progress.statusBorderline')
                              : t('progress.statusRemaining', { amount: tblCalDiff })}
                          </Text>
                        </View>
                      </View>
                    </View>

                    <View style={styles.tableBodyRow}>
                      <Text style={[styles.tableBodyName, { flex: 1.2 }]}>
                        {t('progress.rowProtein')}
                      </Text>
                      <Text style={styles.tableBodyVal}>{targets.protein_target}g</Text>
                      <Text style={styles.tableBodyVal}>
                        {Math.round(tbl.protein)}g
                      </Text>
                      <View style={{ flex: 1, alignItems: 'flex-end' }}>
                        <View
                          style={[
                            styles.statusPill,
                            tblProteinDiff > 10 ? styles.pillAmber : styles.pillGreen,
                          ]}
                        >
                          <Text
                            style={[
                              styles.statusPillText,
                              tblProteinDiff > 10 ? styles.pillTextAmber : styles.pillTextGreen,
                            ]}
                          >
                            {tblProteinDiff > 0 ? `-${tblProteinDiff}g` : t('progress.statusOnTarget')}
                          </Text>
                        </View>
                      </View>
                    </View>

                    <View style={styles.tableBodyRow}>
                      <Text style={[styles.tableBodyName, { flex: 1.2 }]}>
                        {t('progress.rowCarbs')}
                      </Text>
                      <Text style={styles.tableBodyVal}>{targets.carbs_target}g</Text>
                      <Text style={styles.tableBodyVal}>
                        {Math.round(tbl.carbs)}g
                      </Text>
                      <View style={{ flex: 1, alignItems: 'flex-end' }}>
                        <View style={[styles.statusPill, styles.pillSlate]}>
                          <Text style={[styles.statusPillText, styles.pillTextSlate]}>
                            {currentLang === 'en'
                              ? `${Math.round((tbl.carbs / (targets.carbs_target || 1)) * 100)}%`
                              : `%${Math.round((tbl.carbs / (targets.carbs_target || 1)) * 100)}`}
                          </Text>
                        </View>
                      </View>
                    </View>

                    <View style={[styles.tableBodyRow, { borderBottomWidth: 0 }]}>
                      <Text style={[styles.tableBodyName, { flex: 1.2 }]}>
                        {t('progress.rowFat')}
                      </Text>
                      <Text style={styles.tableBodyVal}>{targets.fats_target}g</Text>
                      <Text style={styles.tableBodyVal}>
                        {Math.round(tbl.fats)}g
                      </Text>
                      <View style={{ flex: 1, alignItems: 'flex-end' }}>
                        <View
                          style={[
                            styles.statusPill,
                            tbl.fats > targets.fats_target
                              ? styles.pillRed
                              : styles.pillSlate,
                          ]}
                        >
                          <Text
                            style={[
                              styles.statusPillText,
                              tbl.fats > targets.fats_target
                                ? styles.pillTextRed
                                : styles.pillTextSlate,
                            ]}
                          >
                            {tbl.fats > targets.fats_target
                              ? t('progress.statusHigh')
                              : t('progress.statusBalanced')}
                          </Text>
                        </View>
                      </View>
                    </View>
                  </View>

                  {aiReport.notice ? (
                    <Text style={styles.reportLoadingText}>{aiReport.notice}</Text>
                  ) : null}
                  <ReportCardsViewer report={aiReport.report} sections={aiReport.sections} />
                </View>
              )}
            </Surface>
          </FadeInUp>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

function parseReportText(report: string): Array<{ kind?: string; title: string; body: string }> {
  const cleanReport = report.replace(/^Selam.*?değerlendirmemiz:\s*/i, '').trim();
  return cleanReport.split(/\n(?=\s*[\*\-]\s*\*\*)/g).map((sec) => {
    const titleMatch = sec.match(/[\*\-]\s*\*\*(.*?)\*\*:?/);
    const title = titleMatch ? titleMatch[1].replace(/:$/, '').trim() : '';
    let body = sec.replace(/[\*\-]\s*\*\*.*?\*\*:?/, '').trim();
    body = body.replace(/\*\*/g, '').replace(/^\s*[\*\-]\s*/gm, '• ');
    return { title, body: body || sec };
  });
}

function ReportCardsViewer({ report, sections }: { report: string; sections?: ReportSection[] }) {
  // Sunucu yapılandırılmış bölümler gönderiyorsa onları kullan; yoksa (eski sunucu) metni böl
  const cards: Array<{ kind?: string; title: string; body: string }> =
    sections && sections.length ? sections : parseReportText(report || '');

  return (
    <View style={{ gap: 10, marginTop: 12 }}>
      {cards.map(({ kind, title, body }, idx) => {

        let iconName: IconName = 'bulb-outline';
        let cardBg = '#FFFFFF';
        let borderColor = C.hairline;
        let badgeColor = C.emerald;

        const lowerTitle = title.toLowerCase();
        if (kind === 'body' || lowerTitle.includes('vücut') || lowerTitle.includes('body')) {
          iconName = 'body-outline';
          badgeColor = '#0E7490';
        } else if (kind === 'summary' || lowerTitle.includes('özet') || lowerTitle.includes('summary')) {
          iconName = 'analytics-outline';
          badgeColor = C.sky;
        } else if (
          kind === 'consistency' ||
          lowerTitle.includes('ihtiyaç') ||
          lowerTitle.includes('kalan') ||
          lowerTitle.includes('need') ||
          lowerTitle.includes('remaining')
        ) {
          iconName = 'alert-circle-outline';
          badgeColor = '#D97706';
        } else if (
          kind === 'recommendation' ||
          lowerTitle.includes('öğün') ||
          lowerTitle.includes('tavsiye') ||
          lowerTitle.includes('meal') ||
          lowerTitle.includes('recommend')
        ) {
          iconName = 'fast-food-outline';
          cardBg = '#F0FDF4';
          borderColor = '#A7F3D0';
          badgeColor = C.emerald;
        } else if (
          kind === 'reminder' ||
          lowerTitle.includes('hatırlatma') ||
          lowerTitle.includes('kapanış') ||
          lowerTitle.includes('reminder') ||
          lowerTitle.includes('closing')
        ) {
          iconName = 'shield-checkmark-outline';
          badgeColor = '#6366F1';
        }

        return (
          <View key={idx} style={[styles.aiCard, { backgroundColor: cardBg, borderColor }]}>
            {title ? (
              <View style={styles.aiCardHeader}>
                <Ionicons name={iconName} size={15} color={badgeColor} />
                <Text style={[styles.aiCardTitle, { color: badgeColor }]}>
                  {title.toUpperCase()}
                </Text>
              </View>
            ) : null}
            <Text style={styles.aiCardBody}>{body}</Text>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F6FAF8' },
  scrollView: { flex: 1 },
  sectionGap: { marginTop: 14 },

  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  loadingText: { color: C.textMeta, marginTop: 12, fontSize: 13, fontWeight: '600' },

  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  eyebrowText: {
    fontSize: 11.5,
    fontWeight: '800',
    color: C.emerald,
    textTransform: 'uppercase',
    letterSpacing: 0.9,
  },
  screenTitle: {
    fontSize: 22,
    fontWeight: '900',
    color: C.textPrimary,
    letterSpacing: -0.5,
    marginTop: 2,
  },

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
  heroHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  heroTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1, minWidth: 0 },
  heroDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#FFFFFF' },
  heroTitle: {
    flexShrink: 1,
    fontSize: 11.5,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: 0.9,
  },
  heroPercentChip: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.22)',
  },
  heroPercentText: { fontSize: 12.5, fontWeight: '800', color: '#FFFFFF', ...TABULAR },
  heroMid: { flexDirection: 'row', alignItems: 'flex-end', gap: 12, marginTop: 18, marginBottom: 18 },
  heroNumberCol: { flex: 1, minWidth: 0 },
  heroNumber: {
    fontSize: 54,
    lineHeight: 60,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: -2,
    ...TABULAR,
  },
  heroCaption: {
    fontSize: 13.5,
    fontWeight: '600',
    color: '#FFFFFF',
    opacity: 0.88,
    marginTop: 2,
    ...TABULAR,
  },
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
  statusSubTextRow: { alignItems: 'center', marginTop: 12 },
  heroSummaryText: { fontSize: 12, fontWeight: '600', color: '#FFFFFF', opacity: 0.9, ...TABULAR },
  exceededBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 14,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.2)',
  },
  exceededText: { fontSize: 12.5, fontWeight: '600', color: '#FFFFFF', ...TABULAR },

  /* Makro paneli */
  macroPanel: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    paddingVertical: 16,
    paddingHorizontal: 6,
  },
  macroTile: { flex: 1, minWidth: 0, paddingHorizontal: 12 },
  macroTileDivider: { borderRightWidth: 1, borderRightColor: '#EEF3F0' },
  macroLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 5 },
  macroLabel: { flexShrink: 1, fontSize: 12, fontWeight: '700', color: C.textSecondary },
  macroValueLine: { fontSize: 12, ...TABULAR },
  macroConsumed: { fontSize: 16, fontWeight: '800', color: C.textStrong, ...TABULAR },
  macroTarget: { fontSize: 12, fontWeight: '600', color: C.textMeta2, ...TABULAR },

  /* Ortak Kart */
  cardContent: { padding: 18, paddingTop: 21 },
  topAccentStrip: { position: 'absolute', top: 0, left: 0, right: 0, height: 3 },
  cardHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
  },
  liveIndicatorRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1, minWidth: 0 },
  iconBadge: { width: 26, height: 26, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  cardTagTitle: {
    flexShrink: 1,
    fontSize: 11,
    fontWeight: '800',
    color: C.emeraldDeep,
    letterSpacing: 0.8,
  },

  countBadge: {
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  countBadgeText: { fontSize: 11, fontWeight: '800', color: C.emeraldDeep, ...TABULAR },

  mealItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#EEF3F0',
  },
  deleteCircleBtn: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#EF4444',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 11,
    flexShrink: 0,
  },
  mealTextWrapper: { flex: 1, marginRight: 8, minWidth: 0 },
  mealItemTitle: { color: C.textPrimary, fontSize: 14, fontWeight: '700' },
  mealItemMeta: { color: C.textMeta, fontSize: 11.5, marginTop: 2, ...TABULAR },
  badgeCal: {
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    paddingHorizontal: 9,
    paddingVertical: 4.5,
    borderRadius: 10,
    flexShrink: 0,
  },
  badgeCalText: { color: C.emeraldDeep, fontSize: 12, fontWeight: '800', ...TABULAR },

  emptyMealBox: {
    paddingVertical: 22,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  emptyIconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyMealTitle: { color: C.textPrimary, fontSize: 13.5, fontWeight: '700', textAlign: 'center' },
  emptyMealSub: {
    color: C.textMeta,
    fontSize: 12,
    textAlign: 'center',
    paddingHorizontal: 14,
    lineHeight: 17,
  },

  reportIntroText: { color: C.textSecondary, fontSize: 12.5, lineHeight: 18, marginBottom: 12 },
  periodTabsRow: { flexDirection: 'row', gap: 8 },
  periodTabBtn: {
    flex: 1,
    paddingVertical: 9.5,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: C.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  periodTabBtnActive: {
    backgroundColor: C.emerald,
    borderColor: C.emerald,
  },
  periodTabBtnText: { fontSize: 11.5, fontWeight: '700', color: C.textSecondary },
  periodTabBtnTextActive: { color: '#FFFFFF', fontWeight: '800' },

  reportLoadingBox: { paddingVertical: 20, alignItems: 'center', gap: 6 },
  reportLoadingText: { color: C.textMeta, fontSize: 12, fontWeight: '600' },

  tableCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: C.hairline,
    overflow: 'hidden',
  },
  tableHeaderRow: {
    flexDirection: 'row',
    backgroundColor: '#F6FAF8',
    paddingVertical: 9,
    paddingHorizontal: 12,
    borderBottomWidth: 1,
    borderBottomColor: C.hairline,
  },
  tableHeadCell: {
    flex: 1,
    fontSize: 10.5,
    fontWeight: '800',
    color: C.textMeta,
    letterSpacing: 0.5,
  },
  tableBodyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#EEF3F0',
  },
  tableBodyName: { fontSize: 12.5, fontWeight: '700', color: C.textPrimary },
  tableBodyVal: { flex: 1, fontSize: 12.5, fontWeight: '600', color: C.textBody, ...TABULAR },

  statusPill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  statusPillText: { fontSize: 10.5, fontWeight: '800', ...TABULAR },
  pillGreen: { backgroundColor: '#ECFDF5' },
  pillTextGreen: { color: C.emeraldDeep },
  pillRed: { backgroundColor: '#FEF2F2' },
  pillTextRed: { color: C.danger },
  pillAmber: { backgroundColor: '#FFFBEB' },
  pillTextAmber: { color: '#D97706' },
  pillSlate: { backgroundColor: '#F1F5F4' },
  pillTextSlate: { color: C.textSecondary },

  aiCard: { borderRadius: 16, padding: 13, borderWidth: 1 },
  aiCardHeader: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 5 },
  aiCardTitle: { fontSize: 11, fontWeight: '800', letterSpacing: 0.5 },
  aiCardBody: { fontSize: 12.5, color: C.textBody, lineHeight: 19 },
});

export default ProgressScreen;
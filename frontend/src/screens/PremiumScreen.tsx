import React, { useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  Pressable,
  Alert,
  RefreshControl,
  ActivityIndicator,
  TextInput,
  Keyboard,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '@/navigation/RootNavigator';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { useTranslation } from 'react-i18next';

import { colors } from '@/theme/colors';
import { useUserStore, resolveSubscriptionTier } from '@/store/userStore';
import { Card } from '@/components/Card';
import { PrimaryButton } from '@/components/PrimaryButton';
import { Loader } from '@/components/Loader';
import i18n, { AppLanguage } from '@/i18n';
import {
  usePlanAdjustment,
  useApplyPlanAdjustment,
  useWeeklyReport,
  useEatingOut,
  usePlanRationale,
  useGoalSimulation,
  useSetTargetWeight,
  useCrisisMode,
  type PlanAdjustment,
  type WeeklyReport,
  type EatingOutVenue,
  type EatingOutResponse,
  type GoalSimulation,
  type CrisisKind,
  type CrisisResponse,
} from '@/api/queries';

const PREMIUM_TR = {
  premium: {
    screenTitle: 'Plus & Pro Otomasyonlar',
    badge: 'PRO',
    plusBadge: 'PLUS',
    intro: 'Sistem verilerine bakıp planını otomatik ayarlar. Sen sormadan, koç gibi.',
    sectionPlanAdj: '⚙️ Plan Ayarı Önerisi',
    planAdjError: 'Şu an öneri alınamadı. Yenilemek için aşağıya çek.',
    sectionWeeklyReport: '📊 Haftalık Rapor (Pro)',
    weeklyReportError: 'Rapor şu an üretilemedi.',
    sectionEatingOut: '🍽️ Dışarıda Ne Yiyeyim?',
    eatingOutSub: 'Mekan tipini seç, kalan kalorine göre sipariş öner.',
    eatingOutLoading: 'Sipariş öneriliyor…',
    eatingOutFallbackError: 'AI önerisi şu an üretilemedi.',
    eatingOutEstimate: '~{{kcal}} kcal · ~{{protein}}g protein (tahmini)',
    whyThisLabel: 'NEDEN BU',
    avoidLabel: 'KAÇIN',
    sectionCrisis: '🆘 Kriz Modu',
    crisisSub: 'Plana uyamadın? Tek tap ile ne yapacağını söyleyelim.',
    crisisLoading: 'Çözüm üretiliyor…',
    crisisTag: 'KRİZ MODU',
    crisisActionLabel: 'AKSİYON',
    crisisFoodLabel: 'SOMUT ÖNERİ',
    crisisRemaining: 'Kalan: ~{{kcal}} kcal · {{protein}} g protein',
    sectionGoalSim: '🎯 Hedef Simülasyonu (Pro)',
    goalSimSub: 'Mevcut hızınla hedefe ne zaman ulaşırsın?',
    proOnlyCardTitle: 'DietCo Pro ile Açılır',
    proOnlyCardBody: 'Bu gelişmiş analiz modülü yalnızca DietCo Pro (₺359,99/ay) üyelerine özeldir.',
    sectionRationale: '📖 Plan Neden Böyle?',
    rationaleSummaryFallback: 'Kalori ve makro hedeflerinin neden öyle olduğunu adım adım gör.',
    sectionMealPhoto: '📸 Fotoğraflı Öğün Tahmini',
    mealPhotoTitle: 'Yemeği çek, makroları gör',
    mealPhotoSub:
      'AI yemeği tanır, ~kalori/protein/karb/yağ tahmin eder. Sen düzeltirsen sistem öğrenir.',
    comingSoonTag: 'YAKINDA',
    comingSoonBody:
      'Supplement gelişmiş analiz (canlı fiyat takibi, gerçek yorum sentiment) ve egzersiz hareket alternatifi sıradaki sürümlerde.',
    invalidWeightTitle: 'Geçersiz kilo',
    invalidWeightDesc: 'Hedef kilo 30 – 250 kg arasında olmalı.',
    saveFailedTitle: 'Kaydedilemedi',
    retryText: 'Tekrar dene.',
    applyAlertTitle: 'Plan ayarını uygula',
    cancelBtn: 'Vazgeç',
    applyBtn: 'Uygula',
    applyFailedTitle: 'Uygulanamadı',
    confHigh: 'GÜVENİLİR',
    confMedium: 'OLASI',
    confLow: 'KESİN DEĞİL',
    changeProposed: 'DEĞİŞİKLİK ÖNERİSİ',
    calLabel: 'KALORİ',
    proLabel: 'PROTEİN',
    whatWeDoLabel: 'NE YAPACAĞIZ',
    applyingBtn: 'Uygulanıyor…',
    applyThisSettingBtn: 'Bu Ayarı Uygula',
    weekSummaryHeader: 'HAFTANIN ÖZETİ · {{days}}/7 LOGLU GÜN',
    metricWeight: 'Kilo Δ',
    metricWaist: 'Bel Δ',
    metricCompliance: 'Uyum',
    metricProtein: 'Protein',
    metricWater: 'Su',
    doThisLabel: 'BUNU YAP',
    insufficientDataFallback: 'Trend için yeterli veri yok.',
    enterTargetWeight: 'Hedef kilonu gir',
    currentPaceLabel: 'Mevcut hız: {{pace}} kg/hafta',
    saveBtn: 'Kaydet',
    goalReachedTitle: '🎉 HEDEFE ULAŞILDI',
    wrongDirectionTitle: '⚠️ HEDEFE DOĞRU İLERLEME YOK',
    wrongDirectionHint:
      'Plan Ayarı Önerisi sayfasında bu durumu hesaba katıyor — yukarıdaki öneriyi uygula.',
    projectionTag: 'PROJEKSİYON',
    simConfHigh: 'YÜKSEK GÜVEN',
    simConfMedium: 'ORTA GÜVEN',
    simConfLow: 'DÜŞÜK GÜVEN',
    remainingKg: '(kalan {{kg}} kg)',
    currentVelocityPrefix: 'Mevcut hız: ',
    perWeekUnit: 'kg/hafta',
    etaCurrentPace: 'Mevcut tempoda',
    etaBetterAdherence: 'Daha yüksek uyumla',
    etaSlowerPace: 'Tempo yavaşlarsa',
    weeksUnit: '{{weeks}} hafta',
    samplesUsed: 'Son {{days}} günde {{count}} kilo logu kullanıldı.',
    venues: {
      doner: 'Dönerci',
      kebap: 'Kebapçı',
      ev_yemegi: 'Ev yemeği',
      kahvalti: 'Kahvaltıcı',
      market: 'Market',
      fast_food: 'Fast food',
    },
    crises: {
      ate_out: 'Dışarıda yedim',
      cheat_meal: 'Tatlı kaçtı',
      late_hungry: 'Geç saatte aç',
      protein_low: 'Protein eksik',
      skipped_meal: 'Öğün atladım',
      post_workout: 'Antrenman sonrası',
    },
  },
};

const PREMIUM_EN = {
  premium: {
    screenTitle: 'Plus & Pro Automations',
    badge: 'PRO',
    plusBadge: 'PLUS',
    intro: 'Analyzes your data and auto-tunes your plan proactively—just like a real coach.',
    sectionPlanAdj: '⚙️ Plan Adjustment Suggestion',
    planAdjError: 'Could not load suggestion right now. Pull down to refresh.',
    sectionWeeklyReport: '📊 Weekly Report (Pro)',
    weeklyReportError: 'Could not generate report right now.',
    sectionEatingOut: '🍽️ What Should I Eat Out?',
    eatingOutSub: 'Pick a venue type to get order recommendations matching your remaining calories.',
    eatingOutLoading: 'Finding best orders…',
    eatingOutFallbackError: 'Could not generate AI suggestion right now.',
    eatingOutEstimate: '~{{kcal}} kcal · ~{{protein}}g protein (estimated)',
    whyThisLabel: 'WHY THIS',
    avoidLabel: 'AVOID',
    sectionCrisis: '🆘 Crisis Mode',
    crisisSub: 'Off track today? Get an instant recovery plan in one tap.',
    crisisLoading: 'Generating recovery plan…',
    crisisTag: 'CRISIS MODE',
    crisisActionLabel: 'ACTION',
    crisisFoodLabel: 'CONCRETE SUGGESTION',
    crisisRemaining: 'Remaining: ~{{kcal}} kcal · {{protein}} g protein',
    sectionGoalSim: '🎯 Goal Simulation (Pro)',
    goalSimSub: 'When will you reach your goal at your current pace?',
    proOnlyCardTitle: 'Unlocked with DietCo Pro',
    proOnlyCardBody: 'This advanced analytics module is exclusive to DietCo Pro (₺359.99/mo) members.',
    sectionRationale: '📖 Why Is My Plan Like This?',
    rationaleSummaryFallback: 'See step by step how your calorie and macro targets were calculated.',
    sectionMealPhoto: '📸 Photo Meal Estimator',
    mealPhotoTitle: 'Snap your meal, see the macros',
    mealPhotoSub:
      'AI recognizes your food and estimates calories/protein/carbs/fat. Your corrections teach the model.',
    comingSoonTag: 'COMING SOON',
    comingSoonBody:
      'Advanced supplement analysis (live price tracking, review sentiment) and exercise alternatives are coming in the next updates.',
    invalidWeightTitle: 'Invalid Weight',
    invalidWeightDesc: 'Target weight must be between 30 – 250 kg.',
    saveFailedTitle: 'Save Failed',
    retryText: 'Please try again.',
    applyAlertTitle: 'Apply plan adjustment',
    cancelBtn: 'Cancel',
    applyBtn: 'Apply',
    applyFailedTitle: 'Apply Failed',
    confHigh: 'HIGH CONFIDENCE',
    confMedium: 'MODERATE',
    confLow: 'LOW CONFIDENCE',
    changeProposed: 'ADJUSTMENT PROPOSED',
    calLabel: 'CALORIES',
    proLabel: 'PROTEIN',
    whatWeDoLabel: 'WHAT WE WILL DO',
    applyingBtn: 'Applying…',
    applyThisSettingBtn: 'Apply This Adjustment',
    weekSummaryHeader: 'WEEKLY SUMMARY · {{days}}/7 LOGGED DAYS',
    metricWeight: 'Weight Δ',
    metricWaist: 'Waist Δ',
    metricCompliance: 'Adherence',
    metricProtein: 'Protein',
    metricWater: 'Water',
    doThisLabel: 'DO THIS',
    insufficientDataFallback: 'Not enough data yet to project a trend.',
    enterTargetWeight: 'Enter your target weight',
    currentPaceLabel: 'Current pace: {{pace}} kg/week',
    saveBtn: 'Save',
    goalReachedTitle: '🎉 GOAL REACHED',
    wrongDirectionTitle: '⚠️ NOT MOVING TOWARD GOAL',
    wrongDirectionHint:
      'The Plan Adjustment Suggestion accounts for this—apply the recommendation above.',
    projectionTag: 'PROJECTION',
    simConfHigh: 'HIGH CONFIDENCE',
    simConfMedium: 'MEDIUM CONFIDENCE',
    simConfLow: 'LOW CONFIDENCE',
    remainingKg: '({{kg}} kg remaining)',
    currentVelocityPrefix: 'Current pace: ',
    perWeekUnit: 'kg/week',
    etaCurrentPace: 'At current pace',
    etaBetterAdherence: 'With higher adherence',
    etaSlowerPace: 'If pace slows down',
    weeksUnit: '{{weeks}} weeks',
    samplesUsed: 'Based on {{count}} weight logs over the last {{days}} days.',
    venues: {
      doner: 'Doner / Gyro',
      kebap: 'Kebab House',
      ev_yemegi: 'Home-style Diner',
      kahvalti: 'Breakfast Cafe',
      market: 'Grocery Store',
      fast_food: 'Fast Food',
    },
    crises: {
      ate_out: 'Ate out',
      cheat_meal: 'Had sweets / cheat',
      late_hungry: 'Late-night hunger',
      protein_low: 'Low on protein',
      skipped_meal: 'Skipped a meal',
      post_workout: 'Post-workout',
    },
  },
};

try {
  i18n.addResourceBundle('tr', 'translation', PREMIUM_TR, true, true);
  i18n.addResourceBundle('en', 'translation', PREMIUM_EN, true, true);
} catch (_) {}

const VENUE_DEFS: { value: EatingOutVenue; icon: string }[] = [
  { value: 'doner', icon: '🥙' },
  { value: 'kebap', icon: '🍢' },
  { value: 'ev_yemegi', icon: '🍲' },
  { value: 'kahvalti', icon: '🍳' },
  { value: 'market', icon: '🛒' },
  { value: 'fast_food', icon: '🍔' },
];

export function PremiumScreen() {
  const { t, i18n: i18nInstance } = useTranslation();
  const currentLang: AppLanguage = i18nInstance.language?.startsWith('en') ? 'en' : 'tr';

  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const user = useUserStore((s) => s.user);
  const userId = useUserStore((s) => s.userId);
  const tier = resolveSubscriptionTier(user);
  const isPlusOnly = tier === 'plus';

  const planAdj = usePlanAdjustment(userId);
  const apply = useApplyPlanAdjustment(userId);
  const report = useWeeklyReport(userId);
  const eatOut = useEatingOut(userId);
  const rationale = usePlanRationale(userId);
  const goalSim = useGoalSimulation(userId);
  const setTarget = useSetTargetWeight(userId);
  const crisis = useCrisisMode(userId);
  const [selectedVenue, setSelectedVenue] = useState<EatingOutVenue | null>(null);
  const [rationaleOpen, setRationaleOpen] = useState(false);
  const [targetInput, setTargetInput] = useState('');
  const [selectedCrisis, setSelectedCrisis] = useState<CrisisKind | null>(null);

  const submitTarget = async () => {
    Keyboard.dismiss();
    const n = Number(targetInput);
    if (!Number.isFinite(n) || n < 30 || n > 250) {
      Alert.alert(t('premium.invalidWeightTitle'), t('premium.invalidWeightDesc'));
      return;
    }
    try {
      await setTarget.mutateAsync({ target_weight_kg: n });
      setTargetInput('');
    } catch (err: any) {
      Alert.alert(t('premium.saveFailedTitle'), err?.message ?? t('premium.retryText'));
    }
  };

  const refresh = () => {
    planAdj.refetch();
    if (!isPlusOnly) {
      report.refetch();
    }
  };

  const onApply = (adj: PlanAdjustment) => {
    Alert.alert(
      t('premium.applyAlertTitle'),
      `${adj.current.calorie_target} → ${adj.suggested.calorie_target} kcal\n${adj.current.protein_target} → ${adj.suggested.protein_target} g protein`,
      [
        { text: t('premium.cancelBtn'), style: 'cancel' },
        {
          text: t('premium.applyBtn'),
          onPress: async () => {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
            try {
              await apply.mutateAsync({
                calorie_target: adj.suggested.calorie_target,
                protein_target: adj.suggested.protein_target,
              });
            } catch (err: any) {
              Alert.alert(t('premium.applyFailedTitle'), err?.message ?? t('premium.retryText'));
            }
          },
        },
      ]
    );
  };

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.bg }}>
      <View className="flex-row items-center px-4 pt-2 pb-3">
        <Pressable onPress={() => navigation.goBack()} hitSlop={12}>
          <Text style={{ color: colors.textHi, fontSize: 22 }}>‹</Text>
        </Pressable>
        <View className="flex-row items-center" style={{ marginLeft: 8 }}>
          <Text style={{ color: colors.textHi, fontSize: 16, fontWeight: '700' }}>
            {t('premium.screenTitle')}
          </Text>
          <View
            style={{
              marginLeft: 8,
              paddingHorizontal: 8,
              paddingVertical: 2,
              borderRadius: 999,
              backgroundColor: isPlusOnly
                ? 'rgba(16,185,129,0.15)'
                : 'rgba(245,158,11,0.15)',
              borderWidth: 1,
              borderColor: isPlusOnly ? colors.success : colors.warning,
            }}
          >
            <Text
              style={{
                color: isPlusOnly ? colors.success : colors.warning,
                fontSize: 9,
                fontWeight: '800',
                letterSpacing: 0.8,
              }}
            >
              {isPlusOnly ? t('premium.plusBadge') : t('premium.badge')}
            </Text>
          </View>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 120 }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={
              (planAdj.isFetching && !planAdj.isLoading) ||
              (!isPlusOnly && report.isFetching && !report.isLoading)
            }
            onRefresh={refresh}
            tintColor={colors.textLow}
          />
        }
      >
        <Text
          style={{
            color: colors.textLow,
            fontSize: 13,
            lineHeight: 18,
            marginTop: 4,
            marginBottom: 18,
          }}
        >
          {t('premium.intro')}
        </Text>

        {/* 1) Plan adjustment */}
        <Text className="text-textHi text-base font-semibold mb-3">
          {t('premium.sectionPlanAdj')}
        </Text>
        {planAdj.isLoading ? (
          <Loader />
        ) : planAdj.isError ? (
          <Card>
            <Text className="text-textMid text-sm">{t('premium.planAdjError')}</Text>
          </Card>
        ) : planAdj.data ? (
          <PlanAdjustmentCard adj={planAdj.data} onApply={onApply} applying={apply.isPending} />
        ) : null}

        {/* 2) Weekly report (PRO) */}
        <Text className="text-textHi text-base font-semibold mt-7 mb-3">
          {t('premium.sectionWeeklyReport')}
        </Text>
        {isPlusOnly ? (
          <Card>
            <Text className="text-textHi text-sm font-bold mb-1">
              {t('premium.proOnlyCardTitle')}
            </Text>
            <Text className="text-textMid text-xs" style={{ lineHeight: 17 }}>
              {t('premium.proOnlyCardBody')}
            </Text>
          </Card>
        ) : report.isLoading ? (
          <Loader />
        ) : report.isError ? (
          <Card>
            <Text className="text-textMid text-sm">{t('premium.weeklyReportError')}</Text>
          </Card>
        ) : report.data ? (
          <WeeklyReportCard report={report.data} currentLang={currentLang} />
        ) : null}

        {/* 3) Eating out — Plus & Pro */}
        <Text className="text-textHi text-base font-semibold mt-7 mb-1">
          {t('premium.sectionEatingOut')}
        </Text>
        <Text style={{ color: colors.textLow, fontSize: 12, marginBottom: 12 }}>
          {t('premium.eatingOutSub')}
        </Text>
        <View className="flex-row flex-wrap" style={{ gap: 8 }}>
          {VENUE_DEFS.map((v) => {
            const active = selectedVenue === v.value;
            return (
              <Pressable
                key={v.value}
                onPress={async () => {
                  Haptics.selectionAsync();
                  setSelectedVenue(v.value);
                  try {
                    await eatOut.mutateAsync({ venue: v.value });
                  } catch {
                    /* error rendered below from mutation state */
                  }
                }}
                disabled={eatOut.isPending}
                style={{
                  flexBasis: '31%',
                  flexGrow: 1,
                  paddingVertical: 10,
                  paddingHorizontal: 8,
                  borderRadius: 14,
                  borderWidth: 1,
                  alignItems: 'center',
                  backgroundColor: active ? 'rgba(124,77,255,0.18)' : colors.surface2,
                  borderColor: active ? colors.primary : colors.border,
                  opacity: eatOut.isPending && !active ? 0.4 : 1,
                }}
              >
                <Text style={{ fontSize: 22 }}>{v.icon}</Text>
                <Text style={{ color: colors.textHi, fontSize: 11, fontWeight: '600', marginTop: 2 }}>
                  {t(`premium.venues.${v.value}`)}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {eatOut.isPending ? (
          <View className="items-center mt-4">
            <ActivityIndicator color={colors.primary} />
            <Text className="text-textMid text-xs mt-2">{t('premium.eatingOutLoading')}</Text>
          </View>
        ) : eatOut.data ? (
          <View className="mt-4">
            <EatingOutResult data={eatOut.data} />
          </View>
        ) : null}

        {/* 4) Crisis Mode */}
        <Text className="text-textHi text-base font-semibold mt-7 mb-1">
          {t('premium.sectionCrisis')}
        </Text>
        <Text style={{ color: colors.textLow, fontSize: 12, marginBottom: 12 }}>
          {t('premium.crisisSub')}
        </Text>
        <CrisisChips
          mutation={crisis}
          selected={selectedCrisis}
          onSelect={async (k) => {
            setSelectedCrisis(k);
            try {
              await crisis.mutateAsync({ kind: k });
            } catch {}
          }}
        />
        {crisis.isPending ? (
          <View className="items-center mt-4">
            <ActivityIndicator color={colors.primary} />
            <Text className="text-textMid text-xs mt-2">{t('premium.crisisLoading')}</Text>
          </View>
        ) : crisis.data ? (
          <View className="mt-4">
            <CrisisResultCard data={crisis.data} />
          </View>
        ) : null}

        {/* 5) Goal Simulation (PRO) */}
        <Text className="text-textHi text-base font-semibold mt-7 mb-1">
          {t('premium.sectionGoalSim')}
        </Text>
        <Text style={{ color: colors.textLow, fontSize: 12, marginBottom: 12 }}>
          {t('premium.goalSimSub')}
        </Text>
        {isPlusOnly ? (
          <Card>
            <Text className="text-textHi text-sm font-bold mb-1">
              {t('premium.proOnlyCardTitle')}
            </Text>
            <Text className="text-textMid text-xs" style={{ lineHeight: 17 }}>
              {t('premium.proOnlyCardBody')}
            </Text>
          </Card>
        ) : goalSim.isLoading ? (
          <Loader />
        ) : goalSim.data ? (
          <GoalSimulationCard
            sim={goalSim.data}
            targetInput={targetInput}
            setTargetInput={setTargetInput}
            onSubmit={submitTarget}
            submitting={setTarget.isPending}
          />
        ) : null}

        {/* 6) Plan Rationale */}
        <Text className="text-textHi text-base font-semibold mt-7 mb-3">
          {t('premium.sectionRationale')}
        </Text>
        <Pressable
          onPress={() => setRationaleOpen((v) => !v)}
          style={{
            backgroundColor: colors.surface,
            borderRadius: 16,
            borderWidth: 1,
            borderColor: colors.border,
            padding: 14,
          }}
        >
          <View className="flex-row items-center justify-between">
            <Text
              style={{
                color: colors.textHi,
                fontSize: 13,
                fontWeight: '600',
                flex: 1,
                lineHeight: 19,
              }}
            >
              {rationale.data?.summary ?? t('premium.rationaleSummaryFallback')}
            </Text>
            <Text style={{ color: colors.textLow, fontSize: 18, marginLeft: 8 }}>
              {rationaleOpen ? '▴' : '▾'}
            </Text>
          </View>
          {rationaleOpen && rationale.data ? (
            <View style={{ marginTop: 14, gap: 10 }}>
              {rationale.data.steps.map((s, i) => (
                <View
                  key={i}
                  style={{
                    borderLeftWidth: 2,
                    borderLeftColor: colors.primary,
                    paddingLeft: 10,
                    paddingVertical: 2,
                  }}
                >
                  <Text
                    style={{
                      color: colors.textLow,
                      fontSize: 10,
                      letterSpacing: 1.2,
                      fontWeight: '700',
                    }}
                  >
                    {s.title.toUpperCase()}
                  </Text>
                  <Text
                    style={{
                      color: colors.textHi,
                      fontSize: 14,
                      fontWeight: '800',
                      marginTop: 2,
                    }}
                  >
                    {s.value}
                  </Text>
                  <Text
                    style={{
                      color: colors.textLow,
                      fontSize: 10.5,
                      marginTop: 1,
                      fontStyle: 'italic',
                    }}
                  >
                    {s.formula}
                  </Text>
                  <Text
                    style={{
                      color: colors.textMid,
                      fontSize: 12,
                      marginTop: 4,
                      lineHeight: 17,
                    }}
                  >
                    {s.explanation}
                  </Text>
                </View>
              ))}
            </View>
          ) : null}
        </Pressable>

        {/* 7) Meal Photo Estimation */}
        <Text className="text-textHi text-base font-semibold mt-7 mb-3">
          {t('premium.sectionMealPhoto')}
        </Text>
        <Pressable onPress={() => navigation.navigate('MealPhoto')}>
          <LinearGradient
            colors={['rgba(34,197,94,0.18)', 'rgba(124,77,255,0.10)']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={{ borderRadius: 16, padding: 14, borderWidth: 1, borderColor: colors.border }}
          >
            <View className="flex-row items-center">
              <Text style={{ fontSize: 26, marginRight: 12 }}>🍽️</Text>
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.textHi, fontSize: 14, fontWeight: '700' }}>
                  {t('premium.mealPhotoTitle')}
                </Text>
                <Text style={{ color: colors.textMid, fontSize: 12, lineHeight: 16, marginTop: 3 }}>
                  {t('premium.mealPhotoSub')}
                </Text>
              </View>
              <Text style={{ color: colors.textLow, fontSize: 22, marginLeft: 4 }}>›</Text>
            </View>
          </LinearGradient>
        </Pressable>

        <View className="mt-7">
          <Card>
            <Text className="text-textLow text-[10px] uppercase tracking-widest mb-2">
              {t('premium.comingSoonTag')}
            </Text>
            <Text className="text-textMid text-sm" style={{ lineHeight: 19 }}>
              {t('premium.comingSoonBody')}
            </Text>
          </Card>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function PlanAdjustmentCard({
  adj,
  onApply,
  applying,
}: {
  adj: PlanAdjustment;
  onApply: (a: PlanAdjustment) => void;
  applying: boolean;
}) {
  const { t } = useTranslation();
  const confidenceColor =
    adj.confidence === 'high'
      ? colors.success
      : adj.confidence === 'medium'
      ? colors.warning
      : colors.textLow;

  return (
    <LinearGradient
      colors={['rgba(124,77,255,0.18)', 'rgba(18,24,38,0.5)']}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={{ borderRadius: 18, padding: 16, borderWidth: 1, borderColor: colors.border }}
    >
      <View className="flex-row items-center mb-2">
        <Text
          style={{
            color: confidenceColor,
            fontSize: 10,
            letterSpacing: 1.4,
            fontWeight: '800',
          }}
        >
          {adj.confidence === 'high'
            ? t('premium.confHigh')
            : adj.confidence === 'medium'
            ? t('premium.confMedium')
            : t('premium.confLow')}
        </Text>
        {adj.has_change ? (
          <View
            style={{
              marginLeft: 8,
              paddingHorizontal: 7,
              paddingVertical: 2,
              borderRadius: 999,
              backgroundColor: 'rgba(124,77,255,0.15)',
              borderWidth: 1,
              borderColor: colors.primary,
            }}
          >
            <Text
              style={{
                color: colors.primary,
                fontSize: 9,
                fontWeight: '800',
                letterSpacing: 0.6,
              }}
            >
              {t('premium.changeProposed')}
            </Text>
          </View>
        ) : null}
      </View>

      <Text className="text-textHi text-sm font-semibold mb-3" style={{ lineHeight: 20 }}>
        {adj.reason_tr}
      </Text>

      {adj.has_change ? (
        <View
          style={{
            backgroundColor: colors.surface2,
            borderRadius: 12,
            padding: 12,
            marginBottom: 12,
            flexDirection: 'row',
            gap: 12,
          }}
        >
          <DeltaCol
            label={t('premium.calLabel')}
            from={adj.current.calorie_target}
            to={adj.suggested.calorie_target}
            unit="kcal"
            delta={adj.calorie_delta}
          />
          <DeltaCol
            label={t('premium.proLabel')}
            from={adj.current.protein_target}
            to={adj.suggested.protein_target}
            unit="g"
            delta={adj.protein_delta}
          />
        </View>
      ) : null}

      <View
        style={{
          borderLeftWidth: 2,
          borderLeftColor: colors.primary,
          paddingLeft: 10,
          marginBottom: adj.has_change ? 14 : 0,
        }}
      >
        <Text
          style={{ color: colors.textLow, fontSize: 10, letterSpacing: 1.4, fontWeight: '700' }}
        >
          {t('premium.whatWeDoLabel')}
        </Text>
        <Text style={{ color: colors.textHi, fontSize: 13.5, lineHeight: 19, marginTop: 3 }}>
          {adj.action_tr}
        </Text>
      </View>

      {adj.has_change ? (
        <PrimaryButton
          label={applying ? t('premium.applyingBtn') : t('premium.applyThisSettingBtn')}
          onPress={() => onApply(adj)}
          loading={applying}
        />
      ) : null}
    </LinearGradient>
  );
}

function DeltaCol({
  label,
  from,
  to,
  unit,
  delta,
}: {
  label: string;
  from: number;
  to: number;
  unit: string;
  delta: number;
}) {
  const direction = delta === 0 ? null : delta > 0 ? 'up' : 'down';
  const deltaColor =
    direction === 'up' ? colors.success : direction === 'down' ? colors.warning : colors.textLow;
  return (
    <View style={{ flex: 1 }}>
      <Text style={{ color: colors.textLow, fontSize: 9, letterSpacing: 1.4, fontWeight: '700' }}>
        {label}
      </Text>
      <View className="flex-row items-baseline" style={{ marginTop: 4, gap: 6 }}>
        <Text style={{ color: colors.textLow, fontSize: 11 }}>{from}</Text>
        <Text style={{ color: colors.textLow, fontSize: 12 }}>→</Text>
        <Text style={{ color: colors.textHi, fontSize: 16, fontWeight: '800' }}>{to}</Text>
        <Text style={{ color: colors.textLow, fontSize: 11 }}>{unit}</Text>
      </View>
      {direction ? (
        <Text style={{ color: deltaColor, fontSize: 10, marginTop: 2, fontWeight: '700' }}>
          {delta > 0 ? `+${delta}` : delta} {unit}
        </Text>
      ) : null}
    </View>
  );
}

function WeeklyReportCard({
  report,
  currentLang,
}: {
  report: WeeklyReport;
  currentLang: AppLanguage;
}) {
  const { t } = useTranslation();
  const m = report.metrics;
  const s = report.summary;
  const toneColor =
    s.tone === 'positive'
      ? colors.success
      : s.tone === 'warning'
      ? colors.warning
      : colors.primary;

  const complianceFormatted =
    m.compliance_avg != null
      ? currentLang === 'en'
        ? `${m.compliance_avg}%`
        : `%${m.compliance_avg}`
      : '—';

  return (
    <View style={{ gap: 10 }}>
      <View
        style={{
          backgroundColor: colors.surface,
          borderRadius: 16,
          padding: 14,
          borderWidth: 1,
          borderColor: colors.border,
        }}
      >
        <Text
          style={{ color: colors.textLow, fontSize: 10, letterSpacing: 1.4, fontWeight: '700' }}
        >
          {t('premium.weekSummaryHeader', { days: m.days_logged })}
        </Text>
        <View className="flex-row flex-wrap mt-3" style={{ gap: 16 }}>
          <Metric
            label={t('premium.metricWeight')}
            value={m.weight_delta_kg != null ? `${signed(m.weight_delta_kg)} kg` : '—'}
          />
          <Metric
            label={t('premium.metricWaist')}
            value={m.waist_delta_cm != null ? `${signed(m.waist_delta_cm)} cm` : '—'}
          />
          <Metric label={t('premium.metricCompliance')} value={complianceFormatted} />
          <Metric
            label={t('premium.metricProtein')}
            value={m.protein_avg_g != null ? `${m.protein_avg_g} / ${m.protein_target_g}g` : '—'}
          />
          <Metric
            label={t('premium.metricWater')}
            value={m.water_avg_ml != null ? `${(m.water_avg_ml / 1000).toFixed(1)} L` : '—'}
          />
        </View>
      </View>

      <View
        style={{
          backgroundColor: colors.surface,
          borderRadius: 16,
          padding: 14,
          borderWidth: 1,
          borderColor: colors.border,
          borderLeftWidth: 3,
          borderLeftColor: toneColor,
        }}
      >
        <Text style={{ color: colors.textHi, fontSize: 14, lineHeight: 20, fontWeight: '600' }}>
          {s.body}
        </Text>
        <View
          style={{
            marginTop: 12,
            paddingTop: 12,
            borderTopWidth: 1,
            borderTopColor: colors.border,
          }}
        >
          <Text
            style={{ color: colors.textLow, fontSize: 10, letterSpacing: 1.4, fontWeight: '700' }}
          >
            {t('premium.doThisLabel')}
          </Text>
          <Text style={{ color: colors.textHi, fontSize: 13.5, lineHeight: 19, marginTop: 4 }}>
            {s.action}
          </Text>
        </View>
      </View>
    </View>
  );
}

function EatingOutResult({ data }: { data: EatingOutResponse }) {
  const { t } = useTranslation();
  if (data.status === 'rate_limited' || data.error) {
    return (
      <View
        style={{
          borderRadius: 16,
          padding: 14,
          backgroundColor: 'rgba(245,158,11,0.10)',
          borderWidth: 1,
          borderColor: colors.border,
        }}
      >
        <Text style={{ color: colors.textMid, fontSize: 13, lineHeight: 18 }}>
          {data.message ?? t('premium.eatingOutFallbackError')}
        </Text>
      </View>
    );
  }
  return (
    <LinearGradient
      colors={['rgba(124,77,255,0.18)', 'rgba(18,24,38,0.5)']}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={{ borderRadius: 16, padding: 14, borderWidth: 1, borderColor: colors.border }}
    >
      <Text style={{ color: colors.textHi, fontSize: 14, fontWeight: '700', lineHeight: 20 }}>
        {data.headline}
      </Text>
      {data.order_items && data.order_items.length > 0 ? (
        <View style={{ marginTop: 10 }}>
          {data.order_items.map((it, i) => (
            <View key={i} className="flex-row" style={{ marginBottom: 3 }}>
              <Text style={{ color: colors.primary, fontSize: 13, marginRight: 6 }}>•</Text>
              <Text style={{ color: colors.textMid, fontSize: 13, lineHeight: 18, flex: 1 }}>
                {it}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
      <Text style={{ color: colors.textLow, fontSize: 11, marginTop: 10 }}>
        {t('premium.eatingOutEstimate', {
          kcal: data.estimated_kcal,
          protein: data.estimated_protein_g,
        })}
      </Text>
      {data.advice ? (
        <View
          style={{
            marginTop: 10,
            paddingTop: 10,
            borderTopWidth: 1,
            borderTopColor: colors.border,
          }}
        >
          <Text
            style={{ color: colors.textLow, fontSize: 10, letterSpacing: 1.4, fontWeight: '700' }}
          >
            {t('premium.whyThisLabel')}
          </Text>
          <Text style={{ color: colors.textHi, fontSize: 13, lineHeight: 19, marginTop: 4 }}>
            {data.advice}
          </Text>
        </View>
      ) : null}
      {data.avoid ? (
        <View style={{ marginTop: 8 }}>
          <Text
            style={{ color: colors.warning, fontSize: 10, letterSpacing: 1.4, fontWeight: '700' }}
          >
            {t('premium.avoidLabel')}
          </Text>
          <Text style={{ color: colors.textMid, fontSize: 12.5, lineHeight: 17, marginTop: 3 }}>
            {data.avoid}
          </Text>
        </View>
      ) : null}
    </LinearGradient>
  );
}

const CRISIS_DEFS: { kind: CrisisKind; icon: string }[] = [
  { kind: 'ate_out', icon: '🍽️' },
  { kind: 'cheat_meal', icon: '🍰' },
  { kind: 'late_hungry', icon: '🌙' },
  { kind: 'protein_low', icon: '💪' },
  { kind: 'skipped_meal', icon: '⏭️' },
  { kind: 'post_workout', icon: '🏋️' },
];

function CrisisChips({
  mutation,
  selected,
  onSelect,
}: {
  mutation: ReturnType<typeof useCrisisMode>;
  selected: CrisisKind | null;
  onSelect: (k: CrisisKind) => void;
}) {
  const { t } = useTranslation();
  return (
    <View className="flex-row flex-wrap" style={{ gap: 8 }}>
      {CRISIS_DEFS.map((c) => {
        const active = selected === c.kind;
        return (
          <Pressable
            key={c.kind}
            onPress={() => {
              Haptics.selectionAsync();
              onSelect(c.kind);
            }}
            disabled={mutation.isPending}
            style={{
              flexBasis: '31%',
              flexGrow: 1,
              paddingVertical: 10,
              paddingHorizontal: 6,
              borderRadius: 14,
              borderWidth: 1,
              alignItems: 'center',
              backgroundColor: active ? 'rgba(239,68,68,0.15)' : colors.surface2,
              borderColor: active ? colors.danger : colors.border,
              opacity: mutation.isPending && !active ? 0.4 : 1,
            }}
          >
            <Text style={{ fontSize: 20 }}>{c.icon}</Text>
            <Text
              style={{
                color: colors.textHi,
                fontSize: 10.5,
                fontWeight: '600',
                marginTop: 2,
                textAlign: 'center',
              }}
            >
              {t(`premium.crises.${c.kind}`)}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function CrisisResultCard({ data }: { data: CrisisResponse }) {
  const { t } = useTranslation();
  return (
    <LinearGradient
      colors={['rgba(239,68,68,0.15)', 'rgba(18,24,38,0.5)']}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={{ borderRadius: 16, padding: 14, borderWidth: 1, borderColor: colors.border }}
    >
      <Text style={{ color: colors.danger, fontSize: 10, letterSpacing: 1.4, fontWeight: '800' }}>
        {t('premium.crisisTag')}
      </Text>
      <Text style={{ color: colors.textHi, fontSize: 14, fontWeight: '700', marginTop: 4 }}>
        {data.title}
      </Text>
      <Text style={{ color: colors.textMid, fontSize: 13, marginTop: 8, lineHeight: 19 }}>
        {data.advice}
      </Text>
      <View
        style={{
          marginTop: 12,
          paddingTop: 10,
          borderTopWidth: 1,
          borderTopColor: colors.border,
          borderLeftWidth: 2,
          borderLeftColor: colors.danger,
          paddingLeft: 10,
        }}
      >
        <Text style={{ color: colors.danger, fontSize: 10, letterSpacing: 1.4, fontWeight: '700' }}>
          {t('premium.crisisActionLabel')}
        </Text>
        <Text
          style={{
            color: colors.textHi,
            fontSize: 13.5,
            marginTop: 3,
            lineHeight: 19,
            fontWeight: '600',
          }}
        >
          {data.action}
        </Text>
      </View>
      {data.suggested_food ? (
        <View
          style={{
            marginTop: 10,
            paddingTop: 10,
            borderTopWidth: 1,
            borderTopColor: colors.border,
          }}
        >
          <Text
            style={{ color: colors.textLow, fontSize: 10, letterSpacing: 1.4, fontWeight: '700' }}
          >
            {t('premium.crisisFoodLabel')}
          </Text>
          <Text style={{ color: colors.textMid, fontSize: 13, marginTop: 3, lineHeight: 18 }}>
            {data.suggested_food}
          </Text>
        </View>
      ) : null}
      <Text style={{ color: colors.textLow, fontSize: 10, marginTop: 10 }}>
        {t('premium.crisisRemaining', {
          kcal: data.context.remaining_kcal,
          protein: data.context.remaining_protein_g,
        })}
      </Text>
    </LinearGradient>
  );
}

function GoalSimulationCard({
  sim,
  targetInput,
  setTargetInput,
  onSubmit,
  submitting,
}: {
  sim: GoalSimulation;
  targetInput: string;
  setTargetInput: (v: string) => void;
  onSubmit: () => void;
  submitting: boolean;
}) {
  const { t } = useTranslation();

  if (sim.state === 'insufficient_data') {
    return (
      <View style={cardSoft}>
        <Text style={{ color: colors.textMid, fontSize: 13, lineHeight: 19 }}>
          {sim.message ?? t('premium.insufficientDataFallback')}
        </Text>
      </View>
    );
  }

  if (sim.state === 'no_target') {
    return (
      <View style={cardSoft}>
        <Text style={{ color: colors.textHi, fontSize: 13.5, fontWeight: '600', marginBottom: 4 }}>
          {t('premium.enterTargetWeight')}
        </Text>
        {sim.velocity_per_week_kg != null ? (
          <Text style={{ color: colors.textLow, fontSize: 11, marginBottom: 12 }}>
            {t('premium.currentPaceLabel', {
              pace: `${sim.velocity_per_week_kg >= 0 ? '+' : ''}${sim.velocity_per_week_kg}`,
            })}
          </Text>
        ) : null}
        <View className="flex-row items-center" style={{ gap: 8 }}>
          <TextInput
            value={targetInput}
            onChangeText={setTargetInput}
            placeholder="75"
            placeholderTextColor={colors.textLow}
            keyboardType="decimal-pad"
            returnKeyType="done"
            blurOnSubmit
            onSubmitEditing={onSubmit}
            style={{
              flex: 1,
              backgroundColor: colors.surface2,
              borderColor: colors.border,
              borderWidth: 1,
              borderRadius: 12,
              paddingHorizontal: 14,
              paddingVertical: 10,
              color: colors.textHi,
              fontSize: 15,
            }}
          />
          <Text style={{ color: colors.textLow, fontSize: 12 }}>kg</Text>
          <Pressable
            onPress={onSubmit}
            disabled={submitting}
            style={{
              paddingHorizontal: 16,
              paddingVertical: 10,
              backgroundColor: colors.primary,
              borderRadius: 12,
            }}
          >
            <Text style={{ color: '#fff', fontSize: 13, fontWeight: '700' }}>
              {submitting ? '…' : t('premium.saveBtn')}
            </Text>
          </Pressable>
        </View>
      </View>
    );
  }

  if (sim.state === 'reached') {
    return (
      <View style={[cardSoft, { borderLeftWidth: 3, borderLeftColor: colors.success }]}>
        <Text style={{ color: colors.success, fontSize: 11, fontWeight: '800', letterSpacing: 0.5 }}>
          {t('premium.goalReachedTitle')}
        </Text>
        <Text
          style={{
            color: colors.textHi,
            fontSize: 14,
            fontWeight: '600',
            marginTop: 6,
            lineHeight: 19,
          }}
        >
          {sim.message}
        </Text>
      </View>
    );
  }

  if (sim.state === 'wrong_direction') {
    return (
      <View style={[cardSoft, { borderLeftWidth: 3, borderLeftColor: colors.warning }]}>
        <Text style={{ color: colors.warning, fontSize: 11, fontWeight: '800', letterSpacing: 0.5 }}>
          {t('premium.wrongDirectionTitle')}
        </Text>
        <Text style={{ color: colors.textHi, fontSize: 13.5, marginTop: 6, lineHeight: 19 }}>
          {sim.message}
        </Text>
        <Text style={{ color: colors.textLow, fontSize: 11, marginTop: 10 }}>
          {t('premium.wrongDirectionHint')}
        </Text>
      </View>
    );
  }

  if (sim.state !== 'projecting') return null;
  return (
    <LinearGradient
      colors={['rgba(124,77,255,0.18)', 'rgba(18,24,38,0.4)']}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={{ borderRadius: 16, padding: 14, borderWidth: 1, borderColor: colors.border }}
    >
      <View className="flex-row items-center mb-2" style={{ gap: 8 }}>
        <Text
          style={{ color: colors.textLow, fontSize: 10, letterSpacing: 1.4, fontWeight: '800' }}
        >
          {t('premium.projectionTag')}
        </Text>
        <View
          style={{
            paddingHorizontal: 7,
            paddingVertical: 2,
            borderRadius: 999,
            backgroundColor: 'rgba(124,77,255,0.18)',
            borderWidth: 1,
            borderColor: colors.primary,
          }}
        >
          <Text style={{ color: colors.primary, fontSize: 9, fontWeight: '800' }}>
            {sim.confidence === 'high'
              ? t('premium.simConfHigh')
              : sim.confidence === 'medium'
              ? t('premium.simConfMedium')
              : t('premium.simConfLow')}
          </Text>
        </View>
      </View>

      <View className="flex-row items-baseline" style={{ gap: 8 }}>
        <Text style={{ color: colors.textHi, fontSize: 22, fontWeight: '800' }}>
          {sim.current_weight_kg} kg
        </Text>
        <Text style={{ color: colors.textLow, fontSize: 14 }}>→</Text>
        <Text style={{ color: colors.success, fontSize: 18, fontWeight: '800' }}>
          {sim.target_weight_kg} kg
        </Text>
        <Text style={{ color: colors.textLow, fontSize: 11, marginLeft: 4 }}>
          {t('premium.remainingKg', { kg: Math.abs(sim.remaining_kg) })}
        </Text>
      </View>

      <Text style={{ color: colors.textMid, fontSize: 12, marginTop: 8 }}>
        {t('premium.currentVelocityPrefix')}
        <Text style={{ color: colors.textHi, fontWeight: '700' }}>
          {sim.velocity_per_week_kg} {t('premium.perWeekUnit')}
        </Text>
      </Text>

      <View
        style={{
          marginTop: 12,
          padding: 12,
          borderRadius: 12,
          backgroundColor: colors.surface2,
        }}
      >
        <ETARow
          label={t('premium.etaCurrentPace')}
          weeks={sim.weeks_at_current_pace}
          date={sim.eta_date}
          primary
        />
        <ETARow
          label={t('premium.etaBetterAdherence')}
          weeks={sim.weeks_if_better}
          accent={colors.success}
        />
        <ETARow
          label={t('premium.etaSlowerPace')}
          weeks={sim.weeks_if_slower}
          accent={colors.warning}
        />
      </View>

      <Text style={{ color: colors.textLow, fontSize: 10, marginTop: 8 }}>
        {t('premium.samplesUsed', { days: sim.days_window, count: sim.samples_count })}
      </Text>
    </LinearGradient>
  );
}

function ETARow({
  label,
  weeks,
  date,
  primary,
  accent,
}: {
  label: string;
  weeks: number | null;
  date?: string | null;
  primary?: boolean;
  accent?: string;
}) {
  const { t } = useTranslation();
  if (weeks == null) return null;
  const color = primary ? colors.textHi : accent ?? colors.textMid;
  return (
    <View className="flex-row items-baseline justify-between" style={{ paddingVertical: 4 }}>
      <Text style={{ color: colors.textMid, fontSize: 12 }}>{label}</Text>
      <View className="flex-row items-baseline" style={{ gap: 6 }}>
        <Text
          style={{
            color,
            fontSize: primary ? 16 : 13,
            fontWeight: primary ? '800' : '600',
          }}
        >
          {t('premium.weeksUnit', { weeks })}
        </Text>
        {date ? <Text style={{ color: colors.textLow, fontSize: 10 }}>({date})</Text> : null}
      </View>
    </View>
  );
}

const cardSoft = {
  backgroundColor: colors.surface,
  borderRadius: 16,
  padding: 14,
  borderWidth: 1,
  borderColor: colors.border,
} as const;

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ minWidth: 80 }}>
      <Text style={{ color: colors.textLow, fontSize: 10, letterSpacing: 1 }}>{label}</Text>
      <Text style={{ color: colors.textHi, fontSize: 14, fontWeight: '700', marginTop: 2 }}>
        {value}
      </Text>
    </View>
  );
}

function signed(n: number) {
  if (n > 0) return `+${n}`;
  return String(n);
}
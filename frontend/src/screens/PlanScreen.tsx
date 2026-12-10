// frontend/src/screens/PlanScreen.tsx
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  View,
  Text,
  ScrollView,
  RefreshControl,
  Pressable,
  TextInput,
  ActivityIndicator,
  Alert,
  StyleSheet,
  Platform,
  TouchableOpacity,
  Share,
  KeyboardAvoidingView,
  Animated,
  Easing,
  Dimensions,
  StyleProp,
  ViewStyle,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import { useTranslation } from 'react-i18next';

import { ScreenHeader } from '@/components/ScreenHeader';
import { SegmentedControl } from '@/components/SegmentedControl';
import { PaywallModal } from '@/components/PaywallModal';

import { useMealPlan } from '@/api/queries';
import { api } from '@/api/client';
import { useUserStore } from '@/store/userStore';
import { SLOT_LABEL, SLOT_TIME } from '@/utils/turkish';
import i18n, { AppLanguage } from '@/i18n';

type Tab = 'plan' | 'shopping';
type GradientColors = [string, string, ...string[]];
type IconName = React.ComponentProps<typeof Ionicons>['name'];

const { width: SCREEN_W, height: SCREEN_H } = Dimensions.get('window');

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
const SURFACE_PLAIN: GradientColors = ['#FFFFFF', '#FFFFFF', '#F8FBFA'];

const TABULAR = { fontVariant: ['tabular-nums'] as ['tabular-nums'] };

const SLOT_ICONS: Record<string, IconName> = {
  breakfast: 'sunny-outline',
  lunch: 'restaurant-outline',
  snack: 'nutrition-outline',
  dinner: 'moon-outline',
};

const SLOT_TIME_EN: Record<string, string> = {
  breakfast: '08:30',
  lunch: '12:45',
  snack: '16:30',
  dinner: '19:30',
};

// ⏰ Kronolojik Sıralama: Ara Öğün, Akşam Yemeğinden ÖNCE gelir
const SLOT_ORDER = ['breakfast', 'lunch', 'snack', 'dinner'] as const;

const PLAN_TR = {
  plan: {
    expiredSubtitle: 'Süre Doldu',
    expiredHeaderTitle: 'AI Beslenme Planım',
    expiredTitle: '14 Günlük Deneme Süreniz Bitti',
    expiredDesc:
      'Ücretsiz deneme süreniz tamamlandığı için yeni öğün planları ve dolap uyarlamaları kilitlenmiştir. Günlük kişiselleştirilmiş menüler için PRO üyeliğe geçin.',
    unlockPro: 'PRO Üyeliğe Geç (Kilidi Aç)',
    customForToday: 'Bugüne özel',
    screenTitle: 'AI Beslenme Planım',
    trialRemainingTitle: 'Ücretsiz Deneme: {{days}} Gün Kaldı',
    trialExpiredTitle: 'Deneme Süresi Doldu',
    trialRemainingSub: '14 gün sonra günlük AI öğün yenilemeleri PRO üyelik isteyecektir.',
    trialExpiredSub: 'Öğün yenilemeleri ve koçluk için PRO üyeliğe geçin.',
    upgradeToPro: "PRO'ya Geç",
    tabPlan: 'Planım',
    tabShopping: 'Alışveriş',
    calorieExceededCaption: 'KALORİ HEDEFİ AŞILDI',
    dailyCalorieBalanceCaption: 'GÜNLÜK KALORİ DENGESİ',
    dailyCalorieTargetLabel: 'kcal günlük hedef',
    calorieExceededBanner:
      'Günlük kalori bütçesi {{amount}} kcal aşıldı! ({{consumed}} kcal alındı)',
    consumedSummary:
      '{{consumed}} / {{target}} kcal alındı ({{remaining}} kcal kaldı)',
    menuTotal: 'Menü: {{calories}} kcal',
    protein: 'Protein',
    carbs: 'Karb',
    fat: 'Yağ',
    gramUnit: 'g',
    proteinBadge: '{{value}}g Protein',
    carbsBadge: '{{value}}g Karb',
    fatBadge: '{{value}}g Yağ',
    approxGrams: '~{{value}}g',
    prepMinutes: '⏱ {{value}} dk',
    instantTitle: 'ANLIK NE YEDİN?',
    instantSub:
      'Plandan farklı bir şey mi yedin? Buraya yaz, AI makrolarını günlüğüne ve gelişimine eklesin.',
    instantPlaceholder: 'Örn: 1 tabak makarna, 1 kase yoğurt...',
    todaysMealPlan: 'Bugünkü Öğün Planın',
    defaultMealTitle: 'Öğün',
    ingredientsHeader: 'İÇİNDEKİLER / MALZEMELER',
    coachNoteTitle: 'DietCo AI Notu',
    customizeTitle: 'Dolabında bunlar yok mu?',
    customizeSubPrefix: 'Dolabındaki malzemeleri ',
    customizeSubHighlight: 'virgülle ayırarak',
    customizeSubSuffix:
      ' yaz; koçun hedefine uygun olarak bu öğünü hemen yeniden tasarlasın.',
    customizePlaceholder: 'Örn: 2 yumurta, lor peyniri, domates...',
    customizeBtn: 'Uyarla',
    shoppingHeroSub: 'BÜTÜNLEŞİK GÜNLÜK İHTİYAÇ',
    shoppingHeroTitle: 'Akıllı Pazar Sepetim',
    addedToCart: 'Sepete Eklenen Ürünler',
    categoryAll: 'Tümü',
    categoryProduce: 'Produce / Manav',
    categoryButcher: 'Kasap',
    categoryDairy: 'Şarküteri',
    categoryPantry: 'Kuru Gıda',
    categoryStaples: 'Temel Gıda',
    emptyCategory: 'Bu reyonda alınacak ürün bulunamadı.',
    generalFood: 'Genel Besin',
    pieceUnit: 'Adet',
    servingUnit: 'Porsiyon',
    mediumUnit: 'Orta Boy',
    bunchUnit: 'Demet',
    sliceUnit: 'Dilim',
    tbspUnit: 'Yemek Kaşığı',
    tspUnit: 'Tatlı Kaşığı',
    shareHeader: '🛒 DietCo Günlük Akıllı Alışveriş Listem ({{date}}):\n\n',
    resetTitle: 'Sepeti Sıfırla',
    resetDesc: 'Tüm işaretlemeler kaldırılacak.',
    cancel: 'Vazgeç',
    resetAction: 'Sıfırla',
    errorTitle: 'Hata',
    unknownError: 'Bilinmeyen hata',
    upgradeSuccessTitle: 'Tebrikler! 🎉',
    upgradeSuccessDesc: 'Aboneliğin aktif edildi. Günlük planların artık kesintisiz!',
    planLoadErrorDesc: 'Bugünün planı şu an yüklenemedi. Aşağı çekerek tekrar dene.',
    limitTitle: 'Günlük AI Limiti',
    upgradeErrorDesc: 'Üyelik yükseltilemedi: {{error}}',
    loggedTitle: '✅ Günlüğe Eklendi',
    loggedSuccessDesc: '{{food}} (+{{calories}} kcal) başarıyla kaydedildi!',
    loggedFallbackDesc: 'Yediğin öğün günlüğüne kaydedildi.',
    logErrorDesc: 'Öğün kaydedilemedi: {{error}}',
    missingIngredientsTitle: 'Malzeme Yazmadın',
    missingIngredientsDesc: 'Lütfen elinde olan malzemeleri virgülle ayırarak yaz.',
    customizeSuccessTitle: '✨ Harika!',
    customizeSuccessDesc:
      'Koçun elindeki malzemelerle bu öğünü hedeflerine uygun şekilde yeniden tasarladı.',
    customizeErrorDesc: 'Öğün uyarlanamadı: {{error}}',
    slots: {
      breakfast: 'Kahvaltı',
      lunch: 'Öğle Yemeği',
      snack: 'Ara Öğün',
      dinner: 'Akşam Yemeği',
    },
    defaultMeals: [
      {
        id: 1,
        slot: 'breakfast',
        name: 'Yulaflı ve Peynirli Sporcu Kahvaltısı',
        description:
          'Güne enerjik ve dengeli proteinle başlamak için omlet, peynir ve zeytin tabağı.',
        calories: 550,
        protein_g: 32,
        carbs_g: 45,
        fats_g: 18,
        serving_size_g: 350,
        prep_time_min: 15,
        ingredients: [
          '3 adet yumurta',
          '60g lor peyniri',
          '50g yulaf ezmesi',
          '5 adet zeytin',
          'Domates, salatalık',
        ],
        rationale: 'Hedeflenen tokluk ve kas onarımı için zengin protein desteği.',
      },
      {
        id: 2,
        slot: 'lunch',
        name: 'Izgara Tavuklu Basmati Pilav ve Salata',
        description: 'Temiz karbonhidrat ve sindirimi kolay yağsız tavuk göğsü tabağı.',
        calories: 680,
        protein_g: 48,
        carbs_g: 70,
        fats_g: 14,
        serving_size_g: 450,
        prep_time_min: 25,
        ingredients: [
          '180g tavuk göğsü',
          '1 su bardağı basmati pirinç',
          '1 tatlı kaşığı zeytinyağı',
          'Akdeniz yeşillikleri',
        ],
        rationale: 'Glikojen depolarını tazelemek ve kas gelişimini desteklemek için.',
      },
      {
        id: 3,
        slot: 'snack',
        name: 'Muzlu ve Fıstık Ezmeli Yoğurt Kasesi',
        description: 'Tatlı ihtiyacını temiz makrolarla karşılayan pratik ara öğün.',
        calories: 280,
        protein_g: 16,
        carbs_g: 35,
        fats_g: 8,
        serving_size_g: 220,
        prep_time_min: 5,
        ingredients: [
          '150g süzme yoğurt',
          '1 adet yerli muz',
          '1 tatlı kaşığı şekersiz fıstık ezmesi',
          'Tarçın',
        ],
        rationale: 'Kan şekerini dengede tutarak metabolizmayı canlı tutar.',
      },
      {
        id: 4,
        slot: 'dinner',
        name: 'Fırında Sebzeli Somon / Köfte ve Patates',
        description: 'Hafif ama besleyici, akşam saatlerinde sindirimi yormayan tabak.',
        calories: 620,
        protein_g: 42,
        carbs_g: 50,
        fats_g: 20,
        serving_size_g: 400,
        prep_time_min: 30,
        ingredients: [
          '160g somon veya yağsız köfte',
          '1 adet orta boy patates',
          'Kuşkonmaz / Kabak',
          '1 kase yoğurt',
        ],
        rationale: 'Gece boyunca kas sentezini sürdürecek sağlıklı yağ ve mineral desteği.',
      },
    ],
  },
};

const PLAN_EN = {
  plan: {
    expiredSubtitle: 'Trial Ended',
    expiredHeaderTitle: 'My AI Meal Plan',
    expiredTitle: 'Your 14-Day Free Trial Has Ended',
    expiredDesc:
      'Since your free trial has ended, new meal plans and pantry adaptations are locked. Upgrade to PRO for personalized daily menus.',
    unlockPro: 'Upgrade to PRO (Unlock)',
    customForToday: 'Tailored for today',
    screenTitle: 'My AI Meal Plan',
    trialRemainingTitle: 'Free Trial: {{days}} Days Left',
    trialExpiredTitle: 'Trial Period Ended',
    trialRemainingSub: 'After 14 days, daily AI meal refreshes will require a PRO membership.',
    trialExpiredSub: 'Upgrade to PRO for meal refreshes and coaching.',
    upgradeToPro: 'Go PRO',
    tabPlan: 'My Plan',
    tabShopping: 'Grocery List',
    calorieExceededCaption: 'CALORIE TARGET EXCEEDED',
    dailyCalorieBalanceCaption: 'DAILY CALORIE BALANCE',
    dailyCalorieTargetLabel: 'kcal daily target',
    calorieExceededBanner:
      'Daily calorie target exceeded by {{amount}} kcal! ({{consumed}} kcal consumed)',
    consumedSummary:
      '{{consumed}} / {{target}} kcal consumed ({{remaining}} kcal left)',
    menuTotal: 'Menu: {{calories}} kcal',
    protein: 'Protein',
    carbs: 'Carbs',
    fat: 'Fat',
    gramUnit: 'g',
    proteinBadge: '{{value}}g Protein',
    carbsBadge: '{{value}}g Carbs',
    fatBadge: '{{value}}g Fat',
    approxGrams: '~{{value}}g',
    prepMinutes: '⏱ {{value}} min',
    instantTitle: 'WHAT DID YOU JUST EAT?',
    instantSub:
      'Ate something off-plan? Type it here so AI can add the macros to your log and progress.',
    instantPlaceholder: 'E.g. 1 bowl of pasta, 1 cup of yogurt...',
    todaysMealPlan: "Today's Meal Plan",
    defaultMealTitle: 'Meal',
    ingredientsHeader: 'INGREDIENTS',
    coachNoteTitle: 'DietCo AI Note',
    customizeTitle: "Don't have these in your kitchen?",
    customizeSubPrefix: 'Enter the ingredients you have ',
    customizeSubHighlight: 'separated by commas',
    customizeSubSuffix:
      '; your coach will redesign this meal right away to match your goals.',
    customizePlaceholder: 'E.g. 2 eggs, cottage cheese, tomato...',
    customizeBtn: 'Adapt',
    shoppingHeroSub: 'CONSOLIDATED DAILY NEED',
    shoppingHeroTitle: 'Smart Grocery List',
    addedToCart: 'Items Checked Off',
    categoryAll: 'All',
    categoryProduce: 'Produce',
    categoryButcher: 'Meat & Fish',
    categoryDairy: 'Dairy & Deli',
    categoryPantry: 'Grains & Pantry',
    categoryStaples: 'Oils & Staples',
    emptyCategory: 'No items found in this aisle.',
    generalFood: 'General Item',
    pieceUnit: 'pcs',
    servingUnit: 'serving',
    mediumUnit: 'medium',
    bunchUnit: 'bunch',
    sliceUnit: 'slices',
    tbspUnit: 'tbsp',
    tspUnit: 'tsp',
    shareHeader: '🛒 My DietCo Smart Grocery List ({{date}}):\n\n',
    resetTitle: 'Reset List',
    resetDesc: 'All checkmarks will be cleared.',
    cancel: 'Cancel',
    resetAction: 'Reset',
    errorTitle: 'Error',
    unknownError: 'Unknown error',
    upgradeSuccessTitle: 'Congrats! 🎉',
    upgradeSuccessDesc: 'Your subscription is active. Daily plans are now uninterrupted!',
    planLoadErrorDesc: 'Today’s plan could not be loaded. Pull down to try again.',
    limitTitle: 'Daily AI Limit',
    upgradeErrorDesc: 'Could not upgrade membership: {{error}}',
    loggedTitle: '✅ Added to Log',
    loggedSuccessDesc: '{{food}} (+{{calories}} kcal) logged successfully!',
    loggedFallbackDesc: 'Your meal has been added to your log.',
    logErrorDesc: 'Could not log meal: {{error}}',
    missingIngredientsTitle: 'No Ingredients Entered',
    missingIngredientsDesc: 'Please enter the ingredients you have separated by commas.',
    customizeSuccessTitle: '✨ Awesome!',
    customizeSuccessDesc:
      'Your coach redesigned this meal to fit your goals using your available ingredients.',
    customizeErrorDesc: 'Could not adapt meal: {{error}}',
    slots: {
      breakfast: 'Breakfast',
      lunch: 'Lunch',
      snack: 'Snack',
      dinner: 'Dinner',
    },
    defaultMeals: [
      {
        id: 1,
        slot: 'breakfast',
        name: 'Oat & Cheese Athlete Breakfast',
        description:
          'Omelet, cheese, and olive plate to start the day with steady energy and protein.',
        calories: 550,
        protein_g: 32,
        carbs_g: 45,
        fats_g: 18,
        serving_size_g: 350,
        prep_time_min: 15,
        ingredients: [
          '3 eggs',
          '60g curd cheese',
          '50g rolled oats',
          '5 olives',
          'Tomato, cucumber',
        ],
        rationale: 'Rich protein support for lasting fullness and muscle recovery.',
      },
      {
        id: 2,
        slot: 'lunch',
        name: 'Grilled Chicken Basmati Rice & Salad',
        description: 'Clean carbohydrates with easy-to-digest lean chicken breast.',
        calories: 680,
        protein_g: 48,
        carbs_g: 70,
        fats_g: 14,
        serving_size_g: 450,
        prep_time_min: 25,
        ingredients: [
          '180g chicken breast',
          '1 cup basmati rice',
          '1 tsp olive oil',
          'Mixed greens',
        ],
        rationale: 'Replenishes glycogen stores and supports lean muscle growth.',
      },
      {
        id: 3,
        slot: 'snack',
        name: 'Banana & Peanut Butter Yogurt Bowl',
        description: 'Quick snack satisfying sweet cravings with clean macros.',
        calories: 280,
        protein_g: 16,
        carbs_g: 35,
        fats_g: 8,
        serving_size_g: 220,
        prep_time_min: 5,
        ingredients: [
          '150g strained yogurt',
          '1 banana',
          '1 tsp unsweetened peanut butter',
          'Cinnamon',
        ],
        rationale: 'Helps keep blood sugar steady and metabolism active.',
      },
      {
        id: 4,
        slot: 'dinner',
        name: 'Baked Salmon / Meatballs & Potatoes',
        description: 'Light yet nourishing plate that stays easy on digestion in the evening.',
        calories: 620,
        protein_g: 42,
        carbs_g: 50,
        fats_g: 20,
        serving_size_g: 400,
        prep_time_min: 30,
        ingredients: [
          '160g salmon or lean meatballs',
          '1 medium potato',
          'Zucchini / Asparagus',
          '1 bowl yogurt',
        ],
        rationale: 'Healthy fats and minerals to support overnight muscle repair.',
      },
    ],
  },
};

try {
  i18n.addResourceBundle('tr', 'translation', PLAN_TR, true, true);
  i18n.addResourceBundle('en', 'translation', PLAN_EN, true, true);
} catch (_) {}

/* ────────────────────────────────────────────────────────────────────────────
 * Tasarım Bileşenleri (HomeScreen Uyumlu)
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
 * Malzeme Normalizasyonu
 * ────────────────────────────────────────────────────────────────────────── */

interface NormalizedItem {
  key: string;
  displayName: string;
  amount: number;
  unit: string;
  category: 'manav' | 'kasap' | 'sut' | 'kuru' | 'temel';
  icon: string;
  mealName: string;
}

function normalizeIngredient(
  rawItem: any,
  mealSlotName: string,
  lang: AppLanguage,
  t: any
): NormalizedItem {
  const text = (typeof rawItem === 'string' ? rawItem : rawItem?.name || '').trim();
  const lower = text.toLowerCase();

  const numMatch = lower.match(/(\d+(?:\.\d+)?)/);
  const detectedNum = numMatch ? parseFloat(numMatch[1]) : 0;

  if (lower.includes('domates') || lower.includes('tomato')) {
    return {
      key: 'domates',
      displayName: lang === 'en' ? 'Tomatoes' : 'Domates',
      amount: detectedNum || 1,
      unit: t('plan.pieceUnit'),
      category: 'manav',
      icon: '🍅',
      mealName: mealSlotName,
    };
  }
  if (lower.includes('salatalık') || lower.includes('cucumber')) {
    return {
      key: 'salatalik',
      displayName: lang === 'en' ? 'Cucumber' : 'Salatalık',
      amount: detectedNum || 1,
      unit: t('plan.pieceUnit'),
      category: 'manav',
      icon: '🥒',
      mealName: mealSlotName,
    };
  }
  if (lower.includes('biber') || lower.includes('pepper')) {
    return {
      key: 'biber',
      displayName: lang === 'en' ? 'Green Pepper' : 'Yeşil Biber',
      amount: detectedNum || 2,
      unit: t('plan.pieceUnit'),
      category: 'manav',
      icon: '🫑',
      mealName: mealSlotName,
    };
  }
  if (lower.includes('patates') || lower.includes('potato')) {
    return {
      key: 'patates',
      displayName: lang === 'en' ? 'Potatoes' : 'Patates',
      amount: detectedNum || 1,
      unit: t('plan.mediumUnit'),
      category: 'manav',
      icon: '🥔',
      mealName: mealSlotName,
    };
  }
  if (lower.includes('limon') || lower.includes('lemon')) {
    return {
      key: 'limon',
      displayName: lang === 'en' ? 'Lemon' : 'Limon',
      amount: detectedNum || 1,
      unit: t('plan.pieceUnit'),
      category: 'manav',
      icon: '🍋',
      mealName: mealSlotName,
    };
  }
  if (lower.includes('muz') || lower.includes('banana')) {
    return {
      key: 'muz',
      displayName: lang === 'en' ? 'Banana' : 'Muz',
      amount: detectedNum || 1,
      unit: t('plan.pieceUnit'),
      category: 'manav',
      icon: '🍌',
      mealName: mealSlotName,
    };
  }
  if (lower.includes('elma') || lower.includes('apple')) {
    return {
      key: 'elma',
      displayName: lang === 'en' ? 'Apple' : 'Elma',
      amount: detectedNum || 1,
      unit: t('plan.pieceUnit'),
      category: 'manav',
      icon: '🍎',
      mealName: mealSlotName,
    };
  }
  if (
    lower.includes('roka') ||
    lower.includes('yeşillik') ||
    lower.includes('marul') ||
    lower.includes('maydanoz') ||
    lower.includes('greens') ||
    lower.includes('lettuce')
  ) {
    return {
      key: 'yesillik',
      displayName: lang === 'en' ? 'Mixed Greens' : 'Mevsim Yeşillikleri',
      amount: detectedNum || 1,
      unit: t('plan.bunchUnit'),
      category: 'manav',
      icon: '🥬',
      mealName: mealSlotName,
    };
  }

  if (lower.includes('tavuk') || lower.includes('chicken')) {
    return {
      key: 'tavuk',
      displayName: lang === 'en' ? 'Chicken Breast' : 'Tavuk Göğsü',
      amount: detectedNum || 200,
      unit: 'g',
      category: 'kasap',
      icon: '🍗',
      mealName: mealSlotName,
    };
  }
  if (
    lower.includes('somon') ||
    lower.includes('balık') ||
    lower.includes('ton balığı') ||
    lower.includes('salmon') ||
    lower.includes('fish')
  ) {
    return {
      key: 'somon',
      displayName: lang === 'en' ? 'Salmon / Fish Fillet' : 'Somon / Balık Fileto',
      amount: detectedNum || 200,
      unit: 'g',
      category: 'kasap',
      icon: '🐟',
      mealName: mealSlotName,
    };
  }
  if (
    lower.includes('kıyma') ||
    lower.includes('dana') ||
    lower.includes('köfte') ||
    lower.includes('et') ||
    lower.includes('beef') ||
    lower.includes('meatball')
  ) {
    return {
      key: 'dana_eti',
      displayName: lang === 'en' ? 'Lean Beef / Meatballs' : 'Yağsız Dana Kıyma / Et',
      amount: detectedNum || 180,
      unit: 'g',
      category: 'kasap',
      icon: '🥩',
      mealName: mealSlotName,
    };
  }

  if (lower.includes('yumurta') || lower.includes('egg')) {
    return {
      key: 'yumurta',
      displayName: lang === 'en' ? 'Eggs' : 'Yumurta',
      amount: detectedNum || 2,
      unit: t('plan.pieceUnit'),
      category: 'sut',
      icon: '🥚',
      mealName: mealSlotName,
    };
  }
  if (lower.includes('lor') || lower.includes('curd') || lower.includes('cottage')) {
    return {
      key: 'lor',
      displayName: lang === 'en' ? 'Curd Cheese' : 'Lor Peyniri',
      amount: detectedNum || 100,
      unit: 'g',
      category: 'sut',
      icon: '🧀',
      mealName: mealSlotName,
    };
  }
  if (
    lower.includes('beyaz peynir') ||
    lower.includes('kaşar') ||
    lower.includes('peynir') ||
    lower.includes('cheese')
  ) {
    return {
      key: 'peynir',
      displayName: lang === 'en' ? 'Cheese' : 'Peynir Çeşitleri',
      amount: detectedNum || 60,
      unit: 'g',
      category: 'sut',
      icon: '🧀',
      mealName: mealSlotName,
    };
  }
  if (lower.includes('süt') || lower.includes('milk')) {
    return {
      key: 'sut',
      displayName: lang === 'en' ? 'Milk' : 'Süt / Bitkisel Süt',
      amount: detectedNum || 200,
      unit: 'ml',
      category: 'sut',
      icon: '🥛',
      mealName: mealSlotName,
    };
  }
  if (lower.includes('yoğurt') || lower.includes('yogurt')) {
    return {
      key: 'yogurt',
      displayName: lang === 'en' ? 'Yogurt' : 'Süzme / Doğal Yoğurt',
      amount: detectedNum || 150,
      unit: 'g',
      category: 'sut',
      icon: '🥣',
      mealName: mealSlotName,
    };
  }

  if (lower.includes('ekmek') || lower.includes('tam buğday') || lower.includes('bread')) {
    return {
      key: 'ekmek',
      displayName: lang === 'en' ? 'Whole Wheat Bread' : 'Tam Buğday Ekmeği',
      amount: detectedNum || 2,
      unit: t('plan.sliceUnit'),
      category: 'kuru',
      icon: '🍞',
      mealName: mealSlotName,
    };
  }
  if (lower.includes('yulaf') || lower.includes('oat')) {
    return {
      key: 'yulaf',
      displayName: lang === 'en' ? 'Rolled Oats' : 'Yulaf Ezmesi',
      amount: detectedNum || 60,
      unit: 'g',
      category: 'kuru',
      icon: '🥣',
      mealName: mealSlotName,
    };
  }
  if (lower.includes('pirinç') || lower.includes('pilav') || lower.includes('rice')) {
    return {
      key: 'pirinc',
      displayName: lang === 'en' ? 'Basmati Rice' : 'Basmati Pirinç',
      amount: detectedNum || 70,
      unit: 'g',
      category: 'kuru',
      icon: '🍚',
      mealName: mealSlotName,
    };
  }
  if (lower.includes('bulgur')) {
    return {
      key: 'bulgur',
      displayName: lang === 'en' ? 'Bulgur' : 'Pilavlık Bulgur',
      amount: detectedNum || 70,
      unit: 'g',
      category: 'kuru',
      icon: '🌾',
      mealName: mealSlotName,
    };
  }
  if (lower.includes('makarna') || lower.includes('pasta')) {
    return {
      key: 'makarna',
      displayName: lang === 'en' ? 'Pasta' : 'Kepekli / Normal Makarna',
      amount: detectedNum || 80,
      unit: 'g',
      category: 'kuru',
      icon: '🍝',
      mealName: mealSlotName,
    };
  }

  if (lower.includes('zeytinyağı') || lower.includes('olive oil')) {
    return {
      key: 'zeytinyagi',
      displayName: lang === 'en' ? 'Olive Oil' : 'Zeytinyağı',
      amount: detectedNum || 1,
      unit: t('plan.tbspUnit'),
      category: 'temel',
      icon: '🫒',
      mealName: mealSlotName,
    };
  }
  if (lower.includes('tereyağı') || lower.includes('butter')) {
    return {
      key: 'tereyagi',
      displayName: lang === 'en' ? 'Butter' : 'Tereyağı',
      amount: detectedNum || 1,
      unit: t('plan.tspUnit'),
      category: 'temel',
      icon: '🧈',
      mealName: mealSlotName,
    };
  }
  if (lower.includes('fıstık ezmesi') || lower.includes('peanut butter')) {
    return {
      key: 'fistik_ezmesi',
      displayName: lang === 'en' ? 'Unsweetened Peanut Butter' : 'Şekersiz Fıstık Ezmesi',
      amount: detectedNum || 1,
      unit: t('plan.tbspUnit'),
      category: 'temel',
      icon: '🥜',
      mealName: mealSlotName,
    };
  }
  if (
    lower.includes('ceviz') ||
    lower.includes('badem') ||
    lower.includes('fındık') ||
    lower.includes('walnut') ||
    lower.includes('almond')
  ) {
    return {
      key: 'kuruyemis',
      displayName: lang === 'en' ? 'Raw Nuts' : 'Çiğ Kuruyemiş',
      amount: detectedNum || 25,
      unit: 'g',
      category: 'temel',
      icon: '🌰',
      mealName: mealSlotName,
    };
  }

  const cleanFallback = text.replace(/^[\-\•\*\s]+/, '').trim();
  return {
    key: cleanFallback.toLowerCase().replace(/\s+/g, '_') || 'diger',
    displayName: cleanFallback
      ? cleanFallback.charAt(0).toUpperCase() + cleanFallback.slice(1)
      : t('plan.generalFood'),
    amount: detectedNum || 1,
    unit: detectedNum ? t('plan.pieceUnit') : t('plan.servingUnit'),
    category: 'temel',
    icon: '🛒',
    mealName: mealSlotName,
  };
}

/* ────────────────────────────────────────────────────────────────────────────
 * Plan Ekranı
 * ────────────────────────────────────────────────────────────────────────── */

export function PlanScreen() {
  const { t, i18n: i18nInstance } = useTranslation();
  const currentLang: AppLanguage = i18nInstance.language?.startsWith('en') ? 'en' : 'tr';
  const localeTag = currentLang === 'en' ? 'en-US' : 'tr-TR';
  const insets = useSafeAreaInsets();

  const user = useUserStore((s) => s.user);
  const userId = Number(user?.id) || 1;
  const q = useMealPlan(userId);

  const enterOpacity = useRef(new Animated.Value(0)).current;
  useFocusEffect(
    useCallback(() => {
      Animated.timing(enterOpacity, {
        toValue: 1,
        duration: 240,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start();
      return () => enterOpacity.setValue(0);
    }, [enterOpacity])
  );

  const [dashboardData, setDashboardData] = useState<any>(null);
  const [cachedMeals, setCachedMeals] = useState<any[]>([]);
  const [tab, setTab] = useState<Tab>('plan');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [paywallVisible, setPaywallVisible] = useState(false);
  const [instantMeal, setInstantMeal] = useState('');
  const [instantLogging, setInstantLogging] = useState(false);
  const [customInputs, setCustomInputs] = useState<Record<string, string>>({});
  const [updatingSlot, setUpdatingSlot] = useState<string | null>(null);
  const [instantFocused, setInstantFocused] = useState(false);

  const isUserPro = Boolean(user?.is_premium || q.data?.isPro);
  const trialDaysLeft: number = typeof q.data?.trialDaysLeft === 'number' ? q.data.trialDaysLeft : 14;

  // Aktif gün: Europe/Istanbul 03:00 kuralı (sunucuyla aynı) → UTC takvim günü
  const todayKey = new Date().toISOString().split('T')[0];
  const SHOPPING_STORAGE_KEY = `@fitintel_shopping_v2_${todayKey}_${userId}`;
  // Önbellek yalnızca BUGÜNÜN sunucu planını tutar (dünkü veya başka kullanıcının planı gösterilmez)
  const PLAN_CACHE_KEY = `@fitintel_mealplan_cache_v2_${userId}_${currentLang}_${todayKey}`;
  const [checkedItems, setCheckedItems] = useState<Record<string, boolean>>({});

  const categoryMeta = useMemo<Record<string, { label: string; icon: IconName; accent: string }>>(
    () => ({
      all: { label: t('plan.categoryAll'), icon: 'sparkles', accent: C.emerald },
      manav: { label: t('plan.categoryProduce'), icon: 'leaf-outline', accent: C.emerald },
      kasap: { label: t('plan.categoryButcher'), icon: 'flame-outline', accent: C.danger },
      sut: { label: t('plan.categoryDairy'), icon: 'water-outline', accent: C.sky },
      kuru: { label: t('plan.categoryPantry'), icon: 'layers-outline', accent: C.amber },
      temel: { label: t('plan.categoryStaples'), icon: 'ellipse-outline', accent: C.violet },
    }),
    [t]
  );

  useEffect(() => {
    (async () => {
      try {
        const local = await AsyncStorage.getItem(PLAN_CACHE_KEY);
        if (local) {
          setCachedMeals(JSON.parse(local));
        } else {
          setCachedMeals([]);
        }
      } catch (_) {}
    })();
  }, [PLAN_CACHE_KEY]);

  const fetchDashboard = useCallback(async () => {
    if (!userId) return;
    try {
      const res = await api.get(`/api/dashboard?userId=${userId}&lang=${currentLang}`, {
        headers: { 'Accept-Language': currentLang },
      });
      setDashboardData(res.data);
    } catch (err) {
      console.error('PlanScreen dashboard hatası:', err);
    }
  }, [userId, currentLang]);

  useFocusEffect(
    useCallback(() => {
      if (userId) {
        fetchDashboard();
        q.refetch();
      }
    }, [userId, fetchDashboard, q.refetch])
  );

  useEffect(() => {
    if (userId) {
      fetchDashboard();
      q.refetch();
    }
  }, [currentLang, userId, fetchDashboard, q.refetch]);

  useEffect(() => {
    (async () => {
      try {
        const saved = await AsyncStorage.getItem(SHOPPING_STORAGE_KEY);
        if (saved) setCheckedItems(JSON.parse(saved));
      } catch (e) {
        console.error('Alışveriş listesi yüklenemedi:', e);
      }
    })();
  }, [SHOPPING_STORAGE_KEY]);

  const meals = useMemo(() => {
    let rawList: any[] = [];

    if (q.data?.meals && Array.isArray(q.data.meals) && q.data.meals.length > 0) {
      rawList = q.data.meals;
      AsyncStorage.setItem(PLAN_CACHE_KEY, JSON.stringify(rawList)).catch(() => {});
    } else if (q.data) {
      SLOT_ORDER.forEach((slot) => {
        const snap = q.data[`${slot}_snapshot`];
        if (snap && typeof snap === 'object') {
          rawList.push({
            id: snap.id || `${q.data.id || 'plan'}-${slot}`,
            slot: snap.slot || slot,
            name: snap.name || t('plan.defaultMealTitle'),
            description: snap.description || '',
            calories: Number(snap.calories) || 0,
            protein_g: Number(snap.protein_g) || 0,
            carbs_g: Number(snap.carbs_g) || 0,
            fats_g: Number(snap.fats_g) || 0,
            serving_size_g: snap.serving_size_g,
            prep_time_min: snap.prep_time_min,
            ingredients: Array.isArray(snap.ingredients)
              ? snap.ingredients
              : typeof snap.ingredients === 'string'
              ? snap.ingredients.split(',').map((s: string) => s.trim())
              : [],
            rationale: snap.rationale || '',
            done: Boolean(q.data[`${slot}_done`]),
          });
        }
      });
      if (rawList.length > 0) {
        AsyncStorage.setItem(PLAN_CACHE_KEY, JSON.stringify(rawList)).catch(() => {});
      }
    }

    // Sunucu planı alınamazsa yalnızca bugünün önbelleği gösterilir. Kişiye özel olmayan
    // sabit örnek menü ASLA gösterilmez (alerji / sağlık kısıtlarını ihlal edebilir).
    if (rawList.length === 0 && cachedMeals.length > 0) {
      rawList = cachedMeals;
    }

    return [...rawList].sort((a, b) => {
      const idxA = SLOT_ORDER.indexOf(a.slot as any);
      const idxB = SLOT_ORDER.indexOf(b.slot as any);
      return (idxA === -1 ? 99 : idxA) - (idxB === -1 ? 99 : idxB);
    });
  }, [q.data, cachedMeals, PLAN_CACHE_KEY, currentLang, t]);

  const plannedTotals = useMemo(() => {
    return {
      calories: meals.reduce((acc, m) => acc + (Number(m.calories) || 0), 0),
      protein: meals.reduce((acc, m) => acc + (Number(m.protein_g) || 0), 0),
      carbs: meals.reduce((acc, m) => acc + (Number(m.carbs_g) || 0), 0),
      fats: meals.reduce((acc, m) => acc + (Number(m.fats_g) || 0), 0),
    };
  }, [meals]);

  const toggleShoppingItem = async (key: string) => {
    try {
      Haptics.selectionAsync();
    } catch (_) {}
    const updated = { ...checkedItems, [key]: !checkedItems[key] };
    setCheckedItems(updated);
    try {
      await AsyncStorage.setItem(SHOPPING_STORAGE_KEY, JSON.stringify(updated));
    } catch (e) {
      console.error('Alışveriş listesi kaydedilemedi:', e);
    }
  };

  const getSlotLabel = useCallback(
    (slot: string) => {
      if (currentLang === 'en') {
        return PLAN_EN.plan.slots[slot as keyof typeof PLAN_EN.plan.slots] || slot;
      }
      return SLOT_LABEL[slot] || PLAN_TR.plan.slots[slot as keyof typeof PLAN_TR.plan.slots] || slot;
    },
    [currentLang]
  );

  const getSlotTime = useCallback(
    (slot: string) => {
      if (currentLang === 'en') {
        return SLOT_TIME_EN[slot] || '';
      }
      return SLOT_TIME[slot] || '';
    },
    [currentLang]
  );

  const consolidatedShoppingList = useMemo(() => {
    const aggregator: Record<
      string,
      {
        key: string;
        displayName: string;
        totalAmount: number;
        unit: string;
        category: 'manav' | 'kasap' | 'sut' | 'kuru' | 'temel';
        icon: string;
        meals: Set<string>;
      }
    > = {};

    meals.forEach((meal) => {
      const slotName = getSlotLabel(meal.slot);
      const rawIngredients =
        Array.isArray(meal.ingredients) && meal.ingredients.length > 0
          ? meal.ingredients
          : [meal.name];

      rawIngredients.forEach((ing: any) => {
        const item = normalizeIngredient(ing, slotName, currentLang, t);
        if (!aggregator[item.key]) {
          aggregator[item.key] = {
            key: item.key,
            displayName: item.displayName,
            totalAmount: item.amount,
            unit: item.unit,
            category: item.category,
            icon: item.icon,
            meals: new Set([item.mealName]),
          };
        } else {
          aggregator[item.key].totalAmount += item.amount;
          aggregator[item.key].meals.add(item.mealName);
        }
      });
    });

    return Object.values(aggregator).map((item) => ({
      ...item,
      mealsArray: Array.from(item.meals),
    }));
  }, [meals, getSlotLabel, currentLang, t]);

  const filteredShoppingList = useMemo(() => {
    if (selectedCategory === 'all') return consolidatedShoppingList;
    return consolidatedShoppingList.filter((item) => item.category === selectedCategory);
  }, [consolidatedShoppingList, selectedCategory]);

  const totalCount = consolidatedShoppingList.length;
  const checkedCount = consolidatedShoppingList.filter((i) => checkedItems[i.key]).length;
  const progressPercent = totalCount > 0 ? Math.round((checkedCount / totalCount) * 100) : 0;

  const handleShareShoppingList = async () => {
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    } catch (_) {}
    let text = t('plan.shareHeader', {
      date: new Date().toLocaleDateString(localeTag),
    });

    consolidatedShoppingList.forEach((item) => {
      const check = checkedItems[item.key] ? '✅' : '▫️';
      text += `${check} ${item.icon} ${item.displayName} - ${item.totalAmount} ${item.unit} (${item.mealsArray.join(', ')})\n`;
    });

    try {
      await Share.share({ message: text });
    } catch (_) {}
  };

  const handleResetShoppingList = () => {
    Alert.alert(t('plan.resetTitle'), t('plan.resetDesc'), [
      { text: t('plan.cancel'), style: 'cancel' },
      {
        text: t('plan.resetAction'),
        style: 'destructive',
        onPress: async () => {
          setCheckedItems({});
          await AsyncStorage.removeItem(SHOPPING_STORAGE_KEY);
        },
      },
    ]);
  };

  // PaywallModal aboneliği sunucuda (RevenueCat) doğruladıktan SONRA çağırır.
  const handleUpgradeSuccess = async () => {
    try {
      await useUserStore.getState().refreshMe();
      Alert.alert(t('plan.upgradeSuccessTitle'), t('plan.upgradeSuccessDesc'));
      await q.refetch();
      await fetchDashboard();
    } catch (e: any) {
      Alert.alert(t('plan.errorTitle'), t('plan.upgradeErrorDesc', { error: e?.message || '' }));
    }
  };

  const handleInstantMealSubmit = async () => {
    const meal = instantMeal.trim();
    if (!meal || instantLogging) return;

    setInstantLogging(true);
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    } catch (_) {}

    const promptText =
      currentLang === 'en'
        ? `I ate ${meal}, please add this to my food log`
        : `${meal} yedim, bunu günlüğüme ekle`;

    try {
      const res = await api.post(
        '/api/chat',
        {
          message: promptText,
          userId,
          language: currentLang,
        },
        {
          headers: { 'Accept-Language': currentLang },
        }
      );

      setInstantMeal('');
      try {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      } catch (_) {}
      Alert.alert(
        t('plan.loggedTitle'),
        res.data?.loggedItem
          ? t('plan.loggedSuccessDesc', {
              food: res.data.loggedItem.food_name,
              calories: res.data.loggedItem.calories,
            })
          : t('plan.loggedFallbackDesc')
      );
      await fetchDashboard();
      await q.refetch();
    } catch (err: any) {
      const code = err?.response?.data?.code;
      if (code === 'PRO_LIMIT_REACHED' || err?.response?.data?.limitCode === 'PRO_LIMIT_REACHED') {
        Alert.alert(t('plan.limitTitle'), err?.response?.data?.error || '');
        return;
      }
      if (
        code === 'LIMIT_REACHED' ||
        code === 'DAILY_LIMIT_REACHED' ||
        code === 'PLUS_LIMIT_REACHED' ||
        code === 'TRIAL_EXPIRED'
      ) {
        try {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
        } catch (_) {}
        setPaywallVisible(true);
        return;
      }
      Alert.alert(
        t('plan.errorTitle'),
        t('plan.logErrorDesc', {
          error: err?.response?.data?.error || err?.message || t('plan.unknownError'),
        })
      );
    } finally {
      setInstantLogging(false);
    }
  };

  const handleCustomizeMeal = async (slot: string) => {
    const raw = customInputs[slot]?.trim();
    if (!raw) {
      Alert.alert(t('plan.missingIngredientsTitle'), t('plan.missingIngredientsDesc'));
      return;
    }

    setUpdatingSlot(slot);
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    } catch (_) {}

    try {
      await api.post(
        `/api/meal-plan/${userId}/custom-slot`,
        {
          slot,
          ingredients: raw,
          language: currentLang,
        },
        {
          headers: { 'Accept-Language': currentLang },
        }
      );

      setCustomInputs((prev) => ({ ...prev, [slot]: '' }));
      try {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      } catch (_) {}
      await q.refetch();
      await fetchDashboard();
      Alert.alert(t('plan.customizeSuccessTitle'), t('plan.customizeSuccessDesc'));
    } catch (err: any) {
      const code = err?.response?.data?.code;
      if (code === 'PRO_LIMIT_REACHED' || err?.response?.data?.limitCode === 'PRO_LIMIT_REACHED') {
        Alert.alert(t('plan.limitTitle'), err?.response?.data?.error || '');
        return;
      }
      if (
        code === 'LIMIT_REACHED' ||
        code === 'DAILY_LIMIT_REACHED' ||
        code === 'PLUS_LIMIT_REACHED' ||
        code === 'TRIAL_EXPIRED'
      ) {
        try {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
        } catch (_) {}
        setPaywallVisible(true);
        return;
      }
      Alert.alert(
        t('plan.errorTitle'),
        t('plan.customizeErrorDesc', {
          error: err?.response?.data?.error || err?.message || t('plan.unknownError'),
        })
      );
    } finally {
      setUpdatingSlot(null);
    }
  };

  const handleRefresh = async () => {
    await Promise.all([q.refetch(), fetchDashboard()]);
  };

  const consumedCal = Number(dashboardData?.caloriesConsumed) || 0;
  const targetCal = Number(dashboardData?.caloriesTarget || user?.calorie_target) || 2226;
  const isExceeded = consumedCal > targetCal;
  const exceededAmount = Math.round(consumedCal - targetCal);
  const remainingCal = Math.max(0, Math.round(targetCal - consumedCal));
  const calPercent = Math.min(100, Math.round((consumedCal / (targetCal || 1)) * 100));

  const proteinConsumed = Number(dashboardData?.proteinConsumed) || 0;
  const proteinTarget = Number(dashboardData?.proteinTarget || user?.protein_target) || 216;
  const carbsConsumed = Number(dashboardData?.carbsConsumed) || 0;
  const carbsTarget = Number(dashboardData?.carbsTarget || user?.carbs_target) || 201;
  const fatConsumed = Number(dashboardData?.fatConsumed) || 0;
  const fatTarget = Number(dashboardData?.fatTarget || user?.fats_target) || 62;

  const plannedCal = Math.round(Number(plannedTotals.calories));
  const canSendInstant = !!instantMeal.trim() && !instantLogging;
  const fmt = (n: number) => Math.round(n).toLocaleString(localeTag);

  const heroGradient = isExceeded ? GRAD_HERO_DANGER : GRAD_HERO;
  const heroBase = isExceeded ? '#B91C1C' : '#047857';

  // 🛑 KİLİT KONTROLÜ
  const isTrialExpired =
    (!isUserPro && trialDaysLeft === 0) ||
    (q.error as any)?.response?.data?.code === 'TRIAL_EXPIRED';

  if (isTrialExpired) {
    return (
      <View style={styles.root}>
        <Background />
        <SafeAreaView style={{ flex: 1 }} edges={['top']}>
          <ScreenHeader
            subtitle={t('plan.expiredSubtitle')}
            title={t('plan.expiredHeaderTitle')}
          />
          <View style={styles.centerBox}>
            <Surface
              radius={26}
              gradient={['#FFFFFF', '#FEF2F2', '#FEE2E2']}
              border="#FECACA"
              shadow={C.danger}
              contentStyle={styles.expiredCard}
            >
              <View style={styles.expiredLockIcon}>
                <Ionicons name="lock-closed" size={32} color={C.danger} />
              </View>
              <Text style={styles.errorTitle}>{t('plan.expiredTitle')}</Text>
              <Text style={styles.errorSub}>{t('plan.expiredDesc')}</Text>
              <TouchableOpacity
                onPress={() => setPaywallVisible(true)}
                activeOpacity={0.85}
                style={{ width: '100%', marginTop: 20 }}
              >
                <LinearGradient
                  colors={GRAD_HERO}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={styles.proUpgradeFullBtn}
                >
                  <Ionicons name="sparkles" size={17} color="#FFFFFF" />
                  <Text style={styles.proUpgradeFullBtnText}>{t('plan.unlockPro')}</Text>
                </LinearGradient>
              </TouchableOpacity>
            </Surface>
          </View>

          <PaywallModal
            visible={paywallVisible}
            onClose={() => setPaywallVisible(false)}
            onSuccess={handleUpgradeSuccess}
          />
        </SafeAreaView>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <Background />

      <SafeAreaView edges={['top']} style={{ flex: 1 }}>
        <Animated.View style={{ flex: 1, opacity: enterOpacity }}>
          <KeyboardAvoidingView
            style={{ flex: 1 }}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            keyboardVerticalOffset={Platform.OS === 'ios' ? 12 : 0}
          >
            <ScrollView
              style={styles.scrollView}
              contentContainerStyle={{
                paddingTop: Math.max(insets.top * 0.1, 6),
                paddingBottom: 150,
                paddingHorizontal: 20,
              }}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
              refreshControl={
                <RefreshControl
                  refreshing={q.isFetching && !q.isLoading}
                  onRefresh={handleRefresh}
                  tintColor={C.emerald}
                />
              }
            >
              {/* ── Üst Başlık ─────────────────────────────────────────────── */}
              <FadeInUp delay={0} style={styles.topRow}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.eyebrowText} numberOfLines={1}>
                    {t('plan.customForToday')}
                  </Text>
                  <Text style={styles.screenTitle} numberOfLines={1}>
                    {t('plan.screenTitle')}
                  </Text>
                </View>
              </FadeInUp>

              {/* ── PRO Bilgilendirme Bandı ────────────────────────────────── */}
              {!isUserPro && (
                <FadeInUp delay={35} style={styles.sectionGap}>
                  <Surface
                    radius={20}
                    gradient={trialDaysLeft === 0 ? ['#FFFFFF', '#FEF2F2'] : SURFACE_EMERALD}
                    border={trialDaysLeft === 0 ? '#FECACA' : '#CDEFDD'}
                    shadow={trialDaysLeft === 0 ? C.danger : C.emerald}
                    contentStyle={styles.trialContent}
                  >
                    <View style={styles.trialLeft}>
                      <View
                        style={[
                          styles.trialIconBadge,
                          trialDaysLeft === 0 && { backgroundColor: '#FEE2E2' },
                        ]}
                      >
                        <Ionicons
                          name={trialDaysLeft > 0 ? 'sparkles' : 'lock-closed'}
                          size={15}
                          color={trialDaysLeft > 0 ? C.emerald : C.danger}
                        />
                      </View>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text
                          style={[
                            styles.trialTitle,
                            trialDaysLeft === 0 && { color: C.danger },
                          ]}
                          numberOfLines={1}
                        >
                          {trialDaysLeft > 0
                            ? t('plan.trialRemainingTitle', { days: trialDaysLeft })
                            : t('plan.trialExpiredTitle')}
                        </Text>
                        <Text style={styles.trialSub} numberOfLines={2}>
                          {trialDaysLeft > 0
                            ? t('plan.trialRemainingSub')
                            : t('plan.trialExpiredSub')}
                        </Text>
                      </View>
                    </View>

                    <TouchableOpacity
                      onPress={() => setPaywallVisible(true)}
                      activeOpacity={0.85}
                      style={[
                        styles.proUpgradeBtn,
                        trialDaysLeft === 0 && { backgroundColor: C.danger },
                      ]}
                    >
                      <Text style={styles.proUpgradeBtnText} numberOfLines={1}>
                        {t('plan.upgradeToPro')}
                      </Text>
                    </TouchableOpacity>
                  </Surface>
                </FadeInUp>
              )}

              {/* ── Planım / Alışveriş Sekme Kontrolü ───────────────────────── */}
              <FadeInUp delay={70} style={styles.sectionGap}>
                <SegmentedControl<Tab>
                  value={tab}
                  onChange={setTab}
                  options={[
                    { value: 'plan', label: t('plan.tabPlan') },
                    { value: 'shopping', label: t('plan.tabShopping') },
                  ]}
                />
              </FadeInUp>

              {tab === 'plan' && (
                <>
                  {/* ── 1. Hero: Günlük Kalori ve Makro Dengesi ─────────────── */}
                  <FadeInUp delay={105} style={styles.sectionGap}>
                    <View
                      style={[
                        styles.heroShadow,
                        { shadowColor: isExceeded ? C.danger : C.emeraldDeep },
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
                                {isExceeded
                                  ? t('plan.calorieExceededCaption')
                                  : t('plan.dailyCalorieBalanceCaption')}
                              </Text>
                            </View>
                            <View style={styles.heroPercentChip}>
                              <Text style={styles.heroPercentText}>%{calPercent}</Text>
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
                                {fmt(targetCal)}
                              </Text>
                              <Text style={styles.heroCaption} numberOfLines={1}>
                                {t('plan.dailyCalorieTargetLabel')}
                              </Text>
                            </View>

                            <View style={styles.heroStats}>
                              <View>
                                <Text style={styles.heroStatValue} numberOfLines={1}>
                                  {fmt(consumedCal)}
                                </Text>
                                <Text style={styles.heroStatLabel} numberOfLines={1}>
                                  {currentLang === 'en' ? 'Consumed kcal' : 'Alınan kcal'}
                                </Text>
                              </View>
                              <View>
                                <Text style={styles.heroStatValue} numberOfLines={1}>
                                  {isExceeded ? `+${fmt(exceededAmount)}` : fmt(remainingCal)}
                                </Text>
                                <Text style={styles.heroStatLabel} numberOfLines={1}>
                                  {isExceeded
                                    ? currentLang === 'en'
                                      ? 'Over kcal'
                                      : 'Aşılan kcal'
                                    : currentLang === 'en'
                                    ? 'Left kcal'
                                    : 'Kalan kcal'}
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

                          {isExceeded ? (
                            <View style={styles.exceededBanner}>
                              <Ionicons name="alert-circle" size={15} color="#FFFFFF" />
                              <Text style={styles.exceededText}>
                                {t('plan.calorieExceededBanner', {
                                  amount: fmt(exceededAmount),
                                  consumed: fmt(consumedCal),
                                })}
                              </Text>
                            </View>
                          ) : (
                            <View style={styles.statSummaryRow}>
                              <Text style={styles.heroSummaryText} numberOfLines={1}>
                                {t('plan.consumedSummary', {
                                  consumed: fmt(consumedCal),
                                  target: fmt(targetCal),
                                  remaining: fmt(remainingCal),
                                })}
                              </Text>
                              {plannedCal > 0 && (
                                <View style={styles.menuTotalChip}>
                                  <Text style={styles.menuTotalText} numberOfLines={1}>
                                    {t('plan.menuTotal', { calories: fmt(plannedCal) })}
                                  </Text>
                                </View>
                              )}
                            </View>
                          )}
                        </LinearGradient>

                        <View style={styles.macroPanel}>
                          <MacroTile
                            label={t('plan.protein')}
                            icon="barbell-outline"
                            consumed={proteinConsumed}
                            target={proteinTarget}
                            unit={t('plan.gramUnit')}
                            gradient={GRAD_EMERALD}
                            accent={C.emerald}
                          />
                          <MacroTile
                            label={t('plan.carbs')}
                            icon="nutrition-outline"
                            consumed={carbsConsumed}
                            target={carbsTarget}
                            unit={t('plan.gramUnit')}
                            gradient={GRAD_AMBER}
                            accent={C.amber}
                          />
                          <MacroTile
                            label={t('plan.fat')}
                            icon="pie-chart-outline"
                            consumed={fatConsumed}
                            target={fatTarget}
                            unit={t('plan.gramUnit')}
                            gradient={GRAD_VIOLET}
                            accent={C.violet}
                            over={fatConsumed > fatTarget}
                            last
                          />
                        </View>
                      </View>
                    </View>
                  </FadeInUp>

                  {/* ── 2. Anlık Ne Yedin Kartı ─────────────────────────────── */}
                  <FadeInUp delay={145} style={styles.sectionGap}>
                    <Surface
                      radius={24}
                      gradient={instantFocused ? SURFACE_EMERALD : SURFACE_PLAIN}
                      border={instantFocused ? '#A7F3D0' : C.hairline}
                      shadow={C.emerald}
                      contentStyle={styles.instantContent}
                    >
                      <View style={styles.instantHeader}>
                        <LinearGradient colors={GRAD_EMERALD} style={styles.iconBadge}>
                          <Ionicons name="flash" size={14} color="#FFFFFF" />
                        </LinearGradient>
                        <Text style={styles.instantTitle} numberOfLines={1}>
                          {t('plan.instantTitle')}
                        </Text>
                      </View>

                      <Text style={styles.instantSub}>{t('plan.instantSub')}</Text>

                      <View
                        style={[
                          styles.inputBar,
                          instantFocused && { borderColor: C.emeraldLight, backgroundColor: '#FFFFFF' },
                        ]}
                      >
                        <TextInput
                          style={styles.instantInput}
                          placeholder={t('plan.instantPlaceholder')}
                          placeholderTextColor="#94A3B8"
                          value={instantMeal}
                          onChangeText={setInstantMeal}
                          editable={!instantLogging}
                          onFocus={() => setInstantFocused(true)}
                          onBlur={() => setInstantFocused(false)}
                          onSubmitEditing={handleInstantMealSubmit}
                          selectionColor={C.emerald}
                        />
                        <Pressable
                          onPress={handleInstantMealSubmit}
                          disabled={!canSendInstant}
                          accessibilityRole="button"
                          accessibilityState={{ disabled: !canSendInstant }}
                        >
                          <LinearGradient
                            colors={canSendInstant ? ['#10B981', '#047857'] : ['#E5E7EB', '#CBD5E1']}
                            start={{ x: 0, y: 0 }}
                            end={{ x: 1, y: 1 }}
                            style={styles.sendBtn}
                          >
                            {instantLogging ? (
                              <ActivityIndicator size="small" color="#FFFFFF" />
                            ) : (
                              <Ionicons name="arrow-up" size={18} color="#FFFFFF" />
                            )}
                          </LinearGradient>
                        </Pressable>
                      </View>
                    </Surface>
                  </FadeInUp>

                  {/* ── 3. Bugünkü Öğün Planı Başlığı ───────────────────────── */}
                  <FadeInUp delay={180} style={styles.sectionGap}>
                    <Text style={styles.sectionHeading}>{t('plan.todaysMealPlan')}</Text>
                  </FadeInUp>

                  {/* ── 4. Öğün Kartları ───────────────────────────────────── */}
                  {meals.length === 0 && !q.isFetching && (
                    <Text style={styles.planLoadError}>{t('plan.planLoadErrorDesc')}</Text>
                  )}
                  <View style={{ gap: 16, marginTop: 12 }}>
                    {meals.map((m, idx) => {
                      const key = `${m.slot}-${m.id}`;
                      const ingredients = Array.isArray(m.ingredients) ? m.ingredients : [];
                      const isThisSlotUpdating = updatingSlot === m.slot;
                      const slotTime = getSlotTime(m.slot);
                      const slotIcon = SLOT_ICONS[m.slot] || 'restaurant-outline';
                      const hasCustomValue = !!customInputs[m.slot]?.trim();

                      return (
                        <FadeInUp key={key} delay={200 + idx * 35}>
                          <Surface
                            radius={24}
                            gradient={SURFACE_PLAIN}
                            border="#CDEFDD"
                            shadow={C.emerald}
                            contentStyle={styles.mealCardContent}
                          >
                            <LinearGradient
                              colors={['#059669', '#10B981', '#A7F3D0']}
                              start={{ x: 0, y: 0 }}
                              end={{ x: 1, y: 0 }}
                              style={styles.topAccentStrip}
                            />

                            <View style={styles.mealCardTop}>
                              <View style={styles.slotBadgeRow}>
                                <LinearGradient colors={GRAD_EMERALD} style={styles.iconBadge}>
                                  <Ionicons name={slotIcon} size={14} color="#FFFFFF" />
                                </LinearGradient>
                                <Text style={styles.slotTitle} numberOfLines={1}>
                                  {getSlotLabel(m.slot).toUpperCase()}
                                </Text>
                              </View>

                              {slotTime ? (
                                <View style={styles.timePill}>
                                  <Ionicons name="time-outline" size={12} color={C.emeraldDeep} />
                                  <Text style={styles.timePillText}>{slotTime}</Text>
                                </View>
                              ) : null}
                            </View>

                            <Text style={styles.mealName}>{m.name}</Text>

                            {m.description ? (
                              <Text style={styles.mealDescription}>{m.description}</Text>
                            ) : null}

                            <View style={styles.macroPillsRow}>
                              <View style={[styles.badge, styles.badgeCal]}>
                                <Text style={styles.badgeCalText}>{m.calories} kcal</Text>
                              </View>
                              <View style={styles.badge}>
                                <Text style={styles.badgeText}>
                                  {t('plan.proteinBadge', { value: Math.round(Number(m.protein_g)) })}
                                </Text>
                              </View>
                              <View style={styles.badge}>
                                <Text style={styles.badgeText}>
                                  {t('plan.carbsBadge', { value: Math.round(Number(m.carbs_g || 0)) })}
                                </Text>
                              </View>
                              <View style={styles.badge}>
                                <Text style={styles.badgeText}>
                                  {t('plan.fatBadge', { value: Math.round(Number(m.fats_g || 0)) })}
                                </Text>
                              </View>
                              {m.serving_size_g ? (
                                <View style={styles.badge}>
                                  <Text style={styles.badgeText}>
                                    {t('plan.approxGrams', {
                                      value: Math.round(Number(m.serving_size_g)),
                                    })}
                                  </Text>
                                </View>
                              ) : null}
                              {m.prep_time_min ? (
                                <View style={styles.badge}>
                                  <Text style={styles.badgeText}>
                                    {t('plan.prepMinutes', { value: m.prep_time_min })}
                                  </Text>
                                </View>
                              ) : null}
                            </View>

                            {ingredients.length > 0 && (
                              <View style={styles.ingredientsContainer}>
                                <Text style={styles.ingredientsHeader}>
                                  {t('plan.ingredientsHeader')}
                                </Text>
                                <View style={styles.ingredientsRow}>
                                  {ingredients.map((ing: string, ingIdx: number) => (
                                    <View key={ingIdx} style={styles.ingredientChip}>
                                      <Text style={styles.ingredientChipText}>{ing}</Text>
                                    </View>
                                  ))}
                                </View>
                              </View>
                            )}

                            {m.rationale ? (
                              <View style={styles.rationaleBox}>
                                <View style={styles.rationaleHeader}>
                                  <Ionicons name="sparkles" size={13} color={C.emerald} />
                                  <Text style={styles.rationaleTitle}>
                                    {t('plan.coachNoteTitle')}
                                  </Text>
                                </View>
                                <Text style={styles.rationaleText}>{m.rationale}</Text>
                              </View>
                            ) : null}

                            <View style={styles.customizeContainer}>
                              <View style={styles.customizeHeader}>
                                <Ionicons name="sparkles-outline" size={14} color={C.emerald} />
                                <Text style={styles.customizeTitle}>
                                  {t('plan.customizeTitle')}
                                </Text>
                              </View>
                              <Text style={styles.customizeSub}>
                                {t('plan.customizeSubPrefix')}
                                <Text style={{ fontWeight: '700', color: C.emeraldDeep }}>
                                  {t('plan.customizeSubHighlight')}
                                </Text>
                                {t('plan.customizeSubSuffix')}
                              </Text>

                              <View style={styles.customizeInputRow}>
                                <TextInput
                                  style={styles.customizeInput}
                                  placeholder={t('plan.customizePlaceholder')}
                                  placeholderTextColor="#94A3B8"
                                  value={customInputs[m.slot] || ''}
                                  onChangeText={(text) =>
                                    setCustomInputs((prev) => ({ ...prev, [m.slot]: text }))
                                  }
                                  editable={!isThisSlotUpdating}
                                  selectionColor={C.emerald}
                                />
                                <Pressable
                                  onPress={() => handleCustomizeMeal(m.slot)}
                                  disabled={isThisSlotUpdating || !hasCustomValue}
                                  style={[
                                    styles.customizeBtn,
                                    (!hasCustomValue || isThisSlotUpdating) &&
                                      styles.customizeBtnDisabled,
                                  ]}
                                >
                                  {isThisSlotUpdating ? (
                                    <ActivityIndicator size="small" color="#FFFFFF" />
                                  ) : (
                                    <View style={styles.customizeBtnInner}>
                                      <Ionicons name="sync" size={13} color="#FFFFFF" />
                                      <Text style={styles.customizeBtnText}>
                                        {t('plan.customizeBtn')}
                                      </Text>
                                    </View>
                                  )}
                                </Pressable>
                              </View>
                            </View>
                          </Surface>
                        </FadeInUp>
                      );
                    })}
                  </View>
                </>
              )}

              {tab === 'shopping' && (
                <View style={styles.sectionGap}>
                  <FadeInUp delay={100}>
                    <Surface
                      radius={24}
                      gradient={SURFACE_EMERALD}
                      border="#CDEFDD"
                      shadow={C.emerald}
                      contentStyle={styles.shoppingHeroContent}
                    >
                      <LinearGradient
                        colors={['#059669', '#10B981', '#A7F3D0']}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 0 }}
                        style={styles.topAccentStrip}
                      />

                      <View style={styles.shoppingHeroTop}>
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <View style={styles.heroTitleRow}>
                            <View style={styles.liveDotEmerald} />
                            <Text style={styles.shoppingHeroSub} numberOfLines={1}>
                              {t('plan.shoppingHeroSub')}
                            </Text>
                          </View>
                          <Text style={styles.shoppingHeroTitle} numberOfLines={1}>
                            {t('plan.shoppingHeroTitle')}
                          </Text>
                        </View>

                        <View style={{ flexDirection: 'row', gap: 8 }}>
                          <Pressable
                            onPress={handleShareShoppingList}
                            hitSlop={8}
                            style={styles.shoppingActionCircle}
                          >
                            <Ionicons name="share-outline" size={18} color={C.emeraldDeep} />
                          </Pressable>
                          {checkedCount > 0 && (
                            <Pressable
                              onPress={handleResetShoppingList}
                              hitSlop={8}
                              style={styles.shoppingActionCircle}
                            >
                              <Ionicons name="refresh-outline" size={18} color={C.textMeta} />
                            </Pressable>
                          )}
                        </View>
                      </View>

                      <View style={{ marginTop: 16 }}>
                        <View style={styles.shoppingProgressMeta}>
                          <Text style={styles.shoppingProgressLabel}>{t('plan.addedToCart')}</Text>
                          <Text style={styles.shoppingProgressValue}>
                            {checkedCount} / {totalCount} (%{progressPercent})
                          </Text>
                        </View>
                        <ProgressBar
                          percent={progressPercent}
                          height={8}
                          colors={GRAD_EMERALD}
                          minPercent={progressPercent > 0 ? 4 : 0}
                        />
                      </View>
                    </Surface>
                  </FadeInUp>

                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.categoryFilterRow}
                    style={styles.categoryScroll}
                  >
                    {Object.entries(categoryMeta).map(([key, meta]) => {
                      const isSelected = selectedCategory === key;
                      return (
                        <Pressable
                          key={key}
                          onPress={() => {
                            try {
                              Haptics.selectionAsync();
                            } catch (_) {}
                            setSelectedCategory(key);
                          }}
                          style={[
                            styles.categoryFilterPill,
                            isSelected && styles.categoryFilterPillActive,
                          ]}
                        >
                          <Ionicons
                            name={meta.icon}
                            size={13}
                            color={isSelected ? C.emeraldDeep : C.textMeta}
                          />
                          <Text
                            style={[
                              styles.categoryFilterText,
                              isSelected && styles.categoryFilterTextActive,
                            ]}
                          >
                            {meta.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </ScrollView>

                  <View style={{ gap: 10, marginTop: 6 }}>
                    {filteredShoppingList.map((item) => {
                      const isChecked = !!checkedItems[item.key];

                      return (
                        <Pressable
                          key={item.key}
                          onPress={() => toggleShoppingItem(item.key)}
                          style={({ pressed }) => [
                            styles.consolidatedItemCard,
                            isChecked && styles.consolidatedItemCardChecked,
                            pressed && { transform: [{ scale: 0.99 }], opacity: 0.88 },
                          ]}
                        >
                          <View style={styles.itemLeftRow}>
                            <View
                              style={[
                                styles.appleCircleCheckbox,
                                isChecked && styles.appleCircleCheckboxChecked,
                              ]}
                            >
                              {isChecked && <Ionicons name="checkmark" size={13} color="#FFFFFF" />}
                            </View>

                            <View style={styles.itemEmojiBox}>
                              <Text style={{ fontSize: 18 }}>{item.icon}</Text>
                            </View>

                            <View style={{ flex: 1, paddingRight: 6 }}>
                              <Text
                                style={[
                                  styles.consolidatedItemTitle,
                                  isChecked && styles.consolidatedItemTitleChecked,
                                ]}
                                numberOfLines={1}
                              >
                                {item.displayName}
                              </Text>

                              <View style={styles.mealUsageRow}>
                                {item.mealsArray.map((mName, mIdx) => (
                                  <View key={mIdx} style={styles.mealUsageBadge}>
                                    <Text style={styles.mealUsageBadgeText}>{mName}</Text>
                                  </View>
                                ))}
                              </View>
                            </View>
                          </View>

                          <View
                            style={[
                              styles.consolidatedAmountBadge,
                              isChecked && styles.consolidatedAmountBadgeChecked,
                            ]}
                          >
                            <Text
                              style={[
                                styles.consolidatedAmountValue,
                                isChecked && styles.consolidatedAmountValueChecked,
                              ]}
                            >
                              {item.totalAmount}
                            </Text>
                            <Text
                              style={[
                                styles.consolidatedAmountUnit,
                                isChecked && styles.consolidatedAmountUnitChecked,
                              ]}
                            >
                              {item.unit}
                            </Text>
                          </View>
                        </Pressable>
                      );
                    })}

                    {filteredShoppingList.length === 0 && (
                      <View style={{ paddingVertical: 36, alignItems: 'center' }}>
                        <Text style={styles.emptyCategoryText}>{t('plan.emptyCategory')}</Text>
                      </View>
                    )}
                  </View>
                </View>
              )}
            </ScrollView>
          </KeyboardAvoidingView>
        </Animated.View>
      </SafeAreaView>

      <PaywallModal
        visible={paywallVisible}
        onClose={() => setPaywallVisible(false)}
        onSuccess={handleUpgradeSuccess}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F6FAF8' },
  scrollView: { flex: 1 },
  sectionGap: { marginTop: 14 },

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

  centerBox: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24 },
  expiredCard: { padding: 24, alignItems: 'center' },
  errorTitle: { color: C.textPrimary, fontSize: 18, fontWeight: '800', textAlign: 'center' },
  planLoadError: { marginTop: 12, fontSize: 13, color: '#B91C1C', textAlign: 'center', fontWeight: '600' },
  errorSub: { color: C.textMeta, fontSize: 13, marginTop: 8, textAlign: 'center', lineHeight: 19 },
  expiredLockIcon: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: '#FEE2E2',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  proUpgradeFullBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    paddingHorizontal: 22,
    borderRadius: 16,
  },
  proUpgradeFullBtnText: { color: '#FFFFFF', fontSize: 14.5, fontWeight: '800' },

  trialContent: {
    padding: 13,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  trialLeft: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1, minWidth: 0 },
  trialIconBadge: {
    width: 32,
    height: 32,
    borderRadius: 11,
    backgroundColor: '#DCFCE7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  trialTitle: { fontSize: 12.5, fontWeight: '800', color: C.emeraldDeep },
  trialSub: { fontSize: 11, color: C.textSecondary, marginTop: 1, lineHeight: 15 },
  proUpgradeBtn: {
    backgroundColor: C.emerald,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
  },
  proUpgradeBtnText: { color: '#FFFFFF', fontSize: 11.5, fontWeight: '800' },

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
  heroNumber: {
    fontSize: 54,
    lineHeight: 60,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: -2,
    ...TABULAR,
  },
  heroCaption: { fontSize: 13.5, fontWeight: '600', color: '#FFFFFF', opacity: 0.88 },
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
  statSummaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 12,
  },
  heroSummaryText: {
    flex: 1,
    fontSize: 11.5,
    fontWeight: '600',
    color: '#FFFFFF',
    opacity: 0.9,
    ...TABULAR,
  },
  menuTotalChip: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.2)',
  },
  menuTotalText: { fontSize: 11, fontWeight: '800', color: '#FFFFFF', ...TABULAR },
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

  /* Hızlı giriş */
  instantContent: { padding: 16 },
  instantHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 },
  iconBadge: { width: 26, height: 26, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  instantTitle: { fontSize: 11, fontWeight: '800', color: C.emeraldDeep, letterSpacing: 0.8 },
  instantSub: { fontSize: 12.5, color: C.textSecondary, lineHeight: 18, marginBottom: 12 },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#F8FBFA',
    borderWidth: 1.5,
    borderColor: C.hairline,
    borderRadius: 20,
    paddingLeft: 14,
    paddingRight: 7,
    paddingVertical: 6,
  },
  instantInput: {
    flex: 1,
    minWidth: 0,
    fontSize: 14,
    fontWeight: '500',
    color: C.textStrong,
    paddingVertical: Platform.OS === 'ios' ? 7 : 4,
  },
  sendBtn: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },

  sectionHeading: {
    fontSize: 17,
    fontWeight: '800',
    color: C.textPrimary,
    letterSpacing: -0.3,
  },

  /* Öğün kartları */
  mealCardContent: { padding: 18, paddingTop: 21 },
  topAccentStrip: { position: 'absolute', top: 0, left: 0, right: 0, height: 3 },
  mealCardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 12,
  },
  slotBadgeRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1, minWidth: 0 },
  slotTitle: { fontSize: 11.5, fontWeight: '800', color: C.emeraldDeep, letterSpacing: 0.8 },
  timePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  timePillText: { fontSize: 11, fontWeight: '700', color: C.emeraldDeep, ...TABULAR },
  mealName: {
    fontSize: 17.5,
    fontWeight: '800',
    color: C.textPrimary,
    lineHeight: 23,
    letterSpacing: -0.3,
  },
  mealDescription: { fontSize: 13, color: C.textSecondary, lineHeight: 19, marginTop: 6 },
  macroPillsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 12 },
  badge: {
    backgroundColor: '#F3F6F5',
    borderWidth: 1,
    borderColor: '#E5EAE8',
    paddingHorizontal: 9,
    paddingVertical: 4.5,
    borderRadius: 10,
  },
  badgeText: { fontSize: 11, fontWeight: '700', color: C.textBody, ...TABULAR },
  badgeCal: { backgroundColor: '#ECFDF5', borderColor: '#A7F3D0' },
  badgeCalText: { fontSize: 11, fontWeight: '800', color: C.emeraldDeep, ...TABULAR },

  ingredientsContainer: {
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#EEF3F0',
  },
  ingredientsHeader: {
    fontSize: 10,
    fontWeight: '800',
    color: C.textMeta,
    letterSpacing: 0.8,
    marginBottom: 8,
  },
  ingredientsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  ingredientChip: {
    backgroundColor: '#F6FAF8',
    borderWidth: 1,
    borderColor: '#E5EAE8',
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 9,
  },
  ingredientChipText: { fontSize: 11.5, color: C.textBody, fontWeight: '600' },

  rationaleBox: {
    marginTop: 14,
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: '#BBF7D0',
    borderLeftWidth: 3,
    borderLeftColor: C.emerald,
    borderRadius: 14,
    padding: 12,
  },
  rationaleHeader: { flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 4 },
  rationaleTitle: { fontSize: 11, fontWeight: '800', color: C.emeraldDeep, letterSpacing: 0.4 },
  rationaleText: { fontSize: 12.5, color: '#166534', lineHeight: 18, fontWeight: '500' },

  customizeContainer: {
    marginTop: 16,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: '#EEF3F0',
    backgroundColor: '#F8FBFA',
    marginHorizontal: -18,
    marginBottom: -18,
    paddingHorizontal: 18,
    paddingBottom: 18,
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
  },
  customizeHeader: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 },
  customizeTitle: { fontSize: 12.5, fontWeight: '800', color: C.emeraldDeep },
  customizeSub: { fontSize: 11.5, color: C.textMeta, lineHeight: 16.5, marginBottom: 10 },
  customizeInputRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  customizeInput: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: C.hairline,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: Platform.OS === 'ios' ? 9 : 7,
    fontSize: 12.5,
    color: C.textStrong,
  },
  customizeBtn: {
    backgroundColor: C.emerald,
    paddingHorizontal: 14,
    paddingVertical: Platform.OS === 'ios' ? 10 : 8,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  customizeBtnDisabled: { backgroundColor: '#CBD5E1' },
  customizeBtnInner: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  customizeBtnText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },

  /* Alışveriş sekmesi */
  shoppingHeroContent: { padding: 18, paddingTop: 21 },
  shoppingHeroTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
  },
  liveDotEmerald: { width: 7, height: 7, borderRadius: 3.5, backgroundColor: C.emeraldLight },
  shoppingHeroSub: {
    fontSize: 10.5,
    fontWeight: '800',
    color: C.emeraldDeep,
    letterSpacing: 0.8,
  },
  shoppingHeroTitle: {
    fontSize: 20,
    fontWeight: '900',
    color: C.textPrimary,
    letterSpacing: -0.4,
    marginTop: 3,
  },
  shoppingActionCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  shoppingProgressMeta: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  shoppingProgressLabel: { fontSize: 12, fontWeight: '600', color: C.textSecondary },
  shoppingProgressValue: { fontSize: 13, fontWeight: '800', color: C.emeraldDeep, ...TABULAR },

  categoryScroll: { marginHorizontal: -20, marginTop: 12 },
  categoryFilterRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 20, paddingVertical: 4 },
  categoryFilterPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: C.hairline,
  },
  categoryFilterPillActive: {
    backgroundColor: '#ECFDF5',
    borderColor: C.emeraldLight,
  },
  categoryFilterText: { fontSize: 12, fontWeight: '600', color: C.textMeta },
  categoryFilterTextActive: { color: C.emeraldDeep, fontWeight: '800' },

  consolidatedItemCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: C.hairline,
    shadowColor: C.textPrimary,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.04,
    shadowRadius: 14,
    elevation: 2,
  },
  consolidatedItemCardChecked: {
    backgroundColor: '#F8FBFA',
    borderColor: '#E5EAE8',
    opacity: 0.58,
  },
  itemLeftRow: { flexDirection: 'row', alignItems: 'center', gap: 11, flex: 1, minWidth: 0 },
  appleCircleCheckbox: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: '#CBD5E1',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  appleCircleCheckboxChecked: { backgroundColor: C.emerald, borderColor: C.emerald },
  itemEmojiBox: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: '#F6FAF8',
    borderWidth: 1,
    borderColor: '#E5EAE8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  consolidatedItemTitle: { fontSize: 14.5, fontWeight: '700', color: C.textPrimary },
  consolidatedItemTitleChecked: { textDecorationLine: 'line-through', color: '#94A3B8' },
  mealUsageRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: 4 },
  mealUsageBadge: {
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#D1FAE5',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 7,
  },
  mealUsageBadgeText: { fontSize: 10, fontWeight: '700', color: C.emeraldDeep },
  consolidatedAmountBadge: {
    alignItems: 'flex-end',
    backgroundColor: '#F6FAF8',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: '#CDEFDD',
    minWidth: 74,
  },
  consolidatedAmountBadgeChecked: { backgroundColor: '#F1F5F4', borderColor: '#E5EAE8' },
  consolidatedAmountValue: { fontSize: 14, fontWeight: '900', color: C.emeraldDeep, ...TABULAR },
  consolidatedAmountValueChecked: { color: '#94A3B8' },
  consolidatedAmountUnit: { fontSize: 10.5, fontWeight: '700', color: C.textMeta, marginTop: -1 },
  consolidatedAmountUnitChecked: { color: '#94A3B8' },
  emptyCategoryText: { color: C.textMeta, fontSize: 13, fontWeight: '600' },
});

export default PlanScreen;
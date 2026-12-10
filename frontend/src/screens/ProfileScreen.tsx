// frontend/src/screens/ProfileScreen.tsx
import React, { useCallback, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  Modal,
  TextInput,
  ActivityIndicator,
  Pressable,
  Platform,
  KeyboardAvoidingView,
  Linking,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import * as Haptics from 'expo-haptics';
import { useTranslation } from 'react-i18next';

import { useUserStore, resolveSubscriptionTier } from '../store/userStore';
import { api } from '../api/client';
import i18n, { AppLanguage, changeAppLanguage } from '../i18n';
import { PaywallModal } from '../components/PaywallModal';
import { AiConsentModal } from '../components/AiConsentModal';
import { HEALTH_DISCLAIMER, LEGAL_URLS } from '../constants/legal';
import {
  openManageSubscriptions,
  presentOfferCodeSheet,
  restorePurchases,
  syncSubscriptionWithBackend,
} from '../services/subscription';

const PROFILE_TR = {
  profile: {
    eyebrow: 'KİŞİSEL PROFİL',
    screenTitle: 'Hesap & Durum',
    proMember: 'PRO ÜYE',
    activeAccount: 'AKTİF HESAP',
    defaultName: 'Kullanıcı',
    goalLabel: 'Hedef',
    adminTag: 'YÖNETİCİ',
    heightLabel: 'BOY',
    currentWeightLabel: 'GÜNCEL KİLO',
    dynamicAgeLabel: 'DİNAMİK YAŞ',
    ageUnit: 'yaş',
    aiSyncTitle: 'DietCo Canlı Kilo Takibi',
    liveActive: 'Aktif',
    aiSyncBodyBefore: 'Kilonu güncellemek için forma gerek yok. AI Koç sekmesine ',
    aiSyncQuote1: '"2 kilo verdim"',
    aiSyncOr: ' veya ',
    aiSyncQuote2: '"55 kiloya düştüm"',
    aiSyncBodyAfter: ' yazman yeterlidir.',
    aiSyncFooter: 'Yeni kilonuz veritabanına otomatik işlenir, hedefleriniz revize edilir.',
    measurementsSection: 'VÜCUT ÖLÇÜLERİ VE AKTİVİTE',
    editBtn: 'Düzenle',
    waistLabel: 'Bel',
    armLabel: 'Kol',
    shoulderLabel: 'Omuz',
    rightLegLabel: 'Sağ Bacak',
    leftLegLabel: 'Sol Bacak',
    weeklyWorkoutLabel: 'Haftalık Spor',
    daysUnit: '{{count}} gün',
    plusMember: 'PLUS ÜYE',
    subscriptionSection: 'ABONELİK',
    upgradeTitle: 'Plus veya Pro’ya Geç',
    upgradeSub: 'Günde 15 veya 30 AI Koç sohbeti',
    manageSubTitle: 'Aboneliği Yönet',
    manageSubSub: 'App Store üzerinden değiştir veya iptal et',
    restoreTitle: 'Satın Alımları Geri Yükle',
    restoreSub: 'Aynı Apple Kimliğiyle alınan aboneliği etkinleştir',
    restoredTitle: 'Geri Yüklendi',
    restoredDesc: 'Aboneliğin doğrulandı: {{tier}}',
    restoreNone: 'Bu Apple Kimliğine ait aktif abonelik bulunamadı.',
    couponTitle: 'Teklif Kodunu Kullan',
    couponSub: 'App Store kampanya kodunu Apple ekranında gir',
    privacySection: 'GİZLİLİK VE YASAL',
    aiConsentTitle: 'Yapay Zekâ Veri Paylaşımı',
    aiConsentOn: 'Açık · Verilerin Google Gemini ile işlenir',
    aiConsentOff: 'Kapalı · AI Koç ve AI planlar devre dışı',
    aiWithdrawTitle: 'İzni Geri Çek',
    aiWithdrawDesc: 'AI Koç, AI öğün planı ve raporlar kapanacak. Emin misin?',
    aiWithdrawBtn: 'Geri Çek',
    privacyTitle: 'Gizlilik Politikası',
    termsTitle: 'Kullanım Koşulları (EULA)',
    disclaimerTitle: 'Sağlık Uyarısı',
    feedbackTitle: 'Geri Bildirim & Destek',
    feedbackSub: 'Aklınıza takılan soruları bize doğrudan iletin',
    adminPanelTag: 'YÖNETİCİ PANELİ',
    adminStatsTitle: 'Kupon & Satın Alım İstatistikleri',
    adminStatsSub: 'Oluşturduğun kuponlarla kaç kişinin PRO üyeliğe geçtiğini gör.',
    adminEmpty: 'Tanımlı kupon bulunmuyor.',
    adminDaysPro: '{{days}} Günlük PRO',
    adminUnlimited: 'Sınırsız',
    adminMaxUses: 'Maks: {{max}} Kişi',
    adminPurchaseLabel: 'Satın Alım / Kişi',
    logoutBtn: 'Oturumu Kapat',
    deleteAccountBtn: 'Hesabımı ve Tüm Verilerimi Kalıcı Olarak Sil',
    versionFooter: 'DietCo AI Engine • Sürüm 1.0.4',
    editModalTitle: 'Vücut Ölçülerini Güncelle',
    waistInput: 'Bel (cm)',
    armInput: 'Kol (cm)',
    shoulderInput: 'Omuz (cm)',
    weeklyWorkoutInput: 'Haftalık Spor',
    saveBtn: 'Kaydet',
    savedAlertTitle: 'Harika! 🎉',
    savedAlertDesc: 'Vücut ölçülerin güncellendi.',
    errorTitle: 'Hata',
    saveErrorDesc: 'Ölçüler kaydedilemedi.',
    couponModalTitle: 'Promosyon Kodu Kullan',
    couponModalSub: 'Kupon kodunuzu girerek PRO üyeliği aktif edin.',
    couponPlaceholder: 'Örn: DIETCOPRO',
    applyCouponBtn: "Uygula ve PRO'ya Geç",
    warnTitle: 'Uyarı',
    couponEmptyWarn: 'Lütfen geçerli bir kupon kodu giriniz.',
    congratsTitle: 'Tebrikler! 🎉',
    couponSuccessDefault: 'DietCo PRO üyeliğiniz aktif edildi!',
    invalidCouponTitle: 'Geçersiz Kupon',
    invalidCouponDesc: 'Kupon uygulanamadı.',
    feedbackModalTitle: 'Destek & İletişim',
    subjectPlaceholder: 'Konu',
    messagePlaceholder: 'Mesajınız...',
    sendBtn: 'Gönder',
    missingInfoTitle: 'Eksik Bilgi',
    feedbackMissingDesc: 'Lütfen konu ve açıklama giriniz.',
    feedbackSentTitle: 'Geri Bildirim Alındı! 🚀',
    feedbackSentDesc: 'Mesajınız ekibimize iletildi.',
    feedbackErrorDesc: 'Mesaj iletilemedi.',
    logoutTitle: 'Çıkış Yap',
    logoutDesc: 'Hesabınızdan çıkış yapmak istediğinize emin misiniz?',
    cancelBtn: 'Vazgeç',
    deleteTitle: 'Hesabını ve Verilerini Sil',
    deleteDesc: 'Hesabın, öğün kayıtların, sohbetlerin ve tüm kişisel verilerin kalıcı olarak silinecek. Bu işlem geri alınamaz.\n\nAktif bir Plus/Pro aboneliğin varsa ücretlendirme Apple tarafından devam eder; iptal için "Aboneliği Yönet" bölümünü kullan.',
    confirmDeleteBtn: 'Kalıcı Olarak Sil',
    deletedTitle: 'Hesap Silindi',
    deletedDesc: 'Hesabınız başarıyla silindi.',
    genericErrorDesc: 'Hata oluştu',
    goals: {
      fat_loss: 'Kilo Verme',
      weight_loss: 'Kilo Verme',
      muscle_gain: 'Kas Kazanımı',
      weight_gain: 'Kilo Alma',
      maintain: 'Formu Koruma',
      maintenance: 'Formu Koruma',
      recomp: 'Vücut Rekompozisyonu',
    },
  },
};

const PROFILE_EN = {
  profile: {
    eyebrow: 'PERSONAL PROFILE',
    screenTitle: 'Account & Status',
    proMember: 'PRO MEMBER',
    plusMember: 'PLUS MEMBER',
    activeAccount: 'ACTIVE ACCOUNT',
    subscriptionSection: 'SUBSCRIPTION',
    upgradeTitle: 'Upgrade to Plus or Pro',
    upgradeSub: '15 or 30 AI Coach chats per day',
    manageSubTitle: 'Manage Subscription',
    manageSubSub: 'Change or cancel in the App Store',
    restoreTitle: 'Restore Purchases',
    restoreSub: 'Activate a subscription bought with this Apple ID',
    restoredTitle: 'Restored',
    restoredDesc: 'Subscription verified: {{tier}}',
    restoreNone: 'No active subscription was found for this Apple ID.',
    privacySection: 'PRIVACY & LEGAL',
    aiConsentTitle: 'AI Data Sharing',
    aiConsentOn: 'On · Your data is processed by Google Gemini',
    aiConsentOff: 'Off · AI Coach and AI plans are disabled',
    aiWithdrawTitle: 'Withdraw Permission',
    aiWithdrawDesc: 'AI Coach, AI meal plans and reports will be turned off. Are you sure?',
    aiWithdrawBtn: 'Withdraw',
    privacyTitle: 'Privacy Policy',
    termsTitle: 'Terms of Use (EULA)',
    disclaimerTitle: 'Health Disclaimer',
    defaultName: 'User',
    goalLabel: 'Goal',
    adminTag: 'ADMIN',
    heightLabel: 'HEIGHT',
    currentWeightLabel: 'CURRENT WEIGHT',
    dynamicAgeLabel: 'DYNAMIC AGE',
    ageUnit: 'yrs',
    aiSyncTitle: 'DietCo Live Weight Tracking',
    liveActive: 'Active',
    aiSyncBodyBefore: 'No forms needed to update your weight. Simply type ',
    aiSyncQuote1: '"I lost 2 kg"',
    aiSyncOr: ' or ',
    aiSyncQuote2: '"I am down to 55 kg"',
    aiSyncBodyAfter: ' in the AI Coach tab.',
    aiSyncFooter: 'Your new weight is automatically saved and your targets are recalibrated.',
    measurementsSection: 'BODY MEASUREMENTS & ACTIVITY',
    editBtn: 'Edit',
    waistLabel: 'Waist',
    armLabel: 'Arm',
    shoulderLabel: 'Shoulders',
    rightLegLabel: 'Right Thigh',
    leftLegLabel: 'Left Thigh',
    weeklyWorkoutLabel: 'Weekly Workouts',
    daysUnit: '{{count}} days',
    couponTitle: 'Redeem Offer Code',
    couponSub: 'Enter an App Store promo code on Apple’s screen',
    feedbackTitle: 'Feedback & Support',
    feedbackSub: 'Send your questions or suggestions directly to our team',
    adminPanelTag: 'ADMIN PANEL',
    adminStatsTitle: 'Coupon & Conversion Stats',
    adminStatsSub: 'See how many users upgraded to PRO using your promo codes.',
    adminEmpty: 'No promo codes found.',
    adminDaysPro: '{{days}}-Day PRO',
    adminUnlimited: 'Unlimited',
    adminMaxUses: 'Max: {{max}} Users',
    adminPurchaseLabel: 'Redemptions',
    logoutBtn: 'Log Out',
    deleteAccountBtn: 'Permanently Delete My Account & Data',
    versionFooter: 'DietCo AI Engine • Version 1.0.4',
    editModalTitle: 'Update Body Measurements',
    waistInput: 'Waist (cm)',
    armInput: 'Arm (cm)',
    shoulderInput: 'Shoulders (cm)',
    weeklyWorkoutInput: 'Workouts / Week',
    saveBtn: 'Save',
    savedAlertTitle: 'Awesome! 🎉',
    savedAlertDesc: 'Your body measurements have been updated.',
    errorTitle: 'Error',
    saveErrorDesc: 'Could not save measurements.',
    couponModalTitle: 'Redeem Promo Code',
    couponModalSub: 'Enter your coupon code to activate PRO membership.',
    couponPlaceholder: 'e.g. DIETCOPRO',
    applyCouponBtn: 'Apply & Unlock PRO',
    warnTitle: 'Notice',
    couponEmptyWarn: 'Please enter a valid coupon code.',
    congratsTitle: 'Congratulations! 🎉',
    couponSuccessDefault: 'Your DietCo PRO membership is now active!',
    invalidCouponTitle: 'Invalid Coupon',
    invalidCouponDesc: 'Could not redeem coupon.',
    feedbackModalTitle: 'Support & Contact',
    subjectPlaceholder: 'Subject',
    messagePlaceholder: 'Your message...',
    sendBtn: 'Send',
    missingInfoTitle: 'Missing Information',
    feedbackMissingDesc: 'Please enter both a subject and a message.',
    feedbackSentTitle: 'Feedback Received! 🚀',
    feedbackSentDesc: 'Your message has been sent to our team.',
    feedbackErrorDesc: 'Could not send message.',
    logoutTitle: 'Log Out',
    logoutDesc: 'Are you sure you want to log out of your account?',
    cancelBtn: 'Cancel',
    deleteTitle: 'Delete Account & Data',
    deleteDesc: 'Your account, food logs, chats and all personal data will be permanently deleted. This cannot be undone.\n\nIf you have an active Plus/Pro subscription, Apple will keep billing until you cancel it under "Manage Subscription".',
    confirmDeleteBtn: 'Delete Permanently',
    deletedTitle: 'Account Deleted',
    deletedDesc: 'Your account has been permanently deleted.',
    genericErrorDesc: 'An error occurred',
    goals: {
      fat_loss: 'Fat Loss',
      weight_loss: 'Weight Loss',
      muscle_gain: 'Muscle Gain',
      weight_gain: 'Weight Gain',
      maintain: 'Maintain Form',
      maintenance: 'Maintain Form',
      recomp: 'Body Recomp',
    },
  },
};

try {
  i18n.addResourceBundle('tr', 'translation', PROFILE_TR, true, true);
  i18n.addResourceBundle('en', 'translation', PROFILE_EN, true, true);
} catch (_) {}

const calculateDynamicAge = (birthDateString?: string, fallbackAge?: number): number => {
  if (!birthDateString) return fallbackAge || 20;
  const birth = new Date(birthDateString);
  if (isNaN(birth.getTime())) return fallbackAge || 20;

  const today = new Date();
  let age = today.getFullYear() - birth.getFullYear();
  const monthDiff = today.getMonth() - birth.getMonth();

  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birth.getDate())) {
    age--;
  }
  return age > 0 ? age : fallbackAge || 20;
};

export const ProfileScreen = () => {
  const { t, i18n: i18nInstance } = useTranslation();
  const currentLang: AppLanguage = i18nInstance.language?.startsWith('en') ? 'en' : 'tr';

  const user = useUserStore((state: any) => state.user);
  const setUser = useUserStore((state: any) => state.setUser);
  const clearUser = useUserStore((state: any) => state.clearUser);
  const deleteAccount = useUserStore((state: any) => state.deleteAccount);

  const currentUserId = Number(user?.id);

  const [dbUser, setDbUser] = useState<any>(user || null);

  const [paywallVisible, setPaywallVisible] = useState(false);
  const [consentVisible, setConsentVisible] = useState(false);
  const [restoring, setRestoring] = useState(false);

  const [adminCoupons, setAdminCoupons] = useState<any[]>([]);
  const [loadingAdminStats, setLoadingAdminStats] = useState(false);

  const activeUser = dbUser || user || {};

  const isActualAdmin =
    Number(activeUser?.is_admin) === 1 ||
    Number(user?.is_admin) === 1 ||
    activeUser?.is_admin === true ||
    user?.is_admin === true;

  const handleLanguageChange = async (lang: AppLanguage) => {
    if (lang === currentLang) return;
    try {
      Haptics.selectionAsync();
    } catch (_) {}
    await changeAppLanguage(lang);
  };

  const fetchLiveProfile = useCallback(async () => {
    if (!currentUserId) return;

    try {
      const res = await api.get(`/api/dashboard?userId=${currentUserId}`);
      const freshUserData = res.data?.user || res.data;
      if (freshUserData) {
        setDbUser(freshUserData);
        if (typeof setUser === 'function') setUser(freshUserData);
      }
    } catch (e) {
      console.log('Profil verisi çekme hatası:', e);
    }
  }, [currentUserId, setUser]);

  const fetchAdminStats = useCallback(async () => {
    if (!currentUserId || !isActualAdmin) {
      setAdminCoupons([]);
      return;
    }

    try {
      setLoadingAdminStats(true);
      const res = await api.get(`/api/coupon/admin/stats?userId=${currentUserId}`);
      if (res.data?.success) {
        setAdminCoupons(res.data.coupons || []);
      }
    } catch (e: any) {
      console.log('Admin istatistikleri çekilemedi:', e?.message);
    } finally {
      setLoadingAdminStats(false);
    }
  }, [currentUserId, isActualAdmin]);

  useFocusEffect(
    useCallback(() => {
      fetchLiveProfile();
      if (isActualAdmin) {
        fetchAdminStats();
      } else {
        setAdminCoupons([]);
      }
    }, [fetchLiveProfile, fetchAdminStats, isActualAdmin])
  );

  const currentAge = calculateDynamicAge(activeUser?.birth_date, activeUser?.age);

  const rawWeight = activeUser?.weight_kg ?? activeUser?.weight ?? user?.weight_kg ?? user?.weight;
  const currentWeight = rawWeight !== undefined && rawWeight !== null ? parseFloat(rawWeight) : 60.0;

  const rawHeight = activeUser?.height_cm ?? activeUser?.height ?? user?.height_cm ?? user?.height;
  const currentHeight = rawHeight !== undefined && rawHeight !== null ? parseFloat(rawHeight) : 180.0;

  const goalKey = String(activeUser?.goal || 'weight_gain');
  const translatedGoal = t(`profile.goals.${goalKey}`, {
    defaultValue: t('profile.goals.weight_gain'),
  });

  // Vücut Ölçüleri Modalı
  const [modalVisible, setModalVisible] = useState(false);
  const [saving, setSaving] = useState(false);
  const [waist, setWaist] = useState('');
  const [arm, setArm] = useState('');
  const [shoulder, setShoulder] = useState('');
  const [rightLeg, setRightLeg] = useState('');
  const [leftLeg, setLeftLeg] = useState('');
  const [workoutDays, setWorkoutDays] = useState('0');

  // Geri Bildirim Modalı
  const [feedbackModalVisible, setFeedbackModalVisible] = useState(false);
  const [sendingFeedback, setSendingFeedback] = useState(false);
  const [feedbackSubject, setFeedbackSubject] = useState('');
  const [feedbackMessage, setFeedbackMessage] = useState('');

  const handleOpenEditModal = () => {
    try {
      Haptics.selectionAsync();
    } catch (_) {}

    setWaist(activeUser?.waist_cm ? String(activeUser.waist_cm) : '');
    setArm(activeUser?.arm_cm ? String(activeUser.arm_cm) : '');
    setShoulder(activeUser?.shoulder_cm ? String(activeUser.shoulder_cm) : '');
    setRightLeg(activeUser?.right_leg_cm ? String(activeUser.right_leg_cm) : '');
    setLeftLeg(activeUser?.left_leg_cm ? String(activeUser.left_leg_cm) : '');
    setWorkoutDays(
      activeUser?.workout_days_per_week !== undefined && activeUser?.workout_days_per_week !== null
        ? String(activeUser.workout_days_per_week)
        : '0'
    );
    setModalVisible(true);
  };

  const handleSaveMeasurements = async () => {
    setSaving(true);
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    } catch (_) {}

    try {
      const res = await api.put('/api/auth/measurements', {
        userId: activeUser?.id || currentUserId,
        waist_cm: waist,
        arm_cm: arm,
        shoulder_cm: shoulder,
        right_leg_cm: rightLeg,
        left_leg_cm: leftLeg,
        workout_days_per_week: workoutDays,
      });

      if (res.data?.user) {
        setDbUser(res.data.user);
        if (typeof setUser === 'function') setUser(res.data.user);
      }

      setModalVisible(false);
      try {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      } catch (_) {}
      Alert.alert(t('profile.savedAlertTitle'), t('profile.savedAlertDesc'));
    } catch (e: any) {
      Alert.alert(t('profile.errorTitle'), t('profile.saveErrorDesc'));
    } finally {
      setSaving(false);
    }
  };

  const userTier = resolveSubscriptionTier(activeUser);

  const handleRestore = async () => {
    setRestoring(true);
    try {
      await restorePurchases();
      const result = await syncSubscriptionWithBackend();
      if (result.user) {
        setDbUser((prev: any) => ({ ...(prev || {}), ...result.user }));
        if (typeof setUser === 'function') await setUser(result.user);
      }
      if (result.tier === 'plus' || result.tier === 'pro') {
        Alert.alert(t('profile.restoredTitle'), t('profile.restoredDesc', { tier: result.tier === 'plus' ? 'DietCo Plus' : 'DietCo Pro' }));
      } else {
        Alert.alert(t('profile.restoreTitle'), t('profile.restoreNone'));
      }
    } catch (e: any) {
      Alert.alert(t('profile.errorTitle'), e?.message || t('profile.genericErrorDesc'));
    } finally {
      setRestoring(false);
    }
  };

  const handleOfferCode = async () => {
    const opened = await presentOfferCodeSheet();
    if (opened) {
      setTimeout(async () => {
        const result = await syncSubscriptionWithBackend();
        if (result.user && typeof setUser === 'function') await setUser(result.user);
        fetchLiveProfile();
      }, 4000);
    }
  };

  const handleAiConsentPress = () => {
    if (!activeUser?.ai_consent_at) {
      setConsentVisible(true);
      return;
    }
    Alert.alert(t('profile.aiWithdrawTitle'), t('profile.aiWithdrawDesc'), [
      { text: t('profile.cancelBtn'), style: 'cancel' },
      {
        text: t('profile.aiWithdrawBtn'),
        style: 'destructive',
        onPress: async () => {
          try {
            const res = await api.post('/api/auth/ai-consent', { granted: false });
            if (res.data?.user) {
              setDbUser((prev: any) => ({ ...(prev || {}), ...res.data.user }));
              if (typeof setUser === 'function') await setUser(res.data.user);
            }
          } catch (e: any) {
            Alert.alert(t('profile.errorTitle'), e?.message || t('profile.genericErrorDesc'));
          }
        },
      },
    ]);
  };

  const handleSendFeedback = async () => {
    if (!feedbackSubject.trim() || !feedbackMessage.trim()) {
      Alert.alert(t('profile.missingInfoTitle'), t('profile.feedbackMissingDesc'));
      return;
    }

    setSendingFeedback(true);
    try {
      await api.post('/api/auth/send-feedback', {
        userId: activeUser?.id || currentUserId,
        name: activeUser?.name || t('profile.defaultName'),
        email: activeUser?.email || '',
        subject: feedbackSubject.trim(),
        message: feedbackMessage.trim(),
        language: currentLang,
      });

      setFeedbackModalVisible(false);
      setFeedbackSubject('');
      setFeedbackMessage('');
      Alert.alert(t('profile.feedbackSentTitle'), t('profile.feedbackSentDesc'));
    } catch (err: any) {
      Alert.alert(t('profile.errorTitle'), t('profile.feedbackErrorDesc'));
    } finally {
      setSendingFeedback(false);
    }
  };

  const handleLogout = () => {
    Alert.alert(t('profile.logoutTitle'), t('profile.logoutDesc'), [
      { text: t('profile.cancelBtn'), style: 'cancel' },
      { text: t('profile.logoutBtn'), style: 'destructive', onPress: () => clearUser() },
    ]);
  };

  const handleDeleteAccount = () => {
    Alert.alert(t('profile.deleteTitle'), t('profile.deleteDesc'), [
      { text: t('profile.cancelBtn'), style: 'cancel' },
      {
        text: t('profile.confirmDeleteBtn'),
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteAccount();
            Alert.alert(t('profile.deletedTitle'), t('profile.deletedDesc'));
          } catch (e: any) {
            Alert.alert(t('profile.errorTitle'), e?.message || t('profile.genericErrorDesc'));
          }
        },
      },
    ]);
  };

  const userInitial = activeUser?.name ? activeUser.name.trim().charAt(0).toUpperCase() : 'U';

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <View>
            <Text style={styles.subHeader}>{t('profile.eyebrow')}</Text>
            <Text style={styles.title}>{t('profile.screenTitle')}</Text>
          </View>
          <View style={styles.headerRight}>
            <View style={styles.langPill}>
              {(
                [
                  { code: 'tr', label: 'TR' },
                  { code: 'en', label: 'EN' },
                ] as const
              ).map((item) => {
                const active = currentLang === item.code;
                return (
                  <TouchableOpacity
                    key={item.code}
                    onPress={() => handleLanguageChange(item.code)}
                    style={[styles.langBtn, active && styles.langBtnActive]}
                    activeOpacity={0.8}
                  >
                    <Text style={[styles.langBtnText, active && styles.langBtnTextActive]}>
                      {item.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            <View style={styles.memberBadge}>
              <Ionicons name="shield-checkmark" size={14} color="#059669" />
              <Text style={styles.memberBadgeText}>
                {userTier === 'pro' ? t('profile.proMember') : userTier === 'plus' ? t('profile.plusMember') : t('profile.activeAccount')}
              </Text>
            </View>
          </View>
        </View>

        {/* Profil Hero Kartı */}
        <View style={styles.profileHeroCard}>
          <View style={styles.avatarContainer}>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>{userInitial}</Text>
            </View>
            <View style={styles.onlineRing} />
          </View>

          <View style={styles.profileDetails}>
            <Text style={styles.userName}>{activeUser?.name || t('profile.defaultName')}</Text>
            <Text style={styles.userEmail}>{activeUser?.email || 'user@dietco.app'}</Text>

            <View style={styles.heroPillRow}>
              <View style={styles.goalPill}>
                <Ionicons name="flame" size={12} color="#059669" />
                <Text style={styles.goalPillText}>{translatedGoal}</Text>
              </View>
              {isActualAdmin && (
                <View style={styles.adminPill}>
                  <Ionicons name="shield" size={12} color="#FFFFFF" />
                  <Text style={styles.adminPillText}>{t('profile.adminTag')}</Text>
                </View>
              )}
            </View>
          </View>
        </View>

        {/* Canlı İstatistik Kutuları */}
        <View style={styles.statsContainer}>
          <View style={styles.statBox}>
            <Text style={styles.statLabel}>{t('profile.heightLabel')}</Text>
            <Text style={styles.statNumber}>
              {currentHeight.toFixed(0)} <Text style={styles.statSub}>cm</Text>
            </Text>
          </View>

          <View style={[styles.statBox, styles.statBoxPrimary]}>
            <Text style={[styles.statLabel, { color: '#059669' }]}>
              {t('profile.currentWeightLabel')}
            </Text>
            <Text style={[styles.statNumber, { color: '#064E3B' }]}>
              {currentWeight.toFixed(1)} <Text style={[styles.statSub, { color: '#059669' }]}>kg</Text>
            </Text>
          </View>

          <View style={styles.statBox}>
            <Text style={styles.statLabel}>{t('profile.dynamicAgeLabel')}</Text>
            <Text style={styles.statNumber}>
              {currentAge} <Text style={styles.statSub}>{t('profile.ageUnit')}</Text>
            </Text>
          </View>
        </View>

        {/* AI Canlı Kilo Bilgilendirme */}
        <View style={styles.aiSyncCard}>
          <View style={styles.aiSyncHeader}>
            <View style={styles.aiSyncTitleBox}>
              <View style={styles.sparkleCircle}>
                <Ionicons name="sparkles" size={16} color="#059669" />
              </View>
              <Text style={styles.aiSyncTitle}>{t('profile.aiSyncTitle')}</Text>
            </View>
            <View style={styles.liveIndicator}>
              <View style={styles.liveDot} />
              <Text style={styles.liveText}>{t('profile.liveActive')}</Text>
            </View>
          </View>

          <Text style={styles.aiSyncBody}>
            {t('profile.aiSyncBodyBefore')}
            <Text style={styles.boldCallout}>{t('profile.aiSyncQuote1')}</Text>
            {t('profile.aiSyncOr')}
            <Text style={styles.boldCallout}>{t('profile.aiSyncQuote2')}</Text>
            {t('profile.aiSyncBodyAfter')}
          </Text>

          <View style={styles.aiSyncFooter}>
            <Ionicons name="git-compare-outline" size={15} color="#047857" />
            <Text style={styles.aiSyncFooterText}>{t('profile.aiSyncFooter')}</Text>
          </View>
        </View>

        {/* VÜCUT ÖLÇÜLERİ VE AKTİVİTE */}
        <View style={styles.sectionHeaderRow}>
          <Text style={styles.sectionHeader}>{t('profile.measurementsSection')}</Text>
          <TouchableOpacity onPress={handleOpenEditModal} style={styles.editButton} activeOpacity={0.7}>
            <Ionicons name="pencil" size={12} color="#059669" />
            <Text style={styles.editButtonText}>{t('profile.editBtn')}</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.cardGroup}>
          <View style={styles.gridRow}>
            <View style={styles.gridCell}>
              <Text style={styles.gridCellLabel}>{t('profile.waistLabel')}</Text>
              <Text style={styles.gridCellValue}>
                {activeUser?.waist_cm ? `${activeUser.waist_cm} cm` : '—'}
              </Text>
            </View>
            <View style={styles.gridCell}>
              <Text style={styles.gridCellLabel}>{t('profile.armLabel')}</Text>
              <Text style={styles.gridCellValue}>
                {activeUser?.arm_cm ? `${activeUser.arm_cm} cm` : '—'}
              </Text>
            </View>
            <View style={styles.gridCell}>
              <Text style={styles.gridCellLabel}>{t('profile.shoulderLabel')}</Text>
              <Text style={styles.gridCellValue}>
                {activeUser?.shoulder_cm ? `${activeUser.shoulder_cm} cm` : '—'}
              </Text>
            </View>
          </View>
          <View style={styles.horizontalLine} />
          <View style={styles.gridRow}>
            <View style={styles.gridCell}>
              <Text style={styles.gridCellLabel}>{t('profile.rightLegLabel')}</Text>
              <Text style={styles.gridCellValue}>
                {activeUser?.right_leg_cm ? `${activeUser.right_leg_cm} cm` : '—'}
              </Text>
            </View>
            <View style={styles.gridCell}>
              <Text style={styles.gridCellLabel}>{t('profile.leftLegLabel')}</Text>
              <Text style={styles.gridCellValue}>
                {activeUser?.left_leg_cm ? `${activeUser.left_leg_cm} cm` : '—'}
              </Text>
            </View>
            <View style={styles.gridCell}>
              <Text style={styles.gridCellLabel}>{t('profile.weeklyWorkoutLabel')}</Text>
              <Text style={styles.gridCellValue}>
                {t('profile.daysUnit', {
                  count: activeUser?.workout_days_per_week ?? 4,
                })}
              </Text>
            </View>
          </View>
        </View>

        {/* 💳 ABONELİK (App Store 3.1.1 / 3.1.2) */}
        <Text style={styles.sectionLabel}>{t('profile.subscriptionSection')}</Text>
        {userTier !== 'pro' && (
          <TouchableOpacity style={styles.couponButton} onPress={() => setPaywallVisible(true)} activeOpacity={0.85}>
            <View style={styles.couponIconCircle}>
              <Ionicons name="sparkles-outline" size={18} color="#059669" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.couponButtonTitle}>{t('profile.upgradeTitle')}</Text>
              <Text style={styles.couponButtonSub}>{t('profile.upgradeSub')}</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color="#94A3B8" />
          </TouchableOpacity>
        )}
        <TouchableOpacity style={styles.couponButton} onPress={handleRestore} disabled={restoring} activeOpacity={0.85}>
          <View style={styles.couponIconCircle}>
            {restoring ? <ActivityIndicator size="small" color="#059669" /> : <Ionicons name="refresh-outline" size={18} color="#059669" />}
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.couponButtonTitle}>{t('profile.restoreTitle')}</Text>
            <Text style={styles.couponButtonSub}>{t('profile.restoreSub')}</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color="#94A3B8" />
        </TouchableOpacity>
        {userTier !== 'free' && (
          <TouchableOpacity style={styles.couponButton} onPress={() => openManageSubscriptions()} activeOpacity={0.85}>
            <View style={styles.couponIconCircle}>
              <Ionicons name="card-outline" size={18} color="#059669" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.couponButtonTitle}>{t('profile.manageSubTitle')}</Text>
              <Text style={styles.couponButtonSub}>{t('profile.manageSubSub')}</Text>
            </View>
            <Ionicons name="open-outline" size={16} color="#94A3B8" />
          </TouchableOpacity>
        )}
        {Platform.OS === 'ios' && (
          <TouchableOpacity style={styles.couponButton} onPress={handleOfferCode} activeOpacity={0.85}>
            <View style={styles.couponIconCircle}>
              <Ionicons name="gift-outline" size={18} color="#059669" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.couponButtonTitle}>{t('profile.couponTitle')}</Text>
              <Text style={styles.couponButtonSub}>{t('profile.couponSub')}</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color="#94A3B8" />
          </TouchableOpacity>
        )}

        {/* 🔒 GİZLİLİK VE YASAL (App Store 5.1.1 / 5.1.2 / 1.4.1) */}
        <Text style={styles.sectionLabel}>{t('profile.privacySection')}</Text>
        <TouchableOpacity style={styles.couponButton} onPress={handleAiConsentPress} activeOpacity={0.85}>
          <View style={styles.couponIconCircle}>
            <Ionicons name={activeUser?.ai_consent_at ? 'shield-checkmark-outline' : 'shield-outline'} size={18} color="#059669" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.couponButtonTitle}>{t('profile.aiConsentTitle')}</Text>
            <Text style={styles.couponButtonSub}>
              {activeUser?.ai_consent_at ? t('profile.aiConsentOn') : t('profile.aiConsentOff')}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color="#94A3B8" />
        </TouchableOpacity>
        <TouchableOpacity style={styles.couponButton} onPress={() => Linking.openURL(LEGAL_URLS.privacy)} activeOpacity={0.85}>
          <View style={styles.couponIconCircle}>
            <Ionicons name="lock-closed-outline" size={18} color="#059669" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.couponButtonTitle}>{t('profile.privacyTitle')}</Text>
          </View>
          <Ionicons name="open-outline" size={16} color="#94A3B8" />
        </TouchableOpacity>
        <TouchableOpacity style={styles.couponButton} onPress={() => Linking.openURL(LEGAL_URLS.terms)} activeOpacity={0.85}>
          <View style={styles.couponIconCircle}>
            <Ionicons name="document-text-outline" size={18} color="#059669" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.couponButtonTitle}>{t('profile.termsTitle')}</Text>
          </View>
          <Ionicons name="open-outline" size={16} color="#94A3B8" />
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.couponButton}
          onPress={() => Alert.alert(t('profile.disclaimerTitle'), HEALTH_DISCLAIMER[currentLang])}
          activeOpacity={0.85}
        >
          <View style={styles.couponIconCircle}>
            <Ionicons name="medkit-outline" size={18} color="#059669" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.couponButtonTitle}>{t('profile.disclaimerTitle')}</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color="#94A3B8" />
        </TouchableOpacity>

        {/* 📩 GERİ BİLDİRİM & DESTEK BUTONU */}
        <TouchableOpacity
          style={styles.feedbackButton}
          onPress={() => setFeedbackModalVisible(true)}
          activeOpacity={0.85}
        >
          <View style={styles.feedbackIconCircle}>
            <Ionicons name="mail-outline" size={18} color="#059669" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.feedbackButtonTitle}>{t('profile.feedbackTitle')}</Text>
            <Text style={styles.feedbackButtonSub}>{t('profile.feedbackSub')}</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color="#94A3B8" />
        </TouchableOpacity>

        {/* 🛡️ YÖNETİCİ PANELİ */}
        {isActualAdmin && (
          <View style={styles.adminCard}>
            <View style={styles.adminCardHeader}>
              <View style={styles.adminTag}>
                <Ionicons name="shield-checkmark" size={13} color="#FFFFFF" />
                <Text style={styles.adminTagText}>{t('profile.adminPanelTag')}</Text>
              </View>
              <TouchableOpacity onPress={fetchAdminStats} hitSlop={10} activeOpacity={0.7}>
                <Ionicons name="refresh" size={18} color="#059669" />
              </TouchableOpacity>
            </View>
            <Text style={styles.adminCardTitle}>{t('profile.adminStatsTitle')}</Text>
            <Text style={styles.adminCardSub}>{t('profile.adminStatsSub')}</Text>

            {loadingAdminStats ? (
              <ActivityIndicator size="small" color="#059669" style={{ marginVertical: 14 }} />
            ) : adminCoupons.length === 0 ? (
              <Text style={styles.adminEmptyText}>{t('profile.adminEmpty')}</Text>
            ) : (
              <View style={{ marginTop: 8 }}>
                {adminCoupons.map((c: any) => (
                  <View key={c.id} style={styles.adminCouponRow}>
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <Text style={styles.adminCodeText}>{c.code}</Text>
                        <View
                          style={[
                            styles.statusDot,
                            { backgroundColor: c.is_active ? '#10B981' : '#EF4444' },
                          ]}
                        />
                      </View>
                      <Text style={styles.adminDetailSub}>
                        {c.days_granted > 0
                          ? t('profile.adminDaysPro', { days: c.days_granted })
                          : t('profile.adminUnlimited')}{' '}
                        • {t('profile.adminMaxUses', { max: c.max_uses })}
                      </Text>
                    </View>

                    <View style={styles.adminCountBadge}>
                      <Text style={styles.adminCountNumber}>{c.used_count || 0}</Text>
                      <Text style={styles.adminCountLabel}>{t('profile.adminPurchaseLabel')}</Text>
                    </View>
                  </View>
                ))}
              </View>
            )}
          </View>
        )}

        {/* Oturumu Kapat */}
        <TouchableOpacity style={styles.logoutButton} onPress={handleLogout} activeOpacity={0.8}>
          <Ionicons name="log-out-outline" size={18} color="#DC2626" />
          <Text style={styles.logoutButtonText}>{t('profile.logoutBtn')}</Text>
        </TouchableOpacity>

        {/* Hesap Sil */}
        <TouchableOpacity style={styles.deleteButton} onPress={handleDeleteAccount} activeOpacity={0.7}>
          <Ionicons name="trash-outline" size={15} color="#94A3B8" />
          <Text style={styles.deleteButtonText}>{t('profile.deleteAccountBtn')}</Text>
        </TouchableOpacity>

        <Text style={styles.versionFooter}>{t('profile.versionFooter')}</Text>
      </ScrollView>

      {/* Vücut Ölçüleri Modalı */}
      <Modal
        visible={modalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setModalVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalOverlay}
        >
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{t('profile.editModalTitle')}</Text>
              <Pressable onPress={() => setModalVisible(false)} hitSlop={10}>
                <Ionicons name="close" size={22} color="#64748B" />
              </Pressable>
            </View>

            <ScrollView style={{ maxHeight: 300 }}>
              <View style={styles.inputRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.inputLabel}>{t('profile.waistInput')}</Text>
                  <TextInput
                    style={styles.modalInput}
                    keyboardType="numeric"
                    value={waist}
                    onChangeText={setWaist}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.inputLabel}>{t('profile.armInput')}</Text>
                  <TextInput
                    style={styles.modalInput}
                    keyboardType="numeric"
                    value={arm}
                    onChangeText={setArm}
                  />
                </View>
              </View>
              <View style={styles.inputRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.inputLabel}>{t('profile.shoulderInput')}</Text>
                  <TextInput
                    style={styles.modalInput}
                    keyboardType="numeric"
                    value={shoulder}
                    onChangeText={setShoulder}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.inputLabel}>{t('profile.weeklyWorkoutInput')}</Text>
                  <TextInput
                    style={styles.modalInput}
                    keyboardType="numeric"
                    value={workoutDays}
                    onChangeText={setWorkoutDays}
                  />
                </View>
              </View>
            </ScrollView>

            <TouchableOpacity onPress={handleSaveMeasurements} disabled={saving} style={styles.saveBtn}>
              {saving ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.saveBtnText}>{t('profile.saveBtn')}</Text>
              )}
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <PaywallModal
        visible={paywallVisible}
        onClose={() => setPaywallVisible(false)}
        onSuccess={() => {
          setPaywallVisible(false);
          fetchLiveProfile();
        }}
        initialTier={userTier === 'plus' ? 'pro' : 'plus'}
      />

      <AiConsentModal
        visible={consentVisible}
        onDone={() => {
          setConsentVisible(false);
          fetchLiveProfile();
        }}
      />

      {/* Geri Bildirim Modalı */}
      <Modal
        visible={feedbackModalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setFeedbackModalVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalOverlay}
        >
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{t('profile.feedbackModalTitle')}</Text>
              <Pressable onPress={() => setFeedbackModalVisible(false)} hitSlop={10}>
                <Ionicons name="close" size={22} color="#64748B" />
              </Pressable>
            </View>
            <View style={{ marginTop: 10 }}>
              <TextInput
                style={styles.modalInput}
                placeholder={t('profile.subjectPlaceholder')}
                placeholderTextColor="#94A3B8"
                value={feedbackSubject}
                onChangeText={setFeedbackSubject}
              />
              <TextInput
                style={[styles.modalInput, { height: 90, marginTop: 10 }]}
                multiline
                placeholder={t('profile.messagePlaceholder')}
                placeholderTextColor="#94A3B8"
                value={feedbackMessage}
                onChangeText={setFeedbackMessage}
              />
            </View>
            <TouchableOpacity
              onPress={handleSendFeedback}
              disabled={sendingFeedback}
              style={[styles.saveBtn, { marginTop: 16 }]}
            >
              {sendingFeedback ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.saveBtnText}>{t('profile.sendBtn')}</Text>
              )}
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#F8FAF9' },
  container: { flex: 1 },
  scrollContent: { paddingHorizontal: 20, paddingTop: 14, paddingBottom: 110 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 20 },
  subHeader: { fontSize: 11, fontWeight: '800', color: '#059669', letterSpacing: 1.2 },
  title: { fontSize: 26, fontWeight: '900', color: '#064E3B', marginTop: 2 },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  langPill: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    padding: 2,
    borderWidth: 1,
    borderColor: '#E6EFE9',
  },
  langBtn: { paddingHorizontal: 7, paddingVertical: 4, borderRadius: 8 },
  langBtnActive: { backgroundColor: '#ECFDF5' },
  langBtnText: { fontSize: 10.5, fontWeight: '700', color: '#64748B' },
  langBtnTextActive: { color: '#059669', fontWeight: '900' },
  memberBadge: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: '#ECFDF5', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 12, borderWidth: 1, borderColor: '#A7F3D0' },
  memberBadgeText: { fontSize: 11, fontWeight: '800', color: '#047857', letterSpacing: 0.5 },
  profileHeroCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#FFFFFF', borderRadius: 22, padding: 18, borderWidth: 1, borderColor: '#E6EFE9', shadowColor: '#064E3B', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.04, shadowRadius: 14, elevation: 2, marginBottom: 16 },
  avatarContainer: { position: 'relative', marginRight: 16 },
  avatar: { width: 60, height: 60, borderRadius: 30, backgroundColor: '#ECFDF5', borderWidth: 2, borderColor: '#10B981', alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontSize: 24, fontWeight: '900', color: '#047857' },
  onlineRing: { position: 'absolute', bottom: 0, right: 2, width: 13, height: 13, borderRadius: 6.5, backgroundColor: '#10B981', borderWidth: 2, borderColor: '#FFFFFF' },
  profileDetails: { flex: 1 },
  userName: { fontSize: 19, fontWeight: '800', color: '#0F172A' },
  userEmail: { fontSize: 12, color: '#64748B', marginTop: 1 },
  heroPillRow: { flexDirection: 'row', gap: 8, marginTop: 8, flexWrap: 'wrap' },
  goalPill: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#F0FDF4', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, borderWidth: 1, borderColor: '#DCFCE7' },
  goalPillText: { fontSize: 11, fontWeight: '700', color: '#047857' },
  adminPill: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#0F172A', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  adminPillText: { fontSize: 10, fontWeight: '800', color: '#FFFFFF', letterSpacing: 0.5 },
  statsContainer: { flexDirection: 'row', gap: 10, marginBottom: 16 },
  statBox: { flex: 1, backgroundColor: '#FFFFFF', borderRadius: 18, paddingVertical: 14, paddingHorizontal: 8, alignItems: 'center', borderWidth: 1, borderColor: '#E6EFE9' },
  statBoxPrimary: { backgroundColor: '#F0FDF4', borderColor: '#A7F3D0', position: 'relative' },
  statLabel: { fontSize: 10, fontWeight: '800', color: '#94A3B8', letterSpacing: 0.8, marginBottom: 4 },
  statNumber: { fontSize: 18, fontWeight: '900', color: '#0F172A' },
  statSub: { fontSize: 11, fontWeight: '600', color: '#64748B' },
  aiSyncCard: { backgroundColor: '#FFFFFF', borderRadius: 20, padding: 16, borderWidth: 1.5, borderColor: '#A7F3D0', marginBottom: 22, shadowColor: '#059669', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.05, shadowRadius: 12, elevation: 2 },
  aiSyncHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  aiSyncTitleBox: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sparkleCircle: { width: 28, height: 28, borderRadius: 14, backgroundColor: '#ECFDF5', alignItems: 'center', justifyContent: 'center' },
  aiSyncTitle: { fontSize: 13, fontWeight: '800', color: '#064E3B' },
  liveIndicator: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#ECFDF5', paddingHorizontal: 8, paddingVertical: 2.5, borderRadius: 10 },
  liveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#10B981' },
  liveText: { fontSize: 10, fontWeight: '800', color: '#059669' },
  aiSyncBody: { fontSize: 12, color: '#475569', lineHeight: 18, marginTop: 2 },
  boldCallout: { fontWeight: '800', color: '#064E3B' },
  aiSyncFooter: { flexDirection: 'row', alignItems: 'flex-start', gap: 6, backgroundColor: '#F0FDF4', borderRadius: 10, padding: 10, marginTop: 12 },
  aiSyncFooterText: { fontSize: 11, color: '#047857', flex: 1, lineHeight: 15, fontWeight: '500' },
  sectionHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, paddingHorizontal: 4 },
  sectionHeader: { fontSize: 11, fontWeight: '800', color: '#64748B', letterSpacing: 1 },
  editButton: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#ECFDF5', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12, borderWidth: 1, borderColor: '#A7F3D0' },
  editButtonText: { fontSize: 12, fontWeight: '700', color: '#059669' },
  cardGroup: { backgroundColor: '#FFFFFF', borderRadius: 18, borderWidth: 1, borderColor: '#E6EFE9', marginBottom: 14, overflow: 'hidden' },
  gridRow: { flexDirection: 'row', paddingVertical: 14, paddingHorizontal: 12 },
  gridCell: { flex: 1, alignItems: 'center' },
  gridCellLabel: { fontSize: 11, fontWeight: '600', color: '#94A3B8', marginBottom: 2 },
  gridCellValue: { fontSize: 14, fontWeight: '800', color: '#0F172A' },
  horizontalLine: { height: 1, backgroundColor: '#F1F5F2', marginHorizontal: 14 },

  couponButton: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#FFFFFF', borderRadius: 18, padding: 14, borderWidth: 1, borderColor: '#E6EFE9', marginBottom: 10, gap: 12 },
  couponIconCircle: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#ECFDF5', alignItems: 'center', justifyContent: 'center' },
  couponButtonTitle: { fontSize: 14, fontWeight: '800', color: '#0F172A' },
  couponButtonSub: { fontSize: 11, color: '#64748B', marginTop: 1 },

  sectionLabel: { fontSize: 11, fontWeight: '800', color: '#64748B', letterSpacing: 1, marginTop: 6, marginBottom: 8, marginLeft: 4 },
  feedbackButton: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#FFFFFF', borderRadius: 18, padding: 14, borderWidth: 1, borderColor: '#E6EFE9', marginBottom: 14, gap: 12 },
  feedbackIconCircle: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#ECFDF5', alignItems: 'center', justifyContent: 'center' },
  feedbackButtonTitle: { fontSize: 14, fontWeight: '800', color: '#0F172A' },
  feedbackButtonSub: { fontSize: 11, color: '#64748B', marginTop: 1 },

  adminCard: { backgroundColor: '#FFFFFF', borderRadius: 20, padding: 16, marginBottom: 16, borderWidth: 1.5, borderColor: '#0F172A', shadowColor: '#0F172A', shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.08, shadowRadius: 10, elevation: 3 },
  adminCardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  adminTag: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#0F172A', paddingHorizontal: 8, paddingVertical: 3.5, borderRadius: 8 },
  adminTagText: { color: '#FFFFFF', fontSize: 10, fontWeight: '800', letterSpacing: 0.5 },
  adminCardTitle: { fontSize: 16, fontWeight: '800', color: '#0F172A', marginTop: 4 },
  adminCardSub: { fontSize: 11.5, color: '#64748B', marginTop: 2, marginBottom: 8 },
  adminEmptyText: { fontSize: 12, color: '#94A3B8', textAlign: 'center', marginVertical: 12 },
  adminCouponRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#F8FAFC', borderRadius: 14, padding: 12, marginTop: 8, borderWidth: 1, borderColor: '#E2E8F0' },
  adminCodeText: { fontSize: 14.5, fontWeight: '800', color: '#059669', letterSpacing: 0.5 },
  statusDot: { width: 7, height: 7, borderRadius: 3.5 },
  adminDetailSub: { fontSize: 11, color: '#64748B', marginTop: 2 },
  adminCountBadge: { backgroundColor: '#ECFDF5', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 10, alignItems: 'center', borderWidth: 1, borderColor: '#A7F3D0' },
  adminCountNumber: { fontSize: 16, fontWeight: '900', color: '#059669' },
  adminCountLabel: { fontSize: 9.5, color: '#065F46', fontWeight: '700' },

  logoutButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: '#FEF2F2', borderRadius: 16, paddingVertical: 14, gap: 8, borderWidth: 1, borderColor: '#FEE2E2', marginTop: 4 },
  logoutButtonText: { fontSize: 14, fontWeight: '800', color: '#DC2626' },
  deleteButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginTop: 10, paddingVertical: 10, gap: 6 },
  deleteButtonText: { fontSize: 12, fontWeight: '600', color: '#94A3B8' },
  versionFooter: { textAlign: 'center', fontSize: 11, color: '#CBD5E1', fontWeight: '600', marginTop: 18 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.55)', justifyContent: 'flex-end' },
  modalCard: { backgroundColor: '#FFFFFF', borderTopLeftRadius: 26, borderTopRightRadius: 26, paddingHorizontal: 22, paddingTop: 20, paddingBottom: Platform.OS === 'ios' ? 40 : 24 },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 },
  modalTitle: { fontSize: 18, fontWeight: '800', color: '#0F172A' },
  feedbackModalSub: { fontSize: 12, color: '#64748B', marginTop: 2 },
  couponTextInput: { textAlign: 'center', fontSize: 16, letterSpacing: 2, fontWeight: '800', color: '#059669' },
  inputRow: { flexDirection: 'row', gap: 12, marginBottom: 12 },
  inputLabel: { fontSize: 12, fontWeight: '700', color: '#475569', marginBottom: 5 },
  modalInput: { backgroundColor: '#F8FAFC', borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10, fontSize: 14, fontWeight: '600', color: '#0F172A' },
  saveBtn: { backgroundColor: '#059669', borderRadius: 16, paddingVertical: 14, alignItems: 'center' },
  saveBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
});

export default ProfileScreen;
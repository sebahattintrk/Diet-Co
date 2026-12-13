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
import { LinearGradient } from 'expo-linear-gradient';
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
  restorePurchases,
} from '../services/subscription';
import { OfferCodeRedeem } from '../components/OfferCodeRedeem';
import { getPermissionStatus, openNotificationSettings, sendTestPush } from '../services/pushNotifications';
import { reconcileSubscription } from '../services/subscriptionSync';

const PROFILE_TR = {
  profile: {
    eyebrow: 'PROFİL',
    screenTitle: 'Hesabım',
    freePlan: 'ÜCRETSİZ',
    seePlans: 'Planlar',
    activePlanTitle: '{{tier}} aktif',
    activePlanSub: 'Tüm premium özellikler açık',
    manageBtn: 'Yönet',
    supportSection: 'DESTEK',
    accountSection: 'HESAP',
    daysShort: 'gün',
    rightLegInput: 'Sağ Bacak (cm)',
    leftLegInput: 'Sol Bacak (cm)',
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
    upgradeTitle: 'Plus’a veya Pro’ya Geç',
    plusActiveSub: 'Günde 15 AI Koç mesajı · Pro ile 30',
    proActiveSub: 'Günde 30 AI Koç mesajı · en üst plan',
    upgradeToProBtn: 'Pro’ya Yükselt',
    notificationsSection: 'BİLDİRİMLER',
    notifTitle: 'Bildirimler',
    notifOn: 'Açık · Test bildirimi göndermek için dokun',
    notifOff: 'Kapalı · Açmak için dokun',
    notifDenied: 'İzin verilmedi · Ayarlar’dan aç',
    notifTestOkTitle: 'Test bildirimi gönderildi',
    notifTestOkDesc: 'Birkaç saniye içinde bildirim gelmeli. Gelmezse cihazın Odak/Rahatsız Etmeyin modunu kontrol et.',
    notifTestFailTitle: 'Bildirim gönderilemedi',
    notifDeniedDesc: 'DietCo için bildirim izni kapalı. Ayarlar → DietCo → Bildirimler’den açabilirsin.',
    openSettingsBtn: 'Ayarları Aç',
    upgradeSub: 'Günde 15 veya 30 AI Koç mesajı',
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
    versionFooter: 'DietCo AI Engine • Sürüm 1.0.6',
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
    eyebrow: 'PROFILE',
    screenTitle: 'My Account',
    freePlan: 'FREE',
    seePlans: 'Plans',
    activePlanTitle: '{{tier}} active',
    activePlanSub: 'All premium features unlocked',
    manageBtn: 'Manage',
    supportSection: 'SUPPORT',
    accountSection: 'ACCOUNT',
    daysShort: 'days',
    rightLegInput: 'Right Thigh (cm)',
    leftLegInput: 'Left Thigh (cm)',
    proMember: 'PRO MEMBER',
    plusMember: 'PLUS MEMBER',
    activeAccount: 'ACTIVE ACCOUNT',
    subscriptionSection: 'SUBSCRIPTION',
    upgradeTitle: 'Upgrade to Plus or Pro',
    plusActiveSub: '15 AI Coach messages per day · 30 with Pro',
    proActiveSub: '30 AI Coach messages per day · top plan',
    upgradeToProBtn: 'Upgrade to Pro',
    notificationsSection: 'NOTIFICATIONS',
    notifTitle: 'Notifications',
    notifOn: 'On · Tap to send a test notification',
    notifOff: 'Off · Tap to turn on',
    notifDenied: 'Not allowed · Enable in Settings',
    notifTestOkTitle: 'Test notification sent',
    notifTestOkDesc: 'It should arrive within a few seconds. If not, check Focus / Do Not Disturb.',
    notifTestFailTitle: 'Notification could not be sent',
    notifDeniedDesc: 'Notifications are disabled for DietCo. Enable them in Settings → DietCo → Notifications.',
    openSettingsBtn: 'Open Settings',
    upgradeSub: '15 or 30 AI Coach messages per day',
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
    versionFooter: 'DietCo AI Engine • Version 1.0.6',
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
  const [notifStatus, setNotifStatus] = useState<'granted' | 'denied' | 'undetermined'>('undetermined');
  const [testingPush, setTestingPush] = useState(false);
  const [restoring, setRestoring] = useState(false);

  const [adminCoupons, setAdminCoupons] = useState<any[]>([]);
  const [loadingAdminStats, setLoadingAdminStats] = useState(false);

  // Global store önce gelir: satın alma/yükseltme sonrası plan anında görünür (dbUser bayat kalabilir)
  const activeUser = { ...(dbUser || {}), ...(user || {}) };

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

  // Plan rozeti yalnızca global store'dan okunur (tek kaynak: abonelik senkronizasyonu);
  // dashboard'dan gelen dbUser plan bilgisi taşımaz.
  const userTier = resolveSubscriptionTier(user || dbUser);

  const handleRestore = async () => {
    setRestoring(true);
    try {
      const { storeTier } = await restorePurchases();
      const r = await reconcileSubscription({ storeTier: storeTier !== 'free' ? storeTier : null });
      if (r.sync.user) setDbUser((prev: any) => ({ ...(prev || {}), ...r.sync.user, subscription_tier: r.tier }));
      if (r.tier === 'plus' || r.tier === 'pro') {
        Alert.alert(t('profile.restoredTitle'), t('profile.restoredDesc', { tier: r.tier === 'plus' ? 'DietCo Plus' : 'DietCo Pro' }));
      } else {
        Alert.alert(t('profile.restoreTitle'), t('profile.restoreNone'));
      }
    } catch (e: any) {
      Alert.alert(t('profile.errorTitle'), e?.message || t('profile.genericErrorDesc'));
    } finally {
      setRestoring(false);
    }
  };

  const handleOfferRedeemed = async () => {
    const r = await reconcileSubscription();
    if (r.sync.user) setDbUser((prev: any) => ({ ...(prev || {}), ...r.sync.user, subscription_tier: r.tier }));
    fetchLiveProfile();
  };

  const refreshNotifStatus = useCallback(() => {
    getPermissionStatus()
      .then(setNotifStatus)
      .catch(() => {});
  }, []);

  useFocusEffect(refreshNotifStatus);

  const handleNotificationsPress = async () => {
    if (notifStatus === 'denied') {
      Alert.alert(t('profile.notifTitle'), t('profile.notifDeniedDesc'), [
        { text: t('profile.cancelBtn'), style: 'cancel' },
        { text: t('profile.openSettingsBtn'), onPress: openNotificationSettings },
      ]);
      return;
    }
    setTestingPush(true);
    try {
      const r = await sendTestPush(currentUserId);
      refreshNotifStatus();
      if (r.ok) Alert.alert(t('profile.notifTestOkTitle'), t('profile.notifTestOkDesc'));
      else if (r.code === 'PERMISSION_DENIED') Alert.alert(t('profile.notifTitle'), t('profile.notifDeniedDesc'));
      else Alert.alert(t('profile.notifTestFailTitle'), [r.message, r.code].filter(Boolean).join('\n'));
    } finally {
      setTestingPush(false);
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
  const tierLabel = userTier === 'pro' ? 'PRO' : userTier === 'plus' ? 'PLUS' : t('profile.freePlan');
  const tierName = userTier === 'pro' ? 'DietCo Pro' : 'DietCo Plus';

  const fmtCm = (v: any) => (v !== undefined && v !== null && v !== '' && Number(v) > 0 ? `${Number(v)}` : '—');
  const measurements: { key: string; icon: IoniconName; label: string; value: string; unit?: string }[] = [
    { key: 'waist', icon: 'resize-outline', label: t('profile.waistLabel'), value: fmtCm(activeUser?.waist_cm), unit: 'cm' },
    { key: 'arm', icon: 'barbell-outline', label: t('profile.armLabel'), value: fmtCm(activeUser?.arm_cm), unit: 'cm' },
    { key: 'shoulder', icon: 'body-outline', label: t('profile.shoulderLabel'), value: fmtCm(activeUser?.shoulder_cm), unit: 'cm' },
    { key: 'rleg', icon: 'walk-outline', label: t('profile.rightLegLabel'), value: fmtCm(activeUser?.right_leg_cm), unit: 'cm' },
    { key: 'lleg', icon: 'walk-outline', label: t('profile.leftLegLabel'), value: fmtCm(activeUser?.left_leg_cm), unit: 'cm' },
    {
      key: 'workout',
      icon: 'fitness-outline',
      label: t('profile.weeklyWorkoutLabel'),
      value: String(activeUser?.workout_days_per_week ?? 0),
      unit: t('profile.daysShort'),
    },
  ];

  return (
    <View style={styles.root}>
      <LinearGradient colors={['#F6FAF8', '#FFFFFF', '#F1F7F4']} style={StyleSheet.absoluteFill} />
      <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView
            style={styles.container}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {/* Üst bar */}
            <View style={styles.topBar}>
              <View>
                <Text style={styles.eyebrow}>{t('profile.eyebrow')}</Text>
                <Text style={styles.title}>{t('profile.screenTitle')}</Text>
              </View>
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
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                    >
                      <Text style={[styles.langBtnText, active && styles.langBtnTextActive]}>{item.label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            {/* Hero kartı */}
            <View style={styles.heroShadow}>
              <LinearGradient
                colors={['#053B2C', '#065F46', '#047857']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.hero}
              >
                <View style={[styles.heroOrb, { width: 220, height: 220, top: -90, right: -70 }]} />
                <View style={[styles.heroOrb, { width: 140, height: 140, bottom: -60, left: -40, opacity: 0.06 }]} />

                <View style={styles.heroTop}>
                  <LinearGradient colors={['#A7F3D0', '#34D399', '#10B981']} style={styles.avatarRing}>
                    <View style={styles.avatar}>
                      <Text style={styles.avatarText}>{userInitial}</Text>
                    </View>
                  </LinearGradient>

                  <View style={{ flex: 1 }}>
                    <Text style={styles.userName} numberOfLines={1}>
                      {activeUser?.name || t('profile.defaultName')}
                    </Text>
                    {activeUser?.email ? (
                      <Text style={styles.userEmail} numberOfLines={1}>
                        {activeUser.email}
                      </Text>
                    ) : null}

                    <View style={styles.chipRow}>
                      {userTier === 'pro' ? (
                        <LinearGradient
                          colors={['#FDE68A', '#F5C451', '#E6A93A']}
                          start={{ x: 0, y: 0 }}
                          end={{ x: 1, y: 1 }}
                          style={styles.tierChip}
                        >
                          <Ionicons name="diamond" size={11} color="#5B3B00" />
                          <Text style={[styles.tierChipText, { color: '#5B3B00' }]}>{tierLabel}</Text>
                        </LinearGradient>
                      ) : (
                        <View style={[styles.tierChip, userTier === 'plus' ? styles.tierChipPlus : styles.tierChipFree]}>
                          <Ionicons
                            name={userTier === 'plus' ? 'star' : 'leaf-outline'}
                            size={11}
                            color={userTier === 'plus' ? '#064E3B' : '#D1FAE5'}
                          />
                          <Text style={[styles.tierChipText, { color: userTier === 'plus' ? '#064E3B' : '#D1FAE5' }]}>
                            {tierLabel}
                          </Text>
                        </View>
                      )}
                      <View style={styles.glassChip}>
                        <Ionicons name="flag-outline" size={11} color="#D1FAE5" />
                        <Text style={styles.glassChipText} numberOfLines={1}>
                          {translatedGoal}
                        </Text>
                      </View>
                      {isActualAdmin && (
                        <View style={styles.glassChip}>
                          <Ionicons name="shield-checkmark" size={11} color="#D1FAE5" />
                          <Text style={styles.glassChipText}>{t('profile.adminTag')}</Text>
                        </View>
                      )}
                    </View>
                  </View>
                </View>

                <View style={styles.heroDivider} />

                <View style={styles.heroStats}>
                  <HeroStat label={t('profile.heightLabel')} value={currentHeight.toFixed(0)} unit="cm" />
                  <View style={styles.heroStatSep} />
                  <HeroStat label={t('profile.currentWeightLabel')} value={currentWeight.toFixed(1)} unit="kg" />
                  <View style={styles.heroStatSep} />
                  <HeroStat label={t('profile.dynamicAgeLabel')} value={String(currentAge)} unit={t('profile.ageUnit')} />
                </View>
              </LinearGradient>
            </View>

            {/* Üyelik kartı: yalnızca Free kullanıcıya satın alma çağrısı; Plus'a yalnızca Pro'ya yükseltme */}
            {userTier === 'free' ? (
              <TouchableOpacity activeOpacity={0.9} onPress={() => setPaywallVisible(true)} style={styles.memberCard}>
                <LinearGradient colors={['#34D399', '#059669']} style={styles.memberIcon}>
                  <Ionicons name="sparkles" size={18} color="#FFFFFF" />
                </LinearGradient>
                <View style={{ flex: 1 }}>
                  <Text style={styles.memberTitle}>{t('profile.upgradeTitle')}</Text>
                  <Text style={styles.memberSub}>{t('profile.upgradeSub')}</Text>
                </View>
                <LinearGradient
                  colors={['#10B981', '#059669', '#047857']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={styles.memberCta}
                >
                  <Text style={styles.memberCtaText}>{t('profile.seePlans')}</Text>
                </LinearGradient>
              </TouchableOpacity>
            ) : (
              <View style={styles.memberCard}>
                <LinearGradient
                  colors={userTier === 'pro' ? ['#FDE68A', '#E6A93A'] : ['#A7F3D0', '#34D399']}
                  style={styles.memberIcon}
                >
                  <Ionicons name={userTier === 'pro' ? 'diamond' : 'star'} size={17} color={userTier === 'pro' ? '#5B3B00' : '#064E3B'} />
                </LinearGradient>
                <View style={{ flex: 1 }}>
                  <Text style={styles.memberTitle}>{t('profile.activePlanTitle', { tier: tierName })}</Text>
                  <Text style={styles.memberSub}>{userTier === 'pro' ? t('profile.proActiveSub') : t('profile.plusActiveSub')}</Text>
                </View>
                {userTier === 'plus' ? (
                  <TouchableOpacity onPress={() => setPaywallVisible(true)} activeOpacity={0.9}>
                    <LinearGradient
                      colors={['#10B981', '#059669', '#047857']}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 0 }}
                      style={styles.memberCta}
                    >
                      <Text style={styles.memberCtaText}>{t('profile.upgradeToProBtn')}</Text>
                    </LinearGradient>
                  </TouchableOpacity>
                ) : (
                  <TouchableOpacity onPress={() => openManageSubscriptions()} style={styles.memberGhostBtn} activeOpacity={0.8}>
                    <Text style={styles.memberGhostText}>{t('profile.manageBtn')}</Text>
                  </TouchableOpacity>
                )}
              </View>
            )}

            {/* AI canlı kilo takibi */}
            <View style={styles.aiCard}>
              <View style={styles.aiHeader}>
                <View style={styles.aiIcon}>
                  <Ionicons name="sparkles" size={15} color="#059669" />
                </View>
                <Text style={styles.aiTitle}>{t('profile.aiSyncTitle')}</Text>
                <View style={styles.livePill}>
                  <View style={styles.liveDot} />
                  <Text style={styles.liveText}>{t('profile.liveActive')}</Text>
                </View>
              </View>
              <Text style={styles.aiBody}>
                {t('profile.aiSyncBodyBefore')}
                <Text style={styles.aiQuote}>{t('profile.aiSyncQuote1')}</Text>
                {t('profile.aiSyncOr')}
                <Text style={styles.aiQuote}>{t('profile.aiSyncQuote2')}</Text>
                {t('profile.aiSyncBodyAfter')}
              </Text>
              <View style={styles.aiFooter}>
                <Ionicons name="git-compare-outline" size={14} color="#047857" />
                <Text style={styles.aiFooterText}>{t('profile.aiSyncFooter')}</Text>
              </View>
            </View>

            {/* Vücut ölçüleri */}
            <View style={styles.sectionHeaderRow}>
              <Text style={styles.sectionLabel}>{t('profile.measurementsSection')}</Text>
              <TouchableOpacity onPress={handleOpenEditModal} style={styles.editPill} activeOpacity={0.75}>
                <Ionicons name="create-outline" size={13} color="#059669" />
                <Text style={styles.editPillText}>{t('profile.editBtn')}</Text>
              </TouchableOpacity>
            </View>
            <View style={styles.measureGrid}>
              {measurements.map((m) => (
                <TouchableOpacity key={m.key} style={styles.measureTile} onPress={handleOpenEditModal} activeOpacity={0.8}>
                  <View style={styles.measureIcon}>
                    <Ionicons name={m.icon} size={15} color="#059669" />
                  </View>
                  <Text style={styles.measureLabel} numberOfLines={1}>
                    {m.label}
                  </Text>
                  <Text style={styles.measureValue}>
                    {m.value}
                    {m.value !== '—' && m.unit ? <Text style={styles.measureUnit}> {m.unit}</Text> : null}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            {/* Abonelik */}
            <Text style={styles.groupLabel}>{t('profile.subscriptionSection')}</Text>
            <View style={styles.group}>
              <SettingsRow
                icon="refresh-outline"
                title={t('profile.restoreTitle')}
                subtitle={t('profile.restoreSub')}
                onPress={handleRestore}
                loading={restoring}
              />
              {userTier !== 'free' && (
                <>
                  <View style={styles.rowDivider} />
                  <SettingsRow
                    icon="card-outline"
                    title={t('profile.manageSubTitle')}
                    subtitle={t('profile.manageSubSub')}
                    onPress={() => openManageSubscriptions()}
                    external
                  />
                </>
              )}
              <View style={styles.rowDivider} />
              <OfferCodeRedeem variant="row" onRedeemed={handleOfferRedeemed} />
            </View>

            {/* Gizlilik ve yasal */}
            <Text style={styles.groupLabel}>{t('profile.privacySection')}</Text>
            <View style={styles.group}>
              <SettingsRow
                icon={activeUser?.ai_consent_at ? 'shield-checkmark-outline' : 'shield-outline'}
                title={t('profile.aiConsentTitle')}
                subtitle={activeUser?.ai_consent_at ? t('profile.aiConsentOn') : t('profile.aiConsentOff')}
                onPress={handleAiConsentPress}
                badge={activeUser?.ai_consent_at ? 'on' : 'off'}
              />
              <View style={styles.rowDivider} />
              <SettingsRow icon="lock-closed-outline" title={t('profile.privacyTitle')} onPress={() => Linking.openURL(LEGAL_URLS.privacy)} external />
              <View style={styles.rowDivider} />
              <SettingsRow icon="document-text-outline" title={t('profile.termsTitle')} onPress={() => Linking.openURL(LEGAL_URLS.terms)} external />
              <View style={styles.rowDivider} />
              <SettingsRow
                icon="medkit-outline"
                title={t('profile.disclaimerTitle')}
                onPress={() => Alert.alert(t('profile.disclaimerTitle'), HEALTH_DISCLAIMER[currentLang])}
              />
            </View>

            {/* Bildirimler */}
            <Text style={styles.groupLabel}>{t('profile.notificationsSection')}</Text>
            <View style={styles.group}>
              <SettingsRow
                icon={notifStatus === 'granted' ? 'notifications-outline' : 'notifications-off-outline'}
                title={t('profile.notifTitle')}
                subtitle={
                  notifStatus === 'granted'
                    ? t('profile.notifOn')
                    : notifStatus === 'denied'
                      ? t('profile.notifDenied')
                      : t('profile.notifOff')
                }
                onPress={handleNotificationsPress}
                loading={testingPush}
                badge={notifStatus === 'granted' ? 'on' : 'off'}
              />
            </View>

            {/* Destek */}
            <Text style={styles.groupLabel}>{t('profile.supportSection')}</Text>
            <View style={styles.group}>
              <SettingsRow
                icon="chatbubble-ellipses-outline"
                title={t('profile.feedbackTitle')}
                subtitle={t('profile.feedbackSub')}
                onPress={() => setFeedbackModalVisible(true)}
              />
            </View>

            {/* Yönetici paneli */}
            {isActualAdmin && (
              <View style={styles.adminCard}>
                <View style={styles.adminCardHeader}>
                  <View style={styles.adminTag}>
                    <Ionicons name="shield-checkmark" size={12} color="#FFFFFF" />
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
                  <View style={{ marginTop: 4 }}>
                    {adminCoupons.map((c: any) => (
                      <View key={c.id} style={styles.adminCouponRow}>
                        <View style={{ flex: 1 }}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                            <Text style={styles.adminCodeText}>{c.code}</Text>
                            <View style={[styles.statusDot, { backgroundColor: c.is_active ? '#10B981' : '#EF4444' }]} />
                          </View>
                          <Text style={styles.adminDetailSub}>
                            {c.days_granted > 0 ? t('profile.adminDaysPro', { days: c.days_granted }) : t('profile.adminUnlimited')}{' '}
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

            {/* Hesap */}
            <Text style={styles.groupLabel}>{t('profile.accountSection')}</Text>
            <View style={styles.group}>
              <TouchableOpacity style={styles.logoutRow} onPress={handleLogout} activeOpacity={0.7}>
                <View style={[styles.rowIcon, { backgroundColor: '#FEF2F2' }]}>
                  <Ionicons name="log-out-outline" size={17} color="#DC2626" />
                </View>
                <Text style={styles.logoutText}>{t('profile.logoutBtn')}</Text>
              </TouchableOpacity>
            </View>

            <TouchableOpacity style={styles.deleteButton} onPress={handleDeleteAccount} activeOpacity={0.7}>
              <Ionicons name="trash-outline" size={14} color="#94A3B8" />
              <Text style={styles.deleteButtonText}>{t('profile.deleteAccountBtn')}</Text>
            </TouchableOpacity>

            <Text style={styles.versionFooter}>{t('profile.versionFooter')}</Text>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>

      {/* Vücut Ölçüleri Modalı */}
      <Modal visible={modalVisible} animationType="slide" transparent onRequestClose={() => setModalVisible(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalGrabber} />
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{t('profile.editModalTitle')}</Text>
              <Pressable onPress={() => setModalVisible(false)} hitSlop={10} style={styles.modalClose}>
                <Ionicons name="close" size={18} color="#64748B" />
              </Pressable>
            </View>

            <ScrollView style={{ maxHeight: 340 }} keyboardShouldPersistTaps="handled">
              <View style={styles.inputRow}>
                <MeasureInput label={t('profile.waistInput')} value={waist} onChangeText={setWaist} />
                <MeasureInput label={t('profile.armInput')} value={arm} onChangeText={setArm} />
              </View>
              <View style={styles.inputRow}>
                <MeasureInput label={t('profile.shoulderInput')} value={shoulder} onChangeText={setShoulder} />
                <MeasureInput label={t('profile.weeklyWorkoutInput')} value={workoutDays} onChangeText={setWorkoutDays} />
              </View>
              <View style={styles.inputRow}>
                <MeasureInput label={t('profile.rightLegInput')} value={rightLeg} onChangeText={setRightLeg} />
                <MeasureInput label={t('profile.leftLegInput')} value={leftLeg} onChangeText={setLeftLeg} />
              </View>
            </ScrollView>

            <TouchableOpacity onPress={handleSaveMeasurements} disabled={saving} activeOpacity={0.9}>
              <LinearGradient colors={['#10B981', '#059669', '#047857']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.saveBtn}>
                {saving ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.saveBtnText}>{t('profile.saveBtn')}</Text>}
              </LinearGradient>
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
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalGrabber} />
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{t('profile.feedbackModalTitle')}</Text>
              <Pressable onPress={() => setFeedbackModalVisible(false)} hitSlop={10} style={styles.modalClose}>
                <Ionicons name="close" size={18} color="#64748B" />
              </Pressable>
            </View>
            <View style={{ marginTop: 6 }}>
              <TextInput
                style={styles.modalInput}
                placeholder={t('profile.subjectPlaceholder')}
                placeholderTextColor="#94A3B8"
                value={feedbackSubject}
                onChangeText={setFeedbackSubject}
              />
              <TextInput
                style={[styles.modalInput, { height: 110, marginTop: 10, textAlignVertical: 'top' }]}
                multiline
                placeholder={t('profile.messagePlaceholder')}
                placeholderTextColor="#94A3B8"
                value={feedbackMessage}
                onChangeText={setFeedbackMessage}
              />
            </View>
            <TouchableOpacity onPress={handleSendFeedback} disabled={sendingFeedback} activeOpacity={0.9} style={{ marginTop: 16 }}>
              <LinearGradient colors={['#10B981', '#059669', '#047857']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.saveBtn}>
                {sendingFeedback ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.saveBtnText}>{t('profile.sendBtn')}</Text>}
              </LinearGradient>
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
};

type IoniconName = React.ComponentProps<typeof Ionicons>['name'];

function HeroStat({ label, value, unit }: { label: string; value: string; unit: string }) {
  return (
    <View style={styles.heroStat}>
      <Text style={styles.heroStatValue}>
        {value}
        <Text style={styles.heroStatUnit}> {unit}</Text>
      </Text>
      <Text style={styles.heroStatLabel} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

function SettingsRow({
  icon,
  title,
  subtitle,
  onPress,
  external,
  loading,
  badge,
}: {
  icon: IoniconName;
  title: string;
  subtitle?: string;
  onPress: () => void;
  external?: boolean;
  loading?: boolean;
  badge?: 'on' | 'off';
}) {
  return (
    <TouchableOpacity style={styles.row} onPress={onPress} disabled={loading} activeOpacity={0.7}>
      <View style={styles.rowIcon}>
        {loading ? <ActivityIndicator size="small" color="#059669" /> : <Ionicons name={icon} size={17} color="#059669" />}
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.rowTitle}>{title}</Text>
        {subtitle ? (
          <Text style={styles.rowSub} numberOfLines={2}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {badge ? (
        <View style={[styles.stateBadge, badge === 'on' ? styles.stateOn : styles.stateOff]}>
          <View style={[styles.stateDot, { backgroundColor: badge === 'on' ? '#10B981' : '#94A3B8' }]} />
        </View>
      ) : null}
      <Ionicons name={external ? 'open-outline' : 'chevron-forward'} size={external ? 15 : 17} color="#A3B1AB" />
    </TouchableOpacity>
  );
}

function MeasureInput({ label, value, onChangeText }: { label: string; value: string; onChangeText: (v: string) => void }) {
  return (
    <View style={{ flex: 1 }}>
      <Text style={styles.inputLabel}>{label}</Text>
      <TextInput
        style={styles.modalInput}
        keyboardType="decimal-pad"
        value={value}
        onChangeText={onChangeText}
        placeholder="—"
        placeholderTextColor="#B6C2BD"
      />
    </View>
  );
}

const HAIRLINE = '#E5EAE8';
const CARD_SHADOW = {
  shadowColor: '#0B3B2E',
  shadowOffset: { width: 0, height: 6 },
  shadowOpacity: 0.06,
  shadowRadius: 18,
  elevation: 2,
} as const;

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F6FAF8' },
  safeArea: { flex: 1 },
  container: { flex: 1 },
  scrollContent: { paddingHorizontal: 20, paddingTop: 10, paddingBottom: 120 },

  topBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 18 },
  eyebrow: { fontSize: 11, fontWeight: '800', color: '#059669', letterSpacing: 1.4 },
  title: { fontSize: 28, fontWeight: '900', color: '#0B2B22', marginTop: 2, letterSpacing: -0.5 },
  langPill: { flexDirection: 'row', backgroundColor: '#FFFFFF', borderRadius: 12, padding: 3, borderWidth: 1, borderColor: HAIRLINE },
  langBtn: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 9 },
  langBtnActive: { backgroundColor: '#059669' },
  langBtnText: { fontSize: 11, fontWeight: '800', color: '#64748B', letterSpacing: 0.4 },
  langBtnTextActive: { color: '#FFFFFF' },

  heroShadow: {
    borderRadius: 28,
    marginBottom: 14,
    backgroundColor: '#065F46',
    shadowColor: '#064E3B',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.28,
    shadowRadius: 24,
    elevation: 8,
  },
  hero: { borderRadius: 28, padding: 20, overflow: 'hidden' },
  heroOrb: { position: 'absolute', borderRadius: 999, backgroundColor: '#FFFFFF', opacity: 0.08 },
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  avatarRing: { width: 70, height: 70, borderRadius: 35, padding: 2.5, alignItems: 'center', justifyContent: 'center' },
  avatar: {
    width: '100%',
    height: '100%',
    borderRadius: 33,
    backgroundColor: '#064E3B',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#065F46',
  },
  avatarText: { fontSize: 27, fontWeight: '900', color: '#ECFDF5' },
  userName: { fontSize: 20, fontWeight: '800', color: '#FFFFFF', letterSpacing: -0.3 },
  userEmail: { fontSize: 12.5, color: 'rgba(236,253,245,0.72)', marginTop: 2 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 },
  tierChip: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999 },
  tierChipPlus: { backgroundColor: '#A7F3D0' },
  tierChipFree: { backgroundColor: 'rgba(255,255,255,0.14)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.18)' },
  tierChipText: { fontSize: 10.5, fontWeight: '900', letterSpacing: 0.8 },
  glassChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.10)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    maxWidth: 170,
  },
  glassChipText: { fontSize: 11, fontWeight: '700', color: '#D1FAE5' },
  heroDivider: { height: 1, backgroundColor: 'rgba(255,255,255,0.12)', marginVertical: 16 },
  heroStats: { flexDirection: 'row', alignItems: 'center' },
  heroStat: { flex: 1, alignItems: 'center' },
  heroStatSep: { width: 1, height: 30, backgroundColor: 'rgba(255,255,255,0.12)' },
  heroStatValue: { fontSize: 21, fontWeight: '900', color: '#FFFFFF', letterSpacing: -0.3 },
  heroStatUnit: { fontSize: 12, fontWeight: '700', color: 'rgba(209,250,229,0.75)' },
  heroStatLabel: { fontSize: 9.5, fontWeight: '800', color: 'rgba(209,250,229,0.65)', letterSpacing: 1, marginTop: 3 },

  memberCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 14,
    borderWidth: 1,
    borderColor: HAIRLINE,
    marginBottom: 14,
    ...CARD_SHADOW,
  },
  memberIcon: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  memberTitle: { fontSize: 14.5, fontWeight: '800', color: '#0F172A' },
  memberSub: { fontSize: 11.5, color: '#64748B', marginTop: 2 },
  memberCta: { paddingHorizontal: 13, paddingVertical: 9, borderRadius: 999 },
  memberCtaText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  memberGhostBtn: { paddingHorizontal: 13, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: '#A7F3D0', backgroundColor: '#ECFDF5' },
  memberGhostText: { color: '#047857', fontSize: 12, fontWeight: '800' },

  aiCard: { backgroundColor: '#FFFFFF', borderRadius: 22, padding: 16, borderWidth: 1, borderColor: HAIRLINE, marginBottom: 22, ...CARD_SHADOW },
  aiHeader: { flexDirection: 'row', alignItems: 'center', gap: 9, marginBottom: 10 },
  aiIcon: { width: 30, height: 30, borderRadius: 10, backgroundColor: '#ECFDF5', alignItems: 'center', justifyContent: 'center' },
  aiTitle: { flex: 1, fontSize: 13.5, fontWeight: '800', color: '#0B2B22' },
  livePill: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: '#ECFDF5', paddingHorizontal: 9, paddingVertical: 3.5, borderRadius: 999 },
  liveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#10B981' },
  liveText: { fontSize: 10.5, fontWeight: '800', color: '#059669' },
  aiBody: { fontSize: 12.5, color: '#475569', lineHeight: 19 },
  aiQuote: { fontWeight: '800', color: '#065F46' },
  aiFooter: { flexDirection: 'row', alignItems: 'flex-start', gap: 7, backgroundColor: '#F3FAF6', borderRadius: 12, padding: 10, marginTop: 12 },
  aiFooterText: { fontSize: 11.5, color: '#047857', flex: 1, lineHeight: 16, fontWeight: '600' },

  sectionHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, paddingHorizontal: 4 },
  sectionLabel: { fontSize: 11, fontWeight: '800', color: '#64748B', letterSpacing: 1.1 },
  editPill: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#ECFDF5', paddingHorizontal: 11, paddingVertical: 5, borderRadius: 999 },
  editPillText: { fontSize: 12, fontWeight: '800', color: '#059669' },
  measureGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 10, marginBottom: 22 },
  measureTile: {
    width: '31.5%',
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    paddingVertical: 12,
    paddingHorizontal: 11,
    borderWidth: 1,
    borderColor: HAIRLINE,
  },
  measureIcon: { width: 26, height: 26, borderRadius: 9, backgroundColor: '#ECFDF5', alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
  measureLabel: { fontSize: 11, fontWeight: '700', color: '#94A3B8' },
  measureValue: { fontSize: 17, fontWeight: '900', color: '#0F172A', marginTop: 2, letterSpacing: -0.2 },
  measureUnit: { fontSize: 11, fontWeight: '700', color: '#64748B' },

  groupLabel: { fontSize: 11, fontWeight: '800', color: '#64748B', letterSpacing: 1.1, marginBottom: 8, marginLeft: 4 },
  group: { backgroundColor: '#FFFFFF', borderRadius: 20, borderWidth: 1, borderColor: HAIRLINE, marginBottom: 20, overflow: 'hidden', ...CARD_SHADOW },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 13 },
  rowIcon: { width: 34, height: 34, borderRadius: 11, backgroundColor: '#ECFDF5', alignItems: 'center', justifyContent: 'center' },
  rowTitle: { fontSize: 14.5, fontWeight: '700', color: '#0F172A' },
  rowSub: { fontSize: 11.5, color: '#64748B', marginTop: 1, lineHeight: 15 },
  rowDivider: { height: StyleSheet.hairlineWidth, backgroundColor: '#DDE5E1', marginLeft: 60 },
  stateBadge: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  stateOn: { backgroundColor: '#ECFDF5' },
  stateOff: { backgroundColor: '#F1F5F9' },
  stateDot: { width: 8, height: 8, borderRadius: 4 },

  adminCard: { backgroundColor: '#0F172A', borderRadius: 22, padding: 16, marginBottom: 20, ...CARD_SHADOW },
  adminCardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  adminTag: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#059669', paddingHorizontal: 8, paddingVertical: 3.5, borderRadius: 999 },
  adminTagText: { color: '#FFFFFF', fontSize: 10, fontWeight: '800', letterSpacing: 0.6 },
  adminCardTitle: { fontSize: 16, fontWeight: '800', color: '#FFFFFF', marginTop: 6 },
  adminCardSub: { fontSize: 11.5, color: '#94A3B8', marginTop: 2, marginBottom: 6 },
  adminEmptyText: { fontSize: 12, color: '#94A3B8', textAlign: 'center', marginVertical: 12 },
  adminCouponRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: 'rgba(255,255,255,0.06)', borderRadius: 14, padding: 12, marginTop: 8 },
  adminCodeText: { fontSize: 14.5, fontWeight: '800', color: '#6EE7B7', letterSpacing: 0.5 },
  statusDot: { width: 7, height: 7, borderRadius: 3.5 },
  adminDetailSub: { fontSize: 11, color: '#94A3B8', marginTop: 2 },
  adminCountBadge: { backgroundColor: 'rgba(16,185,129,0.15)', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 12, alignItems: 'center' },
  adminCountNumber: { fontSize: 16, fontWeight: '900', color: '#6EE7B7' },
  adminCountLabel: { fontSize: 9.5, color: '#A7F3D0', fontWeight: '700' },

  logoutRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 13 },
  logoutText: { fontSize: 14.5, fontWeight: '800', color: '#DC2626' },
  deleteButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 8, gap: 6, marginTop: -6 },
  deleteButtonText: { fontSize: 12, fontWeight: '600', color: '#94A3B8', textAlign: 'center' },
  versionFooter: { textAlign: 'center', fontSize: 11, color: '#B6C2BD', fontWeight: '600', marginTop: 16, letterSpacing: 0.3 },

  modalOverlay: { flex: 1, backgroundColor: 'rgba(6, 30, 23, 0.5)', justifyContent: 'flex-end' },
  modalCard: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 22,
    paddingTop: 10,
    paddingBottom: Platform.OS === 'ios' ? 40 : 24,
  },
  modalGrabber: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: '#E2E8F0', marginBottom: 14 },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
  modalTitle: { fontSize: 18, fontWeight: '800', color: '#0F172A', letterSpacing: -0.2 },
  modalClose: { width: 30, height: 30, borderRadius: 15, backgroundColor: '#F1F5F9', alignItems: 'center', justifyContent: 'center' },
  inputRow: { flexDirection: 'row', gap: 12, marginBottom: 12 },
  inputLabel: { fontSize: 12, fontWeight: '700', color: '#475569', marginBottom: 6, marginLeft: 2 },
  modalInput: {
    backgroundColor: '#F6FAF8',
    borderWidth: 1,
    borderColor: '#DDE8E2',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: Platform.OS === 'ios' ? 12 : 9,
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
  },
  saveBtn: { borderRadius: 16, paddingVertical: 15, alignItems: 'center', marginTop: 4 },
  saveBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800', letterSpacing: 0.2 },
});

export default ProfileScreen;

// frontend/src/components/PaywallModal.tsx
// DietCo Plus (dietco_plus_monthly · günde 15 mesaj) ve Pro (dietco_pro_monthly · günde 30 mesaj).
// Satın alma/geri yükleme RevenueCat üzerinden yapılır; Plus/Pro yetkisi istemcide DEĞİL,
// backend'in RevenueCat doğrulamasıyla (POST /api/subscription/sync) verilir.
// App Store 3.1.1: kod uygulama içinde girilir, kullanım Apple'ın resmi teklif kodu ekranında tamamlanır.
import React, { useState, useEffect, useCallback } from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Platform,
  ActivityIndicator,
  Alert,
  Linking,
  KeyboardAvoidingView,
  ScrollView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import type { PurchasesPackage } from 'react-native-purchases';
import { useTranslation } from 'react-i18next';

import { useUserStore, SubscriptionTier, resolveSubscriptionTier } from '@/store/userStore';
import {
  loadTierPackages,
  purchaseTier,
  restorePurchases,
} from '@/services/subscription';
import { reconcileSubscription } from '@/services/subscriptionSync';
import { LEGAL_URLS } from '@/constants/legal';
import { OfferCodeRedeem } from '@/components/OfferCodeRedeem';

interface PaywallModalProps {
  visible: boolean;
  onClose: () => void;
  onSuccess?: (tier?: SubscriptionTier) => void;
  initialTier?: 'plus' | 'pro';
}

const COPY = {
  tr: {
    badge: 'PLUS & PRO KOÇLUK PAKETLERİ',
    title: 'Sana Uygun Planı Seç!',
    subtitle: 'Kişisel yapay zekâ beslenme koçunla hedeflerine en uygun planla ilerle.',
    restore: 'Geri Yükle',
    perMonth: '/ ay',
    popular: 'EN POPÜLER',
    plusHighlight: 'Günde 15 AI Koç mesajı',
    proHighlight: 'Günde 30 AI Koç mesajı',
    perChat: 'Sohbet başına en fazla 10 mesaj',
    f1Plus: 'Günde 15 AI Koç mesajı',
    f1Pro: 'Günde 30 AI Koç mesajı',
    f1Desc: 'Her sohbette 10 mesaja kadar kişisel analiz ve öğün kaydı. Mesaj hakların her gece 00:00’da yenilenir.',
    f2: 'Sınırsız günlük beslenme planı',
    f2Desc: '14 günlük ücretsiz dönemden sonra da her gün yeni, kişisel öğün planı.',
    f3: 'Evdeki malzemelerle öğün uyarlama',
    f3Desc: 'Elindeki malzemeleri yaz; sağlık durumun, alerjilerin ve sevmediğin besinler dikkate alınarak uyarlansın.',
    buyPlus: (p: string) => `Plus'a Geç (${p})`,
    buyPro: (p: string) => `Pro'ya Geç (${p})`,
    currentPlan: 'MEVCUT PLANIN',
    includedInPro: 'PRO’YA DAHİL',
    activePlanBtn: (t: string) => `Aktif planın: ${t}`,
    upgradeToPro: (p: string) => `Pro'ya Yükselt (${p})`,
    autoRenew:
      'Abonelik, mevcut dönem bitmeden en az 24 saat önce iptal edilmedikçe her ay aynı ücretle otomatik yenilenir. Ödeme, satın alma onayıyla Apple Kimliği hesabından tahsil edilir. Aboneliğini App Store hesap ayarlarından yönetebilir ve iptal edebilirsin.',
    terms: 'Kullanım Koşulları (EULA)',
    privacy: 'Gizlilik Politikası',
    disclaimer:
      'DietCo kişisel beslenme takibi ve genel bilgilendirme amaçlıdır; tıbbi tanı, tedavi veya diyetisyen danışmanlığı yerine geçmez. Besin değerleri tahminidir; referans:',
    loadErrorTitle: 'Paket Yüklenemedi',
    loadErrorDesc: 'Abonelik paketleri şu an alınamıyor. İnternet bağlantını kontrol edip tekrar dene.',
    pendingTitle: 'Onay Bekleniyor',
    pendingDesc: 'Ödemen mağaza tarafından onaylandığında üyeliğin otomatik olarak etkinleşecek. Birkaç dakika sonra "Geri Yükle"ye dokunabilirsin.',
    welcomeTitle: 'Hoş Geldin! 🎉',
    welcomeDesc: (t: string) => `${t} aboneliğin aktif edildi.`,
    verifyTitle: 'Doğrulama Sürüyor',
    verifyDesc: 'Satın alman başarılı. Üyeliğin sunucuda doğrulanıyor; birkaç saniye içinde aktif olacak. Görünmezse "Geri Yükle"ye dokun.',
    failTitle: 'Satın Alma Başarısız',
    failDesc: 'Ödeme tamamlanamadı.',
    restoredTitle: 'Başarılı',
    restoredDesc: (t: string) => `${t} aboneliğin geri yüklendi.`,
    notFoundTitle: 'Bulunamadı',
    notFoundDesc: 'Bu Apple Kimliğine ait aktif bir Plus veya Pro aboneliği bulunamadı.',
    restoreFailTitle: 'Hata',
    restoreFailDesc: 'Geri yükleme başarısız: ',
  },
  en: {
    badge: 'PLUS & PRO COACHING PLANS',
    title: 'Choose Your Plan!',
    subtitle: 'Reach your goals faster with your personal AI nutrition coach.',
    restore: 'Restore',
    perMonth: '/ month',
    popular: 'MOST POPULAR',
    plusHighlight: '15 AI Coach messages per day',
    proHighlight: '30 AI Coach messages per day',
    perChat: 'Up to 10 messages per chat',
    f1Plus: '15 AI Coach messages per day',
    f1Pro: '30 AI Coach messages per day',
    f1Desc: 'Personal analysis and food logging, up to 10 messages per chat. Renews every night at 00:00 (Istanbul).',
    f2: 'Unlimited daily meal plans',
    f2Desc: 'A fresh personal meal plan every day, even after the 14-day free period.',
    f3: 'Meal customization from your pantry',
    f3Desc: 'List what you have; meals respect your health conditions, allergies and disliked foods.',
    buyPlus: (p: string) => `Get Plus (${p})`,
    buyPro: (p: string) => `Get Pro (${p})`,
    currentPlan: 'CURRENT PLAN',
    includedInPro: 'INCLUDED IN PRO',
    activePlanBtn: (t: string) => `Your plan: ${t}`,
    upgradeToPro: (p: string) => `Upgrade to Pro (${p})`,
    autoRenew:
      'Subscription renews automatically every month at the same price unless cancelled at least 24 hours before the end of the current period. Payment is charged to your Apple ID at confirmation of purchase. Manage or cancel anytime in your App Store account settings.',
    terms: 'Terms of Use (EULA)',
    privacy: 'Privacy Policy',
    disclaimer:
      'DietCo is for personal nutrition tracking and general information only; it does not replace medical diagnosis, treatment or a dietitian. Nutrition values are estimates; reference:',
    loadErrorTitle: 'Plans Unavailable',
    loadErrorDesc: 'Subscription plans could not be loaded. Check your connection and try again.',
    pendingTitle: 'Awaiting Approval',
    pendingDesc: 'Your membership will activate automatically once the store approves the payment. You can tap "Restore" in a few minutes.',
    welcomeTitle: 'Welcome! 🎉',
    welcomeDesc: (t: string) => `Your ${t} subscription is active.`,
    verifyTitle: 'Verifying',
    verifyDesc: 'Purchase successful. Your membership is being verified and will be active in a few seconds. If not, tap "Restore".',
    failTitle: 'Purchase Failed',
    failDesc: 'The payment could not be completed.',
    restoredTitle: 'Success',
    restoredDesc: (t: string) => `Your ${t} subscription has been restored.`,
    notFoundTitle: 'Not Found',
    notFoundDesc: 'No active Plus or Pro subscription was found for this Apple ID.',
    restoreFailTitle: 'Error',
    restoreFailDesc: 'Restore failed: ',
  },
};

const tierLabel = (t: string) => (t === 'plus' ? 'DietCo Plus' : 'DietCo Pro');

export function PaywallModal({ visible, onClose, onSuccess, initialTier = 'pro' }: PaywallModalProps) {
  const { i18n } = useTranslation();
  const lang: 'tr' | 'en' = String(i18n.language || 'tr').startsWith('en') ? 'en' : 'tr';
  const c = COPY[lang];

  const [selectedTier, setSelectedTier] = useState<'plus' | 'pro'>(initialTier);
  const [loading, setLoading] = useState(false);
  const [loadingOfferings, setLoadingOfferings] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [plusPackage, setPlusPackage] = useState<PurchasesPackage | null>(null);
  const [proPackage, setProPackage] = useState<PurchasesPackage | null>(null);

  // Global store'daki mevcut plan: Plus kullanıcıya Plus, Pro kullanıcıya hiçbir plan satılmaz
  const currentTier = resolveSubscriptionTier(useUserStore((s) => s.user));
  const RANK = { free: 0, plus: 1, pro: 2 } as const;
  const isOwnedOrLower = (t: 'plus' | 'pro') => RANK[t] <= RANK[currentTier];

  const loadOfferings = useCallback(async () => {
    setLoadingOfferings(true);
    try {
      const pkgs = await loadTierPackages();
      setPlusPackage(pkgs.plus);
      setProPackage(pkgs.pro);
      return pkgs;
    } catch (e) {
      console.log('Abonelik paketleri alınamadı:', e);
      setPlusPackage(null);
      setProPackage(null);
      return { plus: null, pro: null };
    } finally {
      setLoadingOfferings(false);
    }
  }, []);

  useEffect(() => {
    if (visible) {
      setSelectedTier(currentTier === 'plus' ? 'pro' : initialTier);
      loadOfferings();
    }
  }, [visible, initialTier, currentTier, loadOfferings]);

  // Mağaza onayından sonra yetkiyi SUNUCUDA doğrulat; sonuç global store'a yazılır ve tüm ekranlar
  // (ChatScreen rozeti ve kotası, Profil) anında güncellenir. RevenueCat gecikirse mağazanın onayladığı
  // plan hemen gösterilir, sunucu arka planda doğrulayana kadar otomatik yeniden denenir.
  const applyVerifiedTier = async (storeTier: 'free' | 'plus' | 'pro', mode: 'purchase' | 'restore') => {
    const r = await reconcileSubscription({ storeTier: storeTier !== 'free' ? storeTier : null });
    const shown = r.tier;
    if (shown === 'plus' || shown === 'pro') {
      try {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      } catch (_) {}
      if (mode === 'purchase') {
        Alert.alert(
          r.pendingVerification ? c.verifyTitle : c.welcomeTitle,
          r.pendingVerification ? c.verifyDesc : c.welcomeDesc(tierLabel(shown))
        );
      } else {
        Alert.alert(c.restoredTitle, c.restoredDesc(tierLabel(shown)));
      }
      onSuccess?.(shown);
      onClose();
      return true;
    }
    return false;
  };

  const handlePurchase = async () => {
    if (isOwnedOrLower(selectedTier)) return;
    setLoading(true);
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    } catch (_) {}

    try {
      const pkgs = plusPackage && proPackage ? { plus: plusPackage, pro: proPackage } : await loadOfferings();
      const pkg = selectedTier === 'plus' ? pkgs.plus : pkgs.pro;
      if (!pkg) {
        Alert.alert(c.loadErrorTitle, c.loadErrorDesc);
        return;
      }
      const { storeTier } = await purchaseTier(selectedTier, pkg);
      const activated = await applyVerifiedTier(storeTier, 'purchase');
      if (!activated) Alert.alert(c.pendingTitle, c.pendingDesc);
    } catch (e: any) {
      if (!e?.userCancelled) {
        Alert.alert(c.failTitle, e?.message || c.failDesc);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleRestore = async () => {
    setRestoring(true);
    try {
      const { storeTier } = await restorePurchases();
      const activated = await applyVerifiedTier(storeTier, 'restore');
      if (!activated) Alert.alert(c.notFoundTitle, c.notFoundDesc);
    } catch (e: any) {
      Alert.alert(c.restoreFailTitle, c.restoreFailDesc + (e?.message || ''));
    } finally {
      setRestoring(false);
    }
  };

  // Teklif kodu mağazada kullanılıp uygulamaya dönülünce: sunucuda doğrulanmış sonucu uygula
  const handleOfferRedeemed = async () => {
    const r = await reconcileSubscription();
    if (r.tier === 'plus' || r.tier === 'pro') {
      const tier = r.tier;
      // Başarı mesajı görünsün, ardından paywall kapansın
      setTimeout(() => {
        onSuccess?.(tier);
        onClose();
      }, 1800);
    }
  };

  const plusPrice = plusPackage?.product.priceString || '₺179,99';
  const proPrice = proPackage?.product.priceString || '₺359,99';
  const activeDisplayPrice = selectedTier === 'plus' ? plusPrice : proPrice;

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.overlay}>
        <View style={styles.sheet}>
          <View style={styles.topRow}>
            <TouchableOpacity onPress={handleRestore} disabled={restoring || loading}>
              {restoring ? (
                <ActivityIndicator size="small" color="#059669" />
              ) : (
                <Text style={styles.restoreText}>{c.restore}</Text>
              )}
            </TouchableOpacity>

            <TouchableOpacity style={styles.closeBtn} onPress={onClose} accessibilityLabel="Close">
              <Ionicons name="close" size={22} color="#6B7280" />
            </TouchableOpacity>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} bounces={false} keyboardShouldPersistTaps="handled">
            <View style={styles.badge}>
              <Ionicons name="sparkles" size={14} color="#059669" />
              <Text style={styles.badgeText}>{c.badge}</Text>
            </View>

            <Text style={styles.title}>{c.title}</Text>
            <Text style={styles.subtitle}>{c.subtitle}</Text>

            <View style={styles.planCardsRow}>
              <TouchableOpacity
                activeOpacity={0.85}
                onPress={() => {
                  if (isOwnedOrLower('plus')) return;
                  try {
                    Haptics.selectionAsync();
                  } catch (_) {}
                  setSelectedTier('plus');
                }}
                disabled={isOwnedOrLower('plus')}
                style={[styles.planCard, selectedTier === 'plus' && styles.planCardActive, isOwnedOrLower('plus') && styles.planCardOwned]}
              >
                {isOwnedOrLower('plus') && (
                  <View style={styles.ownedBadge}>
                    <Text style={styles.ownedBadgeText}>{currentTier === 'plus' ? c.currentPlan : c.includedInPro}</Text>
                  </View>
                )}
                <View style={styles.planHeaderRow}>
                  <Text style={styles.planName}>DietCo Plus</Text>
                  <View style={[styles.radioCircle, selectedTier === 'plus' && styles.radioCircleActive]}>
                    {selectedTier === 'plus' && <View style={styles.radioDot} />}
                  </View>
                </View>
                <View style={styles.planPriceRow}>
                  <Text style={styles.planPrice}>{loadingOfferings ? '...' : plusPrice}</Text>
                  <Text style={styles.planPeriod}>{c.perMonth}</Text>
                </View>
                <Text style={styles.planHighlight}>{c.plusHighlight}</Text>
                <Text style={styles.planSubHighlight}>{c.perChat}</Text>
              </TouchableOpacity>

              <TouchableOpacity
                activeOpacity={0.85}
                onPress={() => {
                  try {
                    Haptics.selectionAsync();
                  } catch (_) {}
                  setSelectedTier('pro');
                }}
                disabled={isOwnedOrLower('pro')}
                style={[styles.planCard, selectedTier === 'pro' && styles.planCardActive, isOwnedOrLower('pro') && styles.planCardOwned]}
              >
                {isOwnedOrLower('pro') ? (
                  <View style={styles.ownedBadge}>
                    <Text style={styles.ownedBadgeText}>{c.currentPlan}</Text>
                  </View>
                ) : (
                  <View style={styles.popularBadge}>
                    <Text style={styles.popularBadgeText}>{c.popular}</Text>
                  </View>
                )}
                <View style={styles.planHeaderRow}>
                  <Text style={styles.planName}>DietCo Pro</Text>
                  <View style={[styles.radioCircle, selectedTier === 'pro' && styles.radioCircleActive]}>
                    {selectedTier === 'pro' && <View style={styles.radioDot} />}
                  </View>
                </View>
                <View style={styles.planPriceRow}>
                  <Text style={styles.planPrice}>{loadingOfferings ? '...' : proPrice}</Text>
                  <Text style={styles.planPeriod}>{c.perMonth}</Text>
                </View>
                <Text style={styles.planHighlight}>{c.proHighlight}</Text>
                <Text style={styles.planSubHighlight}>{c.perChat}</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.features}>
              <FeatureItem title={selectedTier === 'plus' ? c.f1Plus : c.f1Pro} desc={c.f1Desc} />
              <FeatureItem title={c.f2} desc={c.f2Desc} />
              <FeatureItem title={c.f3} desc={c.f3Desc} />
            </View>

            <TouchableOpacity
              style={[
                styles.buyBtn,
                (loading || loadingOfferings) && { opacity: 0.7 },
                isOwnedOrLower(selectedTier) && styles.buyBtnOwned,
              ]}
              onPress={handlePurchase}
              disabled={loading || loadingOfferings || isOwnedOrLower(selectedTier)}
              activeOpacity={0.85}
            >
              {loading ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.buyBtnText}>
                  {isOwnedOrLower(selectedTier)
                    ? c.activePlanBtn(tierLabel(currentTier === 'pro' ? 'pro' : 'plus'))
                    : selectedTier === 'plus'
                      ? c.buyPlus(activeDisplayPrice)
                      : currentTier === 'plus'
                        ? c.upgradeToPro(activeDisplayPrice)
                        : c.buyPro(activeDisplayPrice)}
                </Text>
              )}
            </TouchableOpacity>

            <View style={styles.couponSectionWrapper}>
              <OfferCodeRedeem variant="row" onRedeemed={handleOfferRedeemed} />
            </View>

            <Text style={styles.guaranteeText}>{c.autoRenew}</Text>

            <View style={styles.legalLinks}>
              <TouchableOpacity onPress={() => Linking.openURL(LEGAL_URLS.terms)}>
                <Text style={styles.legalText}>{c.terms}</Text>
              </TouchableOpacity>
              <Text style={styles.legalDot}>•</Text>
              <TouchableOpacity onPress={() => Linking.openURL(LEGAL_URLS.privacy)}>
                <Text style={styles.legalText}>{c.privacy}</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.medicalDisclaimerContainer}>
              <Text style={styles.medicalDisclaimerText}>
                {c.disclaimer}{' '}
                <Text style={styles.medicalSourceLink} onPress={() => Linking.openURL(LEGAL_URLS.nutritionSource)}>
                  USDA FoodData Central
                </Text>
                .
              </Text>
            </View>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function FeatureItem({ title, desc }: { title: string; desc: string }) {
  return (
    <View style={styles.featureRow}>
      <View style={styles.checkIcon}>
        <Ionicons name="checkmark" size={14} color="#FFFFFF" />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.featureTitle}>{title}</Text>
        <Text style={styles.featureDesc}>{desc}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: 22,
    paddingBottom: Platform.OS === 'ios' ? 36 : 20,
    maxHeight: '92%',
  },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  restoreText: { fontSize: 13, fontWeight: '700', color: '#059669' },
  closeBtn: { padding: 4 },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', backgroundColor: '#ECFDF5', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 20, marginBottom: 8 },
  badgeText: { color: '#059669', fontSize: 11, fontWeight: '800' },
  title: { fontSize: 22, fontWeight: '900', color: '#111827', lineHeight: 26 },
  subtitle: { fontSize: 12.5, color: '#6B7280', marginTop: 4, lineHeight: 17 },

  planCardsRow: { flexDirection: 'row', gap: 10, marginTop: 14 },
  planCard: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    borderRadius: 18,
    padding: 12,
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    position: 'relative',
  },
  planCardOwned: { opacity: 0.6, backgroundColor: '#F1F5F9', borderColor: '#CBD5E1' },
  ownedBadge: {
    position: 'absolute',
    top: -9,
    left: 10,
    backgroundColor: '#475569',
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 7,
    zIndex: 2,
  },
  ownedBadgeText: { color: '#FFFFFF', fontSize: 8.5, fontWeight: '900', letterSpacing: 0.5 },
  buyBtnOwned: { backgroundColor: '#94A3B8' },
  planCardActive: {
    backgroundColor: '#ECFDF5',
    borderColor: '#059669',
  },
  popularBadge: {
    position: 'absolute',
    top: -9,
    right: 10,
    backgroundColor: '#059669',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  popularBadgeText: { color: '#FFFFFF', fontSize: 8.5, fontWeight: '900', letterSpacing: 0.5 },
  planHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  planName: { fontSize: 13.5, fontWeight: '900', color: '#0F172A' },
  radioCircle: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    borderColor: '#CBD5E1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioCircleActive: { borderColor: '#059669' },
  radioDot: { width: 9, height: 9, borderRadius: 4.5, backgroundColor: '#059669' },
  planPriceRow: { flexDirection: 'row', alignItems: 'baseline', gap: 3, marginBottom: 4 },
  planPrice: { fontSize: 18, fontWeight: '900', color: '#111827' },
  planPeriod: { fontSize: 11, color: '#6B7280', fontWeight: '600' },
  planHighlight: { fontSize: 11.5, fontWeight: '800', color: '#059669', marginTop: 2 },
  planSubHighlight: { fontSize: 10, color: '#64748B', marginTop: 2 },

  features: { gap: 10, marginVertical: 14 },
  featureRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  checkIcon: { width: 20, height: 20, borderRadius: 10, backgroundColor: '#059669', alignItems: 'center', justifyContent: 'center' },
  featureTitle: { fontSize: 12.5, fontWeight: '800', color: '#111827' },
  featureDesc: { fontSize: 11, color: '#6B7280', marginTop: 1 },

  buyBtn: { backgroundColor: '#059669', borderRadius: 16, paddingVertical: 14, alignItems: 'center' },
  buyBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },

  couponSectionWrapper: { marginTop: 14, width: '100%' },

  guaranteeText: { textAlign: 'center', fontSize: 10.5, color: '#9CA3AF', marginTop: 10, lineHeight: 14 },
  legalLinks: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8, marginTop: 10 },
  legalText: { fontSize: 11, color: '#6B7280', textDecorationLine: 'underline' },
  legalDot: { fontSize: 11, color: '#9CA3AF' },
  medicalDisclaimerContainer: { marginTop: 8, paddingHorizontal: 6 },
  medicalDisclaimerText: { fontSize: 9.5, color: '#9CA3AF', textAlign: 'center', lineHeight: 13 },
  medicalSourceLink: { color: '#059669', textDecorationLine: 'underline', fontWeight: '600' },
});
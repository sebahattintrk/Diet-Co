import React, { useState, useEffect, useRef, useCallback } from 'react';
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
  TextInput,
  KeyboardAvoidingView,
  ScrollView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import Purchases, { PurchasesPackage, CustomerInfo } from 'react-native-purchases';

import { api } from '@/api/client';
import { useUserStore, SubscriptionTier } from '@/store/userStore';

interface PaywallModalProps {
  visible: boolean;
  onClose: () => void;
  onSuccess?: (tier?: SubscriptionTier) => void;
  initialTier?: 'plus' | 'pro';
}

const TERMS_URL = 'https://www.apple.com/legal/internet-services/itunes/dev/stdeula/';
const PRIVACY_URL = 'https://dietcoapp.com/privacy.html';
const MEDICAL_SOURCES_URL = 'https://fdc.nal.usda.gov/';

function resolveEntitledTier(customerInfo: CustomerInfo | null | undefined): SubscriptionTier | null {
  const active = customerInfo?.entitlements?.active;
  if (!active) return null;
  if (active['diet_co_pro'] || active['pro']) return 'pro';
  if (active['diet_co_plus'] || active['plus']) return 'plus';
  return null;
}

export function PaywallModal({
  visible,
  onClose,
  onSuccess,
  initialTier = 'pro',
}: PaywallModalProps) {
  const [selectedTier, setSelectedTier] = useState<'plus' | 'pro'>(initialTier);
  const [loading, setLoading] = useState(false);
  const [loadingOfferings, setLoadingOfferings] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [plusPackage, setPlusPackage] = useState<PurchasesPackage | null>(null);
  const [proPackage, setProPackage] = useState<PurchasesPackage | null>(null);

  // Kupon State'leri
  const [showCouponInput, setShowCouponInput] = useState(false);
  const [couponCode, setCouponCode] = useState('');
  const [redeemingCoupon, setRedeemingCoupon] = useState(false);
  const [isDiscountApplied, setIsDiscountApplied] = useState(false);

  // Kupon kodunu hafızada garanti tutan ref (state kaybını önler)
  const activeCouponRef = useRef<string>('');

  const user = useUserStore((s: any) => s.user);
  const setUser = useUserStore((s: any) => s.setUser);
  const setSubscriptionTier = useUserStore((s: any) => s.setSubscriptionTier);

  const loadOfferings = useCallback(async () => {
    setLoadingOfferings(true);
    try {
      const offerings = await Purchases.getOfferings();
      const allPackages = offerings.current?.availablePackages || [];

      const foundPlus =
        allPackages.find((p) =>
          /plus|179/i.test(`${p.identifier} ${p.product.identifier}`)
        ) || null;

      const foundPro =
        allPackages.find((p) =>
          /pro|359/i.test(`${p.identifier} ${p.product.identifier}`)
        ) ||
        allPackages.find((p) => p.packageType === 'MONTHLY') ||
        allPackages[0] ||
        null;

      setPlusPackage(foundPlus);
      setProPackage(foundPro);
      return { plus: foundPlus, pro: foundPro };
    } catch (e) {
      console.log('Fiyat çekilemedi (Expo Go veya mağaza yapılandırması eksik):', e);
      setPlusPackage(null);
      setProPackage(null);
      return { plus: null, pro: null };
    } finally {
      setLoadingOfferings(false);
    }
  }, []);

  // Paketleri Yükle
  useEffect(() => {
    if (visible) {
      setSelectedTier(initialTier);
      setIsDiscountApplied(false);
      activeCouponRef.current = '';
      loadOfferings();
    } else {
      setShowCouponInput(false);
      setCouponCode('');
    }
  }, [visible, initialTier, loadOfferings]);

  // Satın Alındığında Kupon Kullanımını Backend'e Kaydet
  const triggerRecordUsage = async () => {
    const currentCode = activeCouponRef.current;
    if (!currentCode) return;

    try {
      await api.post('/api/coupon/record-usage', {
        code: currentCode,
        userId: user?.id,
      });
    } catch (err: any) {
      console.log('Kupon kayıt hatası:', err?.response?.data || err.message);
    }
  };

  // Mağaza yetkisi doğrulandıktan sonra uygulama durumunu güncelle
  const finalizeTierActivation = async (
    customerInfo: CustomerInfo,
    tier: 'plus' | 'pro'
  ) => {
    if (typeof setSubscriptionTier === 'function') {
      await setSubscriptionTier(tier);
    }
    if (user && typeof setUser === 'function') {
      await setUser({
        ...user,
        subscription_tier: tier,
        isPro: tier === 'pro',
        is_premium: true,
      });
    }

    try {
      if (user?.id) {
        await api.post(`/api/premium/upgrade/${user.id}`, { tier });
      }
      await api.post('/api/auth/sync-subscription', {
        userId: user?.id,
        tier,
        originalAppUserId: customerInfo.originalAppUserId,
        activeEntitlements: Object.keys(customerInfo.entitlements.active || {}),
      });
    } catch (_) {
      // Backend senkronizasyonu opsiyonel/arka planda yürür; mağaza onayı esas alınır
    }

    await triggerRecordUsage();

    try {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (_) {}

    const tierLabel = tier === 'plus' ? 'DietCo Plus' : 'DietCo Pro';
    Alert.alert('Hoş Geldin! 🎉', `${tierLabel} aboneliğin başarıyla aktif edildi.`);
    if (onSuccess) onSuccess(tier);
    onClose();
  };

  // Gerçek Mağaza Satın Alma Akışı (RevenueCat)
  const handlePurchase = async () => {
    setLoading(true);
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    } catch (_) {}

    try {
      const currentPkgs =
        plusPackage || proPackage ? { plus: plusPackage, pro: proPackage } : await loadOfferings();
      const pkgToBuy =
        selectedTier === 'plus'
          ? currentPkgs.plus || currentPkgs.pro
          : currentPkgs.pro || currentPkgs.plus;

      if (!pkgToBuy) {
        Alert.alert(
          'Paket Yüklenemedi',
          'Abonelik paketi şu an alınamıyor. Uygulamayı Expo Go yerine App Store / TestFlight veya geliştirme derlemesi üzerinden açtığından ve mağaza bağlantısının aktif olduğundan emin ol.'
        );
        return;
      }

      const { customerInfo } = await Purchases.purchasePackage(pkgToBuy);
      const entitledTier = resolveEntitledTier(customerInfo);

      if (!entitledTier) {
        Alert.alert(
          'Onay Bekleniyor',
          'Ödeme işlemi tamamlandı ancak üyelik yetkisi henüz aktif görünmüyor. "Geri Yükle" butonuna dokunarak tekrar kontrol edebilirsin.'
        );
        return;
      }

      const finalTier: 'plus' | 'pro' = entitledTier === 'plus' ? 'plus' : selectedTier;
      await finalizeTierActivation(customerInfo, finalTier);
    } catch (e: any) {
      if (!e?.userCancelled) {
        Alert.alert('Satın Alma Başarısız', e?.message || 'Ödeme tamamlanamadı.');
      }
    } finally {
      setLoading(false);
    }
  };

  // Kupon Uygulama (Sadece indirim paketini/fiyat bilgisini uygular)
  const handleApplyCoupon = async () => {
    const codeToApply = couponCode.trim().toUpperCase();
    if (!codeToApply) {
      Alert.alert('Uyarı', 'Lütfen geçerli bir kupon kodu giriniz.');
      return;
    }

    setRedeemingCoupon(true);
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    } catch (_) {}

    try {
      const res = await api.post('/api/coupon/apply-discount', {
        code: codeToApply,
        userId: user?.id,
      });

      if (res.data?.success) {
        activeCouponRef.current = codeToApply;
        setIsDiscountApplied(true);
        setShowCouponInput(false);

        try {
          const offerings = await Purchases.getOfferings();
          const discOffering = offerings.all['monthly_discount_99'];
          if (discOffering && discOffering.availablePackages && discOffering.availablePackages.length > 0) {
            if (selectedTier === 'plus') {
              setPlusPackage(discOffering.availablePackages[0]);
            } else {
              setProPackage(discOffering.availablePackages[0]);
            }
          }
        } catch (rcErr) {
          console.log('RevenueCat indirimli paket yüklenemedi:', rcErr);
        }

        try {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        } catch (_) {}

        Alert.alert('Kupon Uygulandı! 🎉', 'Özel indirim kodun kaydedildi. Ödeme adımında geçerli paket fiyatını görebilirsin.');
      }
    } catch (err: any) {
      const msg = err?.response?.data?.error || 'Kupon uygulanamadı.';
      Alert.alert('Kupon Hatası', msg);
    } finally {
      setRedeemingCoupon(false);
    }
  };

  // Satın Alımları Geri Yükle
  const handleRestore = async () => {
    setRestoring(true);
    try {
      const customerInfo = await Purchases.restorePurchases();
      const restoredTier = resolveEntitledTier(customerInfo);
      if (restoredTier && restoredTier !== 'free') {
        if (typeof setSubscriptionTier === 'function') {
          await setSubscriptionTier(restoredTier);
        }
        if (user && typeof setUser === 'function') {
          await setUser({
            ...user,
            subscription_tier: restoredTier,
            isPro: restoredTier === 'pro',
            is_premium: true,
          });
        }
        Alert.alert('Başarılı', 'Aboneliğiniz başarıyla geri yüklendi!');
        if (onSuccess) onSuccess(restoredTier);
        onClose();
      } else {
        Alert.alert('Bulunamadı', 'Bu hesaba ait aktif bir Plus veya Pro aboneliği bulunamadı.');
      }
    } catch (e: any) {
      Alert.alert('Hata', 'Geri yükleme işlemi başarısız: ' + (e?.message || 'Bilinmeyen hata'));
    } finally {
      setRestoring(false);
    }
  };

  const plusPrice = plusPackage?.product.priceString || '₺179,99';
  const proPrice = proPackage?.product.priceString || '₺359,99';
  const activeDisplayPrice = selectedTier === 'plus' ? plusPrice : proPrice;

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.overlay}
      >
        <View style={styles.sheet}>
          <View style={styles.topRow}>
            <TouchableOpacity onPress={handleRestore} disabled={restoring || loading}>
              {restoring ? (
                <ActivityIndicator size="small" color="#059669" />
              ) : (
                <Text style={styles.restoreText}>Geri Yükle</Text>
              )}
            </TouchableOpacity>

            <TouchableOpacity style={styles.closeBtn} onPress={onClose}>
              <Ionicons name="close" size={22} color="#6B7280" />
            </TouchableOpacity>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} bounces={false}>
            <View style={styles.badge}>
              <Ionicons name="sparkles" size={14} color="#059669" />
              <Text style={styles.badgeText}>PLUS & PRO KOÇLUK PAKETLERİ</Text>
            </View>

            <Text style={styles.title}>Sana Uygun Planı Seç!</Text>
            <Text style={styles.subtitle}>
              Kişisel yapay zeka diyetisyeninle hedeflerine en uygun planla ilerle.
            </Text>

            {/* Paket Seçim Kartları (Plus & Pro) */}
            <View style={styles.planCardsRow}>
              {/* PLUS KARTI */}
              <TouchableOpacity
                activeOpacity={0.85}
                onPress={() => {
                  try {
                    Haptics.selectionAsync();
                  } catch (_) {}
                  setSelectedTier('plus');
                }}
                style={[
                  styles.planCard,
                  selectedTier === 'plus' && styles.planCardActive,
                ]}
              >
                <View style={styles.planHeaderRow}>
                  <Text style={styles.planName}>DietCo Plus</Text>
                  <View
                    style={[
                      styles.radioCircle,
                      selectedTier === 'plus' && styles.radioCircleActive,
                    ]}
                  >
                    {selectedTier === 'plus' && <View style={styles.radioDot} />}
                  </View>
                </View>

                <View style={styles.planPriceRow}>
                  <Text style={styles.planPrice}>
                    {loadingOfferings ? '...' : plusPrice}
                  </Text>
                  <Text style={styles.planPeriod}>/ ay</Text>
                </View>

                <Text style={styles.planHighlight}>Günde 15 AI Sohbet</Text>
                <Text style={styles.planSubHighlight}>Sohbet başı maks. 10 konuşma</Text>
              </TouchableOpacity>

              {/* PRO KARTI */}
              <TouchableOpacity
                activeOpacity={0.85}
                onPress={() => {
                  try {
                    Haptics.selectionAsync();
                  } catch (_) {}
                  setSelectedTier('pro');
                }}
                style={[
                  styles.planCard,
                  selectedTier === 'pro' && styles.planCardActive,
                ]}
              >
                <View style={styles.popularBadge}>
                  <Text style={styles.popularBadgeText}>EN POPÜLER</Text>
                </View>

                <View style={styles.planHeaderRow}>
                  <Text style={styles.planName}>DietCo Pro</Text>
                  <View
                    style={[
                      styles.radioCircle,
                      selectedTier === 'pro' && styles.radioCircleActive,
                    ]}
                  >
                    {selectedTier === 'pro' && <View style={styles.radioDot} />}
                  </View>
                </View>

                <View style={styles.planPriceRow}>
                  <Text style={styles.planPrice}>
                    {loadingOfferings ? '...' : proPrice}
                  </Text>
                  <Text style={styles.planPeriod}>/ ay</Text>
                </View>

                <Text style={styles.planHighlight}>Günde 30 AI Sohbet</Text>
                <Text style={styles.planSubHighlight}>Sohbet başı maks. 10 konuşma</Text>
              </TouchableOpacity>
            </View>

            {/* Seçili Pakete Göre Özellik Listesi */}
            <View style={styles.features}>
              <FeatureItem
                title={
                  selectedTier === 'plus'
                    ? 'Günlük 15 AI Koç Mesaj Hakkı'
                    : 'Günlük 30 AI Koç Mesaj Hakkı'
                }
                desc="Her sohbet oturumunda 10 konuşmaya kadar kesintisiz analiz!"
              />
              <FeatureItem
                title="Akıllı Öğün Değişimi & Kriz Modu"
                desc="Dışarıda yemek ve kaçamak anlarında anında kalori dengeleme!"
              />
              <FeatureItem
                title={
                  selectedTier === 'plus'
                    ? 'Kişisel Beslenme & Alerji Koruması'
                    : 'Haftalık AI Raporu & Hedef Simülasyonu'
                }
                desc={
                  selectedTier === 'plus'
                    ? 'Çölyak, diyabet, laktoz ve bütçe tercihlerine %100 uyum!'
                    : 'Gelişim hızına göre hedef tarih tahmini ve haftalık detaylı koçluk!'
                }
              />
              <FeatureItem
                title="Apple Watch Canlı Senkronizasyon"
                desc="Saatten sesli öğün ve tek dokunuşla su takibi!"
              />
            </View>

            {isDiscountApplied && (
              <View style={styles.couponActiveBanner}>
                <Ionicons name="pricetag" size={14} color="#059669" />
                <Text style={styles.couponActiveText}>
                  KUPON AKTİF ({activeCouponRef.current})
                </Text>
              </View>
            )}

            {/* Satın Al Butonu */}
            <TouchableOpacity
              style={[styles.buyBtn, (loading || loadingOfferings) && { opacity: 0.7 }]}
              onPress={handlePurchase}
              disabled={loading || loadingOfferings}
              activeOpacity={0.85}
            >
              {loading ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.buyBtnText}>
                  {selectedTier === 'plus'
                    ? `Plus'a Geç (${activeDisplayPrice})`
                    : `Pro'ya Geç (${activeDisplayPrice})`}
                </Text>
              )}
            </TouchableOpacity>

            {/* Kupon / Promosyon Kodu Açılır Bölümü */}
            <View style={styles.couponSectionWrapper}>
              {!showCouponInput ? (
                <TouchableOpacity
                  onPress={() => setShowCouponInput(true)}
                  style={styles.openCouponBtn}
                  activeOpacity={0.7}
                >
                  <Ionicons name="gift-outline" size={15} color="#059669" />
                  <Text style={styles.openCouponText}>
                    {isDiscountApplied ? 'Başka Bir Kupon Kodu Gir' : 'Promosyon veya Kupon Kodun mu var?'}
                  </Text>
                </TouchableOpacity>
              ) : (
                <View style={styles.couponInputContainer}>
                  <TextInput
                    placeholder="Kupon Kodunu Girin (örn: DIETCO20)"
                    placeholderTextColor="#94A3B8"
                    value={couponCode}
                    onChangeText={(t) => setCouponCode(t.toUpperCase())}
                    autoCapitalize="characters"
                    style={styles.couponInput}
                    editable={!redeemingCoupon}
                  />
                  <TouchableOpacity
                    style={[styles.applyCouponBtn, redeemingCoupon && { opacity: 0.7 }]}
                    onPress={handleApplyCoupon}
                    disabled={redeemingCoupon}
                  >
                    {redeemingCoupon ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <Text style={styles.applyCouponBtnText}>Uygula</Text>
                    )}
                  </TouchableOpacity>
                </View>
              )}
            </View>

            <Text style={styles.guaranteeText}>
              Abonelik her ay otomatik yenilenir. İstediğin an mağaza ayarlarından iptal edebilirsin.
            </Text>

            <View style={styles.legalLinks}>
              <TouchableOpacity onPress={() => Linking.openURL(TERMS_URL)}>
                <Text style={styles.legalText}>Kullanım Koşulları (EULA)</Text>
              </TouchableOpacity>
              <Text style={styles.legalDot}>•</Text>
              <TouchableOpacity onPress={() => Linking.openURL(PRIVACY_URL)}>
                <Text style={styles.legalText}>Gizlilik Politikası</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.medicalDisclaimerContainer}>
              <Text style={styles.medicalDisclaimerText}>
                DietCo yalnızca kişisel beslenme takibi amaçlıdır; tıbbi tanı veya tedavi niteliği taşımaz. Besin ve kalori referansları{' '}
                <Text
                  style={styles.medicalSourceLink}
                  onPress={() => Linking.openURL(MEDICAL_SOURCES_URL)}
                >
                  USDA FoodData Central
                </Text>
                {' '}veritabanına dayanmaktadır.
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

  couponActiveBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    paddingVertical: 6,
    borderRadius: 10,
    marginBottom: 10,
  },
  couponActiveText: { fontSize: 11, fontWeight: '800', color: '#059669' },

  buyBtn: { backgroundColor: '#059669', borderRadius: 16, paddingVertical: 14, alignItems: 'center' },
  buyBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },

  couponSectionWrapper: { marginTop: 12, alignItems: 'center', width: '100%' },
  openCouponBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 4 },
  openCouponText: { fontSize: 12.5, color: '#059669', fontWeight: '700', textDecorationLine: 'underline' },
  couponInputContainer: { flexDirection: 'row', width: '100%', gap: 8, marginTop: 4 },
  couponInput: { flex: 1, height: 44, borderWidth: 1.5, borderColor: '#E2E8F0', borderRadius: 12, paddingHorizontal: 12, fontSize: 14, fontWeight: '800', letterSpacing: 1.5, color: '#0F172A', backgroundColor: '#F8FAFC', textAlign: 'center' },
  applyCouponBtn: { backgroundColor: '#059669', paddingHorizontal: 18, height: 44, borderRadius: 12, justifyContent: 'center', alignItems: 'center' },
  applyCouponBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },

  guaranteeText: { textAlign: 'center', fontSize: 10.5, color: '#9CA3AF', marginTop: 10, lineHeight: 14 },
  legalLinks: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8, marginTop: 10 },
  legalText: { fontSize: 11, color: '#6B7280', textDecorationLine: 'underline' },
  legalDot: { fontSize: 11, color: '#9CA3AF' },
  medicalDisclaimerContainer: { marginTop: 8, paddingHorizontal: 6 },
  medicalDisclaimerText: { fontSize: 9.5, color: '#9CA3AF', textAlign: 'center', lineHeight: 13 },
  medicalSourceLink: { color: '#059669', textDecorationLine: 'underline', fontWeight: '600' },
});
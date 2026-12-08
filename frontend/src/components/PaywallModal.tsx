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
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import Purchases, { PurchasesPackage, CustomerInfo } from 'react-native-purchases';

import { api } from '@/api/client';
import { useUserStore } from '@/store/userStore';

interface PaywallModalProps {
  visible: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

const TERMS_URL = 'https://www.apple.com/legal/internet-services/itunes/dev/stdeula/';
const PRIVACY_URL = 'https://dietcoapp.com/privacy.html';
const MEDICAL_SOURCES_URL = 'https://fdc.nal.usda.gov/';

function hasActiveProEntitlement(customerInfo: CustomerInfo | null | undefined): boolean {
  if (!customerInfo?.entitlements?.active) return false;
  return Boolean(
    customerInfo.entitlements.active['diet_co_pro'] ||
      customerInfo.entitlements.active['pro']
  );
}

export function PaywallModal({ visible, onClose, onSuccess }: PaywallModalProps) {
  const [loading, setLoading] = useState(false);
  const [loadingOfferings, setLoadingOfferings] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [monthlyPackage, setMonthlyPackage] = useState<PurchasesPackage | null>(null);

  // Kupon State'leri
  const [showCouponInput, setShowCouponInput] = useState(false);
  const [couponCode, setCouponCode] = useState('');
  const [redeemingCoupon, setRedeemingCoupon] = useState(false);
  const [isDiscountApplied, setIsDiscountApplied] = useState(false);

  // Kupon kodunu hafızada garanti tutan ref (state kaybını önler)
  const activeCouponRef = useRef<string>('');

  const user = useUserStore((s: any) => s.user);
  const setUser = useUserStore((s: any) => s.setUser);
  const setPremium = useUserStore((s: any) => s.setPremium);

  const loadOfferings = useCallback(async () => {
    setLoadingOfferings(true);
    try {
      const offerings = await Purchases.getOfferings();
      const pkg =
        offerings.current?.availablePackages.find(
          (p) => p.packageType === 'MONTHLY'
        ) ||
        offerings.current?.availablePackages[0] ||
        null;
      setMonthlyPackage(pkg);
      return pkg;
    } catch (e) {
      console.log('Fiyat çekilemedi (Expo Go veya mağaza yapılandırması eksik):', e);
      setMonthlyPackage(null);
      return null;
    } finally {
      setLoadingOfferings(false);
    }
  }, []);

  // Paketleri Yükle
  useEffect(() => {
    if (visible) {
      setIsDiscountApplied(false);
      activeCouponRef.current = '';
      loadOfferings();
    } else {
      setShowCouponInput(false);
      setCouponCode('');
    }
  }, [visible, loadOfferings]);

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
  const finalizeProActivation = async (customerInfo: CustomerInfo) => {
    if (typeof setPremium === 'function') {
      setPremium(true);
    }
    if (user && typeof setUser === 'function') {
      setUser({ ...user, isPro: true, is_premium: true });
    }

    try {
      await api.post('/api/auth/sync-subscription', {
        userId: user?.id,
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

    Alert.alert('Hoş Geldin! 🎉', 'DietCo PRO aboneliğin başarıyla aktif edildi.');
    if (onSuccess) onSuccess();
    onClose();
  };

  // Gerçek Mağaza Satın Alma Akışı (RevenueCat)
  const handlePurchase = async () => {
    setLoading(true);
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    } catch (_) {}

    try {
      const pkgToBuy = monthlyPackage || (await loadOfferings());

      if (!pkgToBuy) {
        Alert.alert(
          'Paket Yüklenemedi',
          'Abonelik paketi şu an alınamıyor. Uygulamayı Expo Go yerine App Store / TestFlight veya geliştirme derlemesi üzerinden açtığından ve mağaza bağlantısının aktif olduğundan emin ol.'
        );
        return;
      }

      const { customerInfo } = await Purchases.purchasePackage(pkgToBuy);

      if (!hasActiveProEntitlement(customerInfo)) {
        Alert.alert(
          'Onay Bekleniyor',
          'Ödeme işlemi tamamlandı ancak PRO yetkisi henüz aktif görünmüyor. "Geri Yükle" butonuna dokunarak tekrar kontrol edebilirsin.'
        );
        return;
      }

      await finalizeProActivation(customerInfo);
    } catch (e: any) {
      if (!e?.userCancelled) {
        Alert.alert('Satın Alma Başarısız', e?.message || 'Ödeme tamamlanamadı.');
      }
    } finally {
      setLoading(false);
    }
  };

  // 🎯 Kupon Uygulama (Sadece indirim paketini/fiyat bilgisini uygular, ücretsiz PRO açmaz)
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
            setMonthlyPackage(discOffering.availablePackages[0]);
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
      if (hasActiveProEntitlement(customerInfo)) {
        if (typeof setPremium === 'function') {
          setPremium(true);
        }
        if (user && typeof setUser === 'function') {
          setUser({ ...user, isPro: true, is_premium: true });
        }
        Alert.alert('Başarılı', 'Aboneliğiniz başarıyla geri yüklendi!');
        if (onSuccess) onSuccess();
        onClose();
      } else {
        Alert.alert('Bulunamadı', 'Bu hesaba ait aktif bir PRO aboneliği bulunamadı.');
      }
    } catch (e: any) {
      Alert.alert('Hata', 'Geri yükleme işlemi başarısız: ' + (e?.message || 'Bilinmeyen hata'));
    } finally {
      setRestoring(false);
    }
  };

  const displayPrice = monthlyPackage?.product.priceString || (isDiscountApplied ? '₺99,90' : '₺129,90');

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

          <View style={styles.badge}>
            <Ionicons name="sparkles" size={14} color="#059669" />
            <Text style={styles.badgeText}>SINIRSIZ PROFESYONEL KOÇLUK</Text>
          </View>

          <Text style={styles.title}>DietCo PRO ile Potansiyelini Katla!</Text>
          <Text style={styles.subtitle}>
            Kişisel yapay zeka diyetisyeninle hedeflerine sınır olmadan ulaş!
          </Text>

          <View style={styles.features}>
            <FeatureItem title="Katlanmış AI Koç Hizmeti" desc="Günlük 50 soru sorma hakkı!" />
            <FeatureItem title="Akıllı Dolap Uyarlaması" desc="Evdeki malzemelere göre anında sınırsız tarif üretimi!" />
            <FeatureItem title="Hastalık & Alerji Koruması" desc="Çölyak, diyabet ve laktoz gibi hassasiyetlere %100 uyum!" />
            <FeatureItem title="Kişisel Beslenme Hafızası" desc="Bütçeni, sevmediğin besinleri ve hedeflerini asla unutmaz!" />
          </View>

          {/* Fiyat Kutusu */}
          <View style={[styles.priceBox, isDiscountApplied && styles.priceBoxDiscounted]}>
            <View>
              <Text style={styles.oldPrice}>
                {isDiscountApplied ? '₺129,90 / ay' : '₺229,90 / ay'}
              </Text>
              <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 4 }}>
                <Text style={styles.newPrice}>
                  {loadingOfferings ? '...' : displayPrice}
                </Text>
                <Text style={styles.perMonth}>/ aylık</Text>
              </View>
            </View>
            <View style={[styles.discountTag, isDiscountApplied && { backgroundColor: '#059669' }]}>
              <Text style={styles.discountTagText}>
                {isDiscountApplied ? `KUPON AKTİF (${activeCouponRef.current})` : '%43 TASARRUF'}
              </Text>
            </View>
          </View>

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
              <Text style={styles.buyBtnText}>PRO'ya Geç ({displayPrice})</Text>
            )}
          </TouchableOpacity>

          {/* 🎁 Kupon / Promosyon Kodu Açılır Bölümü */}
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
  sheet: { backgroundColor: '#FFFFFF', borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 22, paddingBottom: Platform.OS === 'ios' ? 36 : 20 },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  restoreText: { fontSize: 13, fontWeight: '700', color: '#059669' },
  closeBtn: { padding: 4 },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', backgroundColor: '#ECFDF5', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 20, marginBottom: 8 },
  badgeText: { color: '#059669', fontSize: 11, fontWeight: '800' },
  title: { fontSize: 22, fontWeight: '900', color: '#111827', lineHeight: 26 },
  subtitle: { fontSize: 12.5, color: '#6B7280', marginTop: 4, lineHeight: 17 },
  features: { gap: 10, marginVertical: 14 },
  featureRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  checkIcon: { width: 20, height: 20, borderRadius: 10, backgroundColor: '#059669', alignItems: 'center', justifyContent: 'center' },
  featureTitle: { fontSize: 12.5, fontWeight: '800', color: '#111827' },
  featureDesc: { fontSize: 11, color: '#6B7280', marginTop: 1 },
  priceBox: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: '#F9FAFB', borderWidth: 1.5, borderColor: '#059669', borderRadius: 16, padding: 12, marginBottom: 12 },
  priceBoxDiscounted: { backgroundColor: '#ECFDF5', borderColor: '#10B981' },
  oldPrice: { fontSize: 12, color: '#9CA3AF', textDecorationLine: 'line-through' },
  newPrice: { fontSize: 20, fontWeight: '900', color: '#111827' },
  perMonth: { fontSize: 12, color: '#6B7280', fontWeight: '600' },
  discountTag: { backgroundColor: '#DC2626', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8 },
  discountTagText: { color: '#FFFFFF', fontSize: 10, fontWeight: '800' },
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
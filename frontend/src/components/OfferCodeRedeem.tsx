// frontend/src/components/OfferCodeRedeem.tsx
// Uygulama içi teklif/kupon kodu alanı. Kod burada girilir; kullanım Apple'ın (Android'de
// Google Play'in) resmi ekranında önceden doldurulmuş olarak tamamlanır (App Store 3.1.1 uyumlu).
// Uygulamaya dönüldüğünde abonelik RevenueCat + backend üzerinden yeniden doğrulanır.
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  LayoutAnimation,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  UIManager,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useTranslation } from 'react-i18next';

import {
  normalizeOfferCode,
  redeemOfferCode,
  refreshAfterOfferCode,
  type SyncResult,
} from '@/services/subscription';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

const COPY = {
  tr: {
    toggle: 'Teklif kodun mu var?',
    rowTitle: 'Teklif Kodu Kullan',
    rowSub: 'Kampanya veya hediye kodunu gir',
    placeholder: 'KODU GİR',
    apply: 'Kullan',
    empty: 'Lütfen teklif kodunu gir.',
    openFailed: 'Kod ekranı açılamadı. Lütfen tekrar dene.',
    waiting:
      Platform.OS === 'android'
        ? 'Google Play açıldı. Kodu onayladıktan sonra uygulamaya dön; üyeliğin otomatik güncellenir.'
        : 'App Store açıldı. Kodu onayladıktan sonra uygulamaya dön; üyeliğin otomatik güncellenir.',
    checking: 'Üyeliğin kontrol ediliyor…',
    activated: (tier: string) => `Teklif kodu uygulandı: ${tier} aktif 🎉`,
    notYet: 'Henüz aktif bir üyelik görünmüyor. Kodu onayladıysan birkaç saniye sonra tekrar kontrol et.',
    recheck: 'Tekrar kontrol et',
    legal: 'Kodlar Apple / Google tarafından doğrulanır. Ödeme ve yenileme koşulları mağaza ekranında gösterilir.',
  },
  en: {
    toggle: 'Have an offer code?',
    rowTitle: 'Redeem Offer Code',
    rowSub: 'Enter a promo or gift code',
    placeholder: 'ENTER CODE',
    apply: 'Redeem',
    empty: 'Please enter your offer code.',
    openFailed: 'Could not open the redemption screen. Please try again.',
    waiting:
      Platform.OS === 'android'
        ? 'Google Play is open. Confirm the code, then come back — your membership updates automatically.'
        : 'The App Store is open. Confirm the code, then come back — your membership updates automatically.',
    checking: 'Checking your membership…',
    activated: (tier: string) => `Offer code applied: ${tier} is active 🎉`,
    notYet: 'No active membership yet. If you confirmed the code, check again in a few seconds.',
    recheck: 'Check again',
    legal: 'Codes are verified by Apple / Google. Pricing and renewal terms are shown in the store.',
  },
};

type Phase = 'idle' | 'waiting' | 'checking' | 'done' | 'none';

export function OfferCodeRedeem({
  variant = 'link',
  onRedeemed,
  beforeOpen,
}: {
  /** link: paywall altındaki sade bağlantı · row: profil listesindeki satır */
  variant?: 'link' | 'row';
  /** Kullanım sonrası doğrulanmış sonuç (tier ve güncel kullanıcı) */
  onRedeemed?: (result: SyncResult) => void;
  /** Mağaza açılmadan hemen önce (ör. klavyeyi kapatmak için) */
  beforeOpen?: () => void;
}) {
  const { i18n } = useTranslation();
  const c = i18n.language?.startsWith('en') ? COPY.en : COPY.tr;

  const [open, setOpen] = useState(false);
  const [code, setCode] = useState('');
  const [phase, setPhase] = useState<Phase>('idle');
  const [error, setError] = useState<string | null>(null);
  const [activeTier, setActiveTier] = useState<string | null>(null);
  const inputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const waitingRef = useRef(false);
  const mountedRef = useRef(true);
  const onRedeemedRef = useRef(onRedeemed);
  onRedeemedRef.current = onRedeemed;

  const check = async () => {
    setPhase('checking');
    const result = await refreshAfterOfferCode();
    if (!mountedRef.current) return;
    onRedeemedRef.current?.(result);
    if (result.tier === 'plus' || result.tier === 'pro') {
      setActiveTier(result.tier === 'pro' ? 'DietCo Pro' : 'DietCo Plus');
      setPhase('done');
      setCode('');
      try {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      } catch (_) {}
    } else {
      setPhase('none');
    }
  };

  // Mağazadan uygulamaya dönülünce aboneliği doğrula
  useEffect(() => {
    mountedRef.current = true;
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active' && waitingRef.current) {
        waitingRef.current = false;
        // Apple işlemi uygulamaya ilettikten sonra kontrol et
        setTimeout(() => {
          if (mountedRef.current) check();
        }, 1200);
      }
    });
    return () => {
      mountedRef.current = false;
      sub.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggle = () => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    try {
      Haptics.selectionAsync();
    } catch (_) {}
    const next = !open;
    setOpen(next);
    setError(null);
    if (next) setTimeout(() => inputRef.current?.focus(), 250);
  };

  const submit = async () => {
    const normalized = normalizeOfferCode(code);
    if (!normalized) {
      setError(c.empty);
      return;
    }
    setError(null);
    inputRef.current?.blur();
    beforeOpen?.();
    waitingRef.current = true;
    const opened = await redeemOfferCode(normalized);
    if (!opened) {
      waitingRef.current = false;
      setError(c.openFailed);
      return;
    }
    setPhase('waiting');
  };

  const status =
    phase === 'waiting' ? (
      <StatusLine icon="time-outline" tone="info" text={c.waiting} />
    ) : phase === 'checking' ? (
      <View style={styles.statusRow}>
        <ActivityIndicator size="small" color="#059669" />
        <Text style={[styles.statusText, { color: '#047857' }]}>{c.checking}</Text>
      </View>
    ) : phase === 'done' && activeTier ? (
      <StatusLine icon="checkmark-circle" tone="success" text={c.activated(activeTier)} />
    ) : phase === 'none' ? (
      <View>
        <StatusLine icon="information-circle-outline" tone="info" text={c.notYet} />
        <TouchableOpacity onPress={check} style={styles.recheckBtn} activeOpacity={0.7}>
          <Ionicons name="refresh" size={13} color="#059669" />
          <Text style={styles.recheckText}>{c.recheck}</Text>
        </TouchableOpacity>
      </View>
    ) : null;

  const field = open && (
    <View style={variant === 'row' ? styles.fieldWrapRow : styles.fieldWrapLink}>
      <View style={[styles.inputShell, error && styles.inputShellError]}>
        <Ionicons name="pricetag-outline" size={16} color="#059669" style={{ marginLeft: 12 }} />
        <TextInput
          ref={inputRef}
          value={code}
          onChangeText={(v) => {
            setCode(v.toUpperCase());
            if (error) setError(null);
          }}
          placeholder={c.placeholder}
          placeholderTextColor="#A3B1AB"
          autoCapitalize="characters"
          autoCorrect={false}
          autoComplete="off"
          spellCheck={false}
          maxLength={64}
          returnKeyType="go"
          onSubmitEditing={submit}
          style={styles.input}
          accessibilityLabel={c.rowTitle}
        />
        <TouchableOpacity
          onPress={submit}
          disabled={phase === 'checking'}
          activeOpacity={0.85}
          style={[styles.applyBtn, !code.trim() && { opacity: 0.55 }]}
        >
          <Text style={styles.applyText}>{c.apply}</Text>
        </TouchableOpacity>
      </View>
      {error ? <Text style={styles.errorText}>{error}</Text> : null}
      {status}
      <Text style={styles.legal}>{c.legal}</Text>
    </View>
  );

  if (variant === 'row') {
    return (
      <View>
        <TouchableOpacity onPress={toggle} activeOpacity={0.7} style={styles.row}>
          <View style={styles.rowIcon}>
            <Ionicons name="gift-outline" size={17} color="#059669" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.rowTitle}>{c.rowTitle}</Text>
            <Text style={styles.rowSub}>{c.rowSub}</Text>
          </View>
          <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={17} color="#A3B1AB" />
        </TouchableOpacity>
        {field}
      </View>
    );
  }

  return (
    <View style={{ width: '100%', alignItems: 'center' }}>
      <TouchableOpacity onPress={toggle} style={styles.linkBtn} activeOpacity={0.7}>
        <Ionicons name="gift-outline" size={14} color="#059669" />
        <Text style={styles.linkText}>{c.toggle}</Text>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={13} color="#059669" />
      </TouchableOpacity>
      {field}
    </View>
  );
}

function StatusLine({ icon, tone, text }: { icon: any; tone: 'info' | 'success'; text: string }) {
  const color = tone === 'success' ? '#047857' : '#475569';
  return (
    <View style={[styles.statusRow, tone === 'success' && styles.statusSuccess]}>
      <Ionicons name={icon} size={15} color={tone === 'success' ? '#059669' : '#64748B'} />
      <Text style={[styles.statusText, { color }]}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  linkBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 8, paddingHorizontal: 10 },
  linkText: { fontSize: 13, color: '#059669', fontWeight: '700' },
  fieldWrapLink: { width: '100%', marginTop: 4 },
  fieldWrapRow: { paddingHorizontal: 14, paddingBottom: 14 },
  inputShell: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F6FAF8',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#D5E6DD',
    overflow: 'hidden',
  },
  inputShellError: { borderColor: '#FCA5A5', backgroundColor: '#FEF7F7' },
  input: {
    flex: 1,
    paddingHorizontal: 10,
    paddingVertical: Platform.OS === 'ios' ? 13 : 9,
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: 1.5,
    color: '#064E3B',
  },
  applyBtn: { backgroundColor: '#059669', paddingHorizontal: 16, alignSelf: 'stretch', justifyContent: 'center' },
  applyText: { color: '#FFFFFF', fontSize: 13.5, fontWeight: '800' },
  errorText: { color: '#DC2626', fontSize: 12, fontWeight: '600', marginTop: 6, marginLeft: 4 },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 7,
    backgroundColor: '#F1F5F4',
    borderRadius: 12,
    padding: 10,
    marginTop: 8,
  },
  statusSuccess: { backgroundColor: '#ECFDF5' },
  statusText: { flex: 1, fontSize: 12, lineHeight: 17, fontWeight: '600' },
  recheckBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', marginTop: 6, marginLeft: 4, paddingVertical: 4 },
  recheckText: { fontSize: 12.5, fontWeight: '800', color: '#059669' },
  legal: { fontSize: 10.5, color: '#94A3B8', marginTop: 8, lineHeight: 14, textAlign: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 13 },
  rowIcon: { width: 34, height: 34, borderRadius: 11, backgroundColor: '#ECFDF5', alignItems: 'center', justifyContent: 'center' },
  rowTitle: { fontSize: 14.5, fontWeight: '700', color: '#0F172A' },
  rowSub: { fontSize: 11.5, color: '#64748B', marginTop: 1 },
});

export default OfferCodeRedeem;

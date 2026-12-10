// frontend/src/screens/auth/AuthUI.tsx
// Giriş / kayıt / doğrulama / şifre sıfırlama ekranlarının ortak, HomeScreen ile aynı
// yumuşak tasarım dili: nane-beyaz gradyan zemin, buz mavisi ve lavanta ışık küreleri,
// 22–28 px yuvarlatılmış beyaz kartlar, ince saç çizgisi kenarlık ve yumuşak gölge.
import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Animated,
  Dimensions,
  Platform,
  Pressable,
  StyleProp,
  ViewStyle,
  TextInputProps,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';

const { width: SCREEN_W, height: SCREEN_H } = Dimensions.get('window');

type GradientColors = readonly [string, string, ...string[]];

/* HomeScreen ile birebir aynı palet */
export const AC = {
  hairline: '#E5EAE8',
  track: '#EEF3F0',
  emerald: '#059669',
  emeraldDeep: '#047857',
  emeraldLight: '#10B981',
  emeraldMint: '#A7F3D0',
  mintBg: '#ECFDF5',
  sky: '#0284C7',
  textPrimary: '#0B172A',
  textSecondary: '#475569',
  textBody: '#374151',
  textMeta: '#64748B',
  placeholder: '#94A3B8',
  danger: '#DC2626',
  dangerBg: '#FEF2F2',
  amber: '#F59E0B',
  violet: '#7C3AED',
};

export const GRAD_BG: GradientColors = ['#F6FAF8', '#FFFFFF', '#F1F7F4'];
export const GRAD_EMERALD: GradientColors = ['#34D399', '#059669'];
export const GRAD_CTA: GradientColors = ['#10B981', '#059669', '#047857'];
const SURFACE_PLAIN: GradientColors = ['#FFFFFF', '#FFFFFF'];
const SURFACE_SOFT: GradientColors = ['#FFFFFF', '#F7FBF9'];

function safeHaptic(fn: () => Promise<any> | void) {
  try {
    const p = fn();
    if (p && typeof (p as any).catch === 'function') (p as Promise<any>).catch(() => {});
  } catch (_) {}
}
export const haptic = {
  light: () => safeHaptic(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)),
  select: () => safeHaptic(() => Haptics.selectionAsync()),
  success: () => safeHaptic(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)),
  error: () => safeHaptic(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)),
};

/* ───────────── Zemin ───────────── */
function Orb({ size, rgb, alpha, style }: { size: number; rgb: string; alpha: number; style: ViewStyle }) {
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

export function AuthBackground() {
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <LinearGradient colors={GRAD_BG} locations={[0, 0.45, 1]} style={StyleSheet.absoluteFill} />
      <Orb size={SCREEN_W * 1.1} rgb="16,185,129" alpha={0.03} style={{ top: -SCREEN_H * 0.08, right: -SCREEN_W * 0.45 }} />
      <Orb size={SCREEN_W * 0.95} rgb="186,230,253" alpha={0.06} style={{ bottom: SCREEN_H * 0.02, left: -SCREEN_W * 0.5 }} />
      <Orb size={SCREEN_W * 0.6} rgb="196,181,253" alpha={0.045} style={{ top: SCREEN_H * 0.32, right: -SCREEN_W * 0.3 }} />
    </View>
  );
}

/* ───────────── Kart ───────────── */
export function AuthCard({
  children,
  style,
  contentStyle,
  soft = false,
  radius = 26,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
  soft?: boolean;
  radius?: number;
}) {
  return (
    <View style={[styles.cardShadow, { borderRadius: radius }, style]}>
      <View style={{ borderRadius: radius, overflow: 'hidden', borderWidth: 1, borderColor: AC.hairline }}>
        <LinearGradient
          colors={soft ? SURFACE_SOFT : SURFACE_PLAIN}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
        <View style={[{ padding: 20 }, contentStyle]}>{children}</View>
      </View>
    </View>
  );
}

/* ───────────── Adım geçiş animasyonu ───────────── */
export function FadeSlide({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const anim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(anim, { toValue: 1, duration: 320, useNativeDriver: true }).start();
  }, [anim]);
  return (
    <Animated.View
      style={[
        style,
        {
          opacity: anim,
          transform: [{ translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) }],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
}

/* ───────────── Başlık ───────────── */
export function StepHeader({
  icon,
  title,
  subtitle,
  onBack,
  backLabel,
  tint = AC.emerald,
}: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  title: string;
  subtitle?: string;
  onBack?: () => void;
  backLabel?: string;
  tint?: string;
}) {
  return (
    <View style={{ marginBottom: 18 }}>
      {onBack ? (
        <TouchableOpacity
          onPress={onBack}
          style={styles.backChip}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel={backLabel}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Ionicons name="chevron-back" size={16} color={AC.textSecondary} />
          {backLabel ? <Text style={styles.backChipText}>{backLabel}</Text> : null}
        </TouchableOpacity>
      ) : null}
      <LinearGradient colors={['#ECFDF5', '#D1FAE5']} style={styles.headerIcon}>
        <Ionicons name={icon} size={26} color={tint} />
      </LinearGradient>
      <Text style={styles.headerTitle}>{title}</Text>
      {subtitle ? <Text style={styles.headerSub}>{subtitle}</Text> : null}
    </View>
  );
}

/* ───────────── Giriş alanı ───────────── */
export const AuthField = React.forwardRef<
  React.ComponentRef<typeof TextInput>,
  TextInputProps & {
    label: string;
    icon: React.ComponentProps<typeof Ionicons>['name'];
    secure?: boolean;
    error?: string | null;
    showLabel?: string;
    hideLabel?: string;
  }
>(function AuthField({ label, icon, secure, error, showLabel, hideLabel, style, onFocus, onBlur, ...rest }, ref) {
  const [focused, setFocused] = useState(false);
  const [hidden, setHidden] = useState(true);
  return (
    <View style={{ gap: 7 }}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <View
        collapsable={false}
        style={[
          styles.fieldBox,
          focused && styles.fieldBoxFocused,
          !!error && styles.fieldBoxError,
        ]}
      >
        <Ionicons name={icon} size={18} color={focused ? AC.emerald : AC.placeholder} />
        <TextInput
          ref={ref}
          style={[styles.fieldInput, style]}
          placeholderTextColor={AC.placeholder}
          secureTextEntry={secure ? hidden : false}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          {...rest}
        />
        {secure ? (
          <TouchableOpacity
            onPress={() => setHidden((h) => !h)}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            accessibilityRole="button"
            accessibilityLabel={hidden ? showLabel : hideLabel}
          >
            <Ionicons name={hidden ? 'eye-outline' : 'eye-off-outline'} size={19} color={AC.textMeta} />
          </TouchableOpacity>
        ) : null}
      </View>
      {error ? <Text style={styles.fieldError}>{error}</Text> : null}
    </View>
  );
});

/* ───────────── Butonlar ───────────── */
export function GradientButton({
  title,
  onPress,
  loading,
  disabled,
  icon,
  style,
}: {
  title: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  icon?: React.ComponentProps<typeof Ionicons>['name'];
  style?: StyleProp<ViewStyle>;
}) {
  const inactive = disabled || loading;
  return (
    <Pressable
      onPress={onPress}
      disabled={inactive}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!inactive, busy: !!loading }}
      style={({ pressed }) => [styles.ctaShadow, { opacity: disabled ? 0.55 : pressed ? 0.9 : 1 }, style]}
    >
      <LinearGradient colors={GRAD_CTA} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.cta}>
        {loading ? (
          <ActivityIndicator color="#FFFFFF" />
        ) : (
          <>
            <Text style={styles.ctaText}>{title}</Text>
            {icon ? <Ionicons name={icon} size={18} color="#FFFFFF" /> : null}
          </>
        )}
      </LinearGradient>
    </Pressable>
  );
}

export function TextLink({
  title,
  onPress,
  disabled,
  color = AC.emerald,
  style,
}: {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  color?: string;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      style={[{ paddingVertical: 8, alignItems: 'center' }, style]}
      hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
      accessibilityRole="button"
    >
      <Text style={[styles.link, { color: disabled ? AC.placeholder : color }]}>{title}</Text>
    </TouchableOpacity>
  );
}

/* ───────────── Bilgi / hata şeridi ───────────── */
export function Notice({ text, tone = 'info' }: { text: string; tone?: 'info' | 'error' | 'success' }) {
  const palette =
    tone === 'error'
      ? { bg: AC.dangerBg, border: '#FECACA', color: '#B91C1C', icon: 'alert-circle' as const }
      : tone === 'success'
        ? { bg: AC.mintBg, border: AC.emeraldMint, color: '#065F46', icon: 'checkmark-circle' as const }
        : { bg: '#F0F9FF', border: '#BAE6FD', color: '#075985', icon: 'information-circle' as const };
  return (
    <View style={[styles.notice, { backgroundColor: palette.bg, borderColor: palette.border }]}>
      <Ionicons name={palette.icon} size={17} color={palette.color} />
      <Text style={[styles.noticeText, { color: palette.color }]}>{text}</Text>
    </View>
  );
}

/* ───────────── 6 haneli kod girişi ───────────── */
export function OtpInput({
  value,
  onChange,
  onComplete,
  error,
  disabled,
  autoFocus = true,
  length = 6,
}: {
  value: string;
  onChange: (v: string) => void;
  onComplete?: (v: string) => void;
  error?: boolean;
  disabled?: boolean;
  autoFocus?: boolean;
  length?: number;
}) {
  const inputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const [focused, setFocused] = useState(false);
  const shake = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!error) return;
    Animated.sequence(
      [10, -10, 7, -7, 3, 0].map((v) => Animated.timing(shake, { toValue: v, duration: 50, useNativeDriver: true }))
    ).start();
  }, [error, shake]);

  useEffect(() => {
    if (autoFocus) {
      const id = setTimeout(() => inputRef.current?.focus(), 350);
      return () => clearTimeout(id);
    }
  }, [autoFocus]);

  const digits = value.split('');
  const activeIndex = Math.min(value.length, length - 1);

  return (
    <Pressable onPress={() => inputRef.current?.focus()} disabled={disabled} accessibilityRole="none">
      <Animated.View style={[styles.otpRow, { transform: [{ translateX: shake }] }]}>
        {Array.from({ length }).map((_, i) => {
          const filled = i < digits.length;
          const active = focused && i === activeIndex && !disabled;
          return (
            <View
              key={i}
              style={[
                styles.otpBox,
                filled && styles.otpBoxFilled,
                active && styles.otpBoxActive,
                error && styles.otpBoxError,
              ]}
            >
              <Text style={[styles.otpDigit, error && { color: AC.danger }]}>{digits[i] || ''}</Text>
              {active && !filled ? <View style={styles.otpCaret} /> : null}
            </View>
          );
        })}
      </Animated.View>
      {/* Gerçek giriş alanı görünmez; iOS "Kodu Doldur" (oneTimeCode) önerisini ve yapıştırmayı destekler */}
      <TextInput
        ref={inputRef}
        value={value}
        onChangeText={(txt) => {
          const clean = txt.replace(/\D/g, '').slice(0, length);
          if (clean === value) return; // iOS kod önerisi aynı değeri iki kez gönderebilir
          onChange(clean);
          if (clean.length === length) onComplete?.(clean);
        }}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        keyboardType="number-pad"
        textContentType="oneTimeCode"
        autoComplete={Platform.OS === 'android' ? 'sms-otp' : 'one-time-code'}
        maxLength={length}
        editable={!disabled}
        caretHidden
        accessibilityLabel="verification code"
        style={styles.otpHiddenInput}
      />
    </Pressable>
  );
}

/* ───────────── Şifre gücü ───────────── */
export function passwordScore(pw: string): 0 | 1 | 2 | 3 {
  if (!pw) return 0;
  let s = 0;
  if (pw.length >= 8) s++;
  if (/[A-Za-zÇĞİÖŞÜçğıöşü]/.test(pw) && /\d/.test(pw)) s++;
  if (pw.length >= 12 || /[^A-Za-z0-9ÇĞİÖŞÜçğıöşü]/.test(pw) || (/[a-z]/.test(pw) && /[A-Z]/.test(pw))) s++;
  return Math.min(3, s) as 0 | 1 | 2 | 3;
}

export function isPasswordValid(pw: string) {
  return pw.length >= 8 && pw.length <= 128 && /[A-Za-zÇĞİÖŞÜçğıöşü]/.test(pw) && /\d/.test(pw);
}

export function PasswordStrength({ password, labels, rule }: { password: string; labels: [string, string, string]; rule: string }) {
  const score = passwordScore(password);
  const valid = isPasswordValid(password);
  const level = !password ? 0 : !valid ? 1 : score >= 3 ? 3 : 2;
  const colors = ['#E5EAE8', AC.danger, AC.amber, AC.emerald];
  return (
    <View style={{ gap: 6, marginTop: -4 }}>
      <View style={{ flexDirection: 'row', gap: 6 }}>
        {[1, 2, 3].map((i) => (
          <View key={i} style={[styles.strengthBar, { backgroundColor: level >= i ? colors[level] : AC.track }]} />
        ))}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
        <Text style={[styles.strengthRule, valid && { color: AC.emeraldDeep }]}>
          {valid ? '✓ ' : ''}
          {rule}
        </Text>
        {password ? <Text style={[styles.strengthLabel, { color: colors[level] }]}>{labels[level - 1]}</Text> : null}
      </View>
    </View>
  );
}

/* ───────────── Geri sayım ───────────── */
export function useCountdown(initialSeconds: number) {
  const [left, setLeft] = useState(initialSeconds);
  const endRef = useRef(Date.now() + initialSeconds * 1000);
  useEffect(() => {
    const id = setInterval(() => {
      setLeft(Math.max(0, Math.ceil((endRef.current - Date.now()) / 1000)));
    }, 500);
    return () => clearInterval(id);
  }, []);
  const restart = (seconds: number) => {
    endRef.current = Date.now() + seconds * 1000;
    setLeft(seconds);
  };
  return { left, restart };
}

/* ───────────── Stiller ───────────── */
const styles = StyleSheet.create({
  cardShadow: {
    backgroundColor: '#FFFFFF',
    shadowColor: '#0B172A',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.08,
    shadowRadius: 20,
    elevation: 3,
  },
  backChip: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingVertical: 6,
    paddingLeft: 8,
    paddingRight: 12,
    borderRadius: 999,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: AC.hairline,
    marginBottom: 18,
  },
  backChipText: { fontSize: 12.5, fontWeight: '700', color: AC.textSecondary },
  headerIcon: {
    width: 56,
    height: 56,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#FFFFFF',
  },
  headerTitle: { fontSize: 24, fontWeight: '800', letterSpacing: -0.5, color: AC.textPrimary },
  headerSub: { fontSize: 14, lineHeight: 21, color: AC.textSecondary, marginTop: 6, fontWeight: '500' },

  fieldLabel: { fontSize: 11, fontWeight: '800', color: AC.textMeta, letterSpacing: 0.9 },
  fieldBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#F8FBFA',
    borderWidth: 1.5,
    borderColor: AC.hairline,
    borderRadius: 16,
    paddingHorizontal: 14,
    minHeight: 52,
  },
  fieldBoxFocused: {
    borderColor: AC.emeraldLight,
    backgroundColor: '#FFFFFF',
    shadowColor: AC.emerald,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.12,
    shadowRadius: 10,
    elevation: 2,
  },
  fieldBoxError: { borderColor: '#FCA5A5', backgroundColor: '#FFFBFB' },
  fieldInput: {
    flex: 1,
    fontSize: 15,
    color: AC.textPrimary,
    paddingVertical: Platform.OS === 'ios' ? 14 : 10,
    fontWeight: '500',
  },
  fieldError: { fontSize: 12, color: AC.danger, fontWeight: '600' },

  ctaShadow: {
    borderRadius: 18,
    shadowColor: AC.emerald,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.28,
    shadowRadius: 16,
    elevation: 5,
  },
  cta: {
    borderRadius: 18,
    minHeight: 54,
    paddingHorizontal: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  ctaText: { color: '#FFFFFF', fontSize: 15.5, fontWeight: '800', letterSpacing: 0.2 },
  link: { fontSize: 13.5, fontWeight: '700' },

  notice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  noticeText: { flex: 1, fontSize: 12.5, lineHeight: 18, fontWeight: '600' },

  otpRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  otpBox: {
    flex: 1,
    maxWidth: 54,
    aspectRatio: 0.86,
    borderRadius: 16,
    backgroundColor: '#F8FBFA',
    borderWidth: 1.5,
    borderColor: AC.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  otpBoxFilled: { backgroundColor: '#FFFFFF', borderColor: AC.emeraldMint },
  otpBoxActive: {
    borderColor: AC.emeraldLight,
    backgroundColor: '#FFFFFF',
    shadowColor: AC.emerald,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.16,
    shadowRadius: 10,
    elevation: 2,
  },
  otpBoxError: { borderColor: '#FCA5A5', backgroundColor: '#FFFBFB' },
  otpDigit: { fontSize: 24, fontWeight: '800', color: AC.textPrimary, fontVariant: ['tabular-nums'] },
  otpCaret: { position: 'absolute', width: 2, height: 24, borderRadius: 1, backgroundColor: AC.emerald },
  otpHiddenInput: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, opacity: 0.015, color: 'transparent', fontSize: 1 },

  strengthBar: { flex: 1, height: 5, borderRadius: 3 },
  strengthRule: { flex: 1, fontSize: 11.5, color: AC.textMeta, fontWeight: '600' },
  strengthLabel: { fontSize: 11.5, fontWeight: '800' },
});

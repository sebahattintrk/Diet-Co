// frontend/src/screens/auth/VerifyCodePanel.tsx
// 6 haneli e-posta kodu doğrulama adımı (kayıt, eski hesap doğrulama, şifre sıfırlama ortak).
import React, { useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AC, AuthCard, FadeSlide, GradientButton, Notice, OtpInput, StepHeader, TextLink, haptic, useCountdown } from './AuthUI';

export type VerifyResult = { error?: string } | void;
export type ResendResult = { resendIn?: number; error?: string } | void;

export function VerifyCodePanel({
  email,
  title,
  subtitle,
  icon = 'mail-unread-outline',
  submitLabel,
  initialResendIn = 60,
  onVerify,
  onResend,
  onBack,
  backLabel,
}: {
  email: string;
  title: string;
  subtitle: string;
  icon?: 'mail-unread-outline' | 'shield-checkmark-outline' | 'key-outline';
  submitLabel?: string;
  initialResendIn?: number;
  onVerify: (code: string) => Promise<VerifyResult>;
  onResend: () => Promise<ResendResult>;
  onBack: () => void;
  backLabel?: string;
}) {
  const { t } = useTranslation();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const { left, restart } = useCountdown(initialResendIn);

  const submit = async (value = code) => {
    if (value.length !== 6 || loading) return;
    setLoading(true);
    setError(null);
    setInfo(null);
    try {
      const res = await onVerify(value);
      if (res && res.error) {
        haptic.error();
        setError(res.error);
        setCode('');
      } else {
        haptic.success();
      }
    } finally {
      setLoading(false);
    }
  };

  const resend = async () => {
    if (left > 0 || resending) return;
    haptic.light();
    setResending(true);
    setError(null);
    setInfo(null);
    try {
      const res = await onResend();
      if (res && res.error) {
        setError(res.error);
        if (res.resendIn) restart(res.resendIn);
      } else {
        setCode('');
        setInfo(t('authFlow.resent'));
        restart((res && res.resendIn) || 60);
      }
    } finally {
      setResending(false);
    }
  };

  return (
    <FadeSlide>
      <StepHeader icon={icon} title={title} subtitle={subtitle} onBack={onBack} backLabel={backLabel || t('authFlow.back')} />

      <AuthCard contentStyle={{ padding: 20, gap: 16 }}>
        <View style={styles.emailPill}>
          <Text style={styles.emailPillText} numberOfLines={1}>
            {email}
          </Text>
        </View>

        <Text style={styles.label}>{t('authFlow.codeLabel')}</Text>
        <OtpInput
          value={code}
          onChange={(v) => {
            setCode(v);
            if (error) setError(null);
          }}
          onComplete={(v) => submit(v)}
          error={!!error}
          disabled={loading}
        />

        {error ? <Notice tone="error" text={error} /> : null}
        {info ? <Notice tone="success" text={info} /> : null}

        <GradientButton
          title={submitLabel || t('authFlow.verifyBtn')}
          onPress={() => submit()}
          loading={loading}
          disabled={code.length !== 6}
          icon="arrow-forward"
        />

        <TextLink
          title={left > 0 ? t('authFlow.resendIn', { seconds: left }) : resending ? '…' : t('authFlow.resend')}
          onPress={resend}
          disabled={left > 0 || resending}
        />
      </AuthCard>

      <Text style={styles.hint}>{t('authFlow.noCodeHint')}</Text>
    </FadeSlide>
  );
}

const styles = StyleSheet.create({
  emailPill: {
    alignSelf: 'flex-start',
    maxWidth: '100%',
    backgroundColor: AC.mintBg,
    borderWidth: 1,
    borderColor: AC.emeraldMint,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  emailPillText: { fontSize: 13, fontWeight: '700', color: AC.emeraldDeep },
  label: { fontSize: 11, fontWeight: '800', color: AC.textMeta, letterSpacing: 0.9, marginBottom: -6 },
  hint: { textAlign: 'center', fontSize: 12.5, color: AC.textMeta, marginTop: 16, fontWeight: '500', lineHeight: 18 },
});

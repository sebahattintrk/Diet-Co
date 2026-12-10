// frontend/src/screens/auth/ForgotPasswordFlow.tsx
// Şifremi Unuttum: e-posta → 6 haneli kod → yeni şifre (+tekrar) → otomatik oturum.
import React, { useRef, useState } from 'react';
import { View, Text, StyleSheet, TextInput } from 'react-native';
import { useTranslation } from 'react-i18next';

import { api } from '@/api/client';
import {
  AC,
  AuthCard,
  AuthField,
  FadeSlide,
  GradientButton,
  Notice,
  PasswordStrength,
  StepHeader,
  haptic,
  isPasswordValid,
} from './AuthUI';
import { VerifyCodePanel } from './VerifyCodePanel';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

type Phase = 'email' | 'code' | 'password' | 'done';

function apiError(err: any, fallback: string) {
  return err?.response?.data?.error || err?.message || fallback;
}

export function ForgotPasswordFlow({
  initialEmail,
  language,
  onBack,
  onSignedIn,
}: {
  initialEmail: string;
  language: 'tr' | 'en';
  onBack: () => void;
  onSignedIn: (token: string, user: any) => Promise<void> | void;
}) {
  const { t } = useTranslation();
  const [phase, setPhase] = useState<Phase>('email');
  const [email, setEmail] = useState(initialEmail.trim());
  const [emailError, setEmailError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [resendIn, setResendIn] = useState(60);
  const [resetToken, setResetToken] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [session, setSession] = useState<{ token: string; user: any } | null>(null);
  const confirmRef = useRef<React.ComponentRef<typeof TextInput>>(null);

  const normalizedEmail = email.trim().toLowerCase();

  const requestCode = async () => {
    if (!EMAIL_RE.test(normalizedEmail)) {
      setEmailError(t('authFlow.invalidEmail'));
      haptic.error();
      return;
    }
    setEmailError(null);
    setLoading(true);
    try {
      const res = await api.post('/api/auth/password/forgot', { email: normalizedEmail, language });
      setResendIn(res.data?.resendIn || 60);
      haptic.success();
      setPhase('code');
    } catch (err: any) {
      setEmailError(apiError(err, t('authFlow.genericError')));
    } finally {
      setLoading(false);
    }
  };

  const savePassword = async () => {
    setFormError(null);
    if (!isPasswordValid(password)) {
      setFormError(t('authFlow.weakPasswordDesc'));
      haptic.error();
      return;
    }
    if (password !== confirm) {
      setFormError(t('auth.passMismatchDesc'));
      haptic.error();
      return;
    }
    setLoading(true);
    try {
      const res = await api.post('/api/auth/password/reset', {
        resetToken,
        password,
        passwordConfirm: confirm,
        language,
      });
      haptic.success();
      setSession({ token: res.data.token, user: res.data.user });
      setPhase('done');
    } catch (err: any) {
      const code = err?.response?.data?.code;
      setFormError(apiError(err, t('authFlow.genericError')));
      if (code === 'RESET_TOKEN_INVALID') {
        setResetToken('');
        setPhase('email');
      }
    } finally {
      setLoading(false);
    }
  };

  if (phase === 'code') {
    return (
      <VerifyCodePanel
        key="reset-code"
        email={normalizedEmail}
        icon="key-outline"
        title={t('authFlow.resetCodeTitle')}
        subtitle={t('authFlow.resetCodeSub', { email: normalizedEmail })}
        initialResendIn={resendIn}
        onBack={() => setPhase('email')}
        backLabel={t('authFlow.changeEmail')}
        onVerify={async (code) => {
          try {
            const res = await api.post('/api/auth/password/verify-code', { email: normalizedEmail, code, language });
            setResetToken(res.data.resetToken);
            setPassword('');
            setConfirm('');
            setFormError(null);
            setPhase('password');
          } catch (err: any) {
            return { error: apiError(err, t('authFlow.genericError')) };
          }
        }}
        onResend={async () => {
          try {
            const res = await api.post('/api/auth/password/forgot', { email: normalizedEmail, language });
            return { resendIn: res.data?.resendIn || 60 };
          } catch (err: any) {
            return { error: apiError(err, t('authFlow.genericError')), resendIn: err?.response?.data?.retryAfter };
          }
        }}
      />
    );
  }

  if (phase === 'password') {
    return (
      <FadeSlide key="reset-password">
        <StepHeader
          icon="lock-closed-outline"
          title={t('authFlow.newPasswordTitle')}
          subtitle={t('authFlow.newPasswordSub')}
          onBack={() => setPhase('code')}
          backLabel={t('authFlow.back')}
        />
        <AuthCard contentStyle={{ padding: 20, gap: 16 }}>
          <AuthField
            label={t('authFlow.newPasswordLabel')}
            icon="lock-closed-outline"
            secure
            showLabel={t('authFlow.showPassword')}
            hideLabel={t('authFlow.hidePassword')}
            placeholder={t('authFlow.newPasswordPlaceholder')}
            value={password}
            onChangeText={(v) => {
              setPassword(v);
              setFormError(null);
            }}
            textContentType="newPassword"
            autoComplete="new-password"
            autoCapitalize="none"
            returnKeyType="next"
            onSubmitEditing={() => confirmRef.current?.focus()}
          />
          <PasswordStrength
            password={password}
            rule={t('authFlow.passwordRule')}
            labels={[t('authFlow.strengthWeak'), t('authFlow.strengthMedium'), t('authFlow.strengthStrong')]}
          />
          <AuthField
            ref={confirmRef}
            label={t('authFlow.confirmNewLabel')}
            icon="shield-checkmark-outline"
            secure
            showLabel={t('authFlow.showPassword')}
            hideLabel={t('authFlow.hidePassword')}
            placeholder={t('authFlow.confirmPlaceholder')}
            value={confirm}
            onChangeText={(v) => {
              setConfirm(v);
              setFormError(null);
            }}
            error={confirm.length > 0 && confirm !== password ? t('auth.passMismatchDesc') : null}
            textContentType="newPassword"
            autoComplete="new-password"
            autoCapitalize="none"
            returnKeyType="done"
            onSubmitEditing={savePassword}
          />
          {formError ? <Notice tone="error" text={formError} /> : null}
          <GradientButton
            title={t('authFlow.saveNewPassword')}
            onPress={savePassword}
            loading={loading}
            disabled={!password || !confirm}
            icon="checkmark"
          />
        </AuthCard>
      </FadeSlide>
    );
  }

  if (phase === 'done') {
    return (
      <FadeSlide key="reset-done">
        <AuthCard contentStyle={{ padding: 24, alignItems: 'center', gap: 10 }}>
          <View style={styles.doneBadge}>
            <Text style={styles.doneCheck}>✓</Text>
          </View>
          <Text style={styles.doneTitle}>{t('authFlow.resetDoneTitle')}</Text>
          <Text style={styles.doneSub}>{t('authFlow.resetDoneSub')}</Text>
          <GradientButton
            title={t('authFlow.continueToApp')}
            onPress={() => {
              if (session) onSignedIn(session.token, session.user);
            }}
            icon="arrow-forward"
            style={{ alignSelf: 'stretch', marginTop: 10 }}
          />
        </AuthCard>
      </FadeSlide>
    );
  }

  return (
    <FadeSlide key="reset-email">
      <StepHeader
        icon="key-outline"
        title={t('authFlow.forgotTitle')}
        subtitle={t('authFlow.forgotSub')}
        onBack={onBack}
        backLabel={t('authFlow.backToLogin')}
      />
      <AuthCard contentStyle={{ padding: 20, gap: 16 }}>
        <AuthField
          label={t('auth.emailLabel')}
          icon="mail-outline"
          placeholder={t('authFlow.emailPlaceholder')}
          value={email}
          onChangeText={(v) => {
            setEmail(v);
            setEmailError(null);
          }}
          error={emailError}
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          textContentType="emailAddress"
          autoComplete="email"
          returnKeyType="send"
          onSubmitEditing={requestCode}
          autoFocus={!initialEmail}
        />
        <GradientButton title={t('authFlow.sendCodeBtn')} onPress={requestCode} loading={loading} icon="paper-plane-outline" />
      </AuthCard>
    </FadeSlide>
  );
}

const styles = StyleSheet.create({
  doneBadge: {
    width: 64,
    height: 64,
    borderRadius: 22,
    backgroundColor: AC.mintBg,
    borderWidth: 1,
    borderColor: AC.emeraldMint,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  doneCheck: { fontSize: 30, fontWeight: '900', color: AC.emerald },
  doneTitle: { fontSize: 21, fontWeight: '800', color: AC.textPrimary, letterSpacing: -0.4 },
  doneSub: { fontSize: 14, lineHeight: 21, color: AC.textSecondary, textAlign: 'center' },
});

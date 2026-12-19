/**
 * LoginScreen — the one email flow ("Weiter mit E-Mail") for everyone.
 * Flow: Email → Request code → Enter code → logged in (account exists)
 *       or → profile form via onNewAccount (new address; see utils/loginError.ts).
 *
 * A code step in progress survives leaving the app (PendingCodeStore, 15 min), and the
 * Android back button steps back (code → email → welcome) instead of closing the app.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Alert,
  AccessibilityInfo,
  BackHandler,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
} from 'react-native';
import { colors, spacing, fontSize, fontWeight } from '@/theme';
import { Button, Input } from '@/components/ui';
import { useAuth } from '@/lib/auth/auth-context';
import { isTestMode } from '@/lib/testing/mockApi';
import { AuthService } from '../services/AuthService';
import { PendingCodeStore } from '../services/PendingCodeStore';
import { t } from '@/lib/i18n';
import { classifyLoginError, isPlausibleEmail } from '../utils/loginError';

const CODE_LENGTH = 6;
const RESEND_COOLDOWN_MS = 30 * 1000;

interface LoginScreenProps {
  email: string;
  /** Valid code for an address without an account: continue to the profile form with this email. */
  onNewAccount: (email: string) => void;
  /** Leave the email flow (back to the welcome screen). */
  onBack: () => void;
}

export default function LoginScreen({ email: initialEmail, onNewAccount, onBack }: LoginScreenProps) {
  const { signIn } = useAuth();
  const [email, setEmail] = useState(initialEmail);
  const [emailError, setEmailError] = useState<string | undefined>();
  const [code, setCode] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [resent, setResent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [cooldownUntil, setCooldownUntil] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [restoring, setRestoring] = useState(true);
  // Changing the key re-mounts the code field, which (with autoFocus) puts the cursor back in it.
  const [codeFieldKey, setCodeFieldKey] = useState(0);
  const submitting = useRef(false);
  const scrollRef = useRef<ScrollView>(null);

  // Come back to the code field if a code was requested recently (app closed while reading mail).
  useEffect(() => {
    let active = true;
    PendingCodeStore.load().then((pending) => {
      if (!active) return;
      if (pending) {
        setEmail(pending.email);
        setCodeSent(true);
        setCooldownUntil(pending.sentAt + RESEND_COOLDOWN_MS);
        setNow(Date.now());
      }
      setRestoring(false);
    });
    return () => {
      active = false;
    };
  }, []);

  // Countdown for "Code erneut senden".
  useEffect(() => {
    if (cooldownUntil <= Date.now()) return;
    const id = setInterval(() => {
      const tick = Date.now();
      setNow(tick);
      if (tick >= cooldownUntil) clearInterval(id);
    }, 1000);
    return () => clearInterval(id);
  }, [cooldownUntil]);
  const cooldownLeft = Math.max(0, Math.ceil((cooldownUntil - now) / 1000));

  const backToEmailStep = useCallback(() => {
    setCodeSent(false);
    setCode('');
    setResent(false);
    PendingCodeStore.clear();
  }, []);

  // On the code step the opened keyboard would hide "E-Mail-Adresse ändern" / "Code erneut senden"
  // below the button: scroll them into view whenever the keyboard appears.
  useEffect(() => {
    if (!codeSent) return;
    const sub = Keyboard.addListener('keyboardDidShow', () => {
      scrollRef.current?.scrollToEnd({ animated: true });
    });
    return () => sub.remove();
  }, [codeSent]);

  // Android back: code step → email step → welcome (instead of closing the app).
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (codeSent) backToEmailStep();
      else onBack();
      return true;
    });
    return () => sub.remove();
  }, [codeSent, backToEmailStep, onBack]);

  const handleSendCode = async (isResend = false) => {
    const trimmed = email.trim();
    if (!trimmed) {
      setEmailError(t('auth.login.emailRequiredMessage'));
      return;
    }
    if (!isPlausibleEmail(trimmed)) {
      setEmailError(t('auth.login.invalidEmailMessage'));
      return;
    }
    setEmailError(undefined);

    try {
      setLoading(true);
      await AuthService.requestVerificationCode(trimmed);
      const sentAt = Date.now();
      setCodeSent(true);
      setCode('');
      setResent(isResend);
      if (isResend) AccessibilityInfo.announceForAccessibility(t('auth.login.codeResent'));
      setNow(sentAt);
      setCooldownUntil(sentAt + RESEND_COOLDOWN_MS);
      PendingCodeStore.save(trimmed);
    } catch (error) {
      console.error('[LoginScreen] Sending code failed:', error);
      const message = error instanceof Error ? error.message : '';
      Alert.alert(
        t('auth.login.failedToSendCode'),
        classifyLoginError(message) === 'rate_limited'
          ? t('auth.login.rateLimitedMessage')
          : t('auth.login.genericErrorMessage'),
      );
    } finally {
      setLoading(false);
    }
  };

  const handleLogin = async (codeValue: string = code) => {
    if (submitting.current) return;
    const trimmedCode = codeValue.trim();
    if (!trimmedCode) {
      Alert.alert(t('auth.login.codeRequired'), t('auth.login.codeRequiredMessage'));
      return;
    }

    submitting.current = true;
    try {
      setLoading(true);
      const result = await AuthService.login(email.trim(), trimmedCode);
      await PendingCodeStore.clear();
      await signIn(result.user, result.token, result.expiresAt);
      // Navigation to main app happens automatically via AuthContext state change
    } catch (error) {
      console.error('[LoginScreen] Login failed:', error);
      const errorMessage = error instanceof Error ? error.message : '';

      switch (classifyLoginError(errorMessage)) {
        case 'new_account':
          // The code was valid and is now confirmed: go straight to the profile form.
          await PendingCodeStore.clear();
          onNewAccount(email.trim().toLowerCase());
          break;
        case 'invalid_code':
          // Empty the field so the next attempt (or the autofilled new code) can go straight in.
          setCode('');
          setCodeFieldKey((k) => k + 1);
          Alert.alert(t('auth.login.invalidCodeTitle'), t('auth.login.invalidCodeMessage'));
          break;
        case 'expired':
          setCode('');
          setCodeFieldKey((k) => k + 1);
          Alert.alert(t('auth.login.codeExpiredTitle'), t('auth.login.codeExpiredMessage'));
          break;
        case 'rate_limited':
          Alert.alert(t('auth.login.loginFailed'), t('auth.login.rateLimitedMessage'));
          break;
        default:
          Alert.alert(t('auth.login.loginFailed'), t('auth.login.genericErrorMessage'));
      }
    } finally {
      submitting.current = false;
      setLoading(false);
    }
  };

  const handleCodeChange = (value: string) => {
    const digits = value.replace(/\D/g, '').slice(0, CODE_LENGTH);
    setCode(digits);
    // Submit as soon as the code is complete (typed or autofilled from Mail). Not in TEST_MODE:
    // E2E types the code and taps login-button itself.
    if (digits.length === CODE_LENGTH && !isTestMode()) {
      handleLogin(digits);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <ScrollView ref={scrollRef} contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
        <View style={styles.content}>
          {/* Wait for a possibly pending code step before showing (and focusing) the email field. */}
          {!restoring && (
          <>
          <Text style={styles.title}>{t('auth.login.title')}</Text>
          <Text style={styles.subtitle}>{t('auth.login.subtitle')}</Text>

          {!codeSent ? (
            <>
              <Input
                label={t('auth.login.emailLabel')}
                placeholder={t('auth.login.emailPlaceholder')}
                value={email}
                onChangeText={(value) => {
                  setEmail(value);
                  if (emailError) setEmailError(undefined);
                }}
                error={emailError}
                keyboardType="email-address"
                textContentType="emailAddress"
                autoComplete="email"
                autoCapitalize="none"
                autoCorrect={false}
                autoFocus
                returnKeyType="send"
                onSubmitEditing={() => handleSendCode()}
                editable={!loading}
                testID="email-input"
              />

              <Button
                onPress={() => handleSendCode()}
                loading={loading}
                disabled={loading}
                fullWidth
                testID="send-code-button"
              >
                {t('auth.login.sendCode')}
              </Button>
            </>
          ) : (
            <>
              <Text style={styles.hint}>{t('auth.login.codeSentHint', { email: email.trim() })}</Text>
              {resent && (
                <Text style={styles.resent} accessibilityLiveRegion="polite">
                  {t('auth.login.codeResent')}
                </Text>
              )}

              <Input
                key={codeFieldKey}
                label={t('auth.login.codeLabel')}
                placeholder={t('auth.login.codePlaceholder')}
                value={code}
                onChangeText={handleCodeChange}
                keyboardType="number-pad"
                textContentType="oneTimeCode"
                autoComplete="one-time-code"
                autoCapitalize="none"
                autoCorrect={false}
                autoFocus
                editable={!loading}
                testID="code-input"
              />

              <Button
                onPress={() => handleLogin()}
                loading={loading}
                disabled={loading}
                fullWidth
                testID="login-button"
              >
                {t('auth.login.logIn')}
              </Button>

              <View style={styles.linkContainer}>
                <Button
                  variant="ghost"
                  onPress={backToEmailStep}
                  disabled={loading}
                  testID="change-email-button"
                >
                  {t('auth.login.changeEmail')}
                </Button>

                <Button
                  variant="ghost"
                  onPress={() => handleSendCode(true)}
                  disabled={loading || cooldownLeft > 0}
                  testID="resend-code-button"
                >
                  {cooldownLeft > 0
                    ? t('auth.login.resendCodeIn', { seconds: cooldownLeft })
                    : t('auth.login.resendCode')}
                </Button>
              </View>
            </>
          )}
          </>
          )}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background.default,
  },
  scrollContent: {
    flexGrow: 1,
  },
  content: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: spacing.xxxl,
    paddingVertical: spacing.section,
  },
  title: {
    fontSize: fontSize.xxxl,
    fontWeight: fontWeight.bold,
    color: colors.text.primary,
    marginBottom: spacing.sm,
  },
  subtitle: {
    fontSize: fontSize.md,
    color: colors.text.secondary,
    marginBottom: spacing.section,
  },
  hint: {
    fontSize: fontSize.sm,
    color: colors.text.secondary,
    lineHeight: 20,
    marginBottom: spacing.lg,
  },
  resent: {
    fontSize: fontSize.sm,
    color: colors.primary[700],
    fontWeight: fontWeight.semibold,
    marginTop: -spacing.md,
    marginBottom: spacing.lg,
  },
  linkContainer: {
    alignItems: 'center',
    marginTop: spacing.md,
  },
});

/**
 * ProfileForm - Shared registration form for email and social auth flows.
 *
 * Contains: state/hospital/profession/seniority/department pickers,
 * form validation, GDPR consent modal, and submit button.
 *
 * Used by both RegisterScreen (email) and SocialRegistrationScreen (social auth).
 */

import React, { useCallback, useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Alert,
  AccessibilityInfo,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  TextInput,
} from 'react-native';
import { colors, spacing, fontSize, fontWeight, borderRadius } from '@/theme';
import { Button, Picker } from '@/components/ui';
import type { PickerOption } from '@/components/ui';
import { t } from '@/lib/i18n';
import { ConsentBottomSheet } from './ConsentBottomSheet';
import {
  CURRENT_TERMS_VERSION,
  CURRENT_PRIVACY_VERSION,
  createConsentRecord,
} from '@/lib/auth/consent-types';
import { ConsentStorage } from '@/lib/auth/ConsentStorage';
import {
  PROFESSIONS,
  SENIORITY_BY_PROFESSION,
  DEPARTMENT_GROUPS,
  GERMAN_STATES,
  getHospitalsByState,
} from '@/lib/taxonomy';
import type { Profession, Seniority, DepartmentGroup } from '@/lib/taxonomy';

export interface ProfileFormData {
  stateCode: string | undefined;
  hospitalValue: string;
  hospitalRefId: number | null | undefined;
  profession: Profession;
  seniority: Seniority | undefined;
  departmentGroup: DepartmentGroup | undefined;
  termsVersion: string;
  privacyVersion: string;
  // Legacy field mappings
  hospitalId: string;
  specialty: string;
  roleLevel: string;
}

interface ProfileFormProps {
  /** Called when form is submitted and consent is accepted */
  onSubmit: (data: ProfileFormData) => Promise<void>;
  /** Email to display (email registration only) */
  email?: string;
  /** Label for the submit button */
  submitLabel: string;
  /** Footer content rendered below the form */
  footer?: React.ReactNode;
  /** Optional content shown right under the email line, above the fields */
  notice?: React.ReactNode;
}

export default function ProfileForm({ onSubmit, email, submitLabel, footer, notice }: ProfileFormProps) {
  // Required fields
  const [stateCode, setStateCode] = useState<string | null>(null);
  const [hospitalValue, setHospitalValue] = useState<string | null>(null);
  const [missingHospitalName, setMissingHospitalName] = useState('');
  const [profession, setProfession] = useState<Profession | null>(null);
  const [seniority, setSeniority] = useState<Seniority | null>(null);

  // Optional fields
  const [departmentGroup, setDepartmentGroup] = useState<DepartmentGroup | null>(null);

  const [loading, setLoading] = useState(false);
  const [showConsent, setShowConsent] = useState(false);
  // Missing required fields, shown inline under each field (all at once, not one alert at a time)
  const [errors, setErrors] = useState<{ hospital?: string; hospitalMissing?: string; profession?: string; seniority?: string }>({});
  const clearError = useCallback((key: 'hospital' | 'hospitalMissing' | 'profession' | 'seniority') => {
    setErrors((prev) => (prev[key] ? { ...prev, [key]: undefined } : prev));
  }, []);

  // When state changes, reset hospital selection
  const handleStateChange = useCallback((value: string) => {
    setStateCode(value);
    setHospitalValue(null);
    clearError('hospitalMissing');
  }, [clearError]);

  // When profession changes, reset seniority
  const handleProfessionChange = useCallback((value: string) => {
    setProfession(value as Profession);
    setSeniority(null);
    clearError('profession');
    clearError('seniority');
  }, [clearError]);

  // Build seniority options based on selected profession (empty for 'other')
  const seniorityOptions: PickerOption[] = useMemo(() => {
    if (!profession) return [];
    const options = SENIORITY_BY_PROFESSION[profession];
    if (!options || options.length === 0) return [];
    const lang = t('_locale') === 'de' ? 'labelDe' : 'labelEn';
    return options.map((s) => ({
      value: s.value,
      label: s[lang],
    }));
  }, [profession]);

  // Build state options
  const stateOptions: PickerOption[] = useMemo(() => {
    return GERMAN_STATES.map((s) => ({
      value: s.code,
      label: `${s.name} (${s.code})`,
    }));
  }, []);

  // Build hospital options (filtered by selected state, or just "Other" if no state)
  const hospitalOptions: PickerOption[] = useMemo(() => {
    // Fallback for dataset gaps: free-text entry keeps the user onboarding
    // instead of bouncing. Distinct from 'other', which is the privacy opt-out.
    const missingOption: PickerOption = {
      value: 'missing',
      label: t('auth.register.hospitalMissing'),
      pinned: true,
    };
    const otherOption: PickerOption = {
      value: 'other',
      label: t('auth.register.hospitalOther'),
      pinned: true,
    };
    if (!stateCode) return [missingOption, otherOption];
    const hospitals = getHospitalsByState(stateCode);
    const options: PickerOption[] = hospitals.map((h) => ({
      value: String(h.id),
      label: h.name,
      subtitle: h.city,
    }));
    options.push(missingOption, otherOption);
    return options;
  }, [stateCode]);

  // Build department group options
  const departmentOptions: PickerOption[] = useMemo(() => {
    const lang = t('_locale') === 'de' ? 'labelDe' : 'labelEn';
    return DEPARTMENT_GROUPS.map((d) => ({
      value: d.value,
      label: d[lang],
    }));
  }, []);

  // Build profession options
  const professionOptions: PickerOption[] = useMemo(() => {
    const lang = t('_locale') === 'de' ? 'labelDe' : 'labelEn';
    return PROFESSIONS.map((p) => ({
      value: p.value,
      label: p[lang],
    }));
  }, []);

  const validateForm = (): boolean => {
    const next: typeof errors = {};
    if (!hospitalValue) {
      next.hospital = t('auth.register.hospitalRequiredMessage');
    } else if (hospitalValue === 'missing' && !missingHospitalName.trim()) {
      next.hospitalMissing = t('auth.register.hospitalMissingRequiredMessage');
    }
    if (!profession) {
      next.profession = t('auth.register.professionRequiredMessage');
    } else if (profession !== 'other' && !seniority) {
      next.seniority = t('auth.register.seniorityRequiredMessage');
    }
    setErrors(next);
    const ok = Object.keys(next).length === 0;
    if (!ok) AccessibilityInfo.announceForAccessibility(t('auth.register.fixMarkedFields'));
    return ok;
  };
  const hasErrors = Object.values(errors).some(Boolean);

  const handleSubmitPress = () => {
    if (!validateForm()) return;
    setShowConsent(true);
  };

  const handleConsentAccepted = async () => {
    try {
      setLoading(true);

      const consentRecord = createConsentRecord();
      const hospitalRefId = hospitalValue === 'other' || hospitalValue === 'missing'
        ? null
        : (hospitalValue ? parseInt(hospitalValue, 10) : undefined);

      await onSubmit({
        stateCode: stateCode || undefined,
        hospitalValue: hospitalValue!,
        hospitalRefId,
        profession: profession!,
        seniority: profession === 'other' ? undefined : seniority!,
        departmentGroup: departmentGroup || undefined,
        termsVersion: CURRENT_TERMS_VERSION,
        privacyVersion: CURRENT_PRIVACY_VERSION,
        // Legacy field mappings. For 'missing', the free-text hospital name
        // travels in hospital_id so we can find and map it to a real entry
        // later (hospital_ref_id IS NULL AND hospital_id != 'not_specified').
        hospitalId: hospitalValue === 'missing' ? missingHospitalName.trim() : 'not_specified',
        specialty: departmentGroup || 'not_specified',
        roleLevel: seniority || 'not_specified',
      });

      await ConsentStorage.save(consentRecord);
      setShowConsent(false);
    } catch (error) {
      console.error('[ProfileForm] Submission failed:', error);
      setShowConsent(false);
      const m = error instanceof Error ? error.message.toLowerCase() : '';
      Alert.alert(
        t('auth.register.registrationFailed'),
        // Apple/Google: registration token older than 30 min, or the account exists meanwhile
        m.includes('sign in again') || m.includes('already registered')
          ? t('auth.register.signInAgainMessage')
          // Email: the code was used up from another device meanwhile; a new code fixes it
          : m.includes('verif')
            ? t('auth.register.verifyAgainMessage')
            : t('auth.login.genericErrorMessage'),
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.content}>
          <Text style={styles.title}>{t('auth.register.title')}</Text>
          <Text style={styles.subtitle}>{t('auth.register.subtitle')}</Text>

          {email && (
            <Text style={styles.emailLabel}>{t('auth.register.email', { email })}</Text>
          )}

          {notice}

          <Picker
            label={t('auth.register.stateLabel')}
            value={stateCode}
            options={stateOptions}
            onSelect={handleStateChange}
            placeholder={t('auth.register.statePlaceholder')}
            testID="state-picker"
          />

          <Picker
            label={t('auth.register.hospitalLabel')}
            value={hospitalValue}
            options={hospitalOptions}
            onSelect={(value) => {
              setHospitalValue(value);
              clearError('hospital');
              clearError('hospitalMissing');
            }}
            placeholder={t('auth.register.hospitalPlaceholder')}
            error={errors.hospital}
            searchable={!!stateCode}
            searchPlaceholder={stateCode ? t('auth.register.hospitalPlaceholder') : undefined}
            searchMinChars={2}
            searchHint={stateCode ? t('auth.register.hospitalSearchHint') : undefined}
            testID="hospital-picker"
          />

          {hospitalValue === 'missing' && (
            <View style={styles.missingHospitalBlock} accessible={false} collapsable={false}>
              <Text style={styles.missingHospitalLabel}>
                {t('auth.register.hospitalMissingLabel')}
              </Text>
              <TextInput
                style={styles.missingHospitalInput}
                value={missingHospitalName}
                onChangeText={(value) => {
                  setMissingHospitalName(value);
                  clearError('hospitalMissing');
                }}
                placeholder={t('auth.register.hospitalMissingPlaceholder')}
                placeholderTextColor={colors.text.tertiary}
                autoCapitalize="words"
                autoCorrect={false}
                accessible={true}
                testID="hospital-missing-input"
              />
              {errors.hospitalMissing ? (
                <Text style={styles.fieldError} accessibilityLiveRegion="polite">{errors.hospitalMissing}</Text>
              ) : (
                <Text style={styles.missingHospitalHint}>
                  {t('auth.register.hospitalMissingHint')}
                </Text>
              )}
            </View>
          )}

          <Picker
            label={t('auth.register.professionLabel')}
            value={profession}
            options={professionOptions}
            onSelect={handleProfessionChange}
            placeholder={t('auth.register.professionPlaceholder')}
            error={errors.profession}
            testID="profession-picker"
          />

          {profession && seniorityOptions.length > 0 && (
            <Picker
              label={t('auth.register.seniorityLabel')}
              value={seniority}
              options={seniorityOptions}
              onSelect={(v) => {
                setSeniority(v as Seniority);
                clearError('seniority');
              }}
              placeholder={t('auth.register.seniorityPlaceholder')}
              error={errors.seniority}
              testID="seniority-picker"
            />
          )}

          <Picker
            label={t('auth.register.departmentLabel')}
            value={departmentGroup}
            options={departmentOptions}
            onSelect={(v) => setDepartmentGroup(v as DepartmentGroup)}
            placeholder={t('auth.register.departmentPlaceholder')}
            testID="department-picker"
          />

          {hasErrors && (
            <Text style={styles.formError} accessibilityLiveRegion="polite">
              {t('auth.register.fixMarkedFields')}
            </Text>
          )}

          <Button
            onPress={handleSubmitPress}
            loading={loading}
            disabled={loading}
            fullWidth
            testID="register-button"
            style={styles.registerButton}
          >
            {submitLabel}
          </Button>

          <Text style={styles.preAnnounce}>{t('consent.preAnnounce')}</Text>

          {footer}
        </View>
      </ScrollView>

      <ConsentBottomSheet
        visible={showConsent}
        onAccept={handleConsentAccepted}
        onCancel={() => setShowConsent(false)}
        mode="initial"
        loading={loading}
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  missingHospitalBlock: {
    marginTop: -spacing.sm,
    marginBottom: spacing.lg,
  },
  missingHospitalLabel: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.medium,
    color: colors.text.secondary,
    marginBottom: spacing.xs,
  },
  missingHospitalInput: {
    borderWidth: 1,
    borderColor: colors.grey[300],
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    fontSize: fontSize.md,
    color: colors.text.primary,
    backgroundColor: colors.background.paper,
  },
  missingHospitalHint: {
    fontSize: fontSize.xs,
    color: colors.text.tertiary,
    marginTop: spacing.xs,
  },
  container: {
    flex: 1,
    backgroundColor: colors.background.default,
  },
  scrollContent: {
    flexGrow: 1,
  },
  content: {
    flex: 1,
    paddingHorizontal: spacing.xxxl,
    paddingVertical: spacing.xxl,
  },
  title: {
    fontSize: fontSize.xxl,
    fontWeight: fontWeight.bold,
    color: colors.text.primary,
    marginBottom: spacing.sm,
  },
  subtitle: {
    fontSize: fontSize.md,
    color: colors.text.secondary,
    marginBottom: spacing.xxl,
  },
  emailLabel: {
    fontSize: fontSize.sm,
    color: colors.text.tertiary,
    marginBottom: spacing.xxl,
  },
  registerButton: {
    marginTop: spacing.md,
  },
  fieldError: {
    fontSize: fontSize.xs,
    color: colors.error.main,
    marginTop: spacing.xs,
  },
  formError: {
    fontSize: fontSize.sm,
    color: colors.error.main,
    textAlign: 'center',
    marginBottom: spacing.sm,
  },
  preAnnounce: {
    fontSize: fontSize.xs,
    color: colors.text.tertiary,
    textAlign: 'center',
    marginTop: spacing.sm,
  },
});

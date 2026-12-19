/**
 * RegisterScreen - Email registration flow
 * Reached from the one email flow (LoginScreen) after a valid code for an address without an account.
 * Uses shared ProfileForm for the registration form.
 */

import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { colors, spacing, fontSize } from '@/theme';
import { Button } from '@/components/ui';
import { useAuth } from '@/lib/auth/auth-context';
import { AuthService } from '../services/AuthService';
import { t } from '@/lib/i18n';
import ProfileForm from '../components/ProfileForm';
import type { ProfileFormData } from '../components/ProfileForm';

interface RegisterScreenProps {
  email: string;
  /** Back to the welcome screen (Apple / Google / another address) */
  onChooseOtherSignIn: () => void;
}

export default function RegisterScreen({ email, onChooseOtherSignIn }: RegisterScreenProps) {
  const { signIn } = useAuth();

  const handleSubmit = async (data: ProfileFormData) => {
    const result = await AuthService.register({
      email,
      hospitalId: data.hospitalId,
      specialty: data.specialty,
      roleLevel: data.roleLevel,
      stateCode: data.stateCode,
      profession: data.profession,
      seniority: data.seniority,
      departmentGroup: data.departmentGroup,
      hospitalRefId: data.hospitalRefId,
      termsVersion: data.termsVersion,
      privacyVersion: data.privacyVersion,
    });

    await signIn(result.user, result.token, result.expiresAt);
  };

  return (
    <ProfileForm
      onSubmit={handleSubmit}
      email={email}
      submitLabel={t('auth.register.createAccount')}
      notice={
        // A returning user who signed up with Apple/Google, or with another address, would otherwise
        // create a second account without noticing.
        <View style={styles.notice} accessible={false} collapsable={false}>
          <Text style={styles.noticeText}>{t('auth.register.newAccountNotice')}</Text>
          <Button
            variant="ghost"
            onPress={onChooseOtherSignIn}
            testID="choose-other-signin-button"
          >
            {t('auth.register.chooseOtherSignIn')}
          </Button>
        </View>
      }
    />
  );
}

const styles = StyleSheet.create({
  notice: {
    marginTop: -spacing.lg,
    marginBottom: spacing.xl,
    alignItems: 'flex-start',
  },
  noticeText: {
    fontSize: fontSize.sm,
    color: colors.text.secondary,
    lineHeight: 20,
  },
});

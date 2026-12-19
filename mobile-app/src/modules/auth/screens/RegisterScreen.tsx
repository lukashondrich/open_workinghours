/**
 * RegisterScreen - Email registration flow
 * Reached from the one email flow (LoginScreen) after a valid code for an address without an account.
 * Uses shared ProfileForm for the registration form.
 */

import React from 'react';
import { Platform } from 'react-native';
import { useAuth } from '@/lib/auth/auth-context';
import { AuthService } from '../services/AuthService';
import { t } from '@/lib/i18n';
import ProfileForm from '../components/ProfileForm';
import NewAccountNotice from '../components/NewAccountNotice';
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
        <NewAccountNotice
          text={t('auth.register.newAccountNotice', { provider: Platform.OS === 'ios' ? 'Apple' : 'Google' })}
          onChooseOtherSignIn={onChooseOtherSignIn}
        />
      }
    />
  );
}


/**
 * Shown above the profile form when a sign-in found no account: a returning user who signed
 * up another way (Apple, Google, another email address) would otherwise create a second
 * account without noticing.
 */
import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { colors, spacing, fontSize } from '@/theme';
import { Button } from '@/components/ui';
import { t } from '@/lib/i18n';

interface NewAccountNoticeProps {
  text: string;
  onChooseOtherSignIn: () => void;
}

export default function NewAccountNotice({ text, onChooseOtherSignIn }: NewAccountNoticeProps) {
  return (
    <View style={styles.notice} accessible={false} collapsable={false}>
      <Text style={styles.noticeText}>{text}</Text>
      <Button
        variant="ghost"
        onPress={onChooseOtherSignIn}
        testID="choose-other-signin-button"
        style={styles.button}
      >
        {t('auth.register.chooseOtherSignIn')}
      </Button>
    </View>
  );
}

const styles = StyleSheet.create({
  notice: {
    marginBottom: spacing.xl,
    alignItems: 'flex-start',
  },
  // ghost buttons carry horizontal padding; here the label should line up with the text above
  button: {
    paddingHorizontal: 0,
    alignSelf: 'flex-start',
  },
  noticeText: {
    fontSize: fontSize.sm,
    color: colors.text.secondary,
    lineHeight: 20,
  },
});

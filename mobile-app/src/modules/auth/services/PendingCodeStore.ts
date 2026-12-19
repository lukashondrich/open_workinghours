/**
 * Remembers an email-code step in progress, so a user who leaves the app to read the mail
 * (and whose app gets closed in the background) comes back to the code field instead of
 * the welcome screen. Stored in SecureStore (it contains the email address); dropped after
 * the code's lifetime (backend VERIFICATION_TTL_MINUTES = 15) or once the step is finished.
 */
import * as SecureStore from 'expo-secure-store';

export const CODE_TTL_MS = 15 * 60 * 1000;
const KEY = 'auth_pending_email_code';

export interface PendingCode {
  email: string;
  sentAt: number; // ms since epoch
}

export function isFresh(pending: PendingCode | null | undefined, now: number = Date.now()): pending is PendingCode {
  if (!pending || typeof pending.email !== 'string' || !pending.email || typeof pending.sentAt !== 'number') return false;
  const age = now - pending.sentAt;
  return age >= 0 && age < CODE_TTL_MS;
}

export const PendingCodeStore = {
  async load(): Promise<PendingCode | null> {
    try {
      const raw = await SecureStore.getItemAsync(KEY);
      if (!raw) return null;
      const pending = JSON.parse(raw) as PendingCode;
      if (isFresh(pending)) return pending;
      await SecureStore.deleteItemAsync(KEY);
      return null;
    } catch {
      return null;
    }
  },

  async save(email: string): Promise<void> {
    try {
      await SecureStore.setItemAsync(KEY, JSON.stringify({ email, sentAt: Date.now() }));
    } catch {
      // Not critical: the user can always request a new code.
    }
  },

  async clear(): Promise<void> {
    try {
      await SecureStore.deleteItemAsync(KEY);
    } catch {
      // ignore
    }
  },
};

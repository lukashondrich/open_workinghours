/**
 * Classify the error text of POST /auth/login (AuthService.login throws `new Error(detail)`).
 *
 * The email flow is one flow for everyone ("Weiter mit E-Mail"): request a code, enter it,
 * then either log in (account exists) or continue to the profile form (new address).
 * A valid code for an address without an account answers 404 "… Please register first."
 * (backend since 2026-12-19); the login has then already marked the code as confirmed,
 * which is exactly what POST /auth/register requires, so no second code is needed.
 */
export type LoginErrorKind = 'new_account' | 'invalid_code' | 'expired' | 'rate_limited' | 'other';

export function classifyLoginError(message: string): LoginErrorKind {
  const m = message.toLowerCase();
  // Only the backend's own phrase: a generic 404 ("Not Found" from a proxy/unknown route) or
  // "Demo user not found" must not send anyone to the registration form.
  if (m.includes('register first')) return 'new_account';
  if (m.includes('code expired')) return 'expired'; // not "Authentication expired" from /auth/me
  if (m.includes('rate limit') || m.includes('too many')) return 'rate_limited';
  if (m.includes('invalid verification code') || m.includes('invalid code')) return 'invalid_code';
  return 'other';
}

/** Cheap local check before asking the server to send a code (the server validates properly). */
export function isPlausibleEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value.trim());
}

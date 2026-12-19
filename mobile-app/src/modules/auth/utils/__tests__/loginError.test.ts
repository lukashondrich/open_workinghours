import { classifyLoginError, isPlausibleEmail } from '../loginError';

describe('classifyLoginError', () => {
  it('treats the backend "register first" answer (valid code, no account) as a new account', () => {
    expect(classifyLoginError('No account found for this email. Please register first.')).toBe('new_account');
  });

  it('keeps recognising the pre-2026-03 backend text', () => {
    expect(classifyLoginError('User not found. Please register first.')).toBe('new_account');
  });

  it('separates a wrong code from an expired one', () => {
    expect(classifyLoginError('Invalid verification code.')).toBe('invalid_code');
    expect(classifyLoginError('Invalid verification code')).toBe('invalid_code'); // TEST_MODE mock
    expect(classifyLoginError('Verification code expired. Please request a new one.')).toBe('expired');
  });

  it('does not send a generic or demo "not found" to the registration form', () => {
    expect(classifyLoginError('Not Found')).toBe('other'); // FastAPI unknown route / proxy
    expect(classifyLoginError('Demo user not found. Please run the seed script.')).toBe('other');
  });

  it('does not report an expired session as an expired code', () => {
    expect(classifyLoginError('Authentication expired. Please login again.')).toBe('other');
  });

  it('recognises the backend rate limit', () => {
    expect(classifyLoginError('Rate limit exceeded. Please try again later.')).toBe('rate_limited');
    expect(classifyLoginError('Too many requests')).toBe('rate_limited');
  });

  it('leaves anything else to the generic message', () => {
    expect(classifyLoginError('Network request failed')).toBe('other');
  });
});

describe('isPlausibleEmail', () => {
  it('accepts ordinary addresses, also with spaces around them', () => {
    expect(isPlausibleEmail('ärztin@klinik.de')).toBe(true);
    expect(isPlausibleEmail(' name+owh@googlemail.com ')).toBe(true);
  });

  it('rejects obvious typos before a code is requested', () => {
    expect(isPlausibleEmail('name@klinik')).toBe(false);
    expect(isPlausibleEmail('name klinik.de')).toBe(false);
    expect(isPlausibleEmail('@klinik.de')).toBe(false);
    expect(isPlausibleEmail('')).toBe(false);
  });
});

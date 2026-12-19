import { classifyLoginError } from '../loginError';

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

  it('leaves anything else to the generic message', () => {
    expect(classifyLoginError('Network request failed')).toBe('other');
    expect(classifyLoginError('Too many requests')).toBe('other');
  });
});

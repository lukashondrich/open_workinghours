import { CODE_TTL_MS, isFresh } from '../PendingCodeStore';

describe('isFresh (pending email-code step)', () => {
  const now = 1_800_000_000_000;

  it('keeps a step that is younger than the code lifetime', () => {
    expect(isFresh({ email: 'a@b.de', sentAt: now - 60_000 }, now)).toBe(true);
    expect(isFresh({ email: 'a@b.de', sentAt: now - CODE_TTL_MS + 1 }, now)).toBe(true);
  });

  it('drops a step once the code has expired', () => {
    expect(isFresh({ email: 'a@b.de', sentAt: now - CODE_TTL_MS }, now)).toBe(false);
  });

  it('drops missing, malformed or future-dated entries', () => {
    expect(isFresh(null, now)).toBe(false);
    expect(isFresh({ email: '', sentAt: now }, now)).toBe(false);
    expect(isFresh({ email: 'a@b.de', sentAt: now + 60_000 }, now)).toBe(false);
    expect(isFresh({ email: 'a@b.de' } as never, now)).toBe(false);
  });
});

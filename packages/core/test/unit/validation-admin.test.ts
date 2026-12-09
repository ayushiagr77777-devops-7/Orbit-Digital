import { describe, expect, it } from 'vitest';
import { isValidAdminToken } from '../../src/context/admin';
import { parseCheckoutInput } from '../../src/validation/checkout';

const pid = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const good = {
  email: 'a@b.in',
  idempotencyKey: 'abcdefghijklmnop',
  lines: [{ productId: pid(1), quantity: 1 }],
};

describe('admin token (feature #8)', () => {
  it('accepts only the exact token', () => {
    expect(isValidAdminToken('secret', 'secret')).toBe(true);
    expect(isValidAdminToken('secreT', 'secret')).toBe(false);
    expect(isValidAdminToken('', 'secret')).toBe(false);
    expect(isValidAdminToken(undefined, 'secret')).toBe(false);
  });
  it('never matches when no token is configured, even for an empty header', () => {
    expect(isValidAdminToken('', '')).toBe(false);
    expect(isValidAdminToken('anything', '')).toBe(false);
  });
});

describe('checkout input validation', () => {
  it('accepts a valid cart', () => {
    expect(parseCheckoutInput(good).lines).toHaveLength(1);
  });
  it('rejects bad emails, short keys and bad quantities', () => {
    expect(() => parseCheckoutInput({ ...good, email: 'nope' })).toThrow();
    expect(() => parseCheckoutInput({ ...good, idempotencyKey: 'short' })).toThrow();
    expect(() =>
      parseCheckoutInput({ ...good, lines: [{ productId: pid(1), quantity: 0 }] }),
    ).toThrow();
    expect(() =>
      parseCheckoutInput({ ...good, lines: [{ productId: pid(1), quantity: 11 }] }),
    ).toThrow();
  });
  it('allows at most 5 lines and no repeated product', () => {
    const six = Array.from({ length: 6 }, (_, i) => ({ productId: pid(i), quantity: 1 }));
    expect(() => parseCheckoutInput({ ...good, lines: six })).toThrow();
    const five = six.slice(0, 5);
    expect(parseCheckoutInput({ ...good, lines: five }).lines).toHaveLength(5);
    expect(() =>
      parseCheckoutInput({
        ...good,
        lines: [
          { productId: pid(1), quantity: 1 },
          { productId: pid(1), quantity: 1 },
        ],
      }),
    ).toThrow(/only once/);
  });
});

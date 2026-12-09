import { describe, expect, it } from 'vitest';
import { formatPaise, emiPerMonth, savingsPaise } from './money';
import { formatCountdown, describeDuration, statusAt } from './time';
import { reasonMessage } from './reasons';

describe('formatPaise', () => {
  it('uses Indian digit grouping', () => {
    expect(formatPaise(5499900)).toBe('₹54,999');
    expect(formatPaise(12345600)).toBe('₹1,23,456');
  });
  it('shows paise only when there are some', () => {
    expect(formatPaise(12345678)).toBe('₹1,23,456.78');
  });
  it('accepts the Paise string scalar', () => {
    expect(formatPaise('9999900')).toBe('₹99,999');
  });
});

describe('money helpers', () => {
  it('rounds EMI up to a whole rupee', () => expect(emiPerMonth(1000000) % 100).toBe(0));
  it('never reports negative savings', () => expect(savingsPaise(100, 200)).toBe(0));
});

describe('countdown', () => {
  it('formats hh:mm:ss', () => expect(formatCountdown(8_070_000)).toBe('02:14:30'));
  it('adds days when over 24 hours', () => expect(formatCountdown(90_000_000)).toBe('1d 01:00:00'));
  it('never goes negative', () => expect(formatCountdown(-5000)).toBe('00:00:00'));
  it('speaks durations for screen readers', () =>
    expect(describeDuration(3_660_000)).toBe('1 hour 1 minute'));
});

describe('statusAt', () => {
  it('is upcoming, live, then ended', () => {
    expect(statusAt(10, 20, 5)).toBe('UPCOMING');
    expect(statusAt(10, 20, 10)).toBe('LIVE');
    expect(statusAt(10, 20, 20)).toBe('ENDED');
  });
});

describe('reasonMessage', () => {
  it('explains the per-customer limit', () => {
    expect(reasonMessage('LIMIT_EXCEEDED', { available: 0, maxPerCustomer: 1 })).toContain(
      'limit of 1',
    );
  });
  it('tells the shopper how many are left', () => {
    expect(reasonMessage('INSUFFICIENT_STOCK', { available: 3 })).toContain('Only 3 left');
  });
});

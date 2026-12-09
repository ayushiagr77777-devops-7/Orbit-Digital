import { describe, expect, it } from 'vitest';
import {
  crossedLowStock,
  currentPrice,
  discountPercent,
  isLowStock,
  isSoldOut,
  lowStockThresholdFor,
  normaliseEmail,
  restockSuggestion,
  saleStatus,
} from '../../src/domain';

const sale = {
  startsAt: new Date('2026-11-27T00:00:00Z'),
  endsAt: new Date('2026-11-30T00:00:00Z'),
};

describe('sale status (feature #3, #26)', () => {
  it('is UPCOMING before, LIVE during, ENDED at and after the end', () => {
    expect(saleStatus(sale, new Date('2026-11-26T23:59:59Z'))).toBe('UPCOMING');
    expect(saleStatus(sale, new Date('2026-11-27T00:00:00Z'))).toBe('LIVE');
    expect(saleStatus(sale, new Date('2026-11-29T23:59:59Z'))).toBe('LIVE');
    expect(saleStatus(sale, new Date('2026-11-30T00:00:00Z'))).toBe('ENDED');
  });
  it('uses the sale price only while LIVE', () => {
    const p = { mrp: 8999900, salePrice: 5499900 };
    expect(currentPrice(p, 'LIVE')).toBe(5499900);
    expect(currentPrice(p, 'UPCOMING')).toBe(8999900);
    expect(currentPrice(p, 'ENDED')).toBe(8999900);
    expect(currentPrice(p, null)).toBe(8999900);
  });
});

describe('product flags (feature #5, #27)', () => {
  it('sold out at zero, low stock only above zero and at or under the threshold', () => {
    expect(isSoldOut({ stock: 0 })).toBe(true);
    expect(isSoldOut({ stock: 1 })).toBe(false);
    expect(isLowStock({ stock: 0, lowStockThreshold: 5 })).toBe(false);
    expect(isLowStock({ stock: 5, lowStockThreshold: 5 })).toBe(true);
    expect(isLowStock({ stock: 6, lowStockThreshold: 5 })).toBe(false);
  });
  it('rounds the discount percentage', () => {
    expect(discountPercent(8999900, 5499900)).toBe(39);
    expect(discountPercent(100, 100)).toBe(0);
    expect(discountPercent(0, 0)).toBe(0);
  });
  it('threshold is 10% of starting stock with a minimum of 5', () => {
    expect(lowStockThresholdFor(50)).toBe(5);
    expect(lowStockThresholdFor(500)).toBe(50);
    expect(lowStockThresholdFor(30)).toBe(5);
    expect(lowStockThresholdFor(800)).toBe(80);
  });
});

describe('smart low-stock alert (feature #28)', () => {
  it('fires only on the crossing, not on every later order', () => {
    expect(crossedLowStock(7, 6, 5)).toBe(false); // still above
    expect(crossedLowStock(6, 5, 5)).toBe(true); // crosses exactly at the threshold
    expect(crossedLowStock(5, 4, 5)).toBe(false); // already below, no repeat
    expect(crossedLowStock(1, 0, 5)).toBe(false);
  });
});

describe('helpers', () => {
  it('normalises emails so limits cannot be dodged with case or spaces', () => {
    expect(normaliseEmail('  Asha@Example.COM ')).toBe('asha@example.com');
  });
  it('gives plain-English restock advice (feature #20)', () => {
    const s = (unitsSold: number, sellThroughPercent: number, minutesToSellOut: number | null) =>
      restockSuggestion({ unitsSold, sellThroughPercent, minutesToSellOut });
    expect(s(0, 0, null)).toMatch(/No sales/);
    expect(s(50, 100, 14)).toMatch(/Increase stock by 100%/);
    expect(s(50, 100, 200)).toMatch(/60%/);
    expect(s(50, 100, 2000)).toMatch(/30%/);
    expect(s(90, 90, null)).toMatch(/10%/);
    expect(s(60, 60, null)).toMatch(/Keep the same/);
    expect(s(30, 30, null)).toMatch(/Reduce stock by 20%/);
    expect(s(5, 5, null)).toMatch(/Overstocked/);
  });
});

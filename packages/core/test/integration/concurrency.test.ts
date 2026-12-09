import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { checkout } from '../../src/services/checkout';
import { createTestEnv, key, productBySku, type TestEnv } from '../helpers/testDb';

// THE proof for the zero-overselling guarantee (feature #22, #21).
// 200 shoppers hit a product with stock 10 at the same moment.
describe('concurrency: no overselling', () => {
  let env: TestEnv;
  beforeAll(async () => (env = await createTestEnv()));
  afterAll(async () => env.cleanup());

  it('stock 10, 200 concurrent checkouts: exactly 10 succeed, 190 are rejected, stock ends at 0', async () => {
    const p = await productBySku(env.db, 'ACC-CHG65');
    await env.db.query('UPDATE products SET stock = 10, starting_stock = 10 WHERE id = $1', [p.id]);

    const results = await Promise.all(
      Array.from({ length: 200 }, (_, i) =>
        checkout(env.ctx(), {
          email: `shopper${i}@example.com`, // distinct customers, so only STOCK is the limit
          idempotencyKey: key(),
          lines: [{ productId: p.id, quantity: 1 }],
        }),
      ),
    );

    const confirmed = results.filter((r) => r.status === 'CONFIRMED');
    const rejected = results.filter((r) => r.status === 'REJECTED');
    expect(confirmed).toHaveLength(10);
    expect(rejected).toHaveLength(190);
    // Every rejection says why, and the reason is about stock.
    for (const r of rejected) {
      expect(['SOLD_OUT', 'INSUFFICIENT_STOCK']).toContain(r.failedLines[0]!.reason);
    }

    expect((await productBySku(env.db, 'ACC-CHG65')).stock).toBe(0);

    // The audit trail agrees: ten SALE events, and the stock level after each is 9..0.
    const ev = await env.db.query<{ stock_after: number }>(
      `SELECT stock_after FROM stock_events WHERE product_id = $1 AND type = 'SALE' ORDER BY id`,
      [p.id],
    );
    expect(ev.rows.map((r) => r.stock_after)).toEqual([9, 8, 7, 6, 5, 4, 3, 2, 1, 0]);

    // The independent oversell check reads the audit trail, not a checkout counter.
    const summary = await env.deps.reports.saleSummary();
    expect(summary.oversoldUnits).toBe(0);
    expect(summary.totalOrders).toBe(10);
    expect(summary.soldOutProducts).toBeGreaterThanOrEqual(1);
  });

  it('multi-line carts that overlap in opposite order never deadlock', async () => {
    const a = await productBySku(env.db, 'ACC-PWR20');
    const b = await productBySku(env.db, 'SMH-LUMA');
    // 60 carts: half list A then B, half list B then A. Sorting by id makes lock order identical.
    const results = await Promise.all(
      Array.from({ length: 60 }, (_, i) =>
        checkout(env.ctx(), {
          email: `multi${i}@example.com`,
          idempotencyKey: key(),
          lines:
            i % 2 === 0
              ? [
                  { productId: a.id, quantity: 1 },
                  { productId: b.id, quantity: 1 },
                ]
              : [
                  { productId: b.id, quantity: 1 },
                  { productId: a.id, quantity: 1 },
                ],
        }),
      ),
    );
    expect(results.every((r) => r.status === 'CONFIRMED')).toBe(true);
    expect((await env.deps.reports.saleSummary()).oversoldUnits).toBe(0);
  });

  it('20 concurrent requests with the SAME idempotency key create exactly one order', async () => {
    const p = await productBySku(env.db, 'SMH-CAM');
    const before = (await productBySku(env.db, 'SMH-CAM')).stock;
    const sameKey = key();
    const results = await Promise.all(
      Array.from({ length: 20 }, () =>
        checkout(env.ctx(), {
          email: 'double.click@example.com',
          idempotencyKey: sameKey,
          lines: [{ productId: p.id, quantity: 1 }],
        }),
      ),
    );
    expect(results.every((r) => r.status === 'CONFIRMED')).toBe(true);
    expect(new Set(results.map((r) => r.order!.id)).size).toBe(1);
    expect((await productBySku(env.db, 'SMH-CAM')).stock).toBe(before - 1);
    const orders = await env.db.query('SELECT 1 FROM orders WHERE idempotency_key = $1', [sameKey]);
    expect(orders.rowCount).toBe(1);
  });
});

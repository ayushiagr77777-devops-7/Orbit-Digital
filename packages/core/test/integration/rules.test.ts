import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { checkout } from '../../src/services/checkout';
import { recentStockEvents, resetDemo, restockProduct } from '../../src/services/inventory';
import { updateSaleWindow } from '../../src/services/sale';
import { Topics } from '../../src/pubsub/PubSub';
import { createTestEnv, key, productBySku, type TestEnv } from '../helpers/testDb';

let env: TestEnv;
beforeAll(async () => (env = await createTestEnv()));
afterAll(async () => env.cleanup());

const line = (productId: string, quantity = 1) => ({ productId, quantity });
const buy = (email: string, lines: ReturnType<typeof line>[], k = key()) =>
  checkout(env.ctx(), { email, idempotencyKey: k, lines });

describe('all-or-nothing checkout (#23)', () => {
  it('one failing line undoes the other lines, including their audit rows and limits', async () => {
    const ok = await productBySku(env.db, 'AUD-BASS');
    const scarce = await productBySku(env.db, 'LAP-TG15');
    await env.db.query('UPDATE products SET stock = 0 WHERE id = $1', [scarce.id]);
    const before = (await productBySku(env.db, 'AUD-BASS')).stock;

    const r = await buy('atomic@example.com', [line(ok.id), line(scarce.id)]);

    expect(r.status).toBe('REJECTED');
    expect(r.order).toBeNull();
    expect(r.failedLines).toEqual([{ productId: scarce.id, reason: 'SOLD_OUT', available: 0 }]);
    expect((await productBySku(env.db, 'AUD-BASS')).stock).toBe(before); // untouched
    const leftovers = await env.db.query(
      `SELECT (SELECT COUNT(*) FROM customer_product_totals WHERE email_normalised = 'atomic@example.com')::int AS limits,
              (SELECT COUNT(*) FROM orders WHERE email_normalised = 'atomic@example.com')::int AS orders`,
    );
    expect(leftovers.rows[0]).toEqual({ limits: 0, orders: 0 });
  });

  it('reports INSUFFICIENT_STOCK with how many are left', async () => {
    const p = await productBySku(env.db, 'WRB-STEP');
    await env.db.query('UPDATE products SET stock = 1 WHERE id = $1', [p.id]);
    const r = await buy('few@example.com', [line(p.id, 2)]);
    expect(r.failedLines).toEqual([
      { productId: p.id, reason: 'INSUFFICIENT_STOCK', available: 1 },
    ]);
  });

  it('reports invalid products', async () => {
    const r = await buy('x@example.com', [line('00000000-0000-4000-8000-000000000000')]);
    expect(r.failedLines[0]!.reason).toBe('INVALID_PRODUCT');
  });
});

describe('per-customer limit (#24)', () => {
  it('allows 2 per customer normally, then refuses, even with a different email casing', async () => {
    const p = await productBySku(env.db, 'GAM-PROPAD');
    expect((await buy('Limit@Example.com', [line(p.id, 2)])).status).toBe('CONFIRMED');
    const r = await buy('  limit@example.COM ', [line(p.id, 1)]);
    expect(r.status).toBe('REJECTED');
    expect(r.failedLines[0]).toEqual({ productId: p.id, reason: 'LIMIT_EXCEEDED', available: 0 });
    // A different customer is unaffected.
    expect((await buy('other@example.com', [line(p.id, 1)])).status).toBe('CONFIRMED');
  });

  it('doorbusters allow only 1 per customer', async () => {
    const p = await productBySku(env.db, 'PHN-PXP15');
    expect((await buy('door@example.com', [line(p.id, 2)])).failedLines[0]!.reason).toBe(
      'LIMIT_EXCEEDED',
    );
    expect((await buy('door@example.com', [line(p.id, 1)])).status).toBe('CONFIRMED');
    expect((await buy('door@example.com', [line(p.id, 1)])).status).toBe('REJECTED');
  });

  it('a bot using many parallel requests still cannot pass the cap', async () => {
    const p = await productBySku(env.db, 'SMH-ECHO'); // doorbuster, cap 1
    const results = await Promise.all(
      Array.from({ length: 30 }, () => buy('bot@example.com', [line(p.id)])),
    );
    expect(results.filter((r) => r.status === 'CONFIRMED')).toHaveLength(1);
  });
});

describe('duplicate-order protection (#25)', () => {
  it('a repeated key returns the original order and takes stock only once', async () => {
    const p = await productBySku(env.db, 'AUD-PBPRO');
    const before = (await productBySku(env.db, 'AUD-PBPRO')).stock;
    const k = key();
    const first = await buy('dup@example.com', [line(p.id)], k);
    const second = await buy('dup@example.com', [line(p.id)], k);
    expect(second.order!.id).toBe(first.order!.id);
    expect((await productBySku(env.db, 'AUD-PBPRO')).stock).toBe(before - 1);
  });
});

describe('sale window (#26)', () => {
  it('refuses checkout outside the window with SALE_NOT_LIVE and does not touch stock', async () => {
    const p = await productBySku(env.db, 'LAP-AERO14');
    const before = (await productBySku(env.db, 'LAP-AERO14')).stock;
    env.setNow(new Date(Date.now() + 10 * 24 * 3600 * 1000)); // after the sale
    const r = await buy('late@example.com', [line(p.id)]);
    expect(r.status).toBe('REJECTED');
    expect(r.failedLines[0]!.reason).toBe('SALE_NOT_LIVE');
    env.setNow(new Date());
    expect((await productBySku(env.db, 'LAP-AERO14')).stock).toBe(before);
  });

  it('admin can move the window, which is published live (#12, #3)', async () => {
    const it = env.pubsub.subscribe(Topics.SALE_STATUS_CHANGED);
    const next = it.next();
    const s = new Date(Date.now() - 1000);
    await updateSaleWindow(env.ctx({ admin: true }), s, new Date(s.getTime() + 3600_000));
    expect((await next).value).toMatchObject({ name: 'Orbit Black Friday 2026' });
    await it.return!();
    await expect(updateSaleWindow(env.ctx({ admin: true }), s, s)).rejects.toThrow(/end after/);
  });
});

describe('live events (#4, #11, #27, #28)', () => {
  it('publishes stock updates and fires the low-stock alert once, on the crossing only', async () => {
    const p = await productBySku(env.db, 'ACC-PWR20');
    const threshold = p.low; // 50 for a 500-unit product
    await env.db.query('UPDATE products SET stock = $2 WHERE id = $1', [p.id, threshold + 2]);
    env.lowStockAlerts.length = 0;

    const stockFeed = env.pubsub.subscribe(Topics.STOCK_UPDATED);
    const seen: number[] = [];
    const reader = (async () => {
      for await (const msg of stockFeed) {
        seen.push((msg as { stock: number }).stock);
        if (seen.length === 3) break;
      }
    })();

    await buy('low1@example.com', [line(p.id)]); // threshold + 1: still above
    await buy('low2@example.com', [line(p.id)]); // == threshold: CROSSES
    await buy('low3@example.com', [line(p.id)]); // below: must NOT alert again
    await reader;

    expect(seen).toEqual([threshold + 1, threshold, threshold - 1]);
    expect(env.lowStockAlerts).toHaveLength(1);
    expect(env.lowStockAlerts[0]!.stock).toBe(threshold);
  });

  it('only orderPlaced subscribers for real orders: smoke-test orders are never published', async () => {
    const test = await productBySku(env.db, 'TEST-SMOKE');
    const feed = env.pubsub.subscribe(Topics.ORDER_PLACED);
    const got: unknown[] = [];
    void (async () => {
      for await (const m of feed) got.push(m);
    })();
    const r = await buy('smoke@example.com', [line(test.id)]);
    expect(r.status).toBe('CONFIRMED');
    await new Promise((r) => setTimeout(r, 50));
    await feed.return!();
    expect(got).toHaveLength(0);
    const summary = await env.deps.reports.saleSummary();
    const orders = await env.db.query(`SELECT 1 FROM orders WHERE is_test_order`);
    expect(orders.rowCount).toBe(1);
    expect(summary.oversoldUnits).toBe(0);
  });
});

describe('warehouse (#14, #15, #29) and reset (#13)', () => {
  it('restock brings a sold-out product back and is audited', async () => {
    const p = await productBySku(env.db, 'TV-V55');
    await env.db.query('UPDATE products SET stock = 0 WHERE id = $1', [p.id]);
    const updated = await restockProduct(env.ctx({ admin: true }), p.id, 25);
    expect(updated.stock).toBe(25);
    const events = await recentStockEvents(env.ctx({ admin: true }), 5);
    expect(events[0]).toMatchObject({ type: 'RESTOCK', change: 25, stockAfter: 25 });
  });

  it('caps the stock-history page size on the server', async () => {
    const events = await recentStockEvents(env.ctx({ admin: true }), 100_000);
    expect(events.length).toBeLessThanOrEqual(200);
  });

  it('resetDemo restores starting stock, clears orders and the audit trail', async () => {
    await resetDemo(env.ctx({ admin: true }));
    const r = await env.db.query(
      `SELECT (SELECT COUNT(*) FROM orders)::int AS orders,
              (SELECT COUNT(*) FROM stock_events)::int AS events,
              (SELECT COUNT(*) FROM products WHERE stock <> starting_stock)::int AS drifted`,
    );
    expect(r.rows[0]).toEqual({ orders: 0, events: 0, drifted: 0 });
    const s = await env.deps.reports.saleSummary();
    expect(s).toMatchObject({ totalOrders: 0, totalUnits: 0, totalRevenue: 0, oversoldUnits: 0 });
  });
});

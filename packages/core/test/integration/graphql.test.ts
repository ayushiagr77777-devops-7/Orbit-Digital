import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildSchema, createApolloServer, createContext } from '../../src';
import {
  createTestEnv,
  key,
  productBySku,
  TEST_ADMIN_TOKEN,
  type TestEnv,
} from '../helpers/testDb';

let env: TestEnv;
beforeAll(async () => (env = await createTestEnv()));
afterAll(async () => env.cleanup());

async function run(
  query: string,
  variables?: object,
  opts: { admin?: boolean; prod?: boolean; modules?: string[] } = {},
) {
  const schema = buildSchema({
    modules: (opts.modules as never) ?? ['catalog', 'sale', 'orders', 'inventory', 'reports'],
  });
  const server = createApolloServer({ schema, isProduction: !!opts.prod });
  await server.start();
  try {
    const res = await server.executeOperation(
      { query, variables },
      {
        contextValue: createContext(env.deps, {
          adminToken: opts.admin ? TEST_ADMIN_TOKEN : undefined,
        }),
      },
    );
    if (res.body.kind !== 'single') throw new Error('unexpected incremental response');
    return res.body.singleResult;
  } finally {
    await server.stop();
  }
}

describe('catalog (#1, #2, #5)', () => {
  it('lists 19 products, hides the smoke-test item, filters by category', async () => {
    const all = await run('{ products { sku } }');
    expect(all.data!.products).toHaveLength(19);
    expect((all.data!.products as { sku: string }[]).some((p) => p.sku === 'TEST-SMOKE')).toBe(
      false,
    );

    const tvs = await run('{ products(category: TVS) { name category } }');
    expect((tvs.data!.products as { category: string }[]).every((p) => p.category === 'TVS')).toBe(
      true,
    );
    expect(tvs.data!.products).toHaveLength(2);
  });

  it('computes prices, badges and discount from the sale state', async () => {
    const q = `{ products(category: SMARTPHONES) { sku mrp salePrice currentPrice discountPercent isDoorbuster isSoldOut isLowStock maxPerCustomer } }`;
    const live = (await run(q)).data!.products as Record<string, unknown>[];
    const pixelon = live.find((p) => p.sku === 'PHN-PXP15')!;
    expect(pixelon).toMatchObject({
      mrp: 8999900,
      salePrice: 5499900,
      currentPrice: 5499900,
      discountPercent: 39,
      isDoorbuster: true,
      isSoldOut: false,
      isLowStock: false,
      maxPerCustomer: 1,
    });
    // Money is always an integer number of paise, never a float.
    expect(Number.isInteger(pixelon.currentPrice)).toBe(true);

    env.setNow(new Date(Date.now() + 30 * 24 * 3600 * 1000)); // sale over
    const ended = (await run(q)).data!.products as Record<string, unknown>[];
    expect(ended.find((p) => p.sku === 'PHN-PXP15')).toMatchObject({
      currentPrice: 8999900,
      discountPercent: 0,
    });
    env.setNow(new Date());
  });

  it('exposes currentSale with LIVE status and the server clock', async () => {
    const r = await run('{ currentSale { name status serverTime } }');
    expect(r.data!.currentSale).toMatchObject({ name: 'Orbit Black Friday 2026', status: 'LIVE' });
  });
});

describe('checkout through GraphQL (#7)', () => {
  const m = `mutation Checkout($input: CheckoutInput!) {
    checkout(input: $input) { status failedLines { productId reason available }
      order { id email total totalSavings lines { quantity unitPrice product { name } } } } }`;

  it('confirms an order with line details, resolving products with the DataLoader', async () => {
    const a = await productBySku(env.db, 'AUD-QMAX');
    const b = await productBySku(env.db, 'SMH-LUMA');
    const r = await run(m, {
      input: {
        email: 'shop@example.com',
        idempotencyKey: key(),
        lines: [
          { productId: a.id, quantity: 1 },
          { productId: b.id, quantity: 2 },
        ],
      },
    });
    expect(r.errors).toBeUndefined();
    const out = r.data!.checkout as {
      status: string;
      order: { total: number; totalSavings: number; lines: unknown[] };
    };
    expect(out.status).toBe('CONFIRMED');
    expect(out.order.total).toBe(1499000 + 2 * 129900);
    expect(out.order.totalSavings).toBe(2499000 - 1499000 + 2 * (299900 - 129900));
    expect(out.order.lines).toHaveLength(2);
  });

  it('rejects invalid input with a clear error', async () => {
    const r = await run(m, { input: { email: 'not-an-email', idempotencyKey: key(), lines: [] } });
    expect(r.errors![0]!.extensions!.code).toBe('BAD_USER_INPUT');
  });
});

describe('admin protection (#8)', () => {
  const adminQueries = [
    '{ recentStockEvents { id } }',
    '{ saleSummary { totalOrders } }',
    '{ productReports { unitsSold } }',
    '{ hourlySales { orders } }',
  ];
  it.each(adminQueries)('refuses %s without the token', async (q) => {
    const r = await run(q);
    expect(r.errors![0]!.extensions!.code).toBe('FORBIDDEN');
  });
  it('refuses admin mutations without the token', async () => {
    const p = await productBySku(env.db, 'TV-V55');
    for (const q of [
      `mutation { restockProduct(productId: "${p.id}", quantity: 5) { stock } }`,
      'mutation { resetDemo }',
      'mutation { updateSaleWindow(startsAt: "2026-01-01T00:00:00Z", endsAt: "2026-01-02T00:00:00Z") { id } }',
    ]) {
      expect((await run(q)).errors![0]!.extensions!.code).toBe('FORBIDDEN');
    }
  });
  it('lets the admin read reports, including oversoldUnits = 0 (#16 to #21)', async () => {
    const r = await run(
      `{ saleSummary { totalOrders totalUnits totalRevenue oversoldUnits soldOutProducts ordersLastMinute }
         productReports { unitsSold sellThroughPercent revenue minutesToSellOut restockSuggestion product { name } }
         hourlySales { orders units revenue } }`,
      undefined,
      { admin: true },
    );
    expect(r.errors).toBeUndefined();
    const s = r.data!.saleSummary as { oversoldUnits: number; totalRevenue: string };
    expect(s.oversoldUnits).toBe(0);
    expect(typeof s.totalRevenue).toBe('string'); // Paise travels as a decimal string
    expect(r.data!.productReports).toHaveLength(19);
  });
});

describe('modules and hardening (section 6, 8)', () => {
  it('a reports-only schema has reports but no products query, mutations or subscriptions', async () => {
    const schema = buildSchema({ modules: ['reports'] });
    expect(Object.keys(schema.getQueryType()!.getFields()).sort()).toEqual([
      'hourlySales',
      'productReports',
      'saleSummary',
    ]);
    expect(schema.getMutationType()).toBeUndefined();
    expect(schema.getSubscriptionType()).toBeUndefined();
    expect(schema.getType('Product')).toBeDefined(); // type only, reused by ProductReport
  });

  it('the full schema has the 4 live subscriptions', () => {
    const schema = buildSchema({ modules: ['catalog', 'sale', 'orders', 'inventory', 'reports'] });
    expect(Object.keys(schema.getSubscriptionType()!.getFields()).sort()).toEqual([
      'lowStockAlert',
      'orderPlaced',
      'saleStatusChanged',
      'stockUpdated',
    ]);
  });

  it('blocks abusive queries: too many aliases, too many tokens, too deep', async () => {
    // 20 aliases of the same field is a classic way to multiply work in one request.
    const aliases = Array.from({ length: 20 }, (_, i) => `a${i}: products { id }`).join(' ');
    const a = await run(`{ ${aliases} }`);
    expect(a.errors?.[0]?.message).toMatch(/alias/i);

    const tokens = `{ ${Array.from({ length: 800 }, (_, i) => `x${i}: currentSale { id }`).join(' ')} }`;
    // The token limit trips while parsing, so it may throw instead of returning errors.
    // Over HTTP this surfaces as a 4xx (checked in the live smoke test), never a crash.
    await expect(run(tokens)).rejects.toThrow(/token limit/i);

    // Depth: nest inline fragments far past the limit of 8.
    const open = '... on Query { '.repeat(12);
    const deep = `{ ${open} currentSale { id } ${'}'.repeat(12)} }`;
    expect((await run(deep)).errors?.[0]?.message).toMatch(/depth/i);

    // A normal deep-ish query is still fine.
    expect((await run('{ currentSale { id name status } }')).errors).toBeUndefined();
  });

  it('masks internal errors in production but not safe ones', async () => {
    const broken = {
      ...env.deps,
      db: {
        ...env.deps.db,
        query: async () => {
          throw new Error('relation "secret_table" does not exist');
        },
      },
    };
    const schema = buildSchema({ modules: ['catalog'] });
    const server = createApolloServer({ schema, isProduction: true });
    await server.start();
    const res = await server.executeOperation(
      { query: '{ products { id } }' },
      { contextValue: createContext(broken as never, {}) },
    );
    await server.stop();
    if (res.body.kind !== 'single') throw new Error('unexpected incremental response');
    const err = res.body.singleResult.errors![0]!;
    expect(err.message).toBe('Internal server error');
    expect(JSON.stringify(err)).not.toMatch(/secret_table|stack/i);
  });

  it('turns introspection off in production', async () => {
    const dev = await run('{ __schema { queryType { name } } }');
    expect(dev.errors).toBeUndefined();
    const prod = await run('{ __schema { queryType { name } } }', undefined, { prod: true });
    expect(prod.errors).toBeDefined();
  });
});

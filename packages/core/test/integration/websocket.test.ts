import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  ApiGatewayPubSub,
  InMemorySubscriptionStore,
  TOPIC_BY_FIELD,
  armorProtection,
  buildSchema,
  createContext,
  handleConnect,
  handleDisconnect,
  handleMessage,
  type ConnectionSender,
  type WsHandlerDeps,
} from '../../src';
import { checkout } from '../../src/services/checkout';
import { restockProduct } from '../../src/services/inventory';
import {
  createTestEnv,
  key,
  productBySku,
  TEST_ADMIN_TOKEN,
  type TestEnv,
} from '../helpers/testDb';

const ALL = ['catalog', 'sale', 'orders', 'inventory', 'reports'] as const;
let env: TestEnv;
beforeAll(async () => (env = await createTestEnv()));
afterAll(async () => env.cleanup());

interface Frame {
  type: string;
  id?: string;
  // Test frames are inspected loosely on purpose.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  payload?: any;
}

/** A fake API Gateway: remembers what each connection was sent, and can mark connections as gone. */
class FakeGateway implements ConnectionSender {
  frames = new Map<string, Frame[]>();
  goneIds = new Set<string>();
  closed = new Set<string>();
  async send(id: string, data: string) {
    if (this.goneIds.has(id)) return 'gone' as const;
    (this.frames.get(id) ?? this.frames.set(id, []).get(id)!).push(JSON.parse(data));
    return 'ok' as const;
  }
  async close(id: string) {
    this.closed.add(id);
  }
  of = (id: string, type?: string) =>
    (this.frames.get(id) ?? []).filter((f) => !type || f.type === type);
}

function setup() {
  const schema = buildSchema({ modules: [...ALL] });
  const store = new InMemorySubscriptionStore();
  const gateway = new FakeGateway();
  const deps = { ...env.deps } as typeof env.deps;
  const pubsub = new ApiGatewayPubSub({
    schema,
    store,
    sender: gateway,
    makeCtx: (isAdmin) => createContext(deps, { isAdmin }),
  });
  deps.pubsub = pubsub; // checkout and restock now publish through "API Gateway"
  const ws: WsHandlerDeps = {
    schema,
    store,
    sender: gateway,
    adminToken: TEST_ADMIN_TOKEN,
    validationRules: armorProtection(false).validationRules,
  };
  const ctx = () => createContext(deps, {});
  const adminCtx = () => createContext(deps, { isAdmin: true });
  const msg = (id: string, m: object) => handleMessage(ws, id, JSON.stringify(m));
  const open = async (id: string, adminToken?: string) => {
    await handleConnect(store, id);
    await msg(id, { type: 'connection_init', payload: adminToken ? { adminToken } : {} });
  };
  const subscribe = (id: string, subId: string, query: string) =>
    msg(id, { type: 'subscribe', id: subId, payload: { query } });
  return { store, gateway, ws, ctx, adminCtx, msg, open, subscribe };
}

describe('graphql-ws protocol on Lambda', () => {
  it('connection_init is answered with connection_ack, ping with pong', async () => {
    const s = setup();
    await s.open('c1');
    expect(s.gateway.of('c1', 'connection_ack')).toHaveLength(1);
    await s.msg('c1', { type: 'ping' });
    expect(s.gateway.of('c1', 'pong')).toHaveLength(1);
  });

  it('closes the connection on garbage, on subscribe before init, and on a second init', async () => {
    const s = setup();
    await handleConnect(s.store, 'a');
    await handleMessage(s.ws, 'a', 'not json');
    expect(s.gateway.closed.has('a')).toBe(true);

    await handleConnect(s.store, 'b');
    await s.subscribe('b', '1', 'subscription { stockUpdated { id } }');
    expect(s.gateway.closed.has('b')).toBe(true);

    await s.open('c');
    await s.msg('c', { type: 'connection_init' });
    expect(s.gateway.closed.has('c')).toBe(true);
  });

  it('returns protocol errors for bad queries, queries and unknown fields, without storing anything', async () => {
    const s = setup();
    await s.open('c');
    await s.subscribe('c', '1', 'subscription {');
    await s.subscribe('c', '2', '{ products { id } }');
    await s.subscribe('c', '3', 'subscription { nope }');
    const errors = s.gateway.of('c', 'error');
    expect(errors.map((e) => e.id)).toEqual(['1', '2', '3']);
    expect(await s.store.countSubscriptions('c')).toBe(0);
  });

  it('limits subscriptions per connection', async () => {
    const s = setup();
    await s.open('c');
    for (let i = 0; i < 10; i++)
      await s.subscribe('c', `s${i}`, 'subscription { stockUpdated { id } }');
    expect(await s.store.countSubscriptions('c')).toBe(10);
    await s.subscribe('c', 's10', 'subscription { stockUpdated { id } }');
    expect(s.gateway.closed.has('c')).toBe(true);
  });

  it('every Subscription field in the schema has a topic (guards against drift)', () => {
    const fields = Object.keys(
      buildSchema({ modules: [...ALL] })
        .getSubscriptionType()!
        .getFields(),
    );
    expect(Object.keys(TOPIC_BY_FIELD).sort()).toEqual(fields.sort());
  });
});

describe('live updates through API Gateway (#4, #10, #11, #14)', () => {
  it('a shopper gets exactly the fields they asked for when stock changes', async () => {
    const s = setup();
    await s.open('shopper');
    await s.subscribe('shopper', 'sub1', 'subscription { stockUpdated { name stock isSoldOut } }');
    const p = await productBySku(env.db, 'ACC-CHG65');
    await checkout(s.ctx(), {
      email: 'w1@example.com',
      idempotencyKey: key(),
      lines: [{ productId: p.id, quantity: 1 }],
    });

    const [next] = s.gateway.of('shopper', 'next');
    expect(next!.id).toBe('sub1');
    expect(next!.payload.data.stockUpdated).toEqual({
      name: 'ChargeMax 65W charger',
      stock: p.stock - 1,
      isSoldOut: false,
    });
  });

  it('orderPlaced is refused for shoppers and delivered to admins', async () => {
    const s = setup();
    await s.open('shopper');
    await s.open('admin', TEST_ADMIN_TOKEN);
    await s.open('fake-admin', 'wrong-token');
    const q = 'subscription { orderPlaced { id email total } }';
    await s.subscribe('shopper', 'o1', q);
    await s.subscribe('admin', 'o1', q);
    await s.subscribe('fake-admin', 'o1', q);

    for (const id of ['shopper', 'fake-admin']) {
      expect(s.gateway.of(id, 'next')[0]!.payload.errors[0].extensions.code).toBe('FORBIDDEN');
      expect(s.gateway.of(id, 'complete')).toHaveLength(1);
      expect(s.gateway.of(id, 'next')[0]!.payload.data).toBeUndefined();
    }

    const p = await productBySku(env.db, 'SMH-LUMA');
    await checkout(s.ctx(), {
      email: 'w2@example.com',
      idempotencyKey: key(),
      lines: [{ productId: p.id, quantity: 1 }],
    });
    expect(s.gateway.of('admin', 'next')[0]!.payload.data.orderPlaced.email).toBe('w2@example.com');
    expect(s.gateway.of('shopper', 'next')).toHaveLength(1); // still only the refusal
  });

  it('complete stops delivery, disconnect forgets everything', async () => {
    const s = setup();
    await s.open('c');
    await s.subscribe('c', 'a', 'subscription { stockUpdated { id } }');
    await s.subscribe('c', 'b', 'subscription { stockUpdated { name } }');
    await s.msg('c', { type: 'complete', id: 'a' });
    const p = await productBySku(env.db, 'TV-V65OLED');
    await restockProduct(s.adminCtx(), p.id, 1);
    expect(s.gateway.of('c', 'next').map((f) => f.id)).toEqual(['b']);

    await handleDisconnect(s.store, 'c');
    expect(await s.store.countSubscriptions('c')).toBe(0);
    expect(await s.store.getConnection('c')).toBeNull();
  });

  it('removes a stale connection when API Gateway answers 410 Gone, and keeps serving the rest', async () => {
    const s = setup();
    await s.open('alive');
    await s.open('dead');
    for (const id of ['alive', 'dead'])
      await s.subscribe(id, '1', 'subscription { stockUpdated { id } }');
    s.gateway.goneIds.add('dead');

    const p = await productBySku(env.db, 'AUD-QMAX');
    await restockProduct(s.adminCtx(), p.id, 1);
    expect(s.gateway.of('alive', 'next')).toHaveLength(1);
    expect(await s.store.getConnection('dead')).toBeNull();
  });

  it('fans out to 300 subscribers and each one gets its own selection set', async () => {
    const s = setup();
    for (let i = 0; i < 300; i++) {
      await s.open(`f${i}`);
      await s.subscribe(
        `f${i}`,
        '1',
        i % 2
          ? 'subscription { stockUpdated { stock } }'
          : 'subscription { stockUpdated { name } }',
      );
    }
    const p = await productBySku(env.db, 'WRB-FITP');
    await restockProduct(s.adminCtx(), p.id, 5);
    for (let i = 0; i < 300; i++) {
      const data = s.gateway.of(`f${i}`, 'next')[0]!.payload.data.stockUpdated;
      expect(Object.keys(data)).toEqual([i % 2 ? 'stock' : 'name']);
    }
  });

  it('a restock revives a sold-out product on every screen (#14, #27)', async () => {
    const s = setup();
    await s.open('c');
    await s.subscribe('c', '1', 'subscription { stockUpdated { sku stock isSoldOut } }');
    const p = await productBySku(env.db, 'GAM-PV5');
    await env.db.query('UPDATE products SET stock = 0 WHERE id = $1', [p.id]);
    await restockProduct(s.adminCtx(), p.id, 12);
    expect(s.gateway.of('c', 'next')[0]!.payload.data.stockUpdated).toEqual({
      sku: 'GAM-PV5',
      stock: 12,
      isSoldOut: false,
    });
  });
});

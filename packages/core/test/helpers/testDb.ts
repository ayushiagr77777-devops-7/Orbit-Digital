import { randomBytes } from 'node:crypto';
import pg from 'pg';
import { createDb, runMigrations, seed, type Db } from '../../src';
import { InMemoryPubSub } from '../../src/pubsub/memory';
import { LocalReportsClient } from '../../src/reports/local';
import { createContext, type AppDeps, type Ctx } from '../../src/context/context';
import type { Notifier } from '../../src/notifier';
import type { ProductRow } from '../../src/domain';

const ADMIN_URL =
  process.env.TEST_DATABASE_URL ?? 'postgres://orbit:orbit_local_only@localhost:5433/postgres';

export const TEST_ADMIN_TOKEN = 'test-admin-token';

export interface TestEnv {
  db: Db;
  deps: AppDeps;
  pubsub: InMemoryPubSub;
  lowStockAlerts: ProductRow[];
  setNow(d: Date): void;
  ctx(opts?: { admin?: boolean }): Ctx;
  cleanup(): Promise<void>;
}

/** Creates a throwaway database with the real migrations and the real seed. */
export async function createTestEnv(): Promise<TestEnv> {
  const name = `orbit_test_${randomBytes(6).toString('hex')}`;
  const admin = new pg.Client({ connectionString: ADMIN_URL });
  await admin.connect();
  await admin.query(`CREATE DATABASE ${name}`);
  const url = new URL(ADMIN_URL);
  url.pathname = `/${name}`;

  await runMigrations(url.toString());
  const db = createDb({ connectionString: url.toString(), max: 20 });
  await seed(db, { saleStartsAt: new Date(Date.now() - 60_000) }); // sale is LIVE

  let now = new Date();
  const pubsub = new InMemoryPubSub();
  const lowStockAlerts: ProductRow[] = [];
  const notifier: Notifier = { lowStock: async (p) => void lowStockAlerts.push(p) };
  const deps: AppDeps = {
    config: { adminToken: TEST_ADMIN_TOKEN, isProduction: false },
    db,
    pubsub,
    reports: new LocalReportsClient(db),
    notifier,
    now: () => now,
  };

  return {
    db,
    deps,
    pubsub,
    lowStockAlerts,
    setNow: (d) => (now = d),
    ctx: (o) => createContext(deps, { adminToken: o?.admin ? TEST_ADMIN_TOKEN : undefined }),
    async cleanup() {
      await db.end();
      await admin.query(`DROP DATABASE ${name} WITH (FORCE)`);
      await admin.end();
    },
  };
}

export async function productBySku(db: Db, sku: string) {
  const r = await db.query<{ id: string; stock: number; low: number }>(
    'SELECT id, stock, low_stock_threshold AS low FROM products WHERE sku = $1',
    [sku],
  );
  return r.rows[0]!;
}

let n = 0;
export const key = () => `test-key-${Date.now()}-${n++}-${randomBytes(4).toString('hex')}`;

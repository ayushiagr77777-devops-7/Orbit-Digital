import { loadConfig, type AppConfig } from './config';
import { createDb, type Db } from './db/pool';
import { InMemoryPubSub } from './pubsub/memory';
import { LocalReportsClient } from './reports/local';
import { logNotifier } from './notifier';
import type { AppDeps } from './context/context';

/** Wires the long-lived dependencies for a runtime that talks to the database directly. */
export async function createLocalDeps(
  overrides: Partial<Omit<AppDeps, 'config'>> = {},
): Promise<AppDeps & { db: Db; config: AppConfig }> {
  const config = await loadConfig();
  const db = createDb({
    connectionString: config.databaseUrl,
    max: config.env.DB_POOL_MAX,
    ssl: config.env.DB_SSL,
  });
  return {
    config,
    db,
    pubsub: new InMemoryPubSub(),
    reports: new LocalReportsClient(db),
    notifier: logNotifier,
    now: () => new Date(),
    ...overrides,
  };
}

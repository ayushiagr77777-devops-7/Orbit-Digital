import {
  LocalReportsClient,
  createDb,
  emitMetric,
  loadConfig,
  log,
  runMigrations,
  seed,
  type Db,
} from '@orbit/core';
import path from 'node:path';

// Background functions. They need the database but none of the WebSocket parts, so they
// do not use the shared runtime in runtime.ts.

let db: Db | undefined;
async function getDb(): Promise<Db> {
  if (!db) {
    const config = await loadConfig();
    db = createDb({ connectionString: config.databaseUrl, max: 1, ssl: config.env.DB_SSL });
  }
  return db;
}

/**
 * The "migrate" function. GitHub runners cannot reach the private database, so the
 * pipeline invokes this function, which runs inside the VPC. Migrations only ever add
 * things (expand and contract), so it is safe to run while the old version is serving.
 */
export const migrateHandler = async () => {
  const config = await loadConfig();
  // build.mjs copies the SQL files next to the bundle.
  const dir = path.join(process.env.LAMBDA_TASK_ROOT ?? process.cwd(), 'dist', 'migrations');
  const applied = await runMigrations(config.databaseUrl, dir, config.env.DB_SSL);
  log.info('migrations_applied', { count: applied.length, names: applied });
  const seeded = await seed(await getDb());
  log.info('seed_done', seeded);
  return { applied, seeded };
};

/**
 * Runs every minute. Publishes OversoldUnits so a CloudWatch alarm can fire if the
 * zero-overselling guarantee is ever broken. It should always be 0.
 */
export const oversellCheckHandler = async () => {
  const oversold = await new LocalReportsClient(await getDb()).oversoldUnits();
  emitMetric('OversoldUnits', oversold);
  if (oversold > 0) log.error('oversell_detected', { oversold });
  return { oversold };
};

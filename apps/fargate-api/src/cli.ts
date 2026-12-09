import { loadConfig, createDb, log, runMigrations, seed } from '@orbit/core';

// "migrate-and-seed": apply pending migrations, then run the idempotent seed.
// Locally this is the one command that prepares the database. In AWS the same
// functions run inside the migrate Lambda (Phase 3).
async function main() {
  const command = process.argv[2];
  if (command !== 'migrate-and-seed') {
    console.error('Usage: cli migrate-and-seed');
    process.exit(2);
  }
  const config = await loadConfig();
  const applied = await runMigrations(config.databaseUrl, undefined, config.env.DB_SSL);
  log.info('migrations_applied', { count: applied.length, names: applied });

  const db = createDb({ connectionString: config.databaseUrl, max: 2, ssl: config.env.DB_SSL });
  try {
    const startsAt = process.env.SEED_SALE_STARTS_AT
      ? new Date(process.env.SEED_SALE_STARTS_AT)
      : undefined;
    log.info('seed_done', await seed(db, { saleStartsAt: startsAt }));
  } finally {
    await db.end();
  }
}

main().catch((err) => {
  log.error('migrate_failed', { error: err instanceof Error ? err.message : String(err) });
  process.exit(1);
});

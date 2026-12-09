import { runner } from 'node-pg-migrate';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

/** Applies every pending migration. Safe to run repeatedly. */
export async function runMigrations(
  databaseUrl: string,
  dir?: string,
  ssl: 'disable' | 'require' = 'disable',
): Promise<string[]> {
  const applied = await runner({
    databaseUrl:
      ssl === 'require'
        ? { connectionString: databaseUrl, ssl: { rejectUnauthorized: true } }
        : databaseUrl,
    dir: dir ?? process.env.MIGRATIONS_DIR ?? path.resolve(here, '../../migrations'),
    direction: 'up',
    migrationsTable: 'pgmigrations',
    checkOrder: true,
    log: () => undefined,
  });
  return applied.map((m) => m.name);
}

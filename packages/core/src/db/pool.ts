import pg from 'pg';
import { log } from '../observability/logger';

// Postgres returns bigint (int8) as a string by default. Our largest sums are
// around 5.5 billion paise, far below 2^53, so a JS number is exact and safe.
pg.types.setTypeParser(20, (v) => Number(v));

export interface Queryable {
  query<T extends pg.QueryResultRow = pg.QueryResultRow>(
    sql: string,
    params?: unknown[],
  ): Promise<pg.QueryResult<T>>;
}

export interface Db extends Queryable {
  /** Run fn inside one transaction. Commits on return, rolls back on throw. */
  tx<T>(fn: (client: Queryable) => Promise<T>): Promise<T>;
  end(): Promise<void>;
}

export interface DbOptions {
  connectionString: string;
  max?: number;
  /** "disable" for local Docker, "require" for RDS Proxy (TLS on, see docs/database.md). */
  ssl?: 'disable' | 'require';
}

export function createDb(opts: DbOptions): Db {
  const pool = new pg.Pool({
    connectionString: opts.connectionString,
    // Small pool per Lambda container or Fargate task: RDS Proxy multiplexes
    // many of these onto few real database connections.
    max: opts.max ?? 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
    // In AWS every connection goes through RDS Proxy, whose certificate is issued by
    // Amazon's public CA, so Node's built-in trust store can verify it. Full verification.
    ssl: opts.ssl === 'require' ? { rejectUnauthorized: true } : undefined,
  });

  // An idle connection can be dropped by the server (RDS failover, proxy restart).
  // Without a listener Node treats that as an uncaught exception and kills the process.
  // The pool discards the dead client and opens a new one on the next query.
  pool.on('error', (err) => log.warn('db_idle_client_error', { message: err.message }));

  return {
    query: (sql, params) => pool.query(sql, params as unknown[]),
    async tx(fn) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const result = await fn(client);
        await client.query('COMMIT');
        return result;
      } catch (err) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw err;
      } finally {
        client.release();
      }
    },
    end: () => pool.end(),
  };
}

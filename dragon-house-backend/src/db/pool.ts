import pg from 'pg';
import { maskSensitiveValue, type AppConfig } from '../config/env.js';

export function createPgPool(config: AppConfig): pg.Pool | null {
  if (!config.databaseUrl) return null;
  const pool = new pg.Pool({
    connectionString: config.databaseUrl,
    max: config.nodeEnv === 'production' ? 10 : 5,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
    statement_timeout: 10_000,
  });
  pool.on('error', (error) => {
    console.error('PostgreSQL pool error', { message: error.message, databaseUrl: maskSensitiveValue(config.databaseUrl) });
  });
  return pool;
}

export async function verifyDatabaseConnection(pool: pg.Pool): Promise<boolean> {
  await pool.query('select 1');
  return true;
}

/**
 * Returns an idempotent `close()` for the pool. It deliberately registers no signal handlers and never exits the
 * process: the shutdown controller in `runtime/shutdown.ts` is the single owner of that (M2b).
 */
export function createDatabaseCloser(pool: pg.Pool): () => Promise<void> {
  let closing: Promise<void> | null = null;
  return () => {
    closing ??= pool.end();
    return closing;
  };
}

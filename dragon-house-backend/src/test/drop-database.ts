import type pg from 'pg';

/**
 * Test helper: drop a throwaway database without racing the client that just used it.
 *
 * Why: `pool.end()` resolves without waiting for the server session to disappear. A `DROP DATABASE ... WITH (FORCE)`
 * issued right away can terminate a backend whose client already lost its error listener, which surfaces as an uncaught
 * 57P01 ("terminating connection due to administrator command") and fails the whole vitest run.
 *
 * Behaviour: wait (bounded) until no session is connected to the database, then drop it. `WITH (FORCE)` stays as the
 * fallback so a genuinely stuck session cannot leave the throwaway database behind. Nothing is swallowed: query errors
 * propagate, and the number of sessions still present at drop time is returned so callers and tests can see a fallback.
 *
 * Safety: refuses anything but a plain lowercase identifier, the admin connection's own database, `postgres` and the
 * template databases, so it can never be turned against the isolated E2E database itself.
 */
export type DropDatabaseOptions = {
  /** Maximum time to wait for sessions to close before falling back to FORCE. Default 5000 ms. */
  maxWaitMs?: number;
  /** Polling interval. Default 50 ms. */
  pollMs?: number;
};

export type DropDatabaseResult = {
  /** Sessions still connected when DROP ran (0 means the wait was enough and FORCE terminated nothing). */
  sessionsAtDrop: number;
  waitedMs: number;
};

const SAFE_NAME = /^[a-z][a-z0-9_]{0,62}$/u;
const NEVER_DROP = new Set(['postgres', 'template0', 'template1']);

export async function dropDatabaseAfterSessionsClose(
  admin: pg.Pool,
  name: string,
  options: DropDatabaseOptions = {},
): Promise<DropDatabaseResult> {
  if (!SAFE_NAME.test(name) || NEVER_DROP.has(name)) {
    throw new Error(`Refusing to drop database "${name}": not a plain throwaway database name.`);
  }
  const current = await admin.query<{ current_database: string }>('select current_database()');
  if (current.rows[0]?.current_database === name) {
    throw new Error(`Refusing to drop database "${name}": it is the admin connection's own database.`);
  }

  const maxWaitMs = options.maxWaitMs ?? 5_000;
  const pollMs = options.pollMs ?? 50;
  const started = Date.now();
  let sessions = await countSessions(admin, name);
  while (sessions > 0 && Date.now() - started < maxWaitMs) {
    await new Promise<void>((resolve) => setTimeout(resolve, pollMs));
    sessions = await countSessions(admin, name);
  }
  await admin.query(`drop database if exists "${name}" with (force)`);
  return { sessionsAtDrop: sessions, waitedMs: Date.now() - started };
}

async function countSessions(admin: pg.Pool, name: string): Promise<number> {
  const { rows } = await admin.query<{ sessions: number }>(
    'select count(*)::int as sessions from pg_stat_activity where datname = $1',
    [name],
  );
  return rows[0]?.sessions ?? 0;
}

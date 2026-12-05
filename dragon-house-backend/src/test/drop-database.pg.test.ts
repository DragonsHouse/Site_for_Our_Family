import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { dropDatabaseAfterSessionsClose } from './drop-database.js';

/**
 * Real-PostgreSQL proofs for the throwaway-database drop helper used by the E2E guard tests. Enabled only when
 * DRAGON_HOUSE_TEST_DATABASE_URL points at a database whose name contains "e2e" or "test"; it creates and drops only
 * its own `drop_helper_*_e2e` databases.
 */
const testDatabaseUrl = process.env.DRAGON_HOUSE_TEST_DATABASE_URL;
const describePg = testDatabaseUrl ? describe : describe.skip;

describePg('dropDatabaseAfterSessionsClose on a real PostgreSQL server', () => {
  let admin: pg.Pool;
  let adminDatabase = '';
  const suffix = randomUUID().slice(0, 8).replaceAll('-', '');
  const created: string[] = [];

  function urlFor(databaseName: string): string {
    const url = new URL(testDatabaseUrl as string);
    url.pathname = `/${databaseName}`;
    return url.toString();
  }

  async function createDatabase(label: string): Promise<string> {
    const name = `drop_helper_${label}_${suffix}_e2e`;
    await admin.query(`create database "${name}"`);
    created.push(name);
    return name;
  }

  async function databaseExists(name: string): Promise<boolean> {
    const { rows } = await admin.query('select 1 from pg_database where datname = $1', [name]);
    return rows.length === 1;
  }

  beforeAll(async () => {
    admin = new pg.Pool({ connectionString: testDatabaseUrl, max: 2 });
    const { rows } = await admin.query<{ current_database: string }>('select current_database()');
    adminDatabase = rows[0]?.current_database ?? '';
    if (!/e2e|test/u.test(adminDatabase)) {
      await admin.end();
      throw new Error(`Refusing to run against database "${adminDatabase}".`);
    }
  });

  afterAll(async () => {
    for (const name of created) await admin.query(`drop database if exists "${name}" with (force)`);
    await admin.end();
  });

  it('waits for a session that is closing and then drops without terminating anything', async () => {
    const name = await createDatabase('closing');
    const client = new pg.Client({ connectionString: urlFor(name) });
    await client.connect();
    const closeLater = new Promise<void>((resolve) => setTimeout(() => void client.end().then(resolve), 300));

    const result = await dropDatabaseAfterSessionsClose(admin, name, { maxWaitMs: 5_000, pollMs: 25 });
    await closeLater;

    expect(result.sessionsAtDrop).toBe(0);
    expect(result.waitedMs).toBeGreaterThanOrEqual(200);
    expect(await databaseExists(name)).toBe(false);
  });

  it('falls back to FORCE for a stuck session within the bound and reports it instead of hiding it', async () => {
    const name = await createDatabase('stuck');
    const client = new pg.Client({ connectionString: urlFor(name) });
    const clientErrors: Array<Error & { code?: string }> = [];
    client.on('error', (error: Error & { code?: string }) => clientErrors.push(error));
    await client.connect();

    const result = await dropDatabaseAfterSessionsClose(admin, name, { maxWaitMs: 300, pollMs: 25 });
    await new Promise<void>((resolve) => setTimeout(resolve, 200));

    expect(result.sessionsAtDrop).toBeGreaterThan(0); // the fallback is visible to the caller
    expect(result.waitedMs).toBeGreaterThanOrEqual(300);
    expect(result.waitedMs).toBeLessThan(3_000); // bounded: it never waits forever
    expect(await databaseExists(name)).toBe(false);
    expect(clientErrors.map((error) => error.code)).toContain('57P01'); // PostgreSQL's own error is still delivered
  });

  it('does not swallow PostgreSQL errors', async () => {
    const failingAdmin = {
      query: async (sql: string) => {
        if (/current_database/u.test(sql)) return { rows: [{ current_database: 'some_admin_test' }] };
        throw new Error('simulated PostgreSQL failure');
      },
    } as unknown as pg.Pool;

    await expect(dropDatabaseAfterSessionsClose(failingAdmin, 'drop_helper_x_e2e')).rejects.toThrow('simulated PostgreSQL failure');
  });

  it('is a no-op for a database that no longer exists', async () => {
    const result = await dropDatabaseAfterSessionsClose(admin, `drop_helper_missing_${suffix}_e2e`);

    expect(result.sessionsAtDrop).toBe(0);
  });

  // These refusals are checked against a recording stand-in, never a real server: if the guard ever regressed, a real
  // connection would actually drop `postgres`, a template or the admin database.
  it('refuses the admin connection database, postgres, templates and non-identifier names without sending any DROP', async () => {
    const queries: string[] = [];
    const recordingAdmin = {
      query: async (sql: string) => {
        queries.push(sql);
        if (/current_database/u.test(sql)) return { rows: [{ current_database: 'the_admin_test_db' }] };
        return { rows: [{ sessions: 0 }] };
      },
    } as unknown as pg.Pool;

    for (const name of ['the_admin_test_db', 'postgres', 'template0', 'template1', 'Bad-Name', 'x"; drop database postgres; --', '', 'UPPER']) {
      await expect(dropDatabaseAfterSessionsClose(recordingAdmin, name)).rejects.toThrow('Refusing to drop database');
    }

    expect(queries.filter((sql) => /drop\s+database/iu.test(sql))).toEqual([]);
  });
});

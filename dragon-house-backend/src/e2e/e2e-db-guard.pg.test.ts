import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestConfig } from '../test/test-config.js';
import {
  assertConnectedE2eDatabase,
  E2E_DISPOSABLE_DATABASE_MARKER,
  evaluateE2eIsolation,
  readE2eServerFacts,
} from './e2e-db-guard.js';

/**
 * Proves the destructive-E2E guard against a real server. Only runs when DRAGON_HOUSE_TEST_DATABASE_URL points at
 * a database whose name contains "test" or "e2e"; it creates and drops its own throwaway databases.
 */
const testDatabaseUrl = process.env.DRAGON_HOUSE_TEST_DATABASE_URL;
const describePg = testDatabaseUrl ? describe : describe.skip;

describePg('E2E database guard on a real PostgreSQL server', () => {
  let admin: pg.Pool;
  const suffix = randomUUID().slice(0, 8);
  const probeName = `guard_probe_${suffix}_e2e`;
  const devLikeName = `dragon_house_devlike_${suffix}`;
  const created: string[] = [];

  function urlFor(databaseName: string): string {
    const url = new URL(testDatabaseUrl as string);
    url.pathname = `/${databaseName}`;
    return url.toString();
  }

  async function createDatabase(name: string, marker: string | null) {
    await admin.query(`create database "${name}"`);
    created.push(name);
    if (marker) await admin.query(`comment on database "${name}" is '${marker}'`);
  }

  beforeAll(async () => {
    admin = new pg.Pool({ connectionString: testDatabaseUrl, max: 2 });
    const { rows } = await admin.query<{ current_database: string }>('select current_database()');
    const name = rows[0]?.current_database ?? '';
    if (!/e2e|test/u.test(name)) {
      await admin.end();
      throw new Error(`Refusing to run against database "${name}".`);
    }
  });

  // pg-pool resolves `pool.end()` without waiting for the server session to disappear. A forced DROP DATABASE issued
  // right after it can terminate a backend whose client already lost its error listener, which surfaces as an
  // uncaught 57P01 ("terminating connection due to administrator command") and fails the whole vitest run.
  // So wait for the sessions to vanish first; `with (force)` stays only as the fallback for a stuck session.
  async function dropDatabase(name: string) {
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const { rows } = await admin.query<{ sessions: number }>(
        'select count(*)::int as sessions from pg_stat_activity where datname = $1',
        [name],
      );
      if ((rows[0]?.sessions ?? 0) === 0) break;
      await new Promise<void>((resolve) => setTimeout(resolve, 50));
    }
    await admin.query(`drop database if exists "${name}" with (force)`);
  }

  afterAll(async () => {
    for (const name of created) await dropDatabase(name);
    await admin.end();
  });

  async function factsFor(databaseName: string) {
    const pool = new pg.Pool({ connectionString: urlFor(databaseName), max: 1 });
    try {
      return await readE2eServerFacts(pool);
    } finally {
      await pool.end();
    }
  }

  const relevantToThisCluster = (violation: string) => !violation.includes('non-disposable databases');

  // A GitHub Actions service container reports its own private address (for example 172.18.0.2), not loopback.
  // The guard accepts that only when GITHUB_ACTIONS=true, so the tests pass that variable on to it.
  const inGithubActions = process.env.GITHUB_ACTIONS === 'true';
  const ciEnv = { GITHUB_ACTIONS: process.env.GITHUB_ACTIONS };
  const isPrivateIpv4 = (address: string | null) => /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/u.test(address ?? '');

  it('reads the real server address, port, data directory and database comment', async () => {
    await createDatabase(probeName, E2E_DISPOSABLE_DATABASE_MARKER);

    const facts = await factsFor(probeName);

    expect(facts.currentDatabase).toBe(probeName);
    const loopback = ['127.0.0.1', '::1'].includes(facts.serverAddress ?? '');
    expect(loopback || (inGithubActions && isPrivateIpv4(facts.serverAddress))).toBe(true);
    expect(facts.serverPort).toBe(Number(new URL(testDatabaseUrl as string).port || '5432'));
    expect(facts.dataDirectory).toBeTruthy();
    expect(facts.databaseComment).toBe(E2E_DISPOSABLE_DATABASE_MARKER);
  });

  it('accepts a marked disposable database when the URL was passed explicitly', async () => {
    const facts = await factsFor(probeName);
    const databaseUrl = urlFor(probeName);

    const violations = evaluateE2eIsolation({
      config: { databaseUrl, e2eDatabaseName: probeName },
      env: { E2E_DATABASE_URL: databaseUrl, E2E_EXPECTED_DATA_DIR: facts.dataDirectory ?? undefined, ...ciEnv },
      facts,
    });

    expect(violations.filter(relevantToThisCluster)).toEqual([]);
  });

  it('refuses a database that carries no disposable marker', async () => {
    const unmarked = `guard_unmarked_${suffix}_e2e`;
    await createDatabase(unmarked, null);
    const facts = await factsFor(unmarked);
    const databaseUrl = urlFor(unmarked);

    const violations = evaluateE2eIsolation({
      config: { databaseUrl, e2eDatabaseName: unmarked },
      env: { E2E_DATABASE_URL: databaseUrl },
      facts,
    });

    expect(violations.join(' ')).toContain('not marked disposable');
  });

  it('refuses when the server also hosts a development-looking database', async () => {
    await createDatabase(devLikeName, null);
    const facts = await factsFor(probeName);
    const databaseUrl = urlFor(probeName);

    const violations = evaluateE2eIsolation({
      config: { databaseUrl, e2eDatabaseName: probeName },
      env: { E2E_DATABASE_URL: databaseUrl },
      facts,
    });

    expect(violations.join(' ')).toContain(devLikeName);
  });

  it('assertConnectedE2eDatabase refuses before touching anything when E2E_DATABASE_URL is missing', async () => {
    const databaseUrl = urlFor(probeName);
    const pool = new pg.Pool({ connectionString: databaseUrl, max: 1 });
    try {
      const config = createTestConfig({ nodeEnv: 'test', e2eTestMode: true, databaseUrl, e2eDatabaseName: probeName });

      await expect(assertConnectedE2eDatabase(pool, config, {})).rejects.toThrow('refused');
    } finally {
      await pool.end();
    }
  });

  it('assertConnectedE2eDatabase refuses when a development-looking database shares the server', async () => {
    const databaseUrl = urlFor(probeName);
    const pool = new pg.Pool({ connectionString: databaseUrl, max: 1 });
    try {
      const config = createTestConfig({ nodeEnv: 'test', e2eTestMode: true, databaseUrl, e2eDatabaseName: probeName });

      await expect(assertConnectedE2eDatabase(pool, config, { E2E_DATABASE_URL: databaseUrl })).rejects.toThrow(devLikeName);
    } finally {
      await pool.end();
    }
  });

  it('assertConnectedE2eDatabase accepts a verified disposable database once the lookalike is gone', async () => {
    await dropDatabase(devLikeName);
    const others = (await factsFor(probeName)).otherDatabases.filter((name) => name !== 'postgres' && !/(e2e|test)/iu.test(name));
    if (others.length > 0) return; // the shared cluster holds a real database: refusing is the correct outcome, covered above
    const databaseUrl = urlFor(probeName);
    const pool = new pg.Pool({ connectionString: databaseUrl, max: 1 });
    try {
      const config = createTestConfig({ nodeEnv: 'test', e2eTestMode: true, databaseUrl, e2eDatabaseName: probeName });

      await expect(assertConnectedE2eDatabase(pool, config, { E2E_DATABASE_URL: databaseUrl, ...ciEnv })).resolves.toBeUndefined();
    } finally {
      await pool.end();
    }
  });
});

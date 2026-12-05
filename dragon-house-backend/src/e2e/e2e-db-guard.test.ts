import { describe, expect, it } from 'vitest';
import {
  E2E_DISPOSABLE_DATABASE_MARKER,
  evaluateE2eIsolation,
  type E2eIsolationInput,
  type E2eServerFacts,
} from './e2e-db-guard.js';

const url = 'postgresql://user:secret@127.0.0.1:57183/dragon_house_e2e';

function goodFacts(overrides: Partial<E2eServerFacts> = {}): E2eServerFacts {
  return {
    currentDatabase: 'dragon_house_e2e',
    serverAddress: '127.0.0.1',
    serverPort: 57183,
    dataDirectory: 'C:/Temp/dh/data',
    databaseComment: E2E_DISPOSABLE_DATABASE_MARKER,
    otherDatabases: ['postgres', 'f8_probe_e2e', 'dragon_house_test'],
    ...overrides,
  };
}

function input(overrides: { databaseUrl?: string; env?: E2eIsolationInput['env']; facts?: E2eServerFacts | null } = {}): E2eIsolationInput {
  const databaseUrl = overrides.databaseUrl ?? url;
  return {
    config: { databaseUrl, e2eDatabaseName: 'dragon_house_e2e' },
    env: overrides.env ?? { E2E_DATABASE_URL: databaseUrl, E2E_EXPECTED_DATA_DIR: 'c:\\temp\\dh\\data\\' },
    facts: overrides.facts === null ? undefined : (overrides.facts ?? goodFacts()),
  };
}

describe('evaluateE2eIsolation', () => {
  it('accepts a verified loopback, marked, dedicated E2E cluster', () => {
    expect(evaluateE2eIsolation(input())).toEqual([]);
  });

  it('refuses when the URL was not passed explicitly (e.g. taken from a development .env)', () => {
    const violations = evaluateE2eIsolation(input({ env: {} }));
    expect(violations.join(' ')).toContain('E2E_DATABASE_URL was not passed explicitly');
  });

  it('refuses when DATABASE_URL differs from the explicit E2E_DATABASE_URL', () => {
    const violations = evaluateE2eIsolation(input({ env: { E2E_DATABASE_URL: 'postgresql://u:p@127.0.0.1:1/other_e2e' } }));
    expect(violations.join(' ')).toContain('differs from the explicitly passed');
  });

  it('refuses a non-loopback host', () => {
    const remote = 'postgresql://u:p@db.internal.example:5432/dragon_house_e2e';
    const violations = evaluateE2eIsolation(input({ databaseUrl: remote, facts: null }));
    expect(violations.join(' ')).toContain('is not loopback');
  });

  it('refuses a database name that is not the configured E2E database', () => {
    const dev = 'postgresql://u:p@127.0.0.1:5433/dragon_house';
    const violations = evaluateE2eIsolation(input({ databaseUrl: dev, facts: null }));
    expect(violations.join(' ')).toContain('is not the configured E2E database');
  });

  it('refuses when the actual server address is not loopback even if the URL looked fine', () => {
    const violations = evaluateE2eIsolation(input({ facts: goodFacts({ serverAddress: '10.0.0.5' }) }));
    expect(violations.join(' ')).toContain('actual server address');
  });

  it('accepts a private service-container address only inside GitHub Actions', () => {
    const facts = goodFacts({ serverAddress: '172.18.0.2' });

    const ci = evaluateE2eIsolation(input({ facts, env: { E2E_DATABASE_URL: url, GITHUB_ACTIONS: 'true' } }));
    const local = evaluateE2eIsolation(input({ facts }));

    expect(ci.filter((violation) => violation.includes('server address'))).toEqual([]);
    expect(local.join(' ')).toContain('actual server address');
  });

  it('still refuses a public server address inside GitHub Actions', () => {
    const violations = evaluateE2eIsolation(
      input({ facts: goodFacts({ serverAddress: '203.0.113.7' }), env: { E2E_DATABASE_URL: url, GITHUB_ACTIONS: 'true' } }),
    );
    expect(violations.join(' ')).toContain('actual server address');
  });

  it('refuses when the actual server port differs from the URL port', () => {
    const violations = evaluateE2eIsolation(input({ facts: goodFacts({ serverPort: 5433 }) }));
    expect(violations.join(' ')).toContain('does not match the URL port');
  });

  it('refuses when the data directory cannot be read', () => {
    const violations = evaluateE2eIsolation(input({ facts: goodFacts({ dataDirectory: null }) }));
    expect(violations.join(' ')).toContain('data directory is not readable');
  });

  it('refuses when the data directory is not the expected one', () => {
    const violations = evaluateE2eIsolation(input({ facts: goodFacts({ dataDirectory: 'D:/pg/main-data' }) }));
    expect(violations.join(' ')).toContain('E2E_EXPECTED_DATA_DIR');
  });

  it('refuses a database that is not marked disposable', () => {
    const violations = evaluateE2eIsolation(input({ facts: goodFacts({ databaseComment: null }) }));
    expect(violations.join(' ')).toContain('not marked disposable');
  });

  it('refuses a cluster that also hosts a non-disposable database', () => {
    const violations = evaluateE2eIsolation(input({ facts: goodFacts({ otherDatabases: ['postgres', 'dragon_house'] }) }));
    expect(violations.join(' ')).toContain('non-disposable databases (dragon_house)');
  });

  it('reports every problem for a typical development server', () => {
    const violations = evaluateE2eIsolation(
      input({
        databaseUrl: 'postgresql://u:p@192.168.1.20:5433/dragon_house_e2e',
        env: {},
        facts: goodFacts({ serverAddress: '192.168.1.20', serverPort: 5433, databaseComment: null, otherDatabases: ['dragon_house'] }),
      }),
    );
    expect(violations.length).toBeGreaterThanOrEqual(5);
  });

  it('never leaks credentials in its messages', () => {
    const violations = evaluateE2eIsolation(input({ env: {}, facts: goodFacts({ databaseComment: null }) }));
    expect(violations.join(' ')).not.toContain('secret');
  });
});

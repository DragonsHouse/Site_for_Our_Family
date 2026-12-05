import type pg from 'pg';
import type { AppConfig } from '../config/env.js';

/**
 * A database may be reset/seeded by E2E tooling only if it carries this comment, set deliberately when the
 * disposable cluster is provisioned (COMMENT ON DATABASE <name> IS '...'). It cannot appear by accident.
 */
export const E2E_DISPOSABLE_DATABASE_MARKER = 'dragon-house-disposable-e2e';

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);
const DISPOSABLE_DATABASE_NAME = /(e2e|test)/iu;

export type E2eServerFacts = {
  currentDatabase: string;
  serverAddress: string | null;
  serverPort: number | null;
  dataDirectory: string | null;
  databaseComment: string | null;
  otherDatabases: string[];
};

export type E2eIsolationInput = {
  config: Pick<AppConfig, 'databaseUrl' | 'e2eDatabaseName'>;
  env: { E2E_DATABASE_URL?: string; E2E_EXPECTED_DATA_DIR?: string; GITHUB_ACTIONS?: string };
  facts?: E2eServerFacts;
};

export function assertE2eDatabaseConfig(config: AppConfig): void {
  if (config.nodeEnv !== 'test' || !config.e2eTestMode) {
    throw new Error('E2E database commands require NODE_ENV=test and E2E_TEST_MODE=true.');
  }
  if (!config.databaseUrl) throw new Error('DATABASE_URL is required for E2E database commands.');
  const databaseName = databaseNameFromUrl(config.databaseUrl);
  if (databaseName !== config.e2eDatabaseName || !databaseName.includes('e2e')) {
    throw new Error(
      `Refusing to use non-E2E database "${databaseName}". Expected "${config.e2eDatabaseName}" and a name containing "e2e".`,
    );
  }
}

/**
 * Pure safety evaluation. Returns every violation found; an empty list means the target is a verified,
 * isolated, disposable E2E database. Without `facts` only the connection-string checks run.
 */
export function evaluateE2eIsolation(input: E2eIsolationInput): string[] {
  const violations: string[] = [];
  const { config, env, facts } = input;

  if (!env.E2E_DATABASE_URL) {
    violations.push('E2E_DATABASE_URL was not passed explicitly (the database URL must never come from a development .env)');
  } else if (env.E2E_DATABASE_URL !== config.databaseUrl) {
    violations.push('DATABASE_URL differs from the explicitly passed E2E_DATABASE_URL');
  }

  let url: URL | null = null;
  try {
    url = new URL(config.databaseUrl ?? '');
  } catch {
    violations.push('database URL is not a valid PostgreSQL URL');
  }
  if (url) {
    if (!LOOPBACK_HOSTS.has(url.hostname)) violations.push(`database host "${url.hostname}" is not loopback`);
    const name = url.pathname.replace(/^\/+/u, '');
    if (name !== config.e2eDatabaseName || !name.includes('e2e')) {
      violations.push(`database name "${name}" is not the configured E2E database "${config.e2eDatabaseName}" containing "e2e"`);
    }
  }

  if (!facts) return violations;

  if (facts.currentDatabase !== config.e2eDatabaseName || !facts.currentDatabase.includes('e2e')) {
    violations.push(`connected to "${facts.currentDatabase}", not the configured E2E database`);
  }
  // A GitHub Actions service container reports its own private address instead of 127.0.0.1. That runner is
  // ephemeral and hosts only the service container, so a private address is accepted there and nowhere else.
  const privateAddressInCi = env.GITHUB_ACTIONS === 'true' && isPrivateIpv4(facts.serverAddress);
  if (!facts.serverAddress || (!LOOPBACK_HOSTS.has(facts.serverAddress) && !privateAddressInCi)) {
    violations.push(`actual server address "${facts.serverAddress ?? 'unknown'}" is not loopback`);
  }
  const expectedPort = url ? Number(url.port || '5432') : null;
  if (facts.serverPort === null || (expectedPort !== null && facts.serverPort !== expectedPort)) {
    violations.push(`actual server port ${facts.serverPort ?? 'unknown'} does not match the URL port ${expectedPort ?? 'unknown'}`);
  }
  if (!facts.dataDirectory) {
    violations.push('server data directory is not readable, so cluster isolation cannot be verified');
  } else if (env.E2E_EXPECTED_DATA_DIR && normalizePath(facts.dataDirectory) !== normalizePath(env.E2E_EXPECTED_DATA_DIR)) {
    violations.push('server data directory does not match E2E_EXPECTED_DATA_DIR');
  }
  if (facts.databaseComment !== E2E_DISPOSABLE_DATABASE_MARKER) {
    violations.push(`database is not marked disposable (missing comment "${E2E_DISPOSABLE_DATABASE_MARKER}")`);
  }
  const foreign = facts.otherDatabases.filter((name) => name !== 'postgres' && !DISPOSABLE_DATABASE_NAME.test(name));
  if (foreign.length > 0) {
    violations.push(`the server also hosts non-disposable databases (${foreign.join(', ')}); use a dedicated cluster`);
  }
  return violations;
}

export async function readE2eServerFacts(pool: pg.Pool): Promise<E2eServerFacts> {
  const result = await pool.query<{
    db: string;
    addr: string | null;
    port: number | null;
    data_dir: string | null;
    comment: string | null;
    others: string[] | null;
  }>(
    `select current_database() as db,
            host(inet_server_addr()) as addr,
            inet_server_port() as port,
            current_setting('data_directory', true) as data_dir,
            (select shobj_description(oid, 'pg_database') from pg_database where datname = current_database()) as comment,
            (select coalesce(array_agg(datname::text order by datname), '{}'::text[]) from pg_database
              where not datistemplate and datname <> current_database()) as others`,
  );
  const row = result.rows[0];
  return {
    currentDatabase: row?.db ?? '',
    serverAddress: row?.addr ?? null,
    serverPort: row?.port ?? null,
    dataDirectory: row?.data_dir || null,
    databaseComment: row?.comment ?? null,
    otherDatabases: row?.others ?? [],
  };
}

/** Fails closed: any violation forbids the destructive/seeding E2E command. */
export async function assertConnectedE2eDatabase(
  pool: pg.Pool,
  config: AppConfig,
  env: NodeJS.ProcessEnv = process.env,
): Promise<void> {
  assertE2eDatabaseConfig(config);
  const preflight = evaluateE2eIsolation({ config, env });
  if (preflight.length > 0) throw refusal(preflight);

  const facts = await readE2eServerFacts(pool);
  const violations = evaluateE2eIsolation({ config, env, facts });
  if (violations.length > 0) throw refusal(violations);

  console.log(
    `E2E isolation verified: database=${facts.currentDatabase} server=${facts.serverAddress}:${facts.serverPort} dataDirectory=${facts.dataDirectory}`,
  );
}

function refusal(violations: string[]): Error {
  return new Error(`E2E database command refused (reset/seed forbidden):\n - ${violations.join('\n - ')}`);
}

function isPrivateIpv4(address: string | null): boolean {
  if (!address) return false;
  const match = /^(\d{1,3})\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/u.exec(address);
  if (!match) return false;
  const first = Number(match[1]);
  const second = Number(match[2]);
  return first === 10 || (first === 172 && second >= 16 && second <= 31) || (first === 192 && second === 168);
}

function normalizePath(value: string): string {
  return value.replaceAll('\\', '/').replace(/\/+$/u, '').toLowerCase();
}

function databaseNameFromUrl(databaseUrl: string): string {
  try {
    return new URL(databaseUrl).pathname.replace(/^\/+/u, '');
  } catch {
    throw new Error('DATABASE_URL must be a valid PostgreSQL URL.');
  }
}

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

export type SafeE2eDatabase = { url: string; host: string; port: string; name: string };

/**
 * The destructive E2E reset may only target a connection that the operator passed explicitly.
 * It must never be derived from the backend .env (which points at a development database).
 * Server-side isolation (actual address, port, data directory, disposable marker) is verified again
 * by the backend guard before anything is dropped; this is the first, cheap line of defence.
 */
export function assertSafeE2eDatabaseUrl(value: string | undefined, expectedName = 'dragon_house_e2e'): SafeE2eDatabase {
  if (!value?.trim()) {
    throw new Error(
      'E2E_DATABASE_URL is required. It is intentionally never derived from the backend .env. ' +
        'Provision an isolated disposable PostgreSQL (see docs/verification/README.md) and pass its loopback URL.',
    );
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error('E2E_DATABASE_URL is not a valid URL.');
  }
  if (!LOOPBACK_HOSTS.has(url.hostname)) {
    throw new Error(`E2E_DATABASE_URL host "${url.hostname}" is not loopback; destructive E2E reset is forbidden.`);
  }
  const name = url.pathname.replace(/^\/+/u, '');
  if (name !== expectedName || !name.includes('e2e')) {
    throw new Error(`E2E_DATABASE_URL database "${name}" is not the expected disposable E2E database "${expectedName}".`);
  }
  return { url: value, host: url.hostname, port: url.port || '5432', name };
}

/** Environment for the backend E2E commands: no inherited Discord/DB credentials, no .env autoload. */
export function buildIsolatedBackendEnv(
  base: NodeJS.ProcessEnv,
  options: { databaseUrl: string; databaseName: string; assetStoragePath: string; disabledDotenvPath: string },
): NodeJS.ProcessEnv {
  const inherited: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(base)) {
    if (/^DISCORD_/u.test(key) || key === 'DATABASE_URL' || key === 'DRAGON_HOUSE_TEST_DATABASE_URL' || /^PG/u.test(key)) continue;
    inherited[key] = value;
  }
  return {
    ...inherited,
    NODE_ENV: 'test',
    E2E_TEST_MODE: 'true',
    E2E_DATABASE_NAME: options.databaseName,
    DATABASE_URL: options.databaseUrl,
    E2E_DATABASE_URL: options.databaseUrl,
    // A path that does not exist makes `dotenv/config` a no-op, so the developer .env is never read.
    DOTENV_CONFIG_PATH: options.disabledDotenvPath,
    FAMILY_ASSET_STORAGE_PATH: options.assetStoragePath,
    LOG_LEVEL: 'silent',
    DISCORD_SYNC_AUTO_ENABLED: 'false',
    DISCORD_ORCHESTRATION_ENABLED: 'false',
    DISCORD_TOWER_SYNC_ENABLED: 'false',
  };
}

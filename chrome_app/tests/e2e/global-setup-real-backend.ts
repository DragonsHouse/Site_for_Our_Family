import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { assertSafeE2eDatabaseUrl, buildIsolatedBackendEnv } from './e2e-safety.ts';

/**
 * Prepares the isolated E2E database before the real-backend Playwright suite.
 *
 * SAFETY: this used to fall back to the DATABASE_URL in dragon-house-backend/.env and run
 * `e2e:db:reset` against that server. It now requires an explicit E2E_DATABASE_URL, refuses non-loopback
 * hosts, never reads any .env, and the backend guard additionally verifies the real server address, port,
 * data directory, the disposable-database marker and that the cluster hosts no real database.
 * Set PLAYWRIGHT_SKIP_E2E_DB_SETUP=true when the database was already prepared.
 */
export default async function globalSetup() {
  if (process.env.PLAYWRIGHT_SKIP_E2E_DB_SETUP === 'true') return;
  const backendDir = resolve(process.cwd(), '..', 'dragon-house-backend');
  const databaseName = process.env.E2E_DATABASE_NAME ?? 'dragon_house_e2e';
  const database = assertSafeE2eDatabaseUrl(process.env.E2E_DATABASE_URL, databaseName);
  const env = buildIsolatedBackendEnv(process.env, {
    databaseUrl: database.url,
    databaseName,
    assetStoragePath: resolve(backendDir, 'data', 'family-assets-e2e'),
    disabledDotenvPath: resolve(backendDir, '.env.disabled-for-e2e'),
  });
  run('npm', ['run', 'e2e:db:reset'], backendDir, env);
  run('npm', ['run', 'e2e:db:setup'], backendDir, env);
}

function run(command: string, args: string[], cwd: string, env: NodeJS.ProcessEnv): void {
  const executable = process.platform === 'win32' && command === 'npm' ? 'cmd.exe' : command;
  const executableArgs =
    process.platform === 'win32' && command === 'npm' ? ['/d', '/s', '/c', [command, ...args].join(' ')] : args;
  const result = spawnSync(executable, executableArgs, { cwd, env, stdio: 'inherit' });
  if (result.status !== 0) {
    const reason = result.error ? `: ${result.error.message}` : '';
    throw new Error(`${command} ${args.join(' ')} failed with exit code ${result.status ?? 'unknown'}${reason}`);
  }
}

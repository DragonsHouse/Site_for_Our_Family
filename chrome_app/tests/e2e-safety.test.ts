import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { assertSafeE2eDatabaseUrl, buildIsolatedBackendEnv } from './e2e/e2e-safety.ts';

describe('real-backend E2E safety', () => {
  it('requires an explicitly passed E2E_DATABASE_URL', () => {
    assert.throws(() => assertSafeE2eDatabaseUrl(undefined), /E2E_DATABASE_URL is required/u);
    assert.throws(() => assertSafeE2eDatabaseUrl('   '), /E2E_DATABASE_URL is required/u);
  });

  it('accepts only a loopback URL for the disposable E2E database', () => {
    const database = assertSafeE2eDatabaseUrl('postgresql://u:p@127.0.0.1:57183/dragon_house_e2e');
    assert.equal(database.host, '127.0.0.1');
    assert.equal(database.port, '57183');
    assert.equal(database.name, 'dragon_house_e2e');
    assert.doesNotThrow(() => assertSafeE2eDatabaseUrl('postgresql://u:p@localhost:5432/dragon_house_e2e'));
  });

  it('refuses a remote host, the development database name and invalid URLs', () => {
    assert.throws(() => assertSafeE2eDatabaseUrl('postgresql://u:p@192.168.1.20:5433/dragon_house_e2e'), /not loopback/u);
    assert.throws(() => assertSafeE2eDatabaseUrl('postgresql://u:p@127.0.0.1:5433/dragon_house'), /not the expected disposable/u);
    assert.throws(() => assertSafeE2eDatabaseUrl('not a url'), /not a valid URL/u);
  });

  it('does not leak inherited Discord or database credentials into backend E2E commands', () => {
    const env = buildIsolatedBackendEnv(
      {
        PATH: 'x',
        DISCORD_BOT_TOKEN: 'real-token',
        DISCORD_CLIENT_SECRET: 'real-secret',
        DATABASE_URL: 'postgresql://dev:dev@127.0.0.1:5433/dragon_house',
        DRAGON_HOUSE_TEST_DATABASE_URL: 'postgresql://x',
        PGPASSWORD: 'dev',
      },
      {
        databaseUrl: 'postgresql://u:p@127.0.0.1:57183/dragon_house_e2e',
        databaseName: 'dragon_house_e2e',
        assetStoragePath: 'C:/tmp/assets',
        disabledDotenvPath: 'C:/nowhere/.env.disabled',
      },
    );

    assert.equal(env.PATH, 'x');
    assert.equal(env.DISCORD_BOT_TOKEN, undefined);
    assert.equal(env.DISCORD_CLIENT_SECRET, undefined);
    assert.equal(env.PGPASSWORD, undefined);
    assert.equal(env.DATABASE_URL, 'postgresql://u:p@127.0.0.1:57183/dragon_house_e2e');
    assert.equal(env.E2E_DATABASE_URL, env.DATABASE_URL);
    assert.equal(env.DOTENV_CONFIG_PATH, 'C:/nowhere/.env.disabled');
    assert.equal(env.NODE_ENV, 'test');
    assert.equal(env.DISCORD_TOWER_SYNC_ENABLED, 'false');
  });

  it('keeps the global setup free of any development .env fallback', () => {
    const source = readFileSync(new URL('./e2e/global-setup-real-backend.ts', import.meta.url), 'utf8');
    assert.doesNotMatch(source, /readFileSync|\.env['"`]|DATABASE_URL=\(/u);
    assert.doesNotMatch(source, /readBackendDatabaseUrl|buildE2eDatabaseUrl/u);
    assert.match(source, /assertSafeE2eDatabaseUrl\(process\.env\.E2E_DATABASE_URL/u);
  });
});

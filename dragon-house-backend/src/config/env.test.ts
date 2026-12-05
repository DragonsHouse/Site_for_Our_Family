import { describe, expect, it } from 'vitest';
import {
  assertSafeTestDatabase,
  configuredChannelNames,
  getMissingDiscordConfig,
  loadConfig,
  maskSensitiveValue,
  requireDatabaseUrl,
  validateProductionConfig,
} from './env.js';

describe('test database safety', () => {
  it('accepts a loopback database whose name marks it as a test database', () => {
    expect(() => assertSafeTestDatabase('test', 'postgresql://u:p@127.0.0.1:5432/dragon_house_test')).not.toThrow();
    expect(() => assertSafeTestDatabase('test', 'postgresql://u:p@localhost:57183/dragon_house_e2e')).not.toThrow();
  });

  it('refuses a remote host under NODE_ENV=test', () => {
    expect(() => assertSafeTestDatabase('test', 'postgresql://u:p@db.example:5432/dragon_house_test')).toThrow('not loopback');
  });

  it('refuses a database name without test/e2e under NODE_ENV=test (e.g. the development database)', () => {
    expect(() => assertSafeTestDatabase('test', 'postgresql://u:p@127.0.0.1:5433/dragon_house')).toThrow('does not contain');
  });

  it('does not restrict development or an unset URL', () => {
    expect(() => assertSafeTestDatabase('development', 'postgresql://u:p@db.example:5432/dragon_house')).not.toThrow();
    expect(() => assertSafeTestDatabase('test', undefined)).not.toThrow();
    expect(() => assertSafeTestDatabase('test', '')).not.toThrow();
  });

  it('makes loadConfig fail closed when a development .env URL leaks into a test run', () => {
    expect(() =>
      loadConfig({ NODE_ENV: 'test', DATABASE_URL: 'postgresql://dragon_house:x@127.0.0.1:5433/dragon_house' }),
    ).toThrow('NODE_ENV=test refuses');
  });
});

describe('shutdown timeouts', () => {
  it('defaults to a 15 s watchdog and 5 s per step', () => {
    const config = loadConfig({ NODE_ENV: 'test', PORT: '8787' });

    expect(config.shutdownTimeoutMs).toBe(15_000);
    expect(config.shutdownStepTimeoutMs).toBe(5_000);
  });

  it('clamps out-of-range values instead of disabling the watchdog', () => {
    const low = loadConfig({ NODE_ENV: 'test', SHUTDOWN_TIMEOUT_MS: '0', SHUTDOWN_STEP_TIMEOUT_MS: '1' });
    const high = loadConfig({ NODE_ENV: 'test', SHUTDOWN_TIMEOUT_MS: '9999999', SHUTDOWN_STEP_TIMEOUT_MS: '9999999' });

    expect([low.shutdownTimeoutMs, low.shutdownStepTimeoutMs]).toEqual([1_000, 500]);
    expect([high.shutdownTimeoutMs, high.shutdownStepTimeoutMs]).toEqual([60_000, 30_000]);
  });

  it('accepts values inside the range unchanged', () => {
    const config = loadConfig({ NODE_ENV: 'test', SHUTDOWN_TIMEOUT_MS: '20000', SHUTDOWN_STEP_TIMEOUT_MS: '7000' });

    expect([config.shutdownTimeoutMs, config.shutdownStepTimeoutMs]).toEqual([20_000, 7_000]);
  });

  it('rejects a non-numeric value', () => {
    expect(() => loadConfig({ NODE_ENV: 'test', SHUTDOWN_TIMEOUT_MS: 'soon' })).toThrow();
  });
});

describe('env config', () => {
  it('uses disabled Discord mode when secrets are absent', () => {
    const config = loadConfig({ NODE_ENV: 'test', PORT: '8787' });

    expect(config.discord.botToken).toBeNull();
    expect(getMissingDiscordConfig(config)).toContain('DISCORD_BOT_TOKEN');
  });

  it('masks sensitive values', () => {
    expect(maskSensitiveValue('abcdef123456')).toBe('ab***56');
    expect(maskSensitiveValue('tiny')).toBe('***');
  });

  it('returns only configured channel names', () => {
    const config = loadConfig({
      NODE_ENV: 'test',
      PORT: '8787',
      DISCORD_QUANT_NEWS_CHANNEL_ID: 'news-id',
      DISCORD_QUEST_ANNOUNCEMENTS_CHANNEL_ID: 'quests-id',
    });

    expect(configuredChannelNames(config)).toEqual(['quantNews', 'questAnnouncements']);
  });

  it('does not accept missing DATABASE_URL in database-required mode', () => {
    const config = loadConfig({ NODE_ENV: 'test', PORT: '8787' });

    expect(() => requireDatabaseUrl(config)).toThrow('DATABASE_URL is required');
  });

  it('parses explicit frontend allowed origins', () => {
    const config = loadConfig({
      NODE_ENV: 'test',
      PORT: '8787',
      FRONTEND_ALLOWED_ORIGINS: 'https://family.example, https://admin.example',
    });

    expect(config.frontendAllowedOrigins).toEqual(['https://family.example', 'https://admin.example']);
  });

  it('parses TRUST_PROXY=false as false', () => {
    const config = loadConfig({ NODE_ENV: 'test', PORT: '8787', TRUST_PROXY: 'false' });

    expect(config.trustProxy).toBe(false);
  });

  it('keeps destructive Discord member auto-sync opt-in by default', () => {
    const config = loadConfig({ NODE_ENV: 'test', PORT: '8787' });

    expect(config.discord.sync.autoEnabled).toBe(false);
  });

  it('parses trusted Discord ingestion identities without hardcoding them', () => {
    const config = loadConfig({
      NODE_ENV: 'test',
      PORT: '8787',
      DISCORD_TRUSTED_BOT_USER_ID: 'bot-1',
      DISCORD_TRUSTED_APPLICATION_ID: 'app-1',
      DISCORD_TRUSTED_WEBHOOK_ID: 'webhook-1',
    });

    expect(config.discord.trustedBotUserId).toBe('bot-1');
    expect(config.discord.trustedApplicationId).toBe('app-1');
    expect(config.discord.trustedWebhookId).toBe('webhook-1');
  });

  it('refuses to load without an explicit NODE_ENV instead of defaulting to development', () => {
    expect(() => loadConfig({ PORT: '8787' })).toThrow(/NODE_ENV/);
    expect(() => loadConfig({ NODE_ENV: 'staging', PORT: '8787' })).toThrow(/NODE_ENV/);
  });

  it('rejects E2E test mode in production', () => {
    const config = loadConfig({ NODE_ENV: 'production', PORT: '8787', E2E_TEST_MODE: 'true' });

    expect(validateProductionConfig(config)).toContain('E2E_TEST_MODE must be false in production');
    expect(validateProductionConfig(loadConfig({ NODE_ENV: 'production', PORT: '8787' }))).not.toContain('E2E_TEST_MODE must be false in production');
  });

  it('fails production validation when sync safety configuration is missing', () => {
    const config = loadConfig({ NODE_ENV: 'production', PORT: '8787' });

    expect(validateProductionConfig(config)).toEqual(expect.arrayContaining([
      'DATABASE_URL',
      'FRONTEND_EXTENSION_ID or FRONTEND_ALLOWED_ORIGINS',
      'DISCORD_SYNC_PROTECTED_OWNER_MEMBER_ID',
      'DISCORD_SYNC_PROTECTED_OWNER_USER_ID',
      'DISCORD_BOT_TOKEN',
    ]));
  });
});

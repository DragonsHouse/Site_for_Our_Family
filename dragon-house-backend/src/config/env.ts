import 'dotenv/config';
import { z } from 'zod';

const EnvBoolean = z.preprocess((value) => {
  if (typeof value !== 'string') return value;
  if (['true', '1', 'yes', 'on'].includes(value.trim().toLowerCase())) return true;
  if (['false', '0', 'no', 'off', ''].includes(value.trim().toLowerCase())) return false;
  return value;
}, z.boolean());

// Out-of-range values are clamped (never disabled) so a typo cannot remove the shutdown watchdog; blank = default.
function clampedMilliseconds(defaultValue: number, min: number, max: number) {
  return z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    z.coerce.number().int().default(defaultValue),
  ).transform((value) => Math.min(max, Math.max(min, value)));
}

const EnvSchema = z.object({
  // Required on purpose: a missing NODE_ENV must never silently select development behaviour.
  NODE_ENV: z.enum(['development', 'test', 'production']),
  PORT: z.coerce.number().int().positive().default(8787),
  SHUTDOWN_TIMEOUT_MS: clampedMilliseconds(15_000, 1_000, 60_000),
  SHUTDOWN_STEP_TIMEOUT_MS: clampedMilliseconds(5_000, 500, 30_000),
  DATABASE_URL: z.string().trim().optional().default(''),
  AUTH_SESSION_TTL_HOURS: z.coerce.number().int().positive().default(10),
  AUTH_REMEMBER_ME_TTL_DAYS: z.coerce.number().int().positive().default(30),
  BCRYPT_COST: z.coerce.number().int().min(10).max(14).default(12),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error', 'silent']).default('info'),
  LOG_FORMAT: z.enum(['json', 'pretty']).optional(),
  TRUST_PROXY: EnvBoolean.default(false),
  E2E_TEST_MODE: EnvBoolean.default(false),
  E2E_DATABASE_NAME: z.string().trim().optional().default('dragon_house_e2e'),
  FRONTEND_EXTENSION_ID: z.string().trim().optional().default(''),
  FRONTEND_ALLOWED_ORIGINS: z.string().trim().optional().default(''),
  FAMILY_ASSET_STORAGE_PATH: z.string().trim().min(1).optional().default('./data/family-assets'),
  FAMILY_ASSET_MAX_BYTES: z.coerce.number().int().positive().max(25 * 1024 * 1024).default(10 * 1024 * 1024),
  DISCORD_CLIENT_ID: z.string().trim().optional().default(''),
  DISCORD_CLIENT_SECRET: z.string().trim().optional().default(''),
  DISCORD_BOT_TOKEN: z.string().trim().optional().default(''),
  DISCORD_TRUSTED_BOT_USER_ID: z.string().trim().optional().default(''),
  DISCORD_TRUSTED_APPLICATION_ID: z.string().trim().optional().default(''),
  DISCORD_TRUSTED_WEBHOOK_ID: z.string().trim().optional().default(''),
  DISCORD_REDIRECT_URI: z.string().trim().optional().default(''),
  DISCORD_OAUTH_REDIRECT_URI: z.string().trim().optional().default(''),
  DISCORD_OAUTH_SCOPES: z.string().trim().optional().default('identify'),
  DISCORD_OAUTH_SUCCESS_REDIRECT_URI: z.string().trim().optional().default(''),
  DISCORD_OAUTH_ERROR_REDIRECT_URI: z.string().trim().optional().default(''),
  DISCORD_LOGIN_SUCCESS_REDIRECT_URI: z.string().trim().optional().default(''),
  DISCORD_LOGIN_ERROR_REDIRECT_URI: z.string().trim().optional().default(''),
  DISCORD_LOGIN_ALLOWED_REDIRECT_URIS: z.string().trim().optional().default(''),
  DISCORD_OAUTH_STATE_TTL_SECONDS: z.coerce.number().int().min(60).max(900).default(600),
  DISCORD_LOGIN_COMPLETION_TTL_SECONDS: z.coerce.number().int().min(30).max(300).default(120),
  DISCORD_OAUTH_START_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().positive().default(12),
  DISCORD_OAUTH_COMPLETE_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().positive().default(20),
  DISCORD_GUILD_ID: z.string().trim().optional().default(''),
  DISCORD_WELCOME_CHANNEL_ID: z.string().trim().optional().default(''),
  DISCORD_NICKNAME_CHANGE_CHANNEL_ID: z.string().trim().optional().default(''),
  DISCORD_FAMILY_HISTORY_CHANNEL_ID: z.string().trim().optional().default(''),
  DISCORD_FAMILY_CHAT_CHANNEL_ID: z.string().trim().optional().default(''),
  DISCORD_QUANT_NEWS_CHANNEL_ID: z.string().trim().optional().default(''),
  DISCORD_QUEST_INFO_CHANNEL_ID: z.string().trim().optional().default(''),
  DISCORD_QUEST_ANNOUNCEMENTS_CHANNEL_ID: z.string().trim().optional().default(''),
  DISCORD_QUEST_PAYMENTS_CHANNEL_ID: z.string().trim().optional().default(''),
  DISCORD_TOWER_GUARD_CHANNEL_ID: z.string().trim().optional().default(''),
  DISCORD_EVENTS_CHANNEL_ID: z.string().trim().optional().default(''),
  DISCORD_ADMIN_LOG_CHANNEL_ID: z.string().trim().optional().default(''),
  DISCORD_ACCOUNTING_CHANNEL_ID: z.string().trim().optional().default(''),
  DISCORD_FAMILY_PHOTOS_CHANNEL_ID: z.string().trim().optional().default(''),
  DISCORD_SYNC_PROTECTED_OWNER_MEMBER_ID: z.string().trim().optional().default(''),
  DISCORD_SYNC_PROTECTED_OWNER_USER_ID: z.string().trim().optional().default(''),
  DISCORD_SYNC_REPORT_DIR: z.string().trim().optional().default(''),
  DISCORD_SYNC_MIN_HUMAN_MEMBERS: z.coerce.number().int().nonnegative().default(1),
  DISCORD_SYNC_PLAN_TTL_SECONDS: z.coerce.number().int().min(30).max(900).default(300),
  DISCORD_SYNC_DRY_RUN_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().positive().default(6),
  DISCORD_SYNC_APPLY_RATE_LIMIT_PER_HOUR: z.coerce.number().int().positive().default(2),
  DISCORD_SYNC_REPORT_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().positive().default(30),
  DISCORD_SYNC_AUTO_ENABLED: EnvBoolean.default(false),
  DISCORD_SYNC_AUTO_INTERVAL_SECONDS: z.coerce.number().int().min(60).max(86400).default(300),
  DISCORD_ORCHESTRATION_ENABLED: EnvBoolean.default(false),
  DISCORD_TOWER_SYNC_ENABLED: EnvBoolean.default(false),
  DISCORD_TOWER_SYNC_INTERVAL_SECONDS: z.coerce.number().int().min(30).max(86400).default(60),
  DISCORD_TOWER_SYNC_MESSAGE_LIMIT: z.coerce.number().int().min(1).max(500).default(100),
  DISCORD_TOWER_SYNC_ACTOR_MEMBER_ID: z.string().trim().optional().default(''),
  DISCORD_TOWER_CAPTER_ROLE_ID: z.string().trim().optional().default(''),
  DISCORD_TOWER_KD_REMINDER_INTERVAL_SECONDS: z.coerce.number().int().min(300).max(86400).default(3600),
});

export type AppEnv = z.infer<typeof EnvSchema>;

export type DiscordChannelConfig = {
  welcome: string | null;
  nicknameChange: string | null;
  familyHistory: string | null;
  familyChat: string | null;
  quantNews: string | null;
  questInfo: string | null;
  questAnnouncements: string | null;
  questPayments: string | null;
  towerGuard: string | null;
  events: string | null;
  adminLog: string | null;
  accounting: string | null;
  familyPhotos: string | null;
};

export type AppConfig = {
  nodeEnv: AppEnv['NODE_ENV'];
  port: number;
  shutdownTimeoutMs: number;
  shutdownStepTimeoutMs: number;
  databaseUrl: string | null;
  authSessionTtlHours: number;
  authRememberMeTtlDays: number;
  bcryptCost: number;
  logLevel: AppEnv['LOG_LEVEL'];
  logFormat: 'json' | 'pretty';
  trustProxy: boolean;
  e2eTestMode: boolean;
  e2eDatabaseName: string;
  frontendExtensionId: string | null;
  frontendAllowedOrigins: string[];
  familyAssets: { storagePath: string; maxBytes: number };
  discord: {
    clientId: string | null;
    clientSecret: string | null;
    botToken: string | null;
    trustedBotUserId: string | null;
    trustedApplicationId: string | null;
    trustedWebhookId: string | null;
    redirectUri: string | null;
    oauthRedirectUri: string | null;
    oauthSuccessRedirectUri: string | null;
    oauthErrorRedirectUri: string | null;
    oauth: {
      scopes: string[];
      stateTtlSeconds: number;
      completionTtlSeconds: number;
      loginSuccessRedirectUri: string | null;
      loginErrorRedirectUri: string | null;
      loginRedirectUris: string[];
      startRateLimitPerMinute: number;
      completeRateLimitPerMinute: number;
    };
    guildId: string | null;
    sync: {
      protectedOwnerMemberId: string | null;
      protectedOwnerDiscordUserId: string | null;
      reportDir: string | null;
      minHumanMembers: number;
      planTtlSeconds: number;
      dryRunRateLimitPerMinute: number;
      applyRateLimitPerHour: number;
      reportRateLimitPerMinute: number;
      autoEnabled: boolean;
      autoIntervalSeconds: number;
    };
    orchestration: {
      enabled: boolean;
    };
    towerSync: {
      enabled: boolean;
      intervalSeconds: number;
      messageLimit: number;
      actorMemberId: string | null;
      capterRoleId: string | null;
      kdReminderIntervalSeconds: number;
    };
    channels: DiscordChannelConfig;
  };
};

const secretKeys = ['DISCORD_CLIENT_SECRET', 'DISCORD_BOT_TOKEN'] as const;

function nullable(value: string): string | null {
  return value.length > 0 ? value : null;
}

export function maskSensitiveValue(value: string | null | undefined): string | null {
  if (!value) return null;
  if (value.length <= 6) return '***';
  return `${value.slice(0, 2)}***${value.slice(-2)}`;
}

export function maskConfigForDiagnostics(env: AppEnv): Record<string, string | number | null> {
  return {
    NODE_ENV: env.NODE_ENV,
    PORT: env.PORT,
    DATABASE_URL: maskSensitiveValue(env.DATABASE_URL),
    AUTH_SESSION_TTL_HOURS: env.AUTH_SESSION_TTL_HOURS,
    AUTH_REMEMBER_ME_TTL_DAYS: env.AUTH_REMEMBER_ME_TTL_DAYS,
    BCRYPT_COST: env.BCRYPT_COST,
    LOG_LEVEL: env.LOG_LEVEL,
    LOG_FORMAT: env.LOG_FORMAT ?? null,
    TRUST_PROXY: String(env.TRUST_PROXY),
    E2E_TEST_MODE: String(env.E2E_TEST_MODE),
    E2E_DATABASE_NAME: nullable(env.E2E_DATABASE_NAME),
    FRONTEND_EXTENSION_ID: nullable(env.FRONTEND_EXTENSION_ID),
    FRONTEND_ALLOWED_ORIGINS: nullable(env.FRONTEND_ALLOWED_ORIGINS),
    DISCORD_CLIENT_ID: nullable(env.DISCORD_CLIENT_ID),
    DISCORD_CLIENT_SECRET: maskSensitiveValue(env.DISCORD_CLIENT_SECRET),
    DISCORD_BOT_TOKEN: maskSensitiveValue(env.DISCORD_BOT_TOKEN),
    DISCORD_TRUSTED_BOT_USER_ID: nullable(env.DISCORD_TRUSTED_BOT_USER_ID),
    DISCORD_TRUSTED_APPLICATION_ID: nullable(env.DISCORD_TRUSTED_APPLICATION_ID),
    DISCORD_TRUSTED_WEBHOOK_ID: nullable(env.DISCORD_TRUSTED_WEBHOOK_ID),
    DISCORD_REDIRECT_URI: nullable(env.DISCORD_REDIRECT_URI),
    DISCORD_OAUTH_REDIRECT_URI: nullable(env.DISCORD_OAUTH_REDIRECT_URI),
    DISCORD_OAUTH_SCOPES: nullable(env.DISCORD_OAUTH_SCOPES),
    DISCORD_OAUTH_SUCCESS_REDIRECT_URI: nullable(env.DISCORD_OAUTH_SUCCESS_REDIRECT_URI),
    DISCORD_OAUTH_ERROR_REDIRECT_URI: nullable(env.DISCORD_OAUTH_ERROR_REDIRECT_URI),
    DISCORD_LOGIN_SUCCESS_REDIRECT_URI: nullable(env.DISCORD_LOGIN_SUCCESS_REDIRECT_URI),
    DISCORD_LOGIN_ERROR_REDIRECT_URI: nullable(env.DISCORD_LOGIN_ERROR_REDIRECT_URI),
    DISCORD_LOGIN_ALLOWED_REDIRECT_URIS: nullable(env.DISCORD_LOGIN_ALLOWED_REDIRECT_URIS),
    DISCORD_OAUTH_STATE_TTL_SECONDS: env.DISCORD_OAUTH_STATE_TTL_SECONDS,
    DISCORD_LOGIN_COMPLETION_TTL_SECONDS: env.DISCORD_LOGIN_COMPLETION_TTL_SECONDS,
    DISCORD_OAUTH_START_RATE_LIMIT_PER_MINUTE: env.DISCORD_OAUTH_START_RATE_LIMIT_PER_MINUTE,
    DISCORD_OAUTH_COMPLETE_RATE_LIMIT_PER_MINUTE: env.DISCORD_OAUTH_COMPLETE_RATE_LIMIT_PER_MINUTE,
    DISCORD_GUILD_ID: nullable(env.DISCORD_GUILD_ID),
    DISCORD_WELCOME_CHANNEL_ID: nullable(env.DISCORD_WELCOME_CHANNEL_ID),
    DISCORD_NICKNAME_CHANGE_CHANNEL_ID: nullable(env.DISCORD_NICKNAME_CHANGE_CHANNEL_ID),
    DISCORD_FAMILY_HISTORY_CHANNEL_ID: nullable(env.DISCORD_FAMILY_HISTORY_CHANNEL_ID),
    DISCORD_FAMILY_CHAT_CHANNEL_ID: nullable(env.DISCORD_FAMILY_CHAT_CHANNEL_ID),
    DISCORD_QUANT_NEWS_CHANNEL_ID: nullable(env.DISCORD_QUANT_NEWS_CHANNEL_ID),
    DISCORD_QUEST_INFO_CHANNEL_ID: nullable(env.DISCORD_QUEST_INFO_CHANNEL_ID),
    DISCORD_QUEST_ANNOUNCEMENTS_CHANNEL_ID: nullable(env.DISCORD_QUEST_ANNOUNCEMENTS_CHANNEL_ID),
    DISCORD_QUEST_PAYMENTS_CHANNEL_ID: nullable(env.DISCORD_QUEST_PAYMENTS_CHANNEL_ID),
    DISCORD_TOWER_GUARD_CHANNEL_ID: nullable(env.DISCORD_TOWER_GUARD_CHANNEL_ID),
    DISCORD_EVENTS_CHANNEL_ID: nullable(env.DISCORD_EVENTS_CHANNEL_ID),
    DISCORD_ADMIN_LOG_CHANNEL_ID: nullable(env.DISCORD_ADMIN_LOG_CHANNEL_ID),
    DISCORD_ACCOUNTING_CHANNEL_ID: nullable(env.DISCORD_ACCOUNTING_CHANNEL_ID),
    DISCORD_FAMILY_PHOTOS_CHANNEL_ID: nullable(env.DISCORD_FAMILY_PHOTOS_CHANNEL_ID),
    DISCORD_SYNC_PROTECTED_OWNER_MEMBER_ID: nullable(env.DISCORD_SYNC_PROTECTED_OWNER_MEMBER_ID),
    DISCORD_SYNC_PROTECTED_OWNER_USER_ID: nullable(env.DISCORD_SYNC_PROTECTED_OWNER_USER_ID),
    DISCORD_SYNC_REPORT_DIR: nullable(env.DISCORD_SYNC_REPORT_DIR),
    DISCORD_SYNC_MIN_HUMAN_MEMBERS: env.DISCORD_SYNC_MIN_HUMAN_MEMBERS,
    DISCORD_SYNC_PLAN_TTL_SECONDS: env.DISCORD_SYNC_PLAN_TTL_SECONDS,
    DISCORD_SYNC_DRY_RUN_RATE_LIMIT_PER_MINUTE: env.DISCORD_SYNC_DRY_RUN_RATE_LIMIT_PER_MINUTE,
    DISCORD_SYNC_APPLY_RATE_LIMIT_PER_HOUR: env.DISCORD_SYNC_APPLY_RATE_LIMIT_PER_HOUR,
    DISCORD_SYNC_REPORT_RATE_LIMIT_PER_MINUTE: env.DISCORD_SYNC_REPORT_RATE_LIMIT_PER_MINUTE,
    DISCORD_SYNC_AUTO_ENABLED: String(env.DISCORD_SYNC_AUTO_ENABLED),
    DISCORD_SYNC_AUTO_INTERVAL_SECONDS: env.DISCORD_SYNC_AUTO_INTERVAL_SECONDS,
    DISCORD_ORCHESTRATION_ENABLED: String(env.DISCORD_ORCHESTRATION_ENABLED),
    DISCORD_TOWER_SYNC_ENABLED: String(env.DISCORD_TOWER_SYNC_ENABLED),
    DISCORD_TOWER_SYNC_INTERVAL_SECONDS: env.DISCORD_TOWER_SYNC_INTERVAL_SECONDS,
    DISCORD_TOWER_SYNC_MESSAGE_LIMIT: env.DISCORD_TOWER_SYNC_MESSAGE_LIMIT,
    DISCORD_TOWER_SYNC_ACTOR_MEMBER_ID: nullable(env.DISCORD_TOWER_SYNC_ACTOR_MEMBER_ID),
    DISCORD_TOWER_CAPTER_ROLE_ID: nullable(env.DISCORD_TOWER_CAPTER_ROLE_ID),
    DISCORD_TOWER_KD_REMINDER_INTERVAL_SECONDS: env.DISCORD_TOWER_KD_REMINDER_INTERVAL_SECONDS,
  };
}

const LOOPBACK_DATABASE_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

/**
 * `import 'dotenv/config'` loads the developer's .env, whose DATABASE_URL points at a real database. Under
 * NODE_ENV=test (vitest sets it automatically) that must never be reachable: only a loopback server and a
 * database whose name contains "test" or "e2e" are accepted.
 */
export function assertSafeTestDatabase(nodeEnv: string, databaseUrl: string | undefined): void {
  if (nodeEnv !== 'test' || !databaseUrl?.trim()) return;
  let url: URL;
  try {
    url = new URL(databaseUrl);
  } catch {
    throw new Error('NODE_ENV=test refuses an invalid DATABASE_URL.');
  }
  if (!LOOPBACK_DATABASE_HOSTS.has(url.hostname)) {
    throw new Error('NODE_ENV=test refuses a DATABASE_URL whose host is not loopback.');
  }
  const databaseName = url.pathname.replace(/^\/+/u, '');
  if (!/(test|e2e)/iu.test(databaseName)) {
    throw new Error('NODE_ENV=test refuses a DATABASE_URL whose database name does not contain "test" or "e2e".');
  }
}

export function loadConfig(source: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = EnvSchema.safeParse(source);
  if (!parsed.success) {
    throw new Error(`Invalid environment configuration: ${parsed.error.issues.map((issue) => issue.path.join('.')).join(', ')}`);
  }

  const env = parsed.data;
  for (const key of secretKeys) {
    const rawValue = env[key];
    if (rawValue && rawValue.includes('\n')) {
      throw new Error(`Invalid secret format for ${key}: ${maskSensitiveValue(rawValue)}`);
    }
  }

  assertSafeTestDatabase(env.NODE_ENV, env.DATABASE_URL);

  return {
    nodeEnv: env.NODE_ENV,
    port: env.PORT,
    shutdownTimeoutMs: env.SHUTDOWN_TIMEOUT_MS,
    shutdownStepTimeoutMs: env.SHUTDOWN_STEP_TIMEOUT_MS,
    databaseUrl: nullable(env.DATABASE_URL),
    authSessionTtlHours: env.AUTH_SESSION_TTL_HOURS,
    authRememberMeTtlDays: env.AUTH_REMEMBER_ME_TTL_DAYS,
    bcryptCost: env.BCRYPT_COST,
    logLevel: env.LOG_LEVEL,
    logFormat: env.LOG_FORMAT ?? (env.NODE_ENV === 'production' ? 'json' : 'pretty'),
    trustProxy: env.TRUST_PROXY,
    e2eTestMode: env.E2E_TEST_MODE,
    e2eDatabaseName: env.E2E_DATABASE_NAME,
    frontendExtensionId: nullable(env.FRONTEND_EXTENSION_ID),
    frontendAllowedOrigins: csvList(env.FRONTEND_ALLOWED_ORIGINS),
    familyAssets: { storagePath: env.FAMILY_ASSET_STORAGE_PATH, maxBytes: env.FAMILY_ASSET_MAX_BYTES },
    discord: {
      clientId: nullable(env.DISCORD_CLIENT_ID),
      clientSecret: nullable(env.DISCORD_CLIENT_SECRET),
      botToken: nullable(env.DISCORD_BOT_TOKEN),
      trustedBotUserId: nullable(env.DISCORD_TRUSTED_BOT_USER_ID),
      trustedApplicationId: nullable(env.DISCORD_TRUSTED_APPLICATION_ID),
      trustedWebhookId: nullable(env.DISCORD_TRUSTED_WEBHOOK_ID),
      redirectUri: nullable(env.DISCORD_REDIRECT_URI),
      oauthRedirectUri: nullable(env.DISCORD_OAUTH_REDIRECT_URI) ?? nullable(env.DISCORD_REDIRECT_URI),
      oauthSuccessRedirectUri: nullable(env.DISCORD_OAUTH_SUCCESS_REDIRECT_URI),
      oauthErrorRedirectUri: nullable(env.DISCORD_OAUTH_ERROR_REDIRECT_URI),
      oauth: {
        scopes: csvList(env.DISCORD_OAUTH_SCOPES.replace(/\s+/gu, ',')),
        stateTtlSeconds: env.DISCORD_OAUTH_STATE_TTL_SECONDS,
        completionTtlSeconds: env.DISCORD_LOGIN_COMPLETION_TTL_SECONDS,
        loginSuccessRedirectUri: nullable(env.DISCORD_LOGIN_SUCCESS_REDIRECT_URI) ?? nullable(env.DISCORD_OAUTH_SUCCESS_REDIRECT_URI),
        loginErrorRedirectUri: nullable(env.DISCORD_LOGIN_ERROR_REDIRECT_URI) ?? nullable(env.DISCORD_OAUTH_ERROR_REDIRECT_URI),
        loginRedirectUris: loginRedirectUris(env),
        startRateLimitPerMinute: env.DISCORD_OAUTH_START_RATE_LIMIT_PER_MINUTE,
        completeRateLimitPerMinute: env.DISCORD_OAUTH_COMPLETE_RATE_LIMIT_PER_MINUTE,
      },
      guildId: nullable(env.DISCORD_GUILD_ID),
      sync: {
        protectedOwnerMemberId: nullable(env.DISCORD_SYNC_PROTECTED_OWNER_MEMBER_ID),
        protectedOwnerDiscordUserId: nullable(env.DISCORD_SYNC_PROTECTED_OWNER_USER_ID),
        reportDir: nullable(env.DISCORD_SYNC_REPORT_DIR),
        minHumanMembers: env.DISCORD_SYNC_MIN_HUMAN_MEMBERS,
        planTtlSeconds: env.DISCORD_SYNC_PLAN_TTL_SECONDS,
        dryRunRateLimitPerMinute: env.DISCORD_SYNC_DRY_RUN_RATE_LIMIT_PER_MINUTE,
        applyRateLimitPerHour: env.DISCORD_SYNC_APPLY_RATE_LIMIT_PER_HOUR,
        reportRateLimitPerMinute: env.DISCORD_SYNC_REPORT_RATE_LIMIT_PER_MINUTE,
        autoEnabled: env.DISCORD_SYNC_AUTO_ENABLED,
        autoIntervalSeconds: env.DISCORD_SYNC_AUTO_INTERVAL_SECONDS,
      },
      orchestration: {
        enabled: env.DISCORD_ORCHESTRATION_ENABLED,
      },
      towerSync: {
        enabled: env.DISCORD_TOWER_SYNC_ENABLED,
        intervalSeconds: env.DISCORD_TOWER_SYNC_INTERVAL_SECONDS,
        messageLimit: env.DISCORD_TOWER_SYNC_MESSAGE_LIMIT,
        actorMemberId: nullable(env.DISCORD_TOWER_SYNC_ACTOR_MEMBER_ID),
        capterRoleId: nullable(env.DISCORD_TOWER_CAPTER_ROLE_ID),
        kdReminderIntervalSeconds: env.DISCORD_TOWER_KD_REMINDER_INTERVAL_SECONDS,
      },
      channels: {
        welcome: nullable(env.DISCORD_WELCOME_CHANNEL_ID),
        nicknameChange: nullable(env.DISCORD_NICKNAME_CHANGE_CHANNEL_ID),
        familyHistory: nullable(env.DISCORD_FAMILY_HISTORY_CHANNEL_ID),
        familyChat: nullable(env.DISCORD_FAMILY_CHAT_CHANNEL_ID),
        quantNews: nullable(env.DISCORD_QUANT_NEWS_CHANNEL_ID),
        questInfo: nullable(env.DISCORD_QUEST_INFO_CHANNEL_ID),
        questAnnouncements: nullable(env.DISCORD_QUEST_ANNOUNCEMENTS_CHANNEL_ID),
        questPayments: nullable(env.DISCORD_QUEST_PAYMENTS_CHANNEL_ID),
        towerGuard: nullable(env.DISCORD_TOWER_GUARD_CHANNEL_ID),
        events: nullable(env.DISCORD_EVENTS_CHANNEL_ID),
        adminLog: nullable(env.DISCORD_ADMIN_LOG_CHANNEL_ID),
        accounting: nullable(env.DISCORD_ACCOUNTING_CHANNEL_ID),
        familyPhotos: nullable(env.DISCORD_FAMILY_PHOTOS_CHANNEL_ID),
      },
    },
  };
}

export function requireDatabaseUrl(config: AppConfig): string {
  if (!config.databaseUrl) {
    throw new Error('DATABASE_URL is required');
  }
  return config.databaseUrl;
}

function csvList(value: string): string[] {
  return value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

export function validateProductionConfig(config: AppConfig): string[] {
  if (config.nodeEnv !== 'production') return [];
  const missing: string[] = [];
  if (!config.databaseUrl) missing.push('DATABASE_URL');
  if (config.e2eTestMode) missing.push('E2E_TEST_MODE must be false in production');
  if (!config.frontendExtensionId && config.frontendAllowedOrigins.length === 0) missing.push('FRONTEND_EXTENSION_ID or FRONTEND_ALLOWED_ORIGINS');
  if (!config.discord.sync.protectedOwnerMemberId) missing.push('DISCORD_SYNC_PROTECTED_OWNER_MEMBER_ID');
  if (!config.discord.sync.protectedOwnerDiscordUserId) missing.push('DISCORD_SYNC_PROTECTED_OWNER_USER_ID');
  missing.push(...getMissingDiscordConfig(config));
  missing.push(...getMissingDiscordOAuthLoginConfig(config));
  return [...new Set(missing)];
}

export function getMissingDiscordConfig(config: AppConfig): string[] {
  const missing: string[] = [];
  if (!config.discord.clientId) missing.push('DISCORD_CLIENT_ID');
  if (!config.discord.clientSecret) missing.push('DISCORD_CLIENT_SECRET');
  if (!config.discord.botToken) missing.push('DISCORD_BOT_TOKEN');
  if (!config.discord.redirectUri) missing.push('DISCORD_REDIRECT_URI');
  if (!config.discord.guildId) missing.push('DISCORD_GUILD_ID');
  return missing;
}

export function isDiscordConfigComplete(config: AppConfig): boolean {
  return getMissingDiscordConfig(config).length === 0;
}

export function getMissingDiscordOAuthConfig(config: AppConfig): string[] {
  const missing: string[] = [];
  if (!config.discord.clientId) missing.push('DISCORD_CLIENT_ID');
  if (!config.discord.clientSecret) missing.push('DISCORD_CLIENT_SECRET');
  if (!config.discord.oauthRedirectUri) missing.push('DISCORD_OAUTH_REDIRECT_URI');
  if (!config.discord.guildId) missing.push('DISCORD_GUILD_ID');
  return missing;
}

export function isDiscordOAuthConfigComplete(config: AppConfig): boolean {
  return getMissingDiscordOAuthConfig(config).length === 0;
}

export function getMissingDiscordOAuthLoginConfig(config: AppConfig): string[] {
  const missing = getMissingDiscordOAuthConfig(config);
  if (config.discord.oauth.scopes.length === 0) missing.push('DISCORD_OAUTH_SCOPES');
  if (config.discord.oauth.loginRedirectUris.length === 0) missing.push('DISCORD_LOGIN_ALLOWED_REDIRECT_URIS or DISCORD_LOGIN_SUCCESS_REDIRECT_URI');
  return missing;
}

export function configuredChannelNames(config: AppConfig): string[] {
  return Object.entries(config.discord.channels)
    .filter(([, channelId]) => Boolean(channelId))
    .map(([name]) => name);
}

export const configuredChannelPurposes = configuredChannelNames;

function loginRedirectUris(env: AppEnv): string[] {
  return [
    ...csvList(env.DISCORD_LOGIN_ALLOWED_REDIRECT_URIS),
    nullable(env.DISCORD_LOGIN_SUCCESS_REDIRECT_URI),
    nullable(env.DISCORD_OAUTH_SUCCESS_REDIRECT_URI),
  ].filter((value, index, values): value is string => Boolean(value) && values.indexOf(value) === index);
}

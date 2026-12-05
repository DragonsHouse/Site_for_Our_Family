import type { AppConfig } from '../config/env.js';

export type TestConfigOverrides = Partial<Omit<AppConfig, 'discord'>> & {
  discord?: Partial<Omit<AppConfig['discord'], 'channels' | 'sync' | 'oauth' | 'towerSync'>> & {
    channels?: Partial<AppConfig['discord']['channels']>;
    sync?: Partial<AppConfig['discord']['sync']>;
    oauth?: Partial<AppConfig['discord']['oauth']>;
    towerSync?: Partial<AppConfig['discord']['towerSync']>;
  };
};

export function createTestConfig(overrides: TestConfigOverrides = {}): AppConfig {
  return {
    nodeEnv: overrides.nodeEnv ?? 'test',
    port: overrides.port ?? 8787,
    shutdownTimeoutMs: overrides.shutdownTimeoutMs ?? 15_000,
    shutdownStepTimeoutMs: overrides.shutdownStepTimeoutMs ?? 5_000,
    databaseUrl: overrides.databaseUrl ?? null,
    authSessionTtlHours: overrides.authSessionTtlHours ?? 10,
    authRememberMeTtlDays: overrides.authRememberMeTtlDays ?? 30,
    bcryptCost: overrides.bcryptCost ?? 10,
    logLevel: overrides.logLevel ?? 'silent',
    logFormat: overrides.logFormat ?? 'pretty',
    trustProxy: overrides.trustProxy ?? false,
    e2eTestMode: overrides.e2eTestMode ?? false,
    e2eDatabaseName: overrides.e2eDatabaseName ?? 'dragon_house_e2e',
    frontendExtensionId: overrides.frontendExtensionId ?? null,
    frontendAllowedOrigins: overrides.frontendAllowedOrigins ?? [],
    familyAssets: overrides.familyAssets ?? { storagePath: './data/family-assets-test', maxBytes: 10 * 1024 * 1024 },
    discord: {
      clientId: overrides.discord?.clientId ?? null,
      clientSecret: overrides.discord?.clientSecret ?? null,
      botToken: overrides.discord?.botToken ?? null,
      trustedBotUserId: overrides.discord?.trustedBotUserId ?? null,
      trustedApplicationId: overrides.discord?.trustedApplicationId ?? null,
      trustedWebhookId: overrides.discord?.trustedWebhookId ?? null,
      redirectUri: overrides.discord?.redirectUri ?? null,
      oauthRedirectUri: overrides.discord?.oauthRedirectUri ?? overrides.discord?.redirectUri ?? null,
      oauthSuccessRedirectUri: overrides.discord?.oauthSuccessRedirectUri ?? null,
      oauthErrorRedirectUri: overrides.discord?.oauthErrorRedirectUri ?? null,
      oauth: {
        scopes: overrides.discord?.oauth?.scopes ?? ['identify'],
        stateTtlSeconds: overrides.discord?.oauth?.stateTtlSeconds ?? 600,
        completionTtlSeconds: overrides.discord?.oauth?.completionTtlSeconds ?? 120,
        loginSuccessRedirectUri: overrides.discord?.oauth?.loginSuccessRedirectUri ?? null,
        loginErrorRedirectUri: overrides.discord?.oauth?.loginErrorRedirectUri ?? null,
        loginRedirectUris: overrides.discord?.oauth?.loginRedirectUris ?? ['https://extension.example/login-complete'],
        startRateLimitPerMinute: overrides.discord?.oauth?.startRateLimitPerMinute ?? 1000,
        completeRateLimitPerMinute: overrides.discord?.oauth?.completeRateLimitPerMinute ?? 1000,
      },
      guildId: overrides.discord?.guildId ?? null,
      sync: {
        protectedOwnerMemberId: overrides.discord?.sync?.protectedOwnerMemberId ?? null,
        protectedOwnerDiscordUserId: overrides.discord?.sync?.protectedOwnerDiscordUserId ?? null,
        reportDir: overrides.discord?.sync?.reportDir ?? null,
        minHumanMembers: overrides.discord?.sync?.minHumanMembers ?? 1,
        planTtlSeconds: overrides.discord?.sync?.planTtlSeconds ?? 300,
        dryRunRateLimitPerMinute: overrides.discord?.sync?.dryRunRateLimitPerMinute ?? 1000,
        applyRateLimitPerHour: overrides.discord?.sync?.applyRateLimitPerHour ?? 1000,
        reportRateLimitPerMinute: overrides.discord?.sync?.reportRateLimitPerMinute ?? 1000,
        autoEnabled: overrides.discord?.sync?.autoEnabled ?? false,
        autoIntervalSeconds: overrides.discord?.sync?.autoIntervalSeconds ?? 300,
      },
      orchestration: {
        enabled: overrides.discord?.orchestration?.enabled ?? false,
      },
      towerSync: {
        enabled: overrides.discord?.towerSync?.enabled ?? false,
        intervalSeconds: overrides.discord?.towerSync?.intervalSeconds ?? 60,
        messageLimit: overrides.discord?.towerSync?.messageLimit ?? 100,
        actorMemberId: overrides.discord?.towerSync?.actorMemberId ?? null,
        capterRoleId: overrides.discord?.towerSync?.capterRoleId ?? null,
        kdReminderIntervalSeconds: overrides.discord?.towerSync?.kdReminderIntervalSeconds ?? 3600,
      },
      channels: {
        welcome: overrides.discord?.channels?.welcome ?? null,
        nicknameChange: overrides.discord?.channels?.nicknameChange ?? null,
        familyHistory: overrides.discord?.channels?.familyHistory ?? null,
        familyChat: overrides.discord?.channels?.familyChat ?? null,
        quantNews: overrides.discord?.channels?.quantNews ?? null,
        questInfo: overrides.discord?.channels?.questInfo ?? null,
        questAnnouncements: overrides.discord?.channels?.questAnnouncements ?? null,
        questPayments: overrides.discord?.channels?.questPayments ?? null,
        towerGuard: overrides.discord?.channels?.towerGuard ?? null,
        events: overrides.discord?.channels?.events ?? null,
        adminLog: overrides.discord?.channels?.adminLog ?? null,
        accounting: overrides.discord?.channels?.accounting ?? null,
        familyPhotos: overrides.discord?.channels?.familyPhotos ?? null,
      },
    },
  };
}

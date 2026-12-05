import { describe, expect, it, vi } from 'vitest';
import { createTestConfig } from '../test/test-config.js';
import { createLogger } from '../logging/logger.js';
import { DiscordTowerGuardAutoSyncService } from './tower-guard-auto-sync-service.js';
import type { TowerKdReminderCandidate } from '../tower-defense/tower-defense-models.js';

/** S1: КД reminders must also be evaluated when the Discord snapshot is empty or degraded (source-independent). */
const now = new Date('2026-08-12T16:00:00.000Z');
const candidate: TowerKdReminderCandidate = {
  towerId: 'hub-tower',
  towerName: 'Tower Hub',
  towerCode: 'HUB-1',
  reason: 'stale',
  missingConditionKey: 'hub-tower:stale:2026-08-12T15:00:00.000Z',
};

function build(options: { signals?: unknown[]; candidates?: TowerKdReminderCandidate[]; syncEnabled?: boolean } = {}) {
  const config = createTestConfig({
    discord: {
      botToken: 'bot-token',
      guildId: 'guild-id',
      channels: { towerGuard: 'tower-channel' },
      towerSync: { enabled: options.syncEnabled ?? true, intervalSeconds: 60, messageLimit: 100, actorMemberId: 'actor', kdReminderIntervalSeconds: 3600, capterRoleId: 'role-1' },
    },
  });
  const discord = {
    fetchTowerGuardMessages: vi.fn(async () => options.signals ?? []),
    sendMessage: vi.fn(async () => undefined),
  };
  const towers = {
    reconcileExternalTowerGuardSignals: vi.fn(async () => ({ state: 'applied', processedCount: 0, closedStaleCount: 0, kdReminderCandidates: [], warnings: [] })),
    listKdReminderCandidates: vi.fn(async () => options.candidates ?? [candidate]),
    recordTowerKdReminderDelivery: vi.fn(async () => undefined),
  };
  const service = new DiscordTowerGuardAutoSyncService(
    config,
    discord as never,
    towers as never,
    createLogger(createTestConfig()),
  );
  return { service, discord, towers };
}

describe('DiscordTowerGuardAutoSyncService stays off unless Tower Guard sync is enabled', () => {
  it('does not read Discord, evaluate reminders or send anything when the sync flag is off', async () => {
    const { service, discord, towers } = build({ signals: [], syncEnabled: false });

    await service.runOnce(now);

    expect(discord.fetchTowerGuardMessages).not.toHaveBeenCalled();
    expect(towers.listKdReminderCandidates).not.toHaveBeenCalled();
    expect(towers.reconcileExternalTowerGuardSignals).not.toHaveBeenCalled();
    expect(discord.sendMessage).not.toHaveBeenCalled();
  });

  it('does not schedule a timer when the sync flag is off', () => {
    vi.useFakeTimers();
    try {
      const { service, discord } = build({ signals: [], syncEnabled: false });

      service.start();

      expect(vi.getTimerCount()).toBe(0);
      expect(discord.fetchTowerGuardMessages).not.toHaveBeenCalled();
      service.stop();
    } finally {
      vi.useRealTimers();
    }
  });

  it('is off by default in the loaded configuration', async () => {
    const { loadConfig } = await import('../config/env.js');

    const config = loadConfig({ NODE_ENV: 'test' });

    expect(config.discord.towerSync.enabled).toBe(false);
    expect(config.discord.orchestration.enabled).toBe(false);
  });
});

describe('DiscordTowerGuardAutoSyncService reminders without a usable snapshot', () => {
  it('still evaluates and delivers КД reminders when the snapshot is empty', async () => {
    const { service, discord, towers } = build({ signals: [] });

    await service.runOnce(now);

    expect(towers.reconcileExternalTowerGuardSignals).not.toHaveBeenCalled();
    expect(towers.listKdReminderCandidates).toHaveBeenCalledWith(now, 3600);
    expect(discord.sendMessage).toHaveBeenCalledTimes(1);
    expect(towers.recordTowerKdReminderDelivery).toHaveBeenCalledWith(expect.objectContaining({ towerId: 'hub-tower', result: 'sent', reason: 'stale_kd' }), now);
  });

  it('does nothing when there is nothing to remind about', async () => {
    const { service, discord, towers } = build({ signals: [], candidates: [] });

    await service.runOnce(now);

    expect(discord.sendMessage).not.toHaveBeenCalled();
    expect(towers.recordTowerKdReminderDelivery).not.toHaveBeenCalled();
  });

  it('uses only the reconcile result (no second evaluation) when a snapshot was applied', async () => {
    const { service, towers } = build({
      signals: [{ externalId: 'm1', channelId: 'tower-channel', authorId: 'bot', authorName: 'Bot', messageCreatedAt: now.toISOString(), messageEditedAt: null, towerNumber: 1, towerCode: 'NO-1', towerName: 'Tower 1', protectionDown: false, cooldownNeedsUpdate: false, cooldownAt: null, statusText: 's', rawText: 'r' }],
    });

    await service.runOnce(now);

    expect(towers.reconcileExternalTowerGuardSignals).toHaveBeenCalledTimes(1);
    expect(towers.listKdReminderCandidates).not.toHaveBeenCalled();
  });
});

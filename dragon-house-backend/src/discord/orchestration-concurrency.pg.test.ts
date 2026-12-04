import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { InMemoryDiscordAccountLinkRepository } from './account-link-repository.js';
import { DiscordIdentityResolver } from './identity-resolver.js';
import { PgDiscordOrchestrationRepository } from './orchestration-repository.js';
import { DiscordOrchestrationService } from './orchestration-service.js';
import type { SaveDiscordActionInput } from './orchestration-models.js';
import { applyPendingMigrations } from '../db/migrations.js';
import { MemoryFamilyMemberRepository } from '../members/member-repository.js';
import type { FamilyQuestService } from '../quests/quest-service.js';
import { createTestConfig } from '../test/test-config.js';
import type { FamilyMember } from '../types.js';

/**
 * Real-PostgreSQL proofs for the atomic Discord action claim (Safety Patch B1).
 * Enabled only when DRAGON_HOUSE_TEST_DATABASE_URL points at a database whose name contains "e2e" or "test".
 */
const testDatabaseUrl = process.env.DRAGON_HOUSE_TEST_DATABASE_URL;
const describePg = testDatabaseUrl ? describe : describe.skip;

const memberId = 'member-claim-1';
const discordUserId = 'discord-claim-1';
const guildId = 'guild-claim-1';
const channelId = 'quest-channel-claim';
const questId = '00000000-0000-4000-8000-000000000001';

describePg('Discord action claim on real PostgreSQL', () => {
  let pool: pg.Pool;
  let repository: PgDiscordOrchestrationRepository;
  const runId = `claim-${randomUUID()}`;

  beforeAll(async () => {
    pool = new pg.Pool({ connectionString: testDatabaseUrl, max: 30 });
    const { rows } = await pool.query<{ current_database: string }>('select current_database()');
    const name = rows[0]?.current_database ?? '';
    if (!/e2e|test/u.test(name)) {
      await pool.end();
      throw new Error(`Refusing to run destructive-capable tests against database "${name}".`);
    }
    await applyPendingMigrations(pool);
    // discord_orchestration_actions.family_member_id references family_members, so a real row is required.
    await pool.query(
      `insert into family_members (id, nickname, static_id, role, rank, permissions)
       values ($1, $2, $3, 'member', 4, '[]'::jsonb)
       on conflict (id) do nothing`,
      [memberId, `claim-tester-${runId}`, `static-${runId}`],
    );
    repository = new PgDiscordOrchestrationRepository(pool);
  });

  afterAll(async () => {
    await pool.query('delete from discord_orchestration_actions where idempotency_key like $1', [`${runId}%`]);
    await pool.query('delete from family_members where id = $1', [memberId]);
    await pool.end();
  });

  async function rowsFor(key: string) {
    const result = await pool.query<{ status: string; error_code: string | null }>(
      'select status, error_code from discord_orchestration_actions where idempotency_key = $1',
      [key],
    );
    return result.rows;
  }

  it('lets exactly one of many simultaneous claims on the same key win', async () => {
    const key = `${runId}-same-key`;
    const results = await Promise.all(Array.from({ length: 25 }, () => repository.claimAction(claimInput(key))));

    expect(results.filter(Boolean)).toHaveLength(1);
    expect(results.filter((won) => !won)).toHaveLength(24);
    expect(await rowsFor(key)).toHaveLength(1);
  });

  it('negative control: the pre-B1 check-then-save pattern admits several winners under the same load', async () => {
    const key = `${runId}-naive-control`;
    // Counts callers that believe they own the action: they saw no existing row before any insert landed.
    const naiveClaim = async () => {
      const existing = await repository.findActionByIdempotencyKey(key);
      if (existing) return false;
      await new Promise((resolve) => setTimeout(resolve, 15));
      await repository.saveAction(claimInput(key)).catch(() => undefined);
      return true;
    };

    const results = await Promise.all(Array.from({ length: 25 }, () => naiveClaim()));

    expect(results.filter(Boolean).length).toBeGreaterThan(1);
  });

  it('lets independent keys all win concurrently', async () => {
    const keys = Array.from({ length: 15 }, (_, index) => `${runId}-distinct-${index}`);
    const results = await Promise.all(keys.map((key) => repository.claimAction(claimInput(key))));

    expect(results.every(Boolean)).toBe(true);
  });

  it('runs the action handler once when the same interaction is delivered many times at once', async () => {
    const key = `${runId}-service-race`;
    const { service, joinQuest } = buildService(repository, { handlerDelayMs: 80 });

    const responses = await Promise.all(
      Array.from({ length: 20 }, () => service.handleInteraction(interaction(key))),
    );

    expect(joinQuest).toHaveBeenCalledTimes(1);
    expect(responses.filter((response) => response.ok && !response.content.includes('вже'))).toHaveLength(1);
    const codes = responses.filter((response) => !response.ok).map((response) => response.code);
    expect(codes.every((code) => code === 'DISCORD_ACTION_IN_PROGRESS' || code === 'DISCORD_ACTION_ALREADY_ATTEMPTED')).toBe(true);
    const rows = await rowsFor(key);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.status).toBe('succeeded');
  });

  it('answers a retry of a succeeded interaction without running the handler again', async () => {
    const key = `${runId}-retry-succeeded`;
    const { service, joinQuest } = buildService(repository);

    const first = await service.handleInteraction(interaction(key));
    const second = await service.handleInteraction(interaction(key));

    expect(first).toMatchObject({ ok: true });
    expect(second.ok).toBe(true);
    expect(joinQuest).toHaveBeenCalledTimes(1);
  });

  it('does not re-run a failed interaction and tells the user to start a new one', async () => {
    const key = `${runId}-retry-failed`;
    const { service, joinQuest } = buildService(repository, { failHandler: true });

    const first = await service.handleInteraction(interaction(key));
    const second = await service.handleInteraction(interaction(key));

    expect(first.ok).toBe(false);
    expect(second.ok).toBe(false);
    expect(second.code).toBe('DISCORD_ACTION_ALREADY_ATTEMPTED');
    expect(joinQuest).toHaveBeenCalledTimes(1);
    expect((await rowsFor(key))[0]?.status).toBe('failed');
  });

  it('keeps an orphaned "received" claim blocked (documents the unresolved-interaction behaviour)', async () => {
    const key = `${runId}-orphan-received`;
    // Simulates a process that died after claiming but before recording an outcome.
    await repository.claimAction(claimInput(key));
    const { service, joinQuest } = buildService(repository);

    const response = await service.handleInteraction(interaction(key));

    expect(response.ok).toBe(false);
    expect(response.code).toBe('DISCORD_ACTION_IN_PROGRESS');
    expect(joinQuest).not.toHaveBeenCalled();
    expect((await rowsFor(key))[0]?.status).toBe('received');
  });

  it('treats both unique keys (idempotency_key and interaction_id) as one claim', async () => {
    const key = `${runId}-dual-a`;

    expect(await repository.claimAction(claimInput(key))).toBe(true);
    expect(await repository.claimAction({ ...claimInput(key), interactionId: `${key}-other-interaction` })).toBe(false);
    expect(await repository.claimAction({ ...claimInput(`${key}-other-key`), interactionId: key })).toBe(false);

    expect(await rowsFor(`${key}-other-key`)).toHaveLength(0);
    expect(await rowsFor(key)).toHaveLength(1);
  });

  it('lets exactly one win when parallel claims share an interaction id but use different keys', async () => {
    const interactionId = `${runId}-shared-interaction`;

    const results = await Promise.all(
      Array.from({ length: 20 }, (_, index) => repository.claimAction({ ...claimInput(`${interactionId}-key-${index}`), interactionId })),
    );

    expect(results.filter(Boolean)).toHaveLength(1);
    const rows = await pool.query('select 1 from discord_orchestration_actions where interaction_id = $1', [interactionId]);
    expect(rows.rows).toHaveLength(1);
  });

  it('answers gracefully when the interaction was already claimed under another key', async () => {
    const interactionId = `${runId}-svc-interaction`;
    await repository.claimAction({ ...claimInput(`${interactionId}-first`), interactionId });
    const { service, joinQuest } = buildService(repository);

    const response = await service.handleInteraction({ ...interaction(interactionId), idempotencyKey: `${interactionId}-second` });

    expect(response.ok).toBe(false);
    expect(response.code).toBe('DISCORD_ACTION_ALREADY_ATTEMPTED');
    expect(joinQuest).not.toHaveBeenCalled();
  });
});

function claimInput(key: string): SaveDiscordActionInput {
  return {
    interactionId: key,
    idempotencyKey: key,
    guildId,
    channelId,
    messageId: 'message-1',
    discordUserId,
    action: 'join',
    sourceModule: 'family_quests',
    sourceId: questId,
    status: 'received',
    metadata: {},
  };
}

function interaction(key: string) {
  return {
    interactionId: key,
    guildId,
    channelId,
    discordUserId,
    customId: `dh:q:join:${questId}`,
  };
}

function buildService(
  repository: PgDiscordOrchestrationRepository,
  options: { handlerDelayMs?: number; failHandler?: boolean } = {},
) {
  const config = createTestConfig({
    discord: {
      guildId,
      orchestration: { enabled: true },
      channels: { questAnnouncements: channelId, towerGuard: channelId, events: channelId },
    },
  });
  const links = new InMemoryDiscordAccountLinkRepository();
  const ready = links.save({
    familyMemberId: memberId,
    discordUserId,
    discordUsername: 'dragon',
    guildMemberVerified: true,
    linkedAt: '2026-08-13T10:00:00.000Z',
    updatedAt: '2026-08-13T10:00:00.000Z',
  });
  const joinQuest = vi.fn(async () => {
    if (options.handlerDelayMs) await new Promise((resolve) => setTimeout(resolve, options.handlerDelayMs));
    if (options.failHandler) throw new Error('handler failed');
    return { role: 'participant' };
  });
  const questService = {
    joinQuest,
    getQuest: vi.fn(async (id: string) => ({
      id,
      title: 'Quest',
      description: 'Quest details',
      status: 'active',
      startsAt: '2026-08-13T10:00:00.000Z',
      participants: [],
      helpers: [],
      totalReward: 700000,
      memberRewardPool: 700000,
      familyReward: 0,
      requiredItems: null,
      paidAt: null,
      payouts: [],
    })),
  };
  const members = new MemoryFamilyMemberRepository([member()]);
  const service = new DiscordOrchestrationService(
    config,
    new DiscordIdentityResolver(links, members),
    repository,
    null,
    questService as unknown as FamilyQuestService,
    null,
    null,
  );
  // The in-memory link must exist before the first interaction is handled.
  const originalHandle = service.handleInteraction.bind(service);
  service.handleInteraction = async (...args) => {
    await ready;
    return originalHandle(...args);
  };
  return { service, joinQuest };
}

function member(): FamilyMember {
  return {
    id: memberId,
    nickname: 'Claim Tester',
    staticId: '456',
    role: 'member',
    rank: 4,
    status: 'active',
    avatarAssetId: null,
    notes: null,
    joinedAt: null,
    permissions: [],
    permissionsOverride: [],
    permissionsDiscord: [],
    permissionsDenied: [],
    onboardingMetadata: {},
    profileMetadata: {},
    deletedAt: null,
    version: 1,
    createdByFamilyMemberId: null,
    updatedByFamilyMemberId: null,
    createdAt: '2026-08-13T10:00:00.000Z',
    updatedAt: '2026-08-13T10:00:00.000Z',
  };
}

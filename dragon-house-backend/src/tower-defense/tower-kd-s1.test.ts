import { describe, expect, it } from 'vitest';
import type { FamilyAuthContext } from '../types.js';
import type { TowerDefenseRecord, TowerGuardImportSignal, TowerRecord } from './tower-defense-models.js';
import { MemoryTowerDefenseRepository } from './tower-defense-repository.js';
import { TowerDefenseService } from './tower-defense-service.js';

/**
 * S1 / M1 (fix-tower-episodes-and-kd): the status of a tower's cooldown (КД) is derived from the real end time,
 * reminders do not depend on who entered the КД, and none of this touches ownership or defense episodes.
 */
const ownerAuth: FamilyAuthContext = { familyMemberId: 'owner-id', role: 'owner', rank: 10, status: 'active', permissions: [] };
const T0 = '2026-08-12T10:00:00.000Z';
const END = '2026-08-12T15:00:00.000Z';
const HOUR = 3600;

function at(iso: string): Date {
  return new Date(iso);
}

function tower(id: string, overrides: Partial<TowerRecord> = {}): TowerRecord {
  return {
    id,
    towerCode: `T-${id}`,
    name: `Tower ${id}`,
    locationLabel: 'Gate',
    mapMetadata: {},
    imageAssetId: null,
    iconAssetId: null,
    isActive: true,
    externalSource: null,
    externalId: null,
    metadata: {},
    createdAt: T0,
    updatedAt: T0,
    ...overrides,
  };
}

function serviceWith(towers: TowerRecord[], defenses: TowerDefenseRecord[] = []) {
  return new TowerDefenseService(new MemoryTowerDefenseRepository(towers, defenses, ['owner-id'], []));
}

async function setHubCooldown(service: TowerDefenseService, towerId: string, cooldownAt: string | null, now: string) {
  const current = (await service.listTowers(ownerAuth, at(now))).items.find((item) => item.id === towerId);
  return service.updateTowerCooldown(
    towerId,
    cooldownAt ? { cooldownAt, expectedUpdatedAt: current?.cooldownState?.updatedAt ?? null } : { clear: true, expectedUpdatedAt: current?.cooldownState?.updatedAt ?? null },
    ownerAuth,
    at(now),
  );
}

function signal(towerNumber: number, overrides: Partial<TowerGuardImportSignal> = {}): TowerGuardImportSignal {
  return {
    externalId: `message-${towerNumber}`,
    channelId: 'tower-channel',
    authorId: 'trusted-bot',
    authorName: 'Bot',
    messageCreatedAt: T0,
    messageEditedAt: null,
    towerNumber,
    towerCode: `NO-${towerNumber}`,
    towerName: `Tower ${towerNumber}`,
    protectionDown: false,
    cooldownNeedsUpdate: false,
    cooldownAt: null,
    statusText: 'card',
    ...overrides,
  };
}

describe('M1: effective cooldown status', () => {
  it('shows a Hub cooldown as current until its end time and as stale after it, with no further edit', async () => {
    const service = serviceWith([tower('a')]);
    await setHubCooldown(service, 'a', END, T0);

    const states = await Promise.all(
      ['2026-08-12T14:59:59.000Z', END, '2026-08-13T09:00:00.000Z'].map(async (time) =>
        (await service.listTowers(ownerAuth, at(time))).items[0]?.cooldownState?.cooldownStatus,
      ),
    );

    expect(states).toEqual(['current', 'stale', 'stale']);
  });

  it('does not change the stored record when it only reads', async () => {
    const service = serviceWith([tower('a')]);
    await setHubCooldown(service, 'a', END, T0);
    const before = JSON.stringify((await service.listTowers(ownerAuth, at(T0))).items);

    await service.listTowers(ownerAuth, at('2026-08-14T00:00:00.000Z'));
    const after = JSON.stringify((await service.listTowers(ownerAuth, at(T0))).items);

    expect(after).toBe(before);
  });

  it('reports the updated tower with the effective status too', async () => {
    const service = serviceWith([tower('a')]);

    const updated = await setHubCooldown(service, 'a', '2026-08-12T09:00:00.000Z', T0); // already in the past

    expect(updated.cooldownState?.cooldownStatus).toBe('stale');
  });

  it('keeps a Discord card that asks for an update as missing even when a future time is stored', async () => {
    const service = serviceWith([tower('a')]);
    await service.reconcileExternalTowerGuardSignals([signal(7, { cooldownNeedsUpdate: true, cooldownAt: END })], {
      systemActorFamilyMemberId: 'owner-id',
      confidence: 'complete',
    }, at(T0));

    const listed = (await service.listTowers(ownerAuth, at(T0))).items.find((item) => item.towerCode === 'NO-7');

    expect(listed?.cooldownState?.cooldownStatus).toBe('missing');
  });
});

describe('M1: reminders do not depend on the source of the КД', () => {
  it('produces exactly one candidate for an expired Hub cooldown and then respects the interval', async () => {
    const service = serviceWith([tower('a')]);
    await setHubCooldown(service, 'a', END, T0);

    expect(await service.listKdReminderCandidates(at('2026-08-12T14:00:00.000Z'), HOUR)).toEqual([]);
    const first = await service.listKdReminderCandidates(at(END), HOUR);
    expect(first).toHaveLength(1);
    expect(first[0]).toMatchObject({ towerId: 'a', reason: 'stale' });

    await service.recordTowerKdReminderDelivery({ towerId: 'a', result: 'sent', reason: 'stale_kd' }, at(END));
    expect(await service.listKdReminderCandidates(at('2026-08-12T15:30:00.000Z'), HOUR)).toEqual([]);
    expect(await service.listKdReminderCandidates(at('2026-08-12T15:59:59.000Z'), HOUR)).toEqual([]);
    expect(await service.listKdReminderCandidates(at('2026-08-12T16:00:00.000Z'), HOUR)).toHaveLength(1);
  });

  it('repeated evaluation inside the interval never adds candidates', async () => {
    const service = serviceWith([tower('a')]);
    await setHubCooldown(service, 'a', END, T0);

    const runs = await Promise.all(Array.from({ length: 10 }, () => service.listKdReminderCandidates(at(END), HOUR)));

    expect(runs.map((candidates) => candidates.length)).toEqual(Array.from({ length: 10 }, () => 1));
  });

  it('resets after a new КД is entered: it expires again and reminds at once even inside the old interval', async () => {
    const service = serviceWith([tower('a')]);
    await setHubCooldown(service, 'a', END, T0);
    await service.recordTowerKdReminderDelivery({ towerId: 'a', result: 'sent', reason: 'stale_kd' }, at('2026-08-12T15:01:00.000Z'));

    await setHubCooldown(service, 'a', '2026-08-12T16:00:00.000Z', '2026-08-12T15:30:00.000Z');

    expect(await service.listKdReminderCandidates(at('2026-08-12T15:59:00.000Z'), 3 * HOUR)).toEqual([]);
    expect(await service.listKdReminderCandidates(at('2026-08-12T16:00:00.000Z'), 3 * HOUR)).toHaveLength(1);
  });

  it('reminds for a cleared Hub cooldown as "missing"', async () => {
    const service = serviceWith([tower('a')]);
    await setHubCooldown(service, 'a', END, T0);
    await setHubCooldown(service, 'a', null, '2026-08-12T11:00:00.000Z');

    const candidates = await service.listKdReminderCandidates(at('2026-08-12T11:00:01.000Z'), HOUR);

    expect(candidates).toEqual([expect.objectContaining({ towerId: 'a', reason: 'missing' })]);
  });

  it('skips inactive towers and towers that have no cooldown record at all (unchanged behaviour)', async () => {
    const service = serviceWith([tower('inactive', { isActive: false }), tower('untouched'), tower('a')]);
    await setHubCooldown(service, 'inactive', END, T0);
    await setHubCooldown(service, 'a', END, T0);

    const candidates = await service.listKdReminderCandidates(at('2026-08-13T00:00:00.000Z'), HOUR);

    expect(candidates.map((candidate) => candidate.towerId)).toEqual(['a']);
  });

  it('covers a Hub tower even when the Discord sync only carries another tower', async () => {
    const service = serviceWith([tower('hub-tower')]);
    await setHubCooldown(service, 'hub-tower', END, T0);

    const result = await service.reconcileExternalTowerGuardSignals([signal(9, { cooldownAt: '2026-08-13T12:00:00.000Z' })], {
      systemActorFamilyMemberId: 'owner-id',
      confidence: 'complete',
      kdReminderIntervalSeconds: HOUR,
    }, at('2026-08-12T16:00:00.000Z'));

    expect(result.kdReminderCandidates.map((candidate) => candidate.towerId)).toEqual(['hub-tower']);
  });

  it('behaves the same for a Discord-sourced and a Hub-sourced expired cooldown', async () => {
    const service = serviceWith([tower('hub-tower')]);
    await setHubCooldown(service, 'hub-tower', END, T0);
    await service.reconcileExternalTowerGuardSignals([signal(9, { cooldownAt: END })], {
      systemActorFamilyMemberId: 'owner-id',
      confidence: 'complete',
    }, at(T0));

    const candidates = await service.listKdReminderCandidates(at('2026-08-12T16:00:00.000Z'), HOUR);

    expect(candidates.map((candidate) => candidate.reason)).toEqual(['stale', 'stale']);
    expect(new Set(candidates.map((candidate) => candidate.towerId)).size).toBe(2);
  });
});

describe('M1: a cooldown is not ownership and not a defense episode', () => {
  it('evaluating an expired cooldown changes neither towers nor defenses', async () => {
    const existingDefense = defense('d1', tower('a'));
    const service = serviceWith([tower('a')], [existingDefense]);
    await setHubCooldown(service, 'a', END, T0);
    const before = JSON.stringify({
      towers: (await service.listTowers(ownerAuth, at(T0))).items,
      defenses: (await service.listDefenses({ status: 'all' }, ownerAuth)).items,
    });

    await service.listKdReminderCandidates(at('2026-08-13T00:00:00.000Z'), HOUR);
    await service.listKdReminderCandidates(at('2026-08-14T00:00:00.000Z'), HOUR);

    const after = JSON.stringify({
      towers: (await service.listTowers(ownerAuth, at(T0))).items,
      defenses: (await service.listDefenses({ status: 'all' }, ownerAuth)).items,
    });
    expect(after).toBe(before);
  });

  it('completing a won defense does not start, move or clear the tower cooldown', async () => {
    const hubTower = tower('a');
    const service = serviceWith([hubTower], [defense('d1', hubTower, 'active')]);
    await setHubCooldown(service, 'a', END, T0);
    const before = (await service.listTowers(ownerAuth, at(T0))).items[0]?.cooldownState;

    await service.completeDefense('d1', { result: 'defended', score: 10 }, ownerAuth, at('2026-08-12T12:00:00.000Z'));

    const after = (await service.listTowers(ownerAuth, at(T0))).items[0]?.cooldownState;
    expect(after).toEqual(before);
    expect(after?.cooldownAt).toBe(END);
  });

  it('an expired cooldown leaves the tower active and held (it is only shown as vulnerable/stale)', async () => {
    const service = serviceWith([tower('a')]);
    await setHubCooldown(service, 'a', END, T0);

    const listed = (await service.listTowers(ownerAuth, at('2026-08-20T00:00:00.000Z'))).items[0];

    expect(listed?.isActive).toBe(true);
    expect(listed?.cooldownState?.cooldownStatus).toBe('stale');
  });
});

function defense(id: string, owningTower: TowerRecord, status: TowerDefenseRecord['status'] = 'scheduled'): TowerDefenseRecord {
  return {
    id,
    tower: owningTower,
    title: 'Defense',
    description: '',
    status,
    priority: 'high',
    scheduledAt: T0,
    startsAt: '2026-08-12T11:00:00.000Z',
    endedAt: null,
    timezone: 'Europe/Kiev',
    phase: 'forming',
    wave: 1,
    commanderFamilyMemberId: null,
    commanderDisplayName: null,
    createdByFamilyMemberId: 'owner-id',
    minimumGuardCount: 1,
    recommendedGuardCount: 1,
    maximumGuardCount: 3,
    result: 'pending',
    score: null,
    notes: null,
    failureReason: null,
    completedByFamilyMemberId: null,
    completedAt: null,
    xp: 0,
    leaderboardEligible: true,
    statisticsEligible: true,
    discord: { guildId: null, channelId: null, messageId: null, voiceChannelId: null, syncedAt: null },
    externalSource: null,
    externalId: null,
    syncIdempotencyKey: null,
    eventProjectionKey: `tower-defense:${id}`,
    metadata: {},
    createdAt: T0,
    updatedAt: T0,
    responses: [],
    attendance: [],
  };
}

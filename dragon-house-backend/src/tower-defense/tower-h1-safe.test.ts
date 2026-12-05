import { describe, expect, it } from 'vitest';
import type { FamilyAuthContext } from '../types.js';
import type { TowerGuardImportSignal } from './tower-defense-models.js';
import { MemoryTowerDefenseRepository } from './tower-defense-repository.js';
import { TowerDefenseService } from './tower-defense-service.js';

/**
 * H1, the part that needs no knowledge of the Tower Guard message semantics: a Discord card creates or changes a
 * defense ONLY when the card itself says the protection fell. A card without that statement never invents a defense;
 * anything ambiguous stays a cooldown-state observation (manual review), never a guess.
 */
const ownerAuth: FamilyAuthContext = { familyMemberId: 'owner-id', role: 'owner', rank: 10, status: 'active', permissions: [] };
const T1 = '2026-08-12T10:00:00.000Z';
const T2 = '2026-08-12T10:05:00.000Z';
const T3 = '2026-08-12T11:00:00.000Z';

function serviceWith() {
  return new TowerDefenseService(new MemoryTowerDefenseRepository([], [], ['owner-id'], []));
}

function signal(towerNumber: number, overrides: Partial<TowerGuardImportSignal> = {}): TowerGuardImportSignal {
  return {
    externalId: `message-${towerNumber}-${overrides.messageCreatedAt ?? T1}`,
    channelId: 'tower-channel',
    authorId: 'trusted-bot',
    authorName: 'Bot',
    messageCreatedAt: T1,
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

async function reconcile(service: TowerDefenseService, signals: TowerGuardImportSignal[], now = T1) {
  return service.reconcileExternalTowerGuardSignals(signals, { systemActorFamilyMemberId: 'owner-id', confidence: 'complete', kdReminderIntervalSeconds: 3600 }, new Date(now));
}

async function importedDefenses(service: TowerDefenseService, towerNumber: number) {
  return (await service.listDefenses({ status: 'all' }, ownerAuth)).items.filter((item) => item.externalId === `tower:${towerNumber}`);
}

/** The embedded tower is a shared, live object (its cooldown moves on every card); compare the defense itself. */
function withoutTower<T extends { tower: unknown }>(rows: T[]): Array<Omit<T, 'tower'>> {
  return rows.map(({ tower: _tower, ...rest }) => rest);
}

describe('H1 (safe part): a card without a fallen protection never invents a defense', () => {
  it('records the tower and its cooldown but creates no defense for a card with the protection still up', async () => {
    const service = serviceWith();

    const result = await reconcile(service, [signal(7, { cooldownAt: '2026-08-12T15:00:00.000Z' })]);

    expect(await importedDefenses(service, 7)).toEqual([]);
    const towers = (await service.listTowers(ownerAuth, new Date(T1))).items;
    expect(towers.find((item) => item.towerCode === 'NO-7')?.cooldownState).toMatchObject({ cooldownAt: '2026-08-12T15:00:00.000Z', cooldownStatus: 'current' });
    expect(result.nonAttackSignalCount).toBe(1);
    expect(result.warnings.join(' ')).toContain('without a fall of protection');
  });

  it('creates no defense for a card that only asks for a КД update, but still lets the КД reminder work', async () => {
    const service = serviceWith();

    const result = await reconcile(service, [signal(8, { cooldownNeedsUpdate: true })]);

    expect(await importedDefenses(service, 8)).toEqual([]);
    expect(result.kdReminderCandidates).toHaveLength(1);
  });

  it('still creates exactly one active defense when the card says the protection fell', async () => {
    const service = serviceWith();

    await reconcile(service, [signal(9, { protectionDown: true })]);

    const defenses = await importedDefenses(service, 9);
    expect(defenses).toHaveLength(1);
    expect(defenses[0]).toMatchObject({ status: 'active', priority: 'critical', phase: 'combat', result: 'pending' });
  });

  it('does not downgrade or touch an active defense when a later card shows the protection up', async () => {
    const service = serviceWith();
    await reconcile(service, [signal(10, { protectionDown: true })]);
    const before = (await importedDefenses(service, 10))[0];

    await reconcile(service, [signal(10, { protectionDown: false, messageCreatedAt: T2, statusText: 'protection restored?' })], T2);

    const after = (await importedDefenses(service, 10))[0];
    expect(after?.status).toBe('active');
    expect(after).toMatchObject({ id: before?.id, description: before?.description, phase: 'combat', priority: 'critical' });
  });

  it('keeps a completed defense untouched by a later card of any kind and invents no new one', async () => {
    const service = serviceWith();
    await reconcile(service, [signal(11, { protectionDown: true })]);
    const defense = (await importedDefenses(service, 11))[0]!;
    await service.completeDefense(defense.id, { result: 'defended', score: 1 }, ownerAuth, new Date(T2));
    const before = JSON.stringify(withoutTower(await importedDefenses(service, 11)));

    await reconcile(service, [signal(11, { protectionDown: false, messageCreatedAt: T3 })], T3);
    await reconcile(service, [signal(11, { protectionDown: true, messageCreatedAt: T3, externalId: 'another-message' })], T3);

    expect(JSON.stringify(withoutTower(await importedDefenses(service, 11)))).toBe(before);
    expect(await importedDefenses(service, 11)).toHaveLength(1);
  });

  it('handles a mixed snapshot: only the tower whose protection fell gets a defense', async () => {
    const service = serviceWith();

    const result = await reconcile(service, [signal(1), signal(2, { protectionDown: true }), signal(3, { cooldownNeedsUpdate: true })]);

    expect(await importedDefenses(service, 1)).toEqual([]);
    expect(await importedDefenses(service, 2)).toHaveLength(1);
    expect(await importedDefenses(service, 3)).toEqual([]);
    expect(result.processedCount).toBe(3);
    expect(result.nonAttackSignalCount).toBe(2);
    expect((await service.listTowers(ownerAuth)).items.map((item) => item.towerCode).sort()).toEqual(['NO-1', 'NO-2', 'NO-3']);
  });

  it('replaying the same snapshot many times never adds a defense', async () => {
    const service = serviceWith();
    const snapshot = [signal(4, { protectionDown: true }), signal(5)];

    for (let run = 0; run < 10; run += 1) await reconcile(service, snapshot);

    expect(await importedDefenses(service, 4)).toHaveLength(1);
    expect(await importedDefenses(service, 5)).toEqual([]);
  });

  it('reports no warning when every card in the snapshot is an attack card', async () => {
    const service = serviceWith();

    const result = await reconcile(service, [signal(6, { protectionDown: true })]);

    expect(result.nonAttackSignalCount).toBe(0);
    expect(result.warnings.join(' ')).not.toContain('without a fall of protection');
  });
});

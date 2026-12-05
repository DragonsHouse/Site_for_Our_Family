import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { applyPendingMigrations } from '../db/migrations.js';
import type { FamilyAuthContext } from '../types.js';
import { PgTowerDefenseRepository } from './pg-tower-defense-repository.js';
import type { TowerGuardImportSignal } from './tower-defense-models.js';
import { TowerDefenseService } from './tower-defense-service.js';

/**
 * S1 / M1 on a real PostgreSQL: effective cooldown status and source-independent reminder evaluation.
 * Enabled only when DRAGON_HOUSE_TEST_DATABASE_URL points at a database whose name contains "e2e" or "test".
 */
const testDatabaseUrl = process.env.DRAGON_HOUSE_TEST_DATABASE_URL;
const describePg = testDatabaseUrl ? describe : describe.skip;

const T0 = '2026-08-12T10:00:00.000Z';
const END = '2026-08-12T15:00:00.000Z';
const HOUR = 3600;
const at = (iso: string) => new Date(iso);

describePg('M1 effective cooldown status and reminders on real PostgreSQL', () => {
  let pool: pg.Pool;
  let service: TowerDefenseService;
  const runId = randomUUID().slice(0, 8);
  const actorId = `m1-actor-${runId}`;
  const auth: FamilyAuthContext = { familyMemberId: actorId, role: 'owner', rank: 10, status: 'active', permissions: [] };
  const base = 400000 + Math.floor(Math.random() * 500000) * 10;
  const numbers: number[] = [];

  beforeAll(async () => {
    pool = new pg.Pool({ connectionString: testDatabaseUrl, max: 8 });
    const { rows } = await pool.query<{ current_database: string }>('select current_database()');
    const name = rows[0]?.current_database ?? '';
    if (!/e2e|test/u.test(name)) {
      await pool.end();
      throw new Error(`Refusing to run against database "${name}".`);
    }
    await applyPendingMigrations(pool);
    await pool.query(
      `insert into family_members (id, nickname, static_id, role, rank, permissions)
       values ($1, $2, $3, 'owner', 10, '[]'::jsonb) on conflict (id) do nothing`,
      [actorId, `m1-actor-${runId}`, `m1-static-${runId}`],
    );
    service = new TowerDefenseService(new PgTowerDefenseRepository(pool));
  });

  afterAll(async () => {
    await pool.query('delete from family_tower_defenses where external_id = any($1::text[])', [numbers.map((n) => `tower:${n}`)]);
    await pool.query('delete from family_towers where tower_code like $1', [`M1-${runId}-%`]);
    await pool.query('delete from family_audit_log where actor_family_member_id = $1', [actorId]);
    await pool.query('delete from family_members where id = $1', [actorId]);
    await pool.end();
  });

  function signal(towerNumber: number, overrides: Partial<TowerGuardImportSignal> = {}): TowerGuardImportSignal {
    return {
      externalId: `msg-${runId}-${towerNumber}-${randomUUID().slice(0, 6)}`,
      channelId: 'channel-1',
      authorId: 'author-1',
      authorName: 'Guard',
      messageCreatedAt: T0,
      messageEditedAt: null,
      towerNumber,
      towerCode: `M1-${runId}-${towerNumber}`,
      towerName: `Tower ${towerNumber}`,
      protectionDown: false,
      cooldownNeedsUpdate: false,
      cooldownAt: null,
      statusText: 'card',
      ...overrides,
    };
  }

  /** Creates a tower through the Discord import path, then returns its id. */
  async function newTower(overrides: Partial<TowerGuardImportSignal> = {}): Promise<{ id: string; number: number }> {
    const number = base + numbers.length + 1;
    numbers.push(number);
    await service.reconcileExternalTowerGuardSignals([signal(number, overrides)], { systemActorFamilyMemberId: actorId, confidence: 'degraded' }, at(T0));
    const { rows } = await pool.query<{ id: string }>('select id from family_towers where tower_code = $1', [`M1-${runId}-${number}`]);
    return { id: rows[0]!.id, number };
  }

  async function hub(towerId: string, cooldownAt: string | null, now: string) {
    const current = (await service.listTowers(auth, at(now))).items.find((item) => item.id === towerId);
    return service.updateTowerCooldown(
      towerId,
      cooldownAt ? { cooldownAt, expectedUpdatedAt: current?.cooldownState?.updatedAt ?? null } : { clear: true, expectedUpdatedAt: current?.cooldownState?.updatedAt ?? null },
      auth,
      at(now),
    );
  }

  async function candidatesFor(ids: string[], now: string, interval = HOUR) {
    return (await service.listKdReminderCandidates(at(now), interval)).filter((candidate) => ids.includes(candidate.towerId));
  }

  async function storedStatus(towerId: string): Promise<string | undefined> {
    const { rows } = await pool.query<{ cooldown_status: string }>('select cooldown_status from family_tower_cooldown_states where tower_id = $1', [towerId]);
    return rows[0]?.cooldown_status;
  }

  it('shows a Hub cooldown as stale after its end time although the stored status still says current', async () => {
    const { id } = await newTower();
    await hub(id, END, T0);

    const before = (await service.listTowers(auth, at('2026-08-12T14:59:59.000Z'))).items.find((item) => item.id === id);
    const after = (await service.listTowers(auth, at('2026-08-13T09:00:00.000Z'))).items.find((item) => item.id === id);

    expect(before?.cooldownState?.cooldownStatus).toBe('current');
    expect(after?.cooldownState?.cooldownStatus).toBe('stale');
    expect(await storedStatus(id)).toBe('current'); // reading never rewrites the row
  });

  it('keeps a Discord card that asks for an update as missing even with a future time stored', async () => {
    const { id } = await newTower({ cooldownNeedsUpdate: true, cooldownAt: END });

    const listed = (await service.listTowers(auth, at(T0))).items.find((item) => item.id === id);

    expect(listed?.cooldownState?.cooldownStatus).toBe('missing');
    expect((await candidatesFor([id], T0))[0]).toMatchObject({ towerId: id, reason: 'missing' });
  });

  it('produces exactly one candidate for an expired Hub cooldown and respects the interval after delivery', async () => {
    const { id } = await newTower();
    await hub(id, END, T0);

    expect(await candidatesFor([id], '2026-08-12T14:00:00.000Z')).toEqual([]);
    const first = await candidatesFor([id], END);
    expect(first).toHaveLength(1);
    expect(first[0]).toMatchObject({ towerId: id, reason: 'stale' });

    await service.recordTowerKdReminderDelivery({ towerId: id, result: 'sent', reason: 'stale_kd' }, at(END));
    expect(await candidatesFor([id], '2026-08-12T15:59:59.000Z')).toEqual([]);
    expect(await candidatesFor([id], '2026-08-12T16:00:00.000Z')).toHaveLength(1);
  });

  it('resets after a new КД is entered and reminds at once when it expires again', async () => {
    const { id } = await newTower();
    await hub(id, END, T0);
    await service.recordTowerKdReminderDelivery({ towerId: id, result: 'sent', reason: 'stale_kd' }, at('2026-08-12T15:01:00.000Z'));

    await hub(id, '2026-08-12T16:00:00.000Z', '2026-08-12T15:30:00.000Z');

    expect(await candidatesFor([id], '2026-08-12T15:59:00.000Z', 3 * HOUR)).toEqual([]);
    expect(await candidatesFor([id], '2026-08-12T16:00:00.000Z', 3 * HOUR)).toHaveLength(1);
  });

  it('reminds for a cleared Hub cooldown as "missing"', async () => {
    const { id } = await newTower();
    await hub(id, END, T0);
    await hub(id, null, '2026-08-12T11:00:00.000Z');

    expect(await candidatesFor([id], '2026-08-12T11:00:01.000Z')).toEqual([expect.objectContaining({ towerId: id, reason: 'missing' })]);
  });

  it('skips inactive towers', async () => {
    const { id } = await newTower();
    await hub(id, END, T0);
    await pool.query('update family_towers set is_active = false where id = $1', [id]);

    expect(await candidatesFor([id], '2026-08-13T00:00:00.000Z')).toEqual([]);
  });

  it('returns the Hub tower in the reconcile result even when the sync only carries another tower', async () => {
    const hubTower = await newTower();
    await hub(hubTower.id, END, T0);
    const otherNumber = base + numbers.length + 1;
    numbers.push(otherNumber);

    const result = await service.reconcileExternalTowerGuardSignals([signal(otherNumber, { cooldownAt: '2026-08-13T12:00:00.000Z' })], {
      systemActorFamilyMemberId: actorId,
      confidence: 'degraded',
      kdReminderIntervalSeconds: HOUR,
    }, at('2026-08-12T16:00:00.000Z'));

    expect(result.kdReminderCandidates.map((candidate) => candidate.towerId)).toContain(hubTower.id);
  });

  it('evaluation is read-only: many parallel evaluations give the same answer and change no row', async () => {
    const { id, number } = await newTower({ protectionDown: true });
    await hub(id, END, T0);
    const snapshot = async () => ({
      cooldown: (await pool.query('select * from family_tower_cooldown_states where tower_id = $1', [id])).rows,
      defenses: (await pool.query('select id, status, result, updated_at from family_tower_defenses where external_id = $1', [`tower:${number}`])).rows,
      tower: (await pool.query('select is_active, updated_at from family_towers where id = $1', [id])).rows,
    });
    const before = await snapshot();

    const runs = await Promise.all(Array.from({ length: 12 }, () => candidatesFor([id], '2026-08-14T00:00:00.000Z')));

    expect(new Set(runs.map((run) => run.length))).toEqual(new Set([1]));
    expect(await snapshot()).toEqual(before);
  });

  it('never overwrites a Hub cooldown with an older or unconfirmed Discord signal', async () => {
    const { id, number } = await newTower();
    await hub(id, END, T0);

    await service.reconcileExternalTowerGuardSignals([signal(number, { messageCreatedAt: '2026-08-12T09:00:00.000Z', cooldownAt: '2026-08-12T20:00:00.000Z' })], {
      systemActorFamilyMemberId: actorId,
      confidence: 'degraded',
    }, at('2026-08-12T16:00:00.000Z'));

    const state = (await service.listTowers(auth, at('2026-08-12T16:00:00.000Z'))).items.find((item) => item.id === id)?.cooldownState;
    expect(state).toMatchObject({ source: 'hub', cooldownAt: END, cooldownStatus: 'stale' });
  });
});

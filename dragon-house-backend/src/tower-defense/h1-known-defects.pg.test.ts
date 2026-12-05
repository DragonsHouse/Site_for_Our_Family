import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { applyPendingMigrations } from '../db/migrations.js';
import { PgTowerDefenseRepository } from './pg-tower-defense-repository.js';
import type { TowerGuardImportSignal } from './tower-defense-models.js';

/**
 * Evidence for OpenSpec `fix-tower-episodes-and-kd` (H1, M1) on a real PostgreSQL: these tests run today's code and
 * assert today's DEFECTIVE behaviour so the defects are proven by execution, not only by reading.
 *
 * They are CHARACTERIZATION tests. They must be replaced (not extended) by the episode / effective-status tests of the
 * H1 implementation plan (docs/runbooks/h1-m1-implementation-plan.md) when the fix lands; keeping them green after
 * the fix would mean the fix is missing. Enabled only when DRAGON_HOUSE_TEST_DATABASE_URL points at a database whose
 * name contains "e2e" or "test".
 */
const testDatabaseUrl = process.env.DRAGON_HOUSE_TEST_DATABASE_URL;
const describePg = testDatabaseUrl ? describe : describe.skip;

const T1 = '2026-12-04T10:00:00.000Z';
const T2 = '2026-12-04T10:05:00.000Z';
const T3 = '2026-12-04T12:00:00.000Z';

describePg('H1 known defects (characterization, real PostgreSQL)', () => {
  let pool: pg.Pool;
  let repository: PgTowerDefenseRepository;
  const runId = randomUUID().slice(0, 8);
  const actorId = `h1-actor-${runId}`;
  const base = 200000 + Math.floor(Math.random() * 700000) * 10;
  const towers: number[] = [];

  beforeAll(async () => {
    pool = new pg.Pool({ connectionString: testDatabaseUrl, max: 5 });
    const { rows } = await pool.query<{ current_database: string }>('select current_database()');
    const name = rows[0]?.current_database ?? '';
    if (!/e2e|test/u.test(name)) {
      await pool.end();
      throw new Error(`Refusing to run against database "${name}".`);
    }
    await applyPendingMigrations(pool);
    await pool.query(
      `insert into family_members (id, nickname, static_id, role, rank, permissions)
       values ($1, $2, $3, 'member', 4, '[]'::jsonb) on conflict (id) do nothing`,
      [actorId, `h1-actor-${runId}`, `h1-static-${runId}`],
    );
    repository = new PgTowerDefenseRepository(pool);
  });

  afterAll(async () => {
    await pool.query('delete from family_tower_defenses where external_id = any($1::text[])', [towers.map((n) => `tower:${n}`)]);
    await pool.query('delete from family_towers where tower_code like $1', [`H1-${runId}-%`]);
    await pool.query('delete from family_members where id = $1', [actorId]);
    await pool.end();
  });

  function newTower(): number {
    const number = base + towers.length + 1;
    towers.push(number);
    return number;
  }

  function signal(towerNumber: number, overrides: Partial<TowerGuardImportSignal> = {}): TowerGuardImportSignal {
    return {
      externalId: `msg-${runId}-${towerNumber}-${randomUUID().slice(0, 6)}`,
      channelId: 'channel-1',
      authorId: 'author-1',
      authorName: 'Guard',
      messageCreatedAt: T1,
      messageEditedAt: null,
      towerNumber,
      towerCode: `H1-${runId}-${towerNumber}`,
      towerName: `Tower ${towerNumber}`,
      protectionDown: true,
      cooldownNeedsUpdate: false,
      cooldownAt: null,
      statusText: 'attack',
      ...overrides,
    };
  }

  function reconcile(signals: TowerGuardImportSignal[], now = new Date().toISOString()) {
    return repository.reconcileExternalTowerGuardSignals({
      signals,
      systemActorFamilyMemberId: actorId,
      closeStale: false,
      kdReminderIntervalSeconds: 3600,
      now,
    });
  }

  async function defenses(towerNumber: number) {
    const result = await pool.query<{ status: string; result: string; external_id: string; sync_idempotency_key: string; event_projection_key: string }>(
      `select status, result, external_id, sync_idempotency_key, event_projection_key
       from family_tower_defenses where external_id = $1 order by created_at`,
      [`tower:${towerNumber}`],
    );
    return result.rows;
  }

  async function completeDefense(towerNumber: number) {
    await pool.query(
      `update family_tower_defenses
       set status = 'completed', result = 'defended', phase = 'closed', ended_at = $2, completed_at = $2, updated_at = $2
       where external_id = $1`,
      [`tower:${towerNumber}`, T2],
    );
  }

  it('H1: a confirmed new attack after a completed defense produces no new episode and leaves no trace', async () => {
    const n = newTower();
    await reconcile([signal(n, { messageCreatedAt: T1 })]);
    await completeDefense(n);
    const before = await defenses(n);

    // A later, different Discord message about the same tower (a second attack hours later).
    const secondAttack = await reconcile([signal(n, { messageCreatedAt: T3 })]);

    const after = await defenses(n);
    expect(before).toHaveLength(1);
    expect(after).toEqual(before); // still exactly the one completed row; the second attack is silently dropped
    expect(after[0]).toMatchObject({ status: 'completed', result: 'defended' });
    expect(secondAttack.processedCount).toBe(1); // it was "processed" yet nothing was recorded anywhere
  });

  it('H1: the tower identity, the idempotency key and the projection key are one-per-tower, so a second episode cannot exist', async () => {
    const n = newTower();
    await reconcile([signal(n)]);

    const rows = await defenses(n);

    expect(rows).toHaveLength(1);
    expect(rows[0]?.external_id).toBe(`tower:${n}`);
    expect(rows[0]?.sync_idempotency_key).toBe(`discord-tower-guard:tower:${n}`);
    expect(rows[0]?.event_projection_key).toBe(`tower-defense:discord:tower:${n}`);
    await expect(
      pool.query(
        `insert into family_tower_defenses
           (tower_id, title, status, priority, starts_at, timezone, phase, wave, created_by_family_member_id,
            minimum_guard_count, recommended_guard_count, maximum_guard_count, external_source, external_id,
            sync_idempotency_key, event_projection_key, metadata)
         select tower_id, 'second episode', 'draft', 'high', $2, 'Europe/Kyiv', 'signal', 1, created_by_family_member_id,
                1, 1, 3, 'discord_tower_guard', external_id, 'discord-tower-guard:second', 'tower-defense:discord:second', '{}'::jsonb
         from family_tower_defenses where external_id = $1`,
        [`tower:${n}`, T3],
      ),
    ).rejects.toThrow(/idx_family_tower_defenses_external_identity|duplicate key/u);
  });

  it('H1 (related): a Tower Guard card with the protection still up already creates a "gathering" defense, i.e. an invented defense', async () => {
    const n = newTower();

    await reconcile([signal(n, { protectionDown: false, statusText: 'ok' })]);

    const rows = await defenses(n);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.status).toBe('gathering');
  });

});

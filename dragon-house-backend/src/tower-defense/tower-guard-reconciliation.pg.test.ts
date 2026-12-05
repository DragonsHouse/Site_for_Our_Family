import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { applyPendingMigrations } from '../db/migrations.js';
import { PgTowerDefenseRepository } from './pg-tower-defense-repository.js';
import type { TowerGuardImportSignal } from './tower-defense-models.js';

/**
 * Real-PostgreSQL proofs for Tower Guard reconciliation (Safety Patch B1).
 * Enabled only when DRAGON_HOUSE_TEST_DATABASE_URL points at a database whose name contains "e2e" or "test".
 */
const testDatabaseUrl = process.env.DRAGON_HOUSE_TEST_DATABASE_URL;
const describePg = testDatabaseUrl ? describe : describe.skip;

const T1 = '2026-12-04T10:00:00.000Z';
const T2 = '2026-12-04T10:05:00.000Z';
const T3 = '2026-12-04T10:10:00.000Z';
const T5 = '2026-12-04T10:20:00.000Z';
const COOLDOWN_A = '2027-01-01T00:00:00.000Z';
const COOLDOWN_B = '2027-02-01T00:00:00.000Z';
const LOCK_SQL = "select pg_advisory_xact_lock(hashtext('dragon-house:tower-guard-reconciliation'))";

describePg('Tower Guard reconciliation on real PostgreSQL', () => {
  let pool: pg.Pool;
  let repository: PgTowerDefenseRepository;
  const runId = randomUUID().slice(0, 8);
  const actorId = `tg-actor-${runId}`;
  const base = 100000 + Math.floor(Math.random() * 800000) * 10;
  const towers: number[] = [];

  beforeAll(async () => {
    pool = new pg.Pool({ connectionString: testDatabaseUrl, max: 20 });
    const { rows } = await pool.query<{ current_database: string }>('select current_database()');
    const name = rows[0]?.current_database ?? '';
    if (!/e2e|test/u.test(name)) {
      await pool.end();
      throw new Error(`Refusing to run destructive-capable tests against database "${name}".`);
    }
    await applyPendingMigrations(pool);
    await pool.query(
      `insert into family_members (id, nickname, static_id, role, rank, permissions)
       values ($1, $2, $3, 'member', 4, '[]'::jsonb)
       on conflict (id) do nothing`,
      [actorId, `tg-actor-${runId}`, `tg-static-${runId}`],
    );
    repository = new PgTowerDefenseRepository(pool);
  });

  afterAll(async () => {
    const externalIds = towers.map((n) => `tower:${n}`);
    await pool.query('delete from family_tower_defenses where external_id = any($1::text[])', [externalIds]);
    await pool.query('delete from family_towers where tower_code like $1', [`TG-${runId}-%`]);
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
      towerCode: `TG-${runId}-${towerNumber}`,
      towerName: `Tower ${towerNumber}`,
      // Only a card that says the protection fell creates or changes a defense (H1 safe part), so these defense
      // tests use an attack card by default; protection-up cards are covered in tower-h1-safe.pg.test.ts.
      protectionDown: true,
      cooldownNeedsUpdate: false,
      cooldownAt: COOLDOWN_A,
      statusText: 'ok',
      ...overrides,
    };
  }

  function reconcile(signals: TowerGuardImportSignal[], closeStale = false) {
    return repository.reconcileExternalTowerGuardSignals({
      signals,
      systemActorFamilyMemberId: actorId,
      closeStale,
      kdReminderIntervalSeconds: 3600,
      now: new Date().toISOString(),
    });
  }

  async function defense(towerNumber: number) {
    const result = await pool.query<{ status: string; title: string; last: string | null }>(
      `select status, title, metadata->>'lastDiscordMessageAt' as last
       from family_tower_defenses where external_id = $1`,
      [`tower:${towerNumber}`],
    );
    return result.rows;
  }

  async function cooldown(towerNumber: number) {
    const result = await pool.query<{ source: string; cooldown_at: Date | null }>(
      `select c.source, c.cooldown_at
       from family_tower_cooldown_states c join family_towers t on t.id = c.tower_id
       where t.tower_code = $1`,
      [`TG-${runId}-${towerNumber}`],
    );
    return result.rows[0];
  }

  it('creates the tower, defense and Discord-owned cooldown from a signal', async () => {
    const n = newTower();

    await reconcile([signal(n)]);

    const rows = await defense(n);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ status: 'active', last: T1 });
    expect((await cooldown(n))?.source).toBe('discord');
  });

  it.each(['completed', 'cancelled'] as const)('never reopens a %s defense', async (terminal) => {
    const n = newTower();
    await reconcile([signal(n)]);
    // updated_at stays equal to synced_at so only the terminal-state guard (not the Hub-edit guard) can block the sync.
    await pool.query(
      `update family_tower_defenses
       set status = $2, result = $3, ended_at = starts_at + interval '1 hour', updated_at = synced_at
       where external_id = $1`,
      [`tower:${n}`, terminal, terminal === 'completed' ? 'defended' : 'cancelled'],
    );

    await reconcile([signal(n, { messageCreatedAt: T3, protectionDown: true })]);

    expect((await defense(n))[0]?.status).toBe(terminal);
  });

  it('ignores Discord data older than what was already applied', async () => {
    const n = newTower();
    await reconcile([signal(n, { messageCreatedAt: T2, cooldownAt: COOLDOWN_A })]);

    await reconcile([signal(n, { messageCreatedAt: T1, protectionDown: true, cooldownAt: COOLDOWN_B })]);

    const rows = await defense(n);
    expect(rows[0]).toMatchObject({ status: 'active', last: T2 });
    expect((await cooldown(n))?.cooldown_at?.toISOString()).toBe(COOLDOWN_A);
  });

  it('does not overwrite a defense that was edited in the Hub after the last sync', async () => {
    const n = newTower();
    await reconcile([signal(n)]);
    await pool.query(
      `update family_tower_defenses
       set title = 'Hub edited', updated_at = now() + interval '1 minute'
       where external_id = $1`,
      [`tower:${n}`],
    );

    await reconcile([signal(n, { messageCreatedAt: T3, protectionDown: true })]);

    expect((await defense(n))[0]).toMatchObject({ title: 'Hub edited', status: 'active' });
  });

  it('does not overwrite a Hub-owned cooldown', async () => {
    const n = newTower();
    await reconcile([signal(n)]);
    await pool.query(
      `update family_tower_cooldown_states set source = 'hub', cooldown_at = $2
       where tower_id = (select id from family_towers where tower_code = $1)`,
      [`TG-${runId}-${n}`, COOLDOWN_B],
    );

    await reconcile([signal(n, { messageCreatedAt: T3, cooldownAt: COOLDOWN_A })]);

    const state = await cooldown(n);
    expect(state?.source).toBe('hub');
    expect(state?.cooldown_at?.toISOString()).toBe(COOLDOWN_B);
  });

  it('waits for the reconciliation advisory lock held by another transaction', async () => {
    const n = newTower();
    const holder = await pool.connect();
    try {
      await holder.query('begin');
      await holder.query(LOCK_SQL);

      let finished = false;
      const pending = reconcile([signal(n)]).then((result) => {
        finished = true;
        return result;
      });
      await new Promise((resolve) => setTimeout(resolve, 500));
      expect(finished).toBe(false);

      await holder.query('commit');
      await expect(pending).resolves.toMatchObject({ processedCount: 1 });
      expect(finished).toBe(true);
    } finally {
      holder.release();
    }
  });

  it('survives many overlapping reconciliations of the same signal without duplicates or errors', async () => {
    const n = newTower();

    const results = await Promise.allSettled(Array.from({ length: 12 }, () => reconcile([signal(n)])));

    expect(results.filter((result) => result.status === 'rejected')).toHaveLength(0);
    expect(await defense(n)).toHaveLength(1);
  });

  it('closes only unedited, Discord-sourced defenses that are absent from a newer snapshot', async () => {
    const inSnapshot = newTower();
    const absentUnedited = newTower();
    const absentButNewer = newTower();
    const absentHubEdited = newTower();
    await reconcile([signal(absentUnedited, { messageCreatedAt: T1 })]);
    await reconcile([signal(absentButNewer, { messageCreatedAt: T5 })]);
    await reconcile([signal(absentHubEdited, { messageCreatedAt: T1 })]);
    await pool.query(
      `update family_tower_defenses set title = 'Hub edited', updated_at = now() + interval '1 minute'
       where external_id = $1`,
      [`tower:${absentHubEdited}`],
    );

    const result = await reconcile([signal(inSnapshot, { messageCreatedAt: T3 })], true);

    expect(result.closedStaleCount).toBeGreaterThanOrEqual(1);
    expect((await defense(absentUnedited))[0]?.status).toBe('cancelled');
    expect((await defense(absentButNewer))[0]?.status).not.toBe('cancelled');
    expect((await defense(absentHubEdited))[0]?.status).not.toBe('cancelled');
    expect((await defense(inSnapshot))[0]?.status).not.toBe('cancelled');
  });
});

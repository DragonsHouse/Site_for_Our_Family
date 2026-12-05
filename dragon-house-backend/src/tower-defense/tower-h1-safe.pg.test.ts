import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { applyPendingMigrations } from '../db/migrations.js';
import { PgTowerDefenseRepository } from './pg-tower-defense-repository.js';
import type { TowerGuardImportSignal } from './tower-defense-models.js';

/**
 * H1 (safe part) on a real PostgreSQL: a Discord card creates or changes a defense only when it says the protection
 * fell; duplicates, replays, old messages and terminal rows stay protected, also under concurrency.
 * Enabled only when DRAGON_HOUSE_TEST_DATABASE_URL points at a database whose name contains "e2e" or "test".
 */
const testDatabaseUrl = process.env.DRAGON_HOUSE_TEST_DATABASE_URL;
const describePg = testDatabaseUrl ? describe : describe.skip;

const T1 = '2026-12-04T10:00:00.000Z';
const T2 = '2026-12-04T10:05:00.000Z';
const T3 = '2026-12-04T12:00:00.000Z';

describePg('H1 safe part on real PostgreSQL', () => {
  let pool: pg.Pool;
  let repository: PgTowerDefenseRepository;
  const runId = randomUUID().slice(0, 8);
  const actorId = `h1s-actor-${runId}`;
  const base = 600000 + Math.floor(Math.random() * 300000) * 10;
  const towers: number[] = [];

  beforeAll(async () => {
    pool = new pg.Pool({ connectionString: testDatabaseUrl, max: 25 });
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
      [actorId, `h1s-actor-${runId}`, `h1s-static-${runId}`],
    );
    repository = new PgTowerDefenseRepository(pool);
  });

  afterAll(async () => {
    await pool.query('delete from family_tower_defenses where external_id = any($1::text[])', [towers.map((n) => `tower:${n}`)]);
    await pool.query('delete from family_towers where tower_code like $1', [`H1S-${runId}-%`]);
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
      towerCode: `H1S-${runId}-${towerNumber}`,
      towerName: `Tower ${towerNumber}`,
      protectionDown: false,
      cooldownNeedsUpdate: false,
      cooldownAt: null,
      statusText: 'card',
      ...overrides,
    };
  }

  function reconcile(signals: TowerGuardImportSignal[]) {
    return repository.reconcileExternalTowerGuardSignals({
      signals,
      systemActorFamilyMemberId: actorId,
      closeStale: false,
      kdReminderIntervalSeconds: 3600,
      now: new Date().toISOString(),
    });
  }

  async function defenses(towerNumber: number) {
    return (
      await pool.query<{ id: string; status: string; result: string; priority: string; phase: string; description: string | null; last: string | null }>(
        `select id, status, result, priority, phase, description, metadata->>'lastDiscordMessageAt' as last
         from family_tower_defenses where external_id = $1 order by created_at`,
        [`tower:${towerNumber}`],
      )
    ).rows;
  }

  async function towerState(towerNumber: number) {
    return (
      await pool.query<{ tower_code: string; cooldown_at: Date | null; source: string | null }>(
        `select t.tower_code, c.cooldown_at, c.source
         from family_towers t left join family_tower_cooldown_states c on c.tower_id = t.id where t.tower_code = $1`,
        [`H1S-${runId}-${towerNumber}`],
      )
    ).rows[0];
  }

  async function complete(towerNumber: number) {
    await pool.query(
      `update family_tower_defenses set status = 'completed', result = 'defended', phase = 'closed', ended_at = $2, completed_at = $2, updated_at = $2
       where external_id = $1`,
      [`tower:${towerNumber}`, T2],
    );
  }

  it('records the tower and the Discord cooldown but creates no defense for a card with the protection up', async () => {
    const n = newTower();

    const result = await reconcile([signal(n, { cooldownAt: '2027-01-01T00:00:00.000Z' })]);

    expect(await defenses(n)).toEqual([]);
    expect(await towerState(n)).toMatchObject({ source: 'discord' });
    expect(result.nonAttackSignalCount).toBe(1);
  });

  it('creates no defense for a card that only asks for a КД update', async () => {
    const n = newTower();

    await reconcile([signal(n, { cooldownNeedsUpdate: true })]);

    expect(await defenses(n)).toEqual([]);
  });

  it('creates exactly one active defense from a card that says the protection fell', async () => {
    const n = newTower();

    await reconcile([signal(n, { protectionDown: true })]);

    const rows = await defenses(n);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ status: 'active', priority: 'critical', phase: 'combat', result: 'pending' });
  });

  it('does not downgrade or touch an active defense when a later card shows the protection up', async () => {
    const n = newTower();
    await reconcile([signal(n, { protectionDown: true })]);
    const before = (await defenses(n))[0];

    await reconcile([signal(n, { protectionDown: false, messageCreatedAt: T2, statusText: 'looks restored' })]);

    expect((await defenses(n))[0]).toEqual(before);
  });

  it('keeps a completed defense unchanged against later and old cards of any kind and creates no second row', async () => {
    const n = newTower();
    await reconcile([signal(n, { protectionDown: true, messageCreatedAt: T1 })]);
    await complete(n);
    const before = await defenses(n);

    await reconcile([signal(n, { protectionDown: false, messageCreatedAt: T3 })]);
    await reconcile([signal(n, { protectionDown: true, messageCreatedAt: T3 })]);
    await reconcile([signal(n, { protectionDown: true, messageCreatedAt: '2026-12-04T09:00:00.000Z' })]);

    expect(await defenses(n)).toEqual(before);
    expect(before[0]).toMatchObject({ status: 'completed', result: 'defended' });
  });

  it('replaying the same attack snapshot never adds a defense', async () => {
    const n = newTower();
    const snapshot = [signal(n, { protectionDown: true })];

    for (let run = 0; run < 10; run += 1) await reconcile(snapshot);

    expect(await defenses(n)).toHaveLength(1);
  });

  it('survives 30 overlapping reconciliations (different message ids) with exactly one defense and no error', async () => {
    const n = newTower();

    const results = await Promise.allSettled(Array.from({ length: 30 }, () => reconcile([signal(n, { protectionDown: true })])));

    expect(results.filter((result) => result.status === 'rejected')).toEqual([]);
    expect(await defenses(n)).toHaveLength(1);
  });

  it('survives overlapping protection-up and attack snapshots for one tower without creating or duplicating anything wrong', async () => {
    const n = newTower();

    await Promise.all(
      Array.from({ length: 20 }, (_unused, index) => reconcile([signal(n, index % 2 === 0 ? { protectionDown: true } : { protectionDown: false })])),
    );

    const rows = await defenses(n);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.status).toBe('active');
  });

  it('handles a mixed snapshot: only the tower whose protection fell gets a defense', async () => {
    const up = newTower();
    const down = newTower();

    const result = await reconcile([signal(up), signal(down, { protectionDown: true })]);

    expect(await defenses(up)).toEqual([]);
    expect(await defenses(down)).toHaveLength(1);
    expect(result.processedCount).toBe(2);
    expect(result.nonAttackSignalCount).toBe(1);
    expect(await towerState(up)).toBeDefined();
  });
});

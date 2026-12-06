// Probe for the DRAFT P1 migration (docs/drafts/p1-tower-activities-core.draft.sql) and its rollback, on THROWAWAY databases of the
// isolated cluster. It applies the real migrations 001-034, seeds legacy-shaped data, applies the draft in one transaction and
// checks: compatibility with old data, the guards, the negative cases, real parallel connections (concurrency) and the rollback.
// Nothing in the repository's migrations folder is touched; both throwaway databases are dropped at the end.
// Run only through run-safe.ps1.
import { createRequire } from 'node:module';
import { readFileSync, readdirSync } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const backend = process.env.DH_BACKEND_DIR ?? resolve(here, '..', '..', 'dragon-house-backend');
const require = createRequire(`${backend}\\package.json`);
const pg = require('pg');
const adminUrl = process.env.DRAGON_HOUSE_TEST_DATABASE_URL;
const u = new URL(adminUrl ?? 'x://');
if (!adminUrl || u.hostname !== '127.0.0.1' || u.port !== '57183' || u.pathname !== '/dragon_house_e2e') {
  throw new Error('run through run-safe.ps1 (isolated cluster only)');
}
const drafts = resolve(here, '..', 'drafts');
const draft = readFileSync(process.env.P1_DRAFT_FILE ?? join(drafts, 'p1-tower-activities-core.draft.sql'), 'utf8');
const rollback = readFileSync(join(drafts, 'p1-tower-activities-core.rollback.sql'), 'utf8');
const preflight = readFileSync(join(drafts, 'p1-tower-activities-core.preflight.sql'), 'utf8');
const results = [];
function record(name, ok, detail = '') {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  |  ' + detail : ''}`);
}
const admin = new pg.Pool({ connectionString: adminUrl, max: 2 });
const databases = [];
const openClients = [];
let racePool = null;

async function createDb(label) {
  const name = `p1_${label}_${randomUUID().slice(0, 8)}_e2e`;
  await admin.query(`create database "${name}"`);
  databases.push(name);
  const url = new URL(adminUrl); url.pathname = `/${name}`;
  const migrationsDir = join(backend, 'migrations');
  const client = new pg.Client({ connectionString: url.toString() });
  client.on('error', () => undefined);
  openClients.push(client);
  await client.connect();
  for (const f of readdirSync(migrationsDir).filter((x) => x.endsWith('.sql')).sort()) await client.query(readFileSync(join(migrationsDir, f), 'utf8'));
  return { name, url: url.toString(), client };
}
async function tx(client, sql) {
  await client.query('begin');
  try { await client.query(sql); await client.query('commit'); return { ok: true, message: '' }; } catch (error) { await client.query('rollback'); return { ok: false, message: error.message }; }
}
async function rejects(promise, pattern) {
  try { await promise; return { rejected: false, message: 'was accepted' }; } catch (error) {
    const message = `${error.code ?? ''} ${error.constraint ?? ''} ${error.message}`;
    return { rejected: pattern.test(message), message: message.slice(0, 150) };
  }
}

let counter = 0;
const key = () => `tower-defense:p1probe-${++counter}-${randomUUID().slice(0, 6)}`;
function makeInsert(client, withType) {
  return (towerId, { status = 'scheduled', result = 'pending', type = 'defense', externalSource = null, externalId = null, completed = false } = {}) => {
    const closed = status === 'completed' || status === 'cancelled';
    return client.query(
      `insert into family_tower_defenses
         (tower_id, title, status, priority, starts_at, ended_at, timezone, phase, wave, commander_family_member_id, created_by_family_member_id,
          minimum_guard_count, recommended_guard_count, maximum_guard_count, result, external_source, external_id, event_projection_key,
          completed_at, completed_by_family_member_id, metadata ${withType ? ', activity_type' : ''})
       values ($1,'probe',$2,'high','2026-12-01T10:00:00Z',$3,'Europe/Kyiv','planning',1,'p1','p1',1,1,3,$4,$5,$6,$7,$8,$9,'{}'::jsonb ${withType ? ', $10' : ''})
       returning id`,
      [towerId, status, closed ? '2026-12-01T11:00:00Z' : null, result, externalSource, externalId, key(), completed ? '2026-12-01T11:00:00Z' : null, completed ? 'p1' : null, ...(withType ? [type] : [])],
    );
  };
}

let exitCode = 0;
try {
  // ======================= DB A: compatibility, negative, concurrency, rollback =======================
  const a = await createDb('a');
  const c = a.client;
  await c.query(`insert into family_members (id, nickname, static_id, role, rank, permissions) values ('p1','p1','p1s','member',4,'[]'::jsonb), ('m2','m2','m2s','member',4,'[]'::jsonb)`);
  const tower = {};
  async function newTower(code) {
    const r = await c.query(`insert into family_towers (tower_code,name,location_label,map_metadata,is_active,metadata) values ($1,$1,$1,'{}'::jsonb,true,'{}'::jsonb) returning id`, [code]);
    tower[code] = r.rows[0].id; return r.rows[0].id;
  }
  const legacyInsert = makeInsert(c, false);
  const tHub = await newTower('A-HUB'); const tAct = await newTower('B-ACTIVE'); const tDone = await newTower('C-DONE'); const tCancel = await newTower('D-CANC'); const tImp = await newTower('E-IMPORT');
  await legacyInsert(tHub, { status: 'scheduled' });
  const active = (await legacyInsert(tAct, { status: 'active' })).rows[0].id;
  await legacyInsert(tDone, { status: 'completed', result: 'lost', completed: true });
  const done2 = (await legacyInsert(tDone, { status: 'completed', result: 'defended', completed: true })).rows[0].id;
  await legacyInsert(tCancel, { status: 'cancelled', result: 'cancelled' });
  await legacyInsert(tImp, { status: 'active', externalSource: 'discord_tower_guard', externalId: 'tower:5' });
  await c.query(`insert into family_tower_defense_responses (defense_id, family_member_id, response) values ($1,'p1','confirmed')`, [active]);
  await c.query(`insert into family_tower_defense_attendance (defense_id, family_member_id, status) values ($1,'p1','present')`, [done2]);

  const legacyColumns = 'id, tower_id, title, status, result, external_source, external_id, event_projection_key, completed_at, completed_by_family_member_id, starts_at, ended_at, priority, phase, metadata';
  const fingerprint = async () => createHash('sha256').update(JSON.stringify([
    (await c.query(`select ${legacyColumns} from family_tower_defenses order by id`)).rows,
    (await c.query(`select defense_id, family_member_id, response from family_tower_defense_responses order by 1,2`)).rows,
    (await c.query(`select defense_id, family_member_id, status from family_tower_defense_attendance order by 1,2`)).rows,
  ])).digest('hex');
  const before = await fingerprint();
  const countBefore = (await c.query('select count(*)::int n from family_tower_defenses')).rows[0].n;

  // preflight (read-only) returns nothing on healthy legacy data
  let preflightEmpty = true;
  for (const q of preflight.split(/;\s*\n/u).map((s) => s.replace(/^\s*--.*$/gmu, '').trim()).filter((s) => /^select/iu.test(s)).slice(0, 3)) {
    if ((await c.query(q)).rows.length) preflightEmpty = false;
  }
  record('preflight (read-only) finds nothing in healthy legacy data', preflightEmpty);

  // apply
  let r = await tx(c, draft);
  record('draft applies in one transaction on legacy-shaped data', r.ok, r.message);
  if (!r.ok) throw new Error('draft did not apply');
  record('legacy rows unchanged (fingerprint), row count unchanged, responses/attendance intact',
    before === await fingerprint() && countBefore === (await c.query('select count(*)::int n from family_tower_defenses')).rows[0].n);
  record('every legacy row became a defense', (await c.query(`select count(*)::int n from family_tower_defenses where activity_type <> 'defense'`)).rows[0].n === 0);
  const snapshot = async () => JSON.stringify([
    (await c.query(`select conname from pg_constraint where conrelid='family_tower_defenses'::regclass order by 1`)).rows,
    (await c.query(`select indexname from pg_indexes where tablename in ('family_tower_defenses','family_tower_holdings') order by 1`)).rows,
  ]);
  const snap1 = await snapshot();
  r = await tx(c, draft);
  record('re-running the draft is a no-op (idempotent)', r.ok && snap1 === await snapshot(), r.message);

  const ins = makeInsert(c, true);
  const T = (n) => newTower(n);

  // ---- compatibility with existing code paths
  const tLegacy = await T('F-LEGACY-FLOW');
  const flow = (await ins(tLegacy, { status: 'active' })).rows[0].id;
  r = await tx(c, `update family_tower_defenses set status='completed', result='defended', ended_at='2026-12-01T11:30:00Z' where id='${flow}'`);
  const step2 = await tx(c, `update family_tower_defenses set completed_by_family_member_id='p1', completed_at='2026-12-01T11:31:00Z' where id='${flow}'`);
  record('the current two-step completeDefense (status+result, then completed_at/by) still works', r.ok && step2.ok, r.message || step2.message);
  const noteEdit = await tx(c, `update family_tower_defenses set notes='edited later', title='renamed' where id='${flow}'`);
  record('non-outcome fields of a completed activity can still be edited (notes/title)', noteEdit.ok, noteEdit.message);
  let x = await rejects(c.query(`update family_tower_defenses set result='lost' where id='${flow}'`), /terminal_immutable|cannot change/u);
  record('a completed activity cannot change its result (second confirmation blocked in the database)', x.rejected, x.message);
  x = await rejects(c.query(`update family_tower_defenses set status='active' where id='${flow}'`), /terminal_immutable|cannot change|check/u);
  record('a completed activity cannot be reopened', x.rejected, x.message);
  x = await rejects(c.query(`update family_tower_defenses set completed_by_family_member_id='m2' where id='${flow}'`), /terminal_immutable|cannot change/u);
  record('the confirmer of a completed activity cannot be replaced', x.rejected, x.message);
  x = await rejects(c.query(`update family_tower_defenses set tower_id='${tHub}', activity_type='capture' where id='${flow}'`), /terminal_immutable|cannot change|check/u);
  record('a completed activity cannot move to another tower or change type', x.rejected, x.message);
  const delMember = await tx(c, `insert into family_members (id, nickname, static_id, role, rank, permissions) values ('gone','gone','gs','member',1,'[]'::jsonb); update family_tower_defenses set completed_by_family_member_id='gone' where id='${(await ins(await T('G-FK'), { status: 'completed', result: 'defended', completed: false })).rows[0].id}'; delete from family_members where id='gone'`);
  record('deleting the member who confirmed (FK SET NULL) is not blocked by the immutability trigger', delMember.ok, delMember.message);

  // ---- one open activity per tower and type
  const tOne = await T('H-ONE-OPEN');
  await ins(tOne, { status: 'scheduled' });
  x = await rejects(ins(tOne, { status: 'gathering' }), /one_open_per_tower_type/u);
  record('a second open defense for the same tower is rejected', x.rejected, x.message);
  r = await ins(tOne, { status: 'scheduled', type: 'capture' }).then(() => ({ ok: true })).catch((e) => ({ ok: false, m: e.message }));
  record('an open capture and an open defense of the same tower do NOT block each other', r.ok, r.m ?? '');
  x = await rejects(ins(tOne, { status: 'draft', type: 'capture' }), /one_open_per_tower_type/u);
  record('a second open capture for the same tower is rejected (draft counts as open)', x.rejected, x.message);
  r = await ins(tOne, { status: 'awaiting_result' }).then(() => ({ ok: true })).catch((e) => ({ ok: false, m: e.message, code: e.constraint }));
  record('awaiting_result counts as open (rejected while another open defense exists)', !r.ok && /one_open_per_tower_type/u.test(r.code ?? ''), r.m ?? '');

  const tHist = await T('I-HISTORY');
  let historyOk = true;
  for (let i = 0; i < 30; i += 1) {
    const terminal = i % 3 === 0 ? { status: 'cancelled', result: 'cancelled' } : { status: 'completed', result: i % 2 ? 'defended' : 'lost', completed: true };
    try { await ins(tHist, terminal); } catch (e) { historyOk = false; console.log(e.message); }
  }
  const afterHistory = await ins(tHist, { status: 'scheduled' }).then(() => true).catch(() => false);
  record('unlimited completed/cancelled history on one tower (30 rows) never blocks a new open activity', historyOk && afterHistory);
  const closeIt = await tx(c, `update family_tower_defenses set status='cancelled', result='cancelled', ended_at='2026-12-01T12:00:00Z' where tower_id='${tHist}' and status='scheduled'`);
  const nextOpen = await ins(tHist, { status: 'scheduled' }).then(() => true).catch(() => false);
  record('after the open one is cancelled a new open one is accepted', closeIt.ok && nextOpen);

  // ---- type/result and open/closed consistency
  const tType = await T('J-TYPES');
  x = await rejects(ins(tType, { status: 'completed', result: 'captured', type: 'defense', completed: true }), /type_result_check/u);
  record('a defense cannot carry the result captured', x.rejected, x.message);
  x = await rejects(ins(tType, { status: 'completed', result: 'defended', type: 'capture', completed: true }), /type_result_check/u);
  record('a capture cannot carry the result defended', x.rejected, x.message);
  x = await rejects(ins(tType, { status: 'active', result: 'defended' }), /open_result_pending_check/u);
  record('an open activity with a non-pending result is rejected', x.rejected, x.message);
  x = await rejects(ins(tType, { status: 'awaiting_result', result: 'lost' }), /open_result_pending_check/u);
  record('awaiting_result with a result is rejected (no side effects before confirmation)', x.rejected, x.message);
  x = await rejects(ins(tType, { status: 'completed', result: 'pending', completed: true }), /completed_result_check/u);
  record('a completed activity without a final result is rejected', x.rejected, x.message);
  x = await rejects(ins(tType, { status: 'scheduled', type: 'siege' }), /activity_type_check/u);
  record('an unknown activity type is rejected', x.rejected, x.message);
  r = await ins(tType, { status: 'completed', result: 'captured', type: 'capture', completed: true }).then(() => ({ ok: true })).catch((e) => ({ ok: false, m: e.message }));
  record('a confirmed capture (result captured) is accepted', r.ok, r.m ?? '');
  const awaiting = await ins(await T('K-AWAIT'), { status: 'awaiting_result', type: 'capture' }).then(() => true).catch(() => false);
  record('an awaiting_result capture is accepted and has result pending', awaiting);
  const leak = (await c.query(`select count(*)::int n from family_tower_defenses where status='awaiting_result' and result in ('defended','lost','captured','failed')`)).rows[0].n;
  record('no awaiting_result row can ever be counted by result-based payroll/achievement queries', leak === 0);

  // ---- participation uniqueness is untouched
  x = await rejects(c.query(`insert into family_tower_defense_responses (defense_id, family_member_id, response) values ($1,'p1','joining')`, [active]), /active_member|duplicate key/u);
  record('one participant record per (activity, member) still enforced', x.rejected, x.message);

  // ---- Discord-import compatibility
  const tCompat = await T('L-IMPORT-COMPAT');
  await ins(tCompat, { status: 'scheduled' });
  x = await rejects(ins(tCompat, { status: 'active', externalSource: 'discord_tower_guard', externalId: 'tower:77' }), /one_open_per_tower_type/u);
  record('KNOWN COMPAT RISK: a Discord-import insert for a tower with an open Hub activity is rejected (the import must use the guarded form)', x.rejected, x.message);
  const guarded = await c.query(
    `insert into family_tower_defenses (tower_id, title, status, priority, starts_at, timezone, phase, wave, created_by_family_member_id, minimum_guard_count, recommended_guard_count, maximum_guard_count, external_source, external_id, event_projection_key, metadata)
     select $1,'import','active','critical','2026-12-02T10:00:00Z','Europe/Kyiv','combat',1,'p1',1,1,3,'discord_tower_guard','tower:77',$2,'{}'::jsonb
      where not exists (select 1 from family_tower_defenses where tower_id=$1 and activity_type='defense' and status in ('draft','scheduled','gathering','active','awaiting_result'))`,
    [tCompat, key()]).then((q) => q.rowCount).catch((e) => `error ${e.message}`);
  record('the guarded import form (insert ... where not exists open) inserts 0 rows and raises no error', guarded === 0, String(guarded));

  // ---- concurrency: real parallel connections
  const pool = new pg.Pool({ connectionString: a.url, max: 30 });
  pool.on('error', () => undefined);
  racePool = pool;
  const tRace = await T('M-RACE');
  let outcomes = await Promise.allSettled(Array.from({ length: 20 }, () => pool.query(
    `insert into family_tower_defenses (tower_id,title,status,priority,starts_at,timezone,phase,wave,created_by_family_member_id,minimum_guard_count,recommended_guard_count,maximum_guard_count,event_projection_key,metadata)
     values ($1,'race','scheduled','high','2026-12-03T10:00:00Z','Europe/Kyiv','planning',1,'p1',1,1,3,$2,'{}'::jsonb)`, [tRace, key()])));
  let okCount = outcomes.filter((o) => o.status === 'fulfilled').length;
  let uniq = outcomes.filter((o) => o.status === 'rejected' && /one_open_per_tower_type/u.test(o.reason.constraint ?? '')).length;
  record('20 parallel creations of an open defense for one tower: exactly 1 succeeds, 19 hit the unique index', okCount === 1 && uniq === 19, `ok=${okCount} unique=${uniq}`);
  const tRace2 = await T('N-RACE2');
  outcomes = await Promise.allSettled(Array.from({ length: 20 }, (_u, i) => pool.query(
    `insert into family_tower_defenses (tower_id,title,status,priority,starts_at,timezone,phase,wave,created_by_family_member_id,minimum_guard_count,recommended_guard_count,maximum_guard_count,event_projection_key,activity_type,metadata)
     values ($1,'race2','scheduled','high','2026-12-03T10:00:00Z','Europe/Kyiv','planning',1,'p1',1,1,3,$2,$3,'{}'::jsonb)`, [tRace2, key(), i % 2 ? 'capture' : 'defense'])));
  okCount = outcomes.filter((o) => o.status === 'fulfilled').length;
  record('20 parallel creations (10 capture + 10 defense) for one tower: exactly 2 succeed (one per type)', okCount === 2, `ok=${okCount}`);

  // double confirmation of a result
  const tConf = await T('O-CONFIRM');
  const confId = (await ins(tConf, { status: 'awaiting_result' })).rows[0].id;
  const confirms = await Promise.all(Array.from({ length: 10 }, (_u, i) => pool.query(
    `update family_tower_defenses set status='completed', result=$2, completed_by_family_member_id='p1', completed_at=now()
      where id=$1 and status='awaiting_result' returning result`, [confId, i % 2 ? 'lost' : 'defended'])));
  const winners = confirms.filter((q) => q.rowCount === 1);
  const finalRow = (await c.query('select status, result from family_tower_defenses where id=$1', [confId])).rows[0];
  record('10 parallel confirmations of one result: exactly 1 wins, the stored result is the winner\'s', winners.length === 1 && finalRow.result === winners[0].rows[0].result && finalRow.status === 'completed', `winners=${winners.length} final=${finalRow.result}`);
  x = await rejects(pool.query(`update family_tower_defenses set result='${finalRow.result === 'lost' ? 'defended' : 'lost'}' where id=$1`, [confId]), /terminal_immutable|cannot change/u);
  record('a late unconditional re-confirmation is rejected by the trigger as well', x.rejected, x.message);

  // ---- holdings
  const tH = []; for (let i = 1; i <= 8; i += 1) tH.push(await T(`HOLD-${i}`));
  const holdInsert = (client, towerId, slot) => client.query(
    `insert into family_tower_holdings (tower_id, slot, acquired_by_family_member_id) values ($1,$2,'p1')`, [towerId, slot]);
  for (let s = 1; s <= 3; s += 1) await holdInsert(pool, tH[s - 1], s);
  x = await rejects(holdInsert(pool, tH[3], 1), /one_held_per_slot/u);
  record('a held slot cannot be taken twice', x.rejected, x.message);
  await c.query(`update family_tower_holdings set status='released', released_at=now(), release_reason='manual_correction' where slot=3 and status='held'`);
  x = await rejects(holdInsert(pool, tH[0], 3), /one_held_per_tower/u);
  record('a tower cannot be held twice (even into a free slot)', x.rejected, x.message);
  await holdInsert(pool, tH[2], 3);
  x = await rejects(c.query(`insert into family_tower_holdings (tower_id, slot) values ($1, 4)`, [tH[4]]), /slot_check|check/u);
  record('slot 4 does not exist (maximum three)', x.rejected, x.message);
  x = await rejects(c.query(`insert into family_tower_holdings (tower_id, slot, status) values ($1, 1, 'released')`, [tH[5]]), /check/u);
  record('a released holding must have released_at and a reason', x.rejected, x.message);
  await c.query(`update family_tower_holdings set status='released', released_at=now(), release_reason='lost_defense' where tower_id=$1`, [tH[0]]);
  r = await holdInsert(pool, tH[0], 1).then(() => ({ ok: true })).catch((e) => ({ ok: false, m: e.message }));
  record('after a loss the slot and the tower can be held again; released history is kept', r.ok && (await c.query(`select count(*)::int n from family_tower_holdings where tower_id=$1`, [tH[0]])).rows[0].n === 2, r.m ?? '');
  await c.query(`update family_tower_holdings set status='released', released_at=now(), release_reason='manual_correction' where status='held'`);
  outcomes = await Promise.allSettled(Array.from({ length: 30 }, (_u, i) => holdInsert(pool, tH[i % 8], 1 + (i % 3))));
  const heldNow = (await c.query(`select count(*)::int n from family_tower_holdings where status='held'`)).rows[0].n;
  record('30 parallel raw inserts into the three slots: the database alone never holds more than 3', heldNow <= 3 && heldNow >= 1, `held=${heldNow}`);
  await c.query(`update family_tower_holdings set status='released', released_at=now(), release_reason='manual_correction' where status='held'`);
  async function acquire(towerId) {
    const cl = await pool.connect();
    try {
      await cl.query('begin');
      await cl.query(`select pg_advisory_xact_lock(hashtext('dragon-house:tower-holdings'))`);
      const free = (await cl.query(`select min(s) as slot from generate_series(1,3) s where s not in (select slot from family_tower_holdings where status='held')`)).rows[0].slot;
      if (free === null) { await cl.query('rollback'); return 'no_slot'; }
      await cl.query(`insert into family_tower_holdings (tower_id, slot, acquired_by_family_member_id) values ($1,$2,'p1')`, [towerId, free]);
      await cl.query('commit'); return 'ok';
    } catch (error) { await cl.query('rollback'); return `error ${error.message}`; } finally { cl.release(); }
  }
  const allocation = await Promise.all(tH.map((id) => acquire(id)));
  record('8 parallel captures with the service-style allocation: exactly 3 get a slot, 5 are told there is none, no errors',
    allocation.filter((v) => v === 'ok').length === 3 && allocation.filter((v) => v === 'no_slot').length === 5, allocation.join(','));
  await pool.end();
  racePool = null;

  // ---- rollback
  const keep = await ins(await T('P-ROLLBACK-CAP'), { status: 'scheduled', type: 'capture' });
  r = await tx(c, rollback);
  record('rollback is refused while a capture activity exists, and changes nothing', !r.ok && /capture/u.test(r.message) && snap1.length > 0 && (await c.query(`select 1 from information_schema.columns where table_name='family_tower_defenses' and column_name='activity_type'`)).rows.length === 1, r.message.slice(0, 80));
  // clean to a legacy-representable state
  await c.query(`delete from family_tower_defenses where activity_type = 'capture' or status = 'awaiting_result' or result in ('captured','failed')`);
  r = await tx(c, rollback);
  record('rollback is refused while holdings exist (they would be lost)', !r.ok && /holdings/u.test(r.message), r.message.slice(0, 80));
  await c.query('delete from family_tower_holdings');
  await c.query(`delete from family_tower_defenses where tower_id in (select id from family_towers where tower_code not in ('A-HUB','B-ACTIVE','C-DONE','D-CANC','E-IMPORT')) `);
  await c.query(`delete from family_towers where tower_code not in ('A-HUB','B-ACTIVE','C-DONE','D-CANC','E-IMPORT')`);
  r = await tx(c, rollback);
  record('rollback succeeds once only legacy-representable data remains', r.ok, r.message);
  const cons = (await c.query(`select conname, pg_get_constraintdef(oid) d from pg_constraint where conrelid='family_tower_defenses'::regclass`)).rows;
  const col = (await c.query(`select 1 from information_schema.columns where table_name='family_tower_defenses' and column_name='activity_type'`)).rows.length;
  const trg = (await c.query(`select count(*)::int n from pg_trigger where tgrelid='family_tower_defenses'::regclass and not tgisinternal`)).rows[0].n;
  const hold = (await c.query(`select to_regclass('family_tower_holdings') as t`)).rows[0].t;
  const statusDef = cons.find((x2) => x2.conname === 'family_tower_defenses_status_check')?.d ?? '';
  record('after rollback: column, trigger, holdings table and new constraints are gone; old status/result checks restored',
    col === 0 && trg === 0 && hold === null && !statusDef.includes('awaiting_result') && !cons.some((x2) => /type_result|open_result|completed_result|activity_type/u.test(x2.conname)));
  record('after rollback the legacy fingerprint equals the original', before === await fingerprint());
  x = await rejects(legacyInsert(tHub, { status: 'awaiting_result' }), /status_check/u);
  record('after rollback the old schema rejects awaiting_result again', x.rejected, x.message);
  const rollbackTwice = await tx(c, rollback);
  record('rolling back an already rolled-back schema is a no-op', rollbackTwice.ok, rollbackTwice.message);

  // ======================= DB B: the guard refuses conflicting legacy data =======================
  const b = await createDb('b');
  const cb = b.client;
  await cb.query(`insert into family_members (id, nickname, static_id, role, rank, permissions) values ('p1','p1','p1s','member',4,'[]'::jsonb)`);
  const tB = (await cb.query(`insert into family_towers (tower_code,name,location_label,map_metadata,is_active,metadata) values ('B-DUP','B','B','{}'::jsonb,true,'{}'::jsonb) returning id`)).rows[0].id;
  const legacyB = makeInsert(cb, false);
  await legacyB(tB, { status: 'scheduled' }); await legacyB(tB, { status: 'active' });
  const beforeB = createHash('sha256').update(JSON.stringify((await cb.query('select id,status,result from family_tower_defenses order by id')).rows)).digest('hex');
  let pre = [];
  for (const q of preflight.split(/;\s*\n/u).map((s) => s.replace(/^\s*--.*$/gmu, '').trim()).filter((s) => /^select/iu.test(s)).slice(0, 1)) pre = (await cb.query(q)).rows;
  record('preflight lists the tower that has two open activities', pre.length === 1 && Number(pre[0].open_activities) === 2, JSON.stringify(pre[0] ?? {}).slice(0, 110));
  r = await tx(cb, draft);
  record('the draft refuses to run over duplicate open activities, with an actionable message', !r.ok && /several open activities/u.test(r.message) && /B-DUP/u.test(r.message), r.message.slice(0, 120));
  const colB = (await cb.query(`select 1 from information_schema.columns where table_name='family_tower_defenses' and column_name='activity_type'`)).rows.length;
  const afterB = createHash('sha256').update(JSON.stringify((await cb.query('select id,status,result from family_tower_defenses order by id')).rows)).digest('hex');
  record('the refusal is atomic: no column added, data untouched', colB === 0 && beforeB === afterB);
  await cb.query(`update family_tower_defenses set status='cancelled', result='cancelled', ended_at='2026-12-01T12:00:00Z' where tower_id=$1 and status='scheduled'`, [tB]);
  r = await tx(cb, draft);
  record('after the operator cancels the extra activity the draft applies', r.ok, r.message);
} catch (error) {
  console.log('PROBE ERROR:', error.stack ?? error.message);
  exitCode = 2;
} finally {
  if (racePool) await racePool.end().catch(() => undefined);
  for (const client of openClients) await client.end().catch(() => undefined);
  for (const name of databases) {
    for (let i = 0; i < 100; i += 1) {
      const { rows } = await admin.query('select count(*)::int as n from pg_stat_activity where datname = $1', [name]);
      if (rows[0].n === 0) break;
      await sleep(50);
    }
    await admin.query(`drop database if exists "${name}" with (force)`);
  }
  await admin.end();
}
const failed = results.filter((x) => !x.ok);
console.log(`\nSUMMARY: ${results.length - failed.length}/${results.length} checks passed`);
process.exit(exitCode || (failed.length ? 1 : 0));

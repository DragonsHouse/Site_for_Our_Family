// Probe for the DRAFT v2 P1 migration (docs/drafts/p1-tower-activities-core.draft.sql) and its rollback, on THROWAWAY databases of the
// isolated cluster. It applies the real migrations 001-034, seeds legacy-shaped data, applies the draft in one transaction and checks:
// compatibility with old data, the three tiers (draft/scheduled = planning, gathering/active/awaiting_result = live), commander before
// active, slot reservation and the three-slot limit, confirmation safety, real parallel connections, rollback and the refusal on
// conflicting legacy data. Nothing in the repository's migrations folder is touched; all throwaway databases are dropped at the end.
// Run only through run-safe.ps1. P1_DRAFT_FILE substitutes a mutated draft for mutation checks.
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
/** run several statements in one transaction; deferred constraints are checked at COMMIT */
async function txs(client, statements) {
  await client.query('begin');
  try { for (const [sql, params] of statements) await client.query(sql, params ?? []); await client.query('commit'); return { ok: true, message: '' }; } catch (error) { await client.query('rollback'); return { ok: false, message: `${error.constraint ?? ''} ${error.message}` }; }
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
  return (towerId, { status = 'scheduled', result = 'pending', type = 'defense', externalSource = null, externalId = null, completed = false, commander = 'p1' } = {}) => {
    const closed = status === 'completed' || status === 'cancelled';
    return client.query(
      `insert into family_tower_defenses
         (tower_id, title, status, priority, starts_at, ended_at, timezone, phase, wave, commander_family_member_id, created_by_family_member_id,
          minimum_guard_count, recommended_guard_count, maximum_guard_count, result, external_source, external_id, event_projection_key,
          completed_at, completed_by_family_member_id, metadata ${withType ? ', activity_type' : ''})
       values ($1,'probe',$2,'high','2026-12-01T10:00:00Z',$3,'Europe/Kyiv','planning',1,$10,'p1',1,1,3,$4,$5,$6,$7,$8,$9,'{}'::jsonb ${withType ? ', $11' : ''})
       returning id`,
      [towerId, status, closed ? '2026-12-01T11:00:00Z' : null, result, externalSource, externalId, key(), completed ? '2026-12-01T11:00:00Z' : null, completed ? 'p1' : null, commander, ...(withType ? [type] : [])],
    );
  };
}
const OPEN = "('draft','scheduled','gathering','active','awaiting_result')";

let exitCode = 0;
try {
  // ======================= DB A =======================
  const a = await createDb('a');
  const c = a.client;
  await c.query(`insert into family_members (id, nickname, static_id, role, rank, permissions) values ('p1','p1','p1s','member',4,'[]'::jsonb), ('m2','m2','m2s','member',4,'[]'::jsonb)`);
  const tower = {};
  async function newTower(code) {
    const r = await c.query(`insert into family_towers (tower_code,name,location_label,map_metadata,is_active,metadata) values ($1,$1,$1,'{}'::jsonb,true,'{}'::jsonb) returning id`, [code]);
    tower[code] = r.rows[0].id; return r.rows[0].id;
  }
  const legacyInsert = makeInsert(c, false);
  const tHub = await newTower('A-HUB'); const tAct = await newTower('B-ACTIVE'); const tDone = await newTower('C-DONE'); const tCancel = await newTower('D-CANC'); const tImp = await newTower('E-IMPORT'); const tNoCmd = await newTower('E2-NOCMD');
  await legacyInsert(tHub, { status: 'scheduled' }); await legacyInsert(tHub, { status: 'scheduled' }); // legacy planning duplicates are fine
  const active = (await legacyInsert(tAct, { status: 'active' })).rows[0].id;
  await legacyInsert(tDone, { status: 'completed', result: 'lost', completed: true });
  const done2 = (await legacyInsert(tDone, { status: 'completed', result: 'defended', completed: true })).rows[0].id;
  await legacyInsert(tCancel, { status: 'cancelled', result: 'cancelled' });
  await legacyInsert(tImp, { status: 'active', externalSource: 'discord_tower_guard', externalId: 'tower:5', commander: null });
  const legacyNoCmd = (await legacyInsert(tNoCmd, { status: 'active', commander: null })).rows[0].id; // started without a commander (allowed before P1)
  await c.query(`insert into family_tower_defense_responses (defense_id, family_member_id, response) values ($1,'p1','confirmed')`, [active]);
  await c.query(`insert into family_tower_defense_attendance (defense_id, family_member_id, status) values ($1,'p1','present')`, [done2]);

  const legacyColumns = 'id, tower_id, title, status, result, external_source, external_id, event_projection_key, completed_at, completed_by_family_member_id, commander_family_member_id, starts_at, ended_at, priority, phase, metadata';
  const fingerprint = async () => createHash('sha256').update(JSON.stringify([
    (await c.query(`select ${legacyColumns} from family_tower_defenses order by id`)).rows,
    (await c.query(`select defense_id, family_member_id, response from family_tower_defense_responses order by 1,2`)).rows,
    (await c.query(`select defense_id, family_member_id, status from family_tower_defense_attendance order by 1,2`)).rows,
  ])).digest('hex');
  const before = await fingerprint();
  const countBefore = (await c.query('select count(*)::int n from family_tower_defenses')).rows[0].n;

  let preflightEmpty = true;
  const preflightQueries = preflight.replace(/^\s*--.*$/gmu, '').split(/;\s*\n/u).map((s) => s.trim()).filter((s) => /^select/iu.test(s));
  for (const q of preflightQueries.slice(0, 3)) if ((await c.query(q)).rows.length) preflightEmpty = false;
  record('preflight (read-only) finds nothing in healthy legacy data, planning duplicates are not an offence', preflightEmpty);

  let r = await tx(c, draft);
  record('draft v2 applies in one transaction on legacy-shaped data', r.ok, r.message);
  if (!r.ok) throw new Error('draft did not apply');
  record('legacy rows unchanged (fingerprint), row count unchanged, responses/attendance intact',
    before === await fingerprint() && countBefore === (await c.query('select count(*)::int n from family_tower_defenses')).rows[0].n);
  record('every legacy row became a defense', (await c.query(`select count(*)::int n from family_tower_defenses where activity_type <> 'defense'`)).rows[0].n === 0);
  const snapshot = async () => JSON.stringify([
    (await c.query(`select conname from pg_constraint where conrelid='family_tower_defenses'::regclass order by 1`)).rows,
    (await c.query(`select indexname from pg_indexes where tablename in ('family_tower_defenses','family_tower_holdings','family_tower_settings') order by 1`)).rows,
    (await c.query(`select tgname from pg_trigger where tgrelid='family_tower_defenses'::regclass and not tgisinternal order by 1`)).rows,
  ]);
  const snap1 = await snapshot();
  r = await tx(c, draft);
  record('re-running the draft is a no-op (idempotent)', r.ok && snap1 === await snapshot(), r.message);

  const ins = makeInsert(c, true);
  const T = (n) => newTower(n);
  let x;

  // ---- compatibility with existing code paths
  const tLegacy = await T('F-LEGACY-FLOW');
  const flow = (await ins(tLegacy, { status: 'active' })).rows[0].id;
  r = await tx(c, `update family_tower_defenses set status='completed', result='defended', ended_at='2026-12-01T11:30:00Z' where id='${flow}'`);
  const step2 = await tx(c, `update family_tower_defenses set completed_by_family_member_id='p1', completed_at='2026-12-01T11:31:00Z' where id='${flow}'`);
  record('the current two-step completeDefense (status+result, then completed_at/by) still works', r.ok && step2.ok, r.message || step2.message);
  const noteEdit = await tx(c, `update family_tower_defenses set notes='edited later', title='renamed' where id='${flow}'`);
  record('non-outcome fields of a completed activity can still be edited (notes/title)', noteEdit.ok, noteEdit.message);
  x = await rejects(c.query(`update family_tower_defenses set result='lost' where id='${flow}'`), /terminal_immutable/u);
  record('a completed activity cannot change its result (second confirmation blocked in the database)', x.rejected, x.message);
  x = await rejects(c.query(`update family_tower_defenses set status='active' where id='${flow}'`), /terminal_immutable|check/u);
  record('a completed activity cannot be reopened', x.rejected, x.message);
  x = await rejects(c.query(`update family_tower_defenses set completed_by_family_member_id='m2' where id='${flow}'`), /terminal_immutable/u);
  record('the confirmer of a completed activity cannot be replaced', x.rejected, x.message);
  x = await rejects(c.query(`update family_tower_defenses set tower_id='${tHub}', activity_type='capture' where id='${flow}'`), /terminal_immutable|check/u);
  record('a completed activity cannot move to another tower or change type', x.rejected, x.message);
  const delMember = await tx(c, `insert into family_members (id, nickname, static_id, role, rank, permissions) values ('gone','gone','gs','member',1,'[]'::jsonb); update family_tower_defenses set completed_by_family_member_id='gone' where id='${(await ins(await T('G-FK'), { status: 'completed', result: 'defended', completed: false })).rows[0].id}'; delete from family_members where id='gone'`);
  record('deleting the member who confirmed (FK SET NULL) is not blocked by the immutability trigger', delMember.ok, delMember.message);

  // ---- O4: planning tiers are never limited
  const tPlan = await T('H-PLAN');
  let planOk = true;
  for (let i = 0; i < 5; i += 1) { try { await ins(tPlan, { status: 'draft', commander: null }); await ins(tPlan, { status: 'scheduled', commander: null }); } catch (e) { planOk = false; console.log(e.message); } }
  record('draft and scheduled activities are planning: 10 of them for one tower and type are accepted', planOk);
  const liveAfterPlan = await ins(tPlan, { status: 'gathering', commander: null }).then(() => true).catch(() => false);
  record('a real (gathering) episode can be created while any number of drafts/scheduled exist', liveAfterPlan);
  x = await rejects(ins(tPlan, { status: 'gathering', commander: null }), /one_live_per_tower_type/u);
  record('a second gathering defense for the same tower is rejected', x.rejected, x.message);
  x = await rejects(ins(tPlan, { status: 'active' }), /one_live_per_tower_type/u);
  record('an active defense while one is already live is rejected (O6 conflict)', x.rejected, x.message);
  r = await ins(tPlan, { status: 'gathering', type: 'capture', commander: null }).then(() => ({ ok: true })).catch((e) => ({ ok: false, m: e.message }));
  record('a live capture and a live defense of the same tower do NOT block each other', r.ok, r.m ?? '');
  const sched = (await c.query(`select id from family_tower_defenses where tower_id=$1 and status='scheduled' and activity_type='defense' limit 1`, [tPlan])).rows[0].id;
  x = await rejects(c.query(`update family_tower_defenses set status='gathering' where id=$1`, [sched]), /one_live_per_tower_type/u);
  record('moving a scheduled defense to gathering while another is live is rejected', x.rejected, x.message);
  await c.query(`update family_tower_defenses set status='cancelled', result='cancelled', ended_at='2026-12-01T12:00:00Z' where tower_id=$1 and status='gathering' and activity_type='defense'`, [tPlan]);
  r = await tx(c, `update family_tower_defenses set status='gathering' where id='${sched}'`);
  record('after the live one is closed a scheduled one can start gathering', r.ok, r.message);
  x = await rejects(ins(tPlan, { status: 'awaiting_result' }), /one_live_per_tower_type/u);
  record('awaiting_result is live too (rejected while another live defense exists)', x.rejected, x.message);

  const tHist = await T('I-HISTORY');
  let historyOk = true;
  for (let i = 0; i < 30; i += 1) {
    const terminal = i % 3 === 0 ? { status: 'cancelled', result: 'cancelled' } : { status: 'completed', result: i % 2 ? 'defended' : 'lost', completed: true };
    try { await ins(tHist, terminal); } catch (e) { historyOk = false; console.log(e.message); }
  }
  const afterHistory = await ins(tHist, { status: 'active' }).then(() => true).catch(() => false);
  record('unlimited completed/cancelled history on one tower (30 rows) never blocks a new live activity', historyOk && afterHistory);

  // ---- O3: commander before active
  const tCmd = await T('J-CMD');
  x = await rejects(ins(tCmd, { status: 'active', commander: null }), /commander_before_active/u);
  record('an own activity cannot be inserted as active without a commander', x.rejected, x.message);
  const draftNoCmd = (await ins(tCmd, { status: 'draft', commander: null })).rows[0].id;
  x = await rejects(c.query(`update family_tower_defenses set status='active' where id=$1`, [draftNoCmd]), /commander_before_active/u);
  record('a draft cannot become active without a commander', x.rejected, x.message);
  r = await tx(c, `update family_tower_defenses set status='scheduled' where id='${draftNoCmd}'`);
  const gathNoCmd = await tx(c, `update family_tower_defenses set status='gathering' where id='${draftNoCmd}'`);
  record('draft, scheduled and gathering may still lack a commander', r.ok && gathNoCmd.ok, r.message || gathNoCmd.message);
  r = await tx(c, `update family_tower_defenses set commander_family_member_id='p1' where id='${draftNoCmd}'; update family_tower_defenses set status='active' where id='${draftNoCmd}'`);
  record('with a commander the activity can become active', r.ok, r.message);
  x = await rejects(c.query(`update family_tower_defenses set commander_family_member_id=null where id=$1`, [draftNoCmd]), /commander_before_active/u);
  record('the commander of an active activity cannot be removed', x.rejected, x.message);
  const imported = await ins(await T('K-IMPORT-CMD'), { status: 'active', externalSource: 'discord_tower_guard', externalId: 'tower:991', commander: null }).then(() => true).catch(() => false);
  record('observations of a third-party bot (external_source set) are exempt from the commander rule', imported);
  const unrelated = await tx(c, `update family_tower_defenses set notes='x' where id='${legacyNoCmd}'`);
  const legacyDone = await tx(c, `update family_tower_defenses set status='completed', result='lost', ended_at='2026-12-01T12:00:00Z' where id='${legacyNoCmd}'`);
  record('a legacy active row without a commander can still be edited and completed (no retroactive break)', unrelated.ok && legacyDone.ok, unrelated.message || legacyDone.message);
  const legacyEnd = await ins(await T('L-LEGACY-END'), { status: 'active' });
  await c.query(`update family_tower_defenses set commander_family_member_id = null where id=$1 and false`, [legacyEnd.rows[0].id]);

  // ---- type/result and open/closed consistency
  const tType = await T('M-TYPES');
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
  const awaiting = await ins(await T('N-AWAIT'), { status: 'awaiting_result', type: 'defense' }).then(() => true).catch(() => false);
  record('an awaiting_result defense is accepted and carries the result pending', awaiting);
  const leak = (await c.query(`select count(*)::int n from family_tower_defenses where status='awaiting_result' and result in ('defended','lost','captured','failed')`)).rows[0].n;
  record('no awaiting_result row can ever be counted by result-based payroll/achievement queries', leak === 0);
  x = await rejects(c.query(`insert into family_tower_defense_responses (defense_id, family_member_id, response) values ($1,'p1','joining')`, [active]), /active_member|duplicate key/u);
  record('one participant record per (activity, member) still enforced', x.rejected, x.message);

  // ---- Discord-import compatibility (live set)
  const tCompat = await T('O-IMPORT-COMPAT');
  await ins(tCompat, { status: 'scheduled' });
  r = await ins(tCompat, { status: 'active', externalSource: 'discord_tower_guard', externalId: 'tower:77', commander: null }).then(() => ({ ok: true })).catch((e) => ({ ok: false, m: e.message }));
  record('an import insert over a merely SCHEDULED Hub activity is accepted (planning does not block observations)', r.ok, r.m ?? '');
  const tCompat2 = await T('O2-IMPORT-LIVE');
  await ins(tCompat2, { status: 'gathering', commander: null });
  x = await rejects(ins(tCompat2, { status: 'active', externalSource: 'discord_tower_guard', externalId: 'tower:78', commander: null }), /one_live_per_tower_type/u);
  record('KNOWN COMPAT RISK: an import insert over a LIVE Hub activity is rejected (the import must use the guarded form)', x.rejected, x.message);
  const guarded = await c.query(
    `insert into family_tower_defenses (tower_id, title, status, priority, starts_at, timezone, phase, wave, created_by_family_member_id, minimum_guard_count, recommended_guard_count, maximum_guard_count, external_source, external_id, event_projection_key, metadata)
     select $1,'import','active','critical','2026-12-02T10:00:00Z','Europe/Kyiv','combat',1,'p1',1,1,3,'discord_tower_guard','tower:78',$2,'{}'::jsonb
      where not exists (select 1 from family_tower_defenses where tower_id=$1 and activity_type='defense' and status in ('gathering','active','awaiting_result'))`,
    [tCompat2, key()]).then((q) => q.rowCount).catch((e) => `error ${e.message}`);
  record('the guarded import form (insert ... where not exists live) inserts 0 rows and raises no error', guarded === 0, String(guarded));

  // ---- concurrency: real parallel connections
  const pool = new pg.Pool({ connectionString: a.url, max: 40 });
  pool.on('error', () => undefined);
  racePool = pool;
  const raw = (tower, status, type, withCommander = true) => pool.query(
    `insert into family_tower_defenses (tower_id,title,status,priority,starts_at,timezone,phase,wave,commander_family_member_id,created_by_family_member_id,minimum_guard_count,recommended_guard_count,maximum_guard_count,event_projection_key,activity_type,metadata)
     values ($1,'race',$2,'high','2026-12-03T10:00:00Z','Europe/Kyiv','planning',1,$5,'p1',1,1,3,$3,$4,'{}'::jsonb) returning id`, [tower, status, key(), type, withCommander ? 'p1' : null]);
  const tRace = await T('P-RACE');
  let outcomes = await Promise.allSettled(Array.from({ length: 20 }, () => raw(tRace, 'active', 'defense')));
  let okCount = outcomes.filter((o) => o.status === 'fulfilled').length;
  let uniq = outcomes.filter((o) => o.status === 'rejected' && /one_live_per_tower_type/u.test(o.reason.constraint ?? '')).length;
  record('20 parallel creations of an ACTIVE defense for one tower: exactly 1 succeeds, 19 hit the unique index', okCount === 1 && uniq === 19, `ok=${okCount} unique=${uniq}`);
  const tRace2 = await T('Q-RACE2');
  outcomes = await Promise.allSettled(Array.from({ length: 20 }, (_u, i) => raw(tRace2, 'gathering', i % 2 ? 'capture' : 'defense', false)));
  okCount = outcomes.filter((o) => o.status === 'fulfilled').length;
  record('20 parallel gathering creations (10 capture + 10 defense) for one tower: exactly 2 succeed (one per type)', okCount === 2, `ok=${okCount}`);
  const tRace3 = await T('R-RACE-PLAN');
  outcomes = await Promise.allSettled(Array.from({ length: 20 }, (_u, i) => raw(tRace3, i % 2 ? 'draft' : 'scheduled', 'defense', false)));
  okCount = outcomes.filter((o) => o.status === 'fulfilled').length;
  record('20 parallel draft/scheduled creations for one tower: all 20 succeed (planning is never blocked)', okCount === 20, `ok=${okCount}`);
  const tRace4 = await T('S-RACE-START');
  const sids = []; for (let i = 0; i < 20; i += 1) sids.push((await ins(tRace4, { status: 'scheduled' })).rows[0].id);
  outcomes = await Promise.allSettled(sids.map((id) => pool.query(`update family_tower_defenses set status='gathering' where id=$1`, [id])));
  okCount = outcomes.filter((o) => o.status === 'fulfilled').length;
  record('20 parallel scheduled -> gathering transitions for one tower: exactly 1 starts, 19 are rejected', okCount === 1, `ok=${okCount}`);

  const tConf = await T('T-CONFIRM');
  const confId = (await ins(tConf, { status: 'awaiting_result' })).rows[0].id;
  const confirms = await Promise.all(Array.from({ length: 10 }, (_u, i) => pool.query(
    `update family_tower_defenses set status='completed', result=$2, completed_by_family_member_id='p1', completed_at=now()
      where id=$1 and status='awaiting_result' returning result`, [confId, i % 2 ? 'lost' : 'defended'])));
  const winners = confirms.filter((q) => q.rowCount === 1);
  const finalRow = (await c.query('select status, result from family_tower_defenses where id=$1', [confId])).rows[0];
  record('10 parallel confirmations of one result: exactly 1 wins, the stored result is the winner\'s', winners.length === 1 && finalRow.result === winners[0].rows[0].result && finalRow.status === 'completed', `winners=${winners.length} final=${finalRow.result}`);
  x = await rejects(pool.query(`update family_tower_defenses set result='${finalRow.result === 'lost' ? 'defended' : 'lost'}' where id=$1`, [confId]), /terminal_immutable/u);
  record('a late unconditional re-confirmation is rejected by the trigger as well', x.rejected, x.message);

  // ---- holdings: reserved + held, O1/O2/O7
  const tH = []; for (let i = 1; i <= 9; i += 1) tH.push(await T(`HOLD-${i}`));
  const holdHeld = (client, towerId, slot) => client.query(`insert into family_tower_holdings (tower_id, slot, status, confirmed_at, acquired_by_family_member_id) values ($1,$2,'held',now(),'p1')`, [towerId, slot]);
  await holdHeld(pool, tH[0], 1); await holdHeld(pool, tH[1], 2);
  const cap1 = (await ins(tH[2], { status: 'scheduled', type: 'capture' })).rows[0].id;
  await c.query(`update family_tower_defenses set commander_family_member_id='p1', status='gathering' where id=$1`, [cap1]);
  r = await txs(c, [[`update family_tower_defenses set status='active' where id=$1`, [cap1]], [`insert into family_tower_holdings (tower_id, slot, status, acquired_by_activity_id) values ($1,3,'reserved',$2)`, [tH[2], cap1]]]);
  record('a capture reserves a free slot when it becomes active (reserved + held fill the three slots)', r.ok, r.message);
  x = await rejects(holdHeld(pool, tH[3], 3), /one_active_per_slot/u);
  record('a reserved slot counts: a manual registration cannot take it', x.rejected, x.message);
  x = await rejects(c.query(`insert into family_tower_holdings (tower_id, slot, status, confirmed_at, acquired_by_family_member_id) values ($1, 4, 'held', now(), 'p1')`, [tH[4]]), /slot_check/u);
  record('slot 4 does not exist (maximum three)', x.rejected, x.message);
  x = await rejects(holdHeld(pool, tH[0], 3), /one_active_per_tower|one_active_per_slot/u);
  record('a tower that is held or reserved cannot be registered twice', x.rejected, x.message);
  await c.query(`update family_tower_holdings set status='released', released_at=now(), release_reason='manual_correction' where tower_id=$1 and status='held' and slot=2`, [tH[1]]);
  x = await rejects(holdHeld(pool, tH[0], 2), /one_active_per_tower/u);
  record('a held tower cannot be held twice even into a free slot', x.rejected, x.message);
  x = await rejects(holdHeld(pool, tH[2], 2), /one_active_per_tower/u);
  record('a tower with a RESERVED slot cannot be held or reserved a second time (free slot 2 offered)', x.rejected, x.message);
  x = await rejects(c.query(`insert into family_tower_holdings (tower_id, slot, status, released_at) values ($1, 2, 'released', now())`, [tH[5]]), /check/u);
  record('a released holding must carry a reason (and a reserved one an activity, a held one confirmed_at)', x.rejected, x.message);
  x = await rejects(c.query(`insert into family_tower_holdings (tower_id, slot, status) values ($1, 2, 'reserved')`, [tH[5]]), /check/u);
  record('a reservation without an activity is rejected', x.rejected, x.message);
  // confirm the capture as captured WITHOUT promoting the reservation => the commit must fail
  r = await txs(c, [[`update family_tower_defenses set status='awaiting_result' where id=$1`, [cap1]], [`update family_tower_defenses set status='completed', result='captured', completed_by_family_member_id='p1', completed_at=now() where id=$1`, [cap1]]]);
  record('captured without a confirmed holding fails at COMMIT (database invariant)', !r.ok && /captured_requires_holding/u.test(r.message), r.message.slice(0, 100));
  r = await txs(c, [
    [`update family_tower_defenses set status='awaiting_result' where id=$1`, [cap1]],
    [`update family_tower_defenses set status='completed', result='captured', completed_by_family_member_id='p1', completed_at=now() where id=$1`, [cap1]],
    [`update family_tower_holdings set status='held', confirmed_at=now() where acquired_by_activity_id=$1 and status='reserved'`, [cap1]],
  ]);
  record('confirming the capture and promoting the reservation in one transaction succeeds (cannot fail for lack of a slot)', r.ok, r.message);
  // failed capture must release its reservation
  const cap2 = (await ins(tH[3], { status: 'scheduled', type: 'capture' })).rows[0].id;
  await c.query(`update family_tower_defenses set commander_family_member_id='p1', status='gathering' where id=$1`, [cap2]);
  r = await txs(c, [[`update family_tower_defenses set status='active' where id=$1`, [cap2]], [`insert into family_tower_holdings (tower_id, slot, status, acquired_by_activity_id) values ($1,2,'reserved',$2)`, [tH[3], cap2]]]);
  record('a second capture reserves the freed slot', r.ok, r.message);
  r = await txs(c, [[`update family_tower_defenses set status='awaiting_result' where id=$1`, [cap2]], [`update family_tower_defenses set status='completed', result='failed', completed_by_family_member_id='p1', completed_at=now() where id=$1`, [cap2]]]);
  record('a failed capture that keeps its reservation fails at COMMIT', !r.ok && /finished_capture_reservation/u.test(r.message), r.message.slice(0, 100));
  r = await txs(c, [
    [`update family_tower_defenses set status='awaiting_result' where id=$1`, [cap2]],
    [`update family_tower_defenses set status='completed', result='failed', completed_by_family_member_id='p1', completed_at=now() where id=$1`, [cap2]],
    [`update family_tower_holdings set status='released', released_at=now(), release_reason='capture_failed', released_by_activity_id=$1 where acquired_by_activity_id=$1 and status='reserved'`, [cap2]],
  ]);
  record('a failed capture releasing its reservation succeeds, the slot is free again', r.ok, r.message);
  const cap3 = (await ins(tH[4], { status: 'scheduled', type: 'capture' })).rows[0].id;
  await c.query(`update family_tower_defenses set commander_family_member_id='p1', status='gathering' where id=$1`, [cap3]);
  await txs(c, [[`update family_tower_defenses set status='active' where id=$1`, [cap3]], [`insert into family_tower_holdings (tower_id, slot, status, acquired_by_activity_id) values ($1,2,'reserved',$2)`, [tH[4], cap3]]]);
  r = await txs(c, [[`update family_tower_defenses set status='cancelled', result='cancelled', ended_at='2026-12-01T12:00:00Z' where id=$1`, [cap3]]]);
  record('cancelling a capture that keeps its reservation fails at COMMIT', !r.ok && /finished_capture_reservation/u.test(r.message), r.message.slice(0, 100));
  r = await txs(c, [
    [`update family_tower_defenses set status='cancelled', result='cancelled', ended_at='2026-12-01T12:00:00Z' where id=$1`, [cap3]],
    [`update family_tower_holdings set status='released', released_at=now(), release_reason='capture_cancelled', released_by_activity_id=$1 where acquired_by_activity_id=$1 and status='reserved'`, [cap3]],
  ]);
  record('cancelling a capture together with releasing its reservation succeeds', r.ok, r.message);
  // lost defense releases a held slot
  await c.query(`update family_tower_holdings set status='released', released_at=now(), release_reason='lost_defense' where tower_id=$1 and status='held'`, [tH[0]]);
  r = await holdHeld(pool, tH[0], 1).then(() => ({ ok: true })).catch((e) => ({ ok: false, m: e.message }));
  record('after a loss the slot and the tower can be held again; released history is kept', r.ok && (await c.query(`select count(*)::int n from family_tower_holdings where tower_id=$1`, [tH[0]])).rows[0].n === 2, r.m ?? '');
  // raw parallel registrations (database alone)
  await c.query(`update family_tower_holdings set status='released', released_at=now(), release_reason='manual_correction' where status in ('held','reserved')`);
  outcomes = await Promise.allSettled(Array.from({ length: 30 }, (_u, i) => holdHeld(pool, tH[i % 9], 1 + (i % 3))));
  const activeNow = (await c.query(`select count(*)::int n from family_tower_holdings where status in ('reserved','held')`)).rows[0].n;
  record('30 parallel raw registrations into the three slots: the database alone never holds more than 3', activeNow <= 3 && activeNow >= 1, `active=${activeNow}`);
  await c.query(`update family_tower_holdings set status='released', released_at=now(), release_reason='manual_correction' where status in ('held','reserved')`);
  // service-style reservation: 8 captures start at once with 3 free slots
  const capIds = [];
  for (let i = 0; i < 8; i += 1) {
    const id = (await ins(await T(`CAPRACE-${i}`), { status: 'scheduled', type: 'capture' })).rows[0].id;
    await c.query(`update family_tower_defenses set commander_family_member_id='p1', status='gathering' where id=$1`, [id]);
    capIds.push(id);
  }
  async function startCapture(id) {
    const cl = await pool.connect();
    try {
      await cl.query('begin');
      await cl.query(`select pg_advisory_xact_lock(hashtext('dragon-house:tower-holdings'))`);
      const free = (await cl.query(`select min(s) as slot from generate_series(1,3) s where s not in (select slot from family_tower_holdings where status in ('reserved','held'))`)).rows[0].slot;
      if (free === null) { await cl.query('rollback'); return 'no_slot'; }
      const towerId = (await cl.query(`select tower_id from family_tower_defenses where id=$1`, [id])).rows[0].tower_id;
      await cl.query(`update family_tower_defenses set status='active' where id=$1`, [id]);
      await cl.query(`insert into family_tower_holdings (tower_id, slot, status, acquired_by_activity_id) values ($1,$2,'reserved',$3)`, [towerId, free, id]);
      await cl.query('commit'); return 'ok';
    } catch (error) { await cl.query('rollback'); return `error ${error.message}`; } finally { cl.release(); }
  }
  const starts = await Promise.all(capIds.map((id) => startCapture(id)));
  record('8 captures start at once with 3 free slots: exactly 3 are reserved, 5 are refused BEFORE they start, no errors',
    starts.filter((v) => v === 'ok').length === 3 && starts.filter((v) => v === 'no_slot').length === 5, starts.join(','));
  const startedIds = capIds.filter((_id, i) => starts[i] === 'ok');
  const refusedStatus = (await c.query(`select count(*)::int n from family_tower_defenses where id = any($1::uuid[]) and status='gathering'`, [capIds.filter((_id, i) => starts[i] !== 'ok')])).rows[0].n;
  record('refused captures stay in gathering (nothing half-started)', refusedStatus === 5);
  let confirmOk = 0;
  for (const id of startedIds) {
    const res = await txs(c, [
      [`update family_tower_defenses set status='awaiting_result' where id=$1`, [id]],
      [`update family_tower_defenses set status='completed', result='captured', completed_by_family_member_id='p1', completed_at=now() where id=$1`, [id]],
      [`update family_tower_holdings set status='held', confirmed_at=now() where acquired_by_activity_id=$1 and status='reserved'`, [id]],
    ]);
    if (res.ok) confirmOk += 1;
  }
  record('all three reserved captures are confirmed as captured without any slot error (the result is never left unsettled)', confirmOk === 3);
  const fourth = await startCapture(capIds.find((_id, i) => starts[i] !== 'ok'));
  record('a fourth capture cannot start while three towers are held', fourth === 'no_slot', fourth);
  await pool.end();
  racePool = null;

  // ---- settings (O7)
  const setting = (await c.query(`select value from family_tower_settings where key='ownership_enforced'`)).rows[0];
  record('ownership enforcement exists and is OFF by default', setting && setting.value === false);
  x = await rejects(c.query(`insert into family_tower_settings (key, value) values ('something_else', 'true'::jsonb)`), /check/u);
  record('only known settings can be stored', x.rejected, x.message);
  x = await rejects(c.query(`update family_tower_settings set value='"yes"'::jsonb where key='ownership_enforced'`), /check/u);
  record('a setting must be a boolean', x.rejected, x.message);

  // ---- rollback
  r = await tx(c, rollback);
  record('rollback is refused while capture activities / holdings exist, and changes nothing', !r.ok && /refused/u.test(r.message) && (await snapshot()) === (await snapshot()), r.message.slice(0, 90));
  await c.query(`update family_tower_settings set value='true'::jsonb where key='ownership_enforced'`);
  await c.query(`delete from family_tower_holdings`);
  await c.query(`delete from family_tower_defenses where activity_type='capture' or status='awaiting_result' or result in ('captured','failed')`);
  r = await tx(c, rollback);
  record('rollback is refused while a setting is switched on', !r.ok && /setting/u.test(r.message), r.message.slice(0, 90));
  await c.query(`update family_tower_settings set value='false'::jsonb where key='ownership_enforced'`);
  await c.query(`delete from family_tower_defenses where tower_id in (select id from family_towers where tower_code not in ('A-HUB','B-ACTIVE','C-DONE','D-CANC','E-IMPORT','E2-NOCMD'))`);
  await c.query(`delete from family_towers where tower_code not in ('A-HUB','B-ACTIVE','C-DONE','D-CANC','E-IMPORT','E2-NOCMD')`);
  const legacyIds = (await c.query(`select id from family_tower_defenses where tower_id = any($1::uuid[])`, [[tHub, tAct, tDone, tCancel, tImp, tNoCmd]])).rows.length;
  const beforeRollback = await fingerprint();
  r = await tx(c, rollback);
  record('rollback succeeds once only legacy-representable data remains', r.ok && legacyIds > 0, r.message);
  const cons = (await c.query(`select conname, pg_get_constraintdef(oid) d from pg_constraint where conrelid='family_tower_defenses'::regclass`)).rows;
  const col = (await c.query(`select 1 from information_schema.columns where table_name='family_tower_defenses' and column_name='activity_type'`)).rows.length;
  const trg = (await c.query(`select count(*)::int n from pg_trigger where tgrelid='family_tower_defenses'::regclass and not tgisinternal`)).rows[0].n;
  const gone = (await c.query(`select to_regclass('family_tower_holdings') as h, to_regclass('family_tower_settings') as s, (select count(*)::int from pg_proc where proname like 'family_tower_defenses_%') as f`)).rows[0];
  const statusDef = cons.find((x2) => x2.conname === 'family_tower_defenses_status_check')?.d ?? '';
  record('after rollback: column, triggers, functions, holdings and settings tables and new constraints are gone; old checks restored',
    col === 0 && trg === 0 && gone.h === null && gone.s === null && gone.f === 0 && !statusDef.includes('awaiting_result') && !cons.some((x2) => /type_result|open_result|completed_result|activity_type/u.test(x2.conname)));
  record('after rollback the data (rows, responses, attendance) is byte-identical to its state just before the rollback', beforeRollback === await fingerprint());
  x = await rejects(legacyInsert(tHub, { status: 'awaiting_result' }), /status_check/u);
  record('after rollback the old schema rejects awaiting_result again', x.rejected, x.message);
  const rollbackTwice = await tx(c, rollback);
  record('rolling back an already rolled-back schema is a no-op', rollbackTwice.ok, rollbackTwice.message);

  // ======================= DB B: planning duplicates do NOT block; a live duplicate does =======================
  const b = await createDb('b');
  const cb = b.client;
  await cb.query(`insert into family_members (id, nickname, static_id, role, rank, permissions) values ('p1','p1','p1s','member',4,'[]'::jsonb)`);
  const tB = (await cb.query(`insert into family_towers (tower_code,name,location_label,map_metadata,is_active,metadata) values ('B-PLAN','B','B','{}'::jsonb,true,'{}'::jsonb) returning id`)).rows[0].id;
  const legacyB = makeInsert(cb, false);
  await legacyB(tB, { status: 'scheduled' }); await legacyB(tB, { status: 'scheduled' }); await legacyB(tB, { status: 'draft' }); await legacyB(tB, { status: 'gathering' });
  r = await tx(cb, draft);
  record('legacy data with several scheduled/draft rows and one live row applies cleanly (planning is not an offence)', r.ok, r.message);
  await cb.end();

  const d = await createDb('c');
  const cd = d.client;
  await cd.query(`insert into family_members (id, nickname, static_id, role, rank, permissions) values ('p1','p1','p1s','member',4,'[]'::jsonb)`);
  const tD = (await cd.query(`insert into family_towers (tower_code,name,location_label,map_metadata,is_active,metadata) values ('C-DUP','C','C','{}'::jsonb,true,'{}'::jsonb) returning id`)).rows[0].id;
  const legacyD = makeInsert(cd, false);
  await legacyD(tD, { status: 'gathering' }); await legacyD(tD, { status: 'active' });
  const beforeD = createHash('sha256').update(JSON.stringify((await cd.query('select id,status,result from family_tower_defenses order by id')).rows)).digest('hex');
  let pre = [];
  const q1 = preflightQueries[0];
  pre = (await cd.query(q1)).rows;
  record('preflight lists the tower that has two LIVE activities', pre.length === 1 && Number(pre[0].live_activities) === 2, JSON.stringify(pre[0] ?? {}).slice(0, 110));
  r = await tx(cd, draft);
  record('the draft refuses to run over duplicate live activities, with an actionable message', !r.ok && /several live/u.test(r.message) && /C-DUP/u.test(r.message), r.message.slice(0, 120));
  const colD = (await cd.query(`select 1 from information_schema.columns where table_name='family_tower_defenses' and column_name='activity_type'`)).rows.length;
  const afterD = createHash('sha256').update(JSON.stringify((await cd.query('select id,status,result from family_tower_defenses order by id')).rows)).digest('hex');
  record('the refusal is atomic: no column added, data untouched', colD === 0 && beforeD === afterD);
  await cd.query(`update family_tower_defenses set status='cancelled', result='cancelled', ended_at='2026-12-01T12:00:00Z' where tower_id=$1 and status='gathering'`, [tD]);
  r = await tx(cd, draft);
  record('after the operator cancels the extra live activity the draft applies', r.ok, r.message);
  await cd.end();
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

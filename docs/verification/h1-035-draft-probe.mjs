// Probe for the DRAFT migration 035 (docs/drafts/h1-035-episodes.draft.sql) and its rollback, on a THROWAWAY database
// of the isolated cluster. It applies the real migrations 001-034 to a fresh database, seeds legacy-shaped Discord
// defenses, applies the draft in one transaction and checks the behaviour the plan relies on. Nothing in the repository's
// migrations folder is touched and the throwaway database is dropped at the end. Run only through run-safe.ps1.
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
const draft = readFileSync(resolve(here, '..', 'drafts', 'h1-035-episodes.draft.sql'), 'utf8');
const rollback = readFileSync(resolve(here, '..', 'drafts', 'h1-035-episodes.rollback.sql'), 'utf8');
const results = [];
function record(name, ok, detail = '') {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  |  ' + detail : ''}`);
}
async function rejects(promise, pattern) {
  try { await promise; return { rejected: false, message: '' }; } catch (error) {
    const message = `${error.code ?? ''} ${error.constraint ?? ''} ${error.message}`;
    return { rejected: pattern.test(message), message: message.slice(0, 140) };
  }
}

const admin = new pg.Pool({ connectionString: adminUrl, max: 2 });
const dbName = `h1_035_probe_${randomUUID().slice(0, 8)}_e2e`;
await admin.query(`create database "${dbName}"`);
const dbUrl = new URL(adminUrl); dbUrl.pathname = `/${dbName}`;
const client = new pg.Client({ connectionString: dbUrl.toString() });
await client.connect();
let exitCode = 0;
try {
  // 1. real migrations 001-034
  const migrationsDir = join(backend, 'migrations');
  const files = readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort();
  for (const file of files) await client.query(readFileSync(join(migrationsDir, file), 'utf8'));
  record('real migrations applied to a fresh throwaway database', files.length >= 34 && files.at(-1).startsWith('034'), `${files.length} files, last ${files.at(-1)}`);

  // 2. seed legacy-shaped data
  await client.query(`insert into family_members (id, nickname, static_id, role, rank, permissions) values ('probe-actor','probe-actor','probe-static','member',4,'[]'::jsonb)`);
  const towers = {};
  for (const n of [701, 702, 703]) {
    const r = await client.query(
      `insert into family_towers (tower_code, name, location_label, map_metadata, is_active, external_source, external_id, metadata)
       values ($1,$2,$2,'{}'::jsonb,true,'discord_tower_guard',$3,'{}'::jsonb) returning id`,
      [`PROBE-${n}`, `Tower ${n}`, String(n)],
    );
    towers[n] = r.rows[0].id;
  }
  async function defense(n, { status, key = 'legacy-style', startsAt = '2026-12-04T10:00:00Z', withEpisodeKey = false, keyTag = null }) {
    const ext = `tower:${n}`;
    // keyTag gives the sync/projection keys a different value, so that only the index under test can reject the row.
    const suffix = keyTag ? `:${keyTag}` : key === 'legacy-style' ? '' : `:${key}`;
    const completed = status === 'completed' || status === 'cancelled';
    return client.query(
      `insert into family_tower_defenses
         (tower_id, title, status, priority, starts_at, ended_at, timezone, phase, wave, commander_family_member_id,
          created_by_family_member_id, minimum_guard_count, recommended_guard_count, maximum_guard_count, result,
          external_source, external_id, sync_idempotency_key, event_projection_key, metadata ${withEpisodeKey ? ', episode_key' : ''})
       values ($1,'probe',$2,'high',$3,$4,'Europe/Kyiv','combat',1,'probe-actor','probe-actor',1,1,3,$5,
               'discord_tower_guard',$6,$7,$8,'{}'::jsonb ${withEpisodeKey ? ', $9' : ''}) returning id`,
      [towers[n], status, startsAt, completed ? '2026-12-04T11:00:00Z' : null, status === 'completed' ? 'defended' : status === 'cancelled' ? 'cancelled' : 'pending', ext,
        `discord-tower-guard:${ext}${suffix}`, `tower-defense:discord:${ext}${suffix}`, ...(withEpisodeKey ? [key] : [])],
    );
  }
  await defense(701, { status: 'active' });
  await defense(702, { status: 'completed' });
  await client.query(`insert into family_tower_defenses (tower_id,title,status,priority,starts_at,timezone,phase,wave,commander_family_member_id,created_by_family_member_id,minimum_guard_count,recommended_guard_count,maximum_guard_count,event_projection_key,metadata)
    values ($1,'hub-made','scheduled','high','2026-12-05T10:00:00Z','Europe/Kyiv','planning',1,'probe-actor','probe-actor',1,1,3,'tower-defense:hub-probe','{}'::jsonb)`, [towers[703]]);
  const fingerprint = async () => createHash('sha256').update(JSON.stringify((await client.query(
    `select id, tower_id, status, result, external_id, sync_idempotency_key, event_projection_key from family_tower_defenses order by id`)).rows)).digest('hex');
  const before = await fingerprint();
  const rowsBefore = (await client.query('select count(*)::int as n from family_tower_defenses')).rows[0].n;

  // 3. apply the draft in ONE transaction
  await client.query('begin');
  let applied = true;
  try { await client.query(draft); await client.query('commit'); } catch (error) { applied = false; await client.query('rollback'); console.log('apply error:', error.message); }
  record('draft applies in one transaction', applied);
  if (!applied) throw new Error('draft did not apply');

  record('legacy Discord rows get episode_key=legacy, Hub rows stay null', (await client.query(`select external_source, episode_key from family_tower_defenses order by id`)).rows
    .every((r) => (r.external_source ? r.episode_key === 'legacy' : r.episode_key === null)));
  record('no row added or removed, and ids/keys/status/result are unchanged', rowsBefore === (await client.query('select count(*)::int as n from family_tower_defenses')).rows[0].n && before === await fingerprint());
  const idx = (await client.query(`select indexname from pg_indexes where tablename = 'family_tower_defenses'`)).rows.map((r) => r.indexname);
  record('old one-per-tower index is gone, the two new indexes exist',
    !idx.includes('idx_family_tower_defenses_external_identity') && idx.includes('idx_family_tower_defenses_external_episode') && idx.includes('idx_family_tower_defenses_one_open_episode'));

  // 4. behaviour the plan relies on
  let r = await rejects(defense(701, { status: 'gathering', key: 'msg:A', withEpisodeKey: true }), /one_open_episode/u);
  record('a second OPEN episode for a tower with an active one is rejected', r.rejected, r.message);
  r = await defense(702, { status: 'gathering', key: 'msg:B', withEpisodeKey: true }).then(() => ({ ok: true })).catch((e) => ({ ok: false, m: e.message }));
  record('a new episode after a completed one is accepted (history is kept)', r.ok, r.m ?? '');
  const ep702 = (await client.query(`select count(*)::int as n, count(distinct event_projection_key)::int as k from family_tower_defenses where external_id = 'tower:702'`)).rows[0];
  record('both episodes of tower 702 exist with distinct projection keys (calendar/rewards stay unique)', ep702.n === 2 && ep702.k === 2, JSON.stringify(ep702));
  r = await rejects(defense(702, { status: 'completed', key: 'msg:B', withEpisodeKey: true, keyTag: 'other-keys' }), /idx_family_tower_defenses_external_episode/u);
  record('the same (source, tower, episode_key) twice is rejected by the episode index itself', r.rejected, r.message);
  await client.query(`update family_tower_defenses set status='completed', result='lost', ended_at='2026-12-04T12:30:00Z' where external_id='tower:702' and episode_key='msg:B'`);
  r = await defense(702, { status: 'gathering', key: 'msg:C', withEpisodeKey: true }).then(() => ({ ok: true })).catch((e) => ({ ok: false, m: e.message }));
  record('after the second one is completed a third is accepted', r.ok, r.m ?? '');

  // 5. ledger and candidates
  await client.query(`insert into family_tower_signal_ledger (message_id, tower_number, outcome) values ('m-1', 701, 'applied')`);
  r = await rejects(client.query(`insert into family_tower_signal_ledger (message_id, tower_number, outcome) values ('m-1', 701, 'applied')`), /duplicate key|pkey/u);
  record('a message id can be recorded only once in the ledger', r.rejected, r.message);
  r = await rejects(client.query(`insert into family_tower_signal_ledger (message_id, tower_number, outcome) values ('m-2', 701, 'invented')`), /check/u);
  record('the ledger refuses an unknown outcome', r.rejected, r.message);
  await client.query(`insert into family_tower_episode_candidates (tower_id, signal_message_id, detected_at) values ($1,'m-10','2026-12-05T10:00:00Z')`, [towers[701]]);
  r = await rejects(client.query(`insert into family_tower_episode_candidates (tower_id, signal_message_id, detected_at) values ($1,'m-11','2026-12-05T10:01:00Z')`, [towers[701]]), /one_pending|duplicate key/u);
  record('a second PENDING candidate for the same tower is rejected', r.rejected, r.message);
  r = await rejects(client.query(`insert into family_tower_episode_candidates (tower_id, signal_message_id, detected_at) values ($1,'m-10','2026-12-05T10:02:00Z')`, [towers[702]]), /message|duplicate key/u);
  record('the same signal message cannot become two candidates', r.rejected, r.message);
  r = await rejects(client.query(`insert into family_tower_episode_candidates (tower_id, signal_message_id, detected_at, status) values ($1,'m-12','2026-12-05T10:03:00Z','accepted')`, [towers[702]]), /check/u);
  record('a decided candidate must carry decided_at (and a pending one must not)', r.rejected, r.message);
  await client.query(`update family_tower_episode_candidates set status='dismissed', decided_at=now() where signal_message_id='m-10'`);
  r = await client.query(`insert into family_tower_episode_candidates (tower_id, signal_message_id, detected_at) values ($1,'m-13','2026-12-05T10:04:00Z')`, [towers[701]]).then(() => ({ ok: true })).catch((e) => ({ ok: false, m: e.message }));
  record('after a decision a new pending candidate for the tower is accepted', r.ok, r.m ?? '');

  // 6. idempotent re-run
  const snapshot = async () => JSON.stringify([(await client.query(`select count(*)::int n from family_tower_defenses`)).rows, (await client.query(`select indexname from pg_indexes where tablename in ('family_tower_defenses','family_tower_signal_ledger','family_tower_episode_candidates') order by 1`)).rows]);
  const snapBefore = await snapshot();
  let rerun = true;
  try { await client.query('begin'); await client.query(draft); await client.query('commit'); } catch (error) { rerun = false; await client.query('rollback'); console.log('rerun error:', error.message); }
  record('re-running the draft is a no-op (idempotent)', rerun && snapBefore === await snapshot());

  // 7. rollback: refused while a tower has several episodes, works after they are gone
  let refused = false; let message = '';
  try { await client.query('begin'); await client.query(rollback); await client.query('commit'); } catch (error) { refused = true; message = error.message; await client.query('rollback'); }
  record('rollback is refused while a tower has more than one episode, and changes nothing', refused && /refused/u.test(message) && snapBefore === await snapshot(), message.slice(0, 90));
  await client.query(`delete from family_tower_defenses where external_id = 'tower:702' and episode_key <> 'legacy'`);
  let rolled = true;
  try { await client.query('begin'); await client.query(rollback); await client.query('commit'); } catch (error) { rolled = false; await client.query('rollback'); console.log('rollback error:', error.message); }
  record('rollback succeeds once each tower has a single episode', rolled);
  const after = (await client.query(`select indexname from pg_indexes where tablename = 'family_tower_defenses'`)).rows.map((x) => x.indexname);
  const tables = (await client.query(`select table_name from information_schema.tables where table_name in ('family_tower_signal_ledger','family_tower_episode_candidates')`)).rows;
  const col = (await client.query(`select 1 from information_schema.columns where table_name='family_tower_defenses' and column_name='episode_key'`)).rows;
  record('after rollback: old index back, new indexes/tables/column gone', after.includes('idx_family_tower_defenses_external_identity') && !after.includes('idx_family_tower_defenses_one_open_episode') && tables.length === 0 && col.length === 0);
  r = await rejects(defense(701, { status: 'gathering', key: 'legacy-style', keyTag: 'second-row' }), /idx_family_tower_defenses_external_identity/u);
  record('after rollback the one-per-tower rule is enforced again by the old index', r.rejected, r.message);
} catch (error) {
  console.log('PROBE ERROR:', error.message);
  exitCode = 2;
} finally {
  await client.end().catch(() => undefined);
  for (let i = 0; i < 100; i += 1) {
    const { rows } = await admin.query('select count(*)::int as n from pg_stat_activity where datname = $1', [dbName]);
    if (rows[0].n === 0) break;
    await sleep(50);
  }
  await admin.query(`drop database if exists "${dbName}" with (force)`);
  await admin.end();
}
const failed = results.filter((x) => !x.ok);
console.log(`\nSUMMARY: ${results.length - failed.length}/${results.length} checks passed`);
process.exit(exitCode || (failed.length ? 1 : 0));

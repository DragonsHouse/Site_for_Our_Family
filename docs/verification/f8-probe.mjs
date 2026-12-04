// F8 experiment: how the migration runner behaves with SQL files that contain their own BEGIN/COMMIT.
// Runs ONLY against database f8_probe_e2e in the isolated cluster. Lives outside the repo.
import { createRequire } from 'node:module';
import { mkdirSync, rmSync, writeFileSync, readFileSync } from 'node:fs';

import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const backend = process.env.DH_BACKEND_DIR ?? resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', 'dragon-house-backend');
const root = process.env.DH_E2E_ROOT ?? join(process.env.TEMP ?? '.', 'dh-pg16-e2e');
const require = createRequire(`${backend}\\package.json`);
const pg = require('pg');
const safe = Object.fromEntries(
  readFileSync(`${root}\\safe.env`, 'utf8').split(/\r?\n/u).filter((l) => /^[A-Z0-9_]+=/u.test(l)).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]),
);
const base = new URL(safe.DATABASE_URL);
if (base.hostname !== '127.0.0.1' || base.port !== '57183') throw new Error('refusing: not the isolated cluster');
const admin = new pg.Pool({ connectionString: safe.DATABASE_URL, max: 1 });
await admin.query('drop database if exists f8_probe_e2e');
await admin.query('create database f8_probe_e2e');
await admin.end();
base.pathname = '/f8_probe_e2e';
const url = base.toString();

const { applyPendingMigrations } = await import(`file:///${backend.replaceAll('\\', '/')}/src/db/migrations.ts`);

const notices = [];
async function runCase(name, files) {
  const dir = `${root}\\f8\\migrations`;
  process.chdir(root);
  rmSync(`${root}\\f8`, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  for (const [file, sql] of Object.entries(files)) writeFileSync(`${dir}\\${file}`, sql);
  process.chdir(`${root}\\f8`);
  const pool = new pg.Pool({ connectionString: url, max: 2 });
  pool.on('connect', (client) => client.on('notice', (n) => notices.push(`${name}: ${n.message}`)));
  let error = null;
  let applied = [];
  try {
    applied = await applyPendingMigrations(pool);
  } catch (e) {
    error = String(e.message ?? e).slice(0, 80);
  }
  const tables = (await pool.query("select table_name from information_schema.tables where table_schema='public' and table_name like 'f8_%' order by 1")).rows.map((r) => r.table_name);
  const recorded = (await pool.query('select version from schema_migrations order by 1')).rows.map((r) => r.version);
  await pool.end();
  console.log(`CASE ${name}\n  error=${error}\n  applied=${applied.map((a) => a.version).join(',') || '-'} recorded=${recorded.join(',') || '-'}\n  tables=${tables.join(',') || '-'}`);
}

await runCase('A file wraps BEGIN/COMMIT, succeeds', { '001_a.sql': 'begin;\ncreate table f8_a(id int);\ncommit;\n' });
await runCase('B file wraps BEGIN/COMMIT, fails BEFORE commit', { '002_b.sql': 'begin;\ncreate table f8_b(id int);\nselect 1/0;\ncommit;\n' });
await runCase('C file wraps BEGIN/COMMIT, fails AFTER commit', { '003_c.sql': 'begin;\ncreate table f8_c(id int);\ncommit;\ncreate table f8_c(id int);\n' });
await runCase('D control: no BEGIN/COMMIT, fails midway', { '004_d.sql': 'create table f8_d(id int);\nselect 1/0;\n' });
console.log('\nNOTICES/WARNINGS seen by the client:');
console.log([...new Set(notices)].join('\n'));

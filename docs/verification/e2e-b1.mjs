// Real-backend E2E for Safety Patch B1 (backend process + isolated PostgreSQL). Lives outside the repo.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';

import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const backend = process.env.DH_BACKEND_DIR ?? resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', 'dragon-house-backend');
const root = process.env.DH_E2E_ROOT ?? join(process.env.TEMP ?? '.', 'dh-pg16-e2e');
const require = createRequire(`${backend}\\package.json`);
const pg = require('pg');
const PORT = 58246;
const base = `http://127.0.0.1:${PORT}`;
const results = [];

function record(name, ok, detail = '') {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  |  ' + detail : ''}`);
}

function startServer(extraArgs = []) {
  const child = spawn(process.execPath, ['--import', 'tsx', ...extraArgs, 'src/server.ts'], {
    cwd: backend,
    env: process.env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const output = [];
  child.stdout.on('data', (d) => output.push(String(d)));
  child.stderr.on('data', (d) => output.push(String(d)));
  const exited = new Promise((resolve) => child.on('exit', (code, signal) => resolve({ code, signal })));
  return { child, output, exited };
}

async function waitLive(timeoutMs = 90000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(`${base}/api/health/live`, { signal: AbortSignal.timeout(2000) });
      if (r.ok) return true;
    } catch {}
    await sleep(500);
  }
  return false;
}

async function get(path, token) {
  const r = await fetch(`${base}${path}`, {
    headers: token ? { authorization: `Bearer ${token}` } : {},
    signal: AbortSignal.timeout(8000),
  });
  const text = await r.text();
  return { status: r.status, text };
}

// Never rely on ambient env: read the isolated URL explicitly and refuse anything else.
const safeEnv = Object.fromEntries(
  readFileSync(`${root}\\safe.env`, 'utf8')
    .split(/\r?\n/u)
    .filter((line) => /^[A-Z0-9_]+=/u.test(line))
    .map((line) => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)]),
);
const dbUrl = new URL(safeEnv.DATABASE_URL);
if (dbUrl.hostname !== '127.0.0.1' || dbUrl.port !== '57183' || dbUrl.pathname !== '/dragon_house_e2e') {
  throw new Error('safe.env does not point at the isolated cluster; refusing to continue');
}
const pool = new pg.Pool({ connectionString: safeEnv.DATABASE_URL, max: 2 });
const dbName = (await pool.query('select current_database() as n')).rows[0].n;
if (dbName !== 'dragon_house_e2e') throw new Error(`unexpected database ${dbName}`);

// ---------- A. start + health (task 4.1)
let server = startServer();
const live = await waitLive();
record('4.1 backend process starts and /health/live answers', live);
if (!live) {
  console.log(server.output.join('').slice(-1500));
  process.exit(2);
}
const ready = await get('/api/health/ready');
record('4.1 /health/ready', ready.status === 200, `status=${ready.status} body=${ready.text.slice(0, 160)}`);
const health = await get('/api/health');
const healthJson = JSON.parse(health.text || '{}');
record('4.1 /health does not claim Discord is connected (Discord disabled)', health.status === 200 && healthJson.discordConnected === false && healthJson.discordConfigured === false && healthJson.databaseConnected === true, `status=${health.status} discordConfigured=${healthJson.discordConfigured} discordConnected=${healthJson.discordConnected} databaseConnected=${healthJson.databaseConnected}`);

// ---------- B. forced async route failure on a real DB (task 4.2)
const login = await fetch(`${base}/api/e2e/auth/login`, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ actor: 'owner', rememberMe: false }),
});
const loginBody = await login.json().catch(() => ({}));
const token = loginBody.token ?? loginBody.sessionToken ?? loginBody.accessToken ?? loginBody?.session?.token;
record('4.2 synthetic E2E owner login on isolated DB', login.status === 200 && Boolean(token), `status=${login.status} keys=${Object.keys(loginBody).join(',')}`);

const baseline = await get('/api/family/calendar', token);
record('4.2 baseline authenticated read works', baseline.status === 200, `status=${baseline.status}`);

const tableRow = await pool.query(
  `select table_name from information_schema.tables where table_schema='public' and table_name = 'family_events'`,
);
const table = tableRow.rows[0]?.table_name;
let brokenStatus = null;
let brokenBody = '';
let brokenMs = null;
let stillAlive = false;
let recovered = false;
if (table) {
  await pool.query(`alter table ${table} rename to ${table}_b1probe`);
  try {
    const t0 = Date.now();
    const broken = await get('/api/family/calendar', token);
    brokenMs = Date.now() - t0;
    brokenStatus = broken.status;
    brokenBody = broken.text;
    stillAlive = (await get('/api/health/live')).status === 200;
  } finally {
    await pool.query(`alter table ${table}_b1probe rename to ${table}`);
  }
  recovered = (await get('/api/family/calendar', token)).status === 200;
}
record(
  '4.2 DB failure inside an async route returns a sanitized 500 quickly (no hang)',
  brokenStatus === 500 && brokenMs !== null && brokenMs < 5000,
  `status=${brokenStatus} in ${brokenMs}ms body=${brokenBody.slice(0, 120)}`,
);
record('4.2 response leaks no SQL/table details', !/relation|does not exist|select |family_events|_b1probe/iu.test(brokenBody), '');
record('4.2 process stays alive after the failure', stillAlive);
record('4.2 route recovers after the table is restored', recovered);
const logs1 = server.output.join('');
record('4.2 server logged http_request_failed with metadata only', /http_request_failed/u.test(logs1) && !/_b1probe/u.test(logs1), '');

server.child.kill();
await server.exited;
await sleep(1500);

// ---------- C. fatal process failure -> graceful shutdown, exit code 1 (task 4.3)
const preload = `${root}\\inject-rejection.mjs`;
writeFileSync(preload, "setTimeout(() => { Promise.reject(new Error('b1-probe-rejection with private detail')); }, 12000);\n");
server = startServer(['--import', `file:///${preload.replaceAll('\\', '/')}`]);
const live2 = await waitLive();
const exitInfo = await Promise.race([server.exited, sleep(60000).then(() => ({ code: 'timeout' }))]);
const logs2 = server.output.join('');
const fatalCount = (logs2.match(/fatal_process_failure/gu) ?? []).length;
record('4.3 backend started before the injected rejection', live2);
record('4.3 unhandled rejection exits the process with code 1', exitInfo.code === 1, `exit=${JSON.stringify(exitInfo)}`);
record('4.3 exactly one fatal_process_failure log entry', fatalCount === 1, `count=${fatalCount}`);
record('4.3 fatal log has no error message/stack text', !/private detail|at .*\.ts:/u.test(logs2.split('fatal_process_failure')[1]?.slice(0, 400) ?? ''), '');
console.log('--- fatal/shutdown log lines ---');
console.log(logs2.split('\n').filter((l) => /fatal|shutdown/iu.test(l)).slice(0, 8).join('\n'));

await pool.end();
const failed = results.filter((r) => !r.ok);
console.log(`\nSUMMARY: ${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);

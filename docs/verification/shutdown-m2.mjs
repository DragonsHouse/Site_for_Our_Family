// Real-process check for M2 (bounded shutdown) against the isolated PostgreSQL. Lives in docs/verification; run it
// only through run-safe.ps1 so DISCORD_*/real .env never reach the child. Discord stays disabled, no network.
//
// Why a preload: on Windows a real SIGTERM cannot be delivered to a Node child (it is killed without running
// handlers), so the preload emits the same events in-process: process.emit('SIGTERM') or an unhandled rejection.
// "Hung pool" = the preload checks one client out of the backend's own pool and never returns it, which is exactly
// what makes pg.Pool#end() wait forever.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const backend = process.env.DH_BACKEND_DIR ?? resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', 'dragon-house-backend');
const root = process.env.DH_E2E_ROOT ?? join(process.env.TEMP ?? '.', 'dh-pg16-e2e');
const PORT = 58247;
const base = `http://127.0.0.1:${PORT}`;
const results = [];

function record(name, ok, detail = '') {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  |  ' + detail : ''}`);
}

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
if (process.env.DOTENV_CONFIG_PATH !== `${root}\\safe.env`) {
  throw new Error('run this script through run-safe.ps1 (DOTENV_CONFIG_PATH must be the isolated safe.env)');
}

const trigger = `${root}\\m2-trigger.flag`;
const preloadPath = `${root}\\m2-preload.mjs`;
writeFileSync(
  preloadPath,
  `import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
const require = createRequire(${JSON.stringify(`${backend}\\package.json`)});
const pg = require('pg');
let capturedPool = null;
const originalQuery = pg.Pool.prototype.query;
pg.Pool.prototype.query = function patchedQuery(...args) { capturedPool ??= this; return originalQuery.apply(this, args); };
const timer = setInterval(async () => {
  if (!existsSync(${JSON.stringify(trigger)})) return;
  clearInterval(timer);
  if (process.env.DH_PROBE_HOLD_CLIENT === '1' && capturedPool) await capturedPool.connect();
  if (process.env.DH_PROBE_ACTION === 'sigterm') process.emit('SIGTERM');
  else Promise.reject(new Error('m2-probe-rejection with private detail'));
}, 100);
timer.unref();
`,
);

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

async function scenario({ action, hold, env = {}, maxWaitMs = 30000 }) {
  rmSync(trigger, { force: true });
  const output = [];
  const child = spawn(process.execPath, ['--import', 'tsx', '--import', `file:///${preloadPath.replaceAll('\\', '/')}`, 'src/server.ts'], {
    cwd: backend,
    env: { ...process.env, PORT: String(PORT), LOG_LEVEL: 'info', DH_PROBE_ACTION: action, DH_PROBE_HOLD_CLIENT: hold ? '1' : '0', ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.on('data', (d) => output.push(String(d)));
  child.stderr.on('data', (d) => output.push(String(d)));
  const exited = new Promise((res) => child.on('exit', (code, signal) => res({ code, signal })));
  const live = await waitLive();
  if (!live) {
    child.kill();
    return { live, exit: { code: 'not-started' }, elapsedMs: 0, logs: output.join('') };
  }
  const started = Date.now();
  writeFileSync(trigger, '1');
  const exit = await Promise.race([exited, sleep(maxWaitMs).then(() => ({ code: 'hung' }))]);
  const elapsedMs = Date.now() - started;
  if (exit.code === 'hung') child.kill();
  await sleep(1500);
  rmSync(trigger, { force: true });
  return { live, exit, elapsedMs, logs: output.join('') };
}

const count = (text, re) => (text.match(re) ?? []).length;
const lines = (text) => text.split('\n').filter((l) => /fatal|shutdown/iu.test(l)).slice(0, 8).join('\n');

// 1. healthy SIGTERM: clean exit 0, once, no double pool.end
let r = await scenario({ action: 'sigterm', hold: false });
record('M2-1 healthy SIGTERM exits with code 0', r.exit.code === 0, `exit=${JSON.stringify(r.exit)} after ${r.elapsedMs} ms`);
record('M2-1 shutdown started and completed exactly once', count(r.logs, /backend_shutdown_started/gu) === 1 && count(r.logs, /backend_shutdown_complete/gu) === 1, '');
record('M2-1 no duplicate pool.end warning (M2b)', !/more than once/iu.test(r.logs), '');

// 2. healthy fatal: exit 1, one fatal log, no private detail
r = await scenario({ action: 'reject', hold: false });
record('M2-2 healthy unhandled rejection exits with code 1', r.exit.code === 1, `exit=${JSON.stringify(r.exit)} after ${r.elapsedMs} ms`);
record('M2-2 exactly one fatal_process_failure entry without error text', count(r.logs, /fatal_process_failure/gu) === 1 && !/private detail/u.test(r.logs), '');

// 3. hung pool + SIGTERM: step limit abandons the pool, exit 0 quickly
r = await scenario({ action: 'sigterm', hold: true, env: { SHUTDOWN_STEP_TIMEOUT_MS: '1500', SHUTDOWN_TIMEOUT_MS: '20000' } });
record('M2-3 hung pool: SIGTERM still exits (code 0) within the step limit', r.exit.code === 0 && r.elapsedMs < 10000, `exit=${JSON.stringify(r.exit)} after ${r.elapsedMs} ms`);
record('M2-3 hung pool: shutdown_step_timed_out logged for postgres_pool', /shutdown_step_timed_out[^\n]*postgres_pool/u.test(r.logs), '');
console.log(lines(r.logs));

// 4. hung pool + SIGTERM with a long step limit: the watchdog forces exit 1
r = await scenario({ action: 'sigterm', hold: true, env: { SHUTDOWN_STEP_TIMEOUT_MS: '30000', SHUTDOWN_TIMEOUT_MS: '3000' } });
record('M2-4 hung pool: watchdog forces exit code 1 near the limit', r.exit.code === 1 && r.elapsedMs >= 2500 && r.elapsedMs < 10000, `exit=${JSON.stringify(r.exit)} after ${r.elapsedMs} ms`);
record('M2-4 shutdown_watchdog_fired logged', /shutdown_watchdog_fired/u.test(r.logs), '');

// 5. hung pool + fatal error: restart is not blocked, exit 1 within the limit
r = await scenario({ action: 'reject', hold: true, env: { SHUTDOWN_STEP_TIMEOUT_MS: '30000', SHUTDOWN_TIMEOUT_MS: '3000' } });
record('M2-5 hung pool: fatal error exits with code 1 within the limit', r.exit.code === 1 && r.elapsedMs < 10000, `exit=${JSON.stringify(r.exit)} after ${r.elapsedMs} ms`);
record('M2-5 exactly one fatal_process_failure entry', count(r.logs, /fatal_process_failure/gu) === 1, '');
console.log(lines(r.logs));

rmSync(preloadPath, { force: true });
const failed = results.filter((x) => !x.ok);
console.log(`\nSUMMARY: ${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);

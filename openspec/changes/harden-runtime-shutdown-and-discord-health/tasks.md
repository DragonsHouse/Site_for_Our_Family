# Tasks

Implemented on branch `fix/runtime-shutdown-and-discord-health` (owner approval 2026-12-05). Not merged; merge needs a separate owner decision.

## 1. Evidence

- [x] 1.1 M2 read in code (`server.ts` shutdown / fatal handler): no limit on `pgPool.end()` / Discord disconnect. Reproduced on the old code with the real backend process: after an unhandled rejection with a checked-out (never returned) pool client the process did not exit within 30 s (`docs/verification/shutdown-m2.mjs`, scenario M2-5).
- [x] 1.2 M3: `Events.ShardResume` exists in discord.js 14.27.0 (typings line 6421, `Events.js:170`) and was not handled in `discord-service.ts`. Reproduced with unit tests against the real `Client` event emitter (no network, no token): resume left the status `connecting` / `isConnected` false.
- [x] 1.3 M2b: `db/pool.ts` `registerDatabaseShutdown` registered its own `SIGINT`/`SIGTERM` handlers that call `pool.end()` and `process.exit(0)`, concurrently with the handlers in `server.ts`. Reproduced on the old code: SIGTERM exited after ~0.15 s with `backend_shutdown_started` but no `backend_shutdown_complete`, and `Called end on pool more than once` was logged when the pool was busy. Scope: `docs/runbooks/m2-m3-scope-and-test-plan.md`.

## 2. Implementation

- [x] 2.1 Watchdog and bounded steps via `src/runtime/shutdown.ts` wired in `server.ts`; env `SHUTDOWN_TIMEOUT_MS` (default 15000, clamped 1000..60000) and `SHUTDOWN_STEP_TIMEOUT_MS` (default 5000, clamped 500..30000) in `env.ts`, listed in `.env.example`.
- [x] 2.1b `registerDatabaseShutdown` replaced by `createDatabaseCloser` (idempotent `close()`, no signal handlers, no `process.exit`); the controller is the single owner of signals and exit codes.
- [x] 2.2 `ShardResume` handling (keeps the original `lastConnectedAt`, clears `lastError`, logs `discord_gateway_resumed`) and `isConnected` using the client readiness; an explicit `error` status still wins.

## 3. Verification

- [x] 3.1 Unit tests (fake timers, real `Client` as event emitter): `runtime/shutdown.test.ts`, `db/pool-shutdown.test.ts`, additions in `discord/discord-service.test.ts` and `config/env.test.ts`. Written first; failed on the old code (10 failing tests plus the missing module).
- [x] 3.2 Mutation checks: 11 mutations (remove watchdog, remove per-step race, exit code, exit-once guard, closer idempotence, signals back in pool.ts, remove `ShardResume` handler, `lastConnectedAt` overwrite, ignore explicit error, ignore client readiness, no clamping); each makes at least one test fail.
- [x] 3.3 Real-process check on the isolated PostgreSQL (`docs/verification/shutdown-m2.mjs`, via `run-safe.ps1`): new code 11/11, old code 6/11.
- [x] 3.4 Backend typecheck, lint, full suite in CI mode (`REQUIRE_POSTGRES_TESTS=true`): green locally; GitHub Actions: see the PR.

## 4. Known limits

- Live Discord behaviour (real resume after a network drop) is not exercised: no real token or connection was used. M3 is verified against the event contract of discord.js only.
- A real SIGTERM cannot be delivered to a Node child on Windows; the harness emits the same event in-process. Native signals run in CI (Linux) only through the unit tests, not through the harness.

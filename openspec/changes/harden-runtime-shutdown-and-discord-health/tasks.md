# Tasks

Planning only; implementation after the owner's approval. Not started.

## 1. Evidence

- [x] 1.1 M2 read in code (`server.ts:53-72`, `:76-91`): no timeout on `pgPool.end()` / Discord disconnect. Not reproduced by running a hung client.
- [x] 1.2 M3: `Events.ShardResume` exists in discord.js 14.27.0 (typings line 6421, `Events.js:170`) and is not handled in `discord-service.ts`. Not reproduced against a live gateway.

- [x] 1.3 M2b: `db/pool.ts` `registerDatabaseShutdown` registers its own `SIGINT`/`SIGTERM` handlers that call `pool.end()` and `process.exit(0)`, concurrently with the handlers in `server.ts` (single caller `server.ts:30`). Not reproduced by running a process. Exact scope and test plan: `docs/runbooks/m2-m3-scope-and-test-plan.md`.

## 2. Implementation (after approval)

- [ ] 2.1 Watchdog and bounded steps via `src/runtime/shutdown.ts` wired in `server.ts`; env `SHUTDOWN_TIMEOUT_MS` and `SHUTDOWN_STEP_TIMEOUT_MS` with clamping in `env.ts`.
- [ ] 2.1b Remove the duplicate signal handlers and `process.exit` from `registerDatabaseShutdown` (return `close()` for the controller).
- [ ] 2.2 `ShardResume` handling and `isConnected` using the client readiness.

## 3. Verification

- [ ] 3.1 Unit tests (fake timers, fake Discord client) as in design.md; each guard mutation-checked.
- [ ] 3.2 Process harness check with a held database client on the isolated PostgreSQL; mutation check by removing the watchdog.
- [ ] 3.3 Backend typecheck, lint, full suite in CI mode, GitHub Actions.

# Tasks

Planning only; implementation after the owner's approval. Not started.

## 1. Evidence

- [x] 1.1 M2 read in code (`server.ts:53-72`, `:76-91`): no timeout on `pgPool.end()` / Discord disconnect. Not reproduced by running a hung client.
- [x] 1.2 M3: `Events.ShardResume` exists in discord.js 14.27.0 (typings line 6421, `Events.js:170`) and is not handled in `discord-service.ts`. Not reproduced against a live gateway.

## 2. Implementation (after approval)

- [ ] 2.1 Watchdog and bounded steps in `server.ts`; env `SHUTDOWN_TIMEOUT_MS` with clamping in `env.ts`.
- [ ] 2.2 `ShardResume` handling and `isConnected` using the client readiness.

## 3. Verification

- [ ] 3.1 Unit tests (fake timers, fake Discord client) as in design.md; each guard mutation-checked.
- [ ] 3.2 Process harness check with a held database client on the isolated PostgreSQL; mutation check by removing the watchdog.
- [ ] 3.3 Backend typecheck, lint, full suite in CI mode, GitHub Actions.

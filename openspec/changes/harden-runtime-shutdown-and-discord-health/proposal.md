# Proposal

## Why

Two small runtime defects found in the final review of PR #2:

**M2. A fatal failure can hang instead of exiting.** `server.ts:53-72`: only `server.close` has a timeout. `discordService.disconnect()` and `pgPool.end()` have none, and `terminateAfterFatalFailure` waits for the whole shutdown before `process.exit(1)`. `pg.Pool.end()` waits for checked-out clients; a client held by a long query or by a reconciliation waiting on the advisory lock keeps the process alive. A supervisor then never restarts it. SIGTERM/SIGINT have the same exposure.

**M3. Discord health reports "not connected" after a resumed session.** `discord-service.ts:85-104` handles ready, reconnecting, disconnect, shard-ready and error, but not `Events.ShardResume` (exists in the installed discord.js 14.27.0: `typings/index.d.ts:6421`). After a normal reconnect that resumes the session the state stays `connecting` and `/health` shows `discordConnected: false` while the bot works. Only health reads the flag, so behaviour is unaffected, but monitoring is misleading.

## What Changes

- Bound every shutdown step and add a hard exit watchdog (default 15 s, configurable).
- Handle `ShardResume` and make the connected flag robust by also consulting the client's real readiness.

Design and plan only; no code is changed until approval.

## Capabilities

### New Capabilities
- `bounded-process-shutdown`: shutdown and fatal-failure exit are time-bounded.
- `discord-health-accuracy`: Discord connection state reflects the real gateway state after resume.

### Modified Capabilities
<!-- None: extends http-failure-containment and discord-gateway-lifecycle from verify-safety-patch-b1 -->

## Impact

- `dragon-house-backend/src/server.ts`, `src/discord/discord-service.ts`, `src/config/env.ts` (one optional setting), tests, `docs/verification/e2e-b1.mjs` (new check).
- No schema change, no API change. Estimated effort about half a day.

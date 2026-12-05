# Design

## Context

See proposal.md. Current code: `server.ts` `shutdown()` awaits Discord disconnect, then `server.close` (10 s timer), then `pgPool.end()`; `terminateAfterFatalFailure` logs, calls `shutdown('fatal_error')`, then `process.exit(1)` in `.finally`. `DiscordService.isConnected` returns `state.status === 'connected'`.

## Decisions

### D1 (M2). Watchdog first, bounded steps second
- On the first fatal failure (and on SIGTERM/SIGINT) start `setTimeout(() => process.exit(1), SHUTDOWN_TIMEOUT_MS)` **before** awaiting anything. Default 15 000 ms, env `SHUTDOWN_TIMEOUT_MS` (clamped 1 000..60 000). The timer is not `unref`ed away from firing: it only must not keep a healthy exit waiting, so it is cleared on normal completion.
- Wrap `discordService.disconnect()` and `pgPool.end()` in `Promise.race` with their own 5 s limit and log `shutdown_step_timed_out { step }`.
- Exit codes unchanged: fatal → 1; SIGTERM/SIGINT completed in time → 0; watchdog fired → 1.
- Alternative rejected: only shortening `pgPool.end()`, because any other hung step (Discord, an unforeseen handle) would still hang the process.

### D2 (M3). Handle resume, derive from the client
- Add `Events.ShardResume` → status `connected`, keep the original `lastConnectedAt`, clear `lastError`, log `discord_gateway_resumed { shardId, replayedEvents }`.
- Make `isConnected` true when the stored status is `connected` **or** the discord.js client reports ready (`client.isReady()`), so a missed event cannot leave a false negative. A real disconnect still turns the stored status to `error`.
- `Events.ShardReconnecting` keeps `connecting`; `ShardDisconnect` keeps `error`.

## Risks / Trade-offs

- A watchdog could cut a legitimate slow shutdown short → 15 s default, configurable, and logged.
- `isReady()` can stay true briefly during a disconnect → the stored `error` status wins for the explicit disconnect event; documented in the spec.

## Test Plan

- Unit (fake timers): slow `pool.end` → exit code 1 at the watchdog; fast shutdown → no forced exit; `SHUTDOWN_TIMEOUT_MS` clamping.
- Process harness (extends `docs/verification/e2e-b1.mjs`, isolated PostgreSQL): hold a client with `pg_advisory_lock`, inject an unhandled rejection, assert exit code 1 within the limit and one `fatal_process_failure` log entry. Mutation check: remove the watchdog → the check must fail by timeout.
- DiscordService unit with a fake client (EventEmitter): sequence ready → disconnect → reconnecting → resume ⇒ connected; disconnect alone ⇒ not connected; resume without prior ready ⇒ connected.
- Live behaviour is not exercised (no Discord connection in tests).

## Open Questions

- Preferred default for the watchdog (15 s proposed).

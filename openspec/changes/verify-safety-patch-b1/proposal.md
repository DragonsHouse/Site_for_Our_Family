# Proposal

## Why

Safety Patch B1 (branch `security/safety-patch-b1`, base `191a441dbb995492c5bc480149f13598993e5d4f`) is implemented locally as 34 modified and 3 new backend files, but it is uncommitted and has only been exercised by unit tests. It changes concurrency-sensitive behavior (Discord action claiming, Tower Defense reconciliation, process-level failure handling). Those paths must be proven against an isolated PostgreSQL instance and a real-backend E2E run before the patch is committed, so that regressions in Quant RP Helper, Ember Gate and Tower Defense terminal states are ruled out.

## What Changes

This change does not add product features. It records the behavior B1 is intended to guarantee as testable requirements, and defines the verification work still owed:

- Atomic, idempotent claiming of Discord button actions; duplicate and in-flight interactions never run a handler twice.
- Safe Discord interaction handling: acknowledgement/reply failures are logged and never crash the process; duplicate interaction ids are ignored.
- Discord gateway lifecycle state (connected / reconnecting / disconnected / error) reflected in service state.
- Express 4 async route failures are forwarded to a single error handler with a sanitized JSON body; fatal process failures shut down gracefully and exit non-zero.
- Tower Defense reconciliation from Discord never overwrites terminal states, newer data, locally edited records or Hub-owned cooldowns, and is serialized by a database-level lock.
- Verification plan: isolated PostgreSQL (no Docker, never the development DB), concurrency tests, real-backend E2E, and regression checks for Quant RP Helper and Ember Gate.

No **BREAKING** API changes are intended. Error responses on unhandled route failures are normalized to `{ "error": "internal_error" | "request_failed" }`; this must be confirmed against the frontend before commit.

## Capabilities

### New Capabilities
- `discord-interaction-idempotency`: atomic claim of Discord actions, duplicate handling, safe replies.
- `discord-gateway-lifecycle`: observable connection state of the Discord gateway client.
- `http-failure-containment`: async route error forwarding, sanitized error responses, graceful fatal shutdown.
- `tower-defense-discord-reconciliation`: ordering, terminal-state protection, Hub-ownership and serialization rules for Discord-driven Tower Defense sync.

### Modified Capabilities
<!-- None: openspec/specs/ is empty; these are the first specs for the project. -->

## Impact

- Code (uncommitted, 37 files): `dragon-house-backend/src/discord/*`, `src/tower-defense/*`, `src/http/async-router.ts` (+test), `src/app.ts`, `src/server.ts`, and 21 route files switched to the async router.
- Database: relies on `discord_orchestration_actions.idempotency_key` uniqueness (`ON CONFLICT DO NOTHING`) and `pg_advisory_xact_lock`. No new migration is evident in the diff; to be confirmed during verification.
- Not touched by this change: Quant RP Helper, Ember Gate, `main`, production data, real Discord roles/channels.
- Constraint: NO COMMIT / NO PUSH on B1 until final review is approved by the owner.

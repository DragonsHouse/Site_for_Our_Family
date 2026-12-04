# Design

## Context

B1 is an uncommitted working-tree patch on `security/safety-patch-b1` (HEAD = base checkpoint `191a441`). See proposal.md for motivation. The patch already contains code and unit tests (`orchestration-repository.test.ts`, `async-router.test.ts`, extended Discord and Tower Defense tests). What does not yet exist is evidence from a real PostgreSQL instance and a real-backend E2E run. This change is the verification wrapper: it fixes the target behavior (specs/) and the proof required before commit.

Constraints:
- NO COMMIT / NO PUSH on B1 until the owner approves final review.
- Windows host, PowerShell, no Docker assumed (repo scripts `db:up` use docker compose and must not be relied on).
- The development database must never be used for verification; E2E scripts (`e2e:db:reset`, `e2e:db:setup`) are destructive and must run only against a throwaway cluster.

## Goals / Non-Goals

**Goals:**
- Prove each requirement in `specs/` with an automated test or a recorded manual check.
- Prove the two concurrency-critical paths on real PostgreSQL: action claim (`ON CONFLICT DO NOTHING`) and reconciliation (`pg_advisory_xact_lock`).
- Confirm no regression in Quant RP Helper and Ember Gate.

**Non-Goals:**
- New product behavior, new migrations, Safety Patch B2/B3 scope (invitations, role hierarchy, treasury integrity).
- Refactoring beyond what verification exposes as a defect.
- Committing, pushing, merging or deploying.

## Decisions

1. **Throwaway PostgreSQL cluster via local binaries (initdb/pg_ctl) on a high port and a temp data dir.** Alternative: Docker (rejected, not available/assumed); reuse dev DB (rejected, destructive scripts and data risk). If no PostgreSQL binaries exist, record a blocker rather than substitute an in-memory fake for the concurrency proofs.
2. **Run `tsc --noEmit`, `eslint` and `vitest run` first as a baseline** before any DB work, after confirming from source that no test connects to the configured development DB.
3. **Concurrency proofs use real parallel connections** (`Promise.all` of N claims on one key; two overlapping reconciliation transactions), asserting exactly-one-winner and sequential-equivalent final state.
4. **Defects found are fixed inside B1 only if small and within B1 scope;** otherwise they become backlog items. Each fix gets a test.
5. **Error-response normalization is verified against the frontend** (`chrome_app/`) for any caller that parses error bodies, because `{error:"internal_error"|"request_failed"}` may differ from previous shapes.

## Risks / Trade-offs

- Wrapping Express router methods by monkey-patching `Router` → risk of altering `next('route')` semantics or 4-arg error middleware detection. Mitigation: dedicated tests for arity-4 handlers, arrays of handlers and double-wrap guard; run the full route suite.
- `processedInteractionIds` is in-memory → duplicates are not detected across restarts or multiple instances. Mitigation: database claim is the authoritative guard; the in-memory set is only a fast path.
- Reconciliation guards compare ISO timestamps as text (`>=` on `metadata->>'lastDiscordMessageAt'`) → correct only for uniform UTC ISO format. Mitigation: add a test with mixed offset formats; if it fails, cast to `timestamptz`.
- Stale-close and edit guards may leave a defense open when the Hub was edited but never re-synced → acceptable fail-safe (never close wrongly), but should be surfaced in the Tower Defense review.
- 21 route files changed mechanically → risk of a missed route still using plain `Router`. Mitigation: grep check that no route imports `Router` as a value.

## Migration Plan

No schema migration is expected. If verification shows `discord_orchestration_actions.idempotency_key` lacks a unique constraint, propose a migration as a separate change (do not create it silently). Rollback of B1 is `git restore`/branch discard and requires owner approval; nothing is committed.

## Open Questions

- Does any PostgreSQL server binary exist on this machine (PATH, `C:\Program Files\PostgreSQL`, scoop/winget)? Determines whether E2E proofs are possible without installing software.
- Which PostgreSQL major version does production target? Needed to choose a matching throwaway cluster.

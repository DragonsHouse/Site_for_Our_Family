# Proposal

## Why

The owner approved (2026-12-06) one tower-management system with two equal interfaces (Family Hub and the Dragon House Bot) over PostgreSQL, independent of a third-party Tower Guard. The first small step (P1 of `redesign-quant-tower-system`) is the **core of Tower Activities**: separate capture and defense activities, an `awaiting_result` state with no side effects, at most one open activity per tower and type with unlimited history, protection against confirming a result twice, and at most three confirmed holdings.

Verified on the current schema (migrations 001-034): nothing limits open activities per tower (three open Hub-created defenses on one tower are accepted), a result can be overwritten by two concurrent confirmations (`completeDefense` reads the status, then performs two unconditional updates), and the achievements module counts any completed activity as a defense.

## What Changes

- `activity_type` (`defense` default | `capture`), status `awaiting_result`, results `captured` | `failed`, tied to the type.
- Unique index: at most one open activity per `(tower, activity_type)`; completed and cancelled rows are history and never limited.
- Consistency checks: an open activity always has result `pending`; a completed one always has a final result.
- Database trigger: a completed or cancelled activity cannot change its status, result, type, tower or confirmation.
- `family_tower_holdings`: at most three held towers, one slot per tower, unlimited released history.
- Service: atomic, idempotent `end` and `confirm-result`; legacy `complete` keeps working; holdings change in the same transaction as the confirmation.
- Compatibility work on consumers (achievements, calendar, Discord labels, Tower Guard import, route enums, frontend types, `db:verify`).

## Capabilities

### New Capabilities
- `tower-activity-core`: activity type, statuses, results, open-activity rule, confirmation safety.
- `tower-holdings-limit`: confirmed holdings, three-slot limit.

### Modified Capabilities
<!-- tower-activities (redesign-quant-tower-system) is realised in phases; this change implements its core. -->

## Impact

- Database: one additive migration (draft in `docs/drafts/p1-tower-activities-core.*.sql`, **not applied**); additive columns/tables/indexes, replacement of two CHECK constraints, one trigger.
- Backend: `tower-defense-service`, both repositories, routes (additive), Discord renderer label, calendar mapping, achievements filter, Tower Guard import guard.
- Frontend: types and one status label; no redesign.
- Contract change (deliberate): creating a second open activity of the same type for a tower returns `409 TOWER_OPEN_ACTIVITY_EXISTS` instead of silently creating a duplicate.
- Depends on: `redesign-quant-tower-system` (D2, D5), PRs up to #8 merged.
- Needs owner decisions: see `docs/design/p1-tower-activities-core-spec.md` section 11 (O1-O9).
- Technical reference with SQL, probe results (52/52 on throwaway databases), risks and test matrix: `docs/design/p1-tower-activities-core-spec.md`.

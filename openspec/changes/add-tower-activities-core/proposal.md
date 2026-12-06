# Proposal

## Why

The owner approved (2026-12-06) one tower-management system with two equal interfaces (Family Hub and the Dragon House Bot) over PostgreSQL, independent of a third-party Tower Guard. The first small step (P1 of `redesign-quant-tower-system`) is the **core of Tower Activities**: separate capture and defense activities, an `awaiting_result` state with no side effects, at most one *live* activity per tower and type with unlimited planning and history, protection against confirming a result twice, and at most three tower holdings that can never be exceeded, not even under parallel requests.

Verified on the current schema (migrations 001-034): nothing limits live activities per tower (three open Hub-created defenses on one tower are accepted), a result can be overwritten by two concurrent confirmations (`completeDefense` reads the status, then performs two unconditional updates), and the achievements module counts any completed activity as a defense.

Owner decisions O1-O9 (2026-12-06) shaped this version: planning (`draft`/`scheduled`) must never block anything (O4); a capture reserves its slot when it starts so a confirmed capture cannot fail for lack of a slot (O2); a commander is required before an activity becomes active (O3); no automatic capture rewards (O5); `409 TOWER_OPEN_ACTIVITY_EXISTS` for a real conflict (O6); strict ownership checks only after the initial holdings are entered (O7); no production database access, not even read-only (O8); migration 035 is not applied (O9).

## What Changes

- `activity_type` (`defense` default | `capture`), status `awaiting_result`, results `captured` | `failed`, tied to the type.
- Three tiers: planning (`draft`, `scheduled`) unlimited; live (`gathering`, `active`, `awaiting_result`) at most one per `(tower, activity_type)`; history (`completed`, `cancelled`) unlimited.
- Consistency checks: an open activity always has result `pending`; a completed one always has a final result.
- Database triggers: a completed or cancelled activity cannot change status, result, type, tower or confirmation; a commander is required before an own activity becomes active; a `captured` result requires a confirmed holding and a finished capture keeps no reservation (deferred, checked at COMMIT).
- `family_tower_holdings` with `reserved | held | released`: three slots, one slot per tower, a reservation made when a capture becomes active, unlimited released history.
- `family_tower_settings.ownership_enforced` (default off) for the strict ownership check (O7).
- Service: atomic, idempotent `end` and `confirm-result`; legacy `complete` keeps working; holding changes in the same transaction; manager endpoints for initial holdings with audit (O1).
- Compatibility work on consumers (achievements, member activity, calendar, Discord labels, Tower Guard import guard, route enums, frontend types, `db:verify`).

## Capabilities

### New Capabilities
- `tower-activity-core`: activity type, tiers, statuses, results, live-activity rule, commander rule, confirmation safety, conflict reporting.
- `tower-holdings-limit`: reserved/held holdings, three-slot limit, initial manual entry, ownership setting.

### Modified Capabilities
<!-- tower-activities (redesign-quant-tower-system) is realised in phases; this change implements its core. -->

## Impact

- Database: one additive migration (draft in `docs/drafts/p1-tower-activities-core.*.sql`, **not applied, not in `migrations/`**); additive column and tables, replacement of two CHECK constraints, partial unique indexes, three triggers.
- Backend: `tower-defense-service`, both repositories, routes (additive), Discord renderer label, calendar mapping, achievements and member-activity filters, Tower Guard import guard.
- Frontend: types, one status label, conflict message; no redesign.
- Contract change (deliberate, O6): creating or starting a second live activity of the same type for a tower returns `409 TOWER_OPEN_ACTIVITY_EXISTS` with the existing activity and a link.
- Out of scope: map, Discord menus, personal KD, salary, NJ, B2/B3, F8/F11, voice bot.
- Technical reference with SQL, probe results (82/82, 12/12 mutants), risks and test matrix: `docs/design/p1-tower-activities-core-spec.md`; implementation plan: `docs/runbooks/p1-implementation-plan.md`.

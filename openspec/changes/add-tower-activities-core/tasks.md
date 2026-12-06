# Tasks

Specification and draft only. No product code is changed, the draft migration is not applied and not in `dragon-house-backend/migrations`.

## 1. Evidence and specification

- [x] 1.1 Verify current schema constraints and consumers (`docs/design/p1-tower-activities-core-spec.md`).
- [x] 1.2 Draft v2 SQL, rollback and read-only preflight in `docs/drafts/p1-tower-activities-core.*.sql`.
- [x] 1.3 Validate the draft on throwaway databases: `docs/verification/p1-core-draft-probe.mjs` (82 checks: legacy compatibility, tiers, commander, reservations, deferred invariants, parallel connections, rollback, refusal on duplicate live activities).
- [x] 1.4 Mutation-check the draft: `docs/verification/p1-core-draft-mutations.mjs` (12/12 mutants caught).
- [x] 1.5 Owner decisions O1-O9 recorded (`docs/DECISIONS.md`).
- [x] 1.6 Final implementation plan: `docs/runbooks/p1-implementation-plan.md`.
- [ ] 1.7 Owner approval of the implementation plan and of moving the draft to `dragon-house-backend/migrations/035_*.sql` (O9: not before).
- [ ] 1.8 Preflight on a database copy supplied by the owner (never on production, O8).

## 2. Implementation (after 1.7; tests first, each guard mutation-checked; sub-PRs, no automatic merge)

- [ ] 2.1 Migration file from the draft; port the probe checks to `*.pg.test.ts`; update `verify-schema.ts`.
- [ ] 2.2 Service and repositories (PostgreSQL and in-memory parity): activity type, tiers, `end`, `confirm-result`, conditional update, legacy `complete`, `PATCH` restrictions, `TOWER_OPEN_ACTIVITY_EXISTS`, `RESULT_ALREADY_CONFIRMED`, `COMMANDER_REQUIRED`, `PLANNED_DUPLICATE` warning.
- [ ] 2.3 Holdings: reserve at capture start, promote/release at confirmation, advisory lock, manager endpoints with audit (initial entry, release, ownership setting).
- [ ] 2.4 Consumers: achievements and member-activity type filter, calendar mapping and `activityType`, Discord status label and conflict reply, guarded Tower Guard import, route enums.
- [ ] 2.5 Frontend types, labels for `awaiting_result`/`captured`/`failed`/`activityType`, conflict card with a link to the existing activity.

## 3. Verification

- [ ] 3.1 Full backend suite in CI mode on PostgreSQL; concurrency tests with real parallel connections.
- [ ] 3.2 Compatibility tests: legacy `complete`, Discord `complete`, import over a live activity, achievements, accounting, calendar.
- [ ] 3.3 Real Playwright run, GitHub Actions green, rollback rehearsal on a throwaway database.

# Tasks

Specification and draft only. No product code is changed, the draft migration is not applied and not in `dragon-house-backend/migrations`.

## 1. Evidence and specification

- [x] 1.1 Verify current schema constraints and consumers (`docs/design/p1-tower-activities-core-spec.md`).
- [x] 1.2 Draft SQL, rollback and read-only preflight in `docs/drafts/p1-tower-activities-core.*.sql`.
- [x] 1.3 Validate the draft on throwaway databases: `docs/verification/p1-core-draft-probe.mjs` (52 checks: legacy compatibility, negatives, parallel connections, rollback, refusal on duplicate open activities).
- [ ] 1.4 Owner decisions O1-O9 (spec section 11).
- [ ] 1.5 Owner approval to move the draft to `dragon-house-backend/migrations/035_*.sql`.
- [ ] 1.6 Owner permission for the read-only preflight on the target database.

## 2. Implementation (after 1.4-1.6; tests first, each guard mutation-checked)

- [ ] 2.1 Migration file from the draft; port the probe checks to `*.pg.test.ts`; update `verify-schema.ts` for the new objects.
- [ ] 2.2 Service and repositories (PostgreSQL and in-memory parity): activity type, statuses, `end`, `confirm-result`, conditional update, legacy `complete`, `PATCH` restrictions, `TOWER_OPEN_ACTIVITY_EXISTS`, `RESULT_ALREADY_CONFIRMED`, `COMMANDER_REQUIRED` for captures.
- [ ] 2.3 Holdings: acquire/release inside the confirmation transaction, advisory lock, manager endpoints with audit.
- [ ] 2.4 Consumers: achievements and member-activity type filter, calendar mapping and `activityType`, Discord status label, guarded Tower Guard import, route enums.
- [ ] 2.5 Frontend types and label for `awaiting_result`, `captured`, `failed`, `activityType`.

## 3. Verification

- [ ] 3.1 Full backend suite in CI mode on PostgreSQL; concurrency tests with real parallel connections.
- [ ] 3.2 Compatibility tests: legacy `complete`, Discord `complete`, import over an open activity, achievements, accounting, calendar.
- [ ] 3.3 Real Playwright run, GitHub Actions green, rollback rehearsal on a throwaway database.

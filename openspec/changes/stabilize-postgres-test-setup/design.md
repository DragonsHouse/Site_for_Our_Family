# Design

## Context

Facts: 17 pre-existing PostgreSQL tests plus the new PG suites read `DRAGON_HOUSE_TEST_DATABASE_URL`, skip when it is unset and each migrate in `beforeAll`. `applyPendingMigrations` opens a transaction per file but takes no lock, so two processes can both see a migration as pending. CI uses `--poolOptions.forks.singleFork` and a fresh service database, so it never races.

## Decisions

1. **`globalSetup` migrates once.** It runs only when `DRAGON_HOUSE_TEST_DATABASE_URL` is set; it first applies the same isolation checks as `loadConfig` (loopback or CI service, database name containing `test`/`e2e` with anchored matching), then `applyPendingMigrations` on one connection. If `REQUIRE_POSTGRES_TESTS=true` and the database is unreachable it fails with the existing explicit message.
2. **Test files do not migrate.** Remove `applyPendingMigrations` from their `beforeAll`; keep helper creation of their own rows.
3. **Advisory lock in the runner is out of scope here** and belongs to `harden-migration-runner-transactions` (it also protects multi-instance production starts); the global setup removes the need for it in tests.
4. **CI:** keep `singleFork` until the parallel run has passed repeatedly; then remove it to shorten the job.

## Risks

- A test that relied on its own migration order → run the full suite serially and in parallel before merging.
- Stale schema in a long-lived developer test database → `globalSetup` migrates forward; documented reset command (`e2e:db:reset`) for a clean start.

## Test Plan

On a **fresh** PostgreSQL 16 cluster: (1) full suite in parallel mode 10 times in a row, 0 failures; (2) serial mode 3 times; (3) with `REQUIRE_POSTGRES_TESTS=true` and no database: explicit failure; (4) unset URL: PG tests skipped, others pass; (5) mutation: re-add a per-file migration with the global step removed → the race must reappear (proves the test of the fix is meaningful); (6) GitHub Actions run.

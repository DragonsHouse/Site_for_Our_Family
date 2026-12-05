# Proposal

## Why

F12. Every PostgreSQL integration test file calls `applyPendingMigrations` in its own `beforeAll`. On a **fresh** database parallel test files migrate concurrently and race (`duplicate key value violates unique constraint "pg_extension_name_index"`, `relation "..." does not exist`). Observed on 2026-12-05 on a clean PostgreSQL 16.16. CI hides it with `--poolOptions.forks.singleFork`, so the whole suite runs serially. A developer running `npm test` against a fresh test database in parallel fails.

## What Changes

- Apply migrations **once** before the suite (vitest `globalSetup`), guarded by the same safety checks as the E2E tools.
- Test files stop migrating themselves; they only assume the schema exists.
- Optionally drop `singleFork` in CI after the parallel run is proven stable.

Not changed: the production migration runner (see `harden-migration-runner-transactions`).

## Capabilities

### New Capabilities
- `test-database-bootstrap`: the test schema is created once, deterministically, before tests run.

### Modified Capabilities
<!-- None -->

## Impact

- `vitest.config.*` (new), a `globalSetup` file, PostgreSQL test files (remove their `applyPendingMigrations`), CI step ordering. No product code. About half a day.
- Related: F11 (line-ending checksums) must be resolved or tolerated first, otherwise a database prepared on another OS fails the checksum comparison.

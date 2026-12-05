# Proposal

## Why

`applyPendingMigrations` opens a transaction, runs the whole SQL file as one query and then records the version. Five of 35 existing migration files (`009`, `011`, `020`, `021`, `022`) contain their own `BEGIN;` / `COMMIT;`. This produces the PostgreSQL warnings `there is already a transaction in progress` and `there is no transaction in progress`.

Experiment (2026-12-05, isolated PostgreSQL 16.16, scratch database, temporary migration files; real migrations untouched):

| Case | Result |
|---|---|
| File wraps `BEGIN/COMMIT`, succeeds | applied and recorded; both warnings appear (harmless) |
| File wraps `BEGIN/COMMIT`, fails before `COMMIT` | full rollback, nothing recorded |
| File wraps `BEGIN/COMMIT`, fails **after** `COMMIT` | the part before `COMMIT` stays applied but the version is **not recorded** (partial migration) |
| Control: no `BEGIN/COMMIT`, fails midway | full rollback |

Additional finding (2026-12-05): the checksum is a hash of the file text, so it depends on line endings. The committed blobs of the migrations use CRLF while a working tree with `core.autocrlf=true` here holds LF; a database migrated from one variant reports `Migration checksum mismatch` when run against the other. A fresh database per environment is unaffected, a shared or restored database is not. The fix belongs to this change: normalise line endings before hashing, or fix them with `.gitattributes`, without altering the stored checksums of applied migrations.

Verdict: the warnings are harmless for today's five files (none has statements after `COMMIT`, all are applied). The mechanism is nevertheless unsafe for future files, and there is a small window between a file's own `COMMIT` and the runner's `INSERT INTO schema_migrations` where a crash would leave an applied but unrecorded migration.

## What Changes

- The runner SHALL execute each migration atomically together with its `schema_migrations` record.
- Standalone top-level `BEGIN;` and `COMMIT;` lines are neutralised **at execution time** only; applied files and their checksums are not modified.
- A guard test fails when a new migration (version greater than the current latest) contains its own transaction control statements.
- A regression test reproduces case C and proves a failing migration leaves no partial schema and no record.

Not changed: any applied migration file, the checksum algorithm, the migration order.

## Capabilities

### New Capabilities
- `migration-runner-atomicity`: a migration and its version record are applied together or not at all.

### Modified Capabilities
<!-- None -->

## Impact

- `dragon-house-backend/src/db/migrations.ts` and its tests; CI unaffected except for the new tests.
- Risk: neutralising `BEGIN/COMMIT` must not alter statements that cannot run inside a transaction (none of the 35 files use `CREATE INDEX CONCURRENTLY` or `VACUUM`; to be verified by a test that scans for them).
- Requires owner approval because it changes the migration mechanism.

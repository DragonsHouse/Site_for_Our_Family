# Design

## Context

See proposal.md for the experiment. `src/db/migrations.ts` calls `client.query('begin')`, `client.query(migration.sql)`, then inserts into `schema_migrations` and calls `commit`. A file's own `COMMIT` ends the runner's transaction early.

## Goals / Non-Goals

**Goals:** atomic apply+record; no edits to applied files; clear failure for new non-compliant files.
**Non-Goals:** rewriting history of the 35 applied migrations; changing checksum; online/concurrent index builds.

## Decisions

1. **Neutralise at execution time.** Before sending `migration.sql`, remove lines that consist only of `BEGIN;`, `BEGIN TRANSACTION;`, `START TRANSACTION;` or `COMMIT;` (case-insensitive, outside string literals and dollar-quoted bodies). The checksum keeps hashing the original file, so verification of applied migrations is unchanged. Alternative considered: execute inside a `SAVEPOINT` (rejected: a file's `COMMIT` still destroys the savepoint context); alternative: edit the five files (rejected: breaks checksums and the owner's rule not to rewrite applied migrations).
2. **Detection must be conservative.** If a `BEGIN`/`COMMIT` appears anywhere that is not a standalone top-level line (for example inside a `DO $$ ... $$` block where `BEGIN` is PL/pgSQL syntax), it is left untouched. A unit test with such a body proves it.
3. **Guard for the future.** A test lists migration files with version > the latest known (`034`) and fails when they contain top-level transaction control statements.
4. **Verification** on a throwaway cluster: re-run the four experiment cases; run all 35 real migrations from scratch and compare the resulting schema (`pg_dump --schema-only`) before and after the change.

5. **F11 (line endings).** Compute two hashes when verifying an applied migration: of the text as read and of the same text with CRLF normalised to LF; accept the migration if the stored checksum equals either. Record the LF-normalised hash for new migrations. A `.gitattributes` rule (`*.sql text eol=lf`) is added only after confirming it does not change the stored checksums of the 35 applied migrations in any environment that has them. Alternative rejected: rewriting stored checksums (touches applied state).
6. **Concurrent starts.** Take `pg_advisory_lock` around the whole apply loop so two instances cannot migrate simultaneously (also removes the test race at its source; the test side is `stabilize-postgres-test-setup`).

## Verification plan (F8, F11)

On a throwaway PostgreSQL 16 cluster: (a) the four experiment cases of `f8-probe.mjs` (success, fail before own COMMIT, fail after own COMMIT, control) all leave no partial schema and no record; (b) all 35 real migrations from scratch produce an identical `pg_dump --schema-only` before and after the change; (c) a database migrated from CRLF files and one from LF files both pass `db:migrate:status` after the change; (d) checksums of the 35 applied migrations are unchanged; (e) a guard test rejects top-level `BEGIN/COMMIT` in any migration newer than `034`; (f) two runner processes started together apply each migration once; (g) mutation: remove the neutralisation → case C must fail.

## Risks / Trade-offs

- A statement that cannot run inside a transaction would now fail → test scans all files; none expected.
- Differences in the resulting schema → schema dump comparison; any difference blocks the change.

## Migration Plan

Pure code change; no database migration. Rollback is a code revert.

## Open Questions

- Should the runner also take an advisory lock so two instances cannot migrate simultaneously? (Out of scope; note for the owner.)

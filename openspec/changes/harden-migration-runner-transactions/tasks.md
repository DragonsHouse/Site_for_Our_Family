# Tasks

Planning only: the owner has not approved changing the migration mechanism. Nothing below is implemented.

## 1. Evidence and approval

- [x] 1.1 Reproduce the behaviour on an isolated PostgreSQL with temporary migration files (cases A-D). Evidence recorded in proposal.md; real migrations untouched.
- [ ] 1.2 Owner approves changing `src/db/migrations.ts`.

## 2. Implementation (after approval)

- [ ] 2.1 Neutralise standalone top-level transaction control lines at execution time; keep checksums on the original text. Verify: unit tests for plain files, files with `DO $$ BEGIN ... END $$` bodies and string literals.
- [ ] 2.2 Regression tests on PostgreSQL for cases A-D; case C must leave no table and no record.
- [ ] 2.3 Guard test for new migrations containing transaction control statements.
- [ ] 2.4 Scan test: no existing migration uses statements that cannot run in a transaction.
- [ ] 2.6 Line endings: decide between normalising before hashing and a `.gitattributes` rule; prove with a test that CRLF and LF variants of the same migration give the same checksum and that checksums of the 35 applied migrations are unchanged.
- [ ] 2.5 Schema comparison: apply all 35 migrations from scratch before/after the change and compare `pg_dump --schema-only`; verify identical.

# Tasks

Planning only; not started.

## 1. Evidence

- [x] 1.1 F12 observed on a fresh PostgreSQL 16.16 with parallel files (errors `pg_extension_name_index`, `relation ... does not exist`); CI avoids it via `singleFork`.

## 2. Implementation (after approval)

- [ ] 2.1 Vitest `globalSetup` with safety checks and single migration.
- [ ] 2.2 Remove per-file migrations from PostgreSQL test files.
- [ ] 2.3 Decide on removing `singleFork` in CI after repeated green parallel runs.

## 3. Verification

- [ ] 3.1 The six checks of the test plan in design.md, including the mutation that reintroduces the race.
- [ ] 3.2 F11 resolved or tolerated before relying on a pre-migrated database.
- [ ] 3.3 GitHub Actions run.

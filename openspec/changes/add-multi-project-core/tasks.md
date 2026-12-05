# Tasks

This is a planning change: nothing here is implemented. Implementation starts only after the owner approves it, after B1 is merged and after B2/B3 define rights and payout invariants.

## 1. Decisions and prerequisites

- [ ] 1.1 Owner answers the open questions in design.md (shared vs per-project news/rules, family vs game rank, cross-project transfers, guild-to-project cardinality, who creates projects); record them in `docs/DECISIONS.md`.
- [ ] 1.2 B1 approved and merged; B2 (rights hierarchy) and B3 (payout integrity) specs reviewed for a project dimension. Verify by linking the archived changes.

- [x] 1.3a M-1 answered 2026-12-05: all current data belongs to Quant. **Whole change deferred until Quant is stabilised; nothing below is started.**
- [ ] 1.3 Owner answers M-2 (manual transfers), and decides whether news/rules are shared; supply or decline the NJ quest bot code (licence check first).
- [x] 1.4 ERD, migration strategy and UI architecture drafted in `docs/design/multi-project-quant-nj.md` (design only, nothing applied).

## 2. Schema expansion (new migration files only, applied files are never edited)

- [ ] 2.1 Migration: `game_projects`, `family_member_project_profiles`, `game_project_discord_settings`, default project row. Verify on a throwaway cluster: `db:migrate`, `db:verify`, checksum of earlier migrations unchanged.
- [ ] 2.2 Migration: nullable `project_id` plus FK and index on the 39 project-scoped tables. Verify: row counts unchanged, no lock longer than an agreed threshold on a data volume similar to production.
- [ ] 2.3 Backfill batches to the default project and profiles from existing members. Verify: zero NULL `project_id`, profile count equals member count, idempotent re-run.

## 3. Application changes

- [ ] 3.1 `ProjectContext` type required by repositories; un-scoped queries fail to compile. Verify with a type test.
- [ ] 3.2 Auth context with per-project permissions; project-scoped routes. Verify: missing project and foreign project are rejected (route tests).
- [ ] 3.3 Discord: guild-to-project resolution; project-aware advisory lock and `(project_id, external_source, external_id)` for Tower Guard; B1 reconciliation tests re-run per project. Verify on PostgreSQL with two projects.
- [ ] 3.4 Accounting/treasury: composite foreign keys, per-project aggregates. Verify: cross-project reference rejected by the database, totals isolated with two projects present.

## 4. Contract step

- [ ] 4.1 Migration: `NOT NULL`, composite FKs, project-scoped uniques; drop conflicting global uniques. Verify with `db:verify` and the full PostgreSQL suite.

- [ ] 4.2 Onboarding data model: first-login choice, project membership status (active/left), per-project profile fields; tests for adding and leaving a project without losing history.

## 5. Frontend

- [ ] 5.1 Project switcher, per-project storage keys, API clients pass the active project. Verify with Playwright real-backend E2E on two projects; Quant RP Helper and Ember Gate tests unchanged and passing.

## 6. Rollout

- [ ] 6.1 Rehearsal on a copy of production-shaped data, rollback documented, owner approval before any production migration.

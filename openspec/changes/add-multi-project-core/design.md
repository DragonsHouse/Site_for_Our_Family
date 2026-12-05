# Design

## Context

Facts verified on 2026-12-05 (PostgreSQL 16.16, 35 migrations applied): 51 domain tables plus `schema_migrations` (8 shared core, 39 project-scoped, 4 undecided); `family_members` is referenced by almost everything; roles are `owner | deputy | moderator | member` with `rank` 1..10 (CHECK in `001_family_auth.sql`); Discord settings come from environment variables (one guild, one set of channels); Tower Guard sync uses a single global advisory lock and `UNIQUE (external_source, external_id)`; `discord_orchestration_actions` has unique `idempotency_key` and `interaction_id`.

## Goals / Non-Goals

**Goals:** shared family core; per-project data; no accidental mixing of finance and rights; no per-project database; safe, reversible migration; project switch in UI.
**Non-Goals:** implementation now; changing business rules (Tower Defense, payouts); touching Quant RP Helper or Ember Gate.

## Decisions

1. **Single database, `project_id` column on project-dependent tables.** Alternatives: schema-per-project or database-per-project (rejected: duplicate migrations, cross-project family queries become hard, higher operational cost, no concrete need for physical isolation); a `project_id` text slug (rejected: use `uuid` surrogate plus unique `code`).
2. **Shared core stays unscoped:** `family_members` (identity, family role and family rank), `family_auth_users`, `family_sessions`, `discord_account_links`, `discord_oauth_states`, `discord_login_completions`, `family_assets`/slot assignments (assets may carry an optional `project_id`), `schema_migrations`.
3. **Project-scoped (NOT NULL `project_id`):**
   - Quests: `family_quests`, `family_quest_people`, `family_quest_reports`, `family_quest_rewards`, `family_quest_templates`, `family_quest_audit`, `family_quest_payouts`, `family_quest_payout_configs`.
   - Tower Defense: `family_towers`, `family_tower_defenses`, `family_tower_defense_responses`, `family_tower_defense_attendance`, `family_tower_cooldown_states`, `family_fire_guard_roster`.
   - Events/calendar: `family_events`, `family_event_responses`, `family_event_attendance`.
   - Money: `family_accounting_transactions`, `family_accounting_audit`, `family_member_accruals`, `family_payroll_periods`, `family_payout_batches`, `family_payout_batch_items`, `family_payout_batch_item_accruals`, `family_payment_proofs`, `family_salary_rules`, `family_salary_calculations`, `family_premium_entitlements`, `family_treasury_entries`.
   - Rewards/achievements: `family_reward_definitions`, `family_reward_allocations`, `family_member_reward_grants`, `family_achievement_definitions`, `family_member_achievements`.
   - Map: `family_map_state`.
   - Discord: `discord_orchestration_messages`, `discord_orchestration_actions`, `discord_role_mappings`, `discord_sync_reports`.
4. **Needs an owner decision (global vs per project):** `family_content_blocks`, `family_news_posts`, `family_recruitment_settings` (rules and news may be shared or differ per server), `family_audit_log` (nullable `project_id`, recommended).
5. **New tables:** `game_projects(id, code unique, name, status, created_at)`; `family_member_project_profiles(project_id, family_member_id, character_name, static_id, game_rank, status, permissions_override, unique (project_id, family_member_id), unique (project_id, static_id))`; `game_project_discord_settings(project_id, guild_id unique, channel ids, trusted bot ids, role ids)`.
6. **Where today's `family_members` columns go:** `static_id` and any in-game rank are server-specific, so they move to the project profile (kept readable on `family_members` during the transition). Family role/rank remains on `family_members`.
7. **Database-enforced isolation:** composite foreign keys `(project_id, id)` for money chains (batch items → batches, accruals → payroll periods, payment proofs → batch items, transactions → accruals) so a row of project A cannot reference a row of project B; project-scoped uniqueness (e.g. `unique (project_id, external_source, external_id)` for Tower Guard).
8. **Request context:** the API receives the active project explicitly (path `/api/projects/:projectId/...` preferred over a header: it is visible in logs and cannot be forgotten). Auth context carries the member's per-project permissions; a request for a project the member does not belong to is rejected. Discord interactions resolve the project from `guild_id` via `game_project_discord_settings`; unknown guild is rejected.
9. **Migration (expand → migrate → contract):**
   1. Expand: create the new tables, insert one default project (`legacy`), add nullable `project_id` with FK and index.
   2. Backfill in batches with the default project; create profiles from existing members.
   3. Contract: add `NOT NULL`, composite FKs and project-scoped uniques; remove global uniques that conflict.
   4. Application ships dual-aware code before the contract step; each step is a separate migration, never edits applied files (checksums), and is rehearsed on a throwaway cluster with a copy of real-shaped data.
   5. Rollback: until step 3 the new columns are ignorable; after step 3 restore from backup (documented).
10. **B1 interplay (must change in the implementation change):** the Tower Guard advisory lock key and `ON CONFLICT` target gain the project; Discord claim keys stay globally unique (interaction ids are global) but rows record `project_id`; reconciliation guards (terminal states, Hub edits) stay as they are.

## Risks / Trade-offs

- Large blast radius (39 tables, every repository) → introduce a `ProjectContext` type that repositories require, so un-scoped queries fail to compile.
- Backfill/locking on large tables → batched updates, `NOT VALID` constraints validated afterwards.
- Permission semantics per project (B2 hierarchy) → design B2 with a project dimension first.
- Frontend local storage keys collide between projects → namespace keys by `project_id` (Quant data lives in IndexedDB and is not touched).
- Accidental mixing in reports (treasury totals) → every aggregate takes a project; add tests that fail when a second project is present.

## Owner decisions of 2026-12-05 (approved architecture direction; schema not yet approved)

- One Dragon House, one shared core, **one Discord server, two projects: Quant and NJ.** (Supersedes the earlier recommendation "one guild = one project"; the spec now maps **channels** and entities to projects.)
- First login: the member chooses Quant, NJ or both; changeable later. Family profile and family rank are shared; game characters, ids, project join date, quests and finances are per project. The personal cabinet has a section per project. The family Discord rank is shared; a Quant/NJ label in the profile or nickname is an optional setting.
- Quant and NJ accounting are fully isolated (no automatic transfers). Quests differ per project. Quant towers never appear in NJ (project feature declaration).
- NJ has a separate quest bot that might be integrated: **research only after the code or access is provided and the right to use it is verified.** Nothing is installed or run before that.

### Discord with one server and two projects (decision 8 revised)
Project resolution order: (1) the project that owns the entity named in a button or command (quest, tower activity); (2) otherwise the project that owns the channel (`game_project_discord_settings.channel_id` unique); (3) otherwise reject. Roles and the family rank stay shared; project-specific roles (for example repair responsible, quest notifications) are mapped per project. Settings table becomes `(project_id, kind, channel_id | role_id)` with a unique constraint on channel/role per kind across the guild.

### Existing data
All current project-dependent rows are assigned to a default project during the backfill. **Which project (Quant or NJ) the current data belongs to is an open owner question (M-1).**

### UI architecture
See `docs/design/multi-project-quant-nj.md`: onboarding step, project switcher always visible, per-project route prefix, per-project cabinet sections, storage keys namespaced by project, Quant-only navigation entries from the project's declared features.

## Open Questions (owner decisions)

- Are news/rules/recruitment shared across projects or per project?
- Is a member's family rank global, or can a member hold different ranks per project? (Proposed: global family rank, per-project game rank.)
- ~~May the treasury ever transfer between projects?~~ Answered: accounting is fully isolated; no automatic transfers. Whether a manual, audited transfer may ever exist is still open (M-2).
- ~~Can one Discord guild serve two projects?~~ Answered: yes, one server serves Quant and NJ (channels map to projects).
- Who may create/archive projects? (Proposed: owner only.)

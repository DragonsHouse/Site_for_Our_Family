# Proposal

## Why

Dragon House may exist on two GTA RP projects at the same time. The owner decided (2026-12-05): **one shared family core plus separate game-project data**, not one database or one deployment per project. Today the schema has no concept of a game project (0 occurrences of `project_id`/`server_id` in 35 migrations), so characters, in-game ranks, balances, activities and Discord settings of different servers cannot be told apart, and finances or permissions could be mixed by accident.

This change is a **proposal and plan only**. It must not be implemented on `security/safety-patch-b1`, during refactoring, or before B2/B3 are approved.

## What Changes

- Introduce `game_projects` and attach every project-dependent business record to exactly one `project_id`.
- Keep family-level identity shared: users, family accounts, family role/rank, sessions, Discord account links.
- Introduce a per-project member profile (character, in-game static ID, game rank, status, optional permission overrides).
- Make Discord configuration (guild, channels, roles, trusted bots) project-scoped; resolve the project from the guild/channel.
- Add a project context to authenticated requests and a project switcher in the Hub; permissions are evaluated per project.
- Prevent accidental mixing of money and rights at the database level (composite foreign keys, project-scoped uniqueness), not only in application code.
- Provide an expand/contract migration that keeps all current data in a default project and is reversible until the contract step.

> **Status (2026-12-05): DEFERRED, Quant first.** The owner decided that for now only Quant RP is developed and stabilised. All current data, quests, accounting, members, maps and towers belong to Quant (this answers open question M-1). **Do not implement `project_id`, migrate data or rebuild the UI for NJ now.** The architecture below is preserved and resumes after Quant is stabilised.

Owner direction (2026-12-05): the two projects are **Quant and NJ**, served by one Discord server and one shared core; members choose their projects at first login; accounting and quests are isolated per project; towers exist only in Quant. See `design.md` and `docs/design/multi-project-quant-nj.md`.

Out of scope here: any code or migration, UI work, Quant RP Helper (unaffected), changing Tower Defense or Discord bot rules.

## Capabilities

### New Capabilities
- `game-project-registry`: definition and lifecycle of game projects and their Discord/integration configuration.
- `project-scoped-data`: every project-dependent record belongs to exactly one project; cross-project references are rejected.
- `project-member-profiles`: per-project character, game rank, status and permissions on top of a shared family member.
- `project-context-and-switching`: how a request, a Discord interaction and the Hub UI select and carry the active project.
- `project-onboarding-and-cabinet`: first-login project choice, per-project profile data, cabinet sections, optional project labels.

### Modified Capabilities
<!-- None yet: openspec/specs/ is empty until verify-safety-patch-b1 is archived. Existing behaviour specs (discord-interaction-idempotency, tower-defense-discord-reconciliation) gain a project dimension in the implementation change. -->

## Impact

- Database: 39 of 51 domain tables gain `project_id` (8 stay shared, 4 await an owner decision); new tables `game_projects`, `family_member_project_profiles`, `game_project_discord_settings`. See design.md for the classification and dependency map.
- Backend: auth context, every repository query, Discord orchestration and Tower Guard sync (advisory lock key and `(external_source, external_id)` uniqueness become project-aware), accounting/treasury invariants.
- Frontend: project switcher, per-project storage keys, API clients pass the active project. Quant RP Helper and Ember Gate are not changed.
- Depends on: B1 finished and approved, B2 (rights hierarchy) and B3 (financial integrity) designed first, because they define the permission and payout invariants this change must preserve.
- Needs owner decisions: see design.md "Open Questions".

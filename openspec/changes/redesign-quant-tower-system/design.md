# Design

Detailed diagrams (ER, state machines, sequences) are in `docs/design/quant-tower-system.md`. This file records decisions and plans.

## Context (verified facts)

- Existing tables: `family_towers`, `family_tower_defenses` (statuses draft/scheduled/gathering/active/completed/cancelled; results pending/defended/lost/cancelled), `family_tower_defense_responses`, `family_tower_defense_attendance`, `family_fire_guard_roster`, `family_tower_cooldown_states` (migrations 014, 028).
- Map: one shared JSON document `family_map_state` (`points[]`, `zones[]`); a point has a numeric `id` (client-assigned, defaults to array index), `x`, `y`, `title`, `sourceMarkerId`, `hidden` (`family-map-models.ts`, `family-map-service.ts:72-91`). Point ids are therefore **not stable identifiers**.
- Accruals: `family_member_accruals` has `source_type` (already allows `tower_defense`), `source_id`, a unique `source_key` (duplicate guard), `status`, amounts; salary rules live in `family_salary_rules` (`basis` includes `activity_metric`, `amount >= 0`, `active`).
- Discord messages: `discord_orchestration_messages` is unique per `(source_module, source_id, message_kind, guild_id, channel_id)` with a `payload_hash`; `source_module` already allows `tower_defense`. Actions are claimed atomically (B1).
- Permission names today include `manage_events`, `manage_family_quests`, `manage_family_map`, `manage_family_economy`, `manage_accounting`, `manage_rewards`, `manage_treasury`; there is no tower-specific permission.

## Scope note (2026-12-05)

**Quant-first.** All current data, quests, accounting, members, maps and towers belong to Quant. This change is Quant-only and introduces no `project_id`; NJ and the multi-project schema come later (`add-multi-project-core`, deferred).

## Goals / Non-Goals

**Goals:** a precise, phaseable architecture for the approved vision; manual confirmation where the game cannot be observed; idempotent money; consistent Hub/Discord state; safe migration from the current model.
**Non-Goals:** implementing now; inventing game facts, rates or earnings; automatic payouts; real voice/Discord operations during development; changing Quant RP Helper or Ember Gate.

## Decisions

### D1. Four independent concepts
`Tower` (physical, per project), `Holding` (the family holds it in one of three slots, with history), `ProtectionPeriod` (a cooldown with start, end and who confirmed), `Activity` (capture or defense episode). None creates or changes another automatically, except by explicit, audited service calls. This directly reflects "КД, власник і епізод оборони — три незалежні поняття".

### D2. Activity model
Evolve `family_tower_defenses` into the activity table rather than creating a parallel one (keeps history, calendar ids, rewards and Discord messages): add `activity_type` (`capture`|`defense`, default `defense`), map references (`gather_point` and `target_tower_id`), `organizer_member_id`, and the new status `awaiting_result`. Status flow: `draft → scheduled → gathering → active → awaiting_result → completed`, with `cancelled` reachable before completion. **A result can only be set from `awaiting_result` by the commander (or an authorised manager) and sets `completed`.** Results: defense `defended|lost`, capture `captured|failed`. A later migration can rename the table; a compatibility view keeps old reads working.

### D3. Participants and stacks
Replace the response/attendance split with one participant row per member and activity: `response`, `ready_in_minutes` or `ready_at`, `stack_id`, `role` (`participant|commander`), `attendance` (confirmed by the commander with a checkmark: present/absent/late) and `attendance_confirmed_by/at`. `stack` is a group inside an activity (`family_tower_activity_stacks`) with a name and members; a capture may have several stacks. The existing rule "attendance requires an active response" is kept. The commander is any participant chosen by the organiser. Responses: `now`, `in_5`, `in_15`, `in_30`, `in_60`, `custom_time`, `not_coming`, plus an **optional comment**. **"I will come" is never attendance:** attendance is a separate commander-confirmed field. The commander view shows counters: ready now, arriving later (with expected times), late (the expected time has passed and the member is not marked arrived), not coming, and the expected total. `arrived_at` can be set by the member ("I am here") or the commander; it only feeds the "late" display and never replaces the commander's attendance checkmark.

### D4. Map references
Activities store a **snapshot** (`x`, `y`, `title`) of the gathering point and target tower plus an optional `map_point_ref`. Because point ids are unstable (client-assigned numbers that default to the array index), activities never reference a map point by its array index. The **target tower** is referenced by `tower_id`; the tower already carries its own `map_metadata` (`x`, `y`, `zone`, `backendMapId`), so the "tower map" layer is driven by tower rows, and a manager places each real tower once (towers created by the Discord sync currently have empty `map_metadata`). The **gathering place** is stored as a snapshot (`x`, `y`, `title`) plus an optional stable `uid` that the map service assigns server-side and preserves on save (a JSON field, no migration; the frontend must echo it). Until then the snapshot is the truth.

### D5. Holdings and the three-tower limit
`family_tower_holdings(project_id, tower_id, slot smallint check (slot between 1 and 3), status held|lost, since, until, reason, episode ids)` with a unique `(project_id, slot)` for `status = 'held'` and a unique `tower_id` for `status = 'held'`. The database therefore cannot hold more than three towers per project. A capture success acquires a free slot inside one transaction with an advisory lock; if no slot is free the confirmation is rejected with an explicit message. A confirmed lost defense releases the slot and keeps history.

### D6. Protection periods (КД) and the repair procedure
`family_tower_protection_periods(tower_id, started_at, ends_at, duration_minutes, state, shot_observed_at, repair_kit_used, minigame_passed, confirmed_by, confirmed_at, source, activity_id null)`. The five-hour duration is a **project setting** (default 300 minutes), not a constant in code. The only way to create a period is the explicit confirmed action "КД накинуто" (Hub or Discord) carrying the checklist; a successful defense never creates one. Derived tower state: `defense won — repair pending` (successful defense, no later protection period), `protected` (`ends_at > now`), `vulnerable` (otherwise: still the family's, capturable). State is computed from rows and time, never stored as a status flag (this fixes M1 permanently). The existing `family_tower_cooldown_states` becomes a compatibility projection of the latest period during the transition.

### D7. Shot-limit tracking (manual)
**Revised 2026-12-05.** The ten-minute limit belongs to the **shooting family** and covers **all towers of the Quant server**, whoever owns them. In the repair procedure a player of **another family** shoots our tower; the system records that shot only as a manual note on the protection checklist ("shot observed at"). **Our repairers do not receive the ten-minute limit merely because they repair.** The limit applies to our family only when our own family shoots (for example while capturing); an optional manual note of our own family's shots may show a countdown (`max(shot_at) + 10 minutes`, a project setting). **Other families' actions are not tracked**: their limits are independent and the data is unavailable, so the system never claims to observe them. This is stored as a documented game rule, not as an enforcement mechanism. (Former question Q-A is answered.)

### D8. Salary accrual
Rates are `family_salary_rules` rows (`basis = 'activity_metric'`) with keys such as `quant.tower.capture.participant`, `quant.tower.capture.commander`, `quant.tower.defense.won.participant`, `.commander`, `quant.tower.defense.lost.participant`, `.commander`. They are created **inactive with amount 0** and accrual is **blocked** until the owner approves rates (lost-defense rate must be > 0 and below the won rate; commander above participant; an absent member earns zero). **Owner proposal, not approved:** a lost defense pays about 70% of the standard rate. It is recorded as a proposed parameter only; accrual stays blocked until the owner approves all rates. Accrual runs once when an activity becomes `completed` with confirmed attendance: one accrual per member and component with `source_key = tower:<activityId>:<memberId>:<component>` (unique, duplicates impossible), inside a transaction with an advisory lock per activity, storing the rule id and rate snapshot in `metadata`. `source_type` `tower_defense` is reused for both activity types, or a `tower_capture` value is added by migration if the owner prefers separate reporting. Quant accounting is isolated from NJ by `project_id` (see `add-multi-project-core`). Corrections create adjustment accruals, never edits. Payout batches and proofs are untouched; Discord can never create, approve or pay accruals.

**Owner decision 2026-12-05 (final):** commander multiplier 1.5; successful defense 100% of the role-based rate; failed defense 70%; confirmed absence 0%; every payment requires accounting approval and Discord never executes payouts. The base amount is still to be set by the owner; until then accrual stays blocked and rate rows stay inactive with amount 0.

### D9. Discord projection
One message per activity (`source_module = 'tower_defense'`, `source_id = activity id`) and one **board** message per project (`source_id = board:<project>`), updated by payload hash, so no duplicates. Buttons (all through domain services and the atomic claim): readiness choices, "КД накинуто", commander result confirmation. Attendance ticks stay in the Hub (Discord select-menus are a possible later addition). Reminders (all configurable, role-only mentions, anti-spam limits, no repeats beyond the cadence): cooldown end at configurable offsets before the end (owner example: 10, 8 and 5 minutes), cooldown ended, repair responsible (role and/or named people, Q-C), result not confirmed after N minutes (sent to the commander, then to the responsible manager). Entering a КД time from the Hub or Discord, conflicts and corrections are specified in `tower-kd-entry-and-conflicts`. All reminders mention a role only, never everyone, rate-limited.

### D10. Voice bot (separate later change: `plan-tower-voice-announcements`)
Owner-described tour: visit every allowed **occupied** voice channel in turn (join, announce briefly, leave), skip empty channels. Feature flag off by default; allowlisted voice channels only; skips empty channels; quiet hours; per-channel and global rate limits; dry-run mode that logs without connecting; needs voice-state intent and a TTS choice (cost and licence = owner decision). No real connection until separately approved.

### D11. Permissions
New permission `manage_towers` (create/cancel activities, assign commander, manage holdings) and `confirm_tower_repair` (press "КД накинуто"), with the commander implicitly allowed for their own activity. Designed together with B2 (rights hierarchy), not before.

### D12. Compatibility and migration path
Phase 0: `fix-tower-episodes-and-kd` (safe base). Phase 1: schema additions (activity type, new status, participants, stacks). Phase 2: holdings and protection periods with backfill from `family_tower_cooldown_states`. Phase 3: payroll rules and accrual (still blocked until rates). Phase 4: Discord board and buttons. Phase 5: map references with stable point uid. Phase 6: voice bot. Phase 7: newcomer guide. Every phase is its own OpenSpec change, additive, verified on a throwaway PostgreSQL, with a real Playwright run.

## Risks / Trade-offs

- Game facts the system cannot observe (shots, repair, minigame) → manual checklist; never auto-derive.
- Unapproved rates → accrual blocked by design, tested.
- Unstable map point ids → snapshot + future stable uid.
- Bot message semantics unknown → H1 candidate flow.
- Large scope → phased changes, each with its own approval.
- Permission design overlaps B2 → align before implementing D11.

## Open Questions (also in `docs/decisions/quant-nj-open-questions.md`)

- ~~**Q-A.**~~ Answered: a player of another family shoots; our repairers get no ten-minute limit because of repair; other families are not tracked.
- **Q-B.** After a successful **capture** is the same repair-and-cooldown procedure required?
- **Q-C.** Who is "responsible for repair": a Discord role, named people per tower, or both?
- **Q-D.** What happens to the three-tower limit when a fourth capture succeeds (reject, or choose which tower to release)?
- **Q-E.** Salary rates and percentages (blocked until approved); is capture paid per participant or from a shared pool?
- **Q-F.** Separate `source_type` for capture accruals?
- **Q-G.** Does the stack have its own leader distinct from the commander?
- **Q-H.** Should a missed result confirmation have an escalation (reminder after N minutes, auto-flag)?

## Update 2026-12-06 (D13-D17): unified interfaces

D9 is **amended** by D13-D16 (one message per activity and a board remain; persistent holding cards, a log channel, an outbox and recovery are added). D1-D8, D10-D12 stay as written. Full analysis: `docs/design/quant-unified-hub-discord-management.md`.

### D13. Interfaces are thin adapters over one domain layer
A Hub route and a Discord handler only resolve the person (session, or the OAuth-verified `discord_account_links` row), translate the action into a service call and render the answer. All rules, permissions, idempotency and audit live in the services. Tower Guard is an optional **observation adapter** (its cards may be read; they never create captures, defenses, results or holdings). The existing Discord orchestration (atomic action claim, message registry with payload hash, identity resolver) is reused.

### D14. One participation record per person per activity
`unique (activity_id, family_member_id)` (already enforced for responses and attendance since migration 014) plus `version`, `last_source` and an absolute `ready_at` computed by the server from relative answers. A repeated or concurrent answer from the Hub and Discord updates the same row. Own answers are idempotent absolute sets; state-changing actions for other people or money (attendance, result, "КД накинуто") carry the card revision and are rejected when stale. Identity is never matched by nickname.

### D15. Projection outbox and eventual consistency
A confirmed action writes state, an audit event and an outbox row in one transaction. A single-flight worker re-renders from canonical state, compares `payload_hash`, edits or sends, retries with backoff and records the delivery state (`synced|pending|sync_error`). A periodic full reconciliation heals drift and deleted messages. Discord availability is never a precondition for saving an action; the interaction reply is immediate and does not wait for the queue.

### D16. Board, holding cards and log
One pinned board message per project, at most three persistent holding cards (created only after a confirmed successful capture, removed from the active menu after a confirmed loss, history kept), and a separate log channel written in batches without private data. Cards use the existing message registry (`source_module = tower_defense`, namespaced `source_id`/`message_kind`), so no CHECK change is needed. A deleted card is recreated once, under a lock.

### D17. Repair intent versus confirmation; repairers
"Їду накидати КД" records an intention (nothing else changes). "КД накинуто" is the confirmation with the checklist and the only action that starts a protection period. A tower has an optional main and backup repairer; one person may serve several towers. Who may be assigned and who is "responsible" is still Q-C.

### Impact on earlier decisions
- D2/D3 keep the plan to evolve `family_tower_defenses` and unify participants; the **one open activity per tower** database rule is added (today three open Hub-created defenses on one tower are accepted: verified on a throwaway schema 001-034).
- D6/D7 unchanged; "КД накинуто" is available from both interfaces.
- D8 unchanged (multipliers approved, base amount open, accrual blocked).
- `fix-tower-episodes-and-kd` S2 and the draft migration 035 are **superseded for the core path** (see that change).

# Design

## Context (verified)

- `family_tower_cooldown_states` holds one row per tower (`cooldown_at`, stored `cooldown_status`, `source` discord|hub|system, reminder bookkeeping). Hub updates it with an optimistic `expectedUpdatedAt` (`PATCH /family/towers/:id/cooldown`); the Discord sync overwrites it (B1 added: never over `source = 'hub'`, never with an older signal).
- Discord actions are claimed atomically by `idempotency_key`/`interaction_id` (B1) and answered through domain services; `discord_account_links` gives a verified Discord user ↔ member mapping.
- The Tower Guard bot cards carry a cooldown time (`cooldownAt`) only after an explicit cooldown label.
- Permissions today have no tower-specific right.

## Three concepts that must never be mixed

1. **Ownership (holding):** does the family hold the tower.
2. **Protective КД:** a period of protection of one tower (default five hours, started by a confirmed repair).
3. **Family shot limit:** ten minutes for the whole *shooting* family across all towers of the server. Our repairers do **not** get this limit merely because they repair. We do not track other families. A manual note of our own family's shots (for example while capturing) is optional.

This change handles only (2) and its entries; (1) and (3) are in `redesign-quant-tower-system`.

## Goals / Non-Goals

**Goals:** one canonical record of КД claims; safe concurrent use from Hub and Discord; visible conflicts; full history; no silent overwrites; no invented repairs.
**Non-Goals:** automatic observation of game events; per-project scoping (later); voice reminders; salary.

## Decisions

### D1. Entry vs protection period
- **KD entry** = a claim about an end time: `family_tower_kd_entries(id, tower_id, ends_at timestamptz, repaired_at timestamptz null, entered_at, author_member_id, author_discord_user_id, source, status, supersedes_entry_id null, duplicate_of_entry_id null, idempotency_key unique, expected_version, note, input_tz, created_at)`.
- **Protection period** (from `redesign-quant-tower-system`) = the fact of a repair. A new period is created only when an entry carries repair evidence (`repaired_at`, or the repair checklist, or a manager creates it). An entry **without** repair evidence only states or corrects the end time of the current period (or, if none exists, records a period of unknown start). So entering a time never silently means "a new repair".
- `source` values: `hub`, `discord_button`, `discord_modal`, `discord_command`, `tower_guard_card` (bot observation).
- `status` values: `confirmed`, `observed` (bot card, not human-confirmed), `conflicting`, `superseded`, `duplicate`, `rejected`.

### D2. Who confirms
- An entry by an authorised human (right `confirm_tower_repair`, defined together with B2; managers and the active repairers/commander are the intended holders) is `confirmed` **unless** it conflicts.
- A `tower_guard_card` observation is `observed`: it can fill the display when nothing confirmed exists (shown as "unconfirmed"), and may produce reminders, but it **never** overwrites or supersedes a confirmed entry. If it differs beyond tolerance from the confirmed one it is stored as `observed` with a conflict flag and a warning is raised, not applied.
- Identity: author = verified member via `discord_account_links` (for Discord) or the session member (Hub). Unlinked Discord users cannot enter a КД; they receive the standard "link your account" answer. Nicknames are never used for identity.

### D3. Duplicate or conflict (configurable tolerance)
Let `current` be the latest confirmed entry whose `ends_at` is still relevant (not ended more than a grace period ago) and `new` the incoming entry.
- `|new.ends_at − current.ends_at| ≤ tolerance` → **duplicate**: stored as `duplicate_of current`, no new period, optional "confirmed by a second person" counter. Idempotent.
- Otherwise **conflict**: `new.status = conflicting`; `current` is unchanged; a warning is created; managers resolve it (D5).
- **Approved by the owner (2026-12-05), final:** tolerance `kd_time_tolerance_seconds` = **120** (2 minutes). Difference ≤ 2 minutes is the same fact (duplicate); **over 2 and up to 10 minutes** (`kd_hard_conflict_seconds` = 600) is a **soft warning**; **over 10 minutes** is a **hard conflict requiring review**. Both thresholds stay configurable settings with these defaults.
- Soft warning: the earlier confirmed entry stays current, both people see "Для цієї вежі вже внесено КД до ГГ:ХХ… Ваш час відрізняється на N хв" with keep / replace / mark as error; no urgent escalation. Hard conflict: the earlier confirmed entry stays current, managers are warned and must decide, and no reminders start from the unconfirmed time. The detailed wording lives in `docs/decisions/quant-blocking-questions-and-proposals.md`, section 1.
- Different authors or sources are treated the same; the warning names both.
- If `current` does not exist the first confirmed entry becomes current.

### D4. Quick self-correction and published corrections
- The author may correct **their own** latest entry within a configurable window (`kd_self_edit_window_seconds`, not approved; proposal: short) without a conflict: the old entry becomes `superseded`, the new one `confirmed`, history kept.
- If the previous value was already shown to others (Discord board message or reminder), a **correction notice** is posted/edited ("КД вишки №N виправлено: було 18:15, стало 18:00") and the board is updated by payload hash (no duplicate message).
- Outside the window or by another person it is a normal entry: duplicate or conflict.

### D5. Conflict warning and resolution
Warning text (Hub banner and Discord message to the responsible role):
"⚠️ Вишка №2: час КД відрізняється. На сайті — 18:00 (Автор A, Hub), у Discord — 18:15 (Автор B, Discord). Перевірте правильний час."
It lists the tower, both times, sources, authors and entry times. Actions (managers and, for their own entry, the author): **accept A**, **accept B**, **set another time**, **dismiss as duplicate**. Each action writes `family_tower_kd_resolutions(id, tower_id, entry_ids[], decision, decided_by, decided_at, note)` and an audit record; the chosen entry becomes `confirmed`, the others `superseded`/`rejected`. A conflict with no decision stays visible, is re-announced at a configurable interval, and never blocks reading the *last confirmed* КД.
"Responsible manager" is a role (and optionally named people per tower); see Open Questions.

### D6. Concurrency and idempotency
- One transaction per entry with `pg_advisory_xact_lock(hashtext('dragon-house:tower-kd:' || tower_id))`; the current КД is read and the decision made inside the lock, so two simultaneous entries are processed in order and exactly one becomes current.
- Hub entries carry `expectedVersion` of the tower's current КД (optimistic check); a stale form gets a conflict answer with the fresh value, never a silent overwrite.
- Discord entries use the B1 atomic claim on the interaction id and store it as `idempotency_key`; a repeated delivery returns the earlier result. Buttons and modals carry the `current_entry_id`/version they were rendered from; a stale message answers "дані застаріли, оновіть" and offers the fresh state.
- The Tower Guard sync writes `observed` entries through the same service and lock.

### D7. Time zones and input
- Everything is stored as `timestamptz` (UTC). The project display zone is `Europe/Kyiv` (a setting).
- Discord: the button **«КД накинуто»** records `repaired_at = now` and `ends_at = now + protection duration` (default 5 h, setting) with the repair checklist; the modal **«Вказати час завершення КД»** takes `HH:MM` (and optionally a repair time) in the project zone, resolves it to the **nearest instant within ±12 h of now** (a КД is ≤ a few hours, so ambiguity is rare), echoes the result ("18:00 за Києвом, сьогодні") and asks to confirm when the date is ambiguous. Discord timestamps (`<t:unix>`) are accepted as is.
- DST changes use IANA rules; the echoed local time is always shown to the author.
- The Hub form uses a date-time picker in the project zone.

### D8. Effective status and reminders (M1)
Status is derived from the current confirmed entry and time (`current`/`stale`/`missing`). Reminder evaluation is one source-independent pass (see `fix-tower-episodes-and-kd` D5), reading the current КД; reminders at configurable offsets before the end (owner example: 10, 8, 5 minutes), plus "ended" and repair-responsible reminders, with anti-spam limits and role-only mentions.

### D9. Compatibility
`family_tower_cooldown_states` is kept as a projection of the current entry during the transition so existing readers (calendar, frontend) continue to work; B1 guards remain until the new service replaces the Discord upsert.

## Risks / Trade-offs

- Too many conflicts from noisy times → tolerance setting, duplicate merging, clear UI.
- Notification fatigue → one open conflict per tower, interval re-announce, role-only mentions.
- Bot observations unknown semantics → observed status, never authoritative.
- Authorised set too wide or narrow → permission designed with B2.
- Time entry mistakes across midnight → ±12 h resolution plus echo and confirmation when ambiguous.

## Migration / Rollout

New migration (additive): entries and resolutions tables, indexes (`unique idempotency_key`, `(tower_id, created_at)`), backfill one `confirmed` entry per tower from the current cooldown state (`source` preserved). Dual-write projection; then switch reads; then retire the Discord upsert. Rollback: keep reading the projection.

## Test Plan

PostgreSQL, parallel and sequential: duplicate within tolerance (no new row current); conflict beyond tolerance (confirmed unchanged, warning created); observed entry never overwrites confirmed; two simultaneous entries (one current, one conflict/duplicate); repeated interaction id (same result); stale button; stale Hub version; self-edit inside and outside the window; correction notice only when published; resolution accept A/B/other with log; unlinked Discord user rejected; midnight and DST resolution of `HH:MM`; entry without repair evidence creates no period; reminders from the current entry; mutation check of each guard; parity with in-memory repository; real Playwright for the Hub form and banner; Discord logic with fakes (no live Discord).

## Open Questions (owner)

- **K1 (closed 2026-12-05).** Tolerance 2 minutes, soft warning over 2 to 10 minutes, hard conflict over 10 minutes; approved and final.
- **K2.** Who may enter a КД (permission) and who is the "responsible manager" (role, named people per tower, both)?
- **K3.** Self-edit window length and whether others may edit another person's entry.
- **K4.** May a bot-observed time be shown as the current КД when nothing is confirmed (marked unconfirmed), and should it trigger reminders?
- **K5.** Display zone `Europe/Kyiv` confirmed?
- **K6.** How long an unresolved conflict may stay open before it is escalated.

## Update 2026-12-06

- Entering and correcting a КД time is available **equally in the Hub and in Discord** (button + modal), through the same service, tolerance (2 min), soft warning (2-10 min) and hard conflict (over 10 min).
- The source `tower_guard_card` (an observation of a third-party bot) is an **optional** adapter source; the system works without it. The rule that an observation never overwrites a confirmed entry is unchanged.
- "Їду накидати КД" (intention) is not a КД entry and not a repair; see `redesign-quant-tower-system` D17 and `tower-repair-responsibility`.
- Open questions K2-K6 are unchanged.

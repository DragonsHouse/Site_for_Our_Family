# Proposal

## Why

New **mandatory** owner requirement (2026-12-05): any authorised member must be able to enter the end time of a tower's protective cooldown (КД) both in the Family Hub and through the Discord bot, and both channels must use one backend and one canonical database. Two people (or one person in two channels) can enter different times. The system must detect that, never silently overwrite a confirmed time, warn the people responsible, let someone resolve it, and keep a log. It also must keep the three Quant mechanics apart: ownership of a tower, the tower's protective КД, and the family's 10-minute shot limit.

This extends and replaces the minimal M1 plan in `fix-tower-episodes-and-kd` (M1 there now only covers effective status, source-independent reminders and the no-silent-overwrite rule).

## Approved owner rules this change implements

- Hub and Discord write to the same backend; neither creates an independent, contradicting state.
- Record per entry: tower, author, Discord user id / linked profile, source, actual repair time (if known), time of entry, КД end time, confirmation status, history of changes.
- People are identified by the verified Discord account link, never by text nicknames.
- Times within a configurable tolerance are the same fact: no duplicate. A significant difference is a conflict: do not overwrite a confirmed time, show a warning with the tower, both times, sources and authors, notify the responsible manager, allow confirming or correcting, keep a decision log. The tolerance is **approved (2026-12-05): 2 minutes; soft warning over 2 to 10 minutes; hard conflict over 10 minutes**.
- A user who notices their own mistake can quickly edit with history; for an already published КД a correction notice is shown.
- Handle concurrent changes, repeated Discord interactions, stale messages and time zones.
- A new КД time is **not** automatically a new repair.
- An old or unconfirmed Discord signal must never overwrite a fresh confirmed Hub record.

## What Changes (when implemented)

- A `KD entry` log (every claim about an end time) and a derived **current КД** per tower.
- One service used by Hub routes and Discord buttons/modals, with the atomic claim, per-tower locking and optimistic versions.
- Conflict detection, warning notifications, resolution actions and an audit trail.
- Separation of the entry (a claim about time) from the protection period (the fact of a repair).

Design only now; no code until the safe integration plan is approved.

## Capabilities

### New Capabilities
- `tower-kd-entry`: entering, editing and publishing a tower's КД end time from Hub and Discord.
- `tower-kd-conflict-resolution`: detection, warning, resolution and logging of differing КД times.

### Modified Capabilities
<!-- tower-cooldown-state (fix-tower-episodes-and-kd) gains the entry log as its source of truth. -->

## Impact

- Database: new tables `family_tower_kd_entries`, `family_tower_kd_resolutions` (new migration), a derived current-КД read model; the existing `family_tower_cooldown_states` becomes a projection during transition.
- Backend: KD service, Hub routes, Discord buttons and modal, reminder pipeline, notifications. Frontend: КД entry form, conflict banner, history.
- Quant only for now (no `project_id` yet; added later by `add-multi-project-core`).
- Depends on: PR #2 merged; `fix-tower-episodes-and-kd` (effective status). Needs owner decisions: see design Open Questions.

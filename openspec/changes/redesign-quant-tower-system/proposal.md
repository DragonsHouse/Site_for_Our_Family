# Proposal

## Why

On 2026-12-05 the owner approved a new product vision for towers on the Quant RP server. It replaces the single "defense" concept with two activity types (capture and defense), a commander-confirmed result, a repair-and-cooldown procedure that is performed by people, a family-wide shooting limit, salary accrual tied to confirmed participation, and a consistent Hub and Discord presentation on the existing family map. This change records the vision as the **approved owner vision**, designs the architecture, and defines the phases. **It implements nothing.** The first safe step is `fix-tower-episodes-and-kd`.

## Approved owner vision (source of truth, 2026-12-05)

**Capture and defense**
- Capture and defense are separate activity types.
- The gathering place is chosen on the existing family map (not necessarily near a house). The target tower is also chosen on the map.
- Participants confirm and may state when they will be ready: now, in 5, 15, 30, 60 minutes or another time.
- The organiser assigns a commander from any participants.
- A **stack** is a group of people travelling together to capture a tower.
- After the activity the commander confirms actual participation with checkmarks, and **must** confirm the result.
- A defense is successful or lost. Until the result is confirmed, salary cannot be finalised and the tower cannot be treated as lost or successfully defended.
- A successful defense keeps the tower with the family; a lost one removes it from the active list but keeps its history.

**Repair and cooldown (КД)**
- On Quant the family can hold at most **three** towers.
- A new protective cooldown starts only after an actual repair with a repair kit and passing the in-game minigame. A successful defense does **not** start a cooldown by itself.
- After a successful defense a state "defense won — repair pending" is possible.
- After a confirmed repair a member presses "КД накинуто" in the Hub or Discord; then a **five-hour** cooldown of that tower starts.
- When the protective cooldown ends the tower stays the family's but can be captured by other families.
- Applying the cooldown needs a shot at the tower by a player of another family, about two minutes of waiting, and a repair with a kit.
- The **ten-minute shot limit applies to the whole shooting family and to all towers of the Quant server**; it is not a personal repairer cooldown. Different families have independent limits.
- The system must not simulate game events it cannot observe; manual confirmation is required.

**Salary**
- Confirmed participation in capture and defense earns in-game salary. The commander gets a higher rate. A lost defense pays less but not zero. Concrete rates and percentages are **not approved**. Accrual happens only after the result and attendance are confirmed. Quant accounting is separate from NJ. Duplicate accruals are forbidden. Real payouts stay under financial control, with no automatic payouts through Discord.

**Discord**
- Towers, participants, cooldowns and statuses are shown consistently in the Hub and Discord; messages are updated without extra duplicates; reminders for cooldowns and for people responsible for repair are needed.
- Later: a voice bot visits permitted occupied voice channels of the shared Discord server, joins, says a short message and leaves; empty channels are skipped; reminders are configurable and must not spam. **No real voice connection or Discord mutation during development without separate approval.**

**Newcomer guide** is planned (see `docs/guides/quant-towers-newbie-guide-outline.md`); no unconfirmed earnings are invented.

## What Changes (when implemented, in phases)

- Activity model: capture and defense as typed activities with map references, readiness, stacks, commander, attendance and confirmed result.
- Tower model: tower, holding (family slot, maximum three), protection period (cooldown history) and shot log as independent concepts.
- Repair workflow: manual checklist (shot observed, kit used, minigame passed, "КД накинуто") and a five-hour protection period.
- Payroll: idempotent accrual from confirmed activities using configurable rate rules; rates blocked until approved.
- Discord: one updating message per activity and per project board, buttons for readiness, "КД накинуто" and result, reminders; voice bot as a separate later change.
- Newcomer guide.

## Capabilities

### New Capabilities
- `tower-activities`: capture and defense activities, map references, readiness, stacks, commander, attendance, confirmed result.
- `tower-holding-and-protection`: holdings (max three), repair-pending state, five-hour protection periods, shot-limit tracking.
- `tower-payroll-accrual`: idempotent salary accrual from confirmed activities.
- `tower-discord-projection`: consistent Hub and Discord presentation and reminders.

### Modified Capabilities
<!-- The Tower Defense specs of document-tower-defense-discord-rules describe the pre-redesign model and are superseded step by step; owner confirmation required for each [I] rule. -->

## Impact

- Database: new tables and CHECK changes (all via new migrations); project scoping from `add-multi-project-core` (towers exist only in the Quant project).
- Backend: tower services, repositories, routes, Discord orchestration, accounting integration.
- Frontend: tower pages, map selection, readiness and confirmation UI. Quant RP Helper and Ember Gate are not changed.
- Depends on: PR #2 merged; `fix-tower-episodes-and-kd`; project dimension from `add-multi-project-core` (can be phased).
- Owner decisions still needed: see design.md Open Questions and `docs/decisions/quant-nj-open-questions.md`.

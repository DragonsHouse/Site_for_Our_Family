# Proposal

## Why

Tower Defense and its Discord bots ("Tower Guard") changed substantially between the first implementation (frontend-only, mock data, 2026-07-28) and the current backend/PostgreSQL model with trusted-bot ingestion (2026-09/10). The owner asked (2026-12-05) that the **actual** current rules be reconstructed from Git history, code, migrations, tests and earlier decisions **before any further change to towers**, that confirmed product rules be separated from "it just works that way in code", that the differences from the old version be recorded, and that the old logic must not be brought back during Safety Patch B1, refactoring or the multi-project adaptation.

Evidence limits found during the research (see `docs/research/tower-defense-history-draft.md`): nearly all commits have a one-line subject without a body; no PR text, TODO or `PROMPT_NEXT_CHAT.md` mentions towers. The strongest evidence of an owner decision is therefore a rule asserted by a **test**, a **migration comment** (`027`), the **README** (commit `181131b`) and the B1 OpenSpec documents. Everything else is labelled "implementation only" and needs owner confirmation.

## What Changes

This change is **documentation only**. It records, as testable specifications:

- the current Tower Defense lifecycle, permissions, response vs attendance, commander and guard-count rules;
- trusted Discord ingestion and Tower Guard Auto Sync (what is trusted, what is read, when a snapshot is complete, when stale defenses may be closed);
- KD (cooldown) reminders to the capter role;
- the relationship with the calendar;
- a differences table old → current, a list of behaviours that must not regress, 14 open questions for the owner and the roadmap items that follow.

No code, schema, bot behaviour or tower rule is changed.

## Capabilities

### New Capabilities
- `tower-defense-lifecycle`: states, results, transitions, terminal states, editing, cancellation timing, permissions.
- `tower-defense-participation`: responses vs attendance, commander, guard counts, derived counters.
- `tower-guard-discord-ingestion`: trusted sources, allowed channels, Auto Sync schedule, snapshot confidence, signal-to-defense mapping, duplicate and incomplete-snapshot protection.
- `tower-kd-reminders`: cooldown state, reminder target and cadence, manual KD updates.
- `tower-calendar-projection`: how defenses appear in the calendar.

The reconciliation guarantees added by Safety Patch B1 (terminal states, older data, Hub edits, advisory lock) stay specified in `verify-safety-patch-b1` (`tower-defense-discord-reconciliation`) and are referenced, not duplicated.

### Modified Capabilities
<!-- None -->

## Impact

- Documentation and specs only; no runtime impact.
- Feeds the roadmap (docs/ROADMAP.md): owner review of open questions, characterization tests for rules marked [I], resolution of the PostgreSQL vs in-memory reminder divergence, and a project dimension for towers in `add-multi-project-core`.
- Constraint: do not change tower rules or real Discord bot behaviour without owner approval.

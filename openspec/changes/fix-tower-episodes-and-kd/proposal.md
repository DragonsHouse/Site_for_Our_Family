# Proposal

## Why

Final review of PR #2 found two defects in Tower Guard synchronisation that the tests did not reveal because they assert today's behaviour.

**H1. A tower stops producing defenses after its first terminal defense.** Discord-imported defenses use `external_id = tower:<N>` (`pg-tower-defense-repository.ts:605`) under a unique index on `(external_source, external_id)` (migration 014). One row per physical tower therefore represents all attacks forever. Safety Patch B1 correctly forbids changing `completed`/`cancelled` rows, so once that single row is terminal, later Discord signals for the tower neither update it nor create a new defense. The Hub and the calendar silently lose that tower. Before B1 the same row was overwritten, which hid the problem but also reopened terminal defenses.

**M1. A Hub-set cooldown is never re-evaluated.** `cooldown_status` is computed only when a manager edits it (`pg:420`) or in the Discord upsert (`pg:707`), which skips `source = 'hub'` rows (`pg:736`). After a Hub cooldown expires its status stays `current` and no reminder is produced, because reminders are born only from the Discord upsert's `RETURNING`.

Owner decisions of 2026-12-05 define the intended model: one physical tower has many separate episodes; a finished defense is never reopened by an old Discord message; a new, confirmed attack creates a new episode; a repeated or incomplete snapshot never invents an attack; the tower, its cooldown and a defense episode are three independent concepts; the cooldown status must be current regardless of its source.

## What Changes

- Separate **tower identity** from **episode identity**: many defense rows per tower, at most one open.
- A new defense episode is created from Discord only under strict, idempotent rules; ambiguous cases become reviewable **candidates**, never silent defenses.
- A **signal ledger** remembers every processed Discord message so re-reading cannot recreate or reopen anything.
- Cooldown status becomes a **function of time** (effective status), not a stored claim.
- Reminder candidates are produced by one source-independent evaluation pass.
- A Hub-set cooldown stays authoritative **until it expires**; afterwards any newer observation may replace it (owner to confirm).

This change is a design and plan only. No product code is changed until the owner approves implementation.

## Capabilities

### New Capabilities
- `tower-defense-episodes`: identity, creation, closing and deduplication of defense episodes per physical tower.
- `tower-cooldown-state`: effective cooldown status and source-independent reminder evaluation.

### Modified Capabilities
<!-- openspec/specs is empty until verify-safety-patch-b1 is archived; the tower-defense-discord-reconciliation requirements gain an episode dimension at implementation time. -->

## Impact

- Database: one additive migration (035) — new columns/indexes on `family_tower_defenses`, two small tables (`family_tower_signal_ledger`, `family_tower_episode_candidates`). No applied migration is edited.
- Code: `pg-tower-defense-repository.ts`, `tower-defense-repository.ts` (in-memory parity), `tower-defense-service.ts`, `tower-guard-auto-sync-service.ts`; DTO for cooldown; tests.
- Not touched: Quant RP Helper, Ember Gate, accounting, the manual (Hub-created) defense flow.
- Depends on: PR #2 merged. Compatible with `add-multi-project-core` (adds `project_id` later) and `redesign-quant-tower-system` (this change is its safe first step).
- Needs owner input: samples of real Tower Guard bot messages (see design, Open Questions).

## Update 2026-12-06: assumptions superseded by the owner decision

The owner decided that **our own Dragon House Hub and Bot create captures, defenses, results and holdings**; a third-party Tower Guard is optional. This change is kept as history and for its already implemented safe parts (B1 guards, M1/S1, the safe part of H1). The following assumptions are **SUPERSEDED** (not deleted):
- *Discord-originated episodes created from Tower Guard cards, with candidates and a signal ledger, and the need for real card samples (Q1-Q3) as a prerequisite.* Superseded: episodes are created by our own confirmed actions. The candidate/ledger machinery is relevant only to an optional observation adapter (`redesign-quant-tower-system`, PR P12).
- *The draft migration 035 as the core of S2.* Superseded for the core: its identity index concerns only `external_source`/`external_id` rows (Discord import); defenses created by our system have `external_source = null`. The core needs a different rule: **at most one open activity per tower** (verified missing: three open Hub-created defenses on one tower are accepted by the current schema). The draft and its rollback stay in `docs/drafts/` for the adapter.

Still valid: effective КД status and source-independent reminders (S1), the rule that a card without a fall of protection never invents a defense, terminal rows are never reopened, one defense row per episode with its own calendar/reward keys.

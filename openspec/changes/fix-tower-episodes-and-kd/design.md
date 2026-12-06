# Design

## Context (verified in code on 2026-12-05, HEAD `da67a99`)

- `family_tower_defenses` (migration 014): unique `(external_source, external_id)`, unique `sync_idempotency_key`, unique `event_projection_key`. Discord import sets `external_id = tower:<N>`, `sync_idempotency_key = discord-tower-guard:tower:<N>`, `event_projection_key = tower-defense:discord:tower:<N>`. All three are per-tower, so only one row per tower can ever exist.
- Tower Guard card: `ExternalTowerGuardSignal` carries `externalId` (= Discord message id), `messageCreatedAt`, `messageEditedAt`, `towerNumber`, `protectionDown`, `cooldownNeedsUpdate`, `cooldownAt`. `fetchTowerGuardMessages` keeps only the **newest message per tower** in the read window (`discord-service.ts:386-411`).
- B1 guards (terminal rows never change; Hub-edited rows are skipped; older signals ignored) are correct and stay.
- `family_tower_cooldown_states`: one row per tower; `cooldown_status` is stored; time-dependent.
- The calendar uses `tower_defense:<event_projection_key>` as item id; rewards use `tower-defense:<defenseId>`. Both must stay unique per episode.

## Goals / Non-Goals

**Goals:** many episodes per tower; no duplicates; no reopening; no invented attacks; cooldown always current; reminders independent of source; additive migration; reversible until the first new-style episode exists.
**Non-Goals:** the new capture/defense/KD product (`redesign-quant-tower-system`); multi-project; changing tower rules; implementing anything before approval.

## Decisions

### D1. Episode identity = `(external_source, external_id, episode_key)`
- `external_id` stays `tower:<N>` (tower identity). A new nullable column `episode_key text` identifies the episode.
- Legacy rows get `episode_key = 'legacy'`. New Discord episodes use `episode_key = 'msg:<first Discord message id>'` (placeholder strategy, see D3).
- Unique index `(external_source, external_id, episode_key)` replaces the old unique index on `(external_source, external_id)`.
- **At most one open episode per tower** by a partial unique index on `(external_source, external_id)` where `status in ('draft','scheduled','gathering','active')`. This is the database-level duplicate guard.
- `sync_idempotency_key` and `event_projection_key` for new episodes include the episode key: `discord-tower-guard:tower:<N>:<episode_key>`, `tower-defense:discord:tower:<N>:<episode_key>`. Legacy values are untouched.
- Alternatives rejected: a separate `episodes` table now (bigger blast radius, the defense row already is the episode); using `starts_at` in the key (not stable across edits).

### D2. Signal ledger (idempotency and "never reopen")
`family_tower_signal_ledger(message_id text primary key, tower_number int, observed_state jsonb, first_seen_at, last_seen_at, last_edit_at, episode_id uuid null, outcome text)` with `outcome in ('applied','ignored_terminal','ignored_old','candidate','created_episode')`. Every processed message is recorded. A message already in the ledger can never create an episode and can never reopen a terminal one.

### D3. New-episode rule (Discord origin)
A signal may start a new episode **only if all hold**:
1. The snapshot is `complete` (not degraded or truncated). A degraded or empty snapshot never creates anything.
2. The message id is not in the ledger.
3. Its time (`editedAt ?? createdAt`) is strictly later than the tower's last terminal episode (`completed_at`/`ended_at`).
4. It shows the attack condition (`protectionDown = true`). **Open question Q1: is this the right indicator?**
5. No open episode exists for the tower (enforced by the partial unique index).
6. **Debounce:** the same message is observed in two consecutive complete snapshots (default one sync interval apart, configurable). This is the "confirmed attack" requirement and removes transient edits.

If conditions 1–3 and 5 hold but 4 or 6 is uncertain, the signal becomes a **candidate** (`family_tower_episode_candidates`, status `pending`), visible to managers with a one-click "start episode" and "dismiss". A Hub manager can always start an episode manually. **Owner rule (2026-12-05): until the Tower Guard message semantics are proven, every new episode originating from Discord requires manager confirmation.** `auto_accept_episodes` is therefore a gated configuration flag, **off by default**, and it may be switched on only after (a) real message samples have been supplied and checked, (b) the owner has recorded the decision in `docs/DECISIONS.md`. With the flag off the system never creates a Discord episode on its own; with it on only rules 1–6 create one. Manually created Hub episodes are unaffected.

Every episode (manual, accepted candidate, or auto-accepted) has: its own episode key, the tower, times, participants, commander, result, history, and its own calendar and Discord links.

Same-message edits after the episode ended: the message id is in the ledger, so it is ignored (never reopens). If the bot edits one card in place for every attack (Q2), the id-based key cannot detect new attacks; the strategy then switches to an edge rule (observed protection state changes from up to down after the last terminal time) behind the same candidate flow. Neither strategy invents an attack from a re-read.

### D4. Closing
- Hub actions (`complete`, `cancel`) are unchanged.
- The conservative stale-close from B1 stays, but closes with `result = 'cancelled'` and reason `not_present_in_confident_snapshot`, and no longer blocks a later episode (the partial unique index only counts open rows).

### D5. M1: effective cooldown status
- Stored `cooldown_status` becomes a cache. Every read computes `effectiveStatus = missing` if no `cooldown_at`; `stale` if `cooldown_at <= now`; else `current`. No migration needed.
- Reminder evaluation moves out of the Discord upsert into one repository method `listKdReminderCandidates(now, intervalSeconds)` that scans all cooldown states regardless of `source`, applies the existing dedupe (`missing_condition_key`, `last_kd_reminder_at`, interval) and returns candidates. The sync tick calls it after reconciliation. The same method is used for Hub-set cooldowns.
- Source precedence (**revised 2026-12-05**): an old or unconfirmed Discord signal never overwrites a fresh confirmed Hub record, and a difference beyond the tolerance is a **conflict with a warning, never a silent overwrite**. The full model (entry log, tolerance, conflict resolution, history, Hub and Discord entry) is `tower-kd-entry-and-conflicts`. This change keeps only the minimum: effective status, source-independent reminders and the no-silent-overwrite rule (the earlier "Hub is authoritative until it expires, then Discord may replace it" idea is withdrawn).
- The B1 timestamp-ordering guard is kept.

### D6. In-memory repository parity
`MemoryTowerDefenseRepository` implements the same episode, ledger, candidate and reminder semantics, and the PostgreSQL and in-memory reminder behaviour are aligned (resolves the divergence found earlier: PostgreSQL repeats each interval, in-memory only on change). Owner picks the cadence (tower question 8).

### Migration 035 (sketch, not a file yet)
```sql
alter table family_tower_defenses add column if not exists episode_key text null;
update family_tower_defenses set episode_key = 'legacy'
  where external_source is not null and external_id is not null and episode_key is null;   -- small, idempotent
drop index if exists idx_family_tower_defenses_external_identity;
create unique index idx_family_tower_defenses_external_episode
  on family_tower_defenses (external_source, external_id, episode_key)
  where external_source is not null and external_id is not null;
create unique index idx_family_tower_defenses_one_open_episode
  on family_tower_defenses (external_source, external_id)
  where external_source is not null and external_id is not null
    and status in ('draft','scheduled','gathering','active');
create table family_tower_signal_ledger (...);          -- see D2
create table family_tower_episode_candidates (...);     -- id, tower_id, signal_message_id unique, detected_at, status, evidence jsonb, decided_by, decided_at
```
Written as a new file without `BEGIN/COMMIT` (see `harden-migration-runner-transactions`). Applied migrations are not edited.

## Risks / Trade-offs

- Bot message semantics unknown (new message per attack vs edited card) → candidate flow, flag off by default, samples requested (Q1–Q3).
- Replacing a unique index is the one non-additive step → verified on a throwaway cluster with legacy-shaped data; rollback only possible while no second episode per tower exists (documented).
- A phantom candidate could annoy managers → candidates expire after a configurable time; dismissals are remembered in the ledger.
- Two repositories must stay in parity → shared test cases run against both.
- Debounce adds one sync interval of latency (default 60 s) → acceptable; configurable.

## Migration / Rollout Plan

1. Merge PR #2. 2. Owner approves this design and supplies samples. 3. Implement behind `auto_accept_episodes=false`. 4. Verify on throwaway PostgreSQL (legacy data, parallel syncs, replays). 5. Real Playwright and CI. 6. Enable auto-accept only after the owner confirms semantics on real cards. Rollback: disable the flag; the migration stays harmless.

## Test Plan (must all fail without the corresponding code)

PostgreSQL, parallel and sequential: (1) terminal episode stays unchanged; (2) a new unseen later message after a terminal episode creates exactly one new episode (50 concurrent syncs → one row); (3) re-reading the same snapshot ×N creates nothing; (4) degraded or empty snapshot creates nothing; (5) an old message (time ≤ terminal time) is ignored; (6) same-message edit after completion is ignored; (7) two open episodes impossible (index); (8) debounce: first observation → candidate only, second → episode (flag on); (9) flag off → candidates only; (10) manager accepts/dismisses a candidate; (11) legacy row keeps its keys and calendar id; (12) calendar and reward keys unique per episode; (13) Hub-set KD expires → effective `stale`, exactly one reminder candidate per interval, no duplicates; (14) Hub KD not overwritten before expiry, replaced by a newer Discord value after; (15) in-memory and PostgreSQL give identical results on the shared cases; (16) mutation checks for every new guard.

## Effort estimate (rough)

H1 about 2 days including migration and tests; M1 about 1 day; both after approval. Real-card verification depends on samples.

## Open Questions

- **Q1.** Which card state means "a new attack began": `protectionDown = true`, a new message, or something else? Need 3–5 anonymised real messages for: attack started, defended, lost, protection set.
- **Q2.** Does the bot post a **new message** per event or **edit one card** per tower?
- **Q3.** Are old cards ever deleted or re-posted (would break id-based keys)?
- **Q4.** Closed: replaced by the owner's conflict rule; see `tower-kd-entry-and-conflicts` (K1–K6).
- **Q5.** Reminder cadence (tower question 8) and who receives them.

## Superseded by the 2026-12-06 owner decision (history kept)

- **D1 (episode identity by `episode_key` on `external_id`) and D2 (signal ledger):** SUPERSEDED for the core. Defenses created by our system are independent rows with their own `event_projection_key`; the old unique index does not apply to them (`external_source is null`). Needed instead: a partial unique index on the tower for open activities. D1/D2 remain a valid design for an **optional Tower Guard observation adapter**.
- **D3 (new episode from Discord messages with debounce, candidates, `auto_accept_episodes`):** SUPERSEDED for the core. New activities come from organisers' confirmed actions in the Hub or Discord. Open question Q1-Q3 (bot semantics) no longer blocks the core.
- **D4, D5, D6:** unchanged and implemented (D5/D6 as S1).
- **Open question Q5 (reminder cadence/recipients):** still open; handled in `redesign-quant-tower-system` D9.

See `docs/design/quant-unified-hub-discord-management.md` sections 2 and 9.

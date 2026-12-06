# Tasks

Planning only. Nothing is implemented; implementation needs the owner's approval and PR #2 merged.

## 1. Evidence and decisions

- [x] 1.1 Reproduce H1 and M1 by reading code and schema (unique indexes, `external_id`, cooldown computation, reminder source). Evidence in proposal.md. **H1 reproduced by running code** on 2026-12-05: `src/tower-defense/h1-known-defects.pg.test.ts` (3 characterization tests on PostgreSQL; to be replaced by the episode tests when S2 lands). M1 was reproduced the same way and then fixed in S1 (its two evidence tests were removed). New finding: a card with the protection still up already creates a `gathering` defense (invents a defense), so H1 also needs a new creation condition, not only new keys.
- [x] 1.4 Final implementation plan, acceptance criteria and stages S0-S4: `docs/runbooks/h1-m1-implementation-plan.md`. Samples needed from the owner: `docs/runbooks/tower-guard-card-samples.md`.
- [ ] ~~1.2 Owner provides 3-5 anonymised real Tower Guard messages~~ **SUPERSEDED 2026-12-06:** no longer blocks the core path (our own bot creates episodes). Needed only if the optional Tower Guard observation adapter is built.
- [ ] 1.3 Owner approves the design and the effort estimate.

## 2. Implementation (after approval)

> **2026-12-06:** tasks 2.1-2.3 and 2.5 below describe the Tower Guard-driven S2 and are **SUPERSEDED for the core** by `redesign-quant-tower-system` P1-P8 (own activities, one open activity per tower, participants, outbox). They are kept as the design of the optional observation adapter. Task 2.4 (S1) and 2.6 (safe part of H1) are done and remain valid.

Staging (see the plan): **S1 = M1 is done** (PR #6). S2 = migration 035 + ledger + candidates + new creation condition (flag off, candidates only); S3 = manager actions; S4 = auto-accept decision after real cards. Tasks 2.1-2.3 and 2.5 belong to S2/S3.

- [ ] 2.1 Migration 035 as a new file (no BEGIN/COMMIT); verify on a throwaway cluster with legacy-shaped data: `db:migrate`, `db:verify`, earlier checksums unchanged.
  - Draft prepared and validated on a throwaway database (21/21 checks incl. rollback); NOT applied and NOT in `migrations/`: `docs/drafts/h1-035-episodes.draft.sql`, `docs/drafts/h1-035-episodes.rollback.sql`, `docs/verification/h1-035-draft-probe.mjs`. Moving it into `migrations/035_*.sql` needs the owner's separate approval; `db:verify` (`verify-schema.ts`) must then learn the new objects.
- [ ] 2.2 Episode creation, ledger, candidates in PostgreSQL and in-memory repositories; reconciliation uses the open episode or the candidate flow.
- [ ] 2.3 Manager actions: accept/dismiss a candidate, manual start (routes, permissions, audit).
- [x] 2.4 (S1, implemented on branch `feat/m1-effective-kd-s1`) Effective cooldown status computed from the real end time at read time (`tower-cooldown.ts`, `TowerDefenseService.listTowers`); one source-independent reminder evaluation (`listKdReminderCandidates`) in PostgreSQL and in-memory repositories, used by the reconcile result and by the auto-sync tick even when the Discord snapshot is empty; no schema change. The full entry/conflict model stays in `tower-kd-entry-and-conflicts`.
- [ ] 2.5 Config flags: `auto_accept_episodes` (default false), debounce interval, candidate expiry.
- [x] 2.6 (H1 safe part, implemented locally on `feat/h1-safe-no-invented-defense`, not pushed) A Tower Guard card creates or changes a defense **only when the card itself says the protection fell** (`protectionDown`). A card with the protection up, or one that only asks for a КД update, is recorded as tower/cooldown state only; it neither invents a `gathering` defense nor downgrades an active one. The skipped cards are counted (`nonAttackSignalCount`) and reported as a manual-review warning. PostgreSQL and in-memory repositories behave the same. This does NOT change the one-defense-per-tower keys: a second attack after a finished defense still produces no new episode (that needs migration 035 and the real card samples).

## 3. Verification (must precede any commit)

### S1 acceptance criteria (M1, approved 2026-12-05)

- AC-M1-1 `cooldownStatus` in API responses is derived from the real end time: `missing` without a time (or when the bot card asked for an update), `stale` from the end time on, otherwise `current`; the stored value is never rewritten by reading.
- AC-M1-2 An expired cooldown from any source (Hub or Discord) yields exactly one reminder candidate per interval; repeated evaluation inside the interval adds none; a newly entered КД resets the cycle.
- AC-M1-3 An expired cooldown never changes ownership (the tower stays active and held, shown as vulnerable) and never creates, closes or edits a defense episode; completing a won defense never starts, moves or clears a cooldown.
- AC-M1-4 An older or unconfirmed Discord signal never overwrites a fresh Hub record (B1 guard kept); the 2/10-minute tolerance model belongs to `tower-kd-entry-and-conflicts`.
- AC-M1-5 PostgreSQL and the in-memory repository give the same results on the shared cases; reminders are also evaluated when the Discord snapshot is empty or degraded.
- AC-M1-6 No migration, no schema change, Tower Guard sync stays off; the "invented defense from a protection-up card" defect is H1 and is not changed here.

- [ ] 3.1 The 16 tests of the test plan in design.md; each guard mutation-checked.
- [ ] 3.2 Parity tests between in-memory and PostgreSQL repositories.
- [ ] 3.3 Full backend suite in CI mode on a fresh PostgreSQL, real Playwright, GitHub Actions.
- [ ] 3.4 Real-card check with the owner before enabling `auto_accept_episodes`.

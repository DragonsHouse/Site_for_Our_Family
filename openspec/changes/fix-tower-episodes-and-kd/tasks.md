# Tasks

Planning only. Nothing is implemented; implementation needs the owner's approval and PR #2 merged.

## 1. Evidence and decisions

- [x] 1.1 Reproduce H1 and M1 by reading code and schema (unique indexes, `external_id`, cooldown computation, reminder source). Evidence in proposal.md; not yet reproduced by running code.
- [ ] 1.2 Owner provides 3-5 anonymised real Tower Guard messages (attack started, defended, lost, protection set) and answers Q1-Q3, Q5. A one-off **read-only** capture of real cards is possible only with the owner's explicit approval (see `docs/runbooks/b1-integration-plan.md`, section H1).
- [ ] 1.3 Owner approves the design and the effort estimate.

## 2. Implementation (after approval)

- [ ] 2.1 Migration 035 as a new file (no BEGIN/COMMIT); verify on a throwaway cluster with legacy-shaped data: `db:migrate`, `db:verify`, earlier checksums unchanged.
- [ ] 2.2 Episode creation, ledger, candidates in PostgreSQL and in-memory repositories; reconciliation uses the open episode or the candidate flow.
- [ ] 2.3 Manager actions: accept/dismiss a candidate, manual start (routes, permissions, audit).
- [x] 2.4 (S1, implemented on branch `feat/m1-effective-kd-s1`) Effective cooldown status computed from the real end time at read time (`tower-cooldown.ts`, `TowerDefenseService.listTowers`); one source-independent reminder evaluation (`listKdReminderCandidates`) in PostgreSQL and in-memory repositories, used by the reconcile result and by the auto-sync tick even when the Discord snapshot is empty; no schema change. The full entry/conflict model stays in `tower-kd-entry-and-conflicts`.
- [ ] 2.5 Config flags: `auto_accept_episodes` (default false), debounce interval, candidate expiry.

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

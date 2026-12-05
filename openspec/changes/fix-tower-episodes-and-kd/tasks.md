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
- [ ] 2.4 Effective cooldown status in DTOs; source-independent reminder evaluation; no-silent-overwrite rule (full entry/conflict model is `tower-kd-entry-and-conflicts`).
- [ ] 2.5 Config flags: `auto_accept_episodes` (default false), debounce interval, candidate expiry.

## 3. Verification (must precede any commit)

- [ ] 3.1 The 16 tests of the test plan in design.md; each guard mutation-checked.
- [ ] 3.2 Parity tests between in-memory and PostgreSQL repositories.
- [ ] 3.3 Full backend suite in CI mode on a fresh PostgreSQL, real Playwright, GitHub Actions.
- [ ] 3.4 Real-card check with the owner before enabling `auto_accept_episodes`.

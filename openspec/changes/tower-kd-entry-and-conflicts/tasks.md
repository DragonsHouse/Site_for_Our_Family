# Tasks

Planning only. Implementation starts only after the safe integration plan (PR #2 merge, branch workflow) and the owner's approval.

## 1. Decisions and evidence

- [x] 1.1 Requirements captured from the owner (2026-12-05); current cooldown/Hub/Discord behaviour read in code.
- [x] 1.2a K1 answered and final (2026-12-05): tolerance 2 minutes, soft warning over 2 to 10 minutes, hard conflict over 10 minutes.
- [ ] 1.2b Owner answers K2-K6 (who may enter and who is responsible, self-edit window, bot-observed display, time zone, escalation).
- [ ] 1.3 Permissions `confirm_tower_repair` agreed together with B2.

## 2. Implementation (after approval, after `fix-tower-episodes-and-kd` effective status)

- [ ] 2.1 Migration for entries and resolutions with backfill from `family_tower_cooldown_states`; verify on a throwaway PostgreSQL with legacy-shaped data.
- [ ] 2.2 KD service with per-tower advisory lock, optimistic version, duplicate/conflict logic and audit; in-memory parity.
- [ ] 2.3 Hub routes, form, conflict banner, history view.
- [ ] 2.4 Discord button, modal (`HH:MM`), stale-message handling, correction notice; all through the atomic claim.
- [ ] 2.5 Tower Guard sync writes `observed` entries through the same service.
- [ ] 2.6 Warning and re-announce pipeline; reminder offsets.

## 3. Verification (before any commit)

- [ ] 3.1 The test plan in design.md, each guard mutation-checked; race tests with real parallel connections.
- [ ] 3.2 Real Playwright for the Hub flow; Discord logic with fakes only; no live Discord.
- [ ] 3.3 Backend suite in CI mode and GitHub Actions green.

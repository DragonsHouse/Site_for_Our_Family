# Tasks

Planning only. Each phase becomes its own OpenSpec change when approved. Nothing is implemented.

## 1. Preconditions

- [ ] 1.1 PR #2 merged; `fix-tower-episodes-and-kd` approved and implemented.
- [ ] 1.2 Owner answers Q-A..Q-H and the rate and permission questions in `docs/decisions/quant-nj-open-questions.md`.
- [ ] 1.3 Permission model agreed together with B2.

## 2. Phases (each a separate change with its own verification)

- [ ] 2.1 Phase 1: activity type, `awaiting_result`, participants and stacks (additive migrations, in-memory parity, tests).
- [ ] 2.2 Phase 2: holdings (three slots) and protection periods with backfill from cooldown states; shot log; effective states.
- [ ] 2.3 Phase 3: rate rules (inactive) and idempotent accrual, blocked until rates approved; concurrency and duplicate tests.
- [ ] 2.4 Phase 4: Discord board and buttons, reminders; projection tests without live Discord.
- [ ] 2.5 Phase 5: stable map point uid and activity map references; frontend map selection.
- [ ] 2.6 Phase 6: voice announcements (flag off), separate change, separate approval, owner decides TTS and cost.
- [ ] 2.7 Phase 7: newcomer guide from the outline, after facts are confirmed.

## 3. Verification rules for every phase

- [ ] 3.1 Throwaway PostgreSQL, fresh and legacy-shaped data; mutation check of every new guard.
- [ ] 3.2 Real Playwright run; Quant RP Helper and Ember Gate untouched.
- [ ] 3.3 GitHub Actions green before any merge; no live Discord mutation without approval.

## 4. Plan of small independent PRs (2026-12-06; nothing implemented, each needs its own approval)

Detailed in `docs/design/quant-unified-hub-discord-management.md` section 12.

- [ ] P1 Activity core **and holdings (three slots)**: type, `awaiting_result`, results, one open activity per tower and type, confirmation safety. Specified in `openspec/changes/add-tower-activities-core`; draft SQL validated, not applied.
- [ ] P2 Participants: single record, versions, idempotency, concurrency tests.
- [ ] P3 Discord participation: readiness select, card revision in `custom_id`, activity creation from Discord.
- [ ] P4 Commander: attendance and result; `awaiting_result` without side effects.
- [ ] P5 Persistent holding card projection (the holdings themselves are in P1).
- [ ] P6 Protection periods, repair intent, "КД накинуто", main/backup repairer.
- [ ] P7 КД entries and conflicts (migration 036): 2 min tolerance, 2-10 min soft warning, over 10 min hard conflict.
- [ ] P8 Projection outbox, board, cards, log channel, deleted-card recovery.
- [ ] P9 Map `uid`, snapshots, "Де вишка?", calendar.
- [ ] P10 Accruals (blocked until the base amount is approved).
- [ ] P11 Newcomer guide (final).
- [ ] P12 (optional) Tower Guard observation adapter.

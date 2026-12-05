# Design

## Context and method

Reconstruction on 2026-12-05 from Git history (70 commits), the committed code at `HEAD 191a441`, the uncommitted Safety Patch B1 working tree, 35 migrations, backend and frontend tests, the README and the B1 OpenSpec documents. A read-only research pass produced `docs/research/tower-defense-history-draft.md`; its key claims were re-verified against the code (13 commit hashes exist with matching dates and subjects; `closeStale` rule, `INVALID_ATTENDANCE_MEMBER`, manager rule, 3-reminder limit, 7-day window, snapshot confidence and the PostgreSQL/in-memory reminder divergence all match the source).

**Evidence key (used in the sibling specs):**
- **[P]** documented: README (commit `181131b`), a comment in migration `027`, OpenSpec/DECISIONS.
- **[T]** asserted by an automated test or a database constraint.
- **[I]** current implementation only; there is no sign that the owner decided it.

No level means "owner confirmed". The strongest signal in this repository is a rule that a test asserts or a migration comment explains. The owner reviews every [I] item.

## Timeline: what changed the old model

| Date | Commit | Effect |
|---|---|---|
| 2026-07-28 | `494768d` | **Old model**: frontend-only, mock data, pure domain functions in `chrome_app`, no backend/DB/Discord. |
| 2026-09-04 | `2298c61` | **Backend model**: migration `014` (towers, defenses, responses, attendance, fire-guard roster), `025` (Discord orchestration), calendar aggregation, permissions in the service, Discord buttons `dh:t:*` and `/dragon tower`. |
| 2026-09-09 | `e36e092` | Cancellation records `endedAt` only if the defense had started. |
| 2026-09-28 | `32cea77` | **Tower Guard Auto Sync v1**: any author in the channel, top 3 signals, fallback to the first owner as actor, any timestamp read as cooldown. |
| 2026-10-07 | `181131b` | **Current Tower Guard model**: trusted sources only (`DISCORD_TRUSTED_*`), migration `027` (commander may be unknown), `028` (cooldown state, audit actor types), explicit cooldown label, snapshot confidence `complete`/`degraded`, capter role reminders, manual KD update with version check, README boundaries for Discord automation. |
| uncommitted | B1 | Terminal states, older data and Hub edits protected from Discord; advisory lock; conservative stale closing. |

## Differences old → current

| Aspect | Old (`494768d`) | Current (HEAD + B1) |
|---|---|---|
| Source of truth | frontend + mock data | backend + PostgreSQL; frontend must not fall back locally (test) |
| States and transitions | same set and table | same table; also enforced by database CHECK |
| Rights | none (pure functions) | manager (owner / rank ≥ 8 / `manage_events` / `manage_family_quests`) or the commander |
| Response vs attendance | separate lists; attendance needs no response | separate tables; attendance requires an active response |
| Response to a closed defense | not checked | rejected |
| Commander | mandatory, dedicated assign function | mandatory for manual defenses, may be empty for Discord imports (027); changed only via general update |
| Guard counts | no order check | `0 < min ≤ recommended ≤ max` (constraint); imports use 1/1/3; `max` not enforced against responses |
| Readiness levels | critical / insufficient / ready / reinforced | not in backend; Discord shows joining / confirmed / present vs minimum |
| Fire Guard roster | derived from ranks, mock availability | persistent table, read-only API, does not gate responses |
| Duplicate defenses | one live defense per event id | unique `(external_source, external_id)`, sync key and projection key |
| Calendar | defense projected into a Dragon Event with 30/5-minute reminders | calendar aggregates defenses on read; defenses are not event rows; no start reminders |
| Cancellation time | `endedAt = now` always | `endedAt` only if started |
| Discord | none | publication, buttons, slash command, trusted ingestion, Auto Sync, KD reminders |
| Trusted sources | n/a (`32cea77`: none) | only configured bot / application / webhook ids; channel allowlist |
| Parser | `32cea77`: any timestamp as cooldown | cooldown only after an explicit label |
| Auto Sync actor | `32cea77`: fallback to first owner | configured system actor required |
| Signal selection | `32cea77`: top 3 | all current (≤ 7 days), newest per tower |
| Snapshot safety | none | `complete` / `degraded`; stale closing only for complete snapshots |
| KD tracking | none | cooldown state table, reminders to the capter role, manual KD with version conflict |
| Reminder cadence | n/a | PostgreSQL repeats each interval; in-memory only on condition change (divergent) |
| Hub vs Discord | n/a | B1: Hub edits, Hub cooldown and terminal states are never overwritten; older data ignored; advisory lock |

## Do not regress (guard list)

These behaviours come from the current model and SHALL NOT be reverted during Safety Patch B1, refactoring or the multi-project adaptation without an explicit owner decision:

1. Backend/PostgreSQL is authoritative; no local fallback for tower data in the frontend.
2. Response and attendance stay separate; attendance requires an active response; only a manager or the commander confirms it.
3. `completed` and `cancelled` are final and never reopened by Discord.
4. Discord imports may have no commander; none is invented.
5. Only trusted sources and the allowlisted channel are ingested; no hard-coded ids.
6. The cooldown is read only from an explicit label.
7. Stale defenses are closed only for a `complete` snapshot; a `degraded` snapshot changes nothing.
8. Auto Sync requires a configured system actor; there is no owner fallback.
9. Reminders mention only the capter role; never `@everyone` or `@here`.
10. Hub-owned data wins over Discord (B1).
11. Calendar aggregation: defenses are not copied into event rows.

## Open owner questions (14)

1. Who may manage defenses: why rank ≥ 8 and `manage_family_quests`? Should a commander manage only their own defense?
2. May a manager reach `completed`/`cancelled` via the general update (`status`/`result` accepted there, no transition check)?
3. Reminders: PostgreSQL repeats each interval, in-memory only on change. Which is intended? Should `skipped`/`failed` suppress the next attempt for a full interval?
4. Is the limit of 3 reminders per pass intended (anti-spam) or a leftover?
5. Is the truncation test `fetchedCount >= limit` right (it compares parsed towers with raw messages)? Should a truncated read really block all closing, and may an empty window (no signal in 7 days) mean every Discord defense stays open?
6. Should `maximumGuardCount` cap responses? Why 1/1/3 for imports?
7. Should roster membership gate responses or commander choice? Should roster management exist in the API?
8. Should readiness levels return (backend or UI)?
9. Are the 30/5-minute start reminders still wanted, and where?
10. Defenses edited in the Hub are frozen for Discord forever (B1, fail-safe): is a manual "release to Discord" action desired?
11. "Каптерики": the code knows only a Discord role id. Who are they and should it be one role?
12. What does "stack" mean for towers (the word does not exist in tower code); is it min/recommended/max or a roster grouping?
13. Time zone names differ (`Europe/Kiev` for manual, `Europe/Kyiv` for Discord): unify?
14. Can a defense with no commander be started or completed? Should one be assigned before `start`?

## Roadmap items created by this change

- R-T1: owner reviews the 14 questions and confirms or changes the [I] rules (`docs/DECISIONS.md`).
- R-T2: characterization tests for every [I] rule the owner confirms (so they become [T]).
- R-T3: align PostgreSQL and in-memory reminder behaviour after question 3.
- R-T4: review the `PATCH` status path after question 2.
- R-T5: project dimension for towers in `add-multi-project-core` (towers, defenses, roster, cooldown, lock key, external ids).
- R-T6: keep this spec as the baseline for any future tower change (a change that alters a [P] or [T] rule needs owner approval).

## Risks

- Treating [I] behaviour as a product rule. Mitigation: evidence labels and owner review.
- Silent drift between the spec and code. Mitigation: R-T2 characterization tests.


## Оновлення 2026-12-05: рішення власника, що змінюють частину цього опису

Цей change описує **поточну** реалізацію. Власник затвердив (дивись `fix-tower-episodes-and-kd` і `redesign-quant-tower-system`):
- H1: одна вежа має багато епізодів; завершена оборона не відкривається старим повідомленням; нова підтверджена атака створює новий епізод. Це змінює пункт про один рядок на вежу (`tower:N`) і вимоги `tower-guard-discord-ingestion` щодо відображення сигналу на оборону.
- M1: КД, власник і епізод незалежні; статус КД актуальний незалежно від джерела. Це змінює `tower-kd-reminders` (стан не зберігається, нагадування не залежать від джерела).
- Питання 3 (відповідальні за нагадування), 4, 8 і 12 частково покриті новим баченням (КД від «КД накинуто», 5 год, відповідальні за ремонт).
Правила [I] цього change не вважати підтвердженими, доки власник не відповість на питання; не повертати стару логіку вишок під час B1, рефакторингу чи мультипроєктної адаптації.

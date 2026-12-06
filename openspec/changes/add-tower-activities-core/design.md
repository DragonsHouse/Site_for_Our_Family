# Design

Full technical reference: `docs/design/p1-tower-activities-core-spec.md` (SQL, contracts, consumers, probe results). This file records the decisions.

## Context (verified, 2026-12-06, `main` = `1d44b35`)

- `family_tower_defenses`: status CHECK (`draft, scheduled, gathering, active, completed, cancelled`), result CHECK (`pending, defended, lost, cancelled`); the only identity index is the partial `(external_source, external_id)` for Discord-import rows. No index limits live rows per tower.
- Participation is already unique per `(defense_id, family_member_id)` for responses and attendance (migration 014).
- `completeDefense` reads the status and performs two unconditional updates, so concurrent confirmations can overwrite each other.
- `TowerDefenseService` is the single entry point for Hub routes and Discord handlers.

## Decisions

### D1. Three tiers; only live activities are limited (O4)
Planning (`draft`, `scheduled`) is never limited: any number per tower and type, no commander needed. Live (`gathering`, `active`, `awaiting_result`): `unique (tower_id, activity_type) where status in ('gathering','active','awaiting_result')`. History (`completed`, `cancelled`) is unlimited. A draft never blocks another draft or a real defense. Capture and defense of one tower do not block each other. Two simultaneous live defenses of one tower are impossible, also under parallel requests (index plus conditional updates). A duplicate planned row only yields a soft `PLANNED_DUPLICATE` warning at service level.

### D2. Status flow and results by type
`draft → scheduled → gathering → active → awaiting_result → completed`; `cancelled` from any open state. Defense results `defended|lost`, capture `captured|failed`, `cancelled` for cancelled rows. A result is set only when moving `awaiting_result → completed`; legacy `complete` does both steps in one transaction.

### D3. Database consistency
Open → `result = 'pending'`; `completed` → final result; type → allowed results. An `awaiting_result` row never carries a result, so result-based payroll and achievement queries never see it.

### D4. Terminal immutability trigger
A completed or cancelled row cannot change `status`, `result`, `activity_type`, `tower_id`; `completed_at`/`completed_by` can be set once (current two-step completion) and not changed; `ON DELETE SET NULL` of a deleted confirmer is allowed. Defense in depth behind the conditional update of D6.

### D5. Commander before active (O3)
A trigger rejects `active` / `awaiting_result` without a commander for own activities (not for rows with `external_source`, observations of a third-party bot); it fires only on status/commander changes, so legacy rows without a commander can still be edited and closed.

### D6. Holdings with slot reservation (O1, O2, O7)
`family_tower_holdings(slot 1-3, status reserved|held|released)`; unique slot and unique tower for `reserved + held`. A capture becoming `active` reserves the lowest free slot in the same transaction under `pg_advisory_xact_lock('dragon-house:tower-holdings')`; no free slot refuses the start (`409 HOLDING_LIMIT_REACHED`) before anything changes. Confirming `captured` promotes `reserved → held`; `failed`/`cancelled` releases the reservation; `lost` defense releases a `held` slot. A deferred constraint trigger checks at COMMIT that `captured` has a confirmed holding and that a finished capture keeps no reservation. Consequence: a confirmed capture can never fail for lack of a slot and a fourth tower cannot exist. Initial holdings are entered once by an authorized manager through the Hub with audit and duplicate check; nothing is backfilled or imported. `family_tower_settings.ownership_enforced` (default `false`) switches the strict check (capture others' towers, defend our own) on after the initial entry.

### D7. Confirmation is atomic and idempotent
One transaction: `select ... for update`, conditional `update ... where status = 'awaiting_result'`, the type/result side effect, an audit event. Same result repeated returns the stored outcome; a different result gets `409 RESULT_ALREADY_CONFIRMED`. Discord idempotency reuses the existing action claim.

### D8. Conflict reporting (O6)
`409 TOWER_OPEN_ACTIVITY_EXISTS` carries `towerId`, `activityType`, `existingActivityId`, status, title, commander and a Hub link. Hub shows a card with a "go to the existing activity" action; Discord answers ephemerally with the same facts and the Hub link.

### D9. No automatic capture rewards (O5)
Capture is not counted as defense by achievements, XP or accounting; no rewards or accruals are created for captures; base salary stays undefined.

### D10. Compatibility
All API changes are additive except the deliberate `409`. Legacy `complete` keeps its behaviour for old clients and Discord buttons. `PATCH` cannot set `completed` or `awaiting_result`. The Tower Guard import must use the guarded insert; the calendar maps `awaiting_result` to `active`.

### D11. Migration safety (O8, O9)
The draft refuses to run (changing nothing) when data conflicts, never cleans data automatically, is idempotent, and has a guarded rollback. It is not applied and not in `migrations/`. No production database access, not even read-only; preflight runs only on an isolated copy the owner provides.

## Risks / Trade-offs

- Unknown production data may contain several live activities per tower → the migration refuses; an operator closes the extras.
- The unique index makes the Tower Guard import fail unless it uses the guarded form (sync is off).
- A capture may be refused at start when all three slots are taken or reserved (intended).
- Ownership consistency is not enforced until the setting is switched on after the initial holdings are entered.

## Open Questions

Implementation sequencing and the choice of sub-PRs: `docs/runbooks/p1-implementation-plan.md` (owner approves before any product code).

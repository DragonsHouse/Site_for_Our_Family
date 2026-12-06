# Design

Full technical reference: `docs/design/p1-tower-activities-core-spec.md` (SQL, contracts, consumers, probe results, test matrix, owner decisions). This file records the decisions.

## Context (verified, 2026-12-06, `main` = `1d44b35`)

- `family_tower_defenses`: status CHECK (`draft, scheduled, gathering, active, completed, cancelled`), result CHECK (`pending, defended, lost, cancelled`); the only identity index is the partial `(external_source, external_id)` that concerns Discord-import rows. No index limits open rows per tower: three open Hub-created rows on one tower were accepted on a throwaway schema.
- Participation is already unique per `(defense_id, family_member_id)` for responses and attendance (migration 014).
- `completeDefense` reads the status and performs two unconditional updates (status and result, then `completed_at`/`completed_by`), so concurrent confirmations can overwrite each other.
- `TowerDefenseService` is already the single entry point for both Hub routes and Discord handlers.

## Decisions

### D1. One open activity per tower and type
`unique (tower_id, activity_type) where status in ('draft','scheduled','gathering','active','awaiting_result')`. Per type, so an open capture and an open defense of one tower never block each other; terminal rows are outside the index, so history is unlimited and a new activity can be created right after the previous one is completed or cancelled. `awaiting_result` and `draft` count as open on purpose.

### D2. Status flow and results by type
`draft → scheduled → gathering → active → awaiting_result → completed`; `cancelled` is reachable from every open state. Results: defense `defended|lost`, capture `captured|failed`; `cancelled` for cancelled rows. A result can only be set when moving from `awaiting_result` to `completed` (the legacy `complete` endpoint performs both steps in one transaction).

### D3. Database consistency
Open ⇒ `result = 'pending'`; `completed` ⇒ final result; type ⇒ allowed results. Consequence: an `awaiting_result` row can never carry a result, so result-based payroll and achievement queries never see it.

### D4. Terminal immutability trigger
A completed or cancelled row cannot change `status`, `result`, `activity_type`, `tower_id`; `completed_at`/`completed_by` can be set once (the current two-step completion) and not changed afterwards; `ON DELETE SET NULL` of a deleted confirmer is allowed. This is defense in depth behind the conditional update of D6.

### D5. Holdings
`family_tower_holdings(slot 1-3, status held|released, ...)` with a unique slot and a unique tower for `held` rows. The database cannot hold more than three towers or one tower twice; released history is unlimited. Acquisition runs under an advisory lock choosing the lowest free slot; no free slot rolls the confirmation back. Initial holdings are entered once by a manager (O1); nothing is backfilled because ownership is not modelled today.

### D6. Confirmation is atomic and idempotent
One transaction: `select ... for update`, conditional `update ... where status = 'awaiting_result'`, the type/result side effect (acquire or release a holding), an audit event. A repeated confirmation with the same result returns the stored outcome; a different result gets `409 RESULT_ALREADY_CONFIRMED`. Discord idempotency reuses the existing action claim.

### D7. Compatibility
All API changes are additive except the deliberate `409 TOWER_OPEN_ACTIVITY_EXISTS`. Legacy `complete` keeps its behaviour for old clients and Discord buttons. `PATCH` can no longer set `completed` or `awaiting_result` (it would violate the new checks). Consumers are listed in the technical reference; the achievements module must filter by type, the Tower Guard import must use the guarded insert, the calendar maps `awaiting_result` to `active`.

### D8. Migration safety
The draft refuses to run (changing nothing) when data conflicts, never cleans data automatically, is idempotent, and has a guarded rollback. Applying it needs the owner's separate approval and, before that, the read-only preflight on the target data.

## Risks / Trade-offs

- Unknown production data may contain several open activities per tower → the migration refuses; an operator closes the extras.
- The unique index makes the Tower Guard import fail unless it uses the guarded form.
- Cross-type consistency (do not capture a held tower, do not defend a non-held one) is not enforced until initial holdings exist (O1/O7).

## Open Questions

See `docs/design/p1-tower-activities-core-spec.md` section 11 (O1-O9).

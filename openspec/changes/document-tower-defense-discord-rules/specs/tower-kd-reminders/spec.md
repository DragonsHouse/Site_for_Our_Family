## ADDED Requirements

### Requirement: Cooldown state is kept per tower, separately from defenses [I]
Each tower SHALL have a cooldown state with status `current`, `stale` or `missing`, a source (`discord`, `hub`, `system`), and reminder bookkeeping (last reminder time, reason, result `sent`, `failed` or `skipped`, error, and when the cycle was resolved).

#### Scenario: Status derivation
- **WHEN** a signal has no cooldown time or asks for a cooldown update
- **THEN** the status is `missing`
- **AND** when the cooldown time is not in the future the status is `stale`, otherwise `current`

### Requirement: Reminders go to the capter role, never to everyone [P]
A KD reminder SHALL mention only the configured capter role, SHALL allow only that role in the mention, and SHALL NOT use `@everyone` or `@here`. It SHALL be posted to the Tower Guard channel.

#### Scenario: Role mention only
- **WHEN** a reminder is sent
- **THEN** the allowed mentions contain the capter role and nothing else

### Requirement: A reminder is created once per missing condition [T]
For a missing or stale cooldown, one reminder candidate SHALL be created; repeated polls within the reminder interval SHALL create none; after a valid cooldown appears and is later lost, a new candidate SHALL be created.

#### Scenario: Ten polls in a row
- **WHEN** the same missing cooldown is polled ten times within the interval after a sent reminder
- **THEN** no new candidate appears

#### Scenario: Cooldown restored then lost
- **WHEN** a valid cooldown appears and later disappears
- **THEN** one new candidate is created

### Requirement: Reminder cadence [I]
The reminder interval SHALL default to 3600 seconds (300–86400). At most 3 reminders SHALL be sent per Auto Sync pass; the rest SHALL stay unrecorded and be considered in the next pass, with a warning. Any delivery result (`sent`, `failed`, `skipped`) SHALL be recorded as the last reminder time and therefore suppress another attempt for one interval.

#### Scenario: Five towers missing
- **WHEN** five towers need reminders in one pass
- **THEN** three reminders are sent and a "limited" warning is logged

### Requirement: PostgreSQL and in-memory reminder behaviour differ [I]
In PostgreSQL a reminder SHALL repeat every interval while the cooldown stays missing or stale. The in-memory repository SHALL issue a candidate only when the missing-condition key changes. This divergence is NOT a confirmed rule; the owner decides which behaviour is intended and the implementations SHALL then be aligned.

#### Scenario: Owner decision pending
- **WHEN** the behaviours are compared
- **THEN** the decision is recorded in `docs/DECISIONS.md` before any code change

### Requirement: Manual cooldown updates are conflict-safe and take precedence [T]
A manager SHALL be able to set or clear a tower's cooldown from the Hub with an expected-version check; a stale version SHALL fail with a conflict. A Hub-set cooldown SHALL NOT be overwritten by Discord (see B1) and SHALL be audited as `tower_kd_updated`.

#### Scenario: Stale update
- **WHEN** two managers update the same cooldown from the same version
- **THEN** the second request fails with `TOWER_COOLDOWN_VERSION_CONFLICT`

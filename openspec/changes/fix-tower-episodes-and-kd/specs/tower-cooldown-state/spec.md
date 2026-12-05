## ADDED Requirements

### Requirement: Cooldown status is derived from time
The status of a tower's cooldown SHALL be computed at read time: `missing` without a cooldown time, `stale` when the time has passed, otherwise `current`, regardless of how the value was entered.

#### Scenario: Hub cooldown expires
- **WHEN** a cooldown set from the Hub passes its end time
- **THEN** the tower reports `stale` without any further edit

### Requirement: Reminders do not depend on the source of the cooldown
Reminder candidates SHALL be produced for every tower with a missing or stale cooldown, whether the value came from the Hub or from Discord, with the existing interval-based deduplication.

#### Scenario: Expired Hub cooldown
- **WHEN** a Hub-set cooldown expires
- **THEN** exactly one reminder candidate is produced per reminder interval until it is renewed

#### Scenario: Repeated evaluation
- **WHEN** the evaluation runs several times within one interval
- **THEN** no additional candidate appears

### Requirement: An old or unconfirmed Discord signal never overwrites a confirmed Hub record
A Discord signal that is older than, or not confirmed against, a fresh confirmed Hub record SHALL NOT replace it; a difference beyond the configured tolerance SHALL be surfaced as a conflict with a warning instead of an overwrite (details in `tower-kd-entry-and-conflicts`).

#### Scenario: Different time from Discord
- **WHEN** a Discord signal with a different cooldown arrives while a fresh confirmed Hub record exists
- **THEN** the Hub value is kept and a warning is raised

#### Scenario: No confirmed record
- **WHEN** no confirmed record exists
- **THEN** the Discord value may be shown as unconfirmed

### Requirement: Tower, cooldown and episode are independent
Changing a tower's cooldown SHALL NOT create, close or modify a defense episode, and a defense episode SHALL NOT start or stop a cooldown.

#### Scenario: Defense completed
- **WHEN** a defense is completed
- **THEN** the tower's cooldown is unchanged

## ADDED Requirements

### Requirement: Capture and defense are separate activity types
Every tower activity SHALL have a type, capture or defense, defaulting to defense for existing rows, and SHALL accept only the results of its type: defense `defended` or `lost`, capture `captured` or `failed`. A capture SHALL NOT be counted as a defense by any achievement, activity or accounting rule.

#### Scenario: Result outside the type
- **WHEN** a defense is given the result `captured`
- **THEN** the change is rejected by the database

#### Scenario: Existing rows
- **WHEN** the migration is applied to existing data
- **THEN** every existing activity becomes a defense and no other value changes

#### Scenario: Capture is not a defense
- **WHEN** a capture is completed as captured
- **THEN** defense achievements, defense XP and defense accounting do not count it

### Requirement: Planning is never limited; at most one live activity per tower and type
The database SHALL NOT limit `draft` or `scheduled` activities. It SHALL reject a second live activity (`gathering`, `active` or `awaiting_result`) of the same type for the same tower, SHALL NOT limit completed or cancelled activities, and SHALL allow a live capture and a live defense of the same tower at the same time.

#### Scenario: Drafts do not block
- **WHEN** a tower has ten draft or scheduled defenses
- **THEN** another draft is accepted and a real defense can still be started

#### Scenario: Concurrent creation
- **WHEN** twenty requests create a live defense for one tower at the same time
- **THEN** exactly one succeeds and the others are rejected

#### Scenario: Concurrent start
- **WHEN** twenty scheduled defenses of one tower are moved to gathering at the same time
- **THEN** exactly one starts and the others are rejected

#### Scenario: Unlimited history
- **WHEN** a tower has thirty completed or cancelled activities
- **THEN** a new live activity for it is still accepted

#### Scenario: Different types
- **WHEN** a live defense exists for a tower
- **THEN** a live capture of the same tower is still accepted

#### Scenario: Reuse after closing
- **WHEN** the live activity is completed or cancelled
- **THEN** a new live activity of that type is accepted immediately

### Requirement: A commander is required before an activity becomes active
An own activity SHALL NOT become `active` or `awaiting_result` without a commander. `draft`, `scheduled` and `gathering` MAY lack a commander. Rows imported from a third-party bot and legacy rows without a commander SHALL remain editable and closable.

#### Scenario: Active without commander
- **WHEN** an activity without a commander is started
- **THEN** the change is rejected with COMMANDER_REQUIRED

#### Scenario: Draft without commander
- **WHEN** a draft is created without a commander
- **THEN** it is accepted

### Requirement: Awaiting result has no side effects
While an activity is awaiting its result it SHALL carry the result `pending`, and the system SHALL NOT change holdings, accruals, rewards, achievements, cooldowns or the calendar outcome because of it.

#### Scenario: Result-based reports
- **WHEN** an activity is awaiting its result
- **THEN** payroll and achievement queries that count results do not include it

### Requirement: A result is confirmed exactly once
Confirming a result SHALL be atomic and conditional on the activity awaiting its result; concurrent confirmations SHALL produce one stored result, a repeated confirmation with the same result SHALL return the stored outcome, and a different result SHALL be rejected. A completed or cancelled activity SHALL NOT change its status, result, type, tower or confirmation.

#### Scenario: Parallel confirmations
- **WHEN** ten confirmations with different results arrive at once
- **THEN** exactly one result is stored and the others are rejected or return that result

#### Scenario: Late unconditional update
- **WHEN** an update tries to change the result of a completed activity
- **THEN** the database rejects it

### Requirement: Existing clients keep working
The existing create, update, start, complete and cancel operations SHALL keep their request and response shapes; new fields SHALL be additive; completing an active defense with `defended` or `lost` SHALL behave as before for both the Hub and the Discord button; an update SHALL NOT be able to set a completed or awaiting-result status directly.

#### Scenario: Legacy completion
- **WHEN** an old client completes an active defense with a result
- **THEN** the activity becomes completed with that result as before

### Requirement: A real conflict is reported with a way to the existing activity
Creating or starting a live activity when one of the same type is already live for the tower SHALL fail with `409 TOWER_OPEN_ACTIVITY_EXISTS` whose body names the existing activity (id, status, title, commander) and a link to it. The Hub and the Discord bot SHALL show an understandable explanation and a way to open the existing activity. Planning rows SHALL never cause this conflict; a similar planned row SHALL only produce a soft `PLANNED_DUPLICATE` warning.

#### Scenario: Second live defense
- **WHEN** a manager starts a second live defense for a tower
- **THEN** the request fails with TOWER_OPEN_ACTIVITY_EXISTS naming the existing activity and no row changes

#### Scenario: Hub and Discord explanation
- **WHEN** the conflict occurs in the Hub or through a Discord button
- **THEN** the user sees which activity exists, who commands it and how to open it

### Requirement: One participation record per member and activity
The database SHALL keep at most one participation record per member and activity.

#### Scenario: Duplicate answer
- **WHEN** the same member answers the same activity twice
- **THEN** the second answer updates the first and no second record exists

### Requirement: The Tower Guard import never fails because of a live Hub activity
Importing an observation for a tower that already has a live activity SHALL NOT raise an error and SHALL NOT roll back the rest of the import.

#### Scenario: Import over a live activity
- **WHEN** an imported observation concerns a tower with a live Hub-created defense
- **THEN** no activity is created and the rest of the snapshot is applied

### Requirement: Migration refuses conflicting data and never cleans it
The migration SHALL change nothing when existing data would violate the new rules, SHALL name the offending towers, and SHALL NOT resolve conflicts automatically. It SHALL NOT be applied to, or checked against, a production database by the assistant.

#### Scenario: Duplicate live activities in legacy data
- **WHEN** a tower has two live activities before the migration
- **THEN** the migration fails atomically with a message naming the tower

#### Scenario: Planned duplicates in legacy data
- **WHEN** a tower has several scheduled or draft activities before the migration
- **THEN** the migration applies and keeps them

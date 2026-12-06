## ADDED Requirements

### Requirement: Capture and defense are separate activity types
Every tower activity SHALL have a type, capture or defense, defaulting to defense for existing rows, and SHALL accept only the results of its type: defense `defended` or `lost`, capture `captured` or `failed`.

#### Scenario: Result outside the type
- **WHEN** a defense is given the result `captured`
- **THEN** the change is rejected by the database

#### Scenario: Existing rows
- **WHEN** the migration is applied to existing data
- **THEN** every existing activity becomes a defense and no other value changes

### Requirement: At most one open activity per tower and type
The database SHALL reject a second open activity (draft, scheduled, gathering, active or awaiting result) of the same type for the same tower, SHALL NOT limit completed or cancelled activities, and SHALL allow an open capture and an open defense of the same tower at the same time.

#### Scenario: Concurrent creation
- **WHEN** twenty requests create an open defense for one tower at the same time
- **THEN** exactly one succeeds and the others are rejected

#### Scenario: Unlimited history
- **WHEN** a tower has thirty completed or cancelled activities
- **THEN** a new open activity for it is still accepted

#### Scenario: Different types
- **WHEN** an open defense exists for a tower
- **THEN** an open capture of the same tower is still accepted

#### Scenario: Reuse after closing
- **WHEN** the open activity is completed or cancelled
- **THEN** a new open activity of that type is accepted immediately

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
The existing create, update, start, complete and cancel operations SHALL keep their request and response shapes; new fields SHALL be additive; completing an active defense with `defended` or `lost` SHALL behave as before; an update SHALL NOT be able to set a completed or awaiting-result status directly.

#### Scenario: Legacy completion
- **WHEN** an old client completes an active defense with a result
- **THEN** the activity becomes completed with that result as before

### Requirement: A duplicate open activity is reported, not created
Creating an open activity when one of the same type already exists for the tower SHALL fail with a conflict that names the existing activity.

#### Scenario: Second open defense
- **WHEN** a manager creates a second open defense for a tower
- **THEN** the request fails with TOWER_OPEN_ACTIVITY_EXISTS and no row is created

### Requirement: One participation record per member and activity
The database SHALL keep at most one participation record per member and activity.

#### Scenario: Duplicate answer
- **WHEN** the same member answers the same activity twice
- **THEN** the second answer updates the first and no second record exists

### Requirement: The Tower Guard import never fails because of an open Hub activity
Importing an observation for a tower that already has an open activity SHALL NOT raise an error and SHALL NOT roll back the rest of the import.

#### Scenario: Import over an open activity
- **WHEN** an imported observation concerns a tower with an open Hub-created defense
- **THEN** no activity is created and the rest of the snapshot is applied

### Requirement: Migration refuses conflicting data and never cleans it
The migration SHALL change nothing when existing data would violate the new rules, SHALL name the offending towers, and SHALL NOT resolve conflicts automatically.

#### Scenario: Duplicate open activities in legacy data
- **WHEN** a tower has two open activities before the migration
- **THEN** the migration fails atomically with a message naming the tower

## ADDED Requirements

### Requirement: A migration and its record are atomic
The migration runner SHALL apply a migration file and insert its `schema_migrations` row in one transaction, so either both persist or neither does.

#### Scenario: Failure inside a migration
- **WHEN** a migration file fails at any statement
- **THEN** none of its changes persist
- **AND** no `schema_migrations` row is written

#### Scenario: Migration file with its own BEGIN and COMMIT
- **WHEN** a migration file contains standalone `BEGIN;` and `COMMIT;` lines and fails after the `COMMIT;` position
- **THEN** none of its changes persist
- **AND** no `schema_migrations` row is written

#### Scenario: Successful migration
- **WHEN** a migration succeeds
- **THEN** its changes and its `schema_migrations` row are visible together

### Requirement: Applied migrations are never rewritten
The runner SHALL NOT modify migration files or the checksum calculation.

#### Scenario: Checksum stability
- **WHEN** the runner is changed
- **THEN** the checksums of all previously applied migration files are identical

### Requirement: New migrations must not manage transactions themselves
A migration newer than the latest applied version SHALL NOT contain top-level transaction control statements.

#### Scenario: Guard test
- **WHEN** a new migration file contains `BEGIN;` or `COMMIT;`
- **THEN** the test suite fails

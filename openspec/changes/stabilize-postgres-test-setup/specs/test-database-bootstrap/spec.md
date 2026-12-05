## ADDED Requirements

### Requirement: The test schema is created once before the suite
When a PostgreSQL test database is configured, migrations SHALL be applied exactly once before any test file runs, and test files SHALL NOT apply migrations themselves.

#### Scenario: Fresh database, parallel run
- **WHEN** the suite runs in parallel against an empty test database
- **THEN** all PostgreSQL tests pass without migration conflicts

### Requirement: The bootstrap refuses unsafe databases
The bootstrap SHALL refuse to migrate a database that is not loopback or a recognised CI service, or whose name does not clearly mark it as a test database.

#### Scenario: Development database URL
- **WHEN** the configured URL points at a development database
- **THEN** the suite stops before any migration with an explicit message

### Requirement: A required database is never skipped silently
With the required-PostgreSQL flag on, an unconfigured or unreachable database SHALL fail the run explicitly.

#### Scenario: Unreachable server
- **WHEN** the flag is on and the server does not answer
- **THEN** the run fails with a clear message and no PostgreSQL test is reported as skipped

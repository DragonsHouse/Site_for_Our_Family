## ADDED Requirements

### Requirement: Fatal failure always ends the process
After an uncaught exception or unhandled rejection the process SHALL exit with code 1 within the configured shutdown limit, even if a database client or the Discord client does not release.

#### Scenario: Held database client
- **WHEN** a database client stays checked out and an unhandled rejection occurs
- **THEN** the process exits with code 1 within the shutdown limit
- **AND** exactly one fatal log entry is written

### Requirement: Shutdown steps are bounded
Disconnecting Discord, closing the HTTP server and closing the database pool SHALL each be time-bounded and SHALL log which step timed out.

#### Scenario: Slow pool
- **WHEN** closing the pool takes longer than its limit
- **THEN** shutdown continues and a timeout is logged

### Requirement: Graceful path stays graceful
When all steps finish in time, the process SHALL exit without the watchdog and with the normal exit code.

#### Scenario: SIGTERM
- **WHEN** the process receives SIGTERM and shuts down in time
- **THEN** it exits with code 0

### Requirement: The limit is configurable and clamped
The shutdown limit SHALL default to 15 seconds, be configurable, and be clamped between 1 and 60 seconds.

#### Scenario: Invalid value
- **WHEN** the configured limit is outside the range
- **THEN** the nearest allowed value is used

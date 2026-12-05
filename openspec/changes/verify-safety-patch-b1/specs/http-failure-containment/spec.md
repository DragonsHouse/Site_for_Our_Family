## ADDED Requirements

### Requirement: Rejected async route handlers reach the error handler
The HTTP layer SHALL forward any rejected promise or thrown error from an async route handler or middleware to the application error handler instead of leaving the request hanging or raising an unhandled rejection.

#### Scenario: Async handler rejects
- **WHEN** an async route handler rejects
- **THEN** the client receives a JSON error response
- **AND** no unhandled rejection is raised

#### Scenario: Handler already wrapped
- **WHEN** a handler has already been wrapped by the async router
- **THEN** it is not wrapped a second time

### Requirement: Error responses are sanitized
The error handler SHALL return only a generic error code to clients and SHALL log only non-sensitive metadata.

#### Scenario: Server-side failure
- **WHEN** an error has no valid HTTP status, or a status of 500 or above
- **THEN** the response status is 500 (or the given 5xx) with body `{ "error": "internal_error" }`

#### Scenario: Client-side failure with explicit status
- **WHEN** an error carries an integer status between 400 and 499
- **THEN** the response uses that status with body `{ "error": "request_failed" }`

#### Scenario: Logged fields
- **WHEN** the handler logs a failure
- **THEN** the log contains method, path, status and error type
- **AND** it contains no request body, headers, query string, error message or stack

#### Scenario: Response already started
- **WHEN** headers have already been sent
- **THEN** the error is passed to the next error handler without writing a second response

### Requirement: Fatal process failures shut down gracefully
The server process SHALL log a fatal event, attempt a graceful shutdown, and exit with a non-zero code on an uncaught exception or unhandled rejection, and SHALL start this sequence at most once.

#### Scenario: Uncaught exception
- **WHEN** an uncaught exception occurs
- **THEN** a `fatal_process_failure` event is logged with the failure kind and error type
- **AND** graceful shutdown runs and the process exits with code 1

#### Scenario: Second fatal failure during shutdown
- **WHEN** another fatal failure occurs while shutdown is already in progress
- **THEN** it is logged but does not start a second shutdown

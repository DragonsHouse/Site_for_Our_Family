## ADDED Requirements

### Requirement: Discord actions are claimed atomically
The system SHALL claim each Discord orchestration action by its idempotency key with a single atomic operation, so that at most one concurrent request executes the action handler for a given key.

#### Scenario: Two simultaneous requests share one key
- **WHEN** two requests with the same idempotency key arrive concurrently
- **THEN** exactly one claim succeeds and the handler runs once
- **AND** the other request does not run the handler

#### Scenario: Retry of an already succeeded action
- **WHEN** a request arrives with a key whose stored action has status `succeeded`
- **THEN** the system replies that the action was already processed and returns `ok: true`
- **AND** the handler does not run again

#### Scenario: Retry of an in-flight action
- **WHEN** a request arrives with a key whose stored action has status `received`
- **THEN** the system returns `ok: false` with code `DISCORD_ACTION_IN_PROGRESS`
- **AND** the handler does not run

#### Scenario: Retry of a previously failed action
- **WHEN** a request arrives with a key whose stored action ended in any status other than `succeeded` or `received`
- **THEN** the system returns `ok: false` with code `DISCORD_ACTION_ALREADY_ATTEMPTED`
- **AND** the user is told to start a new Discord interaction to retry

### Requirement: Duplicate Discord interactions are ignored
The Discord service SHALL ignore an interaction whose id it has already seen, and SHALL keep the memory used for this bounded.

#### Scenario: Same interaction delivered twice
- **WHEN** the gateway delivers the same interaction id a second time
- **THEN** the second delivery is neither acknowledged nor handled
- **AND** a warning is logged

#### Scenario: Seen-id memory is bounded
- **WHEN** more than 4096 distinct interaction ids have been seen
- **THEN** the oldest remembered id is discarded

### Requirement: Interaction reply failures never crash the service
The Discord service SHALL treat failures to acknowledge or edit an interaction reply as non-fatal.

#### Scenario: Acknowledgement fails
- **WHEN** deferring the reply fails (for example the interaction token expired)
- **THEN** the handler is not run
- **AND** a warning is logged and no exception escapes the event listener

#### Scenario: Handler throws
- **WHEN** the action handler throws
- **THEN** the user receives a generic failure message
- **AND** the log records the interaction id and error type only, not the error message or user content

#### Scenario: Malformed slash command
- **WHEN** the subcommand cannot be read from a chat-input command
- **THEN** the user receives a message that the command could not be parsed

### Requirement: Both unique keys yield exactly one claim
An action SHALL be claimed at most once per idempotency key AND at most once per interaction id; a conflict on either unique key SHALL produce a clean "not claimed" result, never an error.

#### Scenario: Same interaction under two keys
- **WHEN** a second claim uses the same interaction id with a different idempotency key
- **THEN** the claim is refused and the user is told the action was already attempted

#### Scenario: Parallel claims sharing an interaction id
- **WHEN** many claims race with the same interaction id and different keys
- **THEN** exactly one wins and one row exists

### Requirement: An executed action is never recorded as failed
Once an action handler has completed, the system SHALL NOT record that action as `failed`, whatever happens afterwards. Recording the success SHALL be retried a bounded number of times; a failing projection update SHALL NOT change the outcome.

#### Scenario: Outcome cannot be stored
- **WHEN** the handler succeeded but recording `succeeded` keeps failing
- **THEN** the user still receives the success response
- **AND** the row stays `received`, flagged `DISCORD_ACTION_OUTCOME_UNKNOWN` for review

#### Scenario: Transient storage failure
- **WHEN** recording `succeeded` fails twice and then works
- **THEN** the row ends as `succeeded`

### Requirement: Stale unresolved actions are detected and never retried automatically
A claimed action that has stayed `received` longer than 300 seconds SHALL be treated as outcome-unknown: a repeated delivery SHALL answer with code `DISCORD_ACTION_OUTCOME_UNKNOWN`, SHALL flag the row for review, and SHALL NOT run the handler again. A fresh `received` action SHALL still answer `DISCORD_ACTION_IN_PROGRESS`.

#### Scenario: Orphaned claim
- **WHEN** a claimed action has had no outcome for 10 minutes and the interaction is delivered again
- **THEN** the response has code `DISCORD_ACTION_OUTCOME_UNKNOWN`
- **AND** the handler is not called

### Requirement: Manual review records a verdict and never re-executes
An operator SHALL be able to list unresolved actions and settle one as `succeeded` or `failed` with a resolver and a non-empty note. Settling SHALL work only on actions still `received`, SHALL store the verdict in the action metadata, and SHALL NOT execute or retry the action.

#### Scenario: Settled action
- **WHEN** an operator settles an action that already has an outcome
- **THEN** nothing changes

#### Scenario: Missing justification
- **WHEN** the note or resolver is empty
- **THEN** the request is rejected and the action is unchanged

## ADDED Requirements

### Requirement: Hub and Discord show the same state
Towers, participants, cooldowns and statuses shown in Discord SHALL come from the same domain data as the Hub; Discord SHALL NOT be a separate source of truth.

#### Scenario: Status change in the Hub
- **WHEN** a status changes in the Hub
- **THEN** the Discord message is updated from the same data

### Requirement: Messages are updated, not duplicated
Each activity and each project board SHALL have one Discord message that is edited in place, and an unchanged payload SHALL NOT cause an edit.

#### Scenario: Repeated sync
- **WHEN** the projection runs repeatedly without data changes
- **THEN** no new message and no edit is made

### Requirement: Discord actions use the domain rules
Readiness, "КД накинуто" and result buttons SHALL run through the same services, permissions and atomic claim as the Hub.

#### Scenario: Unauthorised result
- **WHEN** a member who is not the commander or a manager presses the result button
- **THEN** the result is not recorded

### Requirement: Reminders are targeted and limited
Reminders for cooldown end, repair responsibility and unconfirmed results SHALL mention only configured roles, SHALL be rate-limited, and SHALL NOT repeat beyond the configured cadence.

#### Scenario: Cooldown ends
- **WHEN** a protection period ends
- **THEN** one reminder is produced for the configured recipients

### Requirement: Cooldown reminders have configurable offsets
Reminders before the end of a protective КД SHALL be sent at configurable offsets (for example 10, 8 and 5 minutes) without repeating beyond the cadence.

#### Scenario: Three offsets
- **WHEN** offsets of 10, 8 and 5 minutes are configured
- **THEN** one reminder is produced at each offset and none is repeated

### Requirement: Voice announcements are off until approved
Voice announcements SHALL be disabled by default, SHALL visit only allowlisted occupied channels, and SHALL NOT connect in development or tests without explicit approval.

#### Scenario: Default configuration
- **WHEN** no voice setting is enabled
- **THEN** no voice connection is attempted

### Requirement: A pinned board and persistent holding cards
The tower channel SHALL contain one pinned board message and at most three persistent holding cards (one per held tower), created only after a confirmed successful capture and removed from the active menu after a confirmed loss while the history is kept.

#### Scenario: Capture confirmed
- **WHEN** the commander confirms a successful capture
- **THEN** a holding card appears and the board lists the tower

#### Scenario: Fourth tower
- **WHEN** three towers are already held
- **THEN** no fourth card is created

### Requirement: Cards are compact and use buttons, not typed commands
A holding card SHALL show the tower number, the cooldown state and remaining time, the responsible repairer, volunteers and the map location, and SHALL offer its actions through buttons, select menus and modals without requiring text commands.

#### Scenario: Time correction
- **WHEN** a member presses the time button
- **THEN** a form for the end time opens and no text command is required

### Requirement: Secondary events go to a separate log channel
Secondary events (participation, readiness changes, commander assignment, repair confirmation, time corrections, result confirmation) SHALL be written to a separate log channel in batches without private data, and ordinary updates SHALL edit existing messages instead of posting new ones.

#### Scenario: Many answers
- **WHEN** many members answer within a few seconds
- **THEN** the activity message is edited and the log receives a bounded number of messages

### Requirement: Projections are asynchronous, retried and recoverable
Discord updates SHALL be produced from a durable queue written in the same transaction as the change, SHALL be retried with backoff, SHALL survive a restart and SHALL be reconciled periodically; the Hub SHALL show the delivery state.

#### Scenario: Restart
- **WHEN** the backend restarts while updates are queued
- **THEN** the queued updates are delivered after the restart without duplicates

### Requirement: A deleted card is recreated exactly once
If a Dragon House card is deleted in Discord, the system SHALL create exactly one replacement and SHALL NOT leave duplicates, even when several workers detect the deletion at once.

#### Scenario: Concurrent detection
- **WHEN** two workers detect a deleted card at the same time
- **THEN** exactly one new card exists

### Requirement: Logs do not expose private data
Log and projection messages SHALL NOT contain Discord user IDs, private comments or other private data of members.

#### Scenario: Comment
- **WHEN** a member leaves a private comment with the answer
- **THEN** the log line does not contain it

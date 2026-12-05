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

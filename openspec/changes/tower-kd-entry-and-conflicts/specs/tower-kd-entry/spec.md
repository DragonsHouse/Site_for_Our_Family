## ADDED Requirements

### Requirement: Authorised members enter a КД end time from the Hub and from Discord
An authorised member SHALL be able to enter a tower's КД end time in the Hub and through the Discord bot, and both channels SHALL use the same service and database.

#### Scenario: Entry from Discord
- **WHEN** a linked authorised member enters a КД time in Discord
- **THEN** the same entry is visible in the Hub with the Discord source

### Requirement: Every entry records who, where and when
Each entry SHALL record the tower, the author, the verified Discord identity when applicable, the source, the actual repair time when known, the time of entry, the КД end time, the confirmation status and its history.

#### Scenario: History
- **WHEN** an entry is corrected
- **THEN** the previous entry remains in the history as superseded

### Requirement: Identity comes from verified accounts
The author of a Discord entry SHALL be the member linked to the Discord account; an unlinked account SHALL NOT enter a КД, and nicknames SHALL NOT be used for identity.

#### Scenario: Unlinked user
- **WHEN** a Discord user without a link presses the КД button
- **THEN** no entry is created and the user is told to link the account

### Requirement: A time entry is not a repair
An entry without repair evidence SHALL NOT create a new protection period; it only states or corrects the end time of the current one.

#### Scenario: Only a time
- **WHEN** a member enters an end time without a repair time or checklist
- **THEN** the current period's end time is stated or corrected and no new period is started

### Requirement: Repeated or stale interactions are safe
Repeated delivery of the same Discord interaction SHALL return the earlier result, and a button or form rendered from outdated data SHALL be refused with the fresh state.

#### Scenario: Stale button
- **WHEN** a member presses a button that was rendered before the КД changed
- **THEN** no change is made and the current state is shown

### Requirement: Times are stored absolutely and shown in the project zone
End times SHALL be stored as absolute instants and shown in the configured project time zone; an `HH:MM` input SHALL be resolved to the nearest instant within twelve hours of now and echoed back to the author.

#### Scenario: Around midnight
- **WHEN** a member enters 00:30 at 23:50
- **THEN** the entry resolves to the next day's 00:30 and the result is echoed

### Requirement: An author may quickly correct their own entry
Within the configured window an author SHALL be able to correct their own latest entry without causing a conflict, with the history kept, and a correction notice SHALL be shown if the old value was already published.

#### Scenario: Published value corrected
- **WHEN** an author corrects a published time in the window
- **THEN** the Discord message is updated and a correction notice states the old and new times

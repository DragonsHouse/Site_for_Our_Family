## ADDED Requirements

### Requirement: Every project-scoped request carries an explicit project
The API SHALL require an explicit project identifier for project-scoped operations and SHALL NOT fall back to a default project.

#### Scenario: Missing project
- **WHEN** a project-scoped request has no project identifier
- **THEN** it is rejected with a validation error

#### Scenario: Project the member does not belong to
- **WHEN** a member requests a project where they have no active profile
- **THEN** the request is rejected and no data is returned

### Requirement: The Hub makes the active project visible and switchable
The Hub SHALL show the active project at all times, allow switching between the member's projects, and keep project-specific client state separate.

#### Scenario: Switching
- **WHEN** a member switches from project A to B
- **THEN** all lists, balances and calendars reload for B and nothing from A remains displayed

#### Scenario: Local state isolation
- **WHEN** drafts or filters are stored locally
- **THEN** they are keyed by project and do not appear in the other project

### Requirement: Discord interactions resolve the project from the guild
A Discord interaction or synchronisation SHALL act only in the project configured for its guild.

#### Scenario: Button pressed in a guild of project A
- **WHEN** a member presses a quest button
- **THEN** the action runs against project A data only, even if the member also belongs to project B

### Requirement: Quant RP Helper is unaffected
Switching or adding projects SHALL NOT change Quant RP Helper data, settings or behaviour.

#### Scenario: Quant data after project switch
- **WHEN** the active project changes
- **THEN** Quant settings and IndexedDB content are unchanged

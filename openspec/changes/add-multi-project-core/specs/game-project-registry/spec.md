## ADDED Requirements

### Requirement: Game projects are registered with their own integration settings
The system SHALL maintain a registry of game projects, each with a unique code, a name, a lifecycle status and its own Discord settings (guild, channels, roles, trusted bot identifiers).

#### Scenario: Owner creates a project
- **WHEN** the owner creates a project with a unique code
- **THEN** the project exists with status `active` and empty integration settings

#### Scenario: Duplicate code
- **WHEN** a project is created with an already used code
- **THEN** the request is rejected

#### Scenario: Non-owner attempt
- **WHEN** a member who is not the owner creates or archives a project
- **THEN** the request is rejected

### Requirement: A Discord guild maps to exactly one project
A Discord guild identifier SHALL be configured for at most one project.

#### Scenario: Guild already used
- **WHEN** a guild already assigned to project A is assigned to project B
- **THEN** the assignment is rejected

#### Scenario: Interaction from an unmapped guild
- **WHEN** a Discord interaction arrives from a guild with no project
- **THEN** it is rejected without executing any action

### Requirement: Archived projects are read-only
An archived project SHALL accept no new business writes and no automatic synchronisation.

#### Scenario: Write to archived project
- **WHEN** a quest is created in an archived project
- **THEN** the request is rejected

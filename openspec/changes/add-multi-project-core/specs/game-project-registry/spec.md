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

### Requirement: One Discord guild may serve several projects, each with its own channels
The family's single Discord server SHALL be usable by several projects. Every project-specific channel SHALL be assigned to exactly one project, and a channel SHALL NOT be shared by two projects.

#### Scenario: Channel already used
- **WHEN** a channel assigned to project A is assigned to project B
- **THEN** the assignment is rejected

#### Scenario: Interaction from a channel with no project
- **WHEN** a project-specific Discord interaction arrives from a channel that belongs to no project and carries no project-bound entity
- **THEN** it is rejected without executing any action

### Requirement: Projects declare the features they use
A project SHALL declare enabled features (for example towers for Quant) and features of other projects SHALL NOT appear in it.

#### Scenario: Towers in NJ
- **WHEN** the NJ project is viewed
- **THEN** no tower data or tower screens are offered

### Requirement: Archived projects are read-only
An archived project SHALL accept no new business writes and no automatic synchronisation.

#### Scenario: Write to archived project
- **WHEN** a quest is created in an archived project
- **THEN** the request is rejected

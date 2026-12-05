## ADDED Requirements

### Requirement: A member chooses their projects at first login
On the first login a member SHALL choose Quant, NJ or both, and a profile SHALL be created for each chosen project.

#### Scenario: Both projects
- **WHEN** a new member chooses both
- **THEN** a Quant profile and an NJ profile exist and both are visible to the member

### Requirement: The choice can be changed later
A member SHALL be able to add or leave a project later; leaving SHALL deactivate the profile and keep its history and accounting.

#### Scenario: Member leaves NJ
- **WHEN** a member leaves NJ
- **THEN** NJ screens disappear for the member and NJ history and accruals are preserved

### Requirement: Family identity is shared, game data is separate
The family profile, family role, family rank and the family Discord rank SHALL be shared. Game characters, game ids, join date to a project, quests and finances SHALL be separate per project.

#### Scenario: Different game ids
- **WHEN** a member has different game ids in Quant and NJ
- **THEN** each id is stored in its own project profile and neither overwrites the other

### Requirement: The personal cabinet has a section per project
The personal cabinet SHALL show a shared family section and one section per project the member belongs to, and SHALL NOT show data of projects the member does not belong to.

#### Scenario: Member only in Quant
- **WHEN** a Quant-only member opens the cabinet
- **THEN** only the family section and the Quant section appear

### Requirement: Project labels are configurable
Showing a project label (Quant, NJ) in the profile or in the Discord nickname SHALL be a configurable option and SHALL be off unless enabled.

#### Scenario: Default
- **WHEN** the option is not enabled
- **THEN** no project label is added to nicknames

### Requirement: Accounting and quests are isolated per project
Quant and NJ accounting SHALL be fully isolated and no automatic transfer between them SHALL exist; quests SHALL be defined per project.

#### Scenario: NJ quest
- **WHEN** an NJ quest is created
- **THEN** it is invisible in Quant

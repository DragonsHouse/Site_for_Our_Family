## ADDED Requirements

### Requirement: A family member has at most one profile per project
Each member SHALL have a separate profile per project holding the character name, in-game static identifier, game rank, status and optional permission overrides, while identity and family role stay shared.

#### Scenario: Same person on two projects
- **WHEN** a member joins a second project
- **THEN** a second profile is created and the first profile is unchanged

#### Scenario: Static identifier uniqueness
- **WHEN** two members of the same project use the same static identifier
- **THEN** the second is rejected
- **AND** the same identifier may exist in a different project

### Requirement: Project permissions are evaluated per project
A member's effective permissions in a project SHALL be derived from the family role and that project's profile only.

#### Scenario: Override in one project
- **WHEN** a permission override is granted in project A
- **THEN** it has no effect in project B

#### Scenario: Owner protection
- **WHEN** an action would remove the family owner's access to a project
- **THEN** the action is rejected

### Requirement: Membership gates access
A member SHALL see and act only in projects where an active profile exists.

#### Scenario: No profile
- **WHEN** a member without a profile in project B requests project B data
- **THEN** the request is rejected

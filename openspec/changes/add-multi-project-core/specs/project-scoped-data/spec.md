## ADDED Requirements

### Requirement: Project-dependent records belong to exactly one project
Every quest, tower defense, event, accounting, treasury, reward, map and Discord orchestration record SHALL belong to exactly one game project, and the owning project SHALL NOT change after creation.

#### Scenario: Record created in a project
- **WHEN** a quest is created while project A is active
- **THEN** the quest is stored with project A and is invisible when project B is active

#### Scenario: Attempt to move a record
- **WHEN** a request tries to change the project of an existing record
- **THEN** the request is rejected and the record is unchanged

### Requirement: Cross-project references are rejected by the database
References between money-related and activity-related records SHALL be impossible across projects, enforced by the database and not only by application code.

#### Scenario: Payout batch item from another project
- **WHEN** a payout batch of project A is given an item that belongs to project B
- **THEN** the database rejects the write

#### Scenario: Payment proof for another project's batch item
- **WHEN** a payment proof of project A references a batch item of project B
- **THEN** the database rejects the write

### Requirement: Money and rights are never aggregated across projects implicitly
Balances, treasury totals, payroll and payouts SHALL be computed per project, and permissions SHALL be evaluated per project.

#### Scenario: Treasury total with two projects present
- **WHEN** two projects hold treasury entries
- **THEN** the total shown for a project includes only that project's entries

#### Scenario: Permission in another project
- **WHEN** a member holds `manage_accounting` in project A only
- **THEN** accounting writes in project B are rejected

### Requirement: Existing data is preserved in a default project
Migration SHALL assign all pre-existing project-dependent records to one default project without altering their content or timestamps.

#### Scenario: Backfill
- **WHEN** the migration completes
- **THEN** the row counts of every project-dependent table are unchanged and every row has the default project

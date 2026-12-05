## ADDED Requirements

### Requirement: Salary accrues only after confirmation
Accruals SHALL be created only after the activity is completed with a confirmed result and confirmed attendance, and only for members whose participation was confirmed.

#### Scenario: Result unconfirmed
- **WHEN** the result is not confirmed
- **THEN** no accrual exists

### Requirement: Rates are approved configuration
Accrual SHALL use configurable rate rules and SHALL be blocked while the required rates are unapproved; the commander rate SHALL exceed the participant rate and a lost defense SHALL pay more than zero and less than a won defense.

#### Scenario: Rates not approved
- **WHEN** an activity completes while its rates are inactive
- **THEN** no accrual is created and the activity is flagged as waiting for approved rates

### Requirement: The lost-defense ratio is a proposal until approved
The owner's proposal that a lost defense pays about 70% of the standard rate SHALL be stored as a proposed parameter only and SHALL NOT activate accrual until the owner approves all rates.

#### Scenario: Proposal only
- **WHEN** the proposed ratio is configured but not approved
- **THEN** no accrual is created from it

### Requirement: Accruals are never duplicated
Each member and payment component of an activity SHALL have at most one accrual, even when completion is processed several times or concurrently.

#### Scenario: Repeated completion
- **WHEN** completion processing runs twice or in parallel
- **THEN** exactly one accrual per member and component exists

### Requirement: Accounting is isolated by project
Tower accruals SHALL belong to the Quant project and SHALL NOT be mixed with NJ accounting.

#### Scenario: NJ report
- **WHEN** NJ accounting is viewed
- **THEN** no tower accrual appears

### Requirement: Payouts stay under financial control
Discord SHALL NOT create, approve or pay accruals, and no payout SHALL happen automatically.

#### Scenario: Discord button
- **WHEN** a result is confirmed from Discord
- **THEN** accruals may be created per the rules but no payout is made

### Requirement: Corrections are adjustments
A correction of a confirmed activity SHALL create adjustment accruals and SHALL NOT edit existing ones.

#### Scenario: Attendance corrected
- **WHEN** attendance of a completed activity is corrected
- **THEN** an adjustment is recorded and the original accrual is unchanged

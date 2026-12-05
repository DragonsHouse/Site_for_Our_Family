## ADDED Requirements

### Requirement: Salary accrues only after confirmation
Accruals SHALL be created only after the activity is completed with a confirmed result and confirmed attendance, and only for members whose participation was confirmed.

#### Scenario: Result unconfirmed
- **WHEN** the result is not confirmed
- **THEN** no accrual exists

### Requirement: The approved role multipliers
Accrual SHALL use these approved multipliers of the role-based rate: commander 1.5; successful defense 100%; failed defense 70%; confirmed absence 0%. The multipliers SHALL be configuration values, not hard-coded literals.

#### Scenario: Failed defense
- **WHEN** a defense is confirmed as lost and a member's attendance is confirmed
- **THEN** the accrual is 70% of that member's role-based rate for a successful defense

#### Scenario: Commander of a successful defense
- **WHEN** a defense is won and the commander's attendance is confirmed
- **THEN** the accrual is 1.5 times the participant rate

#### Scenario: Confirmed absence
- **WHEN** a member is confirmed absent
- **THEN** the accrual is zero

### Requirement: The base amount gates every accrual
Accrual SHALL stay blocked while the base amount (the owner's amount per participation) is not approved; rate rules SHALL be created inactive with amount 0, and no accrual SHALL be created automatically before the owner activates them.

#### Scenario: Base amount not set
- **WHEN** an activity completes while the base amount is not approved
- **THEN** no accrual is created and the activity is flagged as waiting for the approved base amount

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

### Requirement: All payments require accounting approval and Discord never pays
Every payment SHALL require approval in accounting; Discord SHALL NOT create, approve or execute accruals or payouts, and no payout SHALL happen automatically.

#### Scenario: Discord button
- **WHEN** a result is confirmed from Discord
- **THEN** accruals may be created per the rules but no payout is made and none is approved

#### Scenario: Accrual awaiting approval
- **WHEN** an accrual exists
- **THEN** it is paid only after accounting approves it

### Requirement: Corrections are adjustments
A correction of a confirmed activity SHALL create adjustment accruals and SHALL NOT edit existing ones.

#### Scenario: Attendance corrected
- **WHEN** attendance of a completed activity is corrected
- **THEN** an adjustment is recorded and the original accrual is unchanged

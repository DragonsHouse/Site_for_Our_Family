## ADDED Requirements

### Requirement: The family holds at most three towers per project
The database SHALL prevent more than three held towers in the Quant project and SHALL prevent one tower from being held twice.

#### Scenario: Fourth tower
- **WHEN** a fourth held tower would be recorded
- **THEN** the change is rejected with an explicit message

### Requirement: A successful defense does not start a cooldown
Confirming a successful defense SHALL NOT create a protection period; the tower SHALL show "defense won, repair pending" until a protection period is confirmed.

#### Scenario: Defense won
- **WHEN** a defense is confirmed as defended
- **THEN** the tower shows repair pending and has no new protection period

### Requirement: A protection period starts only by explicit confirmation
A protection period SHALL start only when a member confirms "КД накинуто" together with the repair checklist (shot observed, repair kit used, minigame passed); its length SHALL be the configured duration (default five hours) counted from the confirmation.

#### Scenario: Confirmation
- **WHEN** an authorised member confirms "КД накинуто"
- **THEN** a protection period of the configured length starts and the tower is protected

### Requirement: Expiry makes the tower vulnerable, not lost
When a protection period ends the tower SHALL remain the family's and SHALL be shown as vulnerable.

#### Scenario: Period ends
- **WHEN** the protection end time passes
- **THEN** the tower is still held and its state is vulnerable, without any manual edit

### Requirement: The shot limit is a family-wide game rule
The ten-minute shot limit SHALL be documented as applying to the whole shooting family and to all towers of the Quant server, not to a single player; the system SHALL NOT impose it on our repairers merely because they repair, SHALL NOT track other families, and MAY show a countdown for our own family's manually noted shots.

#### Scenario: Repair after a shot by another family
- **WHEN** our member repairs a tower shot by another family
- **THEN** no ten-minute limit is applied to our repairers

#### Scenario: Own family shot
- **WHEN** our family notes a shot on tower A
- **THEN** the system shows that the family limit applies to tower B until ten minutes have passed

### Requirement: Game events are confirmed manually
The system SHALL NOT infer shots, repairs or minigame results; each SHALL be recorded by a member and attributed.

#### Scenario: No confirmation
- **WHEN** nobody confirms a repair
- **THEN** no protection period exists

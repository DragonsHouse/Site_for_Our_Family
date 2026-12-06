## ADDED Requirements

### Requirement: An intention to repair is not a repair
"Їду накидати КД" SHALL record only an intention of the member; it SHALL NOT start, change or clear a protection period.

#### Scenario: Intention only
- **WHEN** a member presses "Їду накидати КД"
- **THEN** the card shows the member as going and the protection state is unchanged

### Requirement: A confirmed repair starts the protection period
"КД накинуто" SHALL be a separate confirmation of an already performed repair, with the repair checklist, and SHALL be the only action that starts a five-hour protection period.

#### Scenario: Confirmation
- **WHEN** an authorised member confirms "КД накинуто" with the checklist
- **THEN** a protection period of the configured length starts and the author is recorded

### Requirement: A tower may have a main and a backup repairer
A manager SHALL be able to assign a main and a backup repairer per tower, and one member MAY be assigned to several towers.

#### Scenario: Backup
- **WHEN** a backup repairer is assigned
- **THEN** the tower card shows the main and the backup

### Requirement: Volunteers are visible
Members who declared an intention to repair a tower SHALL be visible on its card until the repair is confirmed or the intention is cancelled or expires.

#### Scenario: Several volunteers
- **WHEN** two members declared an intention
- **THEN** the card shows both and no protection period exists

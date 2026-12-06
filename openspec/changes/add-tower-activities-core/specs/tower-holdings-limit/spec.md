## ADDED Requirements

### Requirement: At most three active holdings, never a fourth
The database SHALL hold at most three towers at the same time (reserved or held), each in its own slot, SHALL NOT hold one tower twice, and SHALL NOT exceed three under parallel requests.

#### Scenario: Fourth tower
- **WHEN** three towers are held or reserved and a fourth is added
- **THEN** the change is rejected

#### Scenario: Parallel acquisition
- **WHEN** thirty requests try to hold towers in the three slots at the same time
- **THEN** no more than three towers are held

#### Scenario: Reserved slot counts
- **WHEN** a slot is reserved by an active capture
- **THEN** a manual registration cannot take it

### Requirement: A capture reserves its slot when it becomes active
A capture SHALL become active only together with a reservation of a free slot, made atomically under a lock; when no slot is free the capture SHALL NOT start and SHALL stay in its previous state. Confirming `captured` SHALL turn the reservation into a held tower; `failed` or cancellation SHALL release it in the same transaction. A confirmed capture SHALL NOT fail for lack of a slot and SHALL NOT remain awaiting its result for that reason.

#### Scenario: Eight captures, three free slots
- **WHEN** eight captures start at the same time with three free slots
- **THEN** exactly three are reserved, five are refused before they start, and all three reserved ones can be confirmed

#### Scenario: Result left unsettled
- **WHEN** a capture is confirmed as captured without a confirmed holding for it
- **THEN** the database rejects the transaction at commit

#### Scenario: Failed capture keeps no slot
- **WHEN** a capture is confirmed as failed or cancelled while still holding a reservation
- **THEN** the database rejects the transaction at commit unless the reservation is released in it

### Requirement: Holdings change only on confirmed outcomes or audited manager actions
A held tower SHALL be created only by a confirmed successful capture or by a manager's audited registration, and SHALL be released only by a confirmed lost defense or a manager's audited correction; an activity awaiting its result SHALL NOT turn a reservation into a held tower or release one.

#### Scenario: Unconfirmed capture
- **WHEN** a capture is awaiting its result
- **THEN** its tower is reserved, not held

### Requirement: Initial holdings are entered once by hand
The current holdings SHALL be entered by an authorized manager through the Hub, with an audit record, a duplicate check and the limit of three. The system SHALL NOT import or guess holdings automatically.

#### Scenario: Duplicate entry
- **WHEN** a manager registers a tower that is already held or reserved
- **THEN** the request is rejected and nothing changes

### Requirement: Strict ownership checks are switched on explicitly
Capturing only towers we do not hold and defending only towers we hold SHALL be enforced only when the setting `ownership_enforced` is on; the setting SHALL default to off and SHALL be switched on by a manager after the initial holdings are entered.

#### Scenario: Default
- **WHEN** the migration is applied
- **THEN** ownership enforcement is off

### Requirement: A confirmed loss releases the slot and keeps the history
Confirming a lost defense SHALL release the tower's holding with its reason and SHALL keep the released record, and the slot and the tower SHALL be available again.

#### Scenario: Re-capture after a loss
- **WHEN** a lost tower is captured again
- **THEN** it is held again and both holding records exist

### Requirement: Successful defense changes nothing
A confirmed successful defense SHALL NOT change holdings.

#### Scenario: Defended
- **WHEN** a defense is confirmed as defended
- **THEN** the holding is unchanged

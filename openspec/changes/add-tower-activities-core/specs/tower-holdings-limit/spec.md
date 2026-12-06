## ADDED Requirements

### Requirement: At most three confirmed holdings
The database SHALL hold at most three towers at the same time, each in its own slot, and SHALL NOT hold one tower twice.

#### Scenario: Fourth tower
- **WHEN** three towers are held and a fourth is added
- **THEN** the change is rejected

#### Scenario: Parallel acquisition
- **WHEN** thirty requests try to hold towers in the three slots at the same time
- **THEN** no more than three towers are held

### Requirement: Holdings change only on confirmed outcomes
A holding SHALL be created only by a confirmed successful capture or by a manager's audited registration, and SHALL be released only by a confirmed lost defense or a manager's audited correction; an activity awaiting its result SHALL NOT change holdings.

#### Scenario: Unconfirmed capture
- **WHEN** a capture is awaiting its result
- **THEN** no holding exists for the tower

### Requirement: A capture without a free slot is not confirmed
Confirming a successful capture while all three slots are held SHALL fail as a whole and leave the activity awaiting its result.

#### Scenario: No free slot
- **WHEN** a capture is confirmed and three towers are already held
- **THEN** the confirmation is rejected and nothing changes

### Requirement: A confirmed loss releases the slot and keeps the history
Confirming a lost defense SHALL release the tower's holding with its reason and SHALL keep the released record, and the slot and the tower SHALL be available again.

#### Scenario: Re-capture after a loss
- **WHEN** a lost tower is captured again
- **THEN** it is held again and both holding records exist

### Requirement: Successful defense and failed capture change nothing
A confirmed successful defense or a failed capture SHALL NOT change holdings.

#### Scenario: Defended
- **WHEN** a defense is confirmed as defended
- **THEN** the holding is unchanged

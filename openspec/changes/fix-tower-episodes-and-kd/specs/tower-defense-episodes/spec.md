## ADDED Requirements

### Requirement: A physical tower has many defense episodes
The system SHALL allow any number of defense episodes for one tower over time and SHALL keep each episode's history, participants, commander, result and times independent of the others.

#### Scenario: Second attack after a finished defense
- **WHEN** a confirmed new attack on a tower whose previous defense is completed is observed
- **THEN** a new episode is created and the previous episode is unchanged

### Requirement: At most one open episode per tower
The database SHALL reject a second open episode (draft, scheduled, gathering or active) for the same tower.

#### Scenario: Concurrent creation
- **WHEN** many syncs try to create an episode for the same tower at once
- **THEN** exactly one open episode exists afterwards

### Requirement: A finished episode is never reopened by Discord
A completed or cancelled episode SHALL NOT be modified or reopened by any Discord message, including an edit of the message that originally created it.

#### Scenario: Old message re-read
- **WHEN** a message that is already in the signal ledger is read again
- **THEN** no episode is created and the finished episode is unchanged

### Requirement: A re-read or incomplete snapshot never invents an attack
A new Discord episode SHALL require a complete snapshot, an unseen message id, a message time later than the tower's last terminal episode, the attack condition, no open episode, and confirmation in two consecutive complete snapshots.

#### Scenario: Degraded snapshot
- **WHEN** the snapshot is degraded or empty
- **THEN** no episode and no candidate is created

#### Scenario: Single observation
- **WHEN** a qualifying message is seen only once
- **THEN** it is not yet an episode

### Requirement: Uncertain attacks become reviewable candidates
When an attack cannot be confirmed automatically, or automatic acceptance is disabled, the system SHALL record a pending candidate that a manager can accept or dismiss, and SHALL NOT create a defense on its own.

#### Scenario: Automatic acceptance disabled
- **WHEN** a qualifying message arrives with automatic acceptance off
- **THEN** a pending candidate exists and no defense is created

#### Scenario: Manager accepts
- **WHEN** a manager accepts a candidate
- **THEN** exactly one episode is created and the candidate is closed

### Requirement: Discord-originated episodes need manager confirmation until the semantics are proven
Until the Tower Guard message semantics are verified and the owner has recorded that decision, a new episode originating from Discord SHALL be created only after a manager confirms the candidate.

#### Scenario: Default configuration
- **WHEN** a qualifying message arrives and no approval of the semantics is recorded
- **THEN** only a pending candidate exists

### Requirement: Every episode has its own identity and history
Each episode SHALL have its own episode key, tower, times, participants, commander, result, history and its own calendar and Discord links.

#### Scenario: Two episodes of one tower
- **WHEN** a tower has had two defenses
- **THEN** each has separate participants, commander, result and history

### Requirement: Every processed message is remembered
The system SHALL record each processed Discord message id with its outcome so that repeated processing is idempotent.

#### Scenario: Replay
- **WHEN** the same snapshot is processed ten times
- **THEN** the number of episodes and candidates is the same as after the first time

### Requirement: Episode keys stay unique for calendar and rewards
Each episode SHALL have its own projection key and idempotency key; legacy episodes keep their existing keys.

#### Scenario: Calendar
- **WHEN** two episodes exist for one tower
- **THEN** the calendar shows two distinct items

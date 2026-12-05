## ADDED Requirements

### Requirement: A defense has a fixed set of states and results [T]
A defense SHALL have a status in `draft`, `scheduled`, `gathering`, `active`, `completed`, `cancelled` and a result in `pending`, `defended`, `lost`, `cancelled`. The database SHALL reject any other value.

#### Scenario: Unknown status
- **WHEN** a defense is written with a status outside the set
- **THEN** the write is rejected

### Requirement: Transitions follow a fixed table [T]
The allowed transitions SHALL be `draft → scheduled | cancelled`, `scheduled → gathering | cancelled`, `gathering → active | cancelled`, `active → completed | cancelled`. `start` SHALL be allowed only from `gathering` and `complete` only from `active`.

#### Scenario: Impossible transition
- **WHEN** a defense that is not in `gathering` is started
- **THEN** the request fails with `INVALID_TRANSITION`

### Requirement: Completed and cancelled are final [T]
`completed` and `cancelled` SHALL NOT change to any other status, SHALL NOT accept new responses, and SHALL NOT be reopened by Discord synchronisation (see `tower-defense-discord-reconciliation`).

#### Scenario: Cancel a closed defense
- **WHEN** a completed or cancelled defense is cancelled
- **THEN** the request fails with `INVALID_TRANSITION`

#### Scenario: Respond to a closed defense [I]
- **WHEN** a member responds to a completed or cancelled defense
- **THEN** the request fails with `INVALID_TRANSITION`

### Requirement: Cancellation records an end time only if the defense had started [T]
Cancelling SHALL set the result to `cancelled` and SHALL set `endedAt` only when the current time is not before `startsAt`.

#### Scenario: Cancel before the start time
- **WHEN** a scheduled defense is cancelled before `startsAt`
- **THEN** `endedAt` stays empty

### Requirement: Editing is limited to early states [I]
A defense SHALL be editable only in `draft`, `scheduled` or `gathering`.

#### Scenario: Edit an active defense
- **WHEN** an active defense is edited
- **THEN** the request fails with `INVALID_TRANSITION`

### Requirement: Who may manage a defense [I]
Creating a defense and updating a tower's cooldown SHALL require a manager. A manager is the family owner, or a member with rank 8 or higher, or the permission `manage_events`, or the permission `manage_family_quests`. Updating, starting, completing, cancelling and confirming attendance SHALL require a manager or the defense's commander. Any active member MAY read.

#### Scenario: Ordinary member writes
- **WHEN** a member who is neither a manager nor the commander cancels a defense
- **THEN** the request is rejected with a permission error

#### Scenario: Discord button uses the same rights
- **WHEN** a linked member presses a Tower button in Discord
- **THEN** the same service method and the same rights as in the Hub apply

### Requirement: Status written through a general update is an open question [I]
The general update endpoint currently accepts `status` and `result` fields and does not check the transition table; whether a manager may reach `completed` or `cancelled` that way is NOT confirmed behaviour and SHALL be decided by the owner before it is relied on.

#### Scenario: Owner decision pending
- **WHEN** this rule is reviewed
- **THEN** it is recorded in `docs/DECISIONS.md` as pending, and no code change is made without approval

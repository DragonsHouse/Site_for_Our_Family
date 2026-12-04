## ADDED Requirements

### Requirement: Terminal Tower Defense states are never reopened by sync
Discord-driven reconciliation SHALL NOT modify a Tower Defense record whose status is `completed` or `cancelled`.

#### Scenario: Signal for a completed defense
- **WHEN** a Discord signal matches a defense with status `completed`
- **THEN** the record is left unchanged

#### Scenario: Signal for a cancelled defense
- **WHEN** a Discord signal matches a defense with status `cancelled`
- **THEN** the record is left unchanged

### Requirement: Older Discord data never overrides newer data
Reconciliation SHALL compare the Discord message timestamp (edited time if present, otherwise created time) with the last applied Discord timestamp and SHALL ignore older signals.

#### Scenario: Stale defense signal
- **WHEN** an incoming signal is older than the stored last Discord message time
- **THEN** the defense is not updated

#### Scenario: Stale cooldown signal
- **WHEN** an incoming cooldown signal is older than the stored last Discord message time for that tower
- **THEN** the cooldown state is not updated

### Requirement: Hub edits are not overwritten by Discord
Reconciliation SHALL NOT overwrite a defense that was changed in the Hub after its last Discord sync, and SHALL NOT overwrite a cooldown whose source is the Hub.

#### Scenario: Locally edited defense
- **WHEN** a defense has `updated_at` later than its last Discord sync time
- **THEN** a Discord signal does not change it

#### Scenario: Hub-owned cooldown
- **WHEN** a tower cooldown state has source `hub`
- **THEN** a Discord signal does not change it

### Requirement: Stale-close is conservative
When closing defenses missing from a Discord snapshot, the system SHALL close only active Discord-sourced defenses that are unedited since last sync and whose last Discord signal is not newer than the snapshot.

#### Scenario: Defense missing from a confident snapshot
- **WHEN** an unedited, Discord-sourced, `scheduled`/`gathering`/`active` defense is absent from a snapshot that is newer than its last Discord signal
- **THEN** it is cancelled with a recorded reason

#### Scenario: Defense with a newer signal than the snapshot
- **WHEN** a defense's last Discord signal is newer than the newest signal in the snapshot
- **THEN** it is not closed

#### Scenario: Locally edited defense is absent from the snapshot
- **WHEN** a defense was edited in the Hub after its last sync
- **THEN** it is not closed

### Requirement: Reconciliation runs are serialized
The database-backed reconciliation SHALL be serialized so that two overlapping runs cannot interleave their writes.

#### Scenario: Two reconciliations start together
- **WHEN** two reconciliation transactions start at the same time
- **THEN** the second waits until the first finishes
- **AND** the final state equals applying the two runs in sequence

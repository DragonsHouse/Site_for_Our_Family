## ADDED Requirements

### Requirement: Only trusted bots are ingested [P][T]
The system SHALL ingest Tower Guard messages only from sources matching a configured trusted bot user id, application id or webhook id. When none is configured, nothing SHALL be trusted. Identifiers SHALL come from configuration and SHALL NOT be hard-coded.

#### Scenario: Message from a random member
- **WHEN** a message in the tower channel is written by an unconfigured author
- **THEN** it is ignored

#### Scenario: No trusted identity configured
- **WHEN** no trusted id is configured
- **THEN** no message is treated as a Tower Guard signal

### Requirement: Only the configured, allowlisted channel is read [P]
Ingestion SHALL read only the configured Tower Guard channel and only if it is among the configured channels of the guild.

#### Scenario: Channel not configured
- **WHEN** the Tower Guard channel is not configured
- **THEN** Auto Sync does not run

### Requirement: Auto Sync runs only when fully configured [I]
Auto Sync SHALL run only when it is enabled (default off), a bot token, guild and Tower Guard channel are configured, and the tower service is available. It SHALL run once at start and then every configured interval (default 60 s, 30–86400), SHALL NOT overlap with a running pass, and SHALL read at most the configured number of messages (default 100, 1–500).

#### Scenario: Disabled by default
- **WHEN** no sync settings are provided
- **THEN** no synchronisation runs

### Requirement: A configured system actor is required [I]
Auto Sync SHALL write only as the configured system actor member and SHALL do nothing, with a warning, when it is not configured. It SHALL NOT fall back to the first owner or any other member.

#### Scenario: Missing actor
- **WHEN** the system actor is not configured
- **THEN** no reconciliation is performed and a warning is logged

### Requirement: Only current signals are used [I]
Only messages whose last edit or creation time is within 7 days SHALL be used, and only the newest message per tower number SHALL count; duplicate signals in one snapshot SHALL be collapsed with a warning.

#### Scenario: Two cards for one tower
- **WHEN** a snapshot contains two cards for the same tower
- **THEN** the one with the later edit or creation time is used

### Requirement: Snapshot confidence controls closing [T]
A snapshot SHALL be `degraded` when it has no current signal or when the number of fetched signals reaches the requested message limit; otherwise it is `complete`. Stale defenses SHALL be closed only for a `complete` snapshot with at least one signal. A `degraded` snapshot SHALL leave stale defenses unchanged and report a warning. An empty current snapshot SHALL NOT call reconciliation.

#### Scenario: Degraded snapshot
- **WHEN** the snapshot is degraded
- **THEN** missing towers are not closed and the result state is `degraded`

#### Scenario: Complete snapshot
- **WHEN** the snapshot is complete and a Discord-sourced defense is absent from it
- **THEN** that defense is closed as cancelled with the reason "not present in a confident Tower Guard snapshot" (subject to the B1 protections)

### Requirement: A signal maps to one defense per tower [T]
A signal SHALL create or update exactly one defense identified by external source `discord_tower_guard` and external id `tower:<number>`, with sync idempotency key `discord-tower-guard:tower:<number>` and projection key `tower-defense:discord:tower:<number>`. A duplicate defense for one signal SHALL be impossible (unique constraints).

#### Scenario: Repeated message
- **WHEN** the same signal is imported twice
- **THEN** one defense exists

### Requirement: A signal sets state, priority and title [I]
`protectionDown` SHALL map to status `active`, priority `critical`, phase `combat`; otherwise to `gathering`, `high`, `signal`. The start time SHALL be the message creation time and the title SHALL be "Оборона Вишка №<number>".

#### Scenario: Protection down
- **WHEN** a card says protection is down
- **THEN** the defense is `active` with priority `critical`

### Requirement: The cooldown is read only from an explicit label [T]
The parser SHALL take a cooldown time only from a time marker preceded by an explicit cooldown label (such as КД, KD, CD, cooldown) within a short distance, and SHALL NOT take it from unrelated timestamps. It SHALL recognise a tower number, a "protection down" phrase and an "update cooldown" phrase.

#### Scenario: Unrelated timestamp
- **WHEN** a card contains a timestamp without a cooldown label
- **THEN** no cooldown is inferred

### Requirement: Discord is a projection, not the source of truth [P]
Discord data SHALL NOT create payouts, change rights or rewrite completed activities; the backend and PostgreSQL remain authoritative.

#### Scenario: Completed defense
- **WHEN** a Discord signal refers to a completed defense
- **THEN** the defense is unchanged

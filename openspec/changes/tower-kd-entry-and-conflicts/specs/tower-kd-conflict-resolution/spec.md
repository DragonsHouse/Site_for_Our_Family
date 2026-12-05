## ADDED Requirements

### Requirement: Times within the tolerance are one fact
Entries whose end times differ by no more than the configured tolerance SHALL be treated as the same fact and SHALL NOT create a duplicate current value.

#### Scenario: Same time from two people
- **WHEN** two members enter end times within the tolerance
- **THEN** one current КД exists and the second entry is recorded as a duplicate

### Requirement: The tolerance is configurable and has a safe default
The tolerance SHALL be a setting; while it is not set, only identical times SHALL be duplicates and every difference SHALL be surfaced as a conflict.

#### Scenario: Tolerance not set
- **WHEN** two entries differ by one minute and no tolerance is configured
- **THEN** a conflict is raised

### Requirement: A significant difference is a conflict, not an overwrite
When an entry differs from the confirmed current time beyond the tolerance, the confirmed time SHALL remain unchanged, the new entry SHALL be marked conflicting and a warning SHALL be raised.

#### Scenario: Hub 18:00 versus Discord 18:15
- **WHEN** the confirmed time is 18:00 from the Hub and a Discord entry says 18:15
- **THEN** the current time stays 18:00 and a conflict is shown

### Requirement: The warning names everything needed to decide
The warning SHALL state the tower, both times, both sources and both authors and SHALL be sent to the responsible managers.

#### Scenario: Warning text
- **WHEN** a conflict is raised for tower 2
- **THEN** the message contains the tower number, 18:00 and 18:15, the sources and the authors

### Requirement: Conflicts are resolved by an authorised person and logged
An authorised person SHALL be able to accept one entry, set another time or dismiss a duplicate, and every decision SHALL be logged with the decider, time and note.

#### Scenario: Accept the Discord time
- **WHEN** a manager accepts the Discord time
- **THEN** it becomes the confirmed time, the other entry is superseded and the decision is logged

### Requirement: Bot observations never overwrite confirmed entries
A time observed from a Tower Guard card, old or unconfirmed, SHALL NOT overwrite or supersede a confirmed entry and SHALL NOT silently replace a fresh Hub record.

#### Scenario: Old card
- **WHEN** the bot card shows a time that differs from a fresh confirmed Hub entry
- **THEN** the Hub time remains and a warning is raised

### Requirement: Simultaneous entries are ordered
Two entries for the same tower arriving at once SHALL be processed one after the other, so exactly one becomes current and the other is a duplicate or a conflict.

#### Scenario: Race
- **WHEN** two different times are entered concurrently
- **THEN** one is current and one is a conflict, never two currents

### Requirement: An unresolved conflict stays visible
An unresolved conflict SHALL remain visible, SHALL be re-announced at a configurable interval, and SHALL NOT prevent showing the last confirmed time.

#### Scenario: Ignored warning
- **WHEN** nobody resolves a conflict
- **THEN** the Hub keeps the banner and the last confirmed time is still shown

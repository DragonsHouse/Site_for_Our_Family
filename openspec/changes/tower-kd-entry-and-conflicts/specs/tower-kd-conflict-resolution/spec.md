## ADDED Requirements

### Requirement: Times within the tolerance are one fact
Entries whose end times differ by no more than the tolerance (2 minutes by default) SHALL be treated as the same fact and SHALL NOT create a duplicate current value.

#### Scenario: Same time from two people
- **WHEN** two members enter end times that differ by 2 minutes or less
- **THEN** one current КД exists and the second entry is recorded as a duplicate

### Requirement: The tolerance and the conflict threshold are approved settings
The tolerance SHALL be 120 seconds and the hard-conflict threshold 600 seconds by default; both SHALL be configurable settings, and a missing setting SHALL fall back to these defaults, never to zero.

#### Scenario: Defaults
- **WHEN** nothing is configured and two entries differ by one minute
- **THEN** they are the same fact and no warning is raised

### Requirement: A difference over the tolerance up to the threshold is a soft warning
When an entry differs from the confirmed current time by more than 2 and at most 10 minutes, the confirmed time SHALL remain unchanged, both people SHALL see a non-urgent warning that names the other time and offers to keep it, replace it or mark one entry as a mistake, and no escalation SHALL start.

#### Scenario: Seven minutes apart
- **WHEN** the confirmed time is 18:00 and a member enters 18:07
- **THEN** the current time stays 18:00 and a soft warning is shown to both

### Requirement: A difference over the threshold is a hard conflict requiring review
When an entry differs from the confirmed current time by more than 10 minutes, the confirmed time SHALL remain unchanged, the new entry SHALL be marked conflicting, the responsible managers SHALL be warned and a decision SHALL be required.

#### Scenario: Hub 18:00 versus Discord 18:15
- **WHEN** the confirmed time is 18:00 from the Hub and a Discord entry says 18:15
- **THEN** the current time stays 18:00 and a hard conflict is shown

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

### Requirement: Unconfirmed times never start reminders
While a hard conflict is unresolved, reminders for the tower SHALL be based on the last confirmed time only.

#### Scenario: Conflicting time
- **WHEN** an unconfirmed entry carries an earlier end time than the confirmed one
- **THEN** no reminder is created from the unconfirmed time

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

## ADDED Requirements

### Requirement: Capture and defense are separate activity types
The system SHALL distinguish capture and defense activities, each with its own allowed results (capture: captured or failed; defense: defended or lost).

#### Scenario: Result outside the type
- **WHEN** a defense is given the result `captured`
- **THEN** the request is rejected

### Requirement: Places are chosen on the family map
The gathering place and the target tower SHALL be chosen on the existing family map and stored with a snapshot of their coordinates and titles, so a later map edit does not change a recorded activity.

#### Scenario: Map point renamed later
- **WHEN** the map point of a finished activity is renamed
- **THEN** the activity still shows the recorded title and coordinates

### Requirement: Participants state their readiness
A participant SHALL be able to confirm participation and give a readiness of now, 5, 15, 30, 60 minutes or a custom time.

#### Scenario: Ready in 15 minutes
- **WHEN** a member confirms with "15 minutes"
- **THEN** the activity shows the member as ready at the corresponding time

### Requirement: A participant may decline and may add a comment
A participant SHALL be able to answer "not coming" and SHALL be able to add an optional comment.

#### Scenario: Declined
- **WHEN** a member answers "not coming"
- **THEN** the member is not counted as expected

### Requirement: A response is not attendance
An "I will come" response SHALL NOT count as attendance; only the commander's confirmation does.

#### Scenario: Responded but absent
- **WHEN** a member responded "now" and the commander does not confirm attendance
- **THEN** the member is not paid and is not counted as present

### Requirement: The commander sees readiness at a glance
The commander SHALL see who is ready now, who arrives later and when, who is late and how many people are actually expected.

#### Scenario: Late member
- **WHEN** a member's stated arrival time has passed and the member is not marked arrived
- **THEN** the commander view shows the member as late

### Requirement: The organiser assigns the commander
The organiser SHALL be able to assign any participant as commander, and a commander SHALL exist before the activity is started.

#### Scenario: Start without commander
- **WHEN** an activity without a commander is started
- **THEN** the request is rejected

### Requirement: Stacks group people travelling together
An activity MAY have one or more stacks, each a named group of participants, and a participant SHALL belong to at most one stack of an activity.

#### Scenario: Member in two stacks
- **WHEN** a member is added to a second stack of the same activity
- **THEN** the request is rejected

### Requirement: The commander confirms attendance and result
After the activity the commander SHALL confirm actual participation with checkmarks and SHALL confirm the result; the activity stays awaiting its result until then.

#### Scenario: Activity finished, result missing
- **WHEN** an activity has ended and the commander has not confirmed the result
- **THEN** the status is awaiting result and no salary is accrued and the tower holding is unchanged

### Requirement: An unconfirmed result changes nothing
While an activity awaits its result, the system SHALL NOT finalise salary, SHALL NOT confirm a change of tower ownership, SHALL NOT start a new КД, and SHALL remind the responsible person.

#### Scenario: Reminder
- **WHEN** the result is still unconfirmed after the configured time
- **THEN** the commander is reminded and later the responsible manager

### Requirement: A confirmed result updates the holding
A confirmed successful defense or capture SHALL keep or add the tower to the family's holdings; a confirmed lost defense SHALL remove it from the active list and keep its history.

#### Scenario: Lost defense
- **WHEN** the commander confirms a lost defense
- **THEN** the tower leaves the active list and its history remains

### Requirement: One participation record per person per activity across interfaces
The system SHALL keep at most one participation record per member and activity regardless of which interface wrote it, and a repeated or concurrent answer SHALL update that record instead of creating another.

#### Scenario: Hub then Discord
- **WHEN** a member answers in the Hub and then in Discord
- **THEN** one record exists and carries the latest answer

#### Scenario: Simultaneous answers
- **WHEN** the same member answers from the Hub and Discord at the same time
- **THEN** exactly one record exists and both interfaces show the same final state

### Requirement: Relative readiness is stored as an absolute time
An answer such as "in 15 minutes" SHALL be stored as the absolute time computed by the server at the moment of the answer.

#### Scenario: Late display
- **WHEN** the member answered "in 15 minutes" and the stored time has passed without arrival
- **THEN** the commander view shows the member as late

### Requirement: Activities can be created in the Hub and in Discord
An authorised organiser SHALL be able to create a capture or a defense in the Hub or in Discord, and a single canonical activity SHALL be shown in both.

#### Scenario: Created in Discord
- **WHEN** an organiser creates a capture in Discord
- **THEN** the same activity is visible in the Hub

### Requirement: At most one open activity per tower

> Refined by `add-tower-activities-core` (owner decision O4, 2026-12-06): the limit applies to LIVE activities (`gathering`, `active`, `awaiting_result`) per tower and type; `draft` and `scheduled` are planning and never block.
The database SHALL reject a second open (draft, scheduled, gathering, active or awaiting-result) activity for the same tower, while any number of completed or cancelled activities SHALL be kept as history.

#### Scenario: Concurrent creation
- **WHEN** many organisers create an activity for one tower at once
- **THEN** exactly one open activity exists

### Requirement: Finished activities are not reopened by old messages
A button or message belonging to a completed or cancelled activity SHALL NOT change it and SHALL show its final state.

#### Scenario: Old button
- **WHEN** a member presses a button on an old message of a completed defense
- **THEN** the activity is unchanged and the member sees the final state

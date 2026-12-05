## ADDED Requirements

### Requirement: A response is not attendance [T]
A member's response (`no-response`, `available`, `joining`, `confirmed`, `unavailable`) and a member's attendance (`unconfirmed`, `present`, `late`, `absent`, `excused`) SHALL be stored and changed independently, with at most one of each per member and defense.

#### Scenario: Confirmed response, no attendance
- **WHEN** a member responds `confirmed`
- **THEN** no attendance record is created and the member is not counted as present

### Requirement: Attendance requires an active response [T]
Attendance SHALL be set only for a member whose response is neither `no-response` nor `unavailable`.

#### Scenario: Attendance without response
- **WHEN** a manager marks a member `present` who has not responded
- **THEN** the request fails with `INVALID_ATTENDANCE_MEMBER`

### Requirement: Who sets responses and attendance [I]
A member SHALL set or withdraw only their own response; a manager or the defense's commander MAY set another member's response. Attendance SHALL be confirmed only by a manager or the commander, and the confirming member SHALL be recorded. Withdrawing writes `no-response` instead of deleting the row.

#### Scenario: Member confirms own attendance
- **WHEN** an ordinary member tries to mark their own attendance
- **THEN** the request is rejected

### Requirement: Present means present or late [T]
Counters used for completion output, rewards and statistics SHALL treat `present` and `late` as present; `participantCount` SHALL count responses other than `no-response` and `unavailable`; `confirmedCount` SHALL count `confirmed`.

#### Scenario: Late member
- **WHEN** a member is marked `late`
- **THEN** the member is included in the present count

### Requirement: Commander rules [P][T]
A defense created manually SHALL have a commander who is an existing family member. A defense imported from Discord MAY have no commander, and the system SHALL NOT invent one (migration 027). The commander MAY be changed only through a general update while the defense is `draft`, `scheduled` or `gathering`.

#### Scenario: Imported defense
- **WHEN** a defense is created from a Discord signal without a trusted commander identity
- **THEN** the commander is empty and the author is the configured system actor

#### Scenario: Missing commander on manual create
- **WHEN** a manual defense is created without an existing commander member
- **THEN** the request is rejected

### Requirement: Guard counts are ordered but not enforced against responses [T][I]
`0 < minimumGuardCount ≤ recommendedGuardCount ≤ maximumGuardCount` SHALL hold [T]. `maximumGuardCount` SHALL NOT currently limit responses [I]. Defenses imported from Discord SHALL start with 1 / 1 / 3 [I].

#### Scenario: Invalid order
- **WHEN** a defense is saved with minimum greater than recommended
- **THEN** the request fails with `INVALID_GUARD_COUNTS`

### Requirement: The Fire Guard roster does not restrict responses [I]
The persistent roster (roles `commander`, `vanguard`, `driver`, `scout`, `support`, `reserve`; statuses `active`, `reserve`, `resting`, `unavailable`) is read-only through the API and SHALL NOT decide who may respond.

#### Scenario: Member not in the roster
- **WHEN** an active member who is not in the roster responds
- **THEN** the response is accepted

### Requirement: Readiness is not computed by the backend [I]
The old frontend readiness levels (`critical`, `insufficient`, `ready`, `reinforced`) SHALL NOT be assumed to exist in the backend; Discord messages show the number joining, confirmed and present against the minimum.

#### Scenario: Message content
- **WHEN** a defense is published to Discord
- **THEN** the message shows joining, confirmed and `present / minimum` counts, not a readiness level

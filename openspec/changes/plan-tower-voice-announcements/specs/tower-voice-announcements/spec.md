## ADDED Requirements

### Requirement: The voice bot is disabled by default
Voice announcements SHALL be off unless explicitly enabled and SHALL never connect in development or tests without explicit approval.

#### Scenario: Default configuration
- **WHEN** no voice setting is enabled
- **THEN** no voice connection is attempted

### Requirement: Only allowed occupied channels are visited
The bot SHALL visit only allowlisted voice channels that currently contain at least one non-bot member and SHALL skip empty channels.

#### Scenario: Three channels, one empty
- **WHEN** two allowed channels are occupied and one is empty
- **THEN** the bot visits the two occupied channels one after another and skips the empty one

### Requirement: Each visit is short and sequential
In each occupied channel the bot SHALL join, announce briefly and leave before visiting the next channel.

#### Scenario: Tour order
- **WHEN** a tour starts
- **THEN** at most one channel is joined at a time and the bot leaves after each announcement

### Requirement: Reminders are configurable and rate-limited
Announcements SHALL be sent at configurable offsets before the end of a protective КД and SHALL be limited per tower, per channel and globally, with quiet hours.

#### Scenario: Offsets 10, 8, 5 minutes
- **WHEN** a КД ends in ten minutes
- **THEN** one announcement is made at each configured offset and none is repeated

### Requirement: A dry run never connects
In dry-run mode the system SHALL log the planned tour and SHALL NOT connect to Discord.

#### Scenario: Dry run
- **WHEN** dry run is on and a reminder is due
- **THEN** the log contains the planned channels and text and no voice connection is made

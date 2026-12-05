## ADDED Requirements

### Requirement: A resumed gateway session is reported as connected
When the Discord gateway resumes a session the service SHALL report the connection as connected and clear the last error.

#### Scenario: Disconnect then resume
- **WHEN** a shard disconnects, starts reconnecting and then resumes
- **THEN** health reports Discord as connected

### Requirement: A real disconnect is still reported
A disconnect or error event SHALL make health report Discord as not connected until the gateway is ready or resumed again.

#### Scenario: Disconnect only
- **WHEN** a shard disconnects and does not resume
- **THEN** health reports Discord as not connected

### Requirement: A missed event cannot cause a false negative
The connected indicator SHALL also be true when the Discord client reports that it is ready.

#### Scenario: Resume without a prior ready event
- **WHEN** a resume event arrives before any ready event was seen
- **THEN** health reports Discord as connected

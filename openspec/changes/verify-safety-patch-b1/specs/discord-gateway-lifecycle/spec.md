## ADDED Requirements

### Requirement: Gateway connection state is observable
The Discord service SHALL keep an accurate connection state that reflects gateway lifecycle events, for use by health reporting.

#### Scenario: Gateway becomes ready
- **WHEN** the client reports ready or a shard becomes ready
- **THEN** the state is `connected`, `lastConnectedAt` is set and `lastError` is cleared

#### Scenario: Shard disconnects
- **WHEN** a shard disconnects
- **THEN** the state is `error` with a generic last-error text that contains no tokens or payload data

#### Scenario: Shard reconnects
- **WHEN** a shard starts reconnecting
- **THEN** the state is `connecting` and `lastError` is cleared

#### Scenario: Gateway error event
- **WHEN** the client emits an error event
- **THEN** the state is `error`
- **AND** only the error type is logged

#### Scenario: Initial connect fails
- **WHEN** the initial login or connect attempt fails
- **THEN** the failure is logged with the error type only
- **AND** the state reflects the failure instead of staying `connecting`

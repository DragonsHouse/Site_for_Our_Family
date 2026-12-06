## ADDED Requirements

### Requirement: The Hub and Discord are equal interfaces of one system
Every tower action available in one interface SHALL run through the same domain services, permission checks and audit as in the other, and SHALL produce the same canonical state.

#### Scenario: Same action from two interfaces
- **WHEN** a member answers "I will come" in the Hub and the same member answers in Discord
- **THEN** exactly one participation record exists and both interfaces show it

### Requirement: Our own confirmed actions create captures, defenses, results and holdings
A capture, a defense, its result and a holding SHALL be created or changed only by confirmed actions of the Dragon House system; an observation from a third-party bot SHALL NOT create or confirm any of them.

#### Scenario: External card
- **WHEN** a third-party Tower Guard card is read
- **THEN** no capture, defense, result or holding is created from it

### Requirement: Saving a confirmed action does not depend on Discord
A confirmed action SHALL be committed to PostgreSQL before and independently of any Discord delivery.

#### Scenario: Discord unavailable
- **WHEN** a member confirms a result while Discord is unreachable
- **THEN** the result is saved, the Hub shows it, and the Discord projection is retried later

### Requirement: Discord is a projection, not a source of truth
Discord messages SHALL be rendered from canonical state; a lost or edited Discord message SHALL NOT change canonical state.

#### Scenario: Card edited by hand
- **WHEN** someone edits or deletes a Dragon House card in Discord
- **THEN** canonical state is unchanged and the next reconciliation restores the card

### Requirement: Actions are attributed to a verified person
A Discord action SHALL be attributed to the family member linked to the Discord account through the verified link; an unlinked, removed or inactive account SHALL NOT change anything.

#### Scenario: Unlinked user
- **WHEN** a Discord user without a verified link presses a tower button
- **THEN** nothing is changed and the user is told to link the account

### Requirement: Repeated and stale interactions are safe
A repeated delivery of the same interaction SHALL return the first result, and an action on a stale card that changes other people's data or money SHALL be rejected with the fresh state.

#### Scenario: Stale result button
- **WHEN** a commander presses a result button on a card rendered before the activity changed
- **THEN** no result is recorded and the current card is shown

### Requirement: Nothing in GTA is assumed
The system SHALL NOT treat any Hub or Discord action as proof of an in-game event; shots, repairs and results are recorded as people's confirmations with their author.

#### Scenario: Press without repair
- **WHEN** nobody confirms the repair
- **THEN** no protection period exists

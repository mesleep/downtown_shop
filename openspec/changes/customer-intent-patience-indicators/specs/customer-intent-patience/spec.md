## ADDED Requirements
### Requirement: Recognizable customer intent
The customer SHALL show a clear intent indicator based on the actual customer state and known product, with obstructed movement distinguishable from normal activity.
#### Scenario: Known product question
- **WHEN** a customer asks a real question about a specific item
- **THEN** the indicator shows that item and a question mark, while the actual question is available in the speech bubble.
### Requirement: Authoritative patience display
The view SHALL display remaining patience from authoritative simulation deadlines only for relevant waiting states.
#### Scenario: Wait until departure
- **WHEN** an unpaid customer waits until the actual patience or queue deadline
- **THEN** the countdown reaches its true expiry and the actual exit reason is reflected; pausing the simulation freezes the countdown.

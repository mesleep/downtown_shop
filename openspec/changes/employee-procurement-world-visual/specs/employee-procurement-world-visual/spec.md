## ADDED Requirements
### Requirement: Show the genuine employee journey
An active procurement employee SHALL have a single read-only world presentation in only the employee's authoritative region. Rendering SHALL consume actual traversed points when contiguous and derive position, phase and cargo from the existing procurement order; it SHALL NOT create an actor with independent movement or economic state.
#### Scenario: Observe procurement
- **WHEN** the player follows an employee to the street, market or returning store
- **THEN** the same employee walks in that actual region, stops while processing, only carries a crate on a valid undelivered return, and never simultaneously appears at the shop.
#### Scenario: Restore and interrupt
- **WHEN** the scene changes, the player reloads a saved ongoing journey, or an order is cancelled or rejected
- **THEN** the visual actor uses the current authoritative position with no old motion replay, cancelled or denied cargo is absent, and no payment, time advancement, or warehouse mutation is introduced by presentation.

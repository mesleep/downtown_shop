## ADDED Requirements
### Requirement: Production shopping flow
The game SHALL use actual committed layout, compatible inventory and timed directional service positions for customer shopping, enforce non-overlapping customer occupancy and explicit waiting, and use the existing checkout ledger.
#### Scenario: Crowded store
- **WHEN** multiple customers seek products in a narrow aisle
- **THEN** they wait or abandon according to real movement and patience rather than walking through each other; actual transaction and evaluation remain consistent.
### Requirement: Staffed food and seating
The game SHALL connect food preparations and finite dining seats to actual employees, ingredients, orders, settlement and customer visits.
#### Scenario: No available worker
- **WHEN** no employee reaches an available service station
- **THEN** prepared food cannot be completed and waiting may cause cancellation; actual costs and sales are accounted once.
### Requirement: Integrated store ambience
The game SHALL persist legal decor, mounts, surfaces and speaker settings and use actual local selection and experience effects without fabricated sales.
#### Scenario: Shelf upgrade reward
- **WHEN** an earned shelf mount is attached
- **THEN** its eligible attraction increases without extra collision, service capacity reduction or automatic cash.
### Requirement: Versioned compatibility
The game SHALL preserve existing playable builds and saves, validate new state and restore deterministically; prototype-only functionality must not be represented as production-complete.
#### Scenario: Save during visit
- **WHEN** the player saves and reloads a working customer/staff session
- **THEN** inventory, orders, resource occupancy, customer states and monetary transactions resume consistently without duplicates.

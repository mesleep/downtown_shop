## ADDED Requirements
### Requirement: Real backroom space
The player SHALL be able to allocate legal floor space between public retail and a separate staff/player-accessible warehouse.
#### Scenario: Allocate warehouse area
- **WHEN** the player changes the floor partition and retains required access
- **THEN** the committed space and fixture eligibility reflect the new cell allocation, and customers cannot access the backroom.
### Requirement: Real storage capacity
Warehouse fixtures SHALL occupy tiles and determine actual storage capacity without creating a duplicate inventory ledger.
#### Scenario: Shrink full warehouse
- **WHEN** a proposed warehouse layout has less capacity than actual stored goods
- **THEN** the change is rejected or safe transfer is required; existing stock is never silently lost.
### Requirement: Staff recovery space
Legal reachable employee rest facilities in a warehouse SHALL consume space and provide actual recovery through existing employee work and rest logic.
#### Scenario: Worker rests in backroom
- **WHEN** an eligible worker reaches a free claimed rest position
- **THEN** the real rest effect applies without producing goods or continuing an active job simultaneously.

### Requirement: Extensible functional zones
The spatial model SHALL support distinguishable logical zones with type-specific allowed facilities and actual service contracts, without requiring walls for every zone.
#### Scenario: Retail, checkout and dining in one open plan
- **WHEN** a player designates legal retail, checkout and dining zones with shared public passages
- **THEN** each zone has its actual allowed facilities and operating behavior, while a restricted warehouse remains inaccessible to customers.

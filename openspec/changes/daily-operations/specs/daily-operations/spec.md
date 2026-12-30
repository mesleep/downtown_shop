## ADDED Requirements
### Requirement: Explicit operating day
The opt-in new game SHALL start closed at 08:00 with one actual adjustable employee, and the player SHALL control opening separately from layout.
#### Scenario: Morning preparation
- **WHEN** a new game starts and the player prepares
- **THEN** customers do not arrive until explicitly opening and the employee contract is real.
### Requirement: Safe sleep and closing
The player SHALL be able to close after existing customers finish and advance from night to morning through actual game-time settlement only when safe.
#### Scenario: Sleep overnight
- **WHEN** the closed shop is drained and the player sleeps during the night
- **THEN** all elapsed minutes are processed and the next morning remains closed without duplicated settlement.

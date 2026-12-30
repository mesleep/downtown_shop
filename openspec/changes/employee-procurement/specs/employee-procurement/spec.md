## ADDED Requirements
### Requirement: Delegate procurement
A player SHALL be able to assign an eligible employee to an actual procurement order with quantities, budget and time.
#### Scenario: Employee travels to wholesale
- **WHEN** the employee accepts the order and leaves the shop
- **THEN** the employee is unavailable for in-store work and goods arrive only through the actual completed trip with correct ledger entries.
#### Scenario: Save or interruption
- **WHEN** the procurement order is interrupted or saved and restored
- **THEN** funds, quantities and employee assignment remain consistent and settlement cannot repeat.

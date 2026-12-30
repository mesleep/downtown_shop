## ADDED Requirements
### Requirement: Direct player work
The player SHALL be able to perform early operating duties without an employee and switch safely between available duties.
#### Scenario: Manual operation
- **WHEN** a player runs a shop without staff
- **THEN** the player can replenish stock, check out orders, and answer nearby customers without duplicate transactions.

### Requirement: Prioritized employee tasks
Employees SHALL perform configured duties in priority order and factor actual specialization, motivation, stamina and load into performance.
#### Scenario: Cashier fallback
- **WHEN** an employee has cashier as primary and replenishment as secondary, and no checkout work remains
- **THEN** the employee may replenish and safely return to checkout when demand resumes.
#### Scenario: Excessive work
- **WHEN** sustained real workload exceeds reasonable capacity
- **THEN** bounded negative effects are observable in the employee state and can recover with rest or staffing.

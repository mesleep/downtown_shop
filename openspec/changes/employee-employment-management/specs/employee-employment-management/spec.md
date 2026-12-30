## ADDED Requirements
### Requirement: Employment contracts and salary
The player SHALL see expected compensation, choose contracted pay and manage personnel; actual payment SHALL be reflected in the existing shop ledger exactly once per pay period.
#### Scenario: Pay differs from expectation
- **WHEN** employees receive persistently above or below expected pay
- **THEN** bounded motivation, trust and retention risk change based on actual payments and conditions, with visible warnings and consequences.
### Requirement: Actual employee performance and management
The system SHALL expose status, skills, motivation, stamina, pay and role in a management interface, and use employee availability and attributes in actual task durations.
#### Scenario: Change assignment
- **WHEN** a player changes pay, workload or employee role
- **THEN** affected states persist, workers cannot perform conflicting tasks simultaneously, and events can consume stable employee status.

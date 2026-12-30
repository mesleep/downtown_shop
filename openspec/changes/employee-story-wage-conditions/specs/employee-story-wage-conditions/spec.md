## ADDED Requirements
### Requirement: Employment-driven character scenes
A scene MAY contain validated employmentConditions against the real employee facts for its actor ID. The game SHALL require all conditions and existing narrative gates; missing/mismatched facts SHALL NOT trigger the scene. Salary trust SHALL be separate from narrative trust.
#### Scenario: Low wages cause warning
- **WHEN** a real employed actor has been actually paid below the configured threshold over consecutive salary days and the scene's conditions match
- **THEN** normal conversation eligibility may offer its one-time warning; unprocessed choices do not alter finances.
#### Scenario: Legacy story and missing facts
- **WHEN** the scene has no employment conditions or an old save lacks employment data
- **THEN** legacy gates remain unchanged, and fact-dependent scenes do not trigger.
### Requirement: Shared story editor validation
The editor SHALL use the same condition validation and eligibility rules with explicitly isolated preview facts, and reject unsupported data.
#### Scenario: Preview conditions
- **WHEN** a creator changes a valid employment fact threshold or simulated fact
- **THEN** preview shows eligibility correctly without modifying any game save.

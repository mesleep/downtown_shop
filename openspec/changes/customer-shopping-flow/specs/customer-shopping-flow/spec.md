## ADDED Requirements
### Requirement: Directional shopping slots
The prototype SHALL derive shopping slots from configured shelf faces, footprint, rotation and reachable free cells; cold-product demand SHALL use compatible cold fixtures.
#### Scenario: Compare fixture faces
- **WHEN** ordinary double-sided shelves and a four-sided island are placed and rotated
- **THEN** only accessible face-adjacent slots are selectable and blocked faces do not count.
### Requirement: Timed exclusive shopping
The prototype SHALL simulate customers moving and shopping with exclusive collision cells, exclusive service slots and configurable shopping duration.
#### Scenario: Two customers compete
- **WHEN** customers request the same service slot or attempt to pass in a narrow aisle
- **THEN** they cannot overlap or exchange through one another; they wait, replan or abandon with an explicit reason, and only complete shopping after the duration.
### Requirement: Reproducible layout experiment
The prototype SHALL expose actual completion, waiting and congestion metrics under a repeatable demand sequence and allow reset, pause and step.
#### Scenario: Compare alternative layout
- **WHEN** the user runs two layouts with the same inputs
- **THEN** metrics derive from simulated movement and selection, and the existing game and its saves remain unchanged.
### Requirement: Congestion-aware customer satisfaction
The prototype SHALL record one bounded satisfaction outcome per departing or externally abandoning customer, with actual blockage and abandonment causes. A completed purchase SHALL remain complete even if exit is congested.
#### Scenario: Congestion harms experience
- **WHEN** equal-demand layouts experience different actual customer waiting and abandonment
- **THEN** the score reflects waiting and outcomes, displays sample count and reasons, and timed-out customers leave rather than blocking indefinitely.

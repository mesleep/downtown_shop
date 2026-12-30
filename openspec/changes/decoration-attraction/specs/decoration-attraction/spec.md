## ADDED Requirements
### Requirement: Spatial decoration attraction
Floor decorations SHALL occupy ground cells and affect local eligible shelf choice.
#### Scenario: Nearby shelf preference
- **WHEN** a customer chooses among reachable compatible shelves near decoration
- **THEN** actual attraction may change target selection, but cannot bypass stock, geometry or timed selection.
### Requirement: Upgrade-mounted decoration reward
Shelf-mounted decorations SHALL require an unlocked level and a valid stable shelf host; they SHALL NOT add ground occupancy or reduce shelf capacity or shopping slots.
#### Scenario: Mount earned decoration
- **WHEN** an unlocked player mounts a reward on an eligible shelf
- **THEN** the local attraction may increase while footprint, capacity and traversable/service cells remain unchanged.

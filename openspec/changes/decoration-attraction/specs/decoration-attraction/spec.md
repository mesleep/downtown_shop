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
### Requirement: Replaceable interior finishes and wall decorations
Wallpaper, floor finishes and wall decorations SHALL be independently configurable and SHALL NOT add ground occupancy; wall decorations may affect local attraction and finishes may yield a bounded experience benefit.
#### Scenario: Renovate a store
- **WHEN** the player changes finish or hangs eligible wall decor
- **THEN** the prototype visibly reflects the selected finish and actual configured benefit while preserving walkable cells and service slots.
### Requirement: Configurable store audio ambience
A speaker facility SHALL support configurable coverage, mount type and audio controls, with an optional bounded experience benefit only for covered visitors while active; absent audio assets SHALL be identified as a prototype placeholder.
#### Scenario: Audio ambience is toggled
- **WHEN** speaker configuration is changed or switched off
- **THEN** the ambience coverage and eligibility reflect its actual state without inventing revenue or playback.

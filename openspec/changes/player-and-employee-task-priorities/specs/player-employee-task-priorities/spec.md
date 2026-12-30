## ADDED Requirements
### Requirement: Direct player work
The player SHALL be able to perform procurement, replenishment, cashier and nearby consultation without paid employees, and later prepared-food work with a valid facility. Work SHALL use actual game time, committed reachable work locations and existing shared economy/services.
#### Scenario: Real manual replenishment
- **WHEN** a player collects a lawful batch at the warehouse, carries it to the designated shelf, and completes shelf work
- **THEN** existing inventory transfer executes once, no transfer occurs before completion, and cancelling before commit leaves inventory unchanged.
#### Scenario: Safe cashier handoff
- **WHEN** the player requests to stop while an actual checkout is active
- **THEN** the current service can finish normally without grabbing the next order, then the operator releases; only an explicit confirmed cancellation invokes existing cancellation.
#### Scenario: Single-player food operation
- **WHEN** a player works at a committed reachable cook station until a genuine meal is ready
- **THEN** the same food service prepares the reserved order, and the player can safely switch to the actual checkout to pay it once; no actor works two stations concurrently.
#### Scenario: Empty staff roster
- **WHEN** a new solo game has no employment contracts
- **THEN** its roster is truly empty, salary costs are zero and manual operations remain available; no hidden placeholder employee or salary.

### Requirement: Prioritized employee tasks and claims
Employees SHALL have independent ordered configured primary/fallback tasks, with one actual task per actor and unique owner of each exclusive service resource. Only genuine demand is eligible; safe preemption SHALL preserve existing transaction semantics.
#### Scenario: Cashier fallback
- **WHEN** primary cashier lacks genuine demand and replenishment is permitted
- **THEN** worker can claim a real replenishment job after the idle wait, and return safely when checkout demand resumes, without simultaneous work or teleportation.
#### Scenario: Multiple workers and player
- **WHEN** actors seek the same checkout, food station, consultation request or replenishment lane
- **THEN** deterministic arbitration grants at most one owner, preserves existing active service until a safe checkpoint, and losers choose another configured available duty or wait.
#### Scenario: Pending return and work interruption
- **WHEN** a higher-priority task appears during an active checkout/cooking/batch
- **THEN** returnPending does not reserve a second exclusive target, current operation reaches a safe complete/cancel boundary, and accounting remains exactly once.

### Requirement: Actual stamina and mandatory rest
Each employee SHALL have bounded individual stamina capacity and true energy state. Actual activity consumes energy at configurable role-specific effort per minute. Merely assigning a duty SHALL NOT consume energy; passive on-shift waiting SHALL NOT silently replenish as genuine rest.
#### Scenario: Work reaches minimum stamina
- **WHEN** stamina reaches mandatory break threshold or a new indivisible job would exhaust safety reserve
- **THEN** employee stops accepting new jobs, safely finishes/releases or explicitly cancels ongoing work, visibly rests, cannot resume until minimum rest duration and recovery threshold.
#### Scenario: No available facility
- **WHEN** facilities are absent, occupied or inaccessible
- **THEN** employee rests in place at the current work/standing point after releasing service ownership; slow baseline recovery always works without space or expense, and the resting actor performs no production.
#### Scenario: Facility and rest capacity
- **WHEN** a reachable employee rest facility slot is available and selected
- **THEN** worker physically walks to the slot, only starts enhanced recovery on arrival, exclusive capacity prevents using one slot simultaneously, and losing access releases the slot and falls back to baseline in-place recovery.
#### Scenario: Pause and resume
- **WHEN** game is paused, or rest is saved and restored
- **THEN** no wall-clock/offline recovery is fabricated, the same rest state/position/time resumes with exclusive actual facility ownership.

### Requirement: Workload and employment performance
Role skills, motivation, stamina and actual workload SHALL influence true service duration/route/effort rather than virtual sales multipliers. Overload SHALL reflect real worked activity and actual switch events, settle once per day, and be distinct from pay-based trust.
#### Scenario: Idle secondary roles
- **WHEN** optional duties are configured but no eligible tasks exist
- **THEN** no work-overload penalty occurs solely from configuration.
#### Scenario: Excessive workload
- **WHEN** actual weighted activity and real role switching exceed safe workload over consecutive days
- **THEN** bounded morale/retention consequences occur once per applicable day and can recover with reasonable workload/rest; low-funds wage effects remain separately accountable and no duplicate fatigue deduction.
#### Scenario: Higher endurance
- **WHEN** two workers with different stamina capacities perform equal real workloads
- **THEN** different time-to-mandatory-rest follows their actual capacity and skill affects genuine task duration.

### Requirement: Committed rest facility economics
Rest facilities SHALL use actual committed grid footprints, legal reachable adjacent rest slots, real capacity and existing economic cost settlement.
#### Scenario: Decoration cost and capacity
- **WHEN** a player confirms a valid new employee rest chair/area/high-level facility
- **THEN** actual fee is charged once through unified settlement and reachable capacity/rate become real; move/rotate/cancel/invalid placement does not charge again.
#### Scenario: Occupied or unreachable facility
- **WHEN** two employees target one slot or a slot loses valid access
- **THEN** at most one real enhanced rest occupant exists, and other employees rest in place without deadlock or phantom recovery.

### Requirement: Save compatibility and verified behavior
New task-priority mode SHALL preserve explicit versioned actor policies, current tasks, claims, rest/activity and existing ledger. Older single-role modes SHALL remain readable without forced conversion, and saved data SHALL NOT be cleared.
#### Scenario: Migration and roundtrip
- **WHEN** an old single-role save is explicitly upgraded in a copy
- **THEN** its role becomes primary with empty fallback, positions/contracts/ledger/service progress remain exact, and neither historical overload nor wage is synthesized.
#### Scenario: Invalid ownership
- **WHEN** a snapshot contains duplicate targets, unknown actor, mutually exclusive active roles, nonexistent station, invalid rest slot or incompatible paid/transfer state
- **THEN** it is rejected without mutating the existing runtime or deleting stored data.

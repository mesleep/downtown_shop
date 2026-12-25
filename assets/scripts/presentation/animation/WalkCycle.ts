/**
 * TASK-009E / TASK-009J — eight-direction character walk cycle (pure presentation timeline).
 *
 * Sheet contract (new animated assets): 8 columns × 5 rows, 48×72 per cell.
 *   columns: down, down_left, left, up_left, up, up_right, right, down_right
 *   row0 idle, row1..4 contact-left/passing/contact-right/passing-opposite（5 行旧图集）
 *   TASK-015F：主角 9 行图集（384×648）= row0 idle + row1..8 八帧完整步态
 *     （接触→承重下降→经过→上升 × 左/右两步）。
 *
 * TASK-009J: walking animation is **distance-driven**, not a wall-clock loop:
 *   phase += distanceMoved / walkCycleDistancePx;
 *   frame = floor(phase * 4) % 4;
 * With player = 64px / customer = 56px per cycle this gives ≈12 fps at 192px/s
 * and ≈7.3 fps at 102.4px/s, so feet stay locked to real displacement instead of
 * sliding at a fixed 7.5 fps. The legacy time sampler stays exported for older
 * pure-demo/tests, but production controllers use the displacement sampler below.
 * Presentation-only: never consumes game randomness or changes gameplay state.
 */
export const CHARACTER_ANIMATION_FPS = 8;
export const CHARACTER_WALK_FRAME_COUNT = 4;
export const CHARACTER_ANIMATION_ROW_COUNT = 5;
/** TASK-015F：主角八帧步态的 9 行图集（row0 idle + row1..8 walk）。 */
export const CHARACTER_EIGHT_FRAME_ROW_COUNT = 9;
export const CHARACTER_IDLE_ROW = 0;
/** TASK-009J tuning: one full 4-frame walk cycle per these world pixels. */
export const CHARACTER_PLAYER_WALK_CYCLE_DISTANCE_PX = 64;
export const CHARACTER_CUSTOMER_WALK_CYCLE_DISTANCE_PX = 56;
export const CHARACTER_DEFAULT_WALK_CYCLE_DISTANCE_PX = CHARACTER_PLAYER_WALK_CYCLE_DISTANCE_PX;

export interface WalkCycleSpec {
  /** Row shown when standing still. */
  readonly idleRow: number;
  /** Rows visited in order while moving (empty/one = legacy static sheet; never fake a walk). */
  readonly walkRows: readonly number[];
  readonly framesPerSecond: number;
  /** Stable, presentation-only phase offset so different customers do not step in lockstep. */
  readonly phaseOffsetSeconds: number;
  /** TASK-009J: same stable offset expressed in walk cycles [0,1). */
  readonly phaseOffsetCycles: number;
  /** TASK-009J: world pixels per full walk cycle (4 frames). */
  readonly walkCycleDistancePx: number;
}

export interface WalkPose {
  readonly row: number;
  readonly frameIndex: number;
  /** Legacy time-sampler phase; for distance sampler equals phaseCycles * cycle duration. */
  readonly phaseSeconds: number;
  /** TASK-009J: elapsed walk cycles including stable phase offset, wrapped to [0,1). */
  readonly phaseCycles: number;
}

function normalizeClockwise(value: number): number {
  const wrapped = value % 1;
  return wrapped < 0 ? wrapped + 1 : wrapped;
}

function validDistance(value: number | undefined): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? value
    : CHARACTER_DEFAULT_WALK_CYCLE_DISTANCE_PX;
}

/** Resolve a sheet with `totalRows` rows to a cycle. 9-row (player 015F) gets 8 walk frames; 5-row gets 4. */
export function resolveWalkCycle(
  totalRows: number,
  phaseOffsetSeconds = 0,
  walkCycleDistancePx = CHARACTER_DEFAULT_WALK_CYCLE_DISTANCE_PX,
): WalkCycleSpec {
  const rows = Number.isFinite(totalRows) ? Math.max(1, Math.floor(totalRows)) : 1;
  const safeOffset = Number.isFinite(phaseOffsetSeconds) ? phaseOffsetSeconds : 0;
  const distance = validDistance(walkCycleDistancePx);
  const common = {
    framesPerSecond: CHARACTER_ANIMATION_FPS,
    phaseOffsetSeconds: safeOffset,
    walkCycleDistancePx: distance,
  };
  if (rows >= CHARACTER_EIGHT_FRAME_ROW_COUNT) {
    // TASK-015F：主角专用 9 行图集，8 张真实步态帧；距离驱动不变（64px/周期 = 8px/帧）。
    const walkRows = [1, 2, 3, 4, 5, 6, 7, 8];
    const duration = walkRows.length / CHARACTER_ANIMATION_FPS;
    return { ...common, idleRow: CHARACTER_IDLE_ROW, walkRows, phaseOffsetCycles: normalizeClockwise(safeOffset / duration) };
  }
  if (rows >= CHARACTER_ANIMATION_ROW_COUNT) {
    const walkRows = [1, 2, 3, 4];
    const duration = walkRows.length / CHARACTER_ANIMATION_FPS;
    return { ...common, idleRow: CHARACTER_IDLE_ROW, walkRows, phaseOffsetCycles: normalizeClockwise(safeOffset / duration) };
  }
  if (rows >= 2) {
    // Old 2-row sheets only have one walk pose; keep them compatible without faking a cycle.
    const walkRows = rows === 4 ? [1, 2, 3] : rows === 3 ? [1, 2] : [1];
    const duration = walkRows.length / CHARACTER_ANIMATION_FPS;
    return { ...common, idleRow: CHARACTER_IDLE_ROW, walkRows, phaseOffsetCycles: normalizeClockwise(safeOffset / duration) };
  }
  return { ...common, idleRow: 0, walkRows: [], phaseOffsetCycles: 0 };
}

/** Legacy nominal time for one cycle at 8 fps; retained for old time-phase callers. */
export function walkCycleDurationSeconds(spec: WalkCycleSpec): number {
  return spec.walkRows.length > 0 ? spec.walkRows.length / spec.framesPerSecond : 0;
}

/** TASK-009J: sample by distance-driven elapsed cycles (1.0 = one full 4-frame cycle). */
export function resolveWalkPoseAtCycle(spec: WalkCycleSpec, elapsedCycles: number): WalkPose {
  const count = spec.walkRows.length;
  if (count === 0) return { row: spec.idleRow, frameIndex: -1, phaseSeconds: 0, phaseCycles: 0 };
  if (count === 1) return { row: spec.walkRows[0] ?? spec.idleRow, frameIndex: 0, phaseSeconds: 0, phaseCycles: 0 };
  const safeElapsed = Number.isFinite(elapsedCycles) ? elapsedCycles : 0;
  const phase = normalizeClockwise(safeElapsed + spec.phaseOffsetCycles);
  const frameIndex = Math.min(count - 1, Math.floor(phase * count));
  return {
    row: spec.walkRows[frameIndex] ?? spec.idleRow,
    frameIndex,
    phaseSeconds: phase * (count / spec.framesPerSecond),
    phaseCycles: phase,
  };
}

/** Legacy wall-clock sampler (kept for TASK-009E tests/backward API); production uses resolveWalkPoseAtCycle. */
export function resolveWalkPose(spec: WalkCycleSpec, walkingElapsedSeconds: number): WalkPose {
  const count = spec.walkRows.length;
  if (count === 0) return { row: spec.idleRow, frameIndex: -1, phaseSeconds: 0, phaseCycles: 0 };
  if (count === 1) return { row: spec.walkRows[0] ?? spec.idleRow, frameIndex: 0, phaseSeconds: 0, phaseCycles: 0 };
  const duration = count / spec.framesPerSecond;
  const raw = (Number.isFinite(walkingElapsedSeconds) ? Math.max(0, walkingElapsedSeconds) : 0) + spec.phaseOffsetSeconds;
  const phase = ((raw % duration) + duration) % duration;
  const frameIndex = Math.min(count - 1, Math.floor(phase * spec.framesPerSecond));
  return {
    row: spec.walkRows[frameIndex] ?? spec.idleRow,
    frameIndex,
    phaseSeconds: phase,
    phaseCycles: normalizeClockwise((phase / duration) + spec.phaseOffsetCycles),
  };
}

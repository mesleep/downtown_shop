/**
 * TASK-009E — eight-direction character walk cycle (pure presentation timeline).
 *
 * Sheet contract (new animated assets): 8 columns × 5 rows, 48×72 per cell.
 *   columns: down, down_left, left, up_left, up, up_right, right, down_right
 *   row0 idle, row1 contact-left, row2 passing, row3 contact-right, row4 passing-opposite
 * Default rate 8 FPS → 4 frames / 0.5 s.  The controller is presentation-only: it never
 * consumes game randomness, never changes gameplay positions, and is never serialized.
 */
export const CHARACTER_ANIMATION_FPS = 8;
export const CHARACTER_WALK_FRAME_COUNT = 4;
export const CHARACTER_ANIMATION_ROW_COUNT = 5;
export const CHARACTER_IDLE_ROW = 0;

export interface WalkCycleSpec {
  /** Row shown when standing still. */
  readonly idleRow: number;
  /** Rows visited in order while moving (empty/one = legacy static sheet; never fake a walk). */
  readonly walkRows: readonly number[];
  readonly framesPerSecond: number;
  /** Stable, presentation-only phase offset so different customers do not step in lockstep. */
  readonly phaseOffsetSeconds: number;
}

export interface WalkPose {
  readonly row: number;
  readonly frameIndex: number;
  readonly phaseSeconds: number;
}

/** Resolve a sheet with `totalRows` rows to a cycle. New 5-row sheets get 4 walk frames. */
export function resolveWalkCycle(totalRows: number, phaseOffsetSeconds = 0): WalkCycleSpec {
  const rows = Number.isFinite(totalRows) ? Math.max(1, Math.floor(totalRows)) : 1;
  const safeOffset = Number.isFinite(phaseOffsetSeconds) ? phaseOffsetSeconds : 0;
  if (rows >= CHARACTER_ANIMATION_ROW_COUNT) {
    return {
      idleRow: CHARACTER_IDLE_ROW,
      walkRows: [1, 2, 3, 4],
      framesPerSecond: CHARACTER_ANIMATION_FPS,
      phaseOffsetSeconds: safeOffset,
    };
  }
  if (rows >= 2) {
    // Old 2-row sheets only have one walk pose; keep them compatible without faking a cycle.
    const legacyWalkRows = rows === 4 ? [1, 2, 3] : rows === 3 ? [1, 2] : [1];
    return {
      idleRow: CHARACTER_IDLE_ROW,
      walkRows: legacyWalkRows,
      framesPerSecond: CHARACTER_ANIMATION_FPS,
      phaseOffsetSeconds: safeOffset,
    };
  }
  return { idleRow: 0, walkRows: [], framesPerSecond: CHARACTER_ANIMATION_FPS, phaseOffsetSeconds: safeOffset };
}

export function walkCycleDurationSeconds(spec: WalkCycleSpec): number {
  return spec.walkRows.length > 0 ? spec.walkRows.length / spec.framesPerSecond : 0;
}

/** Sample the walk loop for elapsed walking time; stable phase offset is applied here. */
export function resolveWalkPose(spec: WalkCycleSpec, walkingElapsedSeconds: number): WalkPose {
  const count = spec.walkRows.length;
  if (count === 0) return { row: spec.idleRow, frameIndex: -1, phaseSeconds: 0 };
  if (count === 1) return { row: spec.walkRows[0] ?? spec.idleRow, frameIndex: 0, phaseSeconds: 0 };
  const duration = count / spec.framesPerSecond;
  const raw = (Number.isFinite(walkingElapsedSeconds) ? Math.max(0, walkingElapsedSeconds) : 0) + spec.phaseOffsetSeconds;
  const phase = ((raw % duration) + duration) % duration;
  const frameIndex = Math.min(count - 1, Math.floor(phase * spec.framesPerSecond));
  return { row: spec.walkRows[frameIndex] ?? spec.idleRow, frameIndex, phaseSeconds: phase };
}

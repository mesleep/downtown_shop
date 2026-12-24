import { CHARACTER_DEFAULT_WALK_CYCLE_DISTANCE_PX, resolveWalkPoseAtCycle, type WalkCycleSpec } from "./WalkCycle";

/**
 * TASK-009E / TASK-009J — displacement-driven character walk controller (presentation only).
 *
 * - TASK-009J: gait advances by **actual visible distance**, not wall-clock time:
 *     walkCycles += displacementPx / walkCycleDistancePx;
 *     frame = floor(walkCycles * 4) % 4;
 *   Player 192px/s @64px/cycle → ≈12 fps; customer 102.4px/s @56px/cycle → ≈7.3 fps.
 *   Feet stay in step with real motion instead of sliding at a fixed 7.5 fps.
 * - moved=false / zero displacement → immediate correct-direction idle (row0), phase resets;
 *   pressing into a wall produces moved=false, so there is no walk-in-place.
 * - changed direction while moving keeps the step phase and only changes the direction column.
 * - pause/scene-change: callers do not advance it while paused; deltaSeconds=0 or a teleport
 *   resets to idle. Large frame gaps are clamped to 0.1 s, so background time is never replayed.
 * - No Math.random, no session RNG, no clocks read internally, no persistence.
 */
export const CHARACTER_MAX_ANIMATION_STEP_SECONDS = 0.1;
/** A single frame moving more than this is a teleport/snap (scene load, spawn) → idle, no walk phase. */
export const CHARACTER_TELEPORT_DISTANCE_PX = 120;

export type CharacterFacingColumn = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;

export interface CharacterPose {
  readonly column: CharacterFacingColumn;
  readonly row: number;
  readonly frameIndex: number;
  readonly moving: boolean;
  readonly animated: boolean;
}

export class CharacterAnimationController {
  private moving = false;
  private walkCycles = 0;
  private readonly walkCycleDistancePx: number;

  public constructor(private readonly spec: WalkCycleSpec) {
    const distance = spec.walkCycleDistancePx;
    this.walkCycleDistancePx = Number.isFinite(distance) && distance > 0
      ? distance
      : CHARACTER_DEFAULT_WALK_CYCLE_DISTANCE_PX;
  }

  public get isMoving(): boolean {
    return this.moving;
  }

  /** Current gait phase in cycles [0,1) including stable phase offset (diagnostics/tests). */
  public get phaseCycles(): number {
    return this.moving ? resolveWalkPoseAtCycle(this.spec, this.walkCycles).phaseCycles : 0;
  }

  public reset(): void {
    this.moving = false;
    this.walkCycles = 0;
  }

  /**
   * @param column direction column 0..7
   * @param moved actual displacement happened this frame (not key-down)
   * @param deltaSeconds real frame delta; non-positive / invalid values freeze to idle
   * @param displacementPx actual displacement magnitude this frame (teleports > threshold; 0 does not advance)
   */
  public update(
    column: number,
    moved: boolean,
    deltaSeconds: number,
    displacementPx = 0,
  ): CharacterPose {
    const normalizedColumn = (((Math.trunc(column) % 8) + 8) % 8) as CharacterFacingColumn;
    const dt = Number.isFinite(deltaSeconds) && deltaSeconds > 0
      ? Math.min(deltaSeconds, CHARACTER_MAX_ANIMATION_STEP_SECONDS)
      : 0;
    const distance = Number.isFinite(displacementPx) ? Math.max(0, displacementPx) : Number.NaN;
    const teleported = !Number.isFinite(distance) || distance > CHARACTER_TELEPORT_DISTANCE_PX;
    if (!moved || dt <= 0 || teleported || distance <= 0) {
      this.reset();
      return {
        column: normalizedColumn,
        row: this.spec.idleRow,
        frameIndex: -1,
        moving: false,
        animated: false,
      };
    }
    this.moving = true;
    this.walkCycles += distance / this.walkCycleDistancePx;
    const pose = resolveWalkPoseAtCycle(this.spec, this.walkCycles);
    const animated = this.spec.walkRows.length > 1;
    return {
      column: normalizedColumn,
      row: pose.row,
      frameIndex: pose.frameIndex,
      moving: true,
      animated,
    };
  }
}

import { resolveWalkPose, type WalkCycleSpec } from "./WalkCycle";

/**
 * TASK-009E — displacement/time-driven character walk controller (presentation only).
 *
 * - moved=false → immediate correct-direction idle (row0), phase resets; pressing into a wall
 *   produces moved=false, so there is no walk-in-place/sliding.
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
  private walkingElapsedSeconds = 0;

  public constructor(private readonly spec: WalkCycleSpec) {}

  public get isMoving(): boolean {
    return this.moving;
  }

  public reset(): void {
    this.moving = false;
    this.walkingElapsedSeconds = 0;
  }

  /**
   * @param column direction column 0..7
   * @param moved actual displacement happened this frame (not key-down)
   * @param deltaSeconds real frame delta; non-positive / invalid values freeze the pose
   * @param displacementPx actual displacement magnitude this frame (teleports > threshold)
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
    const teleported = !Number.isFinite(displacementPx) || displacementPx > CHARACTER_TELEPORT_DISTANCE_PX;
    if (!moved || dt <= 0 || teleported) {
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
    this.walkingElapsedSeconds += dt;
    const pose = resolveWalkPose(this.spec, this.walkingElapsedSeconds);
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

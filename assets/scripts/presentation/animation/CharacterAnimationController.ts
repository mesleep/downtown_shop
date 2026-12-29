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

/** TASK-015H：表现用运动状态（由 WorldNavigation 的实际运动子步/碰撞结果给出，不由单渲染帧位移推断）。 */
export type CharacterLocomotionState = "idle" | "moving" | "braking" | "blocked";

export interface CharacterPose {
  readonly column: CharacterFacingColumn;
  readonly row: number;
  readonly frameIndex: number;
  readonly moving: boolean;
  readonly animated: boolean;
  /** 当前显示相位（连续，[0,1)）；用于诊断/测试。 */
  readonly phaseCycles: number;
}

/**
 * TASK-015H：运动结果驱动的表现输入。
 * - `substeps===0` 的渲染帧由 WorldNavigation 保留上一 locomotion，并传 stepDistance=0；
 *   updateMotion 不会 reset 相位，只按上一有效状态保持当前步态帧。
 * - 只有 locomotion 为 idle/blocked 或显式 reset 才回到站立帧。
 * - 步态相位唯一来源是 stepDistance（逐子步实际路径长度之和）；转向只换列。
 * - interpolationAlpha 用于在“上一子步相位”和“当前子步相位”之间做同源插值。
 */
export interface CharacterMotionSample {
  readonly column: number;
  readonly deltaSeconds: number;
  readonly locomotion: CharacterLocomotionState;
  readonly stepDistance: number;
  readonly lastSubstepDistance?: number;
  readonly interpolationAlpha?: number;
  readonly reset?: boolean;
}

export class CharacterAnimationController {
  private moving = false;
  private walkCycles = 0;
  /** TASK-015H：上一有效子步后的相位（用于渲染插值）；updateMotion 维护。 */
  private previousWalkCycles = 0;
  private renderedWalkCycles = 0;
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

  /** Current rendered gait phase in cycles [0,1) including stable phase offset (diagnostics/tests). */
  public get phaseCycles(): number {
    return this.moving ? resolveWalkPoseAtCycle(this.spec, this.renderedWalkCycles).phaseCycles : 0;
  }

  public reset(): void {
    this.moving = false;
    this.walkCycles = 0;
    this.previousWalkCycles = 0;
    this.renderedWalkCycles = 0;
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
        phaseCycles: 0,
      };
    }
    this.moving = true;
    this.previousWalkCycles = this.walkCycles;
    this.walkCycles += distance / this.walkCycleDistancePx;
    this.renderedWalkCycles = this.walkCycles;
    const pose = resolveWalkPoseAtCycle(this.spec, this.walkCycles);
    const animated = this.spec.walkRows.length > 1;
    return {
      column: normalizedColumn,
      row: pose.row,
      frameIndex: pose.frameIndex,
      moving: true,
      animated,
      phaseCycles: pose.phaseCycles,
    };
  }

  /**
   * TASK-015H：运动结果驱动的更新（生产路径）。与旧 `update` 的区别：
   * - 只有显式 reset / dt<=0 / locomotion=idle/blocked 才 reset 相位；
   * - moving/braking 且 stepDistance=0（零子步渲染帧）保持上一有效步态帧，绝不闪回站立；
   * - 相位只按 stepDistance 累计，并用 interpolationAlpha 在前后相位间同源插值；
   * - 不读取渲染位置差，不维护第二套步态时钟。
   */
  public updateMotion(sample: CharacterMotionSample): CharacterPose {
    const normalizedColumn = (((Math.trunc(sample.column) % 8) + 8) % 8) as CharacterFacingColumn;
    const idle = (): CharacterPose => ({
      column: normalizedColumn,
      row: this.spec.idleRow,
      frameIndex: -1,
      moving: false,
      animated: false,
      phaseCycles: 0,
    });
    const dt = Number.isFinite(sample.deltaSeconds) ? sample.deltaSeconds : 0;
    if (sample.reset === true || dt <= 0 || sample.locomotion === "idle" || sample.locomotion === "blocked") {
      this.reset();
      return idle();
    }
    // moving / braking：只有实际子步位移才推进相位；0 子步帧不推进、不重置。
    const stepDistance = Number.isFinite(sample.stepDistance) ? Math.max(0, sample.stepDistance) : 0;
    if (stepDistance > 0) {
      // 同一帧执行多个物理子步时，前几个已经走完，只有最后一步参与渲染插值。
      const tail = sample.lastSubstepDistance ?? stepDistance;
      const interpolated = Number.isFinite(tail) ? Math.max(0, Math.min(stepDistance, tail)) : stepDistance;
      this.walkCycles += stepDistance / this.walkCycleDistancePx;
      this.previousWalkCycles = this.walkCycles - interpolated / this.walkCycleDistancePx;
      this.moving = true;
    } else if (!this.moving) {
      // 还没有任何有效位移（例如刚按下但本帧 0 子步）：保持 idle，不伪造行走。
      return idle();
    }
    const alpha = Number.isFinite(sample.interpolationAlpha)
      ? Math.max(0, Math.min(1, sample.interpolationAlpha as number))
      : 1;
    this.renderedWalkCycles = this.previousWalkCycles + (this.walkCycles - this.previousWalkCycles) * alpha;
    const pose = resolveWalkPoseAtCycle(this.spec, this.renderedWalkCycles);
    return {
      column: normalizedColumn,
      row: pose.row,
      frameIndex: pose.frameIndex,
      moving: true,
      animated: this.spec.walkRows.length > 1,
      phaseCycles: pose.phaseCycles,
    };
  }
}

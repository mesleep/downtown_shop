/**
 * TASK-009E / TASK-009H — presentation-only glide for customer nodes.
 *
 * The customer simulation updates logical positions in whole game minutes (64 world units per
 * 625ms tick in the production balance). The first implementation eased toward the latest point
 * with a 6/s exponential: it covered most of the 64px within ~0.3s and then paused, so every
 * tick looked like a dash/teleport. This version walks at the exact logical average speed
 * (64px / 0.625s = 102.4px/s), i.e. a constant-velocity glide across the whole minute. The
 * visible delta still drives the walk cycle; spawn/scene-reload teleports (>140px) snap.
 * Pure math: no clocks/random/gameplay state; never writes simulation data.
 */
/** Matches PRODUCTION_GAME_CONFIG balance: 64px logical step per 625ms real minute. */
export const CUSTOMER_VISUAL_WALK_SPEED_PX_PER_SECOND = 102.4;
export const CUSTOMER_VISUAL_SNAP_DISTANCE_PX = 140;
export const CUSTOMER_VISUAL_MOVE_EPSILON_PX = 0.02;
export const CUSTOMER_VISUAL_MAX_STEP_SECONDS = 0.1;

export interface CustomerVisualPoint {
  readonly x: number;
  readonly y: number;
}

export interface CustomerVisualStep {
  readonly x: number;
  readonly y: number;
  readonly dx: number;
  readonly dy: number;
  readonly distance: number;
  readonly snapped: boolean;
}

export class CustomerVisualGlide {
  private currentX: number;
  private currentY: number;

  public constructor(initialX: number, initialY: number) {
    this.currentX = initialX;
    this.currentY = initialY;
  }

  public get point(): CustomerVisualPoint {
    return { x: this.currentX, y: this.currentY };
  }

  public snapTo(x: number, y: number): void {
    this.currentX = x;
    this.currentY = y;
  }

  /**
   * Move the visible node toward target.
   * @param deltaSeconds real frame delta; 0 / invalid freezes in place (paused/initial frame)
   * @param maxStepSeconds clamp so a background stall never produces a catch-up burst
   */
  public stepTo(targetX: number, targetY: number, deltaSeconds: number, maxStepSeconds = CUSTOMER_VISUAL_MAX_STEP_SECONDS): CustomerVisualStep {
    const beforeX = this.currentX;
    const beforeY = this.currentY;
    const jump = Math.hypot(targetX - this.currentX, targetY - this.currentY);
    let snapped = false;
    if (!Number.isFinite(targetX) || !Number.isFinite(targetY)) {
      return { x: beforeX, y: beforeY, dx: 0, dy: 0, distance: 0, snapped: false };
    }
    if (jump > CUSTOMER_VISUAL_SNAP_DISTANCE_PX) {
      // Teleport / spawn / scene reload: snap exactly, never animate a fake walk across the map.
      this.currentX = targetX; this.currentY = targetY; snapped = true;
    } else if (Number.isFinite(deltaSeconds) && deltaSeconds > 0 && jump > CUSTOMER_VISUAL_MOVE_EPSILON_PX) {
      const clamp = Number.isFinite(maxStepSeconds) && maxStepSeconds > 0 ? maxStepSeconds : CUSTOMER_VISUAL_MAX_STEP_SECONDS;
      const dt = Math.min(deltaSeconds, clamp);
      // 匀速：每个渲染帧都走“逻辑平均速度 × 真实帧时长”，整个 625ms tick 连续前进，
      // 不再先快后慢地冲刺；到达目标后立即停稳（下一 tick 到来再继续）。
      const stride = CUSTOMER_VISUAL_WALK_SPEED_PX_PER_SECOND * dt;
      if (stride >= jump) {
        this.currentX = targetX;
        this.currentY = targetY;
      } else {
        const ratio = stride / jump;
        this.currentX += (targetX - this.currentX) * ratio;
        this.currentY += (targetY - this.currentY) * ratio;
      }
    }
    const dx = this.currentX - beforeX;
    const dy = this.currentY - beforeY;
    return { x: this.currentX, y: this.currentY, dx, dy, distance: Math.hypot(dx, dy), snapped };
  }
}

/**
 * TASK-009E — presentation-only glide for customer nodes.
 *
 * The customer simulation updates logical positions in whole game minutes (64 world units/tick).
 * To make the visible walk match actual pixel displacement, the view eases toward the latest
 * logical position with an exponential response and reports the visible delta. This class reads
 * no clocks/random/gameplay state and never writes simulation data; it is pure math and unit-testable.
 */
export const CUSTOMER_VISUAL_RESPONSE_PER_SECOND = 6;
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
    } else if (Number.isFinite(deltaSeconds) && deltaSeconds > 0) {
      const clamp = Number.isFinite(maxStepSeconds) && maxStepSeconds > 0 ? maxStepSeconds : CUSTOMER_VISUAL_MAX_STEP_SECONDS;
      const dt = Math.min(deltaSeconds, clamp);
      const alpha = 1 - Math.exp(-CUSTOMER_VISUAL_RESPONSE_PER_SECOND * dt);
      this.currentX += (targetX - this.currentX) * alpha;
      this.currentY += (targetY - this.currentY) * alpha;
      if (Math.abs(targetX - this.currentX) < 0.01) this.currentX = targetX;
      if (Math.abs(targetY - this.currentY) < 0.01) this.currentY = targetY;
    }
    const dx = this.currentX - beforeX;
    const dy = this.currentY - beforeY;
    return { x: this.currentX, y: this.currentY, dx, dy, distance: Math.hypot(dx, dy), snapped };
  }
}

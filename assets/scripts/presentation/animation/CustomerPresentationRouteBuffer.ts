/**
 * TASK-009J — presentation-only continuous route follower for store customers.
 *
 * Problem observed in H5 (2026-12-24): logical customer positions update once per 625ms
 * game-minute tick (64px budget), while the old glide chased only the latest logical point.
 * On corners/short segments the glide reached the current waypoint early and then had to
 * wait for the next tick for a new target → ~83ms of dead stop (even though the logical
 * journey already contained the remaining route).
 *
 * This buffer consumes the **remaining route waypoints** from the domain journey at the
 * logical average speed (102.4px/s), continuing through corners without waiting for the
 * next tick. It never changes domain state, tick order, collisions, orders or RNG.
 *
 * Invariants:
 *  - real dt drives distance; paused/zero/invalid dt freezes in place;
 *  - only spawn/scene reload/teleport (>140px logical mismatch) snaps;
 *  - mismatch above a lower threshold uses a bounded catch-up speed, never a hard jump;
 *  - when a journey ends the customer settles exactly on the logical endpoint and idles;
 *  - a new journey/status path rebuilds the waypoint queue deterministically.
 *
 * Pure math, no clocks/random/gameplay imports, never serialized.
 */
/** Matches PRODUCTION_GAME_CONFIG balance: 64 logical px per 625ms minute = 102.4px/s. */
export const CUSTOMER_ROUTE_WALK_SPEED_PX_PER_SECOND = 102.4;
export const CUSTOMER_ROUTE_SNAP_DISTANCE_PX = 140;
/** Normal presentation look-ahead is < one logical step (~64px); beyond this the buffer is behind. */
export const CUSTOMER_ROUTE_CATCH_UP_THRESHOLD_PX = 72;
export const CUSTOMER_ROUTE_CATCH_UP_SPEED_MULTIPLIER = 1.35;
export const CUSTOMER_ROUTE_MAX_STEP_SECONDS = 0.1;
export const CUSTOMER_ROUTE_MOVE_EPSILON_PX = 0.02;

export interface CustomerRouteBufferPoint {
  readonly id: string;
  readonly x: number;
  readonly y: number;
}

export interface CustomerPresentationRouteInput {
  readonly routePoints: readonly CustomerRouteBufferPoint[];
  readonly journey: {
    readonly path: readonly string[];
    readonly targetIndex: number;
  };
  /** Status is part of the journey identity so a new phase never reuses an old queue. */
  readonly status: string;
  readonly logical: { readonly x: number; readonly y: number };
  readonly deltaSeconds: number;
}

export interface CustomerRouteBufferStep {
  readonly x: number;
  readonly y: number;
  readonly dx: number;
  readonly dy: number;
  readonly distance: number;
  readonly travel: number;
  readonly headingX: number;
  readonly headingY: number;
  readonly snapped: boolean;
  readonly catchUp: boolean;
  readonly targetX: number | null;
  readonly targetY: number | null;
  /** Number of route waypoints still queued after this frame (diagnostics/tests). */
  readonly queuedWaypoints: number;
}

export interface CustomerRouteBufferOptions {
  readonly speedPxPerSecond?: number;
  readonly snapDistancePx?: number;
  readonly catchUpThresholdPx?: number;
  readonly catchUpMultiplier?: number;
  readonly maxStepSeconds?: number;
}

function finitePositive(value: number | undefined, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : fallback;
}

function isFinitePoint(x: number, y: number): boolean {
  return Number.isFinite(x) && Number.isFinite(y);
}

export class CustomerPresentationRouteBuffer {
  private currentX: number;
  private currentY: number;
  private queue: CustomerRouteBufferPoint[] = [];
  private journeyKey: string | null = null;
  /** TASK-011C：动态路线可达千级航点，缓存同一 routePoints 引用 → Map，避免每帧逐顾客重建。 */
  private routePointsRef: readonly CustomerRouteBufferPoint[] | null = null;
  private routePointsById: Map<string, CustomerRouteBufferPoint> = new Map();
  private readonly speed: number;
  private readonly snapDistance: number;
  private readonly catchUpThreshold: number;
  private readonly catchUpMultiplier: number;
  private readonly maxStepSeconds: number;

  public constructor(initialX: number, initialY: number, options: CustomerRouteBufferOptions = {}) {
    this.currentX = Number.isFinite(initialX) ? initialX : 0;
    this.currentY = Number.isFinite(initialY) ? initialY : 0;
    this.speed = finitePositive(options.speedPxPerSecond, CUSTOMER_ROUTE_WALK_SPEED_PX_PER_SECOND);
    this.snapDistance = finitePositive(options.snapDistancePx, CUSTOMER_ROUTE_SNAP_DISTANCE_PX);
    this.catchUpThreshold = finitePositive(options.catchUpThresholdPx, CUSTOMER_ROUTE_CATCH_UP_THRESHOLD_PX);
    this.catchUpMultiplier = finitePositive(options.catchUpMultiplier, CUSTOMER_ROUTE_CATCH_UP_SPEED_MULTIPLIER);
    this.maxStepSeconds = finitePositive(options.maxStepSeconds, CUSTOMER_ROUTE_MAX_STEP_SECONDS);
  }

  public get point(): { x: number; y: number } {
    return { x: this.currentX, y: this.currentY };
  }

  public get pendingWaypoints(): readonly CustomerRouteBufferPoint[] {
    return this.queue;
  }

  /** Hard presentation reset (scene reload / explicit spawn); does not touch logical state. */
  public resetTo(x: number, y: number): void {
    this.currentX = x;
    this.currentY = y;
    this.queue = [];
    this.journeyKey = null;
  }

  private rebuildQueue(input: CustomerPresentationRouteInput, pointsById: ReadonlyMap<string, CustomerRouteBufferPoint>): void {
    const path = input.journey.path;
    const rawIndex = Number.isFinite(input.journey.targetIndex) ? Math.trunc(input.journey.targetIndex) : 0;
    const index = Math.max(0, Math.min(path.length - 1, rawIndex));
    const desired: CustomerRouteBufferPoint[] = [];
    for (let i = index + 1; i < path.length; i += 1) {
      const point = pointsById.get(path[i]!);
      if (point !== undefined) desired.push(point);
    }
    // A new journey starts at the logical point; drop any leading waypoint the visible node
    // has already reached so a corner hand-off does not draw a tiny backward hop.
    while (desired.length > 0) {
      const first = desired[0]!;
      if (Math.hypot(first.x - this.currentX, first.y - this.currentY) <= CUSTOMER_ROUTE_MOVE_EPSILON_PX) desired.shift();
      else break;
    }
    this.queue = desired;
  }

  /**
   * Advance the visible customer by real dt along its remaining journey route.
   * Logical input is read-only and used only for journey identity / endpoint reconciliation.
   */
  public sync(input: CustomerPresentationRouteInput): CustomerRouteBufferStep {
    const beforeX = this.currentX;
    const beforeY = this.currentY;
    const logical = input.logical;
    if (!isFinitePoint(logical.x, logical.y)) {
      return this.result(beforeX, beforeY, false, false);
    }
    if (!isFinitePoint(this.currentX, this.currentY)) {
      this.resetTo(logical.x, logical.y);
      return this.result(logical.x, logical.y, true, false);
    }
    if (this.routePointsRef !== input.routePoints) {
      this.routePointsRef = input.routePoints;
      this.routePointsById = new Map();
      for (const point of input.routePoints) this.routePointsById.set(point.id, point);
    }
    const pointsById = this.routePointsById;

    const snapJump = Math.hypot(logical.x - this.currentX, logical.y - this.currentY);
    if (snapJump > this.snapDistance) {
      // Spawn after reload / scene switch / large teleport only: snap and reset gait.
      this.currentX = logical.x;
      this.currentY = logical.y;
      this.queue = [];
      this.journeyKey = `${input.status}|${input.journey.path.join(">")}`;
      this.rebuildQueue(input, pointsById);
      return this.result(beforeX, beforeY, true, false);
    }

    const key = `${input.status}|${input.journey.path.join(">")}`;
    if (key !== this.journeyKey) {
      this.journeyKey = key;
      this.rebuildQueue(input, pointsById);
    }
    // NOTE: an exhausted queue on the same journey must NOT be rebuilt or chased toward the
    // logical point: the visible customer is legitimately ahead of the 625ms logical tick and
    // waits at the endpoint for the domain to catch up / hand over a new journey.

    const rawDt = input.deltaSeconds;
    const dt = Number.isFinite(rawDt) && rawDt > 0 ? Math.min(rawDt, this.maxStepSeconds) : 0;
    if (dt <= 0) return this.result(beforeX, beforeY, false, false);

    const mismatch = Math.hypot(logical.x - this.currentX, logical.y - this.currentY);
    const catchUp = mismatch > this.catchUpThreshold;
    let remaining = this.speed * dt * (catchUp ? this.catchUpMultiplier : 1);
    let travel = 0, headingX = 0, headingY = 0;
    while (remaining > 1e-9 && this.queue.length > 0) {
      const target = this.queue[0]!;
      const dx = target.x - this.currentX;
      const dy = target.y - this.currentY;
      const distance = Math.hypot(dx, dy);
      if (distance <= 1e-9) {
        this.queue.shift();
        continue;
      }
      travel += Math.min(remaining, distance);
      headingX = dx / distance; headingY = dy / distance;
      if (remaining + 1e-9 >= distance) {
        this.currentX = target.x;
        this.currentY = target.y;
        remaining -= distance;
        this.queue.shift();
      } else {
        const ratio = remaining / distance;
        this.currentX += dx * ratio;
        this.currentY += dy * ratio;
        remaining = 0;
      }
    }

    return this.result(beforeX, beforeY, false, catchUp, travel, headingX, headingY);
  }

  private result(beforeX: number, beforeY: number, snapped: boolean, catchUp: boolean, travel = 0, headingX = 0, headingY = 0): CustomerRouteBufferStep {
    const dx = this.currentX - beforeX;
    const dy = this.currentY - beforeY;
    const next = this.queue[0] ?? null;
    return {
      x: this.currentX,
      y: this.currentY,
      dx,
      dy,
      distance: Math.hypot(dx, dy), travel, headingX, headingY,
      snapped,
      catchUp,
      targetX: next?.x ?? null,
      targetY: next?.y ?? null,
      queuedWaypoints: this.queue.length,
    };
  }
}

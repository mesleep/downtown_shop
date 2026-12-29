import { describe, expect, it } from "vitest";
import {
  CUSTOMER_ROUTE_CATCH_UP_THRESHOLD_PX,
  CUSTOMER_ROUTE_SNAP_DISTANCE_PX,
  CUSTOMER_ROUTE_WALK_SPEED_PX_PER_SECOND,
  CustomerPresentationRouteBuffer,
  type CustomerPresentationRouteInput,
  type CustomerRouteBufferPoint,
} from "../../../assets/scripts/presentation/animation/CustomerPresentationRouteBuffer";

// A(0,0) → B(64,0) → C(64,64) → D(128,64): one 90° corner at B, another at C.
const POINTS: readonly CustomerRouteBufferPoint[] = [
  { id: "a", x: 0, y: 0 },
  { id: "b", x: 64, y: 0 },
  { id: "c", x: 64, y: 64 },
  { id: "d", x: 128, y: 64 },
];
const PATH = ["a", "b", "c", "d"] as const;
const DT = 1 / 60;

function input(
  logical: { x: number; y: number },
  targetIndex: number,
  status = "walking_to_browse",
  path: readonly string[] = PATH,
  dt = DT,
): CustomerPresentationRouteInput {
  return {
    routePoints: POINTS,
    journey: { path, targetIndex },
    status,
    logical,
    deltaSeconds: dt,
  };
}

/** Mirrors domain tick samples: targetIndex + logical point advance once per 625ms (37.5 frames). */
function tickState(frame: number): { targetIndex: number; logical: { x: number; y: number } } {
  const seconds = frame * DT;
  if (seconds < 0.625 - 1e-9) return { targetIndex: 0, logical: { x: 0, y: 0 } };
  if (seconds < 1.25 - 1e-9) return { targetIndex: 1, logical: { x: 64, y: 0 } };
  if (seconds < 1.875 - 1e-9) return { targetIndex: 2, logical: { x: 64, y: 64 } };
  return { targetIndex: 3, logical: { x: 128, y: 64 } };
}

describe("TASK-009J 顾客连续路线缓冲（拐角不等待 625ms tick）", () => {
  it("直行→拐角 B→拐角 C→终点：每帧连续移动，拐角处无静止帧，速度≈102.4px/s", () => {
    const buffer = new CustomerPresentationRouteBuffer(0, 0);
    let prev = buffer.point;
    const steps: { t: number; x: number; y: number; distance: number; logicalX: number; targetIndex: number; queued: number }[] = [];
    let maxStep = 0;
    let cornerFramesMoving = 0;
    for (let frame = 0; frame < 120; frame += 1) {
      const tick = tickState(frame);
      const step = buffer.sync(input(tick.logical, tick.targetIndex));
      steps.push({ t: frame * DT, x: step.x, y: step.y, distance: step.distance, logicalX: tick.logical.x, targetIndex: tick.targetIndex, queued: step.queuedWaypoints });
      expect(step.snapped).toBe(false);
      maxStep = Math.max(maxStep, step.distance);
      prev = { x: step.x, y: step.y };
      // Before reaching D (~1.875s = frame 112.5) every single frame must keep moving.
      if (frame < 112) expect(step.distance).toBeGreaterThan(0.8);
      // Around the first corner (t≈0.625s) and second (t≈1.25s) the buffer must keep moving.
      if ((frame * DT > 0.60 && frame * DT < 0.66) || (frame * DT > 1.22 && frame * DT < 1.29)) cornerFramesMoving += 1;
    }
    // 120 frames ≈ 2.0s: by now all remaining waypoints consumed and node at D, never beyond.
    expect(prev.x).toBeCloseTo(128, 6);
    expect(prev.y).toBeCloseTo(64, 6);
    // Continuous progress: every frame before endpoint moved; 102.4px/s × 1/60 = 1.7067px.
    expect(maxStep).toBeLessThanOrEqual(1.71);
    const movingFrames = steps.filter((s) => s.distance > 0.02).length;
    expect(movingFrames).toBeGreaterThan(100);
    expect(cornerFramesMoving).toBeGreaterThan(0);
    const routeDistance = 64 + 64 + 64;
    const totalDistance = steps.reduce((sum, s) => sum + s.distance, 0);
    // Path length and per-frame net displacement differ only by the tiny corner cut within one frame.
    expect(totalDistance).toBeGreaterThan(routeDistance - 2);
    expect(totalDistance).toBeLessThanOrEqual(routeDistance + 1e-6);
    // At t≈0.75s the logical position is still B (64,0) while the presenter has moved up past B,
    // proving corners do not wait for the next domain tick.
    const corner = steps.find((s) => s.t > 0.75)!;
    expect(corner.logicalX).toBe(64);
    expect(corner.y).toBeGreaterThan(10);
    expect(corner.x).toBeCloseTo(64, 3);
  });

  it("逻辑在拐角停留更久时仍沿已预取路线前进，到终点后停稳且不回头追逻辑点", () => {
    const buffer = new CustomerPresentationRouteBuffer(0, 0);
    // Hold logical at B for many extra frames while path still has C,D.
    const b = { x: 64, y: 0 };
    let last = buffer.point;
    for (let i = 0; i < 120; i += 1) {
      const step = buffer.sync(input(b, 0));
      last = { x: step.x, y: step.y };
    }
    expect(last.x).toBeCloseTo(128, 5);
    expect(last.y).toBeCloseTo(64, 5);
    // Staying at endpoint: logical far behind at B must not pull the visible node backwards.
    for (let i = 0; i < 20; i += 1) {
      const step = buffer.sync(input(b, 0));
      expect(step.distance).toBe(0);
      expect(last).toEqual({ x: step.x, y: step.y });
    }
  });

  it("暂停/无效 dt 冻结原地并保留路线队列；大 dt 钳制到 0.1s 不补算后台", () => {
    const buffer = new CustomerPresentationRouteBuffer(0, 0);
    expect(buffer.sync(input({ x: 0, y: 0 }, 0, "walking_to_browse", PATH, 0)).distance).toBe(0);
    expect(buffer.sync(input({ x: 0, y: 0 }, 0, "walking_to_browse", PATH, Number.NaN)).distance).toBe(0);
    expect(buffer.sync(input({ x: 0, y: 0 }, 0, "walking_to_browse", PATH, -1)).distance).toBe(0);
    expect(buffer.point).toEqual({ x: 0, y: 0 });
    const big = buffer.sync(input({ x: 0, y: 0 }, 0, "walking_to_browse", PATH, 5));
    expect(big.distance).toBeCloseTo(CUSTOMER_ROUTE_WALK_SPEED_PX_PER_SECOND * 0.1, 4);
    expect(big.queuedWaypoints).toBeGreaterThan(0);
  });

  it("偏差大于 catch-up 阈值的落后帧会短时加速；>140px 传送才 snap 并重置队列", () => {
    const buffer = new CustomerPresentationRouteBuffer(0, 0);
    // First frame: logical at 0, prefetch queue; move one normal frame.
    const normal = buffer.sync(input({ x: 0, y: 0 }, 0));
    expect(normal.catchUp).toBe(false);
    expect(normal.distance).toBeCloseTo(CUSTOMER_ROUTE_WALK_SPEED_PX_PER_SECOND * DT, 5);
    // Logical jumps far ahead > threshold but still < snap: catch-up frame must be faster, not snapped.
    const farAhead = { x: CUSTOMER_ROUTE_CATCH_UP_THRESHOLD_PX + 20, y: 0 };
    const catchUp = buffer.sync(input(farAhead, 0));
    expect(catchUp.snapped).toBe(false);
    expect(catchUp.catchUp).toBe(true);
    expect(catchUp.distance).toBeGreaterThan(normal.distance * 1.2);
    expect(catchUp.distance).toBeLessThanOrEqual(CUSTOMER_ROUTE_WALK_SPEED_PX_PER_SECOND * 1.35 * DT + 1e-6);
    // Teleport beyond snap threshold: snaps exactly to logical, resets queue, flagged snapped.
    const far = { x: 400, y: 300 };
    const trip = buffer.sync(input(far, 0));
    expect(trip.snapped).toBe(true);
    expect(CUSTOMER_ROUTE_SNAP_DISTANCE_PX).toBe(140);
    expect(buffer.point).toEqual(far);
  });

  it("新行程/新状态会重建队列，旧队列不会拖着顾客走；同一输入确定性一致", () => {
    const buffer = new CustomerPresentationRouteBuffer(0, 0);
    for (let i = 0; i < 60; i += 1) buffer.sync(input({ x: 0, y: 0 }, 0));
    const before = buffer.point;
    expect(before.y).toBeGreaterThan(5);
    // New journey starting where logical is: D → E.
    const route2 = [...POINTS, { id: "e", x: 128, y: 128 }];
    const step = buffer.sync({
      routePoints: route2,
      journey: { path: ["d", "e"], targetIndex: 0 },
      status: "leaving",
      logical: { x: 128, y: 64 },
      deltaSeconds: DT,
    });
    // Jump from current corner to D is ~72px < 140 → catch-up movement toward E, not a snap.
    expect(step.snapped).toBe(false);
    expect(step.distance).toBeGreaterThan(0);
    // Determinism: replay the same inputs yields identical visible positions.
    const run = (): { x: number; y: number } => {
      const b = new CustomerPresentationRouteBuffer(0, 0);
      for (let i = 0; i < 80; i += 1) {
        const tick = tickState(i);
        b.sync(input(tick.logical, tick.targetIndex));
      }
      return b.point;
    };
    expect(run()).toEqual(run());
  });
});

it("TASK-021 跨角按折线路程计步，方向取末段，瞬移不走步", () => {
  const buffer = new CustomerPresentationRouteBuffer(0, 0);
  let crossed = false;
  for (let i = 0; i < 55; i++) {
    const state = tickState(i);
    const s = buffer.sync(input(state.logical, state.targetIndex));
    if (s.dx > 0 && s.dy > 0) {
      crossed = true;
      expect(s.travel).toBeCloseTo(s.dx + s.dy);
      expect([s.headingX, s.headingY]).toEqual([0, 1]);
    }
  }
  expect(crossed).toBe(true);
  expect(buffer.sync(input({ x: 900, y: 900 }, 0))).toMatchObject({snapped: true, travel: 0, headingX: 0, headingY: 0});
});

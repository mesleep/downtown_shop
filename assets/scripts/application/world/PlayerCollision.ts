/**
 * TASK-015A — 主角 swept AABB 连续碰撞与沿墙滑动（纯 TS，无 cc/DOM/时钟/随机）。
 *
 * 将障碍矩形按玩家脚底 footprint 扩张成“玩家中心点不可进入区”，对子步位移做 slab sweep：
 * 找本次位移最早接触时间 t，移动到接触点，移除速度/剩余位移中的法线分量，保留切线分量并继续检测；
 * 单子步最多 maxCollisionSlides 次。不再固定先 X 后 Y，因此四个方向撞角/贴墙对称。
 * 保留现有玩家 collision halfWidth/halfHeight，不靠缩小碰撞箱掩盖问题。
 */
import type { RegionDefinition } from "../../domain/world/RegionDefinition";
import type { WorldPosition } from "../../domain/world/WorldPosition";
import { DEFAULT_PLAYER_MOTION_TUNING } from "./PlayerMotionTuning";

export interface PlayerCollisionResult {
  readonly position: WorldPosition;
  /** 本子步实际位移（净位移）。 */
  readonly movedX: number;
  readonly movedY: number;
  /** 本子步净位移长度（用于位移/诊断）。 */
  readonly movedDistance: number;
  /** TASK-015H：本子步实际走过的路径长度（含沿墙滑动各段之和；用于步态相位累计）。 */
  readonly pathLength: number;
  readonly blocked: boolean;
  /** 法线累积方向：外法线分量为 ±1；无碰撞为 {x:0,y:0}。 */
  readonly collisionNormal: WorldPosition;
  /** 移除法线分量后的速度（保留切线分量，不重新归一化）。 */
  readonly velocity: WorldPosition;
}

interface RectExpansion {
  readonly left: number; readonly right: number; readonly bottom: number; readonly top: number;
}

interface EarliestHit {
  t: number;
  normalX: number;
  normalY: number;
}

function compareIds(a: { readonly id: string }, b: { readonly id: string }): number {
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** 对单个扩张 AABB 做射线/线段 sweep；返回进入区间的 t 与法线；无碰撞 undefined。 */
function sweepExpandedRect(
  x: number, y: number, dx: number, dy: number, rect: RectExpansion, epsilon: number,
): EarliestHit | undefined {
  let txEnter = -Infinity;
  let txExit = Infinity;
  if (dx === 0) {
    if (x <= rect.left + epsilon || x >= rect.right - epsilon) return undefined;
  } else {
    let t1 = (rect.left - x) / dx;
    let t2 = (rect.right - x) / dx;
    if (t1 > t2) { const swap = t1; t1 = t2; t2 = swap; }
    txEnter = t1; txExit = t2;
  }
  let tyEnter = -Infinity;
  let tyExit = Infinity;
  if (dy === 0) {
    if (y <= rect.bottom + epsilon || y >= rect.top - epsilon) return undefined;
  } else {
    let t1 = (rect.bottom - y) / dy;
    let t2 = (rect.top - y) / dy;
    if (t1 > t2) { const swap = t1; t1 = t2; t2 = swap; }
    tyEnter = t1; tyExit = t2;
  }
  const tEnter = Math.max(txEnter, tyEnter);
  const tExit = Math.min(txExit, tyExit);
  if (tEnter > tExit + 1e-12) return undefined;
  if (tExit < 0 || tEnter > 1) return undefined;
  if (tEnter < -1e-9) {
    // 起点已在扩张障碍内部（不应由可行走位置进入）：只能沿法线退让，不允许更深。
    return undefined;
  }
  const t = Math.max(0, tEnter);
  let normalX = 0;
  let normalY = 0;
  if (txEnter >= -1e-9 && Math.abs(txEnter - tEnter) <= 1e-9) normalX = dx > 0 ? -1 : dx < 0 ? 1 : 0;
  if (tyEnter >= -1e-9 && Math.abs(tyEnter - tEnter) <= 1e-9) normalY = dy > 0 ? -1 : dy < 0 ? 1 : 0;
  if (normalX === 0 && normalY === 0) return undefined;
  return { t, normalX, normalY };
}

/**
 * 对一次子步位移做 swept AABB 碰撞 + 滑动。区域/位置/速度纯输入，返回新位置与新速度。
 * 世界边界也以内法线处理（越界位移被裁掉，不穿出地图）。
 */
export function sweepPlayerMovement(
  region: RegionDefinition,
  position: WorldPosition,
  velocity: WorldPosition,
  deltaSeconds: number,
  options: {
    readonly maxSlides?: number;
    readonly epsilonPx?: number;
    /** TASK-028: ground sweep, but optionally measure each actual segment in control units. */
    readonly pathMetric?: (dx: number, dy: number) => number;
  } = {},
): PlayerCollisionResult {
  const maxSlides = options.maxSlides ?? DEFAULT_PLAYER_MOTION_TUNING.maxCollisionSlides;
  const epsilon = options.epsilonPx ?? DEFAULT_PLAYER_MOTION_TUNING.collisionEpsilonPx;
  const pathLengthFor = options.pathMetric ?? Math.hypot;
  const { halfWidth, halfHeight } = region.collision;
  const width = region.gridWidth * region.tileSize;
  const height = region.gridHeight * region.tileSize;
  const startX = position.x;
  const startY = position.y;
  let x = startX;
  let y = startY;
  let dx = velocity.x * deltaSeconds;
  let dy = velocity.y * deltaSeconds;
  let vx = velocity.x;
  let vy = velocity.y;
  if (![dx, dy, vx, vy].every((n) => Number.isFinite(n))) {
    return { position: { x: startX, y: startY }, movedX: 0, movedY: 0, movedDistance: 0, pathLength: 0, blocked: false, collisionNormal: { x: 0, y: 0 }, velocity: { x: 0, y: 0 } };
  }
  let anyBlocked = false;
  let normalSumX = 0;
  let normalSumY = 0;
  let pathLength = 0;
  const obstacles = region.obstacles.slice().sort(compareIds);
  const expanded: RectExpansion[] = obstacles.map((o) => ({
    left: o.x - halfWidth, right: o.x + o.width + halfWidth,
    bottom: o.y - halfHeight, top: o.y + o.height + halfHeight,
  }));
  for (let slide = 0; slide < Math.max(1, maxSlides); slide += 1) {
    if (Math.abs(dx) <= 1e-12 && Math.abs(dy) <= 1e-12) break;
    const candidates: EarliestHit[] = [];
    // 世界边界（向内法线）
    if (dx > 0) candidates.push({ t: (width - halfWidth - x) / dx, normalX: -1, normalY: 0 });
    if (dx < 0) candidates.push({ t: (halfWidth - x) / dx, normalX: 1, normalY: 0 });
    if (dy > 0) candidates.push({ t: (height - halfHeight - y) / dy, normalX: 0, normalY: -1 });
    if (dy < 0) candidates.push({ t: (halfHeight - y) / dy, normalX: 0, normalY: 1 });
    for (const rect of expanded) {
      const hit = sweepExpandedRect(x, y, dx, dy, rect, epsilon);
      if (hit !== undefined) candidates.push(hit);
    }
    let best: EarliestHit | null = null;
    for (const hit of candidates) {
      if (hit.t < -1e-9 || hit.t > 1 + 1e-9) continue;
      if (best === null || hit.t < best.t - 1e-9) { best = { ...hit }; continue; }
      if (Math.abs(hit.t - best.t) <= 1e-9) {
        if (hit.normalX !== 0) best.normalX = hit.normalX;
        if (hit.normalY !== 0) best.normalY = hit.normalY;
      }
    }
    if (best === null) {
      x += dx; y += dy;
      pathLength += pathLengthFor(dx, dy);
      break;
    }
    const t = Math.max(0, Math.min(1, best.t));
    const slideX = dx * t;
    const slideY = dy * t;
    x += slideX;
    y += slideY;
    pathLength += pathLengthFor(slideX, slideY);
    anyBlocked = true;
    normalSumX += best.normalX;
    normalSumY += best.normalY;
    dx *= (1 - t);
    dy *= (1 - t);
    const incomingSpeed = options.pathMetric === undefined ? 0 : pathLengthFor(vx, vy);
    if (best.normalX !== 0) { dx = 0; vx = 0; }
    if (best.normalY !== 0) { dy = 0; vy = 0; }
    // A non-orthogonal display metric may amplify the remaining physical tangent after removing
    // a ground axis. Cap only that tangent; never add velocity or change collision geometry.
    if (options.pathMetric !== undefined) {
      const tangentSpeed = pathLengthFor(vx, vy);
      if (tangentSpeed > incomingSpeed && tangentSpeed > 0) {
        const scale = incomingSpeed / tangentSpeed;
        dx *= scale; dy *= scale; vx *= scale; vy *= scale;
      }
    }
    if (best.normalX !== 0 && best.normalY !== 0) break;
  }
  const movedX = x - startX;
  const movedY = y - startY;
  return {
    position: { x, y },
    movedX, movedY,
    movedDistance: Math.hypot(movedX, movedY),
    pathLength,
    blocked: anyBlocked,
    collisionNormal: { x: Math.sign(normalSumX), y: Math.sign(normalSumY) },
    velocity: { x: vx, y: vy },
  };
}

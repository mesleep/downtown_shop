import type { WorldPosition } from "../world/WorldPosition";
import { findCustomerRoutePath, type CustomerRouteDefinition } from "./CustomerRoutes";

/** TUNING：顾客按统一游戏分钟移动，单位与玩家现实秒速度不同。 */
export const CUSTOMER_MOVE_UNITS_PER_GAME_MINUTE = 64;

export interface CustomerJourneyState {
  readonly path: readonly string[];
  /** 当前沿 path 正前往的下一点索引；等于最后索引即到达。 */
  readonly targetIndex: number;
  /** 当前段已走比例 [0,1)；到达终点时为0。 */
  readonly segmentProgress: number;
}
function distance(a: WorldPosition, b: WorldPosition): number { return Math.hypot(b.x - a.x, b.y - a.y); }
function fail(detail: string): never { throw new Error(`INVALID_CUSTOMER_JOURNEY:${detail}`); }

/** 在配置路线上创建新行程；起终点相同则立即到达。 */
export function createCustomerJourney(route: CustomerRouteDefinition, fromPointId: string, toPointId: string): CustomerJourneyState {
  const path = findCustomerRoutePath(route, fromPointId, toPointId);
  if (path === null || path.length === 0) fail("noPath");
  return Object.freeze({ path: Object.freeze([...path]), targetIndex: 0, segmentProgress: 0 });
}

/** 根据点进度返回精确逻辑坐标；不修改状态。 */
export function sampleJourneyPosition(route: CustomerRouteDefinition, journey: CustomerJourneyState): WorldPosition {
  const byId = new Map(route.points.map((p) => [p.id, p.position]));
  if (journey.path.length === 0) fail("emptyPath");
  const currentIndex = journey.targetIndex;
  const current = byId.get(journey.path[currentIndex]!);
  if (current === undefined) fail("unknownPoint");
  if (currentIndex >= journey.path.length - 1) return { ...current };
  const next = byId.get(journey.path[currentIndex + 1]!);
  if (next === undefined) fail("unknownPoint");
  return {
    x: current.x + (next.x - current.x) * journey.segmentProgress,
    y: current.y + (next.y - current.y) * journey.segmentProgress,
  };
}

export function isJourneyArrived(journey: CustomerJourneyState): boolean {
  return journey.targetIndex >= journey.path.length - 1;
}

/**
 * 推进整数或小数游戏分钟（内部按剩余距离逐段消费），结果仅取决于总推进量，
 * 因此一次推进与分段推进坐标、到达状态一致；不消费随机数。
 */
export function advanceCustomerJourney(route: CustomerRouteDefinition, journey: CustomerJourneyState, gameMinutes: number): CustomerJourneyState {
  if (!Number.isFinite(gameMinutes) || gameMinutes < 0) fail("delta");
  let targetIndex = journey.targetIndex;
  let progress = journey.segmentProgress;
  let remaining = gameMinutes * CUSTOMER_MOVE_UNITS_PER_GAME_MINUTE;
  const byId = new Map(route.points.map((p) => [p.id, p.position]));
  while (remaining > 1e-9 && targetIndex < journey.path.length - 1) {
    const a = byId.get(journey.path[targetIndex]!); const b = byId.get(journey.path[targetIndex + 1]!);
    if (a === undefined || b === undefined) fail("unknownPoint");
    const segment = distance(a, b);
    if (segment <= 1e-9) { targetIndex += 1; progress = 0; continue; }
    const left = segment * (1 - progress);
    if (remaining + 1e-9 >= left) {
      remaining -= left; targetIndex += 1; progress = 0;
    } else {
      progress += remaining / segment; remaining = 0;
      if (progress > 1) progress = 1;
    }
  }
  if (targetIndex >= journey.path.length - 1) return Object.freeze({ path: journey.path, targetIndex: journey.path.length - 1, segmentProgress: 0 });
  return Object.freeze({ path: journey.path, targetIndex, segmentProgress: progress });
}

/** 剩余未走距离（世界单位），用于确定到达分钟及有限等待判断。 */
export function remainingJourneyDistance(route: CustomerRouteDefinition, journey: CustomerJourneyState): number {
  const byId = new Map(route.points.map((p) => [p.id, p.position]));
  let total = 0;
  for (let i = journey.targetIndex; i < journey.path.length - 1; i += 1) {
    const a = byId.get(journey.path[i]!); const b = byId.get(journey.path[i + 1]!);
    if (a === undefined || b === undefined) fail("unknownPoint");
    total += distance(a, b) * (i === journey.targetIndex ? 1 - journey.segmentProgress : 1);
  }
  return total;
}

/** 严格校验来自快照/协调层的行程，不接受跳点、断边、障碍路径外点或非法进度。 */
export function validateCustomerJourney(route: CustomerRouteDefinition, raw: unknown): CustomerJourneyState {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) fail("root");
  const value = raw as Record<string, unknown>;
  if (!Array.isArray(value.path) || value.path.length === 0 || !value.path.every((x) => typeof x === "string")) fail("path");
  const path = value.path as string[];
  const pointIds = new Set(route.points.map((p) => p.id));
  if (path.some((id) => !pointIds.has(id))) fail("unknownPoint");
  const edgeSet = new Set(route.edges.flatMap((e) => [`${e.fromId}|${e.toId}`, `${e.toId}|${e.fromId}`]));
  for (let i = 0; i < path.length - 1; i += 1) if (!edgeSet.has(`${path[i]}|${path[i + 1]}`)) fail("disconnectedPath");
  if (!Number.isSafeInteger(value.targetIndex) || (value.targetIndex as number) < 0 || (value.targetIndex as number) >= path.length) fail("targetIndex");
  if (!Number.isFinite(value.segmentProgress) || (value.segmentProgress as number) < 0 || (value.segmentProgress as number) >= 1) fail("progress");
  if ((value.targetIndex as number) === path.length - 1 && value.segmentProgress !== 0) fail("arrivedProgress");
  return Object.freeze({ path: Object.freeze([...path]), targetIndex: value.targetIndex as number, segmentProgress: value.segmentProgress as number });
}

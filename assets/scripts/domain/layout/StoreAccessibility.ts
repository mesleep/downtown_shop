import { closedStoreAreas } from "./StoreLayoutRules";
/**
 * TASK-011C — 商店布局可达性校验（纯 TS；不 import cc / DOM / Node API，不读时间、不取随机）。
 *
 * 目标：装修确认门（confirm）在布局进入存档/生效前，确定性回答：
 * - 入口（含进店走廊、固定入口交互点、进店出生点）没有被堵住；
 * - 出口（exitPoint 与入口不同时）仍可到达；
 * - 所有可售货架仍在、每个货架交互点未被占用/贴住障碍（>=8px），且存在可达的 64px 通道站位；
 * - 库存区、收银台可到达，收银台附近有 >=queueCapacity 个可达候位点（并给出分散、稳定排序的队列格）；
 * - 门前净空（exterior.doorClearance）没有被前坪模块占用。
 *
 * 几何模型：
 * - 室内世界 960×704，16px 网格 → 60×44 格；格 (gx,gy) 中心 (gx*16+8, gy*16+8)。
 * - 障碍 rect：fixedRegions 中 kind !== "entrance" 的全部固定区域 + snapshot 中 area === "interior"
 *   的全部模块占地（getStoreModuleRect；按实例 id 升序处理，保证与快照插入顺序无关）。
 *   入口 rect 本身不阻挡（它是门洞）；室外模块不参与室内导航（仅门前净空检查使用 shop_frontage）。
 * - 通道净宽 >= 64px：格中心到每个障碍 rect 的欧氏最小距离 >= 32px 才可通行（0 = 在 rect 内）。
 * - 顾客路径/交互点精度 >= 8px：点或线段到障碍 rect 的最小欧氏距离 >= 8px。
 *
 * 确定性：
 * - 网格按 gy→gx 扫描；候选格排序统一为 (距离², gy, gx)；BFS 邻格顺序固定为东、西、北、南。
 * - 字符串比较使用 UTF-16 码元（< / >），不使用 localeCompare；无随机、无时间、无全局可变状态。
 * - 相同 snapshot/definition/options 多次调用返回深度相等的报告；实例数组顺序不影响结果。
 *
 * 复核门（Q4 增补）：进店走廊/出生点 (480,64) (480,104) (480,128) (480,150) 都必须：
 * - 位于室内世界内；且到每个障碍 rect 的距离 >= 14px（点或 rect 内均视为被占用）。
 * 任一失败 → ACCESS_ENTRANCE_BLOCKED（“入口或进店出生点被占用”）。这样把货架/装饰移到入口通道或
 * 进店出生点上方时，即使不压固定 entrance rect，确认也会被拒绝。
 *
 * 出口约定（超额服务台）：错误码/消息文本由 TASK-011C 合同固定，测试按精确前缀断言。
 */

import {
  findStoreModuleCatalogEntry,
  getStoreModuleInteractionPoint,
  getStoreModuleRect,
  storeRectsOverlap,
} from "./StoreLayoutRules";
import { getRequiredShelfContainerIds } from "./StoreShelfSpecs";
import type {
  StoreInteractionPoint,
  StoreLayoutDefinition,
  StoreLayoutIssueCode,
  StoreLayoutSnapshot,
  StoreRect,
} from "./StoreLayoutTypes";

/** 可达性网格边长（px），与布局放置网格一致。 */
export const STORE_ACCESS_GRID_SIZE = 16;
/** 最小通道净宽（px）：两侧各让出 32px 后，格中心间距仍可通行。 */
export const STORE_ACCESS_MIN_CORRIDOR_PX = 64;
/** 通道净宽对应的格中心到障碍 rect 的最小欧氏距离（px）。 */
export const STORE_ACCESS_CORRIDOR_CLEARANCE_PX = 32;
/** 顾客交互点/边线段到障碍 rect 的最小欧氏距离（px）。 */
export const STORE_ACCESS_ROUTE_CLEARANCE_PX = 8;
/** 入口起点格中心必须落在 entrancePoint 的该半径内（px），否则视为入口被堵。 */
export const STORE_ACCESS_ENTRANCE_REACH_PX = 24;
/** 进店走廊/出生点 staging 点到障碍 rect 的最小距离（px）。 */
export const STORE_ACCESS_ENTRANCE_STAGING_CLEARANCE_PX = 14;
/** 默认顾客入口/出口世界坐标（室内门洞中央，y 向上）。 */
export const STORE_ACCESS_DEFAULT_ENTRANCE_POINT: StoreAccessPoint = Object.freeze({ x: 480, y: 64 });
/** 默认收银候位点数。 */
export const STORE_ACCESS_DEFAULT_QUEUE_CAPACITY = 3;
/** 顾客候位点数量（customer_center/west/east）；可达通道格不足时动态路线无法生成。 */
export const STORE_ACCESS_WAITING_POINT_COUNT = 3;
/**
 * 进店走廊/出生点 staging 点（默认场景）：顾客入口、固定入口 accessPoint、店外→店内出生点、店内起点。
 * 这些点必须位于世界内且离所有障碍 rect >= 14px；否则确认被拒绝（入口/出生点被占用）。
 */
export const STORE_ACCESS_ENTRANCE_STAGING_POINTS: readonly StoreAccessPoint[] = Object.freeze([
  Object.freeze({ x: 480, y: 64 }),
  Object.freeze({ x: 480, y: 104 }),
  Object.freeze({ x: 480, y: 128 }),
  Object.freeze({ x: 480, y: 150 }),
]);

export interface StoreAccessPoint {
  readonly x: number;
  readonly y: number;
}

/** 通道网格格：gx/gy 格坐标，x/y 为格中心世界坐标。 */
export interface StoreAccessCell {
  readonly gx: number;
  readonly gy: number;
  readonly x: number;
  readonly y: number;
}

export interface StoreAccessibilityOptions {
  /** 顾客入口世界坐标（默认 {x:480,y:64}）。 */
  readonly entrancePoint?: { readonly x: number; readonly y: number };
  /** 顾客出口世界坐标（默认与 entrancePoint 相同）。 */
  readonly exitPoint?: { readonly x: number; readonly y: number };
  /** 收银队列需要保留的可达候位点数（默认 3；0 表示不要求候位点）。 */
  readonly queueCapacity?: number;
  /** TASK-025：玩家当前脚位（世界坐标）；提供时要求不与任何碰撞体重叠且能接回入口通道。 */
  readonly playerPosition?: { readonly x: number; readonly y: number };
  readonly playerHalfWidth?: number;
  readonly playerHalfHeight?: number;
}

export interface StoreAccessibilityIssue {
  readonly code: StoreLayoutIssueCode;
  readonly path: string;
  readonly message: string;
  readonly instanceId?: string;
}

export interface StoreAccessibilityShelf {
  readonly instanceId: string;
  readonly catalogId: string;
  readonly containerId: string | null;
  readonly displayName: string;
  readonly interactionPoint: { readonly x: number; readonly y: number; readonly radius: number } | null;
  readonly reachCell: { readonly x: number; readonly y: number; readonly gx: number; readonly gy: number } | null;
}

export interface StoreAccessibilityQueueCell {
  readonly gx: number;
  readonly gy: number;
  readonly x: number;
  readonly y: number;
}

export interface StoreLayoutAccessibilityReport {
  readonly ok: boolean;
  readonly issues: readonly StoreAccessibilityIssue[];
  readonly entranceReachCell: { readonly gx: number; readonly gy: number; readonly x: number; readonly y: number } | null;
  readonly shelves: readonly StoreAccessibilityShelf[];
  /** 收银台 accessPoint 半径内可达候位点中按分散规则选出的队列格；顺序 = x 升序、y 升序（queue_01..）。 */
  readonly queueCells: readonly StoreAccessibilityQueueCell[];
  readonly storageReachCell: { readonly gx: number; readonly gy: number; readonly x: number; readonly y: number } | null;
  readonly checkoutReachCell: { readonly gx: number; readonly gy: number; readonly x: number; readonly y: number } | null;
  readonly reachableCellCount: number;
}

// ---------------------------------------------------------------------------------------------
// 基础几何（导出供 DynamicCustomerRoute / 测试复用；纯函数、无状态）
// ---------------------------------------------------------------------------------------------

function square(value: number): number {
  return value * value;
}

/** 两点欧氏距离的平方。 */
export function squaredDistance(ax: number, ay: number, bx: number, by: number): number {
  return square(ax - bx) + square(ay - by);
}

/** 点到矩形的最小欧氏距离平方（点在矩形内/边上为 0）。 */
export function pointToRectDistanceSquared(px: number, py: number, rect: StoreRect): number {
  const dx = Math.max(rect.x - px, 0, px - (rect.x + rect.width));
  const dy = Math.max(rect.y - py, 0, py - (rect.y + rect.height));
  return dx * dx + dy * dy;
}

/** 点到矩形的最小欧氏距离（px）。 */
export function pointToRectDistance(px: number, py: number, rect: StoreRect): number {
  return Math.sqrt(pointToRectDistanceSquared(px, py, rect));
}

/** 点到线段的最小欧氏距离平方。 */
function pointToSegmentDistanceSquared(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const vx = bx - ax;
  const vy = by - ay;
  const lengthSquared = vx * vx + vy * vy;
  if (lengthSquared <= 0) return squaredDistance(px, py, ax, ay);
  const rawT = ((px - ax) * vx + (py - ay) * vy) / lengthSquared;
  const t = Math.max(0, Math.min(1, rawT));
  return squaredDistance(px, py, ax + t * vx, ay + t * vy);
}

const SEGMENT_EPS = 1e-12;

/**
 * 线段与闭矩形是否相交（Liang–Barsky；含贴边/端点落在边上）。
 * 仅用于求最小距离：相交即距离 0。
 */
function segmentIntersectsRect(from: StoreAccessPoint, to: StoreAccessPoint, rect: StoreRect): boolean {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  let t0 = 0;
  let t1 = 1;
  const checks: readonly (readonly [number, number])[] = [
    [-dx, from.x - rect.x],
    [dx, rect.x + rect.width - from.x],
    [-dy, from.y - rect.y],
    [dy, rect.y + rect.height - from.y],
  ];
  for (const [p, q] of checks) {
    if (Math.abs(p) <= SEGMENT_EPS) {
      if (q < 0) return false;
      continue;
    }
    const r = q / p;
    if (p < 0) {
      if (r > t1) return false;
      if (r > t0) t0 = r;
    } else {
      if (r < t0) return false;
      if (r < t1) t1 = r;
    }
  }
  return t0 <= t1;
}

/**
 * 线段到矩形的最小欧氏距离平方。
 * 线段与矩形不相交时，最小值取在：线段端点到矩形、或矩形四角到线段。
 */
export function segmentToRectDistanceSquared(from: StoreAccessPoint, to: StoreAccessPoint, rect: StoreRect): number {
  if (segmentIntersectsRect(from, to, rect)) return 0;
  let best = Math.min(
    pointToRectDistanceSquared(from.x, from.y, rect),
    pointToRectDistanceSquared(to.x, to.y, rect),
  );
  const corners: readonly (readonly [number, number])[] = [
    [rect.x, rect.y],
    [rect.x + rect.width, rect.y],
    [rect.x, rect.y + rect.height],
    [rect.x + rect.width, rect.y + rect.height],
  ];
  for (const [cx, cy] of corners) {
    best = Math.min(best, pointToSegmentDistanceSquared(cx, cy, from.x, from.y, to.x, to.y));
  }
  return best;
}

/** 线段到矩形的最小欧氏距离（px）。 */
export function segmentToRectDistance(from: StoreAccessPoint, to: StoreAccessPoint, rect: StoreRect): number {
  return Math.sqrt(segmentToRectDistanceSquared(from, to, rect));
}

const CLEARANCE_EPS = 1e-7;

/**
 * 线段（含两端点）是否与所有障碍保持 >= clearancePx 的距离。
 * 等价于线段不与“各障碍 rect 向外扩张 clearancePx 后的开区域”相交；恰好等于 clearancePx 视为通过。
 * 端点贴住/落在障碍内（距离 < clearancePx）返回 false；零长度线段退化为点检查。
 */
export function isSegmentClearOfRects(
  from: StoreAccessPoint,
  to: StoreAccessPoint,
  rects: readonly StoreRect[],
  clearancePx: number,
): boolean {
  const limit = clearancePx * clearancePx - CLEARANCE_EPS;
  for (const rect of rects) {
    if (segmentToRectDistanceSquared(from, to, rect) < limit) return false;
  }
  return true;
}

/** 点是否与所有障碍保持 >= clearancePx 的距离（0 距离/在 rect 内视为被占用）。 */
export function isPointClearOfRects(point: StoreAccessPoint, rects: readonly StoreRect[], clearancePx: number): boolean {
  return isSegmentClearOfRects(point, point, rects, clearancePx);
}

/** 点是否位于世界闭区间 [0,width]×[0,height] 内。 */
export function isPointInsideWorld(point: StoreAccessPoint, world: { readonly width: number; readonly height: number }): boolean {
  return (
    Number.isFinite(point.x) &&
    Number.isFinite(point.y) &&
    point.x >= 0 &&
    point.x <= world.width &&
    point.y >= 0 &&
    point.y <= world.height
  );
}

// ---------------------------------------------------------------------------------------------
// 共享导航模型（可达性校验与动态顾客路线共用的唯一网格/BFS/障碍实现）
// ---------------------------------------------------------------------------------------------

export interface StoreAccessModuleBlocker {
  readonly instanceId: string;
  readonly rect: StoreRect;
}

export interface StoreAccessNavigation {
  readonly world: { readonly width: number; readonly height: number };
  readonly columns: number;
  readonly rows: number;
  /** 固定障碍（fixedRegions 中 kind !== "entrance"；定义顺序）。 */
  readonly fixedBlockers: readonly StoreRect[];
  /** 室内模块障碍（按实例 id 升序；已跳过目录中不存在的 catalogId）。 */
  readonly moduleBlockers: readonly StoreAccessModuleBlocker[];
  /** 全部障碍 = fixedBlockers + moduleBlockers.rect（固定在前、模块在后）。 */
  readonly blockers: readonly StoreRect[];
  /** 全部可通行格（中心离每个障碍 >= 32px；按 gy→gx 升序）。 */
  readonly walkableCells: readonly StoreAccessCell[];
  /** 离 entrancePoint 最近的可通行格（并列取 gy 小、再 gx 小）；无可行格为 null。 */
  readonly startCell: StoreAccessCell | null;
  /** startCell 中心到 entrancePoint 的距离平方；无可行格为 null。 */
  readonly startDistanceSquared: number | null;
  /** startCell 存在且距离 <= 24px（入口起点检查通过）。 */
  readonly entranceWithinReach: boolean;
  /** 从 startCell 出发的 4 邻域 BFS 连通分量（按 gy→gx 升序；无 startCell 为空）。 */
  readonly reachableCells: readonly StoreAccessCell[];
}

function compareIds(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function cellKey(columns: number, gx: number, gy: number): number {
  return gy * columns + gx;
}

function cloneCell(cell: StoreAccessCell): StoreAccessCell {
  return { gx: cell.gx, gy: cell.gy, x: cell.x, y: cell.y };
}

/** 队列容量规范化：缺省/非有限 → 3；其余向下取整并夹到 >= 0。 */
export function normalizeQueueCapacity(value: number | undefined): number {
  if (value === undefined || !Number.isFinite(value)) return STORE_ACCESS_DEFAULT_QUEUE_CAPACITY;
  return Math.max(0, Math.floor(value));
}

/** 取半径内的候选格并按 (距离², gy, gx) 升序返回（不修改入参）。 */
function candidatesWithin(
  cells: readonly StoreAccessCell[],
  point: { readonly x: number; readonly y: number },
  radius: number,
): { readonly cell: StoreAccessCell; readonly d2: number }[] {
  const effectiveRadius = Number.isFinite(radius) && radius > 0 ? radius : 0;
  const radiusSquared = effectiveRadius * effectiveRadius;
  const out: { readonly cell: StoreAccessCell; readonly d2: number }[] = [];
  for (const cell of cells) {
    const d2 = squaredDistance(cell.x, cell.y, point.x, point.y);
    if (d2 <= radiusSquared) out.push({ cell, d2 });
  }
  out.sort((a, b) => a.d2 - b.d2 || a.cell.gy - b.cell.gy || a.cell.gx - b.cell.gx);
  return out;
}

/**
 * 构建与入口连通的 64px 通道网格（确定性）。
 * - 障碍包含：固定区域（kind !== "entrance"）+ snapshot 室内模块 rect（按实例 id 排序）。
 * - 可通行格：中心到全部障碍的最小欧氏距离 >= 32px。
 * - 起点：离 entrancePoint 最近的可行格（并列 gy→gx）；BFS 4 邻域（东/西/北/南），连通分量即 reachable。
 * 即使起点 >24px（入口被堵），仍以该最近可行格为起点给出 BFS 分量，便于诊断其他要求；
 * `entranceWithinReach` 单独给出入口起点检查结果。
 */
export function buildStoreAccessNavigation(
  snapshot: StoreLayoutSnapshot,
  definition: StoreLayoutDefinition,
  entrancePoint: StoreAccessPoint = STORE_ACCESS_DEFAULT_ENTRANCE_POINT,
): StoreAccessNavigation {
  const grid = STORE_ACCESS_GRID_SIZE;
  const world = { width: definition.world.width, height: definition.world.height };
  const columns = Math.floor(world.width / grid);
  const rows = Math.floor(world.height / grid);

  const fixedBlockers: StoreRect[] = closedStoreAreas(snapshot, definition).map(area => ({ ...area.rect }));
  for (const region of definition.fixedRegions) {
    if (region.kind === "entrance") continue;
    fixedBlockers.push({ x: region.rect.x, y: region.rect.y, width: region.rect.width, height: region.rect.height });
  }

  const interiorInstances = snapshot.instances
    .filter((instance) => instance.area === "interior")
    .slice()
    .sort((a, b) => compareIds(a.id, b.id));
  const moduleBlockers: StoreAccessModuleBlocker[] = [];
  for (const instance of interiorInstances) {
    const entry = findStoreModuleCatalogEntry(definition, instance.catalogId);
    if (entry === undefined) continue;
    const rect = getStoreModuleRect(entry, instance, definition);
    moduleBlockers.push({ instanceId: instance.id, rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height } });
  }
  const blockers: StoreRect[] = [...fixedBlockers, ...moduleBlockers.map((item) => item.rect)];

  const clearance = STORE_ACCESS_CORRIDOR_CLEARANCE_PX;
  const clearanceSquared = clearance * clearance - CLEARANCE_EPS;
  const walkableCells: StoreAccessCell[] = [];
  const walkableByKey = new Map<number, StoreAccessCell>();
  for (let gy = 0; gy < rows; gy += 1) {
    for (let gx = 0; gx < columns; gx += 1) {
      const x = gx * grid + grid / 2;
      const y = gy * grid + grid / 2;
      let walkable = true;
      for (const rect of blockers) {
        if (pointToRectDistanceSquared(x, y, rect) < clearanceSquared) {
          walkable = false;
          break;
        }
      }
      if (!walkable) continue;
      const cell: StoreAccessCell = { gx, gy, x, y };
      walkableCells.push(cell);
      walkableByKey.set(cellKey(columns, gx, gy), cell);
    }
  }

  // 起点：离 entrancePoint 最近的可行格；并列按 gy、gx 升序（遍历顺序已是 gy→gx，严格小于才替换）。
  let startCell: StoreAccessCell | null = null;
  let startDistanceSquared: number | null = null;
  for (const cell of walkableCells) {
    const d2 = squaredDistance(cell.x, cell.y, entrancePoint.x, entrancePoint.y);
    if (
      startCell === null ||
      startDistanceSquared === null ||
      d2 < startDistanceSquared ||
      (d2 === startDistanceSquared && (cell.gy < startCell.gy || (cell.gy === startCell.gy && cell.gx < startCell.gx)))
    ) {
      startCell = cell;
      startDistanceSquared = d2;
    }
  }
  const entranceWithinReach =
    startCell !== null &&
    startDistanceSquared !== null &&
    startDistanceSquared <= STORE_ACCESS_ENTRANCE_REACH_PX * STORE_ACCESS_ENTRANCE_REACH_PX;

  // BFS：邻格固定顺序：东(+1,0)、西(-1,0)、北(0,+1)、南(0,-1)。
  const reachableKeys = new Set<number>();
  const reachableCells: StoreAccessCell[] = [];
  if (startCell !== null) {
    const queue: StoreAccessCell[] = [startCell];
    reachableKeys.add(cellKey(columns, startCell.gx, startCell.gy));
    let head = 0;
    while (head < queue.length) {
      const current = queue[head];
      head += 1;
      if (current === undefined) continue;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const nx = current.gx + dx;
        const ny = current.gy + dy;
        if (nx < 0 || nx >= columns || ny < 0 || ny >= rows) continue;
        const key = cellKey(columns, nx, ny);
        if (reachableKeys.has(key)) continue;
        const next = walkableByKey.get(key);
        if (next === undefined) continue;
        reachableKeys.add(key);
        queue.push(next);
      }
    }
  }
  // 按 gy→gx 升序输出（遍历 walkableCells 的确定顺序）。
  for (const cell of walkableCells) {
    if (reachableKeys.has(cellKey(columns, cell.gx, cell.gy))) reachableCells.push(cell);
  }

  return {
    world,
    columns,
    rows,
    fixedBlockers,
    moduleBlockers,
    blockers,
    walkableCells,
    startCell,
    startDistanceSquared,
    entranceWithinReach,
    reachableCells,
  };
}

// ---------------------------------------------------------------------------------------------
// 队列候位点选择（可达性报告与动态顾客路线共用）
// ---------------------------------------------------------------------------------------------

/**
 * 收银台 accessPoint 半径内可达候位点的确定性选择：
 * 1. 候选 = reachableCells 中距 accessPoint <= radius 的格，按 (距离², gy, gx) 升序；
 * 2. 先按“分散优先”：依次贪心接受与所有已选格欧氏距离 >= 32px 的候选，直到 queueCapacity；
 * 3. 若因分散约束不足 queueCapacity，再按同一排序补齐尚未选中的最近候选，直到 queueCapacity 或候选耗尽；
 * 4. 最终按 x 升序、y 升序排序（对应 queue_01.. 的稳定顺序；默认布局为 728,72 / 760,72 / 792,72）。
 * 没有任何候选格时返回 []（调用方据候选总数判断收银台/队列问题）。
 */
export function selectQueueCells(
  reachableCells: readonly StoreAccessCell[],
  accessPoint: { readonly x: number; readonly y: number; readonly radius: number },
  queueCapacity: number,
): StoreAccessibilityQueueCell[] {
  const capacity = normalizeQueueCapacity(queueCapacity);
  if (capacity === 0) return [];
  const candidates = candidatesWithin(reachableCells, accessPoint, accessPoint.radius);
  const chosen: StoreAccessCell[] = [];
  // 队列候位点分散阈值 32px（相邻候位点至少 32px，避免排成一串贴在一起）。
  const queueSpreadPx = 32;
  for (const { cell } of candidates) {
    if (chosen.length >= capacity) break;
    let spreadOk = true;
    for (const other of chosen) {
      if (squaredDistance(cell.x, cell.y, other.x, other.y) < queueSpreadPx * queueSpreadPx) {
        spreadOk = false;
        break;
      }
    }
    if (!spreadOk) continue;
    chosen.push(cell);
  }
  if (chosen.length < capacity) {
    for (const { cell } of candidates) {
      if (chosen.length >= capacity) break;
      if (chosen.some((other) => other.gx === cell.gx && other.gy === cell.gy)) continue;
      chosen.push(cell);
    }
  }
  chosen.sort((a, b) => a.x - b.x || a.y - b.y);
  return chosen.map((cell) => ({ gx: cell.gx, gy: cell.gy, x: cell.x, y: cell.y }));
}

// ---------------------------------------------------------------------------------------------
// 可达性校验
// ---------------------------------------------------------------------------------------------

const ENTRANCE_CORRIDOR_MESSAGE = "无法放置：挡住入口（入口附近没有≥64px 的通道）";
const ENTRANCE_OCCUPIED_MESSAGE = "无法放置：挡住入口（入口或进店出生点被占用）";
const EXIT_BLOCKED_MESSAGE = "无法放置：出口被堵住";
const STORAGE_UNREACHABLE_MESSAGE = "无法放置：库存区无法进入（通道宽度至少 64px）";
const CHECKOUT_UNREACHABLE_MESSAGE = "无法放置：收银台无法到达";
const DOOR_CLEARANCE_MESSAGE = "无法放置：挡住门口（门前净空被占用）";

function shelfMissingMessage(displayName: string): string {
  return `无法保存：可售货架「${displayName}」缺失（货架只能移动/旋转，不能删除）`;
}
function shelfInteractionBlockedMessage(displayName: string): string {
  return `无法放置：「${displayName}」货架交互点被占用或贴住障碍（需≥8px）`;
}
function shelfUnreachableMessage(displayName: string): string {
  return `无法放置：无法到达「${displayName}」货架交互点（通道宽度至少 64px 或被模块挡住）`;
}
function queueBlockedMessage(queueCapacity: number): string {
  return `无法放置：收银队列被堵住（需要保留至少 ${queueCapacity} 个可达候位点，通道≥64px）`;
}

/**
 * 校验单个布局快照的室内可达性 + 门前净空。
 *
 * 问题输出顺序（确定性；同一阶段内按下列规则）：
 * 1. 入口：走廊起点（无法找到 <=24px 的 64px 通道格）→ 进店出生点被占用（staging 四点）→
 *    固定 entrance.accessPoint 半径内无可达格；相同消息只保留一条（走廊/入口交互点共用同一消息）。
 * 2. 出口：exitPoint 与 entrancePoint 不同且 24px 内没有可达格。
 * 3. 货架：先缺失（definition.modules 中 shelf 顺序），再对存在的室内 shelf 实例按实例 id 升序：
 *    交互点无效/出界/被其他模块或固定障碍占用（<8px）→ ACCESS_SHELF_INTERACTION_BLOCKED；
 *    交互点合法但交互半径内没有可直线到达（>=8px）的可达通道格 → ACCESS_SHELF_UNREACHABLE。
 * 4. 库存区：storage.accessPoint 半径内没有可达格。
 * 5. 收银台/队列：checkout.accessPoint 半径内没有可达格 → ACCESS_CHECKOUT_UNREACHABLE；
 *    候选格数 < queueCapacity → ACCESS_QUEUE_BLOCKED（两者独立判定：0 个候选且 capacity>0 时两条都会出现）。
 * 6. 门前净空：前坪（area=exterior, spaceId=shop_frontage）实例按实例 id 升序，与 doorClearance 严格相交。
 *
 * `ok = issues.length === 0`。报告为纯新对象，不修改 snapshot/definition/options。
 */
export function validateStoreLayoutAccessibility(
  snapshot: StoreLayoutSnapshot,
  definition: StoreLayoutDefinition,
  options: StoreAccessibilityOptions = {},
): StoreLayoutAccessibilityReport {
  const entrancePoint: StoreAccessPoint = options.entrancePoint ?? STORE_ACCESS_DEFAULT_ENTRANCE_POINT;
  const exitPoint: StoreAccessPoint = options.exitPoint ?? entrancePoint;
  const queueCapacity = normalizeQueueCapacity(options.queueCapacity);
  const world = definition.world;

  const navigation = buildStoreAccessNavigation(snapshot, definition, entrancePoint);
  const { blockers, fixedBlockers, moduleBlockers, reachableCells } = navigation;
  const routeClearance = STORE_ACCESS_ROUTE_CLEARANCE_PX;

  const issues: StoreAccessibilityIssue[] = [];
  const pushIssue = (code: StoreLayoutIssueCode, path: string, message: string, instanceId?: string): void => {
    if (instanceId === undefined) issues.push({ code, path, message });
    else issues.push({ code, path, message, instanceId });
  };

  // 1. 入口 ------------------------------------------------------------------------------------
  const entranceBlockedMessages = new Set<string>();
  const pushEntranceBlocked = (path: string, message: string): void => {
    if (entranceBlockedMessages.has(message)) return;
    entranceBlockedMessages.add(message);
    pushIssue("ACCESS_ENTRANCE_BLOCKED", path, message);
  };
  if (!navigation.entranceWithinReach) {
    pushEntranceBlocked("$.access.entrance", ENTRANCE_CORRIDOR_MESSAGE);
  }
  let stagingBlocked = false;
  for (const stagingPoint of STORE_ACCESS_ENTRANCE_STAGING_POINTS) {
    if (
      !isPointInsideWorld(stagingPoint, world) ||
      !isPointClearOfRects(stagingPoint, blockers, STORE_ACCESS_ENTRANCE_STAGING_CLEARANCE_PX)
    ) {
      stagingBlocked = true;
      break;
    }
  }
  if (stagingBlocked) {
    pushEntranceBlocked("$.access.staging", ENTRANCE_OCCUPIED_MESSAGE);
  }
  const entranceRegion = definition.fixedRegions.find((region) => region.kind === "entrance");
  if (entranceRegion !== undefined && entranceRegion.accessPoint !== null) {
    const accessPoint = entranceRegion.accessPoint;
    const radius = Number.isFinite(accessPoint.radius) ? Math.max(0, accessPoint.radius) : 70;
    const within = candidatesWithin(reachableCells, accessPoint, radius);
    if (within.length === 0) {
      pushEntranceBlocked(`$.fixedRegions[${entranceRegion.id}].accessPoint`, ENTRANCE_CORRIDOR_MESSAGE);
    }
  }
  const entranceReachCell: StoreAccessCell | null =
    navigation.entranceWithinReach && navigation.startCell !== null ? cloneCell(navigation.startCell) : null;

  // 2. 出口 ------------------------------------------------------------------------------------
  if (exitPoint.x !== entrancePoint.x || exitPoint.y !== entrancePoint.y) {
    const reach = STORE_ACCESS_ENTRANCE_REACH_PX;
    const reachSquared = reach * reach;
    let exitCovered = false;
    for (const cell of reachableCells) {
      if (squaredDistance(cell.x, cell.y, exitPoint.x, exitPoint.y) <= reachSquared) {
        exitCovered = true;
        break;
      }
    }
    if (!exitCovered) {
      pushIssue("ACCESS_EXIT_BLOCKED", "$.access.exit", EXIT_BLOCKED_MESSAGE);
    }
  }

  // 3. 货架 ------------------------------------------------------------------------------------
  const interiorShelves = snapshot.instances
    .filter((instance) => instance.area === "interior" && instance.kind === "shelf")
    .slice()
    .sort((a, b) => compareIds(a.id, b.id));
  const presentShelves: {
    readonly instance: StoreLayoutSnapshot["instances"][number];
    readonly entry: NonNullable<ReturnType<typeof findStoreModuleCatalogEntry>>;
  }[] = [];
  for (const instance of interiorShelves) {
    const entry = findStoreModuleCatalogEntry(definition, instance.catalogId);
    if (entry === undefined || entry.kind !== "shelf") continue;
    presentShelves.push({ instance, entry });
  }
  const presentContainers = new Set<string>();
  for (const present of presentShelves) {
    if (present.entry.shelfContainerId !== null) presentContainers.add(present.entry.shelfContainerId);
  }
  for (const containerId of getRequiredShelfContainerIds(definition)) {
    if (presentContainers.has(containerId)) continue;
    const sample = definition.modules.find((entry) => entry.kind === "shelf" && entry.shelfContainerId === containerId);
    pushIssue("ACCESS_SHELF_MISSING", "$.instances", shelfMissingMessage(sample?.displayName ?? containerId));
  }

  const shelvesReport: StoreAccessibilityShelf[] = [];
  for (const { instance, entry } of presentShelves) {
    const interaction = getStoreModuleInteractionPoint(entry, instance, definition);
    const interactionReport: StoreInteractionPoint | null =
      interaction === null ? null : { x: interaction.x, y: interaction.y, radius: interaction.radius };
    const shelfPath = `$.instances[${instance.id}].interactionPoint`;

    let interactionBlocked =
      interaction === null ||
      !isPointInsideWorld(interaction, world) ||
      !Number.isFinite(interaction.radius);
    if (!interactionBlocked && interaction !== null) {
      // 其他模块 + 全部固定障碍（排除本货架自身；默认交互点在自身正前方 26px，必过）。
      const others: StoreRect[] = [...fixedBlockers];
      for (const blocker of moduleBlockers) {
        if (blocker.instanceId === instance.id) continue;
        others.push(blocker.rect);
      }
      if (!isPointClearOfRects(interaction, others, routeClearance)) interactionBlocked = true;
    }
    if (interactionBlocked || interaction === null) {
      pushIssue("ACCESS_SHELF_INTERACTION_BLOCKED", shelfPath, shelfInteractionBlockedMessage(entry.displayName), instance.id);
      shelvesReport.push({
        instanceId: instance.id,
        catalogId: entry.id,
        containerId: entry.shelfContainerId,
        displayName: entry.displayName,
        interactionPoint: interactionReport,
        reachCell: null,
      });
      continue;
    }

    // 候选格：交互半径内的可达通道格，按 (距离², gy, gx) 升序；取第一个“格中心→交互点”线段
    // 对全部障碍（含本货架自身）保持 >=8px 的格。
    const candidates = candidatesWithin(reachableCells, interaction, interaction.radius);
    let reachCell: StoreAccessCell | null = null;
    for (const { cell } of candidates) {
      if (isSegmentClearOfRects(cell, interaction, blockers, routeClearance)) {
        reachCell = cell;
        break;
      }
    }
    if (reachCell === null) {
      pushIssue("ACCESS_SHELF_UNREACHABLE", shelfPath, shelfUnreachableMessage(entry.displayName), instance.id);
    }
    shelvesReport.push({
      instanceId: instance.id,
      catalogId: entry.id,
      containerId: entry.shelfContainerId,
      displayName: entry.displayName,
      interactionPoint: interactionReport,
      reachCell: reachCell === null ? null : cloneCell(reachCell),
    });
  }

  // 4. 库存区 ----------------------------------------------------------------------------------
  const storageRegion = definition.fixedRegions.find((region) => region.kind === "storage");
  const storageAccess = storageRegion?.accessPoint ?? null;
  let storageReachCell: StoreAccessCell | null = null;
  if (storageAccess !== null) {
    const radius = Number.isFinite(storageAccess.radius) ? Math.max(0, storageAccess.radius) : 70;
    const within = candidatesWithin(reachableCells, storageAccess, radius);
    const nearest = within[0];
    if (nearest !== undefined) storageReachCell = cloneCell(nearest.cell);
  }
  if (storageReachCell === null) {
    const path = storageRegion !== undefined ? `$.fixedRegions[${storageRegion.id}].accessPoint` : "$.access.storage";
    pushIssue("ACCESS_STORAGE_UNREACHABLE", path, STORAGE_UNREACHABLE_MESSAGE);
  }

  // 5. 收银台 / 队列 ---------------------------------------------------------------------------
  const checkoutRegion = definition.fixedRegions.find((region) => region.kind === "checkout");
  const checkoutAccess = checkoutRegion?.accessPoint ?? null;
  let checkoutReachCell: StoreAccessCell | null = null;
  let checkoutCandidateCount = 0;
  let queueCells: StoreAccessibilityQueueCell[] = [];
  if (checkoutAccess !== null) {
    const radius = Number.isFinite(checkoutAccess.radius) ? Math.max(0, checkoutAccess.radius) : 70;
    const within = candidatesWithin(reachableCells, checkoutAccess, radius);
    checkoutCandidateCount = within.length;
    const nearest = within[0];
    if (nearest !== undefined) checkoutReachCell = cloneCell(nearest.cell);
    queueCells = selectQueueCells(reachableCells, { x: checkoutAccess.x, y: checkoutAccess.y, radius }, queueCapacity);
  }
  const checkoutPath = checkoutRegion !== undefined ? `$.fixedRegions[${checkoutRegion.id}].accessPoint` : "$.access.checkout";
  if (checkoutCandidateCount === 0) {
    pushIssue("ACCESS_CHECKOUT_UNREACHABLE", checkoutPath, CHECKOUT_UNREACHABLE_MESSAGE);
  }
  if (checkoutCandidateCount < queueCapacity) {
    pushIssue("ACCESS_QUEUE_BLOCKED", checkoutPath, queueBlockedMessage(queueCapacity));
  }

  // 5b. 候位点数量：动态顾客路线的 center/west/east 必须各有一个可达格。
  if (reachableCells.length < STORE_ACCESS_WAITING_POINT_COUNT) {
    pushIssue("ACCESS_WAITING_BLOCKED", "$.access.waiting", `无法放置：候位点不足（可达通道格 ${reachableCells.length}/${STORE_ACCESS_WAITING_POINT_COUNT}）`);
  }

  // 5c. 玩家当前脚位（提供时）：不得被新布局卡在碰撞体内或与入口通道断开。
  if (options.playerPosition !== undefined && options.playerPosition !== null) {
    const player = options.playerPosition;
    const halfWidth = Number.isFinite(options.playerHalfWidth) ? Math.max(0, options.playerHalfWidth ?? 0) : 0;
    const halfHeight = Number.isFinite(options.playerHalfHeight) ? Math.max(0, options.playerHalfHeight ?? 0) : 0;
    let overlaps = player.x - halfWidth < 0 || player.x + halfWidth > world.width || player.y - halfHeight < 0 || player.y + halfHeight > world.height;
    if (!overlaps) {
      for (const blocker of blockers) {
        if (player.x + halfWidth > blocker.x && player.x - halfWidth < blocker.x + blocker.width
          && player.y + halfHeight > blocker.y && player.y - halfHeight < blocker.y + blocker.height) {
          overlaps = true;
          break;
        }
      }
    }
    let connected = false;
    if (!overlaps) {
      for (const cell of reachableCells) {
        if (squaredDistance(cell.x, cell.y, player.x, player.y) > 56 * 56) continue;
        if (isSegmentClearOfRects(cell, player, blockers, routeClearance)) {
          connected = true;
          break;
        }
      }
    }
    if (overlaps || !connected) {
      pushIssue("ACCESS_PLAYER_BLOCKED", "$.access.player", "无法放置：玩家当前站位会被新布局挡住，先走到空地再确认。");
    }
  }

  // 6. 门前净空（仅前坪；facade/室内忽略）------------------------------------------------------
  const doorClearance = definition.exterior.doorClearance;
  const frontageInstances = snapshot.instances
    .filter((instance) => instance.area === "exterior" && instance.spaceId === "shop_frontage")
    .slice()
    .sort((a, b) => compareIds(a.id, b.id));
  for (const instance of frontageInstances) {
    const entry = findStoreModuleCatalogEntry(definition, instance.catalogId);
    if (entry === undefined) continue;
    const rect = getStoreModuleRect(entry, instance, definition);
    if (storeRectsOverlap(rect, doorClearance)) {
      pushIssue("ACCESS_DOOR_CLEARANCE_BLOCKED", `$.instances[${instance.id}].doorClearance`, DOOR_CLEARANCE_MESSAGE, instance.id);
    }
  }

  return {
    ok: issues.length === 0,
    issues,
    entranceReachCell,
    shelves: shelvesReport,
    queueCells,
    storageReachCell,
    checkoutReachCell,
    reachableCellCount: reachableCells.length,
  };
}

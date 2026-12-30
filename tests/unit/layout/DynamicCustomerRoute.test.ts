import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createCustomerJourney } from "../../../assets/scripts/domain/customer/CustomerMovement";
import {
  findCustomerRoutePath,
  parseCustomerRoutesConfig,
  type CustomerRouteDefinition,
} from "../../../assets/scripts/domain/customer/CustomerRoutes";
import { getBuiltinStoreLayoutDefinition } from "../../../assets/scripts/domain/layout/DefaultStoreLayout";
import {
  buildDynamicCustomerRoute,
  type DynamicCustomerRouteOptions,
} from "../../../assets/scripts/domain/layout/DynamicCustomerRoute";
import {
  validateStoreLayoutAccessibility,
  type StoreAccessCell,
} from "../../../assets/scripts/domain/layout/StoreAccessibility";
import {
  findStoreModuleCatalogEntry,
  getStoreModuleInteractionPoint,
  getStoreModuleRect,
} from "../../../assets/scripts/domain/layout/StoreLayoutRules";
import type {
  StoreLayoutDefinition,
  StoreLayoutSnapshot,
  StoreModuleCatalogEntry,
  StoreModuleInstance,
  StoreRect,
} from "../../../assets/scripts/domain/layout/StoreLayoutTypes";
import { PRODUCTION_GAME_CONFIG } from "../../fixtures/config/ProductionConfigFixture";

const definition = getBuiltinStoreLayoutDefinition();
// 保留 011C 全开放面积的精确路线基准，另测新档锁区。
const defaultSnapshot = { ...definition.defaultLayout, unlockedRegions: ["north_bay"] };

const DEFAULT_SHELF_ACCESS = [
  { containerId: "shop_shelf_snacks", pointId: "shelf_access_snacks", browsePointId: "customer_west" },
  { containerId: "shop_shelf_daily", pointId: "shelf_access_daily", browsePointId: "customer_east" },
  { containerId: "shop_shelf_stationery", pointId: "shelf_access_stationery", browsePointId: "customer_east" },
] as const;

const REQUIRED_DEFAULT_NAV_ABSENT = ["nav_29_20", "nav_20_20", "nav_38_20", "nav_45_04", "nav_47_04", "nav_49_04"] as const;

// ---------------------------------------------------------------------------------------------
// 测试辅助（独立几何/网格实现，不复用生产实现的避障/可达性逻辑）
// ---------------------------------------------------------------------------------------------

function makeInstance(
  id: string,
  catalogId: string,
  gridX: number,
  gridY: number,
  overrides: Partial<StoreModuleInstance> = {},
): StoreModuleInstance {
  const entry = definition.modules.find((candidate) => candidate.id === catalogId);
  if (entry === undefined) throw new Error(`test catalog missing: ${catalogId}`);
  return {
    id,
    catalogId,
    kind: entry.kind,
    area: entry.area,
    spaceId: entry.spaceId,
    slotId: null,
    gridX,
    gridY,
    rotation: 0,
    level: 1,
    ...overrides,
  };
}

function interiorDeco(id: string, catalogId: string, gridX: number, gridY: number, rotation: 0 | 90 | 180 | 270 = 0): StoreModuleInstance {
  return makeInstance(id, catalogId, gridX, gridY, { rotation });
}

function withInstances(snapshot: StoreLayoutSnapshot, ...added: StoreModuleInstance[]): StoreLayoutSnapshot {
  return { schemaVersion: snapshot.schemaVersion, unlockedRegions: snapshot.unlockedRegions, instances: [...snapshot.instances, ...added] };
}

function withoutInstance(snapshot: StoreLayoutSnapshot, id: string): StoreLayoutSnapshot {
  return { schemaVersion: snapshot.schemaVersion, unlockedRegions: snapshot.unlockedRegions, instances: snapshot.instances.filter((instance) => instance.id !== id) };
}

function replaceInstance(snapshot: StoreLayoutSnapshot, id: string, patch: Partial<StoreModuleInstance>): StoreLayoutSnapshot {
  return {
    schemaVersion: snapshot.schemaVersion,
    unlockedRegions: snapshot.unlockedRegions,
    instances: snapshot.instances.map((instance) => (instance.id === id ? { ...instance, ...patch } : instance)),
  };
}

function reversed(snapshot: StoreLayoutSnapshot): StoreLayoutSnapshot {
  return { schemaVersion: snapshot.schemaVersion, unlockedRegions: snapshot.unlockedRegions, instances: [...snapshot.instances].reverse() };
}

function shuffled<Item>(items: readonly Item[], seed: number): Item[] {
  // 确定性置换（测试用，不用于生产）：按索引乘数取模。
  const step = 7;
  const out: Item[] = [];
  const used = new Set<number>();
  let cursor = seed % items.length;
  for (let i = 0; i < items.length; i += 1) {
    while (used.has(cursor)) cursor = (cursor + 1) % items.length;
    used.add(cursor);
    const item = items[cursor];
    if (item !== undefined) out.push(item);
    cursor = (cursor + step) % items.length;
  }
  return out;
}

function blockerRects(snapshot: StoreLayoutSnapshot): StoreRect[] {
  const rects: StoreRect[] = [];
  for (const region of definition.fixedRegions) {
    if (region.kind !== "entrance") rects.push(region.rect);
  }
  for (const instance of snapshot.instances) {
    if (instance.area !== "interior") continue;
    const entry = findStoreModuleCatalogEntry(definition, instance.catalogId);
    if (entry !== undefined) rects.push(getStoreModuleRect(entry, instance, definition));
  }
  return rects;
}

function pointToRectDistance(px: number, py: number, rect: StoreRect): number {
  const dx = Math.max(rect.x - px, 0, px - (rect.x + rect.width));
  const dy = Math.max(rect.y - py, 0, py - (rect.y + rect.height));
  return Math.hypot(dx, dy);
}

function expandRect(rect: StoreRect, margin: number): StoreRect {
  return { x: rect.x - margin, y: rect.y - margin, width: rect.width + margin * 2, height: rect.height + margin * 2 };
}

/** 独立线段-矩形相交（Liang–Barsky；含边界）；用于验证“线段到扩张障碍矩形”不相交。 */
function segmentIntersectsRect(from: { x: number; y: number }, to: { x: number; y: number }, rect: StoreRect): boolean {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  let t0 = 0;
  let t1 = 1;
  const tests: readonly (readonly [number, number])[] = [
    [-dx, from.x - rect.x],
    [dx, rect.x + rect.width - from.x],
    [-dy, from.y - rect.y],
    [dy, rect.y + rect.height - from.y],
  ];
  for (const [p, q] of tests) {
    if (Math.abs(p) < 1e-12) {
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

const EPS = 1e-6;

/** 独立断言：点到所有障碍 >= clearance（点不在扩张 clearance 的障碍内部）。 */
function expectPointClear(point: { x: number; y: number }, blockers: readonly StoreRect[], clearance = 8): void {
  for (const rect of blockers) {
    const distance = pointToRectDistance(point.x, point.y, rect);
    if (distance < clearance - EPS) {
      throw new Error(`point (${point.x},${point.y}) too close to blocker ${JSON.stringify(rect)}: distance=${distance}`);
    }
  }
}

/** 独立断言：线段（含端点）到所有障碍 >= clearance。 */
function expectSegmentClear(from: { x: number; y: number }, to: { x: number; y: number }, blockers: readonly StoreRect[], clearance = 8): void {
  for (const rect of blockers) {
    if (segmentIntersectsRect(from, to, expandRect(rect, clearance - EPS))) {
      throw new Error(
        `segment (${from.x},${from.y})->(${to.x},${to.y}) crosses expanded blocker ${JSON.stringify(rect)} (clearance ${clearance})`,
      );
    }
  }
}

/** 独立网格/BFS：默认布局的可达格（与生产共用规范：32px 净空、4 邻域、起点最近）。 */
function localReachableCells(snapshot: StoreLayoutSnapshot, entrance = { x: 480, y: 64 }): StoreAccessCell[] {
  const blockers = blockerRects(snapshot);
  const columns = 60;
  const rows = 44;
  const walkable = new Map<number, StoreAccessCell>();
  for (let gy = 0; gy < rows; gy += 1) {
    for (let gx = 0; gx < columns; gx += 1) {
      const x = gx * 16 + 8;
      const y = gy * 16 + 8;
      if (blockers.every((rect) => pointToRectDistance(x, y, rect) >= 32 - EPS)) {
        walkable.set(gy * columns + gx, { gx, gy, x, y });
      }
    }
  }
  let start: StoreAccessCell | null = null;
  let startD2 = Infinity;
  for (const cell of walkable.values()) {
    const d2 = (cell.x - entrance.x) ** 2 + (cell.y - entrance.y) ** 2;
    if (
      start === null ||
      d2 < startD2 ||
      (d2 === startD2 && (cell.gy < start.gy || (cell.gy === start.gy && cell.gx < start.gx)))
    ) {
      start = cell;
      startD2 = d2;
    }
  }
  if (start === null) return [];
  const reached = new Set<number>([start.gy * columns + start.gx]);
  const queue: StoreAccessCell[] = [start];
  for (let head = 0; head < queue.length; head += 1) {
    const cur = queue[head]!;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const gx = cur.gx + dx;
      const gy = cur.gy + dy;
      if (gx < 0 || gx >= columns || gy < 0 || gy >= rows) continue;
      const key = gy * columns + gx;
      const next = walkable.get(key);
      if (next === undefined || reached.has(key)) continue;
      reached.add(key);
      queue.push(next);
    }
  }
  return [...walkable.values()]
    .filter((cell) => reached.has(cell.gy * columns + cell.gx))
    .sort((a, b) => a.gy - b.gy || a.gx - b.gx);
}

function pointMap(route: CustomerRouteDefinition): Map<string, { x: number; y: number }> {
  return new Map(route.points.map((point) => [point.id, point.position]));
}

function pointOf(route: CustomerRouteDefinition, id: string): { x: number; y: number } {
  const position = pointMap(route).get(id);
  if (position === undefined) throw new Error(`missing route point: ${id}`);
  return position;
}

function hasEdge(route: CustomerRouteDefinition, a: string, b: string): boolean {
  return route.edges.some((edge) => (edge.fromId === a && edge.toId === b) || (edge.fromId === b && edge.toId === a));
}

function edgeNeighbors(route: CustomerRouteDefinition, id: string): string[] {
  const out: string[] = [];
  for (const edge of route.edges) {
    if (edge.fromId === id) out.push(edge.toId);
    else if (edge.toId === id) out.push(edge.fromId);
  }
  return out.sort();
}

function errorMessageOf(action: () => unknown): string {
  try {
    action();
  } catch (error: unknown) {
    return error instanceof Error ? error.message : String(error);
  }
  throw new Error("expected action to throw");
}

/** 通用结构/确定/几何断言（任意合法动态路线）。 */
function expectWellFormedRoute(route: CustomerRouteDefinition, snapshot: StoreLayoutSnapshot): void {
  const blockers = blockerRects(snapshot);
  const ids = route.points.map((point) => point.id);
  // 点唯一、按 id 升序。
  expect(new Set(ids).size).toBe(ids.length);
  for (let i = 1; i < ids.length; i += 1) expect(ids[i - 1]! < ids[i]!).toBe(true);
  // 所有点在室内世界内且离障碍 >=8px。
  for (const point of route.points) {
    expect(point.position.x).toBeGreaterThanOrEqual(0);
    expect(point.position.y).toBeGreaterThanOrEqual(0);
    expect(point.position.x).toBeLessThanOrEqual(definition.world.width);
    expect(point.position.y).toBeLessThanOrEqual(definition.world.height);
    expectPointClear(point.position, blockers, 8);
  }
  // 边：唯一（无序对）、按 (fromId,toId) 升序、fromId < toId、端点存在、正长度、线段 >=8px。
  const byId = pointMap(route);
  const seenPairs = new Set<string>();
  for (let i = 0; i < route.edges.length; i += 1) {
    const edge = route.edges[i]!;
    expect(edge.fromId < edge.toId).toBe(true);
    expect(byId.has(edge.fromId)).toBe(true);
    expect(byId.has(edge.toId)).toBe(true);
    const key = `${edge.fromId}|${edge.toId}`;
    expect(seenPairs.has(key)).toBe(false);
    seenPairs.add(key);
    if (i > 0) {
      const previous = route.edges[i - 1]!;
      expect(previous.fromId < edge.fromId || (previous.fromId === edge.fromId && previous.toId < edge.toId)).toBe(true);
    }
    const a = byId.get(edge.fromId)!;
    const b = byId.get(edge.toId)!;
    expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(0);
    expectSegmentClear(a, b, blockers, 8);
  }
  // 合同固定 ID。
  expect(route.entrancePointId).toBe("customer_entrance");
  expect(route.exitPointId).toBe("customer_exit");
  expect(route.waitingPointIds).toEqual(["customer_center", "customer_west", "customer_east"]);
  expect(byId.has("customer_entrance")).toBe(true);
  expect(byId.has("customer_exit")).toBe(true);
  // 所有必需点从入口可达。
  const required = new Set<string>([
    route.exitPointId,
    ...route.queuePointIds,
    ...route.waitingPointIds,
    ...route.shelfAccessPoints.flatMap((access) => [access.pointId, access.browsePointId]),
  ]);
  for (const id of required) {
    expect(findCustomerRoutePath(route, route.entrancePointId, id), `unreachable: ${id}`).not.toBeNull();
  }
}

// ---------------------------------------------------------------------------------------------
// 默认布局
// ---------------------------------------------------------------------------------------------

describe("TASK-011C DynamicCustomerRoute 默认布局", () => {
  const route = buildDynamicCustomerRoute(defaultSnapshot, definition);

  it("结构合法：1396 点 / 2598 边；点按 id 升序且唯一；边按 (fromId,toId) 升序且无重复/零长度", () => {
    expect(route.points).toHaveLength(1396);
    expect(route.edges).toHaveLength(2598);
    expectWellFormedRoute(route, defaultSnapshot);
  });

  it("入口/出口/等候/队列/三货架访问点：ID、坐标、browsePointId 与吸附结果精确", () => {
    expect(route.shopId).toBe("shop_main");
    expect(route.regionId).toBe("scene_shop");
    expect(route.entrancePointId).toBe("customer_entrance");
    expect(route.exitPointId).toBe("customer_exit");
    expect(route.waitingPointIds).toEqual(["customer_center", "customer_west", "customer_east"]);
    expect(route.queuePointIds).toEqual(["customer_queue_01", "customer_queue_02", "customer_queue_03"]);
    expect(route.shelfAccessPoints).toEqual(DEFAULT_SHELF_ACCESS);

    // 入口/出口默认同点 (480,64)。
    expect(pointOf(route, "customer_entrance")).toEqual({ x: 480, y: 64 });
    expect(pointOf(route, "customer_exit")).toEqual({ x: 480, y: 64 });
    // 等候点吸附到最近可达通道格中心（期望点 480/330, 330/330, 620/330）。
    expect(pointOf(route, "customer_center")).toEqual({ x: 472, y: 328 });
    expect(pointOf(route, "customer_west")).toEqual({ x: 328, y: 328 });
    expect(pointOf(route, "customer_east")).toEqual({ x: 616, y: 328 });
    // 队列：与可达性报告相同的分散选择（728,72 / 760,72 / 792,72），x 升序，两两 >=32px。
    expect(route.queuePointIds.map((id) => pointOf(route, id))).toEqual([
      { x: 728, y: 72 },
      { x: 760, y: 72 },
      { x: 792, y: 72 },
    ]);
    for (let i = 0; i < route.queuePointIds.length; i += 1) {
      for (let j = i + 1; j < route.queuePointIds.length; j += 1) {
        const a = pointOf(route, route.queuePointIds[i]!);
        const b = pointOf(route, route.queuePointIds[j]!);
        expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(32);
      }
    }
    // 三货架访问点 = 布局精确交互点（注意日用品/文具与旧静态配置的 590/835 略有不同）。
    expect(pointOf(route, "shelf_access_snacks")).toEqual({ x: 248, y: 390 });
    expect(pointOf(route, "shelf_access_daily")).toEqual({ x: 592, y: 390 });
    expect(pointOf(route, "shelf_access_stationery")).toEqual({ x: 832, y: 390 });

    // 独立复核：访问点 = getStoreModuleInteractionPoint；browsePointId = 最近等候点（距离²，并列按 waiting 顺序）。
    const waitingPositions = route.waitingPointIds.map((id) => ({ id, position: pointOf(route, id) }));
    const expected = [
      { catalogId: "shelf_snacks", containerId: "shop_shelf_snacks", pointId: "shelf_access_snacks" },
      { catalogId: "shelf_daily", containerId: "shop_shelf_daily", pointId: "shelf_access_daily" },
      { catalogId: "shelf_stationery", containerId: "shop_shelf_stationery", pointId: "shelf_access_stationery" },
    ];
    for (const item of expected) {
      const instance = defaultSnapshot.instances.find((candidate) => candidate.catalogId === item.catalogId);
      const entry = definition.modules.find((candidate) => candidate.id === item.catalogId);
      expect(instance).toBeDefined();
      expect(entry).toBeDefined();
      if (instance === undefined || entry === undefined) continue;
      const interaction = getStoreModuleInteractionPoint(entry, instance, definition);
      expect(interaction).not.toBeNull();
      const accessPoint = pointOf(route, item.pointId);
      expect(accessPoint).toEqual({ x: interaction!.x, y: interaction!.y });
      let browse = waitingPositions[0]!;
      let best = Infinity;
      for (const waiting of waitingPositions) {
        const d2 = (waiting.position.x - accessPoint.x) ** 2 + (waiting.position.y - accessPoint.y) ** 2;
        if (d2 < best) {
          best = d2;
          browse = waiting;
        }
      }
      const access = route.shelfAccessPoints.find((candidate) => candidate.pointId === item.pointId);
      expect(access?.browsePointId).toBe(browse.id);
      expect(access?.containerId).toBe(item.containerId);
    }
  });

  it("网格路网：每个可达格恰有一个节点（等候/队列占用的格用规范点 ID，无重复 nav 节点）", () => {
    const reachable = localReachableCells(defaultSnapshot);
    expect(reachable).toHaveLength(1391);
    const byId = pointMap(route);
    const canonicalCells = new Map<string, { x: number; y: number }>();
    for (const id of [...route.waitingPointIds, ...route.queuePointIds]) canonicalCells.set(id, pointOf(route, id));
    const canonicalOccupied = new Set(
      [...route.waitingPointIds, ...route.queuePointIds].map((id) => {
        const position = pointOf(route, id);
        return `${position.x},${position.y}`;
      }),
    );
    let navCount = 0;
    for (const cell of reachable) {
      const key = `${cell.x},${cell.y}`;
      const canonicalId = [...canonicalCells.entries()].find(([, position]) => position.x === cell.x && position.y === cell.y)?.[0];
      if (canonicalOccupied.has(key)) {
        expect(canonicalId).toBeDefined();
        expect(byId.has(canonicalId!)).toBe(true);
        // 该格不生成 nav 节点（无重复节点）。
        expect(byId.has(`nav_${String(cell.gx).padStart(2, "0")}_${String(cell.gy).padStart(2, "0")}`)).toBe(false);
        continue;
      }
      const navId = `nav_${String(cell.gx).padStart(2, "0")}_${String(cell.gy).padStart(2, "0")}`;
      navCount += 1;
      expect(byId.get(navId), `missing nav node ${navId}`).toEqual({ x: cell.x, y: cell.y });
    }
    expect(navCount).toBe(1391 - 6);
    expect(route.points.filter((point) => point.id.startsWith("nav_"))).toHaveLength(1391 - 6);
    for (const absent of REQUIRED_DEFAULT_NAV_ABSENT) expect(byId.has(absent)).toBe(false);
    // 抽查格式：2 位补零 gx_gy，顺序为 nav_<gx>_<gy>。
    expect(byId.get("nav_29_03")).toEqual({ x: 472, y: 56 });
    expect(byId.get("nav_30_03")).toEqual({ x: 488, y: 56 });
    expect(byId.get("nav_03_03")).toEqual({ x: 56, y: 56 });
    expect(byId.get("nav_56_23")).toEqual({ x: 904, y: 376 });
    // 4 邻域网格边：独立统计相邻可达格对数 = 2578；每个相邻对（跨格节点，含规范节点）都有边。
    const columns = 60;
    const reachableKeys = new Set(reachable.map((cell) => cell.gy * columns + cell.gx));
    let adjacentPairs = 0;
    for (const cell of reachable) {
      if (reachableKeys.has(cell.gy * columns + cell.gx + 1) && cell.gx + 1 < columns) {
        adjacentPairs += 1;
        // 东邻格
        const right = reachable.find((candidate) => candidate.gx === cell.gx + 1 && candidate.gy === cell.gy)!;
        const leftNodes = nodeIdsAt(cell, canonicalCells);
        const rightNodes = nodeIdsAt(right, canonicalCells);
        for (const a of leftNodes) for (const b of rightNodes) expect(hasEdge(route, a, b)).toBe(true);
      }
      if (reachableKeys.has((cell.gy + 1) * columns + cell.gx) && cell.gy + 1 < 44) {
        adjacentPairs += 1;
        const up = reachable.find((candidate) => candidate.gx === cell.gx && candidate.gy === cell.gy + 1)!;
        for (const a of nodeIdsAt(cell, canonicalCells)) for (const b of nodeIdsAt(up, canonicalCells)) expect(hasEdge(route, a, b)).toBe(true);
      }
    }
    expect(adjacentPairs).toBe(2578);
  });

  it("规范边全部存在（10 条静态边）；入口/出口与三货架接驳边精确", () => {
    const canonicalEdges: readonly (readonly [string, string])[] = [
      ["customer_entrance", "customer_center"],
      ["customer_exit", "customer_center"],
      ["customer_center", "customer_west"],
      ["customer_center", "customer_east"],
      ["customer_west", "shelf_access_snacks"],
      ["customer_east", "shelf_access_daily"],
      ["customer_east", "shelf_access_stationery"],
      ["customer_entrance", "customer_queue_01"],
      ["customer_queue_01", "customer_queue_02"],
      ["customer_queue_02", "customer_queue_03"],
    ];
    for (const [a, b] of canonicalEdges) expect(hasEdge(route, a, b), `missing canonical edge ${a}↔${b}`).toBe(true);

    // 入口/出口各连到最近 2 个避障可达格：(472,56)/(488,56) → nav_29_03 / nav_30_03。
    expect(edgeNeighbors(route, "customer_entrance")).toEqual([
      "customer_center",
      "customer_queue_01",
      "nav_29_03",
      "nav_30_03",
    ]);
    expect(edgeNeighbors(route, "customer_exit")).toEqual(["customer_center", "nav_29_03", "nav_30_03"]);

    // 货架访问点接驳：最近 2 个可直线到达（>=8px）的可达格。
    expect(edgeNeighbors(route, "shelf_access_snacks")).toEqual([
      "customer_west",
      "nav_14_23",
      "nav_15_23",
    ]);
    expect(edgeNeighbors(route, "shelf_access_daily")).toEqual([
      "customer_east",
      "nav_36_23",
      "nav_37_23",
    ]);
    expect(edgeNeighbors(route, "shelf_access_stationery")).toEqual([
      "customer_east",
      "nav_51_23",
      "nav_52_23",
    ]);

    // 边总数 = 2578 网格边 + 10 规范边 + 4 入口/出口接驳 + 6 货架接驳 = 2598（无重复）。
    expect(route.edges).toHaveLength(2578 + 10 + 4 + 6);
  });

  it("全部必需点从入口可达；路径确定且关键路径与旧静态路线一致；createCustomerJourney 可用", () => {
    expect(findCustomerRoutePath(route, "customer_entrance", "customer_exit")).toEqual([
      "customer_entrance",
      "customer_center",
      "customer_exit",
    ]);
    expect(findCustomerRoutePath(route, "customer_entrance", "shelf_access_snacks")).toEqual([
      "customer_entrance",
      "customer_center",
      "customer_west",
      "shelf_access_snacks",
    ]);
    expect(findCustomerRoutePath(route, "customer_entrance", "customer_queue_01")).toEqual([
      "customer_entrance",
      "customer_queue_01",
    ]);
    expect(findCustomerRoutePath(route, "customer_entrance", "customer_queue_03")).toEqual([
      "customer_entrance",
      "customer_queue_01",
      "customer_queue_02",
      "customer_queue_03",
    ]);
    expect(findCustomerRoutePath(route, "customer_entrance", "shelf_access_daily")).toEqual([
      "customer_entrance",
      "customer_center",
      "customer_east",
      "shelf_access_daily",
    ]);
    expect(findCustomerRoutePath(route, "customer_entrance", "shelf_access_stationery")).toEqual([
      "customer_entrance",
      "customer_center",
      "customer_east",
      "shelf_access_stationery",
    ]);
    // 同参数多次调用路径相同（BFS 邻接按 ID 排序，确定性）。
    for (const target of ["customer_exit", "customer_center", "customer_west", "customer_east", "shelf_access_snacks", "shelf_access_daily", "shelf_access_stationery"]) {
      const first = findCustomerRoutePath(route, "customer_entrance", target);
      expect(first).not.toBeNull();
      expect(findCustomerRoutePath(route, "customer_entrance", target)).toEqual(first);
    }
    // 闭环：货架 → 收银队列、队列 → 出口、收银台/出口可达。
    for (const access of route.shelfAccessPoints) {
      expect(findCustomerRoutePath(route, access.pointId, "customer_queue_01")).not.toBeNull();
      expect(findCustomerRoutePath(route, access.pointId, "customer_exit")).not.toBeNull();
      expect(findCustomerRoutePath(route, access.pointId, access.browsePointId)).not.toBeNull();
    }
    for (const queueId of route.queuePointIds) {
      expect(findCustomerRoutePath(route, queueId, "customer_exit")).not.toBeNull();
    }
    // createCustomerJourney 可用且路径稳定。
    const journey = createCustomerJourney(route, "customer_entrance", "shelf_access_snacks");
    expect(journey.path).toEqual(["customer_entrance", "customer_center", "customer_west", "shelf_access_snacks"]);
    expect(journey.targetIndex).toBe(0);
    expect(journey.segmentProgress).toBe(0);
    expect(createCustomerJourney(route, "customer_entrance", "shelf_access_snacks")).toEqual(journey);
    expect(createCustomerJourney(route, "customer_entrance", "customer_exit").path).toEqual([
      "customer_entrance",
      "customer_center",
      "customer_exit",
    ]);
  });

  it("确定性：重复调用深度相等；实例顺序（逆序/确定性置换）不影响输出；入参不被修改", () => {
    const before = JSON.stringify(defaultSnapshot);
    expect(buildDynamicCustomerRoute(defaultSnapshot, definition)).toEqual(route);
    expect(buildDynamicCustomerRoute(reversed(defaultSnapshot), definition)).toEqual(route);
    const interior = defaultSnapshot.instances.filter((instance) => instance.area === "interior");
    const exterior = defaultSnapshot.instances.filter((instance) => instance.area === "exterior");
    const permuted: StoreLayoutSnapshot = {
      schemaVersion: defaultSnapshot.schemaVersion,
      unlockedRegions: defaultSnapshot.unlockedRegions,
      instances: [...shuffled(interior, 2), ...shuffled(exterior, 5)],
    };
    expect(permuted.instances.map((instance) => instance.id)).not.toEqual(defaultSnapshot.instances.map((instance) => instance.id));
    expect(buildDynamicCustomerRoute(permuted, definition)).toEqual(route);
    expect(JSON.stringify(defaultSnapshot)).toBe(before);
  });

  it("既有 parseCustomerRoutesConfig 可接受默认动态路线（点/边避障、容器引用、队列/货架、连通性）", () => {
    // 旧解析器以 locations.json 的障碍（烘焙货架略宽）与 8px 净空校验；动态路线的 32px 净空应满足它。
    const parsed = parseCustomerRoutesConfig(
      { schemaVersion: 1, routes: [route] },
      (regionId: string) => PRODUCTION_GAME_CONFIG.getRegion(regionId),
      new Set(PRODUCTION_GAME_CONFIG.getShops().map((shop) => shop.id)),
      (shopId: string) => PRODUCTION_GAME_CONFIG.getShop(shopId).shelfContainerIds,
    );
    expect(parsed.routes).toHaveLength(1);
    const accepted = parsed.routes[0]!;
    expect(accepted.entrancePointId).toBe("customer_entrance");
    expect(accepted.queuePointIds).toEqual(route.queuePointIds);
    expect(accepted.shelfAccessPoints).toEqual(route.shelfAccessPoints);
    expect(accepted.points).toHaveLength(route.points.length);
    expect(accepted.edges).toHaveLength(route.edges.length);
    for (const access of accepted.shelfAccessPoints) {
      expect(findCustomerRoutePath(accepted, accepted.entrancePointId, access.pointId)).not.toBeNull();
      expect(findCustomerRoutePath(accepted, access.pointId, accepted.queuePointIds[0]!)).not.toBeNull();
    }
  });
});

/** 某格在路线中的节点 ID 列表（规范等候/队列点优先；否则 nav）。 */
function nodeIdsAt(cell: { gx: number; gy: number; x: number; y: number }, canonicalCells: ReadonlyMap<string, { x: number; y: number }>): string[] {
  const ids: string[] = [];
  for (const [id, position] of canonicalCells) {
    if (position.x === cell.x && position.y === cell.y) ids.push(id);
  }
  if (ids.length > 0) return ids;
  return [`nav_${String(cell.gx).padStart(2, "0")}_${String(cell.gy).padStart(2, "0")}`];
}

// ---------------------------------------------------------------------------------------------
// 移动/旋转货架
// ---------------------------------------------------------------------------------------------

describe("TASK-011C DynamicCustomerRoute 移动/旋转货架", () => {
  it("零食货架右移 7 格到 grid(16,26)：访问点/接驳边/导航路径随之改变，仍全图可达且满足 8px 净空", () => {
    const moved = replaceInstance(defaultSnapshot, "shelf_snacks_main", { gridX: 16, gridY: 26 });
    // 移动后的布局仍通过可达性确认门。
    expect(validateStoreLayoutAccessibility(moved, definition).ok).toBe(true);
    const base = buildDynamicCustomerRoute(defaultSnapshot, definition);
    const route = buildDynamicCustomerRoute(moved, definition);
    expectWellFormedRoute(route, moved);

    // 访问点从 (248,390) → (360,390)；最近可达格 (360,376)=nav_22_23，第二近 (344,376)=nav_21_23。
    expect(pointOf(route, "shelf_access_snacks")).toEqual({ x: 360, y: 390 });
    expect(pointOf(route, "shelf_access_snacks")).not.toEqual(pointOf(base, "shelf_access_snacks"));
    expect(edgeNeighbors(route, "shelf_access_snacks")).toEqual(["customer_west", "nav_21_23", "nav_22_23"]);
    expect(hasEdge(route, "shelf_access_snacks", "nav_15_23")).toBe(false);
    expect(hasEdge(route, "shelf_access_snacks", "nav_14_23")).toBe(false);
    // 其他两货架位置不变。
    expect(pointOf(route, "shelf_access_daily")).toEqual({ x: 592, y: 390 });
    expect(pointOf(route, "shelf_access_stationery")).toEqual({ x: 832, y: 390 });
    // 路径仍从入口经中心/西到达零食货架（规范边保持）。
    expect(findCustomerRoutePath(route, "customer_entrance", "shelf_access_snacks")).toEqual([
      "customer_entrance",
      "customer_center",
      "customer_west",
      "shelf_access_snacks",
    ]);
    expect(createCustomerJourney(route, "customer_entrance", "shelf_access_snacks").path).toEqual([
      "customer_entrance",
      "customer_center",
      "customer_west",
      "shelf_access_snacks",
    ]);
    // 路线整体不同（点位、桥接、等待点可能变化）。
    expect(route).not.toEqual(base);
    // 旧位置的 nav 节点 (248,376) 仍在，但不再与 shelf_access_snacks 直连。
    expect(pointOf(route, "nav_15_23")).toEqual({ x: 248, y: 376 });
  });

  it("零食货架旋转 90° 到 grid(19,15)：交互点变为 (278,344)，接驳/等候吸附/路径随布局重算且仍可达", () => {
    const rotated = replaceInstance(defaultSnapshot, "shelf_snacks_main", { gridX: 19, gridY: 15, rotation: 90 });
    const accessibility = validateStoreLayoutAccessibility(rotated, definition);
    expect(accessibility.ok).toBe(true);
    const snacksReport = accessibility.shelves.find((shelf) => shelf.instanceId === "shelf_snacks_main");
    expect(snacksReport?.interactionPoint).toEqual({ x: 278, y: 344, radius: 70 });
    expect(snacksReport?.reachCell).toEqual({ gx: 16, gy: 21, x: 264, y: 344 });

    const base = buildDynamicCustomerRoute(defaultSnapshot, definition);
    const route = buildDynamicCustomerRoute(rotated, definition);
    expectWellFormedRoute(route, rotated);
    expect(pointOf(route, "shelf_access_snacks")).toEqual({ x: 278, y: 344 });
    // 最近可直达格 (264,344)=nav_16_21；次近 (264,328) 恰好被重新吸附的 customer_west 占用 →
    // 接驳边连到 customer_west（与规范边去重），故邻接为 [customer_west, nav_16_21]。
    expect(pointOf(route, "customer_west")).toEqual({ x: 264, y: 328 });
    expect(edgeNeighbors(route, "shelf_access_snacks")).toEqual(["customer_west", "nav_16_21"]);
    // 旋转后的货架挡在旧 west 与 center 之间：center↔west 规范边被省略；west 仍经网格连通，且等候点互不相同。
    expect(hasEdge(route, "customer_center", "customer_west")).toBe(false);
    expect(hasEdge(route, "customer_center", "customer_east")).toBe(true);
    const waiting = route.waitingPointIds.map((id) => pointOf(route, id));
    expect(waiting).toEqual([{ x: 472, y: 328 }, { x: 264, y: 328 }, { x: 616, y: 328 }]);
    expect(new Set(waiting.map((position) => `${position.x},${position.y}`)).size).toBe(3);
    // 从入口到零食访问点仍可达：改走网格（旧 4 点规范路径经过被货架挡住的 center↔west 边）。
    const path = findCustomerRoutePath(route, "customer_entrance", "shelf_access_snacks");
    expect(path).not.toBeNull();
    expect(path![0]).toBe("customer_entrance");
    expect(path![path!.length - 1]).toBe("shelf_access_snacks");
    expect(path).not.toEqual(findCustomerRoutePath(base, "customer_entrance", "shelf_access_snacks"));
    expect(path!.length).toBeGreaterThan(4);
    // 西侧等候点经网格仍可到达入口/出口；所有货架访问点仍可达收银队列。
    expect(findCustomerRoutePath(route, "customer_entrance", "customer_west")).not.toBeNull();
    expect(findCustomerRoutePath(route, "customer_entrance", "customer_exit")).not.toBeNull();
    for (const access of route.shelfAccessPoints) {
      expect(findCustomerRoutePath(route, "customer_entrance", access.pointId)).not.toBeNull();
      expect(findCustomerRoutePath(route, access.pointId, "customer_queue_01")).not.toBeNull();
    }
  });
});

// ---------------------------------------------------------------------------------------------
// 自定义选项
// ---------------------------------------------------------------------------------------------

describe("TASK-011C DynamicCustomerRoute 选项与队列容量", () => {
  it("shopId/regionId 透传；自定义 entrancePoint 且省略 exitPoint → 出入口同点使用自定义坐标", () => {
    const customEntrance = { x: 520, y: 72 };
    const route = buildDynamicCustomerRoute(defaultSnapshot, definition, {
      shopId: "shop_branch",
      regionId: "scene_branch",
      entrancePoint: customEntrance,
    });
    expect(route.shopId).toBe("shop_branch");
    expect(route.regionId).toBe("scene_branch");
    expect(route.entrancePointId).toBe("customer_entrance");
    expect(route.exitPointId).toBe("customer_exit");
    expect(pointOf(route, "customer_entrance")).toEqual(customEntrance);
    expect(pointOf(route, "customer_exit")).toEqual(customEntrance);
    expectWellFormedRoute(route, defaultSnapshot);
    // 入口/出口接驳：跳过与端点重合的格 (520,72)，连到 (520,56)=nav_32_03 与 (504,72)=nav_31_04。
    expect(edgeNeighbors(route, "customer_entrance")).toEqual([
      "customer_center",
      "customer_queue_01",
      "nav_31_04",
      "nav_32_03",
    ]);
    expect(edgeNeighbors(route, "customer_exit")).toEqual(["customer_center", "nav_31_04", "nav_32_03"]);
    expect(pointOf(route, "nav_32_03")).toEqual({ x: 520, y: 56 });
    expect(pointOf(route, "nav_31_04")).toEqual({ x: 504, y: 72 });
    expect(pointOf(route, "customer_center")).toEqual({ x: 472, y: 328 });
    // 自定义入口在可达通道格上：BFS 分量不变 → 队列/货架与默认相同。
    expect(route.queuePointIds.map((id) => pointOf(route, id))).toEqual([
      { x: 728, y: 72 },
      { x: 760, y: 72 },
      { x: 792, y: 72 },
    ]);
    expect(pointOf(route, "shelf_access_snacks")).toEqual({ x: 248, y: 390 });
  });

  it("自定义 exitPoint(520,72)：出口点用自定义坐标并接驳最近避障格；规范 exit↔center 仍在", () => {
    const route = buildDynamicCustomerRoute(defaultSnapshot, definition, { exitPoint: { x: 520, y: 72 } });
    expect(pointOf(route, "customer_entrance")).toEqual({ x: 480, y: 64 });
    expect(pointOf(route, "customer_exit")).toEqual({ x: 520, y: 72 });
    expectWellFormedRoute(route, defaultSnapshot);
    expect(hasEdge(route, "customer_exit", "customer_center")).toBe(true);
    expect(edgeNeighbors(route, "customer_exit")).toEqual(["customer_center", "nav_31_04", "nav_32_03"]);
    expect(findCustomerRoutePath(route, "customer_entrance", "customer_exit")).toEqual([
      "customer_entrance",
      "customer_center",
      "customer_exit",
    ]);
    // 入口不变：仍接驳 nav_29_03 / nav_30_03。
    expect(edgeNeighbors(route, "customer_entrance")).toEqual([
      "customer_center",
      "customer_queue_01",
      "nav_29_03",
      "nav_30_03",
    ]);
    // 边总数不变：exit 接驳仍是 2 条。
    expect(route.edges).toHaveLength(2598);
  });

  it("扩展目录：新增可售货架容器 shop_shelf_drinks → 在定义货架顺序末尾生成 shelf_access_shelf_drinks，browsePointId=最近等候点，仍连通", () => {
    // 自定义 8×3（128×48）货架，交互点相对左下角 (64,-26) → 世界站位在货架正前方 26px。
    const drinksEntry: StoreModuleCatalogEntry = {
      id: "shelf_drinks",
      kind: "shelf",
      area: "interior",
      spaceId: "shop_floor",
      slotIds: [],
      displayName: "饮料货架",
      footprint: { cellsX: 8, cellsY: 3 },
      spriteAssetId: "shelf_snacks",
      artKey: "shelf_drinks",
      rotatable: true,
      productCategories: ["drinks"],
      shelfContainerId: "shop_shelf_drinks",
      interactionPoint: { x: 64, y: -26, radius: 70 },
      shelfCapacity: 40,
      shelfSpecCostCents: 0,
      shelfEnforceCategories: false,
      tags: [],
      effects: [],
    };
    const customDefinition: StoreLayoutDefinition = { ...definition, modules: [...definition.modules, drinksEntry] };
    // 放在 grid(20,30) → x=320..448, y=480..528（紧贴零食货架上方 y=480 但不重叠）。
    const drinksInstance: StoreModuleInstance = {
      id: "shelf_drinks_main",
      catalogId: "shelf_drinks",
      kind: "shelf",
      area: "interior",
      spaceId: "shop_floor",
      slotId: null,
      gridX: 20,
      gridY: 30,
      rotation: 0,
      level: 1,
    };
    const customSnapshot: StoreLayoutSnapshot = { schemaVersion: defaultSnapshot.schemaVersion, unlockedRegions: defaultSnapshot.unlockedRegions, instances: [...defaultSnapshot.instances, drinksInstance] };

    // 可达性：新货架交互点 (384,454) 有效，站位 (392,440)=gx24,gy27。
    const accessibility = validateStoreLayoutAccessibility(customSnapshot, customDefinition);
    expect(accessibility.ok).toBe(true);
    expect(accessibility.issues).toEqual([]);
    expect(accessibility.shelves.map((shelf) => shelf.instanceId)).toEqual([
      "shelf_daily_main",
      "shelf_drinks_main",
      "shelf_snacks_main",
      "shelf_stationery_main",
    ]);
    expect(accessibility.shelves.find((shelf) => shelf.instanceId === "shelf_drinks_main")).toMatchObject({
      catalogId: "shelf_drinks",
      containerId: "shop_shelf_drinks",
      displayName: "饮料货架",
      interactionPoint: { x: 384, y: 454, radius: 70 },
      reachCell: { gx: 24, gy: 27, x: 392, y: 440 },
    });

    const route = buildDynamicCustomerRoute(customSnapshot, customDefinition);
    // 定义货架顺序：snacks → daily → stationery → 自定义 drinks。
    expect(route.shelfAccessPoints).toEqual([
      { containerId: "shop_shelf_snacks", pointId: "shelf_access_snacks", browsePointId: "customer_west" },
      { containerId: "shop_shelf_daily", pointId: "shelf_access_daily", browsePointId: "customer_east" },
      { containerId: "shop_shelf_stationery", pointId: "shelf_access_stationery", browsePointId: "customer_east" },
      { containerId: "shop_shelf_drinks", pointId: "shelf_access_shelf_drinks", browsePointId: "customer_west" },
    ]);
    expect(pointOf(route, "shelf_access_shelf_drinks")).toEqual({ x: 384, y: 454 });
    // 自定义货架不套用旧静态 browse 规范边；只经最近避障格接驳入网格：最近 (392,440)=nav_24_27，
    // 次近 (408,440)=nav_25_27（(392,424) 更远，排第 3）。
    expect(edgeNeighbors(route, "shelf_access_shelf_drinks")).toEqual(["nav_24_27", "nav_25_27"]);
    expect(hasEdge(route, "shelf_access_shelf_drinks", "customer_west")).toBe(false);
    expect(findCustomerRoutePath(route, "customer_entrance", "shelf_access_shelf_drinks")).not.toBeNull();
    expect(findCustomerRoutePath(route, "shelf_access_shelf_drinks", "customer_queue_01")).not.toBeNull();
  });

  it("queueCapacity=2：队列点 2 个（728,72 / 760,72），原第三格改为 nav_49_04；其余可达", () => {
    expect(validateStoreLayoutAccessibility(defaultSnapshot, definition, { queueCapacity: 2 }).ok).toBe(true);
    const route = buildDynamicCustomerRoute(defaultSnapshot, definition, { queueCapacity: 2 });
    expect(route.queuePointIds).toEqual(["customer_queue_01", "customer_queue_02"]);
    expect(route.queuePointIds.map((id) => pointOf(route, id))).toEqual([
      { x: 728, y: 72 },
      { x: 760, y: 72 },
    ]);
    expectWellFormedRoute(route, defaultSnapshot);
    // 未被队列占用的 (792,72) 恢复为普通 nav 节点，并参与网格边：与 (776,72)=nav_48_04 相邻；
    // customer_queue_02 在 (760,72)，与 (776,72) 相邻，(792,72) 需经 nav_48_04 一步到达。
    expect(pointOf(route, "nav_49_04")).toEqual({ x: 792, y: 72 });
    expect(pointOf(route, "nav_48_04")).toEqual({ x: 776, y: 72 });
    expect(hasEdge(route, "customer_queue_02", "nav_48_04")).toBe(true);
    expect(hasEdge(route, "nav_48_04", "nav_49_04")).toBe(true);
    expect(findCustomerRoutePath(route, "customer_queue_02", "nav_49_04")).toEqual([
      "customer_queue_02",
      "nav_48_04",
      "nav_49_04",
    ]);
    // 不再有 queue_03 / 相关规范边。
    const ids = new Set(route.points.map((point) => point.id));
    expect(ids.has("customer_queue_03")).toBe(false);
    expect(hasEdge(route, "customer_queue_02", "customer_queue_03")).toBe(false);
    // 点总数不变（1391 个可达格各一个节点 + 入口/出口 + 3 货架访问点 = 1396）；占用格 = 3 等候 + 2 队列
    // → nav 节点 1386。边少一条（queue_02↔queue_03 不存在）→ 2597。
    expect(route.points).toHaveLength(1396);
    expect(route.points.filter((point) => point.id.startsWith("nav_"))).toHaveLength(1386);
    expect(route.edges).toHaveLength(2597);
    expect(findCustomerRoutePath(route, "customer_entrance", "customer_queue_02")).toEqual([
      "customer_entrance",
      "customer_queue_01",
      "customer_queue_02",
    ]);
  });

  it("queueCapacity=4：队列点 4 个（696,728,760,792 均在 y=72，两两 >=32px）；(696,72) 格不再生成 nav", () => {
    expect(validateStoreLayoutAccessibility(defaultSnapshot, definition, { queueCapacity: 4 }).ok).toBe(true);
    const route = buildDynamicCustomerRoute(defaultSnapshot, definition, { queueCapacity: 4 });
    expect(route.queuePointIds).toEqual([
      "customer_queue_01",
      "customer_queue_02",
      "customer_queue_03",
      "customer_queue_04",
    ]);
    const positions = route.queuePointIds.map((id) => pointOf(route, id));
    expect(positions).toEqual([
      { x: 696, y: 72 },
      { x: 728, y: 72 },
      { x: 760, y: 72 },
      { x: 792, y: 72 },
    ]);
    for (let i = 0; i < positions.length; i += 1) {
      for (let j = i + 1; j < positions.length; j += 1) {
        expect(Math.hypot(positions[i]!.x - positions[j]!.x, positions[i]!.y - positions[j]!.y)).toBeGreaterThanOrEqual(32);
      }
    }
    expectWellFormedRoute(route, defaultSnapshot);
    const byId = pointMap(route);
    expect(byId.has("nav_43_04")).toBe(false);
    expect(byId.has("nav_45_04")).toBe(false);
    expect(byId.has("nav_47_04")).toBe(false);
    expect(byId.has("nav_49_04")).toBe(false);
    // 相邻格仍有网格边（如 (696,72) 与 (696,56)=nav_43_03、(712,72)=nav_44_04）。
    expect(hasEdge(route, "customer_queue_01", "nav_43_03")).toBe(true);
    expect(hasEdge(route, "customer_queue_01", "nav_44_04")).toBe(true);
    // 队列链 + 入口 → queue_01 + 入口/出口接驳 + 三货架接驳仍在：边数 = 2578 + (10 + 3) + 4 + 6 = 2601？
    // 规范边固定 10 条（entry-center、exit-center、center-west、center-east、west-snacks、east-daily、
    // east-stationery、entry-queue_01）+ 队列链 3 条（01-02、02-03、03-04）= 11；故 2578 + 11 + 4 + 6 = 2599。
    expect(hasEdge(route, "customer_queue_03", "customer_queue_04")).toBe(true);
    expect(route.edges).toHaveLength(2599);
    expect(findCustomerRoutePath(route, "customer_entrance", "customer_queue_04")).toEqual([
      "customer_entrance",
      "customer_queue_01",
      "customer_queue_02",
      "customer_queue_03",
      "customer_queue_04",
    ]);
    // 点总数仍为 1396（1391 网格节点 + 入口/出口 + 3 货架访问点），其中 4 个队列格不再生成 nav → nav 1384。
    expect(route.points).toHaveLength(1396);
    expect(route.points.filter((point) => point.id.startsWith("nav_"))).toHaveLength(1384);
  });
});

// ---------------------------------------------------------------------------------------------
// 非法布局与边界
// ---------------------------------------------------------------------------------------------

describe("TASK-011C DynamicCustomerRoute 非法布局抛错 / 边界", () => {
  it("装饰盖住零食货架交互点（可达性为 INTERACTION_BLOCKED）：抛 DYNAMIC_ROUTE_SHELF_UNREACHABLE:shelf_snacks_main", () => {
    const snapshot = withInstances(defaultSnapshot, interiorDeco("deco_plant_on_snacks_ip", "deco_plant", 15, 24));
    expect(validateStoreLayoutAccessibility(snapshot, definition).ok).toBe(false);
    expect(errorMessageOf(() => buildDynamicCustomerRoute(snapshot, definition))).toBe(
      "DYNAMIC_ROUTE_SHELF_UNREACHABLE:shelf_snacks_main",
    );
  });

  it("文具货架被窄缝围住（可达性为 ACCESS_SHELF_UNREACHABLE）：抛 DYNAMIC_ROUTE_SHELF_UNREACHABLE:shelf_stationery_main", () => {
    // 与可达性测试相同的围栏：横栏 3 块 + 竖栏 5 块（deco_rug，竖栏 rotation=90）。
    const barriers: StoreModuleInstance[] = [
      interiorDeco("enclosure_h_0", "deco_rug", 44, 18),
      interiorDeco("enclosure_h_1", "deco_rug", 48, 18),
      interiorDeco("enclosure_h_2", "deco_rug", 52, 18),
      interiorDeco("enclosure_v_3", "deco_rug", 44, 21, 90),
      interiorDeco("enclosure_v_4", "deco_rug", 44, 25, 90),
      interiorDeco("enclosure_v_5", "deco_rug", 44, 29, 90),
      interiorDeco("enclosure_v_6", "deco_rug", 44, 33, 90),
      interiorDeco("enclosure_v_7", "deco_rug", 44, 37, 90),
    ];
    const enclosed = withInstances(defaultSnapshot, ...barriers);
    const report = validateStoreLayoutAccessibility(enclosed, definition);
    expect(report.issues.map((issue) => issue.code)).toEqual(["ACCESS_SHELF_UNREACHABLE"]);
    expect(errorMessageOf(() => buildDynamicCustomerRoute(enclosed, definition))).toBe(
      "DYNAMIC_ROUTE_SHELF_UNREACHABLE:shelf_stationery_main",
    );
  });

  it("全宽屏障 48px 开口：三货架不可达；按目录货架顺序首个失败 → DYNAMIC_ROUTE_SHELF_UNREACHABLE:shelf_snacks_main", () => {
    const barriers: StoreModuleInstance[] = [];
    let index = 0;
    for (let gridX = 2; gridX < 38; gridX += 3) {
      barriers.push(interiorDeco(`barrier_l_${index}`, "deco_rug", gridX, 16, 90));
      index += 1;
    }
    barriers.push(interiorDeco(`barrier_l_${index}`, "deco_signboard", 38, 16, 90));
    index += 1;
    for (let gridX = 42; gridX < 57; gridX += 3) {
      barriers.push(interiorDeco(`barrier_r_${index}`, "deco_rug", gridX, 16, 90));
      index += 1;
    }
    barriers.push(interiorDeco(`barrier_r_${index}`, "deco_signboard", 57, 16, 90));
    const snapshot = withInstances(defaultSnapshot, ...barriers);
    const report = validateStoreLayoutAccessibility(snapshot, definition);
    expect(report.issues.map((issue) => issue.code)).toEqual([
      "ACCESS_SHELF_UNREACHABLE",
      "ACCESS_SHELF_UNREACHABLE",
      "ACCESS_SHELF_UNREACHABLE",
    ]);
    expect(errorMessageOf(() => buildDynamicCustomerRoute(snapshot, definition))).toBe(
      "DYNAMIC_ROUTE_SHELF_UNREACHABLE:shelf_snacks_main",
    );
  });

  it("出口被收银台堵住（不可达）：抛 DYNAMIC_ROUTE_DISCONNECTED:customer_exit", () => {
    const exitInsideCounter: DynamicCustomerRouteOptions = { exitPoint: { x: 755, y: 145 } };
    const report = validateStoreLayoutAccessibility(defaultSnapshot, definition, exitInsideCounter);
    expect(report.issues.map((issue) => issue.code)).toEqual(["ACCESS_EXIT_BLOCKED"]);
    expect(errorMessageOf(() => buildDynamicCustomerRoute(defaultSnapshot, definition, exitInsideCounter))).toBe(
      "DYNAMIC_ROUTE_DISCONNECTED:customer_exit",
    );
  });

  it("缺失一个目录货架：不抛错，只为存在的货架容器生成 shelfAccessPoints（可达性会报 ACCESS_SHELF_MISSING）", () => {
    const snapshot = withoutInstance(defaultSnapshot, "shelf_daily_main");
    expect(validateStoreLayoutAccessibility(snapshot, definition).issues.map((issue) => issue.code)).toEqual([
      "ACCESS_SHELF_MISSING",
    ]);
    const route = buildDynamicCustomerRoute(snapshot, definition);
    expect(route.shelfAccessPoints).toEqual([
      { containerId: "shop_shelf_snacks", pointId: "shelf_access_snacks", browsePointId: "customer_west" },
      { containerId: "shop_shelf_stationery", pointId: "shelf_access_stationery", browsePointId: "customer_east" },
    ]);
    expectWellFormedRoute(route, snapshot);
    const ids = new Set(route.points.map((point) => point.id));
    expect(ids.has("shelf_access_daily")).toBe(false);
    expect(ids.has("nav_36_23")).toBe(true); // 旧日用品货架站位格恢复为普通网格节点
    // 移除日用品货架后其占地不再是障碍：可达格 1391 → 1525；点 = 1525 网格节点 + 2 出入口 + 2 货架访问点 = 1529；
    // 边 = 网格相邻对 2865 + 规范边 9（原 10 条去掉 east↔daily）+ 入口/出口接驳 4 + 货架接驳 4 = 2882。
    expect(route.points).toHaveLength(1529);
    expect(route.edges).toHaveLength(2882);
    for (const access of route.shelfAccessPoints) {
      expect(findCustomerRoutePath(route, "customer_entrance", access.pointId)).not.toBeNull();
      expect(findCustomerRoutePath(route, access.pointId, "customer_queue_01")).not.toBeNull();
    }
    expect(findCustomerRoutePath(route, "customer_entrance", "shelf_access_snacks")).toEqual([
      "customer_entrance",
      "customer_center",
      "customer_west",
      "shelf_access_snacks",
    ]);
  });

  it("队列被堵到只剩 2 个候位点（可达性报 QUEUE_BLOCKED）：不抛错，queuePointIds 只含实际选出的 2 个且仍连通", () => {
    const snapshot = withInstances(defaultSnapshot, interiorDeco("queue_rug_blocker", "deco_rug", 46, 3));
    const report = validateStoreLayoutAccessibility(snapshot, definition);
    expect(report.issues.map((issue) => issue.code)).toEqual(["ACCESS_QUEUE_BLOCKED"]);
    expect(report.queueCells.map((cell) => [cell.x, cell.y])).toEqual([[696, 56], [696, 72]]);

    const route = buildDynamicCustomerRoute(snapshot, definition);
    expect(route.queuePointIds).toEqual(["customer_queue_01", "customer_queue_02"]);
    expect(route.queuePointIds.map((id) => pointOf(route, id))).toEqual([
      { x: 696, y: 56 },
      { x: 696, y: 72 },
    ]);
    // 与可达性报告一致：queue_01/02 使用同一对候位格。
    expectWellFormedRoute(route, snapshot);
    expect(findCustomerRoutePath(route, "customer_entrance", "customer_queue_01")).toEqual([
      "customer_entrance",
      "customer_queue_01",
    ]);
    expect(findCustomerRoutePath(route, "customer_entrance", "customer_queue_02")).toEqual([
      "customer_entrance",
      "customer_queue_01",
      "customer_queue_02",
    ]);
    expect(findCustomerRoutePath(route, "customer_queue_02", "customer_exit")).not.toBeNull();
    // 校验确实没有 queue_03。
    expect(route.points.some((point) => point.id === "customer_queue_03")).toBe(false);
  });
});

// ---------------------------------------------------------------------------------------------
// 旧静态路线兼容
// ---------------------------------------------------------------------------------------------

describe("TASK-011C DynamicCustomerRoute 旧默认静态路线兼容（存档恢复/旧行程）", () => {
  interface RawStaticRoute {
    readonly entrancePointId: string;
    readonly exitPointId: string;
    readonly waitingPointIds: readonly string[];
    readonly queuePointIds: readonly string[];
    readonly shelfAccessPoints: readonly { readonly containerId: string; readonly pointId: string; readonly browsePointId: string }[];
    readonly points: readonly { readonly id: string; readonly position: { readonly x: number; readonly y: number } }[];
    readonly edges: readonly { readonly fromId: string; readonly toId: string }[];
  }
  const rawRoutes = JSON.parse(readFileSync("assets/resources/configs/customer_routes.json", "utf8")) as {
    routes: RawStaticRoute[];
  };
  const staticRoute = rawRoutes.routes[0]!;
  const staticDefinition = staticRoute as unknown as CustomerRouteDefinition;
  const dynamic = buildDynamicCustomerRoute(defaultSnapshot, definition);

  it("静态配置原始规范边（10 条）：动态路线中每条都有直接边，且 findCustomerRoutePath 返回 [from,to]", () => {
    expect(staticRoute.edges.map((edge) => `${edge.fromId}->${edge.toId}`)).toEqual([
      "customer_entrance->customer_center",
      "customer_exit->customer_center",
      "customer_center->customer_west",
      "customer_center->customer_east",
      "customer_west->shelf_access_snacks",
      "customer_east->shelf_access_daily",
      "customer_east->shelf_access_stationery",
      "customer_entrance->customer_queue_01",
      "customer_queue_01->customer_queue_02",
      "customer_queue_02->customer_queue_03",
    ]);
    for (const edge of staticRoute.edges) {
      expect(hasEdge(dynamic, edge.fromId, edge.toId), `missing static edge ${edge.fromId}->${edge.toId}`).toBe(true);
      expect(findCustomerRoutePath(dynamic, edge.fromId, edge.toId)).toEqual([edge.fromId, edge.toId]);
      expect(createCustomerJourney(dynamic, edge.fromId, edge.toId).path).toEqual([edge.fromId, edge.toId]);
      // 旧静态路线自身当然也接受该边。
      expect(findCustomerRoutePath(staticDefinition, edge.fromId, edge.toId)).toEqual([edge.fromId, edge.toId]);
    }
  });

  it("旧静态全部点对：动态路线与旧静态路线的最短点 ID 序列一致（新增网格不改变旧行程路径）", () => {
    const staticIds = staticRoute.points.map((point) => point.id);
    expect(staticIds).toEqual([
      "customer_entrance",
      "customer_exit",
      "customer_center",
      "customer_west",
      "customer_east",
      "shelf_access_snacks",
      "shelf_access_daily",
      "shelf_access_stationery",
      "customer_queue_01",
      "customer_queue_02",
      "customer_queue_03",
    ]);
    for (const fromId of staticIds) {
      // 旧静态每个点都应存在于动态路线。
      expect(pointOf(dynamic, fromId), `dynamic missing static point ${fromId}`).toBeDefined();
      for (const toId of staticIds) {
        const legacyPath = findCustomerRoutePath(staticDefinition, fromId, toId);
        expect(legacyPath, `static path missing ${fromId}->${toId}`).not.toBeNull();
        const dynamicPath = findCustomerRoutePath(dynamic, fromId, toId);
        expect(dynamicPath, `dynamic path missing ${fromId}->${toId}`).toEqual(legacyPath);
        expect(createCustomerJourney(dynamic, fromId, toId).path).toEqual(legacyPath);
      }
    }
  });

  it("旧静态货架/等候/队列点均存在且可从入口/收银队列到达；旧顾客行程示例可用", () => {
    for (const access of staticRoute.shelfAccessPoints) {
      // 旧静态容器 → 动态规范访问点 ID（三个默认可售货架沿用旧 ID）。
      const expectedPointId =
        access.containerId === "shop_shelf_snacks"
          ? "shelf_access_snacks"
          : access.containerId === "shop_shelf_daily"
            ? "shelf_access_daily"
            : "shelf_access_stationery";
      expect(access.pointId).toBe(expectedPointId);
      expect(pointOf(dynamic, expectedPointId)).toBeDefined();
      expect(findCustomerRoutePath(dynamic, "customer_entrance", expectedPointId)).not.toBeNull();
      expect(findCustomerRoutePath(dynamic, expectedPointId, "customer_queue_01")).not.toBeNull();
      expect(findCustomerRoutePath(dynamic, expectedPointId, access.browsePointId)).not.toBeNull();
    }
    for (const queueId of staticRoute.queuePointIds) {
      expect(findCustomerRoutePath(dynamic, "customer_entrance", queueId)).not.toBeNull();
      expect(findCustomerRoutePath(dynamic, queueId, staticRoute.exitPointId)).not.toBeNull();
    }
    for (const waitingId of staticRoute.waitingPointIds) {
      expect(findCustomerRoutePath(dynamic, "customer_entrance", waitingId)).not.toBeNull();
      expect(findCustomerRoutePath(dynamic, waitingId, staticRoute.exitPointId)).not.toBeNull();
    }
    // 典型旧行程：入口 → 零食货架；入口 → 日用品货架；入口 → 出口；入口 → 队列 → 结账离店。
    const toSnacks = createCustomerJourney(dynamic, "customer_entrance", "shelf_access_snacks");
    expect(toSnacks.path).toEqual(["customer_entrance", "customer_center", "customer_west", "shelf_access_snacks"]);
    const toDaily = createCustomerJourney(dynamic, "customer_entrance", "shelf_access_daily");
    expect(toDaily.path).toEqual(["customer_entrance", "customer_center", "customer_east", "shelf_access_daily"]);
    const toExit = createCustomerJourney(dynamic, "customer_entrance", "customer_exit");
    expect(toExit.path).toEqual(["customer_entrance", "customer_center", "customer_exit"]);
    const exitFromShelf = createCustomerJourney(dynamic, "shelf_access_daily", "customer_exit");
    expect(exitFromShelf.path).toEqual(["shelf_access_daily", "customer_east", "customer_center", "customer_exit"]);
    // 旧静态入口/出口 ID 与动态路线一致（同名 ID 可直接沿用旧存档的行程点）。
    expect(dynamic.entrancePointId).toBe(staticRoute.entrancePointId);
    expect(dynamic.exitPointId).toBe(staticRoute.exitPointId);
  });
});

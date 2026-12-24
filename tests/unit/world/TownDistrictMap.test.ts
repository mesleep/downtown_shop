import { describe, expect, it } from "vitest";
import {
  getRegionWorldSize,
  isWalkablePosition,
  type RegionDefinition,
  type RoadDefinition,
} from "../../../assets/scripts/domain/world/RegionDefinition";
import { getDoorVisualRect } from "../../../assets/scripts/domain/world/DoorPortal";
import { PRODUCTION_GAME_CONFIG } from "../../fixtures/config/ProductionConfigFixture";

const TILE = 32;
const STREET = PRODUCTION_GAME_CONFIG.getRegion("scene_old_street");
const ROADS = STREET.roads ?? [];
const ROAD_BY_ID = new Map(ROADS.map((road) => [road.id, road]));
const WORLD = getRegionWorldSize(STREET);

interface RectLike {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

interface GridPoint {
  readonly x: number;
  readonly y: number;
}

interface Cell {
  readonly col: number;
  readonly row: number;
}

/** 开区间重叠：贴边不算重叠（与碰撞/出生点校验一致）。 */
function rectsOverlap(a: RectLike, b: RectLike): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

function rectContains(outer: RectLike, inner: RectLike): boolean {
  return (
    inner.x >= outer.x &&
    inner.y >= outer.y &&
    inner.x + inner.width <= outer.x + outer.width &&
    inner.y + inner.height <= outer.y + outer.height
  );
}

function intersectRects(a: RectLike, b: RectLike): RectLike | null {
  const left = Math.max(a.x, b.x);
  const bottom = Math.max(a.y, b.y);
  const right = Math.min(a.x + a.width, b.x + b.width);
  const top = Math.min(a.y + a.height, b.y + b.height);
  if (right <= left || top <= bottom) return null;
  return { x: left, y: bottom, width: right - left, height: top - bottom };
}

function pointInRect(point: GridPoint, rect: RectLike): boolean {
  return (
    point.x >= rect.x &&
    point.x <= rect.x + rect.width &&
    point.y >= rect.y &&
    point.y <= rect.y + rect.height
  );
}

const WORLD_RECT: RectLike = { x: 0, y: 0, width: WORLD.width, height: WORLD.height };

function cellOf(position: GridPoint): Cell {
  return { col: Math.floor(position.x / TILE), row: Math.floor(position.y / TILE) };
}

function cellCenter(cell: Cell): GridPoint {
  return { x: cell.col * TILE + TILE / 2, y: cell.row * TILE + TILE / 2 };
}

function cellKey(cell: Cell): string {
  return `${cell.col},${cell.row}`;
}

function isCellWalkable(cell: Cell, region: RegionDefinition = STREET): boolean {
  if (cell.col < 0 || cell.row < 0) return false;
  if (cell.col * TILE >= getRegionWorldSize(region).width) return false;
  if (cell.row * TILE >= getRegionWorldSize(region).height) return false;
  return isWalkablePosition(region, cellCenter(cell));
}

/**
 * 32px 栅格 BFS：只走格子中心点，且用玩家真实碰撞盒（14×10）判断可站立；
 * allowed 可进一步限制允许进入的格子（道路拓扑测试用来限定只能走道路/门前连接段）。
 */
function findPath(
  start: Cell,
  goal: Cell,
  allowed?: (cell: Cell, center: GridPoint) => boolean,
  region: RegionDefinition = STREET,
): Cell[] | null {
  if (!isCellWalkable(start, region) || !isCellWalkable(goal, region)) return null;
  if (allowed !== undefined && !allowed(start, cellCenter(start))) return null;
  const previous = new Map<string, Cell | null>();
  previous.set(cellKey(start), null);
  const queue: Cell[] = [start];
  let head = 0;
  while (head < queue.length) {
    const current = queue[head];
    head += 1;
    if (current === undefined) break;
    if (current.col === goal.col && current.row === goal.row) {
      const path: Cell[] = [];
      let cursor: Cell | null = current;
      while (cursor !== null) {
        path.push(cursor);
        cursor = previous.get(cellKey(cursor)) ?? null;
      }
      path.reverse();
      return path;
    }
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const next: Cell = { col: current.col + dx, row: current.row + dy };
      if (!isCellWalkable(next, region)) continue;
      if (allowed !== undefined && !allowed(next, cellCenter(next))) continue;
      const key = cellKey(next);
      if (previous.has(key)) continue;
      previous.set(key, current);
      queue.push(next);
    }
  }
  return null;
}

function expectAdjacentPath(path: readonly Cell[]): void {
  for (let index = 1; index < path.length; index += 1) {
    const previous = path[index - 1]!;
    const current = path[index]!;
    expect(Math.abs(current.col - previous.col) + Math.abs(current.row - previous.row)).toBe(1);
  }
}

/** 主街北侧自店门前连接段（人行前坪）与南侧批发部门前连接段；仅用于道路受限 BFS。 */
const SHOP_CONNECTOR: RectLike = { x: 672, y: 768, width: 64, height: 128 };
const WHOLESALE_CONNECTOR: RectLike = { x: 1312, y: 352, width: 64, height: 64 };

const allowedOnRoads = (_cell: Cell, center: GridPoint): boolean =>
  ROADS.some((road) => pointInRect(center, road)) ||
  pointInRect(center, SHOP_CONNECTOR) ||
  pointInRect(center, WHOLESALE_CONNECTOR);

describe("TASK-012A 老城街区地图：尺寸、道路拓扑、障碍净空与绕行路线", () => {
  it("地图尺寸：街道 64×48×32 = 2048×1536，自店 30×22、市场 42×26 保持不变", () => {
    expect(STREET).toMatchObject({
      id: "scene_old_street",
      displayName: "老城街区",
      sceneName: "OldStreet",
      gridWidth: 64,
      gridHeight: 48,
      tileSize: 32,
    });
    expect(WORLD).toEqual({ width: 2048, height: 1536 });
    expect(getRegionWorldSize(PRODUCTION_GAME_CONFIG.getRegion("scene_shop"))).toEqual({ width: 960, height: 704 });
    expect(getRegionWorldSize(PRODUCTION_GAME_CONFIG.getRegion("scene_market"))).toEqual({ width: 1344, height: 832 });
  });

  it("道路带精确坐标（世界 y-up）：东西/南北主街、北/南横街、西侧支路均在世界内且无碰撞语义", () => {
    const expectedRoads: readonly RoadDefinition[] = [
      { id: "main_ew", displayName: "东西主街", x: 0, y: 640, width: 2048, height: 128 },
      { id: "main_ns", displayName: "南北主街", x: 960, y: 0, width: 128, height: 1536 },
      { id: "north_lane", displayName: "北侧横街", x: 256, y: 1088, width: 1280, height: 128 },
      { id: "south_lane", displayName: "南侧横街", x: 256, y: 224, width: 1536, height: 128 },
      { id: "west_lane", displayName: "西侧支路", x: 320, y: 288, width: 192, height: 928 },
    ];
    expect(ROADS).toEqual(expectedRoads);
    for (const road of ROADS) {
      expect(rectContains(WORLD_RECT, road), road.id).toBe(true);
    }
    // 自店/市场没有道路带；街道道路不进入障碍列表、不产生实体碰撞。
    expect(PRODUCTION_GAME_CONFIG.getRegion("scene_shop").roads ?? []).toEqual([]);
    expect(PRODUCTION_GAME_CONFIG.getRegion("scene_market").roads ?? []).toEqual([]);
    expect(STREET.obstacles.some((obstacle) => ROAD_BY_ID.has(obstacle.id))).toBe(false);
  });

  it("道路两两相交恰好 6 处：1 个中央十字主路口 + 南北主街/西侧支路分别与三条横街的交叉/T 字路口", () => {
    const intersections: Array<{ ids: string; rect: RectLike }> = [];
    for (let i = 0; i < ROADS.length; i += 1) {
      for (let j = i + 1; j < ROADS.length; j += 1) {
        const a = ROADS[i]!;
        const b = ROADS[j]!;
        const rect = intersectRects(a, b);
        if (rect !== null) intersections.push({ ids: `${a.id}×${b.id}`, rect });
      }
    }
    const expected: Record<string, RectLike> = {
      "main_ew×main_ns": { x: 960, y: 640, width: 128, height: 128 },
      "main_ns×north_lane": { x: 960, y: 1088, width: 128, height: 128 },
      "main_ns×south_lane": { x: 960, y: 224, width: 128, height: 128 },
      "main_ew×west_lane": { x: 320, y: 640, width: 192, height: 128 },
      "north_lane×west_lane": { x: 320, y: 1088, width: 192, height: 128 },
      "south_lane×west_lane": { x: 320, y: 288, width: 192, height: 64 },
    };
    expect(intersections).toHaveLength(6);
    expect(new Set(intersections.map((entry) => entry.ids))).toEqual(new Set(Object.keys(expected)));
    for (const entry of intersections) {
      expect(entry.rect, entry.ids).toEqual(expected[entry.ids]);
    }
    // 中央主路口 128×128；其余为 128×128 / 192×128 / 192×64 的交叉或 T 字口。
    const major = intersections.find((entry) => entry.ids === "main_ew×main_ns")!;
    expect(major.rect).toEqual({ x: 960, y: 640, width: 128, height: 128 });
    expect((major.rect.width * major.rect.height)).toBe(16384);
  });

  it("障碍清单：9 栋固定建筑 + 公告栏 + 2 个运行时店面实体，全部为实心且完全位于世界内", () => {
    const expected: ReadonlyArray<readonly [string, number, number, number, number, string, string]> = [
      ["shop_building", 544, 896, 320, 192, "building", "小城杂货店"],
      ["wholesale_building", 1184, 416, 384, 224, "building", "农贸批发部"],
      ["building_coop", 72, 832, 224, 224, "building", "供销社"],
      ["building_post", 576, 1232, 248, 192, "building", "邮电所"],
      ["building_barber", 1120, 800, 248, 240, "building", "老街理发店"],
      ["building_breakfast", 72, 440, 216, 168, "building", "早点铺"],
      ["building_photo", 1180, 32, 228, 168, "building", "老照相馆"],
      ["building_hardware", 1680, 800, 250, 224, "building", "五金杂货铺"],
      ["building_residence_a", 584, 440, 240, 168, "building", "居民楼A"],
      ["building_tailor", 1680, 440, 224, 168, "building", "裁缝铺"],
      ["building_residence_b", 1440, 32, 220, 168, "building", "居民楼B"],
      ["notice_board", 892, 808, 44, 56, "notice_board", "老街公告栏"],
    ];
    expect(STREET.obstacles.map((obstacle) => obstacle.id)).toEqual(expected.map((entry) => entry[0]));
    for (const [id, x, y, width, height, kind, displayName] of expected) {
      const obstacle = STREET.obstacles.find((candidate) => candidate.id === id);
      expect(obstacle, id).toMatchObject({ x, y, width, height, kind, displayName });
      expect(rectContains(WORLD_RECT, obstacle!), id).toBe(true);
    }
    // 不额外添加装饰小树/路灯等碰撞体，避免挤占路线。
    expect(STREET.obstacles.every((obstacle) => obstacle.kind === "building" || obstacle.kind === "notice_board")).toBe(true);
  });

  it("无任何障碍与道路重叠；道路之间按设计重叠形成路口", () => {
    for (const obstacle of STREET.obstacles) {
      for (const road of ROADS) {
        expect(
          rectsOverlap(obstacle, road),
          `${obstacle.id} 不得压占道路 ${road.id}`,
        ).toBe(false);
      }
    }
    expect(rectsOverlap(ROAD_BY_ID.get("main_ew")!, ROAD_BY_ID.get("main_ns")!)).toBe(true);
    expect(rectsOverlap(ROAD_BY_ID.get("west_lane")!, ROAD_BY_ID.get("main_ew")!)).toBe(true);
  });

  it("出生点与门前站位净空：所有 spawn/门锚点可站立、不压障碍/道路；自店与批发部门前前坪可通行", () => {
    const collision = STREET.collision;
    expect(collision).toEqual({ halfWidth: 14, halfHeight: 10 });

    // 街道出生点精确坐标 + 可站立 + 不压任何障碍（含碰撞盒扩展）。
    const expectedSpawns: Readonly<Record<string, GridPoint>> = {
      street_from_shop: { x: 704, y: 856 },
      street_from_market: { x: 1344, y: 372 },
    };
    expect(STREET.spawns.map((spawn) => spawn.id)).toEqual(Object.keys(expectedSpawns));
    for (const spawn of STREET.spawns) {
      expect(spawn.position).toEqual(expectedSpawns[spawn.id]);
      expect(isWalkablePosition(STREET, spawn.position), spawn.id).toBe(true);
      const box: RectLike = {
        x: spawn.position.x - collision.halfWidth,
        y: spawn.position.y - collision.halfHeight,
        width: collision.halfWidth * 2,
        height: collision.halfHeight * 2,
      };
      expect(rectContains(WORLD_RECT, box), spawn.id).toBe(true);
      for (const obstacle of STREET.obstacles) {
        expect(rectsOverlap(box, obstacle), `${spawn.id} vs ${obstacle.id}`).toBe(false);
      }
    }

    // 门前站位锚点（= 门交互点）均可站立；自店/批发部两处 approach 明确点名。
    expect(isWalkablePosition(STREET, { x: 704, y: 880 })).toBe(true);
    expect(isWalkablePosition(STREET, { x: 1344, y: 400 })).toBe(true);
    for (const door of STREET.doors) {
      expect(isWalkablePosition(STREET, { x: door.x, y: door.y }), door.id).toBe(true);
      for (const obstacle of STREET.obstacles) {
        expect(
          rectsOverlap(
            {
              x: door.x - collision.halfWidth,
              y: door.y - collision.halfHeight,
              width: collision.halfWidth * 2,
              height: collision.halfHeight * 2,
            },
            obstacle,
          ),
          `${door.id} approach vs ${obstacle.id}`,
        ).toBe(false);
      }
    }

    // 自店前坪：主街北沿 y=768 至自店南墙 y=896 之间、门宽范围 x=672..736 全部可走。
    // 以玩家碰撞盒（14×10）完全落在前坪内的中心点采样，避免把“贴墙站立”误判为压进建筑。
    for (let x = SHOP_CONNECTOR.x + collision.halfWidth; x <= SHOP_CONNECTOR.x + SHOP_CONNECTOR.width - collision.halfWidth; x += 8) {
      for (let y = SHOP_CONNECTOR.y + collision.halfHeight; y <= SHOP_CONNECTOR.y + SHOP_CONNECTOR.height - collision.halfHeight; y += 8) {
        expect(isWalkablePosition(STREET, { x, y }), `shop frontage (${x},${y})`).toBe(true);
      }
    }
    // 批发部前坪：南侧横街北沿 y=352 至批发部南墙 y=416 之间、门宽范围 x=1312..1376 全部可走。
    for (let x = WHOLESALE_CONNECTOR.x + collision.halfWidth; x <= WHOLESALE_CONNECTOR.x + WHOLESALE_CONNECTOR.width - collision.halfWidth; x += 8) {
      for (let y = WHOLESALE_CONNECTOR.y + collision.halfHeight; y <= WHOLESALE_CONNECTOR.y + WHOLESALE_CONNECTOR.height - collision.halfHeight; y += 8) {
        expect(isWalkablePosition(STREET, { x, y }), `wholesale frontage (${x},${y})`).toBe(true);
      }
    }

    // 两扇街门都贴在各自店面南立面（可视矩形落在建筑实体上），而不是悬在路中央。
    const shopVisual = getDoorVisualRect(STREET.doors.find((door) => door.id === "street_to_shop")!);
    const wholesaleVisual = getDoorVisualRect(STREET.doors.find((door) => door.id === "street_to_market")!);
    expect(rectContains(STREET.obstacles.find((obstacle) => obstacle.id === "shop_building")!, shopVisual)).toBe(true);
    expect(rectContains(STREET.obstacles.find((obstacle) => obstacle.id === "wholesale_building")!, wholesaleVisual)).toBe(true);
    // 门可视矩形不压到黑色主街路面：自店门在 y=896..976、批发部门在 y=416..496，均高于主街/南侧横街。
    for (const visual of [shopVisual, wholesaleVisual]) {
      for (const road of ROADS) {
        expect(rectsOverlap(visual, road), `door visual vs ${road.id}`).toBe(false);
      }
    }
  });

  it("可行走 32px 栅格 BFS：自店→批发部连通；门锚点直线被批发部阻挡，路径必须横穿主街并绕开实体", () => {
    const start = cellOf({ x: 704, y: 856 });
    const goal = cellOf({ x: 1344, y: 400 });
    expect(start).toEqual({ col: 22, row: 26 });
    expect(goal).toEqual({ col: 42, row: 12 });
    expect(isCellWalkable(start)).toBe(true);
    expect(isCellWalkable(goal)).toBe(true);

    // 门锚点直线 (704,880)->(1344,400) 不能直穿：首个被阻挡采样点落在批发部西墙一侧（x≈1170）。
    let straightBlockedAt: GridPoint | null = null;
    for (let step = 0; step <= 100; step += 1) {
      const t = step / 100;
      const point = { x: 704 + (1344 - 704) * t, y: 880 + (400 - 880) * t };
      if (!isWalkablePosition(STREET, point)) {
        straightBlockedAt = point;
        break;
      }
    }
    expect(straightBlockedAt).not.toBeNull();
    expect(straightBlockedAt!.x).toBeGreaterThan(1160);
    expect(straightBlockedAt!.x).toBeLessThan(1184);
    expect(straightBlockedAt!.y).toBeGreaterThan(416);
    expect(straightBlockedAt!.y).toBeLessThan(640);

    const path = findPath(start, goal);
    expect(path, "自店门前→批发部门前应有可行走路线").not.toBeNull();
    expectAdjacentPath(path!);
    expect(path![0]).toEqual(start);
    expect(path!.at(-1)).toEqual(goal);
    const steps = path!.length - 1;
    // 曼哈顿下界 |42-22|+|12-26| = 34；BFS 最短 34 步（主街→南北主街一侧前坪→门前），不穿过批发部。
    expect(steps).toBeGreaterThanOrEqual(34);
    // 东西主街 y=640..768 横贯整个世界：任何从自店门前(y=856)到批发部门前(y=400)的可行走路径都必须横穿主街。
    const centers = path!.map(cellCenter);
    expect(centers.some((center) => pointInRect(center, ROAD_BY_ID.get("main_ew")!))).toBe(true);
    // 批发部门前最后一个格子必在门前连接段内，且不在批发部实体里。
    expect(pointInRect(centers.at(-1)!, WHOLESALE_CONNECTOR)).toBe(true);
    expect(isWalkablePosition(STREET, centers.at(-1)!)).toBe(true);
  });

  it("两条独立道路路线均由 BFS 证明：①主街→南北主街→南侧横街 ②主街→西侧支路→南侧横街；互不依赖", () => {
    const mainEw = ROAD_BY_ID.get("main_ew")!;
    const mainNs = ROAD_BY_ID.get("main_ns")!;
    const southLane = ROAD_BY_ID.get("south_lane")!;
    const westLane = ROAD_BY_ID.get("west_lane")!;

    const start = cellOf({ x: 704, y: 856 }); // 自店门前
    const goal = cellOf({ x: 1344, y: 400 }); // 批发部门前
    // 路口中心附近的道路格：A1/A2 在南北主街上；B1/B2 在西侧支路上。
    const a1 = cellOf({ x: 1008, y: 720 }); // 主街 × 南北主街
    const a2 = cellOf({ x: 1008, y: 304 }); // 南北主街 × 南侧横街
    const b1 = cellOf({ x: 400, y: 720 }); // 主街 × 西侧支路
    const b2 = cellOf({ x: 400, y: 304 }); // 西侧支路 × 南侧横街
    for (const [name, cell, road] of [
      ["a1", a1, mainEw], ["a1", a1, mainNs],
      ["a2", a2, mainNs], ["a2", a2, southLane],
      ["b1", b1, mainEw], ["b1", b1, westLane],
      ["b2", b2, westLane], ["b2", b2, southLane],
    ] as const) {
      expect(pointInRect(cellCenter(cell), road), `${name} in ${road.id}`).toBe(true);
      expect(isCellWalkable(cell), `${name} walkable`).toBe(true);
    }

    // 只允许走道路带 + 门前连接段，确保是“沿道路”的路线而不是借空地抄近路。
    const routeA = findPath(start, a1, allowedOnRoads);
    const routeA2 = findPath(a1, a2, allowedOnRoads);
    const routeA3 = findPath(a2, goal, allowedOnRoads);
    const routeB = findPath(start, b1, allowedOnRoads);
    const routeB2 = findPath(b1, b2, allowedOnRoads);
    const routeB3 = findPath(b2, goal, allowedOnRoads);
    expect(routeA, "路线① 自店门前→主街→南北主街路口").not.toBeNull();
    expect(routeA2, "路线① 沿南北主街南下").not.toBeNull();
    expect(routeA3, "路线① 南侧横街→批发部门前").not.toBeNull();
    expect(routeB, "路线② 自店门前→主街西行→西侧支路路口").not.toBeNull();
    expect(routeB2, "路线② 沿西侧支路南下").not.toBeNull();
    expect(routeB3, "路线② 南侧横街东行→批发部门前").not.toBeNull();
    for (const leg of [routeA!, routeA2!, routeA3!, routeB!, routeB2!, routeB3!]) {
      expectAdjacentPath(leg);
    }
    // 两条路线最后一程都沿南侧横街东行（x=1088..1312 之间、位于 south_lane 内），再进批发部门前连接段。
    const crossesSouthLaneEast = (leg: readonly Cell[]): boolean =>
      leg.some((cell) => {
        const center = cellCenter(cell);
        return pointInRect(center, southLane) && center.x > 1088 && center.x < 1312;
      });
    expect(crossesSouthLaneEast(routeA3!), "路线① 南侧横街东段").toBe(true);
    expect(crossesSouthLaneEast(routeB3!), "路线② 南侧横街东段").toBe(true);

    // 两条路线各自的关键走廊：①（a1→a2）全部落在南北主街；②（b1→b2）全部落在西侧支路。
    for (const cell of routeA2!) {
      expect(pointInRect(cellCenter(cell), mainNs), `route① corridor ${cellKey(cell)}`).toBe(true);
    }
    for (const cell of routeB2!) {
      expect(pointInRect(cellCenter(cell), westLane), `route② corridor ${cellKey(cell)}`).toBe(true);
    }
    // 两条走廊格集合完全不相交；且分别由主街东段/西段进入。
    const corridorA = new Set(routeA2!.map(cellKey));
    expect(routeB2!.some((cell) => corridorA.has(cellKey(cell)))).toBe(false);
    expect(
      routeA!.some((cell) => {
        const center = cellCenter(cell);
        return pointInRect(center, mainEw) && center.x > 736 && center.x < 960;
      }),
      "路线① 经主街东段到南北主街",
    ).toBe(true);
    expect(
      routeB!.some((cell) => {
        const center = cellCenter(cell);
        return pointInRect(center, mainEw) && center.x < 704;
      }),
      "路线② 经主街西段到西侧支路",
    ).toBe(true);
    expect(routeA!.some((cell) => pointInRect(cellCenter(cell), westLane))).toBe(false);
    expect(routeB!.some((cell) => pointInRect(cellCenter(cell), mainNs))).toBe(false);

    // 独立性：两条连接主街与南侧横街的竖向走廊互不重叠。
    //   走廊① = 南北主街在 y=352..640 的路段；走廊② = 西侧支路在 y=352..640 的路段。
    const mainNsCorridor: RectLike = { x: 960, y: 352, width: 128, height: 288 };
    const westCorridor: RectLike = { x: 320, y: 352, width: 192, height: 288 };
    expect(intersectRects(mainNsCorridor, westCorridor)).toBeNull();
    expect(routeA2!.some((cell) => pointInRect(cellCenter(cell), mainNsCorridor))).toBe(true);
    expect(routeB2!.some((cell) => pointInRect(cellCenter(cell), westCorridor))).toBe(true);

    const withoutWestCorridor = (cell: Cell, center: GridPoint): boolean =>
      allowedOnRoads(cell, center) && !pointInRect(center, westCorridor);
    const withoutMainCorridor = (cell: Cell, center: GridPoint): boolean =>
      allowedOnRoads(cell, center) && !pointInRect(center, mainNsCorridor);
    const withoutBothCorridors = (cell: Cell, center: GridPoint): boolean =>
      withoutWestCorridor(cell, center) && !pointInRect(center, mainNsCorridor);

    // 封掉西侧支路走廊：路线①（经南北主街）三段全部仍可达，并且整条路线仍可从自店到批发部。
    expect(findPath(start, a1, withoutWestCorridor), "无西侧支路走廊时仍可到主街东段").not.toBeNull();
    expect(findPath(a1, a2, withoutWestCorridor), "无西侧支路走廊时南北主街仍可通行").not.toBeNull();
    expect(findPath(a2, goal, withoutWestCorridor), "无西侧支路走廊时南侧横街东段仍可达批发部").not.toBeNull();
    expect(findPath(start, goal, withoutWestCorridor), "无西侧支路走廊时仍可经主街→南北主街→南侧横街到达").not.toBeNull();

    // 封掉南北主街走廊：路线②（经西侧支路）三段全部仍可达，并且整条路线仍可从自店到批发部。
    expect(findPath(start, b1, withoutMainCorridor), "无南北主街走廊时仍可到主街西段").not.toBeNull();
    expect(findPath(b1, b2, withoutMainCorridor), "无南北主街走廊时西侧支路仍可通行").not.toBeNull();
    expect(findPath(b2, goal, withoutMainCorridor), "无南北主街走廊时仍可沿南侧横街到批发部").not.toBeNull();
    expect(findPath(start, goal, withoutMainCorridor), "无南北主街走廊时仍可经主街→西侧支路→南侧横街到达").not.toBeNull();

    // 两条竖向走廊同时封掉后，主街一侧与南侧横街/批发部不再连通：证明这两条就是仅有的两条道路连接。
    expect(findPath(start, goal, withoutBothCorridors)).toBeNull();
  });
});

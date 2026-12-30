import { describe, expect, it } from "vitest";
import { getBuiltinStoreLayoutDefinition } from "../../../assets/scripts/domain/layout/DefaultStoreLayout";
import {
  STORE_ACCESS_CORRIDOR_CLEARANCE_PX,
  STORE_ACCESS_DEFAULT_ENTRANCE_POINT,
  STORE_ACCESS_DEFAULT_QUEUE_CAPACITY,
  STORE_ACCESS_ENTRANCE_REACH_PX,
  STORE_ACCESS_ENTRANCE_STAGING_CLEARANCE_PX,
  STORE_ACCESS_ENTRANCE_STAGING_POINTS,
  STORE_ACCESS_GRID_SIZE,
  STORE_ACCESS_MIN_CORRIDOR_PX,
  STORE_ACCESS_ROUTE_CLEARANCE_PX,
  selectQueueCells,
  validateStoreLayoutAccessibility,
  type StoreAccessCell,
  type StoreAccessibilityIssue,
  type StoreLayoutAccessibilityReport,
} from "../../../assets/scripts/domain/layout/StoreAccessibility";
import {
  findStoreModuleCatalogEntry,
  getStoreModuleInteractionPoint,
  getStoreModuleRect,
  validateStoreModulePlacement,
} from "../../../assets/scripts/domain/layout/StoreLayoutRules";
import type {
  StoreLayoutDefinition,
  StoreLayoutSnapshot,
  StoreModuleInstance,
  StoreRect,
} from "../../../assets/scripts/domain/layout/StoreLayoutTypes";

const definition = getBuiltinStoreLayoutDefinition();
// 保留 011C 全开放面积的精确路线基准，另测新档锁区。
const defaultSnapshot = { ...definition.defaultLayout, unlockedRegions: ["north_bay"] };

const CORRIDOR_MESSAGE = "无法放置：挡住入口（入口附近没有≥64px 的通道）";
const OCCUPIED_MESSAGE = "无法放置：挡住入口（入口或进店出生点被占用）";
const EXIT_MESSAGE = "无法放置：出口被堵住";
const STORAGE_MESSAGE = "无法放置：库存区无法进入（通道宽度至少 64px）";
const CHECKOUT_MESSAGE = "无法放置：收银台无法到达";
const DOOR_MESSAGE = "无法放置：挡住门口（门前净空被占用）";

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

/** 测试侧独立几何：所有障碍（固定非 entrance + 室内模块）矩形。 */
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

function minPointDistance(px: number, py: number, rects: readonly StoreRect[]): number {
  return Math.min(...rects.map((rect) => pointToRectDistance(px, py, rect)));
}

function issueCodes(report: StoreLayoutAccessibilityReport): string[] {
  return report.issues.map((issue) => issue.code);
}

function messagesOf(report: StoreLayoutAccessibilityReport, code: string): string[] {
  return report.issues.filter((issue) => issue.code === code).map((issue) => issue.message);
}

function cloneDefinitionWithEntranceRadius(radius: number): StoreLayoutDefinition {
  return {
    ...definition,
    fixedRegions: definition.fixedRegions.map((region) =>
      region.kind === "entrance" && region.accessPoint !== null
        ? { ...region, accessPoint: { ...region.accessPoint, radius } }
        : region,
    ),
  };
}

/**
 * 只围住文具货架右下角的“围栏”：下方横栏 y=288..336（x=704..896），左侧竖栏 x=704..752（y=336..656）。
 * 竖栏顶部到上墙剩 24px、横栏右端到右墙剩 40px（均 <64px，无可通行格），文具货架与站位的口袋
 * x∈[792,904], y=376 与外界不连通；其余区域（入口/零食/日用品/库存/收银队列）不受影响。
 */
function withStationeryEnclosure(snapshot: StoreLayoutSnapshot): StoreLayoutSnapshot {
  const barriers: StoreModuleInstance[] = [];
  let index = 0;
  // 横栏：3 块 64×48 地毯，gridY=18 → y=288..336，x=704..896。
  for (const gridX of [44, 48, 52]) {
    barriers.push(interiorDeco(`enclosure_h_${index}`, "deco_rug", gridX, 18));
    index += 1;
  }
  // 竖栏：5 块旋转 90° 的地毯（3×4 格 = 48×64），gridX=44 → x=704..752，y=336..656。
  for (const gridY of [21, 25, 29, 33, 37]) {
    barriers.push(interiorDeco(`enclosure_v_${index}`, "deco_rug", 44, gridY, 90));
    index += 1;
  }
  return withInstances(snapshot, ...barriers);
}

/**
 * 全宽屏障：y=256..320 横贯店铺，只在 x=624..672 留 48px 开口（<64px，无格可通过）。
 * 左段 x=32..624：12 块旋转地毯(48 宽) + 1 块旋转招牌(16 宽)；右段 x=672..928：5 块旋转地毯 + 1 块旋转招牌。
 * 前区（入口/库存/收银队列）可达；后区三货架及站位不可达。
 */
function withFullBarrier48PxOpening(snapshot: StoreLayoutSnapshot): StoreLayoutSnapshot {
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
  return withInstances(snapshot, ...barriers);
}

describe("TASK-011C StoreAccessibility 常量与默认布局", () => {
  it("导出合同常量：16px 网格 / 64px 最小通道 / 32px 格净空 / 8px 路线净空", () => {
    expect(STORE_ACCESS_GRID_SIZE).toBe(16);
    expect(STORE_ACCESS_MIN_CORRIDOR_PX).toBe(64);
    expect(STORE_ACCESS_CORRIDOR_CLEARANCE_PX).toBe(32);
    expect(STORE_ACCESS_ROUTE_CLEARANCE_PX).toBe(8);
    expect(STORE_ACCESS_MIN_CORRIDOR_PX).toBe(STORE_ACCESS_CORRIDOR_CLEARANCE_PX * 2);
    expect(STORE_ACCESS_ENTRANCE_REACH_PX).toBe(24);
    expect(STORE_ACCESS_ENTRANCE_STAGING_CLEARANCE_PX).toBe(14);
    expect(STORE_ACCESS_DEFAULT_ENTRANCE_POINT).toEqual({ x: 480, y: 64 });
    expect(STORE_ACCESS_DEFAULT_QUEUE_CAPACITY).toBe(3);
    expect(STORE_ACCESS_ENTRANCE_STAGING_POINTS).toEqual([
      { x: 480, y: 64 },
      { x: 480, y: 104 },
      { x: 480, y: 128 },
      { x: 480, y: 150 },
    ]);
  });

  it("默认布局通过：入口/出口/三货架/三候位/库存/收银全部可达，ok=true 且 issues=[]", () => {
    const report = validateStoreLayoutAccessibility(defaultSnapshot, definition);
    expect(report.ok).toBe(true);
    expect(report.issues).toEqual([]);
    expect(report.entranceReachCell).toEqual({ gx: 29, gy: 3, x: 472, y: 56 });
    expect(report.reachableCellCount).toBe(1391);
    expect(report.storageReachCell).toEqual({ gx: 13, gy: 5, x: 216, y: 88 });
    expect(report.checkoutReachCell).toEqual({ gx: 47, gy: 4, x: 760, y: 72 });
    expect(report.queueCells).toEqual([
      { gx: 45, gy: 4, x: 728, y: 72 },
      { gx: 47, gy: 4, x: 760, y: 72 },
      { gx: 49, gy: 4, x: 792, y: 72 },
    ]);
    // 队列候选点分散：两两欧氏距离 >= 32px，x 升序、y 升序。
    for (let i = 0; i < report.queueCells.length; i += 1) {
      for (let j = i + 1; j < report.queueCells.length; j += 1) {
        const a = report.queueCells[i]!;
        const b = report.queueCells[j]!;
        expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(32);
      }
    }
    expect(report.queueCells.map((cell) => cell.x)).toEqual([728, 760, 792]);
  });

  it("默认布局三货架：交互点精确、站位为最近可达格且在 70px 交互半径内、交互点离全部障碍 >=8px", () => {
    const report = validateStoreLayoutAccessibility(defaultSnapshot, definition);
    expect(report.shelves.map((shelf) => shelf.instanceId)).toEqual([
      "shelf_daily_main",
      "shelf_snacks_main",
      "shelf_stationery_main",
    ]);
    expect(report.shelves).toEqual([
      {
        instanceId: "shelf_daily_main",
        catalogId: "shelf_daily",
        containerId: "shop_shelf_daily",
        displayName: "日用品货架",
        interactionPoint: { x: 592, y: 390, radius: 70 },
        reachCell: { gx: 36, gy: 23, x: 584, y: 376 },
      },
      {
        instanceId: "shelf_snacks_main",
        catalogId: "shelf_snacks",
        containerId: "shop_shelf_snacks",
        displayName: "零食货架",
        interactionPoint: { x: 248, y: 390, radius: 70 },
        reachCell: { gx: 15, gy: 23, x: 248, y: 376 },
      },
      {
        instanceId: "shelf_stationery_main",
        catalogId: "shelf_stationery",
        containerId: "shop_shelf_stationery",
        displayName: "文具货架",
        interactionPoint: { x: 832, y: 390, radius: 70 },
        reachCell: { gx: 51, gy: 23, x: 824, y: 376 },
      },
    ]);

    // 独立复核：交互点来自布局 helper；离全部障碍（含自身 26px）>=8px；站位在 70px 内。
    const blockers = blockerRects(defaultSnapshot);
    for (const shelf of report.shelves) {
      const instance = defaultSnapshot.instances.find((candidate) => candidate.id === shelf.instanceId);
      const entry = definition.modules.find((candidate) => candidate.id === shelf.catalogId);
      expect(instance).toBeDefined();
      expect(entry).toBeDefined();
      if (instance === undefined || entry === undefined) continue;
      const exact = getStoreModuleInteractionPoint(entry, instance, definition);
      expect(exact).not.toBeNull();
      expect(shelf.interactionPoint).toEqual(exact === null ? null : { x: exact.x, y: exact.y, radius: exact.radius });
      expect(shelf.reachCell).not.toBeNull();
      if (shelf.interactionPoint === null || shelf.reachCell === null) continue;
      expect(shelf.interactionPoint.radius).toBe(70);
      expect(minPointDistance(shelf.interactionPoint.x, shelf.interactionPoint.y, blockers)).toBeGreaterThanOrEqual(8);
      const distance = Math.hypot(
        shelf.reachCell.x - shelf.interactionPoint.x,
        shelf.reachCell.y - shelf.interactionPoint.y,
      );
      expect(distance).toBeLessThanOrEqual(shelf.interactionPoint.radius);
      // 站位格中心离全部障碍 >= 32px（64px 通道要求）。
      expect(minPointDistance(shelf.reachCell.x, shelf.reachCell.y, blockers)).toBeGreaterThanOrEqual(32);
    }
  });

  it("确定性：重复调用、实例逆序均返回深度相等报告，且不修改入参与结果间不共享可变状态", () => {
    const before = JSON.stringify(defaultSnapshot);
    const first = validateStoreLayoutAccessibility(defaultSnapshot, definition);
    const second = validateStoreLayoutAccessibility(defaultSnapshot, definition);
    expect(second).toEqual(first);
    expect(JSON.stringify(second)).toBe(JSON.stringify(first));

    const reversedReport = validateStoreLayoutAccessibility(reversed(defaultSnapshot), definition);
    expect(reversedReport).toEqual(first);

    expect(JSON.stringify(defaultSnapshot)).toBe(before);
    // 结果对象为全新对象（修改一份报告不影响下一次调用）。
    (first.queueCells as StoreAccessCell[]).length = 0;
    const third = validateStoreLayoutAccessibility(defaultSnapshot, definition);
    expect(third.queueCells).toHaveLength(3);
    expect(third).toEqual(second);
  });
});

describe("TASK-011C StoreAccessibility 入口 / 出口", () => {
  it("入口走廊：入口点附近没有 <=24px 的 64px 通道格 → ACCESS_ENTRANCE_BLOCKED（走廊消息），entranceReachCell=null", () => {
    // 把顾客入口放到收银台内部（固定障碍里）：最近可通行格离入口 >24px。
    const report = validateStoreLayoutAccessibility(defaultSnapshot, definition, {
      entrancePoint: { x: 755, y: 145 },
    });
    expect(report.ok).toBe(false);
    expect(report.issues).toEqual([
      { code: "ACCESS_ENTRANCE_BLOCKED", path: "$.access.entrance", message: CORRIDOR_MESSAGE },
    ]);
    expect(report.entranceReachCell).toBeNull();
    // 其余要求仍可达（出口默认与入口相同，不单独检查）。
    expect(report.shelves.every((shelf) => shelf.reachCell !== null)).toBe(true);
    expect(report.queueCells).toHaveLength(3);
    expect(report.storageReachCell).not.toBeNull();
    expect(report.checkoutReachCell).not.toBeNull();
  });

  it("进店出生点 (480,128) 被装饰占用：ACCESS_ENTRANCE_BLOCKED（占用消息），入口起点仍有效", () => {
    // deco_plant 2×2 放在 grid(29,8) → x=464..496, y=128..160：不压固定 entrance rect(y=0..96)，
    // 但覆盖进店出生点 (480,128) 与 (480,150)。
    const snapshot = withInstances(defaultSnapshot, interiorDeco("deco_plant_spawn_blocker", "deco_plant", 29, 8));
    const report = validateStoreLayoutAccessibility(snapshot, definition);
    expect(report.ok).toBe(false);
    expect(report.issues).toEqual([
      { code: "ACCESS_ENTRANCE_BLOCKED", path: "$.access.staging", message: OCCUPIED_MESSAGE },
    ]);
    expect(report.entranceReachCell).toEqual({ gx: 29, gy: 3, x: 472, y: 56 });
    expect(report.reachableCellCount).toBe(1359);
    // 其他检查不受影响。
    expect(report.shelves.map((shelf) => shelf.reachCell)).toEqual([
      { gx: 36, gy: 23, x: 584, y: 376 },
      { gx: 15, gy: 23, x: 248, y: 376 },
      { gx: 51, gy: 23, x: 824, y: 376 },
    ]);
    expect(report.queueCells).toHaveLength(3);
    expect(report.storageReachCell).not.toBeNull();
    expect(report.checkoutReachCell).not.toBeNull();
  });

  it("货架移到入口通道 grid(27,7) 盖住 (480,128)/(480,150)（draft 合法、不压固定 entrance）：仅 ACCESS_ENTRANCE_BLOCKED（占用消息）", () => {
    // 零食货架 13×4 移到 grid(27,7) → x=432..640, y=112..176：紧贴收银台左侧 x=640（不重叠），
    // 不压固定 entrance rect(y=0..96)，但覆盖进店出生点 (480,128)/(480,150)。
    const moved = replaceInstance(defaultSnapshot, "shelf_snacks_main", { gridX: 27, gridY: 7 });
    // 放置合法性（011A/012D 规则）本身通过：这是装修 UI 可以拖出的位置，必须由可达性确认门拦住。
    const others = defaultSnapshot.instances.filter((instance) => instance.id !== "shelf_snacks_main");
    const movedInstance = moved.instances.find((instance) => instance.id === "shelf_snacks_main")!;
    expect(validateStoreModulePlacement(movedInstance, definition, others)).toEqual([]);

    const report = validateStoreLayoutAccessibility(moved, definition);
    expect(report.ok).toBe(false);
    expect(report.issues).toEqual([
      { code: "ACCESS_ENTRANCE_BLOCKED", path: "$.access.staging", message: OCCUPIED_MESSAGE },
    ]);
    // 入口起点格与固定入口交互点仍可用（货架落在 y=112 起，入口走廊本身还有 ≥64px 通道）。
    expect(report.entranceReachCell).toEqual({ gx: 29, gy: 3, x: 472, y: 56 });
    // 其余检查全部通过：货架自身交互点 (536,86) 可达（站位 (536,72)），队列/库存/收银正常。
    const snacks = report.shelves.find((shelf) => shelf.instanceId === "shelf_snacks_main");
    expect(snacks).toMatchObject({
      interactionPoint: { x: 536, y: 86, radius: 70 },
      reachCell: { gx: 33, gy: 4, x: 536, y: 72 },
    });
    expect(report.shelves.every((shelf) => shelf.reachCell !== null)).toBe(true);
    expect(report.queueCells).toHaveLength(3);
    expect(report.storageReachCell).not.toBeNull();
    expect(report.checkoutReachCell).not.toBeNull();
  });

  it("进店出生点 (480,104) 被牌匾贴住：14px staging 净空生效（不压固定 entrance rect）", () => {
    // deco_signboard 4×1 放在 grid(28,6) → x=448..512, y=96..112：紧贴 entrance 上沿但不重叠，
    // 覆盖 (480,104)；其余 staging 点距离 >=14px。
    const snapshot = withInstances(defaultSnapshot, interiorDeco("deco_signboard_staging_blocker", "deco_signboard", 28, 6));
    const report = validateStoreLayoutAccessibility(snapshot, definition);
    expect(report.ok).toBe(false);
    expect(report.issues).toEqual([
      { code: "ACCESS_ENTRANCE_BLOCKED", path: "$.access.staging", message: OCCUPIED_MESSAGE },
    ]);
    expect(report.entranceReachCell).not.toBeNull();
    // 其他检查全通过。
    expect(report.shelves.every((shelf) => shelf.reachCell !== null)).toBe(true);
    expect(report.storageReachCell).not.toBeNull();
    expect(report.checkoutReachCell).not.toBeNull();
  });

  it("固定入口 accessPoint 半径：radius=8 时 (472,104)/(488,104) 可达通过；radius=7 时无可达格 → 走廊消息（同消息去重）", () => {
    const passDefinition = cloneDefinitionWithEntranceRadius(8);
    const passReport = validateStoreLayoutAccessibility(defaultSnapshot, passDefinition);
    expect(passReport.ok).toBe(true);
    expect(passReport.issues).toEqual([]);
    // 默认 radius=56 也通过。
    expect(validateStoreLayoutAccessibility(defaultSnapshot, definition).ok).toBe(true);

    const failDefinition = cloneDefinitionWithEntranceRadius(7);
    const failReport = validateStoreLayoutAccessibility(defaultSnapshot, failDefinition);
    expect(failReport.ok).toBe(false);
    expect(failReport.issues).toEqual([
      { code: "ACCESS_ENTRANCE_BLOCKED", path: "$.fixedRegions[entrance].accessPoint", message: CORRIDOR_MESSAGE },
    ]);
    expect(failReport.entranceReachCell).toEqual({ gx: 29, gy: 3, x: 472, y: 56 });
  });

  it("入口通道与进店出生点同时被占：两条不同消息各出现一次（相同走廊消息不重复），并继续报告其他问题", () => {
    // 地毯 4×3 放在 grid(28,3) → x=448..512, y=48..96：直接盖住入口点 (480,64)（快照绕过 draft 几何，
    // 真实拖拽不允许压固定 entrance rect）。最近可通行格离 (480,64) >24px，且 (480,64) staging 失败。
    const snapshot = withInstances(defaultSnapshot, interiorDeco("entrance_rug_blocker", "deco_rug", 28, 3));
    const report = validateStoreLayoutAccessibility(snapshot, definition);
    expect(report.ok).toBe(false);
    expect(report.entranceReachCell).toBeNull();
    expect(messagesOf(report, "ACCESS_ENTRANCE_BLOCKED")).toEqual([CORRIDOR_MESSAGE, OCCUPIED_MESSAGE]);
    // 走廊消息只出现一次（走廊起点 + 固定 entrance accessPoint 共用同一消息 → 去重）。
    expect(messagesOf(report, "ACCESS_ENTRANCE_BLOCKED").filter((message) => message === CORRIDOR_MESSAGE)).toHaveLength(1);
    // 入口被占导致入口附近区域不可达：其他检查如实报告。
    expect(issueCodes(report)).toContain("ACCESS_SHELF_UNREACHABLE");
    expect(issueCodes(report)).toContain("ACCESS_STORAGE_UNREACHABLE");
    expect(issueCodes(report)).toContain("ACCESS_CHECKOUT_UNREACHABLE");
    expect(issueCodes(report)).toContain("ACCESS_QUEUE_BLOCKED");
  });

  it("出口：默认与入口相同不检查；与入口不同且 24px 内无可达格 → ACCESS_EXIT_BLOCKED；<=24px 放行", () => {
    // 默认出口 = 入口相同 → 无出口问题（默认布局 ok）。
    expect(validateStoreLayoutAccessibility(defaultSnapshot, definition).issues).toEqual([]);
    // 显式 exitPoint = entrancePoint 同样不检查。
    expect(
      validateStoreLayoutAccessibility(defaultSnapshot, definition, {
        entrancePoint: { x: 480, y: 64 },
        exitPoint: { x: 480, y: 64 },
      }).ok,
    ).toBe(true);

    // 出口放在收银台内部：可达格最近距离 >24px。
    const blocked = validateStoreLayoutAccessibility(defaultSnapshot, definition, { exitPoint: { x: 755, y: 145 } });
    expect(blocked.issues).toEqual([
      { code: "ACCESS_EXIT_BLOCKED", path: "$.access.exit", message: EXIT_MESSAGE },
    ]);
    expect(blocked.ok).toBe(false);
    expect(blocked.entranceReachCell).toEqual({ gx: 29, gy: 3, x: 472, y: 56 });

    // 边界：可达格 (744,72) 的正上方 24px → (744,96) 允许；25px → (744,97) 拒绝。
    expect(validateStoreLayoutAccessibility(defaultSnapshot, definition, { exitPoint: { x: 744, y: 96 } }).ok).toBe(true);
    const justOutside = validateStoreLayoutAccessibility(defaultSnapshot, definition, { exitPoint: { x: 744, y: 97 } });
    expect(justOutside.issues).toEqual([
      { code: "ACCESS_EXIT_BLOCKED", path: "$.access.exit", message: EXIT_MESSAGE },
    ]);

    // 自定义入口与出口不同但均在可达通道格附近 → 通过。
    const custom = validateStoreLayoutAccessibility(defaultSnapshot, definition, {
      entrancePoint: { x: 480, y: 64 },
      exitPoint: { x: 520, y: 72 },
    });
    expect(custom.ok).toBe(true);
    expect(custom.issues).toEqual([]);
  });
});

describe("TASK-011C StoreAccessibility 货架", () => {
  it("缺失货架：逐个报告 ACCESS_SHELF_MISSING（精确消息、无 instanceId），按目录顺序；其余货架照常校验", () => {
    const missingDaily = withoutInstance(defaultSnapshot, "shelf_daily_main");
    const report = validateStoreLayoutAccessibility(missingDaily, definition);
    expect(report.ok).toBe(false);
    expect(report.issues).toEqual([
      {
        code: "ACCESS_SHELF_MISSING",
        path: "$.instances",
        message: "无法保存：可售货架「日用品货架」缺失（货架只能移动/旋转，不能删除）",
      },
    ]);
    expect("instanceId" in report.issues[0]!).toBe(false);
    expect(report.shelves.map((shelf) => shelf.instanceId)).toEqual(["shelf_snacks_main", "shelf_stationery_main"]);

    const missingAll = withoutInstance(withoutInstance(withoutInstance(defaultSnapshot, "shelf_snacks_main"), "shelf_daily_main"), "shelf_stationery_main");
    const allReport = validateStoreLayoutAccessibility(missingAll, definition);
    expect(allReport.shelves).toEqual([]);
    expect(allReport.issues).toEqual([
      {
        code: "ACCESS_SHELF_MISSING",
        path: "$.instances",
        message: "无法保存：可售货架「零食货架」缺失（货架只能移动/旋转，不能删除）",
      },
      {
        code: "ACCESS_SHELF_MISSING",
        path: "$.instances",
        message: "无法保存：可售货架「日用品货架」缺失（货架只能移动/旋转，不能删除）",
      },
      {
        code: "ACCESS_SHELF_MISSING",
        path: "$.instances",
        message: "无法保存：可售货架「文具货架」缺失（货架只能移动/旋转，不能删除）",
      },
    ]);
    // 缺失货架后其余可达性仍成立（队列/库存/收银不受影响）。
    expect(allReport.queueCells).toHaveLength(3);
    expect(allReport.storageReachCell).not.toBeNull();
    expect(allReport.checkoutReachCell).not.toBeNull();
  });

  it("装饰压住零食货架交互点 (248,390)：ACCESS_SHELF_INTERACTION_BLOCKED，精确消息/instanceId，其余货架不受影响", () => {
    // deco_plant 2×2 放 grid(15,24) → x=240..272, y=384..416：紧贴零食货架下沿（不重叠），盖住交互点。
    const snapshot = withInstances(defaultSnapshot, interiorDeco("deco_plant_on_snacks_ip", "deco_plant", 15, 24));
    const report = validateStoreLayoutAccessibility(snapshot, definition);
    expect(report.ok).toBe(false);
    expect(report.issues).toEqual([
      {
        code: "ACCESS_SHELF_INTERACTION_BLOCKED",
        path: "$.instances[shelf_snacks_main].interactionPoint",
        message: "无法放置：「零食货架」货架交互点被占用或贴住障碍（需≥8px）",
        instanceId: "shelf_snacks_main",
      },
    ]);
    const snacks = report.shelves.find((shelf) => shelf.instanceId === "shelf_snacks_main");
    expect(snacks).toEqual({
      instanceId: "shelf_snacks_main",
      catalogId: "shelf_snacks",
      containerId: "shop_shelf_snacks",
      displayName: "零食货架",
      interactionPoint: { x: 248, y: 390, radius: 70 },
      reachCell: null,
    });
    // 日用品/文具仍可达，队列/库存/收银正常。
    expect(report.shelves.find((shelf) => shelf.instanceId === "shelf_daily_main")?.reachCell).toEqual({ gx: 36, gy: 23, x: 584, y: 376 });
    expect(report.shelves.find((shelf) => shelf.instanceId === "shelf_stationery_main")?.reachCell).toEqual({ gx: 51, gy: 23, x: 824, y: 376 });
    expect(report.queueCells).toHaveLength(3);
    expect(report.storageReachCell).not.toBeNull();
    expect(report.checkoutReachCell).not.toBeNull();
  });

  it("交互点被固定障碍占用：旋转 180° 的零食货架交互点落入库存区 → ACCESS_SHELF_INTERACTION_BLOCKED", () => {
    // 零食货架移到 grid(9,2)（x=144..352, y=32..96，不压固定区域），rotation=180 → 交互点翻到北侧
    // (248,122)，落在库存区 rect x=120..300, y=120..250 内（距离 0 < 8px）。
    const snapshot = replaceInstance(defaultSnapshot, "shelf_snacks_main", { gridX: 9, gridY: 2, rotation: 180 });
    const report = validateStoreLayoutAccessibility(snapshot, definition);
    expect(report.ok).toBe(false);
    const snacksIssues = report.issues.filter((issue) => issue.instanceId === "shelf_snacks_main");
    expect(snacksIssues).toEqual([
      {
        code: "ACCESS_SHELF_INTERACTION_BLOCKED",
        path: "$.instances[shelf_snacks_main].interactionPoint",
        message: "无法放置：「零食货架」货架交互点被占用或贴住障碍（需≥8px）",
        instanceId: "shelf_snacks_main",
      },
    ]);
    expect(report.shelves.find((shelf) => shelf.instanceId === "shelf_snacks_main")?.interactionPoint).toEqual({ x: 248, y: 122, radius: 70 });
    expect(report.shelves.find((shelf) => shelf.instanceId === "shelf_snacks_main")?.reachCell).toBeNull();
    // 该货架同时占住库存区下方走廊：库存区不可达（如实报告，不影响断言目标）。
    expect(issueCodes(report)).toContain("ACCESS_STORAGE_UNREACHABLE");
  });

  it("交互点出界（快照绕过 draft 几何）：rot180 货架移到 grid(9,39) → 交互点 (248,714) 超出 704 高 → INTERACTION_BLOCKED", () => {
    const snapshot = replaceInstance(defaultSnapshot, "shelf_snacks_main", { gridX: 9, gridY: 39, rotation: 180 });
    const report = validateStoreLayoutAccessibility(snapshot, definition);
    expect(report.ok).toBe(false);
    const snacksIssues = report.issues.filter((issue) => issue.instanceId === "shelf_snacks_main");
    expect(snacksIssues).toEqual([
      {
        code: "ACCESS_SHELF_INTERACTION_BLOCKED",
        path: "$.instances[shelf_snacks_main].interactionPoint",
        message: "无法放置：「零食货架」货架交互点被占用或贴住障碍（需≥8px）",
        instanceId: "shelf_snacks_main",
      },
    ]);
    expect(report.shelves.find((shelf) => shelf.instanceId === "shelf_snacks_main")).toMatchObject({
      interactionPoint: { x: 248, y: 714, radius: 70 },
      reachCell: null,
    });
  });

  it("窄通道：只围住文具货架右下角（余下缺口 24px/40px，均 <64px）→ 仅文具货架 ACCESS_SHELF_UNREACHABLE", () => {
    const snapshot = withStationeryEnclosure(defaultSnapshot);
    const report = validateStoreLayoutAccessibility(snapshot, definition);
    expect(report.ok).toBe(false);
    expect(report.issues).toEqual([
      {
        code: "ACCESS_SHELF_UNREACHABLE",
        path: "$.instances[shelf_stationery_main].interactionPoint",
        message: "无法放置：无法到达「文具货架」货架交互点（通道宽度至少 64px 或被模块挡住）",
        instanceId: "shelf_stationery_main",
      },
    ]);
    expect(report.reachableCellCount).toBe(1135);
    expect(report.entranceReachCell).toEqual({ gx: 29, gy: 3, x: 472, y: 56 });
    // 互动点本身仍离障碍 >=8px（不是“被占用”，而是没有可达站位）。
    const blockers = blockerRects(snapshot);
    const stationery = report.shelves.find((shelf) => shelf.instanceId === "shelf_stationery_main");
    expect(stationery).toEqual({
      instanceId: "shelf_stationery_main",
      catalogId: "shelf_stationery",
      containerId: "shop_shelf_stationery",
      displayName: "文具货架",
      interactionPoint: { x: 832, y: 390, radius: 70 },
      reachCell: null,
    });
    expect(minPointDistance(832, 390, blockers)).toBeGreaterThanOrEqual(8);
    // 其余两货架和库存/收银/队列仍可达，入口/出生点正常。
    expect(report.shelves.find((shelf) => shelf.instanceId === "shelf_daily_main")?.reachCell).toEqual({ gx: 36, gy: 23, x: 584, y: 376 });
    expect(report.shelves.find((shelf) => shelf.instanceId === "shelf_snacks_main")?.reachCell).toEqual({ gx: 15, gy: 23, x: 248, y: 376 });
    expect(report.storageReachCell).toEqual({ gx: 13, gy: 5, x: 216, y: 88 });
    expect(report.checkoutReachCell).toEqual({ gx: 47, gy: 4, x: 760, y: 72 });
    expect(report.queueCells).toHaveLength(3);
  });

  it("全宽屏障只留 48px 开口（<64px）：三货架全部 ACCESS_SHELF_UNREACHABLE，前区仍可达", () => {
    const snapshot = withFullBarrier48PxOpening(defaultSnapshot);
    const report = validateStoreLayoutAccessibility(snapshot, definition);
    expect(report.ok).toBe(false);
    expect(report.issues).toEqual([
      {
        code: "ACCESS_SHELF_UNREACHABLE",
        path: "$.instances[shelf_daily_main].interactionPoint",
        message: "无法放置：无法到达「日用品货架」货架交互点（通道宽度至少 64px 或被模块挡住）",
        instanceId: "shelf_daily_main",
      },
      {
        code: "ACCESS_SHELF_UNREACHABLE",
        path: "$.instances[shelf_snacks_main].interactionPoint",
        message: "无法放置：无法到达「零食货架」货架交互点（通道宽度至少 64px 或被模块挡住）",
        instanceId: "shelf_snacks_main",
      },
      {
        code: "ACCESS_SHELF_UNREACHABLE",
        path: "$.instances[shelf_stationery_main].interactionPoint",
        message: "无法放置：无法到达「文具货架」货架交互点（通道宽度至少 64px 或被模块挡住）",
        instanceId: "shelf_stationery_main",
      },
    ]);
    // 前区（入口/库存/收银/队列）仍可达；后区 3 个货架站位的交互点本身未被占用。
    expect(report.reachableCellCount).toBe(351);
    expect(report.entranceReachCell).toEqual({ gx: 29, gy: 3, x: 472, y: 56 });
    expect(report.storageReachCell).toEqual({ gx: 13, gy: 5, x: 216, y: 88 });
    expect(report.checkoutReachCell).toEqual({ gx: 47, gy: 4, x: 760, y: 72 });
    expect(report.queueCells).toHaveLength(3);
    for (const shelf of report.shelves) {
      expect(shelf.interactionPoint).not.toBeNull();
      expect(shelf.reachCell).toBeNull();
    }
  });

  it("没有可达站位但交互点仍被占用时优先报 INTERACTION_BLOCKED（不叠加 UNREACHABLE）", () => {
    // 装饰同时盖住交互点并把可达站位推远：只报交互点被占用。
    const snapshot = withStationeryEnclosure(withInstances(defaultSnapshot, interiorDeco("deco_on_stationery_ip", "deco_plant", 51, 24)));
    // deco_plant at grid(51,24) → x=816..848, y=384..416：盖住文具交互点 (832,390)，不压货架。
    const report = validateStoreLayoutAccessibility(snapshot, definition);
    expect(report.issues.map((issue) => issue.code)).toEqual(["ACCESS_SHELF_INTERACTION_BLOCKED"]);
    expect(report.issues[0]).toMatchObject({
      instanceId: "shelf_stationery_main",
      message: "无法放置：「文具货架」货架交互点被占用或贴住障碍（需≥8px）",
    });
  });
});

describe("TASK-011C StoreAccessibility 库存 / 收银队列 / 门前净空", () => {
  it("库存区被三块地毯封住下方走廊：ACCESS_STORAGE_UNREACHABLE，其余全部通过", () => {
    // 3 块地毯 gridY=3（y=48..96）铺在 storage 下方 x=128..320，封死 (210,95) 70px 半径内全部可达站位。
    const snapshot = withInstances(
      defaultSnapshot,
      interiorDeco("storage_rug_0", "deco_rug", 8, 3),
      interiorDeco("storage_rug_1", "deco_rug", 12, 3),
      interiorDeco("storage_rug_2", "deco_rug", 16, 3),
    );
    const report = validateStoreLayoutAccessibility(snapshot, definition);
    expect(report.ok).toBe(false);
    expect(report.issues).toEqual([
      {
        code: "ACCESS_STORAGE_UNREACHABLE",
        path: "$.fixedRegions[storage_rack].accessPoint",
        message: STORAGE_MESSAGE,
      },
    ]);
    expect(report.storageReachCell).toBeNull();
    // 入口/货架/收银/队列不受影响。
    expect(report.entranceReachCell).toEqual({ gx: 29, gy: 3, x: 472, y: 56 });
    expect(report.shelves.every((shelf) => shelf.reachCell !== null)).toBe(true);
    expect(report.checkoutReachCell).toEqual({ gx: 47, gy: 4, x: 760, y: 72 });
    expect(report.queueCells).toHaveLength(3);
  });

  it("收银队列被部分堵住：只剩 2 个可达候位点（(696,56)/(696,72)）→ 仅 ACCESS_QUEUE_BLOCKED，精确消息/选中格", () => {
    // 地毯 4×3 放 grid(46,3) → x=736..800, y=48..96：封住 x>=712 的候位格，只剩 x=696 一列上下 2 格。
    const snapshot = withInstances(defaultSnapshot, interiorDeco("queue_rug_blocker", "deco_rug", 46, 3));
    const report = validateStoreLayoutAccessibility(snapshot, definition);
    expect(report.ok).toBe(false);
    expect(report.issues).toEqual([
      {
        code: "ACCESS_QUEUE_BLOCKED",
        path: "$.fixedRegions[checkout_counter].accessPoint",
        message: "无法放置：收银队列被堵住（需要保留至少 3 个可达候位点，通道≥64px）",
      },
    ]);
    // 收银台仍可达（最近候选 (696,72)）；候选仅 2 个 → 分散贪心只取 1 个，回退补齐另一个；最终 x/y 升序。
    expect(report.checkoutReachCell).toEqual({ gx: 43, gy: 4, x: 696, y: 72 });
    expect(report.queueCells).toEqual([
      { gx: 43, gy: 3, x: 696, y: 56 },
      { gx: 43, gy: 4, x: 696, y: 72 },
    ]);
    expect(report.shelves.every((shelf) => shelf.reachCell !== null)).toBe(true);
    expect(report.storageReachCell).not.toBeNull();
    expect(report.entranceReachCell).toEqual({ gx: 29, gy: 3, x: 472, y: 56 });
  });

  it("收银台全部候位格被堵：0 个候选 → ACCESS_CHECKOUT_UNREACHABLE + ACCESS_QUEUE_BLOCKED（独立判定）；queueCapacity=0 时只报收银台不可达", () => {
    // 地毯 4×3 放 grid(45,3) → x=720..784, y=48..96：封住 checkout accessPoint(755,85) 70px 半径内
    // 全部 16 个候位格。
    const snapshot = withInstances(defaultSnapshot, interiorDeco("checkout_rug_blocker", "deco_rug", 45, 3));
    const report = validateStoreLayoutAccessibility(snapshot, definition);
    expect(report.ok).toBe(false);
    expect(report.issues).toEqual([
      { code: "ACCESS_CHECKOUT_UNREACHABLE", path: "$.fixedRegions[checkout_counter].accessPoint", message: CHECKOUT_MESSAGE },
      {
        code: "ACCESS_QUEUE_BLOCKED",
        path: "$.fixedRegions[checkout_counter].accessPoint",
        message: "无法放置：收银队列被堵住（需要保留至少 3 个可达候位点，通道≥64px）",
      },
    ]);
    expect(report.checkoutReachCell).toBeNull();
    expect(report.queueCells).toEqual([]);
    // 其他要求仍通过（库存/货架/入口正常）。
    expect(report.storageReachCell).not.toBeNull();
    expect(report.shelves.every((shelf) => shelf.reachCell !== null)).toBe(true);
    expect(report.entranceReachCell).toEqual({ gx: 29, gy: 3, x: 472, y: 56 });

    // queueCapacity=0：不要求候位点 → 不报 QUEUE_BLOCKED，仅收银台不可达。
    const zeroCapacity = validateStoreLayoutAccessibility(snapshot, definition, { queueCapacity: 0 });
    expect(zeroCapacity.issues).toEqual([
      { code: "ACCESS_CHECKOUT_UNREACHABLE", path: "$.fixedRegions[checkout_counter].accessPoint", message: CHECKOUT_MESSAGE },
    ]);
    expect(zeroCapacity.queueCells).toEqual([]);
    expect(zeroCapacity.checkoutReachCell).toBeNull();
  });

  it("queueCapacity 变体：2/4/5 的分散与回退选择确定；超过候选数（20）报 ACCESS_QUEUE_BLOCKED 并返回全部 16 个候选；0 合法且不要求队列", () => {
    const capacity2 = validateStoreLayoutAccessibility(defaultSnapshot, definition, { queueCapacity: 2 });
    expect(capacity2.ok).toBe(true);
    expect(capacity2.queueCells.map((cell) => [cell.x, cell.y])).toEqual([[728, 72], [760, 72]]);

    const capacity4 = validateStoreLayoutAccessibility(defaultSnapshot, definition, { queueCapacity: 4 });
    expect(capacity4.ok).toBe(true);
    expect(capacity4.queueCells.map((cell) => [cell.x, cell.y])).toEqual([[696, 72], [728, 72], [760, 72], [792, 72]]);
    for (let i = 0; i < capacity4.queueCells.length; i += 1) {
      for (let j = i + 1; j < capacity4.queueCells.length; j += 1) {
        const a = capacity4.queueCells[i]!;
        const b = capacity4.queueCells[j]!;
        expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(32);
      }
    }

    const capacity5 = validateStoreLayoutAccessibility(defaultSnapshot, definition, { queueCapacity: 5 });
    expect(capacity5.ok).toBe(true);
    // 贪心 32px 分散先取 4 个（760,728,792,696），不足 5 → 回退按距离把最近未选候选 (744,72) 补为第 5 个；
    // 最终按 x/y 排序：696,728,744,760,792（均在 y=72）。
    expect(capacity5.queueCells.map((cell) => [cell.x, cell.y])).toEqual([[696, 72], [728, 72], [744, 72], [760, 72], [792, 72]]);

    const capacity20 = validateStoreLayoutAccessibility(defaultSnapshot, definition, { queueCapacity: 20 });
    expect(capacity20.ok).toBe(false);
    expect(capacity20.issues).toEqual([
      {
        code: "ACCESS_QUEUE_BLOCKED",
        path: "$.fixedRegions[checkout_counter].accessPoint",
        message: "无法放置：收银队列被堵住（需要保留至少 20 个可达候位点，通道≥64px）",
      },
    ]);
    expect(capacity20.queueCells).toHaveLength(16);
    expect(capacity20.queueCells[0]).toEqual({ gx: 43, gy: 3, x: 696, y: 56 });
    expect(capacity20.queueCells[15]).toEqual({ gx: 50, gy: 4, x: 808, y: 72 });
    for (let i = 1; i < capacity20.queueCells.length; i += 1) {
      const prev = capacity20.queueCells[i - 1]!;
      const cur = capacity20.queueCells[i]!;
      expect(prev.x < cur.x || (prev.x === cur.x && prev.y <= cur.y)).toBe(true);
    }
    // 收银台最近候选不随 capacity 变化。
    expect(capacity20.checkoutReachCell).toEqual({ gx: 47, gy: 4, x: 760, y: 72 });

    const capacity0 = validateStoreLayoutAccessibility(defaultSnapshot, definition, { queueCapacity: 0 });
    expect(capacity0.ok).toBe(true);
    expect(capacity0.queueCells).toEqual([]);
    expect(capacity0.checkoutReachCell).toEqual({ gx: 47, gy: 4, x: 760, y: 72 });
  });

  it("selectQueueCells 纯函数：32px 分散优先、不足时回退最近候选、最终按 x 升序 y 升序", () => {
    const cells: StoreAccessCell[] = [
      { gx: 0, gy: 0, x: 100, y: 100 }, // 距 accessPoint 0
      { gx: 1, gy: 0, x: 116, y: 100 }, // 16
      { gx: 0, gy: 1, x: 100, y: 116 }, // 16
      { gx: 2, gy: 0, x: 132, y: 100 }, // 32
      { gx: 3, gy: 0, x: 148, y: 100 }, // 48
    ];
    const accessPoint = { x: 100, y: 100, radius: 100 };
    // 贪心：100,100 → 116/100 (16 skip) → 100/116 (16 skip) → 132/100 (32 accept) → 148/100 (48 → 距离 16 给 132 skip)。
    // 不足 3？chosen 2 个 → 回退按距离补 116,100 → 排序 x 升序：100,100 / 116,100 / 132,100。
    expect(selectQueueCells(cells, accessPoint, 3)).toEqual([
      { gx: 0, gy: 0, x: 100, y: 100 },
      { gx: 1, gy: 0, x: 116, y: 100 },
      { gx: 2, gy: 0, x: 132, y: 100 },
    ]);
    // 半径过滤：radius=20 只含 100/100、116/100、100/116；分散贪心 1 个 + 回退补齐 3 个，按 x/y：
    // (100,100), (100,116), (116,100)。
    expect(selectQueueCells(cells, { x: 100, y: 100, radius: 20 }, 3)).toEqual([
      { gx: 0, gy: 0, x: 100, y: 100 },
      { gx: 0, gy: 1, x: 100, y: 116 },
      { gx: 1, gy: 0, x: 116, y: 100 },
    ]);
    expect(selectQueueCells(cells, accessPoint, 0)).toEqual([]);
    expect(selectQueueCells([], accessPoint, 3)).toEqual([]);
    // y 升序只是 x 相同时的次序；验证 (100,116) 在 (100,100) 之后。
    expect(selectQueueCells(cells, accessPoint, 2)).toEqual([
      { gx: 0, gy: 0, x: 100, y: 100 },
      { gx: 2, gy: 0, x: 132, y: 100 },
    ]);
  });

  it("门前净空：前坪模块侵入 doorClearance → ACCESS_DOOR_CLEARANCE_BLOCKED；贴边/旋转/前坪外不受误伤", () => {
    // 默认前坪模块（长椅 x528..592、自行车 x832..896、盆栽 x528..560）均在净空列 x=656..752 之外。
    expect(validateStoreLayoutAccessibility(defaultSnapshot, definition).ok).toBe(true);

    // 长椅 4×2 放在前坪 grid(9,0) → world x=512+144=656..720, y=768..800，侵入净空 x=656..752。
    const blockedSnapshot = withInstances(defaultSnapshot, makeInstance("ext_door_blocker", "ext_bench", 9, 0));
    const blocked = validateStoreLayoutAccessibility(blockedSnapshot, definition);
    expect(blocked.ok).toBe(false);
    expect(blocked.issues).toEqual([
      {
        code: "ACCESS_DOOR_CLEARANCE_BLOCKED",
        path: "$.instances[ext_door_blocker].doorClearance",
        message: DOOR_MESSAGE,
        instanceId: "ext_door_blocker",
      },
    ]);
    expect(blocked.shelves.every((shelf) => shelf.reachCell !== null)).toBe(true);
    expect(blocked.queueCells).toHaveLength(3);
    // 逆序实例仍得同一结果（按实例 id 排序）。
    expect(validateStoreLayoutAccessibility(reversed(blockedSnapshot), definition)).toEqual(blocked);

    // 贴边不算侵入：长椅放在前坪 grid(15,0) → world x=752..816，紧贴净空右沿 x=752。
    const touching = withInstances(defaultSnapshot, makeInstance("ext_door_touch", "ext_bench", 15, 0));
    expect(validateStoreLayoutAccessibility(touching, definition).ok).toBe(true);
    // 左侧贴边：grid(8,0) → x=640..704 会侵入；放在净空左沿 x=656 左侧贴边需要 x_end=656 → 排不下 64 宽，
    // 改用饮料桶（2×3=32×48）放 grid(8,0) → x=640..672 仍侵入；放在 grid(7,0) → x=624..656 贴边。
    const leftTouching = withInstances(defaultSnapshot, makeInstance("ext_door_touch_left", "ext_drink_barrel", 7, 0));
    expect(validateStoreLayoutAccessibility(leftTouching, definition).ok).toBe(true);

    // 旋转 90° 的长椅占 2×4 格 = 32×64：grid(9,0) → x=656..688, y=768..832，仍侵入净空。
    const rotatedSnapshot = withInstances(defaultSnapshot, makeInstance("ext_door_blocker_rot", "ext_bench", 9, 0, { rotation: 90 }));
    const rotated = validateStoreLayoutAccessibility(rotatedSnapshot, definition);
    expect(rotated.issues).toEqual([
      {
        code: "ACCESS_DOOR_CLEARANCE_BLOCKED",
        path: "$.instances[ext_door_blocker_rot].doorClearance",
        message: DOOR_MESSAGE,
        instanceId: "ext_door_blocker_rot",
      },
    ]);

    // 前坪之外（facade 槽位 / 室内）不参与门前净空检查：默认 facade 门垫 rect x680..728,y880..896
    // 与净空 y=768..896 在 y 上仅贴边/不重叠（门垫 y=880..896 在净空内? doorClearance y=768..896，
    // 门垫 rect 属于 shop_facade，不是前坪模块 → 不检查），默认布局已通过即证明 facade 不误报。
    expect(blockedSnapshot.instances.some((instance) => instance.id === "facade_door_mat" && instance.spaceId === "shop_facade")).toBe(true);
  });
});

describe("TASK-011C StoreAccessibility 问题顺序与综合场景", () => {
  it("多类问题并存时按 缺失货架 → 货架交互点 → 库存 → 队列 → 门前净空 的固定阶段顺序输出，并与实例顺序无关", () => {
    let snapshot: StoreLayoutSnapshot = defaultSnapshot;
    snapshot = withoutInstance(snapshot, "shelf_stationery_main"); // 缺失文具货架
    snapshot = withInstances(snapshot, interiorDeco("deco_on_snacks_ip", "deco_plant", 15, 24)); // 零食交互点被占
    snapshot = withInstances(
      snapshot,
      interiorDeco("storage_rug_0", "deco_rug", 8, 3),
      interiorDeco("storage_rug_1", "deco_rug", 12, 3),
      interiorDeco("storage_rug_2", "deco_rug", 16, 3),
    ); // 库存区不可达
    snapshot = withInstances(snapshot, interiorDeco("queue_rug_blocker", "deco_rug", 46, 3)); // 队列只剩 2 候位
    snapshot = withInstances(snapshot, makeInstance("ext_door_blocker", "ext_bench", 9, 0)); // 前坪堵门

    const report = validateStoreLayoutAccessibility(snapshot, definition);
    expect(report.ok).toBe(false);
    expect(report.issues).toEqual([
      {
        code: "ACCESS_SHELF_MISSING",
        path: "$.instances",
        message: "无法保存：可售货架「文具货架」缺失（货架只能移动/旋转，不能删除）",
      },
      {
        code: "ACCESS_SHELF_INTERACTION_BLOCKED",
        path: "$.instances[shelf_snacks_main].interactionPoint",
        message: "无法放置：「零食货架」货架交互点被占用或贴住障碍（需≥8px）",
        instanceId: "shelf_snacks_main",
      },
      {
        code: "ACCESS_STORAGE_UNREACHABLE",
        path: "$.fixedRegions[storage_rack].accessPoint",
        message: STORAGE_MESSAGE,
      },
      {
        code: "ACCESS_QUEUE_BLOCKED",
        path: "$.fixedRegions[checkout_counter].accessPoint",
        message: "无法放置：收银队列被堵住（需要保留至少 3 个可达候位点，通道≥64px）",
      },
      {
        code: "ACCESS_DOOR_CLEARANCE_BLOCKED",
        path: "$.instances[ext_door_blocker].doorClearance",
        message: DOOR_MESSAGE,
        instanceId: "ext_door_blocker",
      },
    ]);
    expect(report.shelves.map((shelf) => shelf.instanceId)).toEqual(["shelf_daily_main", "shelf_snacks_main"]);
    expect(report.queueCells).toEqual([
      { gx: 43, gy: 3, x: 696, y: 56 },
      { gx: 43, gy: 4, x: 696, y: 72 },
    ]);
    expect(report.checkoutReachCell).toEqual({ gx: 43, gy: 4, x: 696, y: 72 });
    expect(report.storageReachCell).toBeNull();
    // 入口/出生点、库存前走廊及零食/日用品通道未受这些围栏影响：入口与货架站位仍有效。
    expect(report.entranceReachCell).toEqual({ gx: 29, gy: 3, x: 472, y: 56 });

    // 实例逆序 → 完全相同的报告（所有阶段独立排序）。
    expect(validateStoreLayoutAccessibility(reversed(snapshot), definition)).toEqual(report);
    // 冻结入参也可调用（不写入）。
    const frozen = Object.freeze({
      schemaVersion: snapshot.schemaVersion,
      unlockedRegions: Object.freeze([...snapshot.unlockedRegions]),
      instances: Object.freeze(snapshot.instances.map((instance) => Object.freeze({ ...instance }))),
    }) as StoreLayoutSnapshot;
    expect(validateStoreLayoutAccessibility(frozen, definition)).toEqual(report);
  });

  it("问题对象只包含合同字段；instanceId 仅在实例相关问题上出现", () => {
    const snapshot = withStationeryEnclosure(
      withInstances(defaultSnapshot, interiorDeco("deco_on_snacks_ip", "deco_plant", 15, 24)),
    );
    const report = validateStoreLayoutAccessibility(snapshot, definition);
    for (const issue of report.issues as StoreAccessibilityIssue[]) {
      expect(Object.keys(issue).sort()).toEqual(
        issue.instanceId === undefined ? ["code", "message", "path"] : ["code", "instanceId", "message", "path"],
      );
      expect(typeof issue.code).toBe("string");
      expect(issue.path.startsWith("$")).toBe(true);
      expect(issue.message.length).toBeGreaterThan(0);
    }
  });
});

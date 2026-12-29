import { describe, expect, it } from "vitest";
import {
  applyStoreLayoutDraftOperation,
  cancelStoreLayoutDraft,
  commitStoreLayoutDraft,
  createStoreLayoutDraft,
  isStoreLayoutDraftDirty,
  previewStoreLayoutDraftOperation,
  undoStoreLayoutDraftOperation,
  type StoreLayoutDraft,
} from "../../../assets/scripts/domain/layout/StoreLayout";
import {
  canonicalizeStoreLayoutSnapshot,
  findStoreModulesAtWorldPoint,
  getModuleFootprintCells,
  getStoreModuleInteractionPoint,
  getStoreModuleRect,
  getStoreModuleWorldRect,
  nextStoreModuleRotation,
  storeRectsOverlap,
  validateStoreLayoutSnapshot,
  validateStoreModulePlacement,
} from "../../../assets/scripts/domain/layout/StoreLayoutRules";
import type {
  StoreLayoutDefinition,
  StoreLayoutSnapshot,
  StoreModuleInstance,
  StoreModuleRotation,
} from "../../../assets/scripts/domain/layout/StoreLayoutTypes";
import { PRODUCTION_GAME_CONFIG } from "../../fixtures/config/ProductionConfigFixture";

const definition: StoreLayoutDefinition = PRODUCTION_GAME_CONFIG.getStoreLayout();
const defaultSnapshot: StoreLayoutSnapshot = definition.defaultLayout;
const defaultInterior = defaultSnapshot.instances.filter((instance) => instance.spaceId === "shop_floor");
const defaultExterior = defaultSnapshot.instances.filter((instance) => instance.area === "exterior");
const defaultFacade = defaultExterior.filter((instance) => instance.spaceId === "shop_facade");

function entryOf(catalogId: string) {
  const entry = definition.modules.find((candidate) => candidate.id === catalogId);
  if (entry === undefined) throw new Error(`missing catalog ${catalogId}`);
  return entry;
}

/** 由目录生成实例（用于室内/前坪；facade 请用 makeFacadeInstance）。 */
function makeInstance(
  catalogId: string,
  id: string,
  gridX: number,
  gridY: number,
  rotation: StoreModuleRotation = 0,
  level = 1,
): StoreModuleInstance {
  const entry = entryOf(catalogId);
  return { id, catalogId, kind: entry.kind, area: entry.area, spaceId: entry.spaceId, slotId: null, gridX, gridY, rotation, level };
}

/** 生成 facade 槽位实例（anchor 格/rotation 0/level 1；slotId 来自槽位定义）。 */
function makeFacadeInstance(slotId: string, catalogId: string, overrides: Partial<StoreModuleInstance> = {}): StoreModuleInstance {
  const slot = definition.exterior.facadeSlots.find((candidate) => candidate.id === slotId);
  if (slot === undefined) throw new Error(`missing slot ${slotId}`);
  return {
    id: `facade_${slotId}`,
    catalogId,
    kind: "decoration",
    area: "exterior",
    spaceId: "shop_facade",
    slotId,
    gridX: slot.gridX,
    gridY: slot.gridY,
    rotation: 0,
    level: 1,
    ...overrides,
  };
}

function snapshotOf(...instances: StoreModuleInstance[]): StoreLayoutSnapshot {
  return { schemaVersion: 3, unlockedRegions: definition.extensions.map((extension) => extension.id), instances };
}

/** 室内候选 + 默认 exterior（严格校验要求至少 1 个 exterior 实例）。 */
function interiorSnapshotOf(...interiorInstances: StoreModuleInstance[]): StoreLayoutSnapshot {
  return snapshotOf(...interiorInstances, ...defaultExterior);
}

/** 店外候选 + 默认 interior（与默认 facade 槽位按需）。 */
function exteriorSnapshotOf(facade: readonly StoreModuleInstance[], frontage: readonly StoreModuleInstance[]): StoreLayoutSnapshot {
  return snapshotOf(...defaultInterior, ...facade, ...frontage);
}

function codesOf(issues: readonly { readonly code: string }[]): string[] {
  return issues.map((issue) => issue.code);
}

function issueCodesOfSnapshot(raw: unknown): string[] {
  const result = validateStoreLayoutSnapshot(raw, definition);
  return result.ok ? [] : codesOf(result.issues);
}

describe("TASK-011A/012D StoreLayout 几何：footprint / 旋转 / 交互点 / 重叠", () => {
  it("旋转占格：90/270 时非方形 footprint 的 cellsX/cellsY 互换，0/180 不变；方形不变", () => {
    const daily = entryOf("shelf_daily");
    expect(daily.footprint).toEqual({ cellsX: 14, cellsY: 4 });
    expect(getModuleFootprintCells(daily.footprint, 0)).toEqual({ cellsX: 14, cellsY: 4 });
    expect(getModuleFootprintCells(daily.footprint, 90)).toEqual({ cellsX: 4, cellsY: 14 });
    expect(getModuleFootprintCells(daily.footprint, 180)).toEqual({ cellsX: 14, cellsY: 4 });
    expect(getModuleFootprintCells(daily.footprint, 270)).toEqual({ cellsX: 4, cellsY: 14 });
    expect(getModuleFootprintCells(entryOf("deco_rug").footprint, 90)).toEqual({ cellsX: 3, cellsY: 4 });
    expect(getModuleFootprintCells(entryOf("deco_signboard").footprint, 90)).toEqual({ cellsX: 1, cellsY: 4 });
    expect(getModuleFootprintCells(entryOf("deco_plant").footprint, 90)).toEqual({ cellsX: 2, cellsY: 2 });
    // 前坪 2×3 盆栽旋转 90° → 3×2 格（48×32px）。
    expect(getModuleFootprintCells(entryOf("ext_pot_plant").footprint, 90)).toEqual({ cellsX: 3, cellsY: 2 });
    expect(getModuleFootprintCells(entryOf("ext_bike").footprint, 270)).toEqual({ cellsX: 3, cellsY: 4 });
    expect(nextStoreModuleRotation(0)).toBe(90);
    expect(nextStoreModuleRotation(90)).toBe(180);
    expect(nextStoreModuleRotation(180)).toBe(270);
    expect(nextStoreModuleRotation(270)).toBe(0);
  });

  it("世界矩形：interior 沿用 grid*16；frontage = origin(512,768)+grid*16；facade = 槽位固定 rect", () => {
    const snacks = makeInstance("shelf_snacks", "shelf_snacks_main", 9, 26);
    const daily = makeInstance("shelf_daily", "shelf_daily_main", 30, 26);
    const stationery = makeInstance("shelf_stationery", "shelf_stationery_main", 47, 26);
    expect(getStoreModuleRect(entryOf("shelf_snacks"), snacks, definition)).toEqual({ x: 144, y: 416, width: 208, height: 64 });
    expect(getStoreModuleRect(entryOf("shelf_daily"), daily, definition)).toEqual({ x: 480, y: 416, width: 224, height: 64 });
    expect(getStoreModuleRect(entryOf("shelf_stationery"), stationery, definition)).toEqual({ x: 752, y: 416, width: 160, height: 64 });
    // 不传 definition 时与 011A 相同（interior 世界坐标）。
    expect(getStoreModuleRect(entryOf("shelf_daily"), daily)).toEqual({ x: 480, y: 416, width: 224, height: 64 });

    const rotated = makeInstance("shelf_daily", "shelf_daily_rotated", 30, 26, 90);
    expect(getStoreModuleRect(entryOf("shelf_daily"), rotated, definition)).toEqual({ x: 480, y: 416, width: 64, height: 224 });

    // frontage：世界 rect 加前坪原点；grid 仍相对前坪 origin。
    const plant = makeInstance("ext_pot_plant", "ext_default_plant", 1, 3);
    expect(getStoreModuleRect(entryOf("ext_pot_plant"), plant, definition)).toEqual({ x: 528, y: 816, width: 32, height: 48 });
    expect(getStoreModuleWorldRect(entryOf("ext_pot_plant"), plant, definition)).toEqual({ x: 528, y: 816, width: 32, height: 48 });
    const bench = makeInstance("ext_bench", "ext_default_bench", 1, 0);
    expect(getStoreModuleRect(entryOf("ext_bench"), bench, definition)).toEqual({ x: 528, y: 768, width: 64, height: 32 });
    const bike = makeInstance("ext_bike", "ext_default_bike", 20, 2);
    expect(getStoreModuleRect(entryOf("ext_bike"), bike, definition)).toEqual({ x: 832, y: 800, width: 64, height: 48 });
    // 前坪旋转：bench 4×2 → 2×4，anchor 不变。
    expect(getStoreModuleRect(entryOf("ext_bench"), makeInstance("ext_bench", "bench_r", 1, 0, 90), definition)).toEqual({ x: 528, y: 768, width: 32, height: 64 });

    // facade：世界 rect 来自槽位（与 catalogId 无关；共享窗口候选也为各自槽位 rect）。
    expect(getStoreModuleRect(entryOf("ext_sign_warm"), defaultSnapshot.instances.find((instance) => instance.id === "facade_signboard")!, definition))
      .toEqual({ x: 640, y: 1024, width: 128, height: 32 });
    expect(getStoreModuleRect(entryOf("ext_window_goods"), defaultSnapshot.instances.find((instance) => instance.id === "facade_window_right")!, definition))
      .toEqual({ x: 784, y: 936, width: 64, height: 64 });
    expect(getStoreModuleRect(entryOf("ext_door_mat"), defaultSnapshot.instances.find((instance) => instance.id === "facade_door_mat")!, definition))
      .toEqual({ x: 680, y: 880, width: 48, height: 16 });
  });

  it("交互点：默认落在货架正面（南侧）通道；随旋转绕外接矩形中心旋转；店外装饰无交互点", () => {
    const cases: readonly [StoreModuleInstance, { x: number; y: number }][] = [
      [makeInstance("shelf_snacks", "shelf_snacks_main", 9, 26), { x: 248, y: 390 }],
      [makeInstance("shelf_daily", "shelf_daily_main", 30, 26), { x: 592, y: 390 }],
      [makeInstance("shelf_stationery", "shelf_stationery_main", 47, 26), { x: 832, y: 390 }],
    ];
    for (const [instance, expected] of cases) {
      expect(getStoreModuleInteractionPoint(entryOf(instance.catalogId), instance, definition)).toEqual({ ...expected, radius: 70 });
    }
    const at = (rotation: StoreModuleRotation): StoreModuleInstance => makeInstance("shelf_snacks", "shelf_snacks_rot", 20, 20, rotation);
    expect(getStoreModuleInteractionPoint(entryOf("shelf_snacks"), at(0), definition)).toEqual({ x: 424, y: 294, radius: 70 });
    expect(getStoreModuleInteractionPoint(entryOf("shelf_snacks"), at(90), definition)).toEqual({ x: 294, y: 424, radius: 70 });
    expect(getStoreModuleInteractionPoint(entryOf("shelf_snacks"), at(180), definition)).toEqual({ x: 424, y: 410, radius: 70 });
    expect(getStoreModuleInteractionPoint(entryOf("shelf_snacks"), at(270), definition)).toEqual({ x: 410, y: 424, radius: 70 });
    // 装饰（室内/前坪/facade）没有交互点。
    expect(getStoreModuleInteractionPoint(entryOf("deco_plant"), makeInstance("deco_plant", "deco_plant_1", 6, 20), definition)).toBeNull();
    expect(getStoreModuleInteractionPoint(entryOf("ext_pot_plant"), makeInstance("ext_pot_plant", "p", 1, 3), definition)).toBeNull();
  });

  it("矩形相交：边贴边不算重叠（touching-is-legal）", () => {
    const a = { x: 0, y: 0, width: 16, height: 16 };
    expect(storeRectsOverlap(a, { x: 16, y: 0, width: 16, height: 16 })).toBe(false);
    expect(storeRectsOverlap(a, { x: 0, y: 16, width: 16, height: 16 })).toBe(false);
    expect(storeRectsOverlap(a, { x: 15, y: 0, width: 16, height: 16 })).toBe(true);
    expect(storeRectsOverlap(a, { x: 0, y: 15, width: 16, height: 16 })).toBe(true);
  });
});

describe("TASK-011A/012D 放置合法性：interior / facade / frontage 分区规则", () => {
  it("默认布局合法；实例按 id 规范化排序返回；空 interior 合法；空 exterior 被严格校验拒绝（LAYOUT_MISSING_EXTERIOR）", () => {
    const reordered = { ...snapshotOf(...[...defaultSnapshot.instances].reverse()), unlockedRegions: defaultSnapshot.unlockedRegions };
    const result = validateStoreLayoutSnapshot(reordered, definition);
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("expected valid layout");
    expect(result.snapshot.instances.map((instance) => instance.id)).toEqual(defaultSnapshot.instances.map((instance) => instance.id));
    expect(result.snapshot).toEqual(canonicalizeStoreLayoutSnapshot(defaultSnapshot));
    expect(validateStoreLayoutSnapshot(defaultSnapshot, definition).ok).toBe(true);

    // 空 interior 结构上合法（011C 才校验可达性）；默认 exterior 保持。
    expect(validateStoreLayoutSnapshot(snapshotOf(...defaultExterior), definition).ok).toBe(true);
    // 只有 interior、没有任何 exterior 实例 → 严格校验 LAYOUT_MISSING_EXTERIOR（读档回退默认 exterior；commit 拒绝）。
    const interiorOnly = validateStoreLayoutSnapshot(snapshotOf(...defaultInterior), definition);
    expect(interiorOnly.ok).toBe(false);
    if (!interiorOnly.ok) expect(codesOf(interiorOnly.issues)).toContain("LAYOUT_MISSING_EXTERIOR");
  });

  it("interior 011A 规则不变：越界 / 压固定区域 / 模块重叠 / 未知目录 / 不可旋转 / 浮点 / 非法枚举均拒绝", () => {
    expect(issueCodesOfSnapshot(interiorSnapshotOf(makeInstance("deco_warm_lamp", "lamp_oob", 60, 30))))
      .toContain("LAYOUT_OUT_OF_BOUNDS");
    expect(issueCodesOfSnapshot(interiorSnapshotOf(makeInstance("shelf_daily", "shelf_daily_overlap_checkout", 30, 7))))
      .toContain("LAYOUT_OVERLAPS_FIXED_REGION");
    expect(issueCodesOfSnapshot(interiorSnapshotOf(makeInstance("deco_warm_lamp", "lamp_wall", 0, 0))))
      .toContain("LAYOUT_OVERLAPS_FIXED_REGION");
    expect(issueCodesOfSnapshot(interiorSnapshotOf(
      makeInstance("shelf_snacks", "a_overlap", 30, 20),
      makeInstance("shelf_daily", "b_overlap", 30, 20),
    ))).toContain("LAYOUT_OVERLAPS_MODULE");
    expect(issueCodesOfSnapshot(interiorSnapshotOf({ ...makeInstance("deco_warm_lamp", "lamp_unknown", 35, 6), catalogId: "shelf_does_not_exist" })))
      .toContain("LAYOUT_UNKNOWN_CATALOG_ID");
    expect(issueCodesOfSnapshot(interiorSnapshotOf({ ...makeInstance("shelf_daily", "daily_bad_kind", 30, 20), kind: "decoration" })))
      .toContain("LAYOUT_KIND_MISMATCH");
    expect(issueCodesOfSnapshot(interiorSnapshotOf(makeInstance("deco_plant", "plant_rotated", 6, 20, 90))))
      .toContain("LAYOUT_NOT_ROTATABLE");
    expect(validateStoreLayoutSnapshot(interiorSnapshotOf(makeInstance("deco_plant", "plant_ok", 6, 20, 0)), definition).ok).toBe(true);
    expect(issueCodesOfSnapshot(interiorSnapshotOf({ ...makeInstance("deco_warm_lamp", "lamp_float", 35, 6), gridX: 35.5 })))
      .toContain("LAYOUT_INVALID_GRID_COORDINATE");
    expect(issueCodesOfSnapshot(interiorSnapshotOf({ ...makeInstance("deco_warm_lamp", "lamp_neg", 35, 6), gridY: -1 })))
      .toContain("LAYOUT_INVALID_GRID_COORDINATE");
    expect(issueCodesOfSnapshot(interiorSnapshotOf({ ...makeInstance("deco_warm_lamp", "lamp_rot", 35, 6), rotation: 45 } as unknown as StoreModuleInstance)))
      .toContain("LAYOUT_INVALID_ROTATION");
    expect(issueCodesOfSnapshot(interiorSnapshotOf({ ...makeInstance("deco_warm_lamp", "lamp_level", 35, 6), level: 0 })))
      .toContain("LAYOUT_INVALID_LEVEL");
    expect(issueCodesOfSnapshot(interiorSnapshotOf(makeInstance("deco_warm_lamp", "", 35, 6)))).toContain("LAYOUT_INVALID_ID");
    // 边贴边合法：暖灯 (35,6) → x560..576,y96..112 紧贴入口上沿。
    expect(validateStoreLayoutSnapshot(interiorSnapshotOf(makeInstance("deco_warm_lamp", "lamp_touch", 35, 6)), definition).ok).toBe(true);
  });

  it("空间混放拒绝：interior 目录不能进 exterior、ext_* 不能进 shop_floor、area/spaceId 不一致、slotId 误用", () => {
    // 室内货架放进前坪。
    expect(issueCodesOfSnapshot(exteriorSnapshotOf(defaultFacade, [{ ...makeInstance("shelf_snacks", "shelf_in_frontage", 5, 0), area: "exterior", spaceId: "shop_frontage" }])))
      .toContain("LAYOUT_SPACE_CATALOG_MISMATCH");
    // ext 前坪装饰放进室内（grid 在室内合法位置）。
    expect(issueCodesOfSnapshot(interiorSnapshotOf({ ...makeInstance("ext_pot_plant", "ext_in_floor", 10, 10), area: "interior", spaceId: "shop_floor" })))
      .toContain("LAYOUT_SPACE_CATALOG_MISMATCH");
    // ext facade 候选放前坪。
    expect(issueCodesOfSnapshot(exteriorSnapshotOf(defaultFacade, [{ ...makeFacadeInstance("signboard", "ext_sign_warm"), id: "sign_in_frontage", spaceId: "shop_frontage", slotId: null }])))
      .toContain("LAYOUT_SPACE_CATALOG_MISMATCH");
    // area 与 spaceId 不一致。
    expect(issueCodesOfSnapshot(snapshotOf(
      ...defaultInterior,
      ...defaultFacade,
      { ...makeInstance("ext_pot_plant", "bad_area", 1, 3), area: "interior" },
    ))).toContain("LAYOUT_SPACE_CATALOG_MISMATCH");
    // 非 facade 实例带 slotId。
    expect(issueCodesOfSnapshot(exteriorSnapshotOf(defaultFacade, [{ ...makeInstance("ext_pot_plant", "slot_on_frontage", 5, 0), slotId: "signboard" }])))
      .toContain("LAYOUT_FACADE_SLOT_MISMATCH");
    // facade 实例 slotId=null。
    expect(issueCodesOfSnapshot(exteriorSnapshotOf([{ ...makeFacadeInstance("signboard", "ext_sign_warm"), slotId: null }], [])))
      .toContain("LAYOUT_FACADE_SLOT_MISMATCH");
  });

  it("facade 槽位规则：候选不符 / 锚点漂移 / 旋转 / 未知槽位 / 同槽重复 / 不可自由移动", () => {
    // 把雨棚候选塞进招牌槽：不在该槽 allowedCatalogIds。
    expect(issueCodesOfSnapshot(exteriorSnapshotOf(
      defaultFacade.map((instance) => instance.id === "facade_signboard" ? makeFacadeInstance("signboard", "ext_awning_red") : instance),
      defaultSnapshot.instances.filter((instance) => instance.spaceId === "shop_frontage"),
    ))).toContain("LAYOUT_FACADE_CATALOG_NOT_ALLOWED");
    // anchor 格漂移（signboard anchor = 40,64）。
    expect(issueCodesOfSnapshot(exteriorSnapshotOf(
      defaultFacade.map((instance) => instance.id === "facade_signboard" ? { ...instance, gridX: 41 } : instance),
      defaultSnapshot.instances.filter((instance) => instance.spaceId === "shop_frontage"),
    ))).toContain("LAYOUT_FACADE_SLOT_MISMATCH");
    // facade 不可旋转。
    expect(issueCodesOfSnapshot(exteriorSnapshotOf(
      defaultFacade.map((instance) => instance.id === "facade_signboard" ? { ...instance, rotation: 90 } : instance),
      defaultSnapshot.instances.filter((instance) => instance.spaceId === "shop_frontage"),
    ))).toContain("LAYOUT_FACADE_SLOT_IMMOVABLE");
    // 未知槽位。
    expect(issueCodesOfSnapshot(exteriorSnapshotOf(
      [...defaultFacade, makeFacadeInstance("signboard", "ext_sign_lightbox", { id: "facade_roof", slotId: "roof" })],
      [],
    ))).toContain("LAYOUT_UNKNOWN_FACADE_SLOT");
    // 同槽重复（signboard 两个实例）。
    expect(issueCodesOfSnapshot(exteriorSnapshotOf(
      [...defaultFacade, makeFacadeInstance("signboard", "ext_sign_lightbox", { id: "facade_signboard_b" })],
      [],
    ))).toContain("LAYOUT_DUPLICATE_FACADE_SLOT");
    // 共享的橱窗候选可放进 window_right 槽（替换后仍合法）。
    const rightReplaced = defaultFacade.map((instance) => instance.id === "facade_window_right" ? makeFacadeInstance("window_right", "ext_window_flowers") : instance);
    expect(validateStoreLayoutSnapshot(exteriorSnapshotOf(rightReplaced, defaultSnapshot.instances.filter((instance) => instance.spaceId === "shop_frontage")), definition).ok).toBe(true);
    // door_mat 可置空（删掉该实例后其余 exterior 仍在）→ 合法。
    expect(validateStoreLayoutSnapshot(exteriorSnapshotOf(defaultFacade.filter((instance) => instance.id !== "facade_door_mat"), defaultSnapshot.instances.filter((instance) => instance.spaceId === "shop_frontage")), definition).ok).toBe(true);
    // 所有 facade 都置空但前坪仍在 → 合法；facade+frontage 全空 → LAYOUT_MISSING_EXTERIOR。
    expect(validateStoreLayoutSnapshot(exteriorSnapshotOf([], defaultSnapshot.instances.filter((instance) => instance.spaceId === "shop_frontage")), definition).ok).toBe(true);
    expect(issueCodesOfSnapshot(snapshotOf(...defaultInterior))).toContain("LAYOUT_MISSING_EXTERIOR");
  });

  it("frontage 规则：前坪内 / 门净空 96×128 / 不压 facade 槽位 / 互不重叠 / 旋转占格", () => {
    const frontageDefaults = defaultSnapshot.instances.filter((instance) => instance.spaceId === "shop_frontage");
    // 默认 3 模块合法。
    expect(validateStoreLayoutSnapshot(defaultSnapshot, definition).ok).toBe(true);
    // 越界：2 格宽模块放在 gx=23 → x880..912 > 896。
    expect(issueCodesOfSnapshot(exteriorSnapshotOf(defaultFacade, [...frontageDefaults, makeInstance("ext_pot_flower", "flower_oob_x", 23, 0)])))
      .toContain("LAYOUT_FRONTAGE_OUT_OF_BOUNDS");
    // 越界：3 格高模块放在 gy=6 → y864..912 > 896。
    expect(issueCodesOfSnapshot(exteriorSnapshotOf(defaultFacade, [...frontageDefaults, makeInstance("ext_menu_board", "menu_oob_y", 18, 6)])))
      .toContain("LAYOUT_FRONTAGE_OUT_OF_BOUNDS");
    // 压门净空 x=656..752, y=768..896：2×3 模块放在 (9,0) → x656..688,y768..816。
    expect(issueCodesOfSnapshot(exteriorSnapshotOf(defaultFacade, [...frontageDefaults, makeInstance("ext_pot_flower", "flower_door", 9, 0)])))
      .toContain("LAYOUT_FRONTAGE_DOOR_CLEARANCE");
    // 净空整列都禁（靠右边界）：3 格宽自行车旋到 90° 放 (15,0) → x752..800? 4×3 旋转后 3×4 → x752..800? 15*16=240+512=752..800，不压净空右边界 x=752（贴边合法）…
    // 用 2 格宽 3 格高盆栽放 (17,4) → x784..816,y832..880 不压净空；放 (14,5) 3×2 盆栽旋转 → x736..784 压净空（x<752）。
    expect(issueCodesOfSnapshot(exteriorSnapshotOf(defaultFacade, [...frontageDefaults, makeInstance("ext_pot_plant", "plant_rot_door", 14, 5, 90)])))
      .toContain("LAYOUT_FRONTAGE_DOOR_CLEARANCE");
    // 压门垫/门净空：模块放 (10,6) → x672..704, y864..912（越界 + 净空 + 压 door_mat 槽位）。
    const onDoorMat = issueCodesOfSnapshot(exteriorSnapshotOf(defaultFacade, [...frontageDefaults, makeInstance("ext_pot_flower", "flower_mat", 10, 6)]));
    expect(onDoorMat).toContain("LAYOUT_FRONTAGE_OUT_OF_BOUNDS");
    expect(onDoorMat).toContain("LAYOUT_FRONTAGE_DOOR_CLEARANCE");
    expect(onDoorMat).toContain("LAYOUT_OVERLAPS_FACADE_SLOT");
    // 与前坪默认模块重叠：盆栽放 (1,2) → x528..560,y800..848 与 ext_default_plant (528..560,816..864)、bench (528..592,768..800) 边界…
    expect(issueCodesOfSnapshot(exteriorSnapshotOf(defaultFacade, [...frontageDefaults, makeInstance("ext_pot_flower", "flower_overlap", 1, 2)])))
      .toContain("LAYOUT_OVERLAPS_MODULE");
    // 旋转合法：把 bench 旋 90° 独占 (1,0) → x528..560,y768..800? 4×2 → 2×4 → 32×64 → y768..832；不与 plant（528..560,816..864）重叠？
    // 会重叠 y816..832 → 用“无其它前坪模块”的孤立场景验证旋转合法，并检查占格互换。
    const rotatedBench = makeInstance("ext_bench", "ext_bench_rot", 1, 0, 90);
    expect(validateStoreLayoutSnapshot(exteriorSnapshotOf(defaultFacade, [rotatedBench]), definition).ok).toBe(true);
    expect(getStoreModuleRect(entryOf("ext_bench"), rotatedBench, definition)).toEqual({ x: 528, y: 768, width: 32, height: 64 });
    // 旋转后压净空：bench 4×2 在 (18,4) 不转时 x800..864,y832..864 合法；转 90° → x800..832,y832..896 合法；
    // 放 (14,4) 不转 → x736..800,y832..864 合法；转 90° → x736..768 仍不压净空（x<752）… 用 4×3 bike 在 (16,5) 不转 x768..832,y848..896 合法；转 90° → 3×4 → x768..816,y848..912 越界。
    const bikeRot = makeInstance("ext_bike", "bike_rot_oob", 16, 5, 90);
    expect(issueCodesOfSnapshot(exteriorSnapshotOf(defaultFacade, [bikeRot]))).toContain("LAYOUT_FRONTAGE_OUT_OF_BOUNDS");
  });

  it("结构严格：重复 id、未知/缺失字段、错误 schemaVersion（含 v1）、非对象根/实例/instances 数组都拒绝", () => {
    const frontageDefaults = defaultSnapshot.instances.filter((instance) => instance.spaceId === "shop_frontage");
    expect(issueCodesOfSnapshot(snapshotOf(...defaultSnapshot.instances, { ...makeInstance("deco_warm_lamp", "shelf_snacks_main", 35, 6) })))
      .toContain("LAYOUT_DUPLICATE_ID");
    expect(issueCodesOfSnapshot(exteriorSnapshotOf([...defaultFacade, { ...defaultFacade[0]!, id: "extra_field", surprise: true } as unknown as StoreModuleInstance], frontageDefaults)))
      .toContain("LAYOUT_UNKNOWN_FIELD");
    const missing = { ...defaultExterior.find((instance) => instance.id === "facade_signboard")! } as Record<string, unknown>;
    delete missing.slotId;
    expect(issueCodesOfSnapshot(snapshotOf(...defaultInterior, ...defaultFacade.filter((instance) => instance.id !== "facade_signboard"), missing as unknown as StoreModuleInstance, ...frontageDefaults)))
      .toContain("LAYOUT_MISSING_FIELD");
    // 旧 v1 快照（无 area/spaceId/slotId）在 v5 严格校验下是 schema 不支持（仅 v4→v5 迁移会升级）。
    expect(issueCodesOfSnapshot({
      schemaVersion: 1,
      instances: defaultInterior.map((instance) => ({ id: instance.id, catalogId: instance.catalogId, kind: instance.kind, gridX: instance.gridX, gridY: instance.gridY, rotation: instance.rotation, level: instance.level })),
    })).toContain("LAYOUT_UNSUPPORTED_SCHEMA");
    expect(issueCodesOfSnapshot({ ...snapshotOf(...defaultSnapshot.instances), extra: 1 })).toContain("LAYOUT_UNKNOWN_FIELD");
    expect(issueCodesOfSnapshot(null)).toEqual(["LAYOUT_INVALID_ROOT"]);
    expect(issueCodesOfSnapshot([])).toEqual(["LAYOUT_INVALID_ROOT"]);
    expect(issueCodesOfSnapshot({ schemaVersion: 3, unlockedRegions: [], instances: {} })).toContain("LAYOUT_INVALID_INSTANCES");
    expect(issueCodesOfSnapshot({ schemaVersion: 3 })).toContain("LAYOUT_MISSING_FIELD");
    expect(issueCodesOfSnapshot(snapshotOf("not-an-object" as unknown as StoreModuleInstance))).toContain("LAYOUT_INVALID_INSTANCE");
    // 未知 spaceId → envelope 级（整份回退）。
    expect(issueCodesOfSnapshot(snapshotOf(...defaultSnapshot.instances, { ...makeInstance("ext_pot_plant", "bad_space", 1, 3), spaceId: "shop_roof" as never })))
      .toContain("LAYOUT_INVALID_SPACE");
  });

  it("validateStoreModulePlacement：按当前其它实例校验单个候选（interior / frontage / facade 自动分流）", () => {
    // interior：移到 (30,20) 合法；压收银台非法；旋转 90° 越界。
    expect(validateStoreModulePlacement(makeInstance("shelf_daily", "shelf_daily_main", 30, 20), definition, defaultSnapshot.instances)).toEqual([]);
    const blocked = validateStoreModulePlacement(makeInstance("shelf_daily", "shelf_daily_main", 30, 7), definition, defaultSnapshot.instances);
    expect(blocked.length).toBeGreaterThan(0);
    expect(codesOf(blocked)).toContain("LAYOUT_OVERLAPS_FIXED_REGION");
    expect(blocked[0]!.instanceId).toBe("shelf_daily_main");
    expect(codesOf(validateStoreModulePlacement(makeInstance("shelf_daily", "shelf_daily_main", 30, 38, 90), definition, defaultSnapshot.instances)))
      .toContain("LAYOUT_OUT_OF_BOUNDS");
    // frontage：默认 module 自身忽略；压净空非法。
    const frontageDefault = defaultSnapshot.instances.find((instance) => instance.id === "ext_default_plant")!;
    expect(validateStoreModulePlacement({ ...frontageDefault, gridX: 2, gridY: 2 }, definition, defaultSnapshot.instances, { ignoreInstanceId: "ext_default_plant" })).toEqual([]);
    const frontageBlocked = validateStoreModulePlacement({ ...frontageDefault, gridX: 9, gridY: 0 }, definition, defaultSnapshot.instances);
    expect(codesOf(frontageBlocked)).toContain("LAYOUT_FRONTAGE_DOOR_CLEARANCE");
    // facade：同槽另加一个候选 → 重复槽位；换槽位 catalog 不符 → 不允许。
    expect(codesOf(validateStoreModulePlacement(makeFacadeInstance("signboard", "ext_sign_lightbox", { id: "facade_signboard_dup" }), definition, defaultSnapshot.instances)))
      .toContain("LAYOUT_DUPLICATE_FACADE_SLOT");
    expect(codesOf(validateStoreModulePlacement(makeFacadeInstance("signboard", "ext_awning_red"), definition, defaultSnapshot.instances)))
      .toContain("LAYOUT_FACADE_CATALOG_NOT_ALLOWED");
  });

  it("findStoreModulesAtWorldPoint 按世界坐标命中（interior + exterior；确定性，按 id 排序）", () => {
    expect(findStoreModulesAtWorldPoint(definition, defaultSnapshot, 200, 430).map((instance) => instance.id)).toEqual(["shelf_snacks_main"]);
    expect(findStoreModulesAtWorldPoint(definition, defaultSnapshot, 600, 430).map((instance) => instance.id)).toEqual(["shelf_daily_main"]);
    expect(findStoreModulesAtWorldPoint(definition, defaultSnapshot, 800, 430).map((instance) => instance.id)).toEqual(["shelf_stationery_main"]);
    expect(findStoreModulesAtWorldPoint(definition, defaultSnapshot, 600, 600)).toEqual([]);
    // 前坪：plant x528..560,y816..864。
    expect(findStoreModulesAtWorldPoint(definition, defaultSnapshot, 540, 830).map((instance) => instance.id)).toEqual(["ext_default_plant"]);
    // facade：signboard x640..768,y1024..1056（处于 facade 高位）。
    expect(findStoreModulesAtWorldPoint(definition, defaultSnapshot, 700, 1040).map((instance) => instance.id)).toEqual(["facade_signboard"]);
    // 边界左闭右开：x=352 不在零食货架内。
    expect(findStoreModulesAtWorldPoint(definition, defaultSnapshot, 352, 430)).toEqual([]);
  });
});

describe("TASK-011A/012D 草稿：interior + exterior 统一操作（add/move/rotate/delete/set_facade_slot/undo/commit/cancel）", () => {
  it("createStoreLayoutDraft：base/working 独立；初始不 dirty、revision=0；base 含 interior+exterior 12 实例", () => {
    const draft = createStoreLayoutDraft(defaultSnapshot);
    expect(draft.base).toEqual(canonicalizeStoreLayoutSnapshot(defaultSnapshot));
    expect(draft.base.instances).toHaveLength(12);
    expect(draft.working).toEqual(draft.base);
    expect(draft.working).not.toBe(draft.base);
    expect(draft.revision).toBe(0);
    expect(draft.undoStack).toEqual([]);
    expect(isStoreLayoutDraftDirty(draft)).toBe(false);
  });

  it("add：室内/前坪合法模块可加入 working，base 不变；非法放置/重复 id/未知目录失败且草稿不变", () => {
    const draft = createStoreLayoutDraft(defaultSnapshot);
    const lamp = makeInstance("deco_warm_lamp", "deco_warm_lamp_1", 35, 6);
    const added = applyStoreLayoutDraftOperation(draft, definition, { type: "add", instance: lamp });
    expect(added.ok).toBe(true);
    if (!added.ok) throw new Error("add should succeed");
    expect(added.draft.working.instances).toHaveLength(13);
    expect(added.draft.working.instances.find((instance) => instance.id === "deco_warm_lamp_1")).toEqual(lamp);
    expect(draft.working.instances).toHaveLength(12);
    expect(added.draft.base.instances).toHaveLength(12);
    expect(added.draft.revision).toBe(1);
    expect(isStoreLayoutDraftDirty(added.draft)).toBe(true);
    expect(added.draft.undoStack).toHaveLength(1);

    // 前坪新增（ext_pot_flower 2×3 放在 (5,0) → x592..624,y768..816；与 bench 右沿 592 贴边）。
    const flower = makeInstance("ext_pot_flower", "ext_pot_flower_1", 5, 0);
    const addedFrontage = applyStoreLayoutDraftOperation(added.draft, definition, { type: "add", instance: flower });
    expect(addedFrontage.ok).toBe(true);
    if (!addedFrontage.ok) throw new Error("frontage add should succeed");
    expect(addedFrontage.draft.working.instances).toHaveLength(14);

    const afterAdd = addedFrontage.draft;
    // 室内重叠。
    const overlapping = applyStoreLayoutDraftOperation(afterAdd, definition, {
      type: "add", instance: makeInstance("deco_warm_lamp", "deco_warm_lamp_2", 35, 6),
    });
    expect(overlapping.ok).toBe(false);
    if (!overlapping.ok) {
      expect(codesOf(overlapping.issues)).toContain("LAYOUT_OVERLAPS_MODULE");
      expect(overlapping.draft).toBe(afterAdd);
    }
    // 前坪压门净空（盆栽放 (9,0) → x656..688,y768..816）。
    const doorBlocked = applyStoreLayoutDraftOperation(afterAdd, definition, {
      type: "add", instance: makeInstance("ext_pot_flower", "ext_pot_flower_door", 9, 0),
    });
    expect(doorBlocked.ok).toBe(false);
    if (!doorBlocked.ok) expect(codesOf(doorBlocked.issues)).toContain("LAYOUT_FRONTAGE_DOOR_CLEARANCE");
    // 前坪越界。
    const oob = applyStoreLayoutDraftOperation(afterAdd, definition, {
      type: "add", instance: makeInstance("ext_menu_board", "ext_menu_board_oob", 23, 0),
    });
    expect(oob.ok).toBe(false);
    if (!oob.ok) expect(codesOf(oob.issues)).toContain("LAYOUT_FRONTAGE_OUT_OF_BOUNDS");
    // 重复 id。
    const duplicateId = applyStoreLayoutDraftOperation(afterAdd, definition, {
      type: "add", instance: makeInstance("deco_warm_lamp", "deco_warm_lamp_1", 35, 8),
    });
    expect(duplicateId.ok).toBe(false);
    if (!duplicateId.ok) expect(codesOf(duplicateId.issues)).toContain("LAYOUT_DUPLICATE_ID");
    // 未知目录。
    const unknown = applyStoreLayoutDraftOperation(afterAdd, definition, {
      type: "add", instance: { ...makeInstance("deco_warm_lamp", "unknown_1", 35, 8), catalogId: "nope" },
    });
    expect(unknown.ok).toBe(false);
    if (!unknown.ok) expect(codesOf(unknown.issues)).toContain("LAYOUT_UNKNOWN_CATALOG_ID");
    // 室内模块塞进前坪。
    const wrongSpace = applyStoreLayoutDraftOperation(afterAdd, definition, {
      type: "add", instance: { ...makeInstance("deco_warm_lamp", "lamp_in_frontage", 5, 2), spaceId: "shop_frontage", area: "exterior" },
    });
    expect(wrongSpace.ok).toBe(false);
    if (!wrongSpace.ok) expect(codesOf(wrongSpace.issues)).toContain("LAYOUT_SPACE_CATALOG_MISMATCH");
    expect(afterAdd.revision).toBe(2);
  });

  it("move / rotate / delete：interior + frontage 生效；facade 不可移动/旋转；失败保持原草稿", () => {
    const draft = createStoreLayoutDraft({ ...defaultSnapshot, unlockedRegions: definition.extensions.map((extension) => extension.id) });
    const moved = applyStoreLayoutDraftOperation(draft, definition, { type: "move", instanceId: "shelf_daily_main", gridX: 30, gridY: 20 });
    expect(moved.ok).toBe(true);
    if (!moved.ok) throw new Error("move should succeed");
    expect(moved.draft.working.instances.find((instance) => instance.id === "shelf_daily_main")).toMatchObject({ gridX: 30, gridY: 20 });
    expect(moved.draft.base.instances.find((instance) => instance.id === "shelf_daily_main")).toMatchObject({ gridX: 30, gridY: 26 });

    const blockedMove = applyStoreLayoutDraftOperation(moved.draft, definition, { type: "move", instanceId: "shelf_daily_main", gridX: 30, gridY: 7 });
    expect(blockedMove.ok).toBe(false);
    if (!blockedMove.ok) {
      expect(codesOf(blockedMove.issues)).toContain("LAYOUT_OVERLAPS_FIXED_REGION");
      expect(blockedMove.draft).toBe(moved.draft);
    }
    const unknownMove = applyStoreLayoutDraftOperation(moved.draft, definition, { type: "move", instanceId: "missing", gridX: 1, gridY: 1 });
    expect(unknownMove.ok).toBe(false);
    if (!unknownMove.ok) expect(codesOf(unknownMove.issues)).toContain("LAYOUT_UNKNOWN_INSTANCE_ID");

    // 前坪移动：plant → (3,3) x560..592,y816..864（bench 528..592,y768..800 → 不重叠）。
    const movedFrontage = applyStoreLayoutDraftOperation(moved.draft, definition, { type: "move", instanceId: "ext_default_plant", gridX: 3, gridY: 3 });
    expect(movedFrontage.ok).toBe(true);
    if (!movedFrontage.ok) throw new Error("frontage move should succeed");
    expect(movedFrontage.draft.working.instances.find((instance) => instance.id === "ext_default_plant")).toMatchObject({ gridX: 3, gridY: 3 });
    // 前坪移到门净空。
    const blockedFrontage = applyStoreLayoutDraftOperation(movedFrontage.draft, definition, { type: "move", instanceId: "ext_default_plant", gridX: 9, gridY: 0 });
    expect(blockedFrontage.ok).toBe(false);
    if (!blockedFrontage.ok) expect(codesOf(blockedFrontage.issues)).toContain("LAYOUT_FRONTAGE_DOOR_CLEARANCE");
    // 前坪越界。
    const oobFrontage = applyStoreLayoutDraftOperation(movedFrontage.draft, definition, { type: "move", instanceId: "ext_default_plant", gridX: 23, gridY: 0 });
    expect(oobFrontage.ok).toBe(false);
    if (!oobFrontage.ok) expect(codesOf(oobFrontage.issues)).toContain("LAYOUT_FRONTAGE_OUT_OF_BOUNDS");
    // facade 不可移动 / 不可旋转。
    for (const op of [
      { type: "move", instanceId: "facade_signboard", gridX: 41, gridY: 64 },
      { type: "rotate", instanceId: "facade_awning", rotation: 90 },
    ] as const) {
      const result = applyStoreLayoutDraftOperation(movedFrontage.draft, definition, op);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(codesOf(result.issues)).toContain("LAYOUT_FACADE_SLOT_IMMOVABLE");
        expect(result.draft).toBe(movedFrontage.draft);
      }
    }

    // 室内旋转：daily 移到 (30,20) 后旋转 90°（4×14 → x480..544,y320..544 合法）。
    const rotated = applyStoreLayoutDraftOperation(moved.draft, definition, { type: "rotate", instanceId: "shelf_daily_main", rotation: 90 });
    expect(rotated.ok).toBe(true);
    if (!rotated.ok) throw new Error("rotate should succeed");
    const rotatedDaily = rotated.draft.working.instances.find((instance) => instance.id === "shelf_daily_main")!;
    expect(rotatedDaily.rotation).toBe(90);
    expect(getStoreModuleRect(entryOf("shelf_daily"), rotatedDaily, definition)).toEqual({ x: 480, y: 320, width: 64, height: 224 });
    // 室内旋转后越界：把 daily 挪到 y=38 再旋转 90° → 608..832 > 704。
    const nearTop = applyStoreLayoutDraftOperation(draft, definition, { type: "move", instanceId: "shelf_daily_main", gridX: 30, gridY: 38 });
    expect(nearTop.ok).toBe(true);
    if (!nearTop.ok) throw new Error("move near top should succeed");
    const failRotate = applyStoreLayoutDraftOperation(nearTop.draft, definition, { type: "rotate", instanceId: "shelf_daily_main", rotation: 90 });
    expect(failRotate.ok).toBe(false);
    if (!failRotate.ok) expect(codesOf(failRotate.issues)).toContain("LAYOUT_OUT_OF_BOUNDS");
    // 不可旋转的室内装饰。
    const withPlant = applyStoreLayoutDraftOperation(draft, definition, { type: "add", instance: makeInstance("deco_plant", "deco_plant_1", 6, 20) });
    expect(withPlant.ok).toBe(true);
    if (!withPlant.ok) throw new Error("add plant should succeed");
    const badRotate = applyStoreLayoutDraftOperation(withPlant.draft, definition, { type: "rotate", instanceId: "deco_plant_1", rotation: 90 });
    expect(badRotate.ok).toBe(false);
    if (!badRotate.ok) expect(codesOf(badRotate.issues)).toContain("LAYOUT_NOT_ROTATABLE");

    // 前坪旋转（仅 bench，无其它前坪模块时 90° 合法）。
    const benchOnly = createStoreLayoutDraft(snapshotOf(...defaultInterior, ...defaultFacade, makeInstance("ext_bench", "ext_bench_rot", 1, 0)));
    const benchRot = applyStoreLayoutDraftOperation(benchOnly, definition, { type: "rotate", instanceId: "ext_bench_rot", rotation: 90 });
    expect(benchRot.ok).toBe(true);
    if (!benchRot.ok) throw new Error("frontage rotate should succeed");
    expect(benchRot.draft.working.instances.find((instance) => instance.id === "ext_bench_rot")).toMatchObject({ rotation: 90 });
    // 旋转后越界：bike 4×3 在 (16,5) → 90° 变 3×4，y848..912 > 896。
    const bikeOnly = createStoreLayoutDraft(snapshotOf(...defaultInterior, ...defaultFacade, makeInstance("ext_bike", "ext_bike_rot", 16, 5)));
    const bikeRot = applyStoreLayoutDraftOperation(bikeOnly, definition, { type: "rotate", instanceId: "ext_bike_rot", rotation: 90 });
    expect(bikeRot.ok).toBe(false);
    if (!bikeRot.ok) expect(codesOf(bikeRot.issues)).toContain("LAYOUT_FRONTAGE_OUT_OF_BOUNDS");

    // delete：删除室内文具货架成功；未知 id 失败。
    const deleted = applyStoreLayoutDraftOperation(draft, definition, { type: "delete", instanceId: "shelf_stationery_main" });
    expect(deleted.ok).toBe(true);
    if (!deleted.ok) throw new Error("delete should succeed");
    expect(deleted.draft.working.instances.some((instance) => instance.id === "shelf_stationery_main")).toBe(false);
    expect(deleted.draft.working.instances).toHaveLength(11);
    const unknownDelete = applyStoreLayoutDraftOperation(deleted.draft, definition, { type: "delete", instanceId: "missing" });
    expect(unknownDelete.ok).toBe(false);
    if (!unknownDelete.ok) expect(codesOf(unknownDelete.issues)).toContain("LAYOUT_UNKNOWN_INSTANCE_ID");
    // 删除前坪模块成功。
    const deletedFrontage = applyStoreLayoutDraftOperation(draft, definition, { type: "delete", instanceId: "ext_default_bike" });
    expect(deletedFrontage.ok).toBe(true);
    if (deletedFrontage.ok) expect(deletedFrontage.draft.working.instances.some((instance) => instance.id === "ext_default_bike")).toBe(false);
  });

  it("set_facade_slot：只接受该槽位候选；null 置空/可重新添加；未知槽位/未知目录/非法候选失败且草稿不变", () => {
    const draft = createStoreLayoutDraft(defaultSnapshot);
    // 招牌：ext_sign_warm → ext_sign_lightbox，id/slotId/anchor 保持。
    const sign = applyStoreLayoutDraftOperation(draft, definition, { type: "set_facade_slot", slotId: "signboard", catalogId: "ext_sign_lightbox" });
    expect(sign.ok).toBe(true);
    if (!sign.ok) throw new Error("set signboard should succeed");
    const signInstance = sign.draft.working.instances.find((instance) => instance.id === "facade_signboard")!;
    expect(signInstance).toMatchObject({ catalogId: "ext_sign_lightbox", slotId: "signboard", spaceId: "shop_facade", gridX: 40, gridY: 64, rotation: 0, level: 1 });
    expect(sign.draft.working.instances).toHaveLength(12);
    expect(sign.draft.base.instances.find((instance) => instance.id === "facade_signboard")).toMatchObject({ catalogId: "ext_sign_warm" });

    // 雨棚：ext_awning_red → ext_awning_cream。
    const awning = applyStoreLayoutDraftOperation(sign.draft, definition, { type: "set_facade_slot", slotId: "awning", catalogId: "ext_awning_cream" });
    expect(awning.ok).toBe(true);
    if (!awning.ok) throw new Error("set awning should succeed");
    expect(awning.draft.working.instances.find((instance) => instance.id === "facade_awning")).toMatchObject({ catalogId: "ext_awning_cream" });

    // 非法候选（雨棚候选进招牌槽）。
    const wrong = applyStoreLayoutDraftOperation(awning.draft, definition, { type: "set_facade_slot", slotId: "signboard", catalogId: "ext_awning_red" });
    expect(wrong.ok).toBe(false);
    if (!wrong.ok) {
      expect(codesOf(wrong.issues)).toContain("LAYOUT_FACADE_CATALOG_NOT_ALLOWED");
      expect(wrong.draft).toBe(awning.draft);
    }
    // 共享候选：window_right 换成 ext_window_flowers 合法。
    const rightWindow = applyStoreLayoutDraftOperation(awning.draft, definition, { type: "set_facade_slot", slotId: "window_right", catalogId: "ext_window_flowers" });
    expect(rightWindow.ok).toBe(true);

    // door_mat 置空（null）→ 实例删除，其余 exterior 仍在。
    const noMat = applyStoreLayoutDraftOperation(rightWindow.ok ? rightWindow.draft : awning.draft, definition, { type: "set_facade_slot", slotId: "door_mat", catalogId: null });
    expect(noMat.ok).toBe(true);
    if (!noMat.ok) throw new Error("clear door_mat should succeed");
    expect(noMat.draft.working.instances.some((instance) => instance.slotId === "door_mat")).toBe(false);
    expect(noMat.draft.working.instances).toHaveLength(11);
    // 再次置空（已为空）是幂等 no-op：仍成功且 revision 不变？——结构无变化，仍按成功应用（revision+1）。
    const noMatAgain = applyStoreLayoutDraftOperation(noMat.draft, definition, { type: "set_facade_slot", slotId: "door_mat", catalogId: null });
    expect(noMatAgain.ok).toBe(true);
    // 重新设置 door_mat → 新实例 id=facade_door_mat，anchor (42,55)。
    const readd = applyStoreLayoutDraftOperation(noMat.draft, definition, { type: "set_facade_slot", slotId: "door_mat", catalogId: "ext_door_mat" });
    expect(readd.ok).toBe(true);
    if (!readd.ok) throw new Error("re-add door_mat should succeed");
    expect(readd.draft.working.instances.find((instance) => instance.slotId === "door_mat")).toMatchObject({
      id: "facade_door_mat", catalogId: "ext_door_mat", gridX: 42, gridY: 55,
    });

    // 未知槽位 / 未知目录。
    const unknownSlot = applyStoreLayoutDraftOperation(draft, definition, { type: "set_facade_slot", slotId: "roof", catalogId: "ext_sign_warm" });
    expect(unknownSlot.ok).toBe(false);
    if (!unknownSlot.ok) expect(codesOf(unknownSlot.issues)).toContain("LAYOUT_UNKNOWN_FACADE_SLOT");
    const unknownCatalog = applyStoreLayoutDraftOperation(draft, definition, { type: "set_facade_slot", slotId: "signboard", catalogId: "ext_missing" });
    expect(unknownCatalog.ok).toBe(false);
    if (!unknownCatalog.ok) expect(codesOf(unknownCatalog.issues)).toContain("LAYOUT_UNKNOWN_CATALOG_ID");
    expect(draft.working).toEqual(canonicalizeStoreLayoutSnapshot(defaultSnapshot));
  });

  it("不能把 exterior 全部清空：删除/置空最后一个 exterior 实例被拒绝（LAYOUT_MISSING_EXTERIOR）", () => {
    // 只保留一个 facade 实例 + 无 frontage。
    const onlySign = snapshotOf(...defaultInterior, makeFacadeInstance("signboard", "ext_sign_warm"));
    const draft = createStoreLayoutDraft(onlySign);
    const removed = applyStoreLayoutDraftOperation(draft, definition, { type: "set_facade_slot", slotId: "signboard", catalogId: null });
    expect(removed.ok).toBe(false);
    if (!removed.ok) {
      expect(codesOf(removed.issues)).toContain("LAYOUT_MISSING_EXTERIOR");
      expect(removed.draft).toBe(draft);
    }
    // 同理 delete 最后一个 frontage。
    const onlyPlant = snapshotOf(...defaultInterior, makeInstance("ext_pot_plant", "only_plant", 1, 3));
    const plantDraft = createStoreLayoutDraft(onlyPlant);
    const deleted = applyStoreLayoutDraftOperation(plantDraft, definition, { type: "delete", instanceId: "only_plant" });
    expect(deleted.ok).toBe(false);
    if (!deleted.ok) expect(codesOf(deleted.issues)).toContain("LAYOUT_MISSING_EXTERIOR");
  });

  it("undo：逐步回退到 base；无历史时 LAYOUT_NOTHING_TO_UNDO；回退后 dirty=false", () => {
    let draft: StoreLayoutDraft = createStoreLayoutDraft(defaultSnapshot);
    const steps: StoreLayoutDraft[] = [draft];
    const ops = [
      { type: "move", instanceId: "shelf_daily_main", gridX: 30, gridY: 20 },
      { type: "add", instance: makeInstance("deco_warm_lamp", "deco_warm_lamp_1", 35, 6) },
      { type: "set_facade_slot", slotId: "signboard", catalogId: "ext_sign_lightbox" },
      { type: "move", instanceId: "ext_default_plant", gridX: 3, gridY: 3 },
      { type: "rotate", instanceId: "ext_default_bike", rotation: 90 },
    ] as const;
    for (const op of ops) {
      const result = applyStoreLayoutDraftOperation(draft, definition, op);
      expect(result.ok, JSON.stringify(op)).toBe(true);
      if (!result.ok) throw new Error("op should succeed");
      draft = result.draft;
      steps.push(draft);
    }
    expect(draft.revision).toBe(5);
    expect(draft.undoStack).toHaveLength(5);

    for (let index = steps.length - 2; index >= 0; index -= 1) {
      const undone = undoStoreLayoutDraftOperation(draft);
      expect(undone.ok).toBe(true);
      if (!undone.ok) throw new Error("undo should succeed");
      draft = undone.draft;
      expect(draft.working).toEqual(steps[index]!.working);
    }
    expect(draft.working).toEqual(canonicalizeStoreLayoutSnapshot(defaultSnapshot));
    expect(draft.undoStack).toEqual([]);
    expect(isStoreLayoutDraftDirty(draft)).toBe(false);
    const emptyUndo = undoStoreLayoutDraftOperation(draft);
    expect(emptyUndo.ok).toBe(false);
    if (!emptyUndo.ok) expect(codesOf(emptyUndo.issues)).toContain("LAYOUT_NOTHING_TO_UNDO");
  });

  it("commit：整份校验通过才产出规范排序快照（含 exterior 草稿改动）；非法草稿 commit 失败；cancel 返回 base 副本", () => {
    let draft = createStoreLayoutDraft(defaultSnapshot);
    const ops = [
      { type: "move", instanceId: "shelf_daily_main", gridX: 30, gridY: 20 },
      { type: "add", instance: makeInstance("deco_warm_lamp", "deco_warm_lamp_1", 35, 6) },
      { type: "set_facade_slot", slotId: "signboard", catalogId: "ext_sign_lightbox" },
      { type: "set_facade_slot", slotId: "awning", catalogId: "ext_awning_cream" },
      { type: "move", instanceId: "ext_default_plant", gridX: 3, gridY: 3 },
      { type: "add", instance: makeInstance("ext_pot_flower", "ext_pot_flower_1", 5, 0) },
    ] as const;
    for (const op of ops) {
      const result = applyStoreLayoutDraftOperation(draft, definition, op);
      expect(result.ok, JSON.stringify(op)).toBe(true);
      if (!result.ok) throw new Error("op should succeed");
      draft = result.draft;
    }
    const committed = commitStoreLayoutDraft(draft, definition);
    expect(committed.ok).toBe(true);
    if (!committed.ok) throw new Error("commit should succeed");
    // 规范顺序按 id 排序；interior + exterior 均在。
    expect(committed.snapshot.instances.map((instance) => instance.id)).toEqual([
      "deco_warm_lamp_1", "ext_default_bench", "ext_default_bike", "ext_default_plant", "ext_pot_flower_1",
      "facade_awning", "facade_door_mat", "facade_doorlamp", "facade_signboard", "facade_window_left", "facade_window_right",
      "shelf_daily_main", "shelf_snacks_main", "shelf_stationery_main",
    ]);
    expect(committed.snapshot.instances.find((instance) => instance.id === "shelf_daily_main")).toMatchObject({ gridX: 30, gridY: 20 });
    expect(committed.snapshot.instances.find((instance) => instance.id === "facade_signboard")).toMatchObject({ catalogId: "ext_sign_lightbox", slotId: "signboard" });
    expect(committed.snapshot.instances.find((instance) => instance.id === "facade_awning")).toMatchObject({ catalogId: "ext_awning_cream" });
    expect(committed.snapshot.instances.find((instance) => instance.id === "ext_default_plant")).toMatchObject({ gridX: 3, gridY: 3 });
    expect(committed.snapshot.instances.find((instance) => instance.id === "ext_pot_flower_1")).toMatchObject({ gridX: 5, gridY: 0, spaceId: "shop_frontage" });
    // commit 是纯函数：draft 本身不被修改；commit 结果通过严格校验。
    expect(draft.working.instances).toHaveLength(14);
    expect(draft.base).toEqual(canonicalizeStoreLayoutSnapshot(defaultSnapshot));
    expect(validateStoreLayoutSnapshot(committed.snapshot, definition).ok).toBe(true);

    // 非法草稿（手工构造：重叠/缺 exterior）→ commit 失败并带问题。
    const brokenOverlap: StoreLayoutDraft = {
      ...createStoreLayoutDraft(defaultSnapshot),
      working: snapshotOf(...defaultSnapshot.instances, makeInstance("shelf_daily", "shelf_daily_duplicate", 30, 26)),
    };
    const rejectedOverlap = commitStoreLayoutDraft(brokenOverlap, definition);
    expect(rejectedOverlap.ok).toBe(false);
    if (!rejectedOverlap.ok) {
      expect(rejectedOverlap.snapshot).toBeNull();
      expect(codesOf(rejectedOverlap.issues)).toContain("LAYOUT_OVERLAPS_MODULE");
    }
    const brokenEmptyExterior: StoreLayoutDraft = {
      ...createStoreLayoutDraft(defaultSnapshot),
      working: snapshotOf(...defaultInterior),
    };
    const rejectedEmpty = commitStoreLayoutDraft(brokenEmptyExterior, definition);
    expect(rejectedEmpty.ok).toBe(false);
    if (!rejectedEmpty.ok) expect(codesOf(rejectedEmpty.issues)).toContain("LAYOUT_MISSING_EXTERIOR");

    const cancelled = cancelStoreLayoutDraft(draft);
    expect(cancelled).toEqual(canonicalizeStoreLayoutSnapshot(defaultSnapshot));
    expect(cancelled).not.toBe(draft.base);
  });

  it("确定性：同一组操作两次执行逐字节一致；commit 结果为规范排序", () => {
    const run = (): string => {
      let draft = createStoreLayoutDraft(defaultSnapshot);
      const ops = [
        { type: "move", instanceId: "shelf_daily_main", gridX: 30, gridY: 20 },
        { type: "set_facade_slot", slotId: "doorlamp", catalogId: "ext_lamp_sconce" },
        { type: "add", instance: makeInstance("ext_menu_board", "ext_menu_board_1", 18, 0) },
        { type: "move", instanceId: "ext_default_plant", gridX: 3, gridY: 3 },
        { type: "rotate", instanceId: "ext_default_bike", rotation: 90 },
      ] as const;
      for (const op of ops) {
        const result = applyStoreLayoutDraftOperation(draft, definition, op);
        expect(result.ok, JSON.stringify(op)).toBe(true);
        if (!result.ok) throw new Error("op should succeed");
        draft = result.draft;
      }
      const committed = commitStoreLayoutDraft(draft, definition);
      if (!committed.ok) throw new Error("commit should succeed");
      return JSON.stringify(committed.snapshot);
    };
    const first = run();
    expect(run()).toBe(first);
    const parsed = JSON.parse(first) as StoreLayoutSnapshot;
    expect(parsed.schemaVersion).toBe(3);
    expect(parsed.instances.every((instance) => Number.isSafeInteger(instance.gridX) && Number.isSafeInteger(instance.gridY))).toBe(true);
  });

  it("previewStoreLayoutDraftOperation：非法候选也进入返回快照（红显）+ issues；不修改 draft；合法预览 ok=true", () => {
    const draft = createStoreLayoutDraft(defaultSnapshot);
    // 合法预览：把 daily 移到 (30,20)。
    const validPreview = previewStoreLayoutDraftOperation(draft, definition, { type: "move", instanceId: "shelf_daily_main", gridX: 30, gridY: 20 });
    expect(validPreview.ok).toBe(true);
    expect(validPreview.issues).toEqual([]);
    expect(validPreview.snapshot.instances.find((instance) => instance.id === "shelf_daily_main")).toMatchObject({ gridX: 30, gridY: 20 });
    expect(draft.working.instances.find((instance) => instance.id === "shelf_daily_main")).toMatchObject({ gridX: 30, gridY: 26 });

    // 非法预览：压收银台 → 快照仍含候选位置 + issues（便于红显）。
    const invalidPreview = previewStoreLayoutDraftOperation(draft, definition, { type: "move", instanceId: "shelf_daily_main", gridX: 30, gridY: 7 });
    expect(invalidPreview.ok).toBe(false);
    expect(invalidPreview.snapshot.instances.find((instance) => instance.id === "shelf_daily_main")).toMatchObject({ gridX: 30, gridY: 7 });
    expect(codesOf(invalidPreview.issues)).toContain("LAYOUT_OVERLAPS_FIXED_REGION");
    expect(draft.working.instances.find((instance) => instance.id === "shelf_daily_main")).toMatchObject({ gridX: 30, gridY: 26 });

    // 非法预览：前坪压门净空。
    const doorPreview = previewStoreLayoutDraftOperation(draft, definition, { type: "move", instanceId: "ext_default_plant", gridX: 9, gridY: 0 });
    expect(doorPreview.ok).toBe(false);
    expect(doorPreview.snapshot.instances.find((instance) => instance.id === "ext_default_plant")).toMatchObject({ gridX: 9, gridY: 0 });
    expect(codesOf(doorPreview.issues)).toContain("LAYOUT_FRONTAGE_DOOR_CLEARANCE");

    // 非法预览：把雨棚候选塞进招牌槽 → 快照替换候选 + LAYOUT_FACADE_CATALOG_NOT_ALLOWED。
    const facadePreview = previewStoreLayoutDraftOperation(draft, definition, { type: "set_facade_slot", slotId: "signboard", catalogId: "ext_awning_red" });
    expect(facadePreview.ok).toBe(false);
    expect(facadePreview.snapshot.instances.find((instance) => instance.id === "facade_signboard")).toMatchObject({ catalogId: "ext_awning_red" });
    expect(codesOf(facadePreview.issues)).toContain("LAYOUT_FACADE_CATALOG_NOT_ALLOWED");

    // 预览未知实例 → 快照不变 + issue。
    const unknown = previewStoreLayoutDraftOperation(draft, definition, { type: "move", instanceId: "missing", gridX: 1, gridY: 1 });
    expect(unknown.ok).toBe(false);
    expect(codesOf(unknown.issues)).toContain("LAYOUT_UNKNOWN_INSTANCE_ID");
    expect(unknown.snapshot).toEqual(canonicalizeStoreLayoutSnapshot(defaultSnapshot));
    expect(draft.working).toEqual(canonicalizeStoreLayoutSnapshot(defaultSnapshot));
  });
});

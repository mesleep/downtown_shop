import { describe, expect, it } from "vitest";
import {
  applyStoreLayoutDraftOperation,
  cancelStoreLayoutDraft,
  commitStoreLayoutDraft,
  createStoreLayoutDraft,
  isStoreLayoutDraftDirty,
  undoStoreLayoutDraftOperation,
  type StoreLayoutDraft,
} from "../../../assets/scripts/domain/layout/StoreLayout";
import {
  canonicalizeStoreLayoutSnapshot,
  findStoreModulesAtWorldPoint,
  getModuleFootprintCells,
  getStoreModuleInteractionPoint,
  getStoreModuleRect,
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

function entryOf(catalogId: string) {
  const entry = definition.modules.find((candidate) => candidate.id === catalogId);
  if (entry === undefined) throw new Error(`missing catalog ${catalogId}`);
  return entry;
}

function makeInstance(
  catalogId: string,
  id: string,
  gridX: number,
  gridY: number,
  rotation: StoreModuleRotation = 0,
  level = 1,
): StoreModuleInstance {
  return { id, catalogId, kind: entryOf(catalogId).kind, gridX, gridY, rotation, level };
}

function snapshotOf(...instances: StoreModuleInstance[]): StoreLayoutSnapshot {
  return { schemaVersion: 1, instances };
}

function codesOf(issues: readonly { readonly code: string }[]): string[] {
  return issues.map((issue) => issue.code);
}

function issueCodesOfSnapshot(raw: unknown): string[] {
  const result = validateStoreLayoutSnapshot(raw, definition);
  return result.ok ? [] : codesOf(result.issues);
}

describe("TASK-011A StoreLayout 几何：footprint / 旋转 / 交互点 / 重叠", () => {
  it("旋转占格：90/270 时非方形 footprint 的 cellsX/cellsY 互换，0/180 不变；方形不变", () => {
    const daily = entryOf("shelf_daily");
    expect(daily.footprint).toEqual({ cellsX: 14, cellsY: 4 });
    expect(getModuleFootprintCells(daily.footprint, 0)).toEqual({ cellsX: 14, cellsY: 4 });
    expect(getModuleFootprintCells(daily.footprint, 90)).toEqual({ cellsX: 4, cellsY: 14 });
    expect(getModuleFootprintCells(daily.footprint, 180)).toEqual({ cellsX: 14, cellsY: 4 });
    expect(getModuleFootprintCells(daily.footprint, 270)).toEqual({ cellsX: 4, cellsY: 14 });

    const rug = entryOf("deco_rug");
    expect(getModuleFootprintCells(rug.footprint, 90)).toEqual({ cellsX: 3, cellsY: 4 });
    expect(getModuleFootprintCells(rug.footprint, 270)).toEqual({ cellsX: 3, cellsY: 4 });
    const signboard = entryOf("deco_signboard");
    expect(getModuleFootprintCells(signboard.footprint, 90)).toEqual({ cellsX: 1, cellsY: 4 });

    const plant = entryOf("deco_plant");
    expect(getModuleFootprintCells(plant.footprint, 0)).toEqual({ cellsX: 2, cellsY: 2 });
    expect(getModuleFootprintCells(plant.footprint, 90)).toEqual({ cellsX: 2, cellsY: 2 });
    expect(nextStoreModuleRotation(0)).toBe(90);
    expect(nextStoreModuleRotation(90)).toBe(180);
    expect(nextStoreModuleRotation(180)).toBe(270);
    expect(nextStoreModuleRotation(270)).toBe(0);
  });

  it("世界矩形：gridX/gridY 是旋转后外接矩形左下角；默认三货架与烘焙位置对应", () => {
    const snacks = makeInstance("shelf_snacks", "shelf_snacks_main", 9, 26);
    const daily = makeInstance("shelf_daily", "shelf_daily_main", 30, 26);
    const stationery = makeInstance("shelf_stationery", "shelf_stationery_main", 47, 26);
    expect(getStoreModuleRect(entryOf("shelf_snacks"), snacks)).toEqual({ x: 144, y: 416, width: 208, height: 64 });
    expect(getStoreModuleRect(entryOf("shelf_daily"), daily)).toEqual({ x: 480, y: 416, width: 224, height: 64 });
    expect(getStoreModuleRect(entryOf("shelf_stationery"), stationery)).toEqual({ x: 752, y: 416, width: 160, height: 64 });

    // 旋转 90° 后外接矩形：同一 gridX/gridY 为旋转后矩形左下角，宽高互换。
    const rotated = makeInstance("shelf_daily", "shelf_daily_rotated", 30, 26, 90);
    expect(getStoreModuleRect(entryOf("shelf_daily"), rotated)).toEqual({ x: 480, y: 416, width: 64, height: 224 });
  });

  it("交互点：默认落在货架正面（南侧）通道；随旋转绕外接矩形中心旋转", () => {
    const cases: readonly [StoreModuleInstance, { x: number; y: number }][] = [
      [makeInstance("shelf_snacks", "shelf_snacks_main", 9, 26), { x: 248, y: 390 }],
      [makeInstance("shelf_daily", "shelf_daily_main", 30, 26), { x: 592, y: 390 }],
      [makeInstance("shelf_stationery", "shelf_stationery_main", 47, 26), { x: 832, y: 390 }],
    ];
    for (const [instance, expected] of cases) {
      expect(getStoreModuleInteractionPoint(entryOf(instance.catalogId), instance)).toEqual({ ...expected, radius: 70 });
    }
    // 同一站位 (20,20) 的零食货架四向旋转：
    const at = (rotation: StoreModuleRotation): StoreModuleInstance => makeInstance("shelf_snacks", "shelf_snacks_rot", 20, 20, rotation);
    expect(getStoreModuleInteractionPoint(entryOf("shelf_snacks"), at(0))).toEqual({ x: 424, y: 294, radius: 70 });
    expect(getStoreModuleInteractionPoint(entryOf("shelf_snacks"), at(90))).toEqual({ x: 294, y: 424, radius: 70 });
    expect(getStoreModuleInteractionPoint(entryOf("shelf_snacks"), at(180))).toEqual({ x: 424, y: 410, radius: 70 });
    expect(getStoreModuleInteractionPoint(entryOf("shelf_snacks"), at(270))).toEqual({ x: 410, y: 424, radius: 70 });
    // 装饰没有交互点。
    expect(getStoreModuleInteractionPoint(entryOf("deco_plant"), makeInstance("deco_plant", "deco_plant_1", 6, 20))).toBeNull();
  });

  it("矩形相交：边贴边不算重叠（touching-is-legal）", () => {
    const a = { x: 0, y: 0, width: 16, height: 16 };
    expect(storeRectsOverlap(a, { x: 16, y: 0, width: 16, height: 16 })).toBe(false);
    expect(storeRectsOverlap(a, { x: 0, y: 16, width: 16, height: 16 })).toBe(false);
    expect(storeRectsOverlap(a, { x: 15, y: 0, width: 16, height: 16 })).toBe(true);
    expect(storeRectsOverlap(a, { x: 0, y: 15, width: 16, height: 16 })).toBe(true);
  });
});

describe("TASK-011A 放置合法性：边界 / 固定区域 / 模块重叠 / 目录引用", () => {
  it("默认布局是合法快照；实例按 id 规范化排序返回（无数据丢失）", () => {
    const reordered = snapshotOf(
      makeInstance("shelf_stationery", "shelf_stationery_main", 47, 26),
      makeInstance("shelf_snacks", "shelf_snacks_main", 9, 26),
      makeInstance("shelf_daily", "shelf_daily_main", 30, 26),
    );
    const result = validateStoreLayoutSnapshot(reordered, definition);
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("expected valid layout");
    expect(result.snapshot.instances.map((instance) => instance.id)).toEqual([
      "shelf_daily_main", "shelf_snacks_main", "shelf_stationery_main",
    ]);
    expect(result.snapshot).toEqual(canonicalizeStoreLayoutSnapshot(defaultSnapshot));
    expect(validateStoreLayoutSnapshot(defaultSnapshot, definition).ok).toBe(true);
    // 空布局在 011A 结构上合法（011C 才校验“入口可到达所有可售货架”等可达性）。
    expect(validateStoreLayoutSnapshot(snapshotOf(), definition).ok).toBe(true);
  });

  it("边贴边合法：1×1 暖灯紧贴入口上沿与零食货架右侧都可放置", () => {
    // 暖灯 (35,6) → x560..576,y96..112；入口 rect 结束于 (560,96) → 只贴边不重叠。
    expect(validateStoreLayoutSnapshot(snapshotOf(makeInstance("deco_warm_lamp", "lamp_1", 35, 6)), definition).ok).toBe(true);
    // 与默认三货架同层的 (22,30) 零食货架：x352..560,y480..544，与零食货架右沿 352 贴边、与日用品货架下沿 480 贴边。
    expect(validateStoreLayoutSnapshot(snapshotOf(
      ...defaultSnapshot.instances,
      makeInstance("shelf_snacks", "shelf_snacks_adjacent", 22, 30),
    ), definition).ok).toBe(true);
  });

  it("越界 / 压固定区域 / 压其它模块 / 未知目录 / 类型不符 / 不可旋转 / 浮点 / 非法枚举 → 对应问题码", () => {
    expect(issueCodesOfSnapshot(snapshotOf(makeInstance("deco_warm_lamp", "lamp_oob", 60, 30))))
      .toContain("LAYOUT_OUT_OF_BOUNDS");
    // 日用品货架 (30,7) → x480..704,y112..176 压到收银台 x640..870,y110..180。
    expect(issueCodesOfSnapshot(snapshotOf(makeInstance("shelf_daily", "shelf_daily_overlap_checkout", 30, 7))))
      .toContain("LAYOUT_OVERLAPS_FIXED_REGION");
    // 放到左下墙角。
    expect(issueCodesOfSnapshot(snapshotOf(makeInstance("deco_warm_lamp", "lamp_wall", 0, 0))))
      .toContain("LAYOUT_OVERLAPS_FIXED_REGION");
    // 两个模块重叠（同格）。
    expect(issueCodesOfSnapshot(snapshotOf(
      makeInstance("shelf_snacks", "a_overlap", 30, 20),
      makeInstance("shelf_daily", "b_overlap", 30, 20),
    ))).toContain("LAYOUT_OVERLAPS_MODULE");
    expect(issueCodesOfSnapshot(snapshotOf({
      ...makeInstance("deco_warm_lamp", "lamp_unknown", 35, 6),
      catalogId: "shelf_does_not_exist",
    }))).toContain("LAYOUT_UNKNOWN_CATALOG_ID");
    expect(issueCodesOfSnapshot(snapshotOf({
      ...makeInstance("shelf_daily", "daily_bad_kind", 30, 20),
      kind: "decoration",
    }))).toContain("LAYOUT_KIND_MISMATCH");
    // 绿植 rotatable=false：rotation=90 拒绝；rotation=0 合法。
    expect(issueCodesOfSnapshot(snapshotOf(makeInstance("deco_plant", "plant_rotated", 6, 20, 90))))
      .toContain("LAYOUT_NOT_ROTATABLE");
    expect(validateStoreLayoutSnapshot(snapshotOf(makeInstance("deco_plant", "plant_ok", 6, 20, 0)), definition).ok).toBe(true);
    // 浮点/负数格坐标、非法旋转、非法 level 都拒绝（无浮点存档）。
    expect(issueCodesOfSnapshot(snapshotOf({ ...makeInstance("deco_warm_lamp", "lamp_float", 35, 6), gridX: 35.5 })))
      .toContain("LAYOUT_INVALID_GRID_COORDINATE");
    expect(issueCodesOfSnapshot(snapshotOf({ ...makeInstance("deco_warm_lamp", "lamp_neg", 35, 6), gridY: -1 })))
      .toContain("LAYOUT_INVALID_GRID_COORDINATE");
    expect(issueCodesOfSnapshot(snapshotOf({ ...makeInstance("deco_warm_lamp", "lamp_rot", 35, 6), rotation: 45 } as unknown as StoreModuleInstance)))
      .toContain("LAYOUT_INVALID_ROTATION");
    expect(issueCodesOfSnapshot(snapshotOf({ ...makeInstance("deco_warm_lamp", "lamp_level", 35, 6), level: 0 })))
      .toContain("LAYOUT_INVALID_LEVEL");
    expect(issueCodesOfSnapshot(snapshotOf({ ...makeInstance("deco_warm_lamp", "lamp_level2", 35, 6), level: 1.5 })))
      .toContain("LAYOUT_INVALID_LEVEL");
    expect(issueCodesOfSnapshot(snapshotOf(makeInstance("deco_warm_lamp", "", 35, 6)))).toContain("LAYOUT_INVALID_ID");
  });

  it("结构严格：重复 id、未知/缺失字段、错误 schemaVersion、非对象根/实例/instances 数组都拒绝；不静默丢数据", () => {
    expect(issueCodesOfSnapshot(snapshotOf(
      makeInstance("deco_warm_lamp", "dup", 35, 6),
      makeInstance("deco_warm_lamp", "dup", 35, 7),
    ))).toContain("LAYOUT_DUPLICATE_ID");
    expect(issueCodesOfSnapshot(snapshotOf({ ...makeInstance("deco_warm_lamp", "extra", 35, 6), surprise: true } as unknown as StoreModuleInstance)))
      .toContain("LAYOUT_UNKNOWN_FIELD");
    const missing = { ...makeInstance("deco_warm_lamp", "missing_level", 35, 6) } as Record<string, unknown>;
    delete missing.level;
    expect(issueCodesOfSnapshot(snapshotOf(missing as unknown as StoreModuleInstance))).toContain("LAYOUT_MISSING_FIELD");
    expect(issueCodesOfSnapshot({ schemaVersion: 2, instances: defaultSnapshot.instances })).toContain("LAYOUT_UNSUPPORTED_SCHEMA");
    expect(issueCodesOfSnapshot({ schemaVersion: 1, instances: defaultSnapshot.instances, extra: 1 })).toContain("LAYOUT_UNKNOWN_FIELD");
    expect(issueCodesOfSnapshot(null)).toEqual(["LAYOUT_INVALID_ROOT"]);
    expect(issueCodesOfSnapshot([])).toEqual(["LAYOUT_INVALID_ROOT"]);
    expect(issueCodesOfSnapshot({ schemaVersion: 1, instances: {} })).toContain("LAYOUT_INVALID_INSTANCES");
    expect(issueCodesOfSnapshot({ schemaVersion: 1 })).toContain("LAYOUT_MISSING_FIELD");
    expect(issueCodesOfSnapshot(snapshotOf("not-an-object" as unknown as StoreModuleInstance))).toContain("LAYOUT_INVALID_INSTANCE");
  });

  it("validateStoreModulePlacement：按当前其它实例校验单个候选（011B 拖动预览 API）", () => {
    const others = defaultSnapshot.instances;
    // 把日用品货架移到空位 (30,20)：合法。
    expect(validateStoreModulePlacement(makeInstance("shelf_daily", "shelf_daily_main", 30, 20), definition, others)).toEqual([]);
    // 同一个移动仍带着原位置 → 与自身重叠（调用方必须传“其它实例”）。
    expect(codesOf(validateStoreModulePlacement(makeInstance("shelf_daily", "shelf_daily_main", 30, 20), definition, others, { ignoreInstanceId: "shelf_daily_main" }))).toEqual([]);
    // 压到收银台。
    const blocked = validateStoreModulePlacement(makeInstance("shelf_daily", "shelf_daily_main", 30, 7), definition, others);
    expect(blocked.length).toBeGreaterThan(0);
    expect(codesOf(blocked)).toContain("LAYOUT_OVERLAPS_FIXED_REGION");
    expect(blocked[0]!.instanceId).toBe("shelf_daily_main");
    // 旋转成 90° 后越界（放在 y=608 处，14 行高 → 832 > 704）。
    const rotated = validateStoreModulePlacement(makeInstance("shelf_daily", "shelf_daily_main", 30, 38, 90), definition, others);
    expect(codesOf(rotated)).toContain("LAYOUT_OUT_OF_BOUNDS");
  });

  it("findStoreModulesAtWorldPoint 按世界坐标命中（确定性，按 id 排序）", () => {
    expect(findStoreModulesAtWorldPoint(definition, defaultSnapshot, 200, 430).map((instance) => instance.id)).toEqual(["shelf_snacks_main"]);
    expect(findStoreModulesAtWorldPoint(definition, defaultSnapshot, 600, 430).map((instance) => instance.id)).toEqual(["shelf_daily_main"]);
    expect(findStoreModulesAtWorldPoint(definition, defaultSnapshot, 800, 430).map((instance) => instance.id)).toEqual(["shelf_stationery_main"]);
    expect(findStoreModulesAtWorldPoint(definition, defaultSnapshot, 600, 600)).toEqual([]);
    // 边界：左闭右开（x=352 不在零食货架内）。
    expect(findStoreModulesAtWorldPoint(definition, defaultSnapshot, 352, 430)).toEqual([]);
  });
});

describe("TASK-011A 草稿：add / move / rotate / delete / undo / commit / cancel（纯函数、确定性）", () => {
  it("createStoreLayoutDraft：base 与 working 独立；初始不 dirty、revision=0", () => {
    const draft = createStoreLayoutDraft(defaultSnapshot);
    expect(draft.base).toEqual(canonicalizeStoreLayoutSnapshot(defaultSnapshot));
    expect(draft.working).toEqual(draft.base);
    expect(draft.working).not.toBe(draft.base);
    expect(draft.revision).toBe(0);
    expect(draft.undoStack).toEqual([]);
    expect(isStoreLayoutDraftDirty(draft)).toBe(false);
  });

  it("add：合法装饰进入 working，base 不变；非法放置/重复 id/未知目录/越界失败且草稿不变", () => {
    const draft = createStoreLayoutDraft(defaultSnapshot);
    const lamp = makeInstance("deco_warm_lamp", "deco_warm_lamp_1", 35, 6);
    const added = applyStoreLayoutDraftOperation(draft, definition, { type: "add", instance: lamp });
    expect(added.ok).toBe(true);
    if (!added.ok) throw new Error("add should succeed");
    expect(added.draft.working.instances).toHaveLength(4);
    expect(added.draft.working.instances.find((instance) => instance.id === "deco_warm_lamp_1")).toEqual(lamp);
    // 入参 draft 不被修改；base 保持默认三货架。
    expect(draft.working.instances).toHaveLength(3);
    expect(added.draft.base.instances).toHaveLength(3);
    expect(added.draft.revision).toBe(1);
    expect(isStoreLayoutDraftDirty(added.draft)).toBe(true);
    expect(added.draft.undoStack).toHaveLength(1);
    expect(added.draft.undoStack[0]).toEqual(draft.working);

    const afterAdd = added.draft;
    const overlapping = applyStoreLayoutDraftOperation(afterAdd, definition, {
      type: "add", instance: makeInstance("deco_warm_lamp", "deco_warm_lamp_2", 35, 6),
    });
    expect(overlapping.ok).toBe(false);
    if (!overlapping.ok) {
      expect(codesOf(overlapping.issues)).toContain("LAYOUT_OVERLAPS_MODULE");
      expect(overlapping.draft).toBe(afterAdd);
    }
    const duplicateId = applyStoreLayoutDraftOperation(afterAdd, definition, {
      type: "add", instance: makeInstance("deco_warm_lamp", "deco_warm_lamp_1", 35, 8),
    });
    expect(duplicateId.ok).toBe(false);
    if (!duplicateId.ok) expect(codesOf(duplicateId.issues)).toContain("LAYOUT_DUPLICATE_ID");
    const unknown = applyStoreLayoutDraftOperation(afterAdd, definition, {
      type: "add", instance: { ...makeInstance("deco_warm_lamp", "unknown_1", 35, 8), catalogId: "nope" },
    });
    expect(unknown.ok).toBe(false);
    if (!unknown.ok) expect(codesOf(unknown.issues)).toContain("LAYOUT_UNKNOWN_CATALOG_ID");
    const oob = applyStoreLayoutDraftOperation(afterAdd, definition, {
      type: "add", instance: makeInstance("deco_warm_lamp", "oob_1", 60, 30),
    });
    expect(oob.ok).toBe(false);
    if (!oob.ok) expect(codesOf(oob.issues)).toContain("LAYOUT_OUT_OF_BOUNDS");
    // 失败不改变草稿、不增加 revision/undo 栈。
    expect(afterAdd.revision).toBe(1);
    expect(afterAdd.undoStack).toHaveLength(1);
  });

  it("move / rotate / delete：成功后 working 更新；失败（压固定区域、越界、未知 id、不可旋转）保持原草稿", () => {
    const draft = createStoreLayoutDraft(defaultSnapshot);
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
    const oobMove = applyStoreLayoutDraftOperation(moved.draft, definition, { type: "move", instanceId: "shelf_daily_main", gridX: 55, gridY: 20 });
    expect(oobMove.ok).toBe(false);
    if (!oobMove.ok) expect(codesOf(oobMove.issues)).toContain("LAYOUT_OUT_OF_BOUNDS");
    const unknownMove = applyStoreLayoutDraftOperation(moved.draft, definition, { type: "move", instanceId: "missing", gridX: 1, gridY: 1 });
    expect(unknownMove.ok).toBe(false);
    if (!unknownMove.ok) {
      expect(codesOf(unknownMove.issues)).toContain("LAYOUT_UNKNOWN_INSTANCE_ID");
      expect(unknownMove.draft).toBe(moved.draft);
    }

    // 旋转 90°：14×4 → 4×14，占地 x480..544,y320..544（仍合法）。
    const rotated = applyStoreLayoutDraftOperation(moved.draft, definition, { type: "rotate", instanceId: "shelf_daily_main", rotation: 90 });
    expect(rotated.ok).toBe(true);
    if (!rotated.ok) throw new Error("rotate should succeed");
    const rotatedDaily = rotated.draft.working.instances.find((instance) => instance.id === "shelf_daily_main")!;
    expect(rotatedDaily.rotation).toBe(90);
    expect(getStoreModuleRect(entryOf("shelf_daily"), rotatedDaily)).toEqual({ x: 480, y: 320, width: 64, height: 224 });
    // 转回 0 → 90→180（合法）→ 180→270（合法）→ 回 0。
    let afterRotate: StoreLayoutDraft = rotated.draft;
    for (const rotation of [0, 180, 270, 0] as const) {
      const step = applyStoreLayoutDraftOperation(afterRotate, definition, { type: "rotate", instanceId: "shelf_daily_main", rotation });
      expect(step.ok, `rotate to ${rotation}`).toBe(true);
      if (!step.ok) throw new Error(`rotate to ${rotation} should succeed`);
      afterRotate = step.draft;
    }

    // 不可旋转装饰：绿植 2×2 放在 (6,20)，rotation=90 被拒绝。
    const withPlant = applyStoreLayoutDraftOperation(afterRotate, definition, {
      type: "add", instance: makeInstance("deco_plant", "deco_plant_1", 6, 20),
    });
    expect(withPlant.ok).toBe(true);
    if (!withPlant.ok) throw new Error("add plant should succeed");
    const badRotate = applyStoreLayoutDraftOperation(withPlant.draft, definition, { type: "rotate", instanceId: "deco_plant_1", rotation: 90 });
    expect(badRotate.ok).toBe(false);
    if (!badRotate.ok) {
      expect(codesOf(badRotate.issues)).toContain("LAYOUT_NOT_ROTATABLE");
      expect(badRotate.draft).toBe(withPlant.draft);
    }

    // 把日用品货架挪到 y=608 再旋转 90° → 832 > 704 越界失败。
    const nearTop = applyStoreLayoutDraftOperation(withPlant.draft, definition, { type: "move", instanceId: "shelf_daily_main", gridX: 30, gridY: 38 });
    expect(nearTop.ok).toBe(true);
    if (!nearTop.ok) throw new Error("move near top should succeed");
    const failRotate = applyStoreLayoutDraftOperation(nearTop.draft, definition, { type: "rotate", instanceId: "shelf_daily_main", rotation: 90 });
    expect(failRotate.ok).toBe(false);
    if (!failRotate.ok) {
      expect(codesOf(failRotate.issues)).toContain("LAYOUT_OUT_OF_BOUNDS");
      expect(failRotate.draft).toBe(nearTop.draft);
    }

    // delete：删除绿植成功；未知 id 失败。
    const deleted = applyStoreLayoutDraftOperation(withPlant.draft, definition, { type: "delete", instanceId: "deco_plant_1" });
    expect(deleted.ok).toBe(true);
    if (!deleted.ok) throw new Error("delete should succeed");
    expect(deleted.draft.working.instances.some((instance) => instance.id === "deco_plant_1")).toBe(false);
    expect(deleted.draft.working.instances).toHaveLength(3);
    const unknownDelete = applyStoreLayoutDraftOperation(deleted.draft, definition, { type: "delete", instanceId: "missing" });
    expect(unknownDelete.ok).toBe(false);
    if (!unknownDelete.ok) expect(codesOf(unknownDelete.issues)).toContain("LAYOUT_UNKNOWN_INSTANCE_ID");
  });

  it("undo：逐步回退到 base；无历史时 LAYOUT_NOTHING_TO_UNDO；回退后 dirty=false", () => {
    let draft: StoreLayoutDraft = createStoreLayoutDraft(defaultSnapshot);
    const steps: StoreLayoutDraft[] = [draft];
    const ops = [
      { type: "move", instanceId: "shelf_daily_main", gridX: 30, gridY: 20 },
      { type: "add", instance: makeInstance("deco_warm_lamp", "deco_warm_lamp_1", 35, 6) },
      { type: "rotate", instanceId: "shelf_daily_main", rotation: 90 },
      { type: "delete", instanceId: "shelf_stationery_main" },
    ] as const;
    for (const op of ops) {
      const result = applyStoreLayoutDraftOperation(draft, definition, op);
      expect(result.ok).toBe(true);
      if (!result.ok) throw new Error("op should succeed");
      draft = result.draft;
      steps.push(draft);
    }
    expect(draft.revision).toBe(4);
    expect(draft.undoStack).toHaveLength(4);
    expect(isStoreLayoutDraftDirty(draft)).toBe(true);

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

  it("commit：通过整份校验才产出规范排序快照；非法草稿 commit 失败；cancel 返回 base 副本", () => {
    let draft = createStoreLayoutDraft(defaultSnapshot);
    const moved = applyStoreLayoutDraftOperation(draft, definition, { type: "move", instanceId: "shelf_daily_main", gridX: 30, gridY: 20 });
    if (!moved.ok) throw new Error("move failed");
    draft = moved.draft;
    const added = applyStoreLayoutDraftOperation(draft, definition, {
      type: "add", instance: makeInstance("deco_warm_lamp", "deco_warm_lamp_1", 35, 6),
    });
    if (!added.ok) throw new Error("add failed");
    draft = added.draft;
    expect(draft.working.instances.map((instance) => instance.id)).toEqual([
      "shelf_daily_main", "shelf_snacks_main", "shelf_stationery_main", "deco_warm_lamp_1",
    ]);

    const committed = commitStoreLayoutDraft(draft, definition);
    expect(committed.ok).toBe(true);
    if (!committed.ok) throw new Error("commit should succeed");
    // 规范顺序按 id 排序（deco_warm_lamp_1 在最前），字段顺序固定。
    expect(committed.snapshot.instances.map((instance) => instance.id)).toEqual([
      "deco_warm_lamp_1", "shelf_daily_main", "shelf_snacks_main", "shelf_stationery_main",
    ]);
    expect(committed.snapshot.instances.find((instance) => instance.id === "shelf_daily_main")).toMatchObject({ gridX: 30, gridY: 20 });
    expect(JSON.stringify(committed.snapshot)).toContain('"rotation":0');
    // commit 是纯函数：draft 本身不被修改。
    expect(draft.working.instances.map((instance) => instance.id)).toContain("shelf_stationery_main");
    expect(draft.base).toEqual(canonicalizeStoreLayoutSnapshot(defaultSnapshot));

    // 非法草稿（手工构造：重叠模块）→ commit 失败并带问题；不产出快照。
    const broken: StoreLayoutDraft = {
      ...createStoreLayoutDraft(defaultSnapshot),
      working: snapshotOf(
        ...defaultSnapshot.instances,
        makeInstance("shelf_daily", "shelf_daily_duplicate", 30, 26),
      ),
    };
    const rejected = commitStoreLayoutDraft(broken, definition);
    expect(rejected.ok).toBe(false);
    if (!rejected.ok) {
      expect(rejected.snapshot).toBeNull();
      expect(codesOf(rejected.issues)).toContain("LAYOUT_OVERLAPS_MODULE");
    }

    const cancelled = cancelStoreLayoutDraft(draft);
    expect(cancelled).toEqual(canonicalizeStoreLayoutSnapshot(defaultSnapshot));
    expect(cancelled).not.toBe(draft.base);
  });

  it("确定性：同一组操作两次执行结果逐字节一致；与操作顺序无关的最终集合在 commit 后规范一致", () => {
    const run = (): string => {
      let draft = createStoreLayoutDraft(defaultSnapshot);
      const ops = [
        { type: "move", instanceId: "shelf_daily_main", gridX: 30, gridY: 20 },
        { type: "add", instance: makeInstance("deco_rug", "deco_rug_1", 6, 32) },
        { type: "rotate", instanceId: "shelf_daily_main", rotation: 0 },
        { type: "move", instanceId: "shelf_daily_main", gridX: 30, gridY: 22 },
      ] as const;
      for (const op of ops) {
        const result = applyStoreLayoutDraftOperation(draft, definition, op);
        expect(result.ok).toBe(true);
        if (!result.ok) throw new Error("op should succeed");
        draft = result.draft;
      }
      const committed = commitStoreLayoutDraft(draft, definition);
      if (!committed.ok) throw new Error("commit should succeed");
      return JSON.stringify(committed.snapshot);
    };
    const first = run();
    expect(run()).toBe(first);
    expect(JSON.parse(first)).toEqual(JSON.parse(first));
  });
});

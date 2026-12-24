import { describe, expect, it } from "vitest";
import {
  resolveStoreLayoutSectionForSave,
  StoreLayoutService,
  StoreLayoutValidationError,
} from "../../../assets/scripts/application/layout/StoreLayoutService";
import type {
  StoreLayoutSnapshot,
  StoreModuleInstance,
} from "../../../assets/scripts/domain/layout/StoreLayoutTypes";
import { PRODUCTION_GAME_CONFIG } from "../../fixtures/config/ProductionConfigFixture";

const definition = PRODUCTION_GAME_CONFIG.getStoreLayout();
const defaultSnapshot: StoreLayoutSnapshot = definition.defaultLayout;

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function instance(
  catalogId: string,
  id: string,
  gridX: number,
  gridY: number,
  rotation: 0 | 90 | 180 | 270 = 0,
): StoreModuleInstance {
  const entry = definition.modules.find((candidate) => candidate.id === catalogId);
  if (entry === undefined) throw new Error(`missing catalog ${catalogId}`);
  return { id, catalogId, kind: entry.kind, gridX, gridY, rotation, level: 1 };
}

function lamp(id: string, gridX = 35, gridY = 6): StoreModuleInstance {
  return instance("deco_warm_lamp", id, gridX, gridY);
}

describe("TASK-011A StoreLayoutService：只读查询 / 恢复 / 回退诊断", () => {
  it("createNew：新局布局 = 默认布局；只读查询覆盖 footprint / 世界矩形 / 交互点 / 命中 / 目录", () => {
    const service = StoreLayoutService.createNew(definition);
    expect(service.exportSnapshot()).toEqual(defaultSnapshot);
    expect(service.getSnapshot()).toEqual(defaultSnapshot);
    expect(service.getDiagnostics()).toEqual([]);
    expect(service.getDefinition()).toBe(definition);
    expect(service.getInstances().map((item) => item.id)).toEqual(["shelf_daily_main", "shelf_snacks_main", "shelf_stationery_main"]);

    expect(service.getInstance("shelf_daily_main")).toMatchObject({ gridX: 30, gridY: 26, rotation: 0, level: 1 });
    expect(service.getInstance("missing")).toBeNull();
    expect(service.getCatalogEntry("shelf_daily")?.shelfContainerId).toBe("shop_shelf_daily");
    expect(service.getCatalogEntry("missing")).toBeNull();
    expect(service.getFootprintCells("shelf_daily_main")).toEqual({ cellsX: 14, cellsY: 4 });
    expect(service.getFootprintCells("missing")).toBeNull();
    expect(service.getWorldRect("shelf_daily_main")).toEqual({ x: 480, y: 416, width: 224, height: 64 });
    expect(service.getWorldRect("missing")).toBeNull();
    expect(service.getInteractionPoint("shelf_snacks_main")).toEqual({ x: 248, y: 390, radius: 70 });
    expect(service.getInteractionPoint("deco_plant_1")).toBeNull();
    expect(service.getModulesAtWorldPoint(600, 430).map((item) => item.id)).toEqual(["shelf_daily_main"]);
    expect(service.getModulesAtWorldPoint(0, 0)).toEqual([]);
  });

  it("exportSnapshot/getSnapshot 返回独立副本：外部修改不会污染服务状态；草稿永不导出", () => {
    const service = StoreLayoutService.createNew(definition);
    const exported = service.exportSnapshot();
    (exported.instances as unknown as StoreModuleInstance[]).push(lamp("snuck_in"));
    (exported.instances[0] as unknown as { gridX: number }).gridX = 0;
    expect(service.exportSnapshot()).toEqual(defaultSnapshot);
    expect(service.getInstance("shelf_daily_main")).toMatchObject({ gridX: 30 });

    service.startDraft();
    const added = service.addDraftModule(lamp("deco_warm_lamp_1"));
    expect(added.ok).toBe(true);
    // 草稿只在内存：exportSnapshot() 仍是 3 个默认实例。
    expect(service.exportSnapshot().instances).toHaveLength(3);
    expect(service.exportSnapshot()).toEqual(defaultSnapshot);
  });

  it("restore：合法快照（含自定义布局）严格恢复并规范化；非法快照抛 StoreLayoutValidationError", () => {
    const moved = clone(defaultSnapshot) as unknown as { schemaVersion: 1; instances: Array<{ id: string; gridY: number }> };
    moved.instances.find((item) => item.id === "shelf_daily_main")!.gridY = 20;
    const restored = StoreLayoutService.restore(moved as unknown as StoreLayoutSnapshot, definition);
    expect(restored.exportSnapshot()).toEqual(moved);
    expect(restored.getDiagnostics()).toEqual([]);

    // 非法：未知 catalog。
    const invalid = clone(defaultSnapshot);
    (invalid.instances[0] as { catalogId: string }).catalogId = "missing";
    let thrown: unknown;
    try {
      StoreLayoutService.restore(invalid, definition);
    } catch (error: unknown) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(StoreLayoutValidationError);
    expect((thrown as StoreLayoutValidationError).issues.some((item) => item.code === "LAYOUT_UNKNOWN_CATALOG_ID")).toBe(true);
    expect((thrown as Error).message).toContain("STORE_LAYOUT_INVALID");
  });

  it("restoreOrFallback / resolveStoreLayoutSectionForSave：缺失/非法 → 默认布局 + 诊断（保留问题列表）；合法 → 原样", () => {
    const missing = StoreLayoutService.restoreOrFallback(undefined, definition);
    expect(missing.service.exportSnapshot()).toEqual(defaultSnapshot);
    expect(missing.diagnostics.map((diagnostic) => diagnostic.code)).toEqual(["LAYOUT_MISSING_DEFAULT_APPLIED"]);
    expect(missing.service.getDiagnostics()).toEqual(missing.diagnostics);
    expect(missing.diagnostics[0]!.issues).toEqual([]);

    const badRaw = { schemaVersion: 1, instances: [{ ...defaultSnapshot.instances[0], gridX: 1.5 }] };
    const invalid = StoreLayoutService.restoreOrFallback(badRaw, definition);
    expect(invalid.service.exportSnapshot()).toEqual(defaultSnapshot);
    expect(invalid.diagnostics).toHaveLength(1);
    expect(invalid.diagnostics[0]!.code).toBe("LAYOUT_INVALID_DEFAULT_APPLIED");
    expect(invalid.diagnostics[0]!.issues.some((item) => item.code === "LAYOUT_INVALID_GRID_COORDINATE")).toBe(true);
    expect(invalid.diagnostics[0]!.message).toContain("LAYOUT_INVALID_GRID_COORDINATE");

    // 合法输入按 id 规范化排序后原样保留（不替换为默认布局）。
    const custom: StoreLayoutSnapshot = {
      schemaVersion: 1,
      instances: [instance("deco_warm_lamp", "lamp_1", 35, 6), instance("shelf_snacks", "shelf_snacks_main", 9, 26)],
    };
    const valid = StoreLayoutService.restoreOrFallback(clone(custom), definition);
    expect(valid.diagnostics).toEqual([]);
    expect(valid.service.exportSnapshot()).toEqual(custom);

    // 迁移来源：同一份缺失输入带 migratedFromVersion 时诊断码变为 LAYOUT_MIGRATED_DEFAULT_APPLIED。
    const migrated = resolveStoreLayoutSectionForSave(undefined, definition, { migratedFromVersion: 3 });
    expect(migrated.snapshot).toEqual(defaultSnapshot);
    expect(migrated.diagnostics.map((diagnostic) => diagnostic.code)).toEqual(["LAYOUT_MIGRATED_DEFAULT_APPLIED"]);
    expect(migrated.diagnostics[0]!.message).toContain("v3");
    // 迁移来源但布局仍合法（validator 迁移后的快照）→ 规范化快照 + 迁移诊断。
    const migratedValid = resolveStoreLayoutSectionForSave(clone(defaultSnapshot), definition, { migratedFromVersion: 2 });
    expect(migratedValid.snapshot).toEqual(defaultSnapshot);
    expect(migratedValid.diagnostics.map((diagnostic) => diagnostic.code)).toEqual(["LAYOUT_MIGRATED_DEFAULT_APPLIED"]);
    // 非法布局时总是回退默认（优先报告非法，而不是迁移成功）。
    const migratedInvalid = resolveStoreLayoutSectionForSave({ schemaVersion: 99 }, definition, { migratedFromVersion: 1 });
    expect(migratedInvalid.snapshot).toEqual(defaultSnapshot);
    expect(migratedInvalid.diagnostics[0]!.code).toBe("LAYOUT_INVALID_DEFAULT_APPLIED");
    expect(migratedInvalid.diagnostics[0]!.issues.length).toBeGreaterThan(0);
  });

  it("validateLayout / validatePlacement 提供 011B 预览所需的只读校验（不改状态）", () => {
    const service = StoreLayoutService.createNew(definition);
    expect(service.validateLayout(clone(defaultSnapshot)).ok).toBe(true);
    const invalid = clone(defaultSnapshot);
    (invalid.instances[0] as { gridX: number }).gridX = 58;
    const result = service.validateLayout(invalid);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.issues.some((item) => item.code === "LAYOUT_OVERLAPS_FIXED_REGION" || item.code === "LAYOUT_OUT_OF_BOUNDS")).toBe(true);
    // 候选移动：放到 (30,20) 合法；放到收银台位置非法；服务状态不变。
    expect(service.validatePlacement(instance("shelf_daily", "shelf_daily_main", 30, 20), "shelf_daily_main")).toEqual([]);
    const blocked = service.validatePlacement(instance("shelf_daily", "shelf_daily_main", 30, 7), "shelf_daily_main");
    expect(blocked.some((item) => item.code === "LAYOUT_OVERLAPS_FIXED_REGION")).toBe(true);
    expect(service.exportSnapshot()).toEqual(defaultSnapshot);
  });
});

describe("TASK-011A StoreLayoutService：装修草稿生命周期（草稿不存档，提交才更新正式布局）", () => {
  it("未进入草稿：add/move/rotate/delete/undo/commit 均失败（LAYOUT_DRAFT_NOT_ACTIVE），状态不变", () => {
    const service = StoreLayoutService.createNew(definition);
    expect(service.getDraft()).toBeNull();
    expect(service.isDraftDirty()).toBe(false);
    for (const outcome of [
      service.addDraftModule(lamp("lamp_1")),
      service.moveDraftModule("shelf_daily_main", 30, 20),
      service.rotateDraftModule("shelf_daily_main", 90),
      service.deleteDraftModule("shelf_stationery_main"),
      service.undoDraftOperation(),
      service.commitDraft(),
    ]) {
      expect(outcome.ok).toBe(false);
      if (!outcome.ok) expect(outcome.issues.map((item) => item.code)).toEqual(["LAYOUT_DRAFT_NOT_ACTIVE"]);
    }
    expect(service.getDraft()).toBeNull();
    expect(service.exportSnapshot()).toEqual(defaultSnapshot);
    service.cancelDraft(); // 无草稿时 cancel 为安全 no-op
    expect(service.getDraft()).toBeNull();
  });

  it("startDraft 幂等；add/move/rotate/delete/undo；失败操作不改变草稿；commit 后正式布局变更、草稿清空", () => {
    const service = StoreLayoutService.createNew(definition);
    const started = service.startDraft();
    expect(started.working).toEqual(defaultSnapshot);
    expect(service.startDraft()).toBe(started); // 已有草稿不被覆盖
    expect(service.getDraft()).toBe(started);
    expect(service.isDraftDirty()).toBe(false);

    const added = service.addDraftModule(lamp("deco_warm_lamp_1"));
    expect(added.ok).toBe(true);
    if (!added.ok) throw new Error("add failed");
    expect(service.isDraftDirty()).toBe(true);
    expect(service.getDraft()!.working.instances).toHaveLength(4);

    const moved = service.moveDraftModule("shelf_daily_main", 30, 20);
    expect(moved.ok).toBe(true);
    expect(service.exportSnapshot()).toEqual(defaultSnapshot); // 未提交 → 正式布局不变

    const blocked = service.moveDraftModule("shelf_daily_main", 30, 7);
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) {
      expect(blocked.issues.map((item) => item.code)).toContain("LAYOUT_OVERLAPS_FIXED_REGION");
      expect(blocked.draft).toBe(service.getDraft());
    }
    expect(service.getDraft()!.working.instances.find((item) => item.id === "shelf_daily_main")).toMatchObject({ gridX: 30, gridY: 20 });

    const rotated = service.rotateDraftModule("shelf_daily_main", 90);
    expect(rotated.ok).toBe(true);
    expect(service.getDraft()!.working.instances.find((item) => item.id === "shelf_daily_main")).toMatchObject({ rotation: 90 });
    expect(service.exportSnapshot()).toEqual(defaultSnapshot);

    const deleted = service.deleteDraftModule("shelf_stationery_main");
    expect(deleted.ok).toBe(true);
    expect(service.getDraft()!.working.instances.some((item) => item.id === "shelf_stationery_main")).toBe(false);

    const undone = service.undoDraftOperation();
    expect(undone.ok).toBe(true);
    expect(service.getDraft()!.working.instances.some((item) => item.id === "shelf_stationery_main")).toBe(true);
    expect(service.getDraft()!.working.instances.find((item) => item.id === "shelf_daily_main")).toMatchObject({ rotation: 90 });
    const undoneAgain = service.undoDraftOperation();
    expect(undoneAgain.ok).toBe(true);
    expect(service.getDraft()!.working.instances.find((item) => item.id === "shelf_daily_main")).toMatchObject({ rotation: 0, gridY: 20 });

    const committed = service.commitDraft();
    expect(committed.ok).toBe(true);
    if (!committed.ok) throw new Error("commit failed");
    expect(committed.snapshot.instances.map((item) => item.id)).toEqual([
      "deco_warm_lamp_1", "shelf_daily_main", "shelf_snacks_main", "shelf_stationery_main",
    ]);
    expect(committed.snapshot.instances.find((item) => item.id === "shelf_daily_main")).toMatchObject({ gridX: 30, gridY: 20 });
    expect(service.exportSnapshot()).toEqual(committed.snapshot);
    expect(service.getSnapshot()).toEqual(committed.snapshot);
    expect(service.getDraft()).toBeNull();
    expect(service.isDraftDirty()).toBe(false);
    // 读 API 反映提交后的正式布局。
    expect(service.getWorldRect("shelf_daily_main")).toEqual({ x: 480, y: 320, width: 224, height: 64 });
    expect(service.getInteractionPoint("shelf_daily_main")).toEqual({ x: 592, y: 294, radius: 70 });
    expect(service.getInstance("deco_warm_lamp_1")).toMatchObject({ gridX: 35, gridY: 6 });
    // 第二次 undo 把删除文具货架的操作回退了 → 正式布局仍含文具货架。
    expect(service.getWorldRect("shelf_stationery_main")).toEqual({ x: 752, y: 416, width: 160, height: 64 });
    // commit 后无草稿：再次 commit 失败（不重复提交）。
    const again = service.commitDraft();
    expect(again.ok).toBe(false);
    if (!again.ok) expect(again.issues[0]!.code).toBe("LAYOUT_DRAFT_NOT_ACTIVE");
  });

  it("cancelDraft 完全回滚：start→move→add→rotate 后取消，正式布局与进入前逐字段相同；之后可重新进入草稿", () => {
    const service = StoreLayoutService.createNew(definition);
    const before = service.exportSnapshot();
    service.startDraft();
    expect(service.moveDraftModule("shelf_daily_main", 30, 20).ok).toBe(true);
    expect(service.addDraftModule(lamp("deco_warm_lamp_1")).ok).toBe(true);
    expect(service.rotateDraftModule("shelf_snacks_main", 90).ok).toBe(true);
    expect(service.isDraftDirty()).toBe(true);
    // 草稿期间 export 仍是进入前状态。
    expect(service.exportSnapshot()).toEqual(before);

    service.cancelDraft();
    expect(service.getDraft()).toBeNull();
    expect(service.isDraftDirty()).toBe(false);
    expect(service.exportSnapshot()).toEqual(before);
    expect(service.getInstance("deco_warm_lamp_1")).toBeNull();
    expect(service.getInstance("shelf_daily_main")).toMatchObject({ gridX: 30, gridY: 26, rotation: 0 });

    // 取消后重新进入：草稿基于当前正式布局（不是上次残留）。
    const next = service.startDraft();
    expect(next.working).toEqual(before);
    expect(next.undoStack).toEqual([]);
    expect(service.getDraft()!.revision).toBe(0);
  });

  it("提交失败（草稿整份非法，例如并发/手工篡改）时正式布局与草稿都保持不变；011B 可继续修正后提交", () => {
    const service = StoreLayoutService.createNew(definition);
    service.startDraft();
    expect(service.moveDraftModule("shelf_daily_main", 30, 20).ok).toBe(true);
    // 绕过服务直接篡改草稿对象模拟“整份草稿非法”（服务 API 自身不允许非法操作）。
    const draft = service.getDraft()!;
    const broken: StoreLayoutSnapshot = {
      schemaVersion: 1,
      // 日用品货架已移到 (30,20)；在原位复制一个日用品货架会与它重叠 → 整份草稿非法。
      instances: [...draft.working.instances, instance("shelf_daily", "shelf_daily_duplicate", 30, 20)],
    };
    (draft as { working: StoreLayoutSnapshot }).working = broken;
    const rejected = service.commitDraft();
    expect(rejected.ok).toBe(false);
    if (!rejected.ok) {
      expect(rejected.issues.some((item) => item.code === "LAYOUT_OVERLAPS_MODULE")).toBe(true);
    }
    // 正式布局不变；草稿保留（未被清空），便于用户继续修改或取消。
    expect(service.exportSnapshot()).toEqual(defaultSnapshot);
    expect(service.getDraft()).not.toBeNull();
    expect(service.getDraft()!.working.instances).toHaveLength(4);
    service.cancelDraft();
    expect(service.getDraft()).toBeNull();
    expect(service.exportSnapshot()).toEqual(defaultSnapshot);
  });
});

import { describe, expect, it } from "vitest";
import { GameRuntime } from "../../../assets/scripts/bootstrap/GameRuntime";
import {
  migrateGameSaveV1ToV2,
  migrateGameSaveV1ToV3,
  migrateGameSaveV1ToV4,
  migrateGameSaveV2ToV3,
  migrateGameSaveV2ToV4,
  migrateGameSaveV3ToV4,
} from "../../../assets/scripts/application/save/GameSaveMigrations";
import {
  GameSaveValidationError,
  validateGameSaveSnapshot,
} from "../../../assets/scripts/application/save/GameSaveSnapshotValidator";
import type { GameSaveSnapshot } from "../../../assets/scripts/application/save/GameSaveSnapshot";
import type { StoreLayoutDiagnostic } from "../../../assets/scripts/domain/layout/StoreLayoutTypes";
import {
  SaveSlotStore,
} from "../../../assets/scripts/infrastructure/storage/SaveSlotStore";
import type { SaveStoragePort } from "../../../assets/scripts/infrastructure/storage/SaveStoragePort";
import { PRODUCTION_GAME_CONFIG } from "../../fixtures/config/ProductionConfigFixture";
import { EMPTY_UI_SEQUENCES } from "../../fixtures/save/SaveRuntimeFixture";

const SAVED_AT = "2026-12-24T23:30:00.000Z";

class MemorySaveStorage implements SaveStoragePort {
  public readonly values = new Map<string, string>();
  public read(key: string): string | null { return this.values.get(key) ?? null; }
  public write(key: string, value: string): void { this.values.set(key, value); }
  public remove(key: string): void { this.values.delete(key); }
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

const defaultLayout = PRODUCTION_GAME_CONFIG.getStoreLayout().defaultLayout;

function newRuntime(): GameRuntime {
  return GameRuntime.createNewFromConfig(PRODUCTION_GAME_CONFIG);
}

function freshSnapshot(runtime: GameRuntime = newRuntime(), saveId = "layout-v4-base"): GameSaveSnapshot {
  return runtime.exportSaveSnapshot({ savedAt: SAVED_AT, saveId, uiSequences: EMPTY_UI_SEQUENCES });
}

/** 从当前 v4 快照构造旧版归档：v3 缺 layout；v2 再缺 weather；v1 再缺 worldEvents。 */
function legacyFrom(snapshot: GameSaveSnapshot, version: 1 | 2 | 3): Record<string, unknown> {
  const record = clone(snapshot) as unknown as Record<string, unknown>;
  delete record.layout;
  if (version <= 2) delete record.weather;
  if (version === 1) delete record.worldEvents;
  record.schemaVersion = version;
  return record;
}

function collectDiagnostics(): { readonly diagnostics: StoreLayoutDiagnostic[]; readonly sink: (diagnostic: StoreLayoutDiagnostic) => void } {
  const diagnostics: StoreLayoutDiagnostic[] = [];
  return { diagnostics, sink: (diagnostic: StoreLayoutDiagnostic) => diagnostics.push(diagnostic) };
}

describe("TASK-011A 存档 v4：layout section 与 v3→v4 迁移", () => {
  it("新局快照 schemaVersion=4 且带默认 layout；layout 为纯整数 JSON（草稿/浮点/UI 状态不入档）", () => {
    const runtime = newRuntime();
    const snapshot = freshSnapshot(runtime);
    expect(snapshot.schemaVersion).toBe(4);
    expect(snapshot.layout).toEqual(defaultLayout);
    expect(runtime.getStoreLayoutSnapshot()).toEqual(defaultLayout);
    expect(runtime.getStoreLayoutDiagnostics()).toEqual([]);
    expect(runtime.storeLayout.exportSnapshot()).toEqual(defaultLayout);

    // 纯整数 JSON：gridX/gridY/rotation/level 全为整数；无浮点像素。
    for (const instance of snapshot.layout.instances) {
      expect(Number.isSafeInteger(instance.gridX)).toBe(true);
      expect(Number.isSafeInteger(instance.gridY)).toBe(true);
      expect(Number.isInteger(instance.rotation)).toBe(true);
      expect(Number.isInteger(instance.level)).toBe(true);
      expect(Object.keys(instance).sort()).toEqual(["catalogId", "gridX", "gridY", "id", "kind", "level", "rotation"]);
    }
    expect(Object.keys(snapshot.layout).sort()).toEqual(["instances", "schemaVersion"]);
    const serialized = JSON.stringify(snapshot);
    for (const forbidden of ["undoStack", "undoStack\"", "revision\"", "ghost", "deco_warm_lamp_1"]) {
      expect(serialized.includes(forbidden), forbidden).toBe(false);
    }

    // v4 合法快照：严格校验、往返相等、恢复后 re-export 逐 section 相等。
    const validated = validateGameSaveSnapshot(clone(snapshot), PRODUCTION_GAME_CONFIG);
    expect(validated).toEqual(snapshot);
    const restored = GameRuntime.restoreFromSave(clone(snapshot), PRODUCTION_GAME_CONFIG);
    expect(restored.storeLayout.exportSnapshot()).toEqual(snapshot.layout);
    expect(restored.getStoreLayoutSnapshot()).toEqual(snapshot.layout);
    const reExported = restored.exportSaveSnapshot({ savedAt: SAVED_AT, saveId: snapshot.saveId, uiSequences: EMPTY_UI_SEQUENCES });
    expect(reExported).toEqual(snapshot);
    expect(reExported.layout).toEqual(snapshot.layout);
    expect(restored.getStoreLayoutDiagnostics()).toEqual([]);
  });

  it("v3→v4 迁移函数：只补 default layout，幂等、不改入参、保留全部旧 section、确定不随机", () => {
    const snapshot = freshSnapshot();
    const v3 = legacyFrom(snapshot, 3);
    const before = JSON.stringify(v3);
    const migrated = migrateGameSaveV3ToV4(v3);
    expect(JSON.stringify(v3)).toBe(before); // 不修改入参
    expect(migrated).not.toBe(v3);
    expect(migrated.schemaVersion).toBe(4);
    expect(migrated.layout).toEqual(defaultLayout);
    for (const key of [
      "saveId", "contentVersion", "configFingerprint", "savedAt", "uiSequences",
      "session", "navigation", "economy", "customerSimulation", "checkout", "employee",
      "finance", "consultation", "worldEvents", "weather",
    ]) {
      expect(migrated[key], key).toEqual((v3 as Record<string, unknown>)[key]);
    }
    // 幂等：v3 多次迁移同结果；v4 输入原样拷贝（绝不用默认布局覆盖已有布局）。
    expect(migrateGameSaveV3ToV4(clone(v3))).toEqual(migrated);
    expect(migrateGameSaveV3ToV4(migrated)).toEqual(migrated);
    expect(migrateGameSaveV3ToV4(migrated)).not.toBe(migrated);
    // 非法输入版本显式抛错。
    expect(() => migrateGameSaveV3ToV4({ schemaVersion: 2 })).toThrow(/GAME_SAVE_MIGRATION_UNSUPPORTED_SCHEMA/);
    expect(() => migrateGameSaveV3ToV4({ schemaVersion: 5 })).toThrow(/GAME_SAVE_MIGRATION_UNSUPPORTED_SCHEMA/);
    // 自定义默认布局参数（validator 传 config.getStoreLayout().defaultLayout 的同一入口）。
    const customDefault = {
      schemaVersion: 1 as const,
      instances: defaultLayout.instances.map((instance) => instance.id === "shelf_daily_main" ? { ...instance, gridY: 20 } : instance),
    };
    expect(migrateGameSaveV3ToV4(v3, customDefault).layout).toEqual(customDefault);
  });

  it("v1/v2 → v4 串联与新迁移函数一致；旧 v1→v2/v2→v3 步骤保持各自版本语义", () => {
    const snapshot = freshSnapshot();
    const v3 = legacyFrom(snapshot, 3);
    const v2 = legacyFrom(snapshot, 2);
    const v1 = legacyFrom(snapshot, 1);

    // 旧步骤语义不变（中间版本仍是 2/3，且中间产物不含 layout）。
    const v2Step = migrateGameSaveV1ToV2(v1);
    expect(v2Step.schemaVersion).toBe(2);
    expect(v2Step.layout).toBeUndefined();
    const v3Step = migrateGameSaveV2ToV3(v2);
    expect(v3Step.schemaVersion).toBe(3);
    expect(v3Step.layout).toBeUndefined();
    expect(migrateGameSaveV1ToV3(v1)).toEqual(v3Step);
    expect(migrateGameSaveV2ToV3(v3)).toEqual(v3);
    expect(migrateGameSaveV2ToV3(v3Step)).toEqual(v3Step);

    // 新的 v1/v2 → v4 串联 = 先到 v3 再补默认布局。
    expect(migrateGameSaveV2ToV4(v2, defaultLayout)).toEqual(migrateGameSaveV3ToV4(v3Step));
    expect(migrateGameSaveV2ToV4(v2, defaultLayout).schemaVersion).toBe(4);
    expect(migrateGameSaveV1ToV4(v1, defaultLayout)).toEqual(migrateGameSaveV2ToV4(v2Step, defaultLayout));
    expect(migrateGameSaveV1ToV4(v1, defaultLayout).schemaVersion).toBe(4);
    // 幂等：对已是 v4 的输入原样拷贝；对 v3 输入只补 layout。
    expect(migrateGameSaveV1ToV4(migrateGameSaveV1ToV4(v1, defaultLayout), defaultLayout)).toEqual(migrateGameSaveV1ToV4(v1, defaultLayout));
    expect(migrateGameSaveV2ToV4(migrateGameSaveV3ToV4(v3), defaultLayout)).toEqual(migrateGameSaveV3ToV4(v3));

    // 统一校验：v1/v2/v3 都能直接迁移到 v4。
    const legacyCases: { readonly legacy: Record<string, unknown>; readonly direct: () => Record<string, unknown> }[] = [
      { legacy: v1, direct: () => migrateGameSaveV1ToV4(clone(v1), defaultLayout) },
      { legacy: v2, direct: () => migrateGameSaveV2ToV4(clone(v2), defaultLayout) },
      { legacy: v3, direct: () => migrateGameSaveV3ToV4(clone(v3), defaultLayout) },
    ];
    for (const { legacy, direct } of legacyCases) {
      const { diagnostics, sink } = collectDiagnostics();
      const upgraded = validateGameSaveSnapshot(clone(legacy), PRODUCTION_GAME_CONFIG, undefined, { onLayoutDiagnostic: sink });
      expect(upgraded.schemaVersion).toBe(4);
      expect(upgraded.layout).toEqual(defaultLayout);
      expect(diagnostics.map((item) => item.code)).toEqual(["LAYOUT_MIGRATED_DEFAULT_APPLIED"]);
      // 除迁移生成的 section 外，其它旧数据全部保留。
      expect(upgraded.economy).toEqual(snapshot.economy);
      expect(upgraded.session).toEqual(snapshot.session);
      expect(upgraded.checkout).toEqual(snapshot.checkout);
      expect(upgraded.customerSimulation).toEqual(snapshot.customerSimulation);
      expect(upgraded.consultation).toEqual(snapshot.consultation);
      expect(upgraded.finance).toEqual(snapshot.finance);
      expect(upgraded.employee).toEqual(snapshot.employee);
      expect(upgraded.navigation).toEqual(snapshot.navigation);
      expect(upgraded.uiSequences).toEqual(snapshot.uiSequences);
      // 迁移结果与直接调用迁移函数一致。
      expect(upgraded).toEqual(direct());
      // 重复校验同一旧档结果一致（幂等）。
      expect(validateGameSaveSnapshot(clone(legacy), PRODUCTION_GAME_CONFIG)).toEqual(upgraded);
      // 迁移后的 v4 直接恢复。
      const restored = GameRuntime.restoreFromSave(clone(upgraded), PRODUCTION_GAME_CONFIG);
      expect(restored.storeLayout.exportSnapshot()).toEqual(defaultLayout);
      expect(restored.getStoreLayoutDiagnostics()).toEqual([]); // 已是合法 v4，无回退诊断
    }

    // v3 原始档直接 restoreFromSave：runtime 记录迁移诊断。
    const restoredFromV3 = GameRuntime.restoreFromSave(clone(v3), PRODUCTION_GAME_CONFIG);
    expect(restoredFromV3.storeLayout.exportSnapshot()).toEqual(defaultLayout);
    expect(restoredFromV3.getStoreLayoutDiagnostics().map((item) => item.code)).toEqual(["LAYOUT_MIGRATED_DEFAULT_APPLIED"]);
  });

  it("v3 快照偷带 layout 仍按未知根字段拒绝；v4 缺失 layout 则回退默认 + 诊断（不拒绝整份存档）", () => {
    const snapshot = freshSnapshot();
    // v3 时代没有 layout：带 layout 的 v3 视为未知根字段，不猜测。
    const smuggled = legacyFrom(snapshot, 3);
    smuggled.layout = snapshot.layout;
    expect(() => validateGameSaveSnapshot(clone(smuggled), PRODUCTION_GAME_CONFIG)).toThrowError(/Unknown root field/);

    // v4 缺失 layout：回退默认布局 + LAYOUT_MISSING_DEFAULT_APPLIED，其它 section 原样。
    const missing = clone(snapshot) as unknown as Record<string, unknown>;
    delete missing.layout;
    const { diagnostics, sink } = collectDiagnostics();
    const normalized = validateGameSaveSnapshot(missing, PRODUCTION_GAME_CONFIG, undefined, { onLayoutDiagnostic: sink });
    expect(normalized.layout).toEqual(defaultLayout);
    expect(diagnostics.map((item) => item.code)).toEqual(["LAYOUT_MISSING_DEFAULT_APPLIED"]);
    expect(diagnostics[0]!.issues).toEqual([]);
    expect(normalized.economy).toEqual(snapshot.economy);
    expect(normalized.weather).toEqual(snapshot.weather);
    expect(normalized.worldEvents).toEqual(snapshot.worldEvents);
    // 再次校验已规范化的结果不再有诊断。
    const second = collectDiagnostics();
    expect(validateGameSaveSnapshot(clone(normalized), PRODUCTION_GAME_CONFIG, undefined, { onLayoutDiagnostic: second.sink })).toEqual(snapshot);
    expect(second.diagnostics).toEqual([]);

    // runtime 路径：restoreFromSave 记录缺失诊断，re-export 的 layout = 默认布局。
    const restored = GameRuntime.restoreFromSave(clone(missing), PRODUCTION_GAME_CONFIG);
    expect(restored.storeLayout.exportSnapshot()).toEqual(defaultLayout);
    expect(restored.getStoreLayoutDiagnostics().map((item) => item.code)).toEqual(["LAYOUT_MISSING_DEFAULT_APPLIED"]);
    expect(restored.getStoreLayoutDiagnostics()[0]!.issues).toEqual([]);
    const reExported = restored.exportSaveSnapshot({ savedAt: SAVED_AT, saveId: snapshot.saveId, uiSequences: EMPTY_UI_SEQUENCES });
    expect(reExported).toEqual(snapshot);
  });

  it("v4 非法 layout → 回退默认布局 + LAYOUT_INVALID_DEFAULT_APPLIED 诊断（带 issues），其余经营数据全部保留且可恢复", () => {
    const snapshot = freshSnapshot();
    const base = clone(snapshot.layout);
    const cases: { readonly label: string; readonly mutate: (layout: any) => unknown; readonly expectedCode?: string }[] = [
      { label: "未知目录", mutate: (layout) => { layout.instances[0].catalogId = "shelf_missing"; return layout; }, expectedCode: "LAYOUT_UNKNOWN_CATALOG_ID" },
      { label: "浮点坐标", mutate: (layout) => { layout.instances[0].gridX = 30.5; return layout; }, expectedCode: "LAYOUT_INVALID_GRID_COORDINATE" },
      { label: "越界", mutate: (layout) => { layout.instances[0].gridX = 58; return layout; }, expectedCode: "LAYOUT_OUT_OF_BOUNDS" },
      { label: "压固定区域", mutate: (layout) => { layout.instances[0].gridY = 7; return layout; }, expectedCode: "LAYOUT_OVERLAPS_FIXED_REGION" },
      { label: "模块重叠", mutate: (layout) => { layout.instances.push({ ...layout.instances[0], id: "shelf_daily_dup" }); return layout; }, expectedCode: "LAYOUT_OVERLAPS_MODULE" },
      { label: "重复 id", mutate: (layout) => { layout.instances.push({ ...layout.instances[1] }); return layout; }, expectedCode: "LAYOUT_DUPLICATE_ID" },
      { label: "kind 不符", mutate: (layout) => { layout.instances[0].kind = "decoration"; return layout; }, expectedCode: "LAYOUT_KIND_MISMATCH" },
      { label: "不可旋转", mutate: (layout) => { layout.instances.push({ id: "plant_rot", catalogId: "deco_plant", kind: "decoration", gridX: 6, gridY: 20, rotation: 90, level: 1 }); return layout; }, expectedCode: "LAYOUT_NOT_ROTATABLE" },
      { label: "level 非法", mutate: (layout) => { layout.instances[0].level = 0; return layout; }, expectedCode: "LAYOUT_INVALID_LEVEL" },
      { label: "rotation 非法", mutate: (layout) => { layout.instances[0].rotation = 45; return layout; }, expectedCode: "LAYOUT_INVALID_ROTATION" },
      { label: "未知实例字段", mutate: (layout) => { layout.instances[0].foo = 1; return layout; }, expectedCode: "LAYOUT_UNKNOWN_FIELD" },
      { label: "未知根字段（草稿泄漏）", mutate: (layout) => { layout.draft = { working: [] }; return layout; }, expectedCode: "LAYOUT_UNKNOWN_FIELD" },
      { label: "instances 非数组", mutate: (layout) => ({ ...layout, instances: {} }), expectedCode: "LAYOUT_INVALID_INSTANCES" },
      { label: "缺 instances", mutate: (layout) => ({ schemaVersion: layout.schemaVersion }), expectedCode: "LAYOUT_MISSING_FIELD" },
      { label: "schemaVersion 不支持", mutate: (layout) => ({ ...layout, schemaVersion: 2 }), expectedCode: "LAYOUT_UNSUPPORTED_SCHEMA" },
      { label: "非对象 layout", mutate: () => "not-a-layout", expectedCode: "LAYOUT_INVALID_ROOT" },
      { label: "null layout", mutate: () => null, expectedCode: "LAYOUT_INVALID_ROOT" },
    ];
    for (const testCase of cases) {
      const bad = clone(snapshot) as unknown as Record<string, unknown>;
      bad.layout = testCase.mutate(clone(base));
      const { diagnostics, sink } = collectDiagnostics();
      const normalized = validateGameSaveSnapshot(clone(bad), PRODUCTION_GAME_CONFIG, undefined, { onLayoutDiagnostic: sink });
      expect(normalized.layout, testCase.label).toEqual(defaultLayout);
      expect(diagnostics, testCase.label).toHaveLength(1);
      expect(diagnostics[0]!.code, testCase.label).toBe("LAYOUT_INVALID_DEFAULT_APPLIED");
      expect(diagnostics[0]!.issues.length, testCase.label).toBeGreaterThan(0);
      if (testCase.expectedCode !== undefined) {
        expect(diagnostics[0]!.issues.map((item) => item.code), testCase.label).toContain(testCase.expectedCode);
      }
      // 经营/顾客/天气/经济等全部照常保留（布局非法不污染或丢弃其它状态）。
      expect(normalized.economy, testCase.label).toEqual(snapshot.economy);
      expect(normalized.customerSimulation, testCase.label).toEqual(snapshot.customerSimulation);
      expect(normalized.checkout, testCase.label).toEqual(snapshot.checkout);
      expect(normalized.weather, testCase.label).toEqual(snapshot.weather);
      expect(normalized.worldEvents, testCase.label).toEqual(snapshot.worldEvents);
      expect(normalized.session, testCase.label).toEqual(snapshot.session);
      expect(normalized.schemaVersion, testCase.label).toBe(4);

      // 非法布局的 v4 存档仍然可以恢复：runtime 使用默认布局并记录诊断。
      const restored = GameRuntime.restoreFromSave(clone(bad), PRODUCTION_GAME_CONFIG);
      expect(restored.storeLayout.exportSnapshot(), testCase.label).toEqual(defaultLayout);
      expect(restored.getStoreLayoutDiagnostics().map((item) => item.code), testCase.label).toEqual(["LAYOUT_INVALID_DEFAULT_APPLIED"]);
      expect(restored.getStoreLayoutDiagnostics()[0]!.issues.length, testCase.label).toBeGreaterThan(0);
      expect(restored.economy.getWalletBalanceCents(), testCase.label).toBe(snapshot.economy.walletBalanceCents);
      expect(restored.exportSaveSnapshot({ savedAt: SAVED_AT, saveId: snapshot.saveId, uiSequences: EMPTY_UI_SEQUENCES }).layout, testCase.label).toEqual(defaultLayout);
    }
  });

  it("v4 合法但实例顺序非规范 → 按 id 排序规范化（无诊断，不丢数据）", () => {
    const snapshot = freshSnapshot();
    const unsorted = clone(snapshot) as unknown as Record<string, unknown>;
    (unsorted.layout as { instances: unknown[] }).instances.reverse();
    expect(JSON.stringify(unsorted.layout)).not.toBe(JSON.stringify(snapshot.layout));
    const { diagnostics, sink } = collectDiagnostics();
    const normalized = validateGameSaveSnapshot(clone(unsorted), PRODUCTION_GAME_CONFIG, undefined, { onLayoutDiagnostic: sink });
    expect(diagnostics).toEqual([]);
    expect(normalized.layout).toEqual(snapshot.layout);
    expect(normalized).toEqual(snapshot);
  });

  it("自定义正式布局（装修提交后）进入存档并完整恢复；re-export 逐 section 相等", () => {
    const runtime = newRuntime();
    runtime.storeLayout.startDraft();
    expect(runtime.storeLayout.moveDraftModule("shelf_daily_main", 30, 20).ok).toBe(true);
    expect(runtime.storeLayout.addDraftModule({ id: "deco_warm_lamp_1", catalogId: "deco_warm_lamp", kind: "decoration", gridX: 35, gridY: 6, rotation: 0, level: 1 }).ok).toBe(true);
    expect(runtime.storeLayout.rotateDraftModule("shelf_snacks_main", 90).ok).toBe(true);
    const committed = runtime.storeLayout.commitDraft();
    expect(committed.ok).toBe(true);
    if (!committed.ok) throw new Error("commit failed");
    const custom = runtime.exportSaveSnapshot({ savedAt: SAVED_AT, saveId: "layout-v4-custom", uiSequences: EMPTY_UI_SEQUENCES });
    expect(custom.layout).toEqual(committed.snapshot);
    expect(custom.layout).not.toEqual(defaultLayout);
    expect(custom.layout.instances.map((instance) => instance.id)).toEqual(["deco_warm_lamp_1", "shelf_daily_main", "shelf_snacks_main", "shelf_stationery_main"]);

    const { diagnostics, sink } = collectDiagnostics();
    const validated = validateGameSaveSnapshot(clone(custom), PRODUCTION_GAME_CONFIG, undefined, { onLayoutDiagnostic: sink });
    expect(diagnostics).toEqual([]); // 合法自定义布局不会被默认布局覆盖
    expect(validated).toEqual(custom);
    expect(validated.layout).toEqual(custom.layout);

    const restored = GameRuntime.restoreFromSave(clone(custom), PRODUCTION_GAME_CONFIG);
    expect(restored.storeLayout.exportSnapshot()).toEqual(custom.layout);
    expect(restored.storeLayout.getInstance("deco_warm_lamp_1")).toEqual({ id: "deco_warm_lamp_1", catalogId: "deco_warm_lamp", kind: "decoration", gridX: 35, gridY: 6, rotation: 0, level: 1 });
    expect(restored.storeLayout.getWorldRect("shelf_daily_main")).toEqual({ x: 480, y: 320, width: 224, height: 64 });
    expect(restored.storeLayout.getFootprintCells("shelf_snacks_main")).toEqual({ cellsX: 4, cellsY: 13 });
    expect(restored.storeLayout.getInteractionPoint("shelf_snacks_main")).toEqual({ x: 118, y: 520, radius: 70 });
    expect(restored.storeLayout.getInstance("deco_warm_lamp_1")).not.toBeNull();
    expect(restored.storeLayout.getDraft()).toBeNull();
    expect(restored.getStoreLayoutDiagnostics()).toEqual([]);
    const reExported = restored.exportSaveSnapshot({ savedAt: SAVED_AT, saveId: "layout-v4-custom", uiSequences: EMPTY_UI_SEQUENCES });
    expect(reExported).toEqual(custom);
    expect(reExported.layout).toEqual(custom.layout);
  });

  it("草稿永不入存档：startDraft/move/add 后 export 仍为正式布局；cancel 后不变；只有 commit 才改变", () => {
    const runtime = newRuntime();
    const before = freshSnapshot(runtime, "layout-draft-check");
    expect(runtime.storeLayout.startDraft().working).toEqual(defaultLayout);
    expect(runtime.storeLayout.moveDraftModule("shelf_daily_main", 30, 20).ok).toBe(true);
    expect(runtime.storeLayout.addDraftModule({ id: "deco_warm_lamp_1", catalogId: "deco_warm_lamp", kind: "decoration", gridX: 35, gridY: 6, rotation: 0, level: 1 }).ok).toBe(true);
    expect(runtime.storeLayout.isDraftDirty()).toBe(true);
    // 草稿存在时导出的快照仍然是进入装修前的正式布局。
    expect(freshSnapshot(runtime, "layout-draft-check")).toEqual(before);
    expect(runtime.getStoreLayoutSnapshot()).toEqual(defaultLayout);
    // 序列化的存档中没有任何草稿/撤销栈字段。
    expect(JSON.stringify(before)).not.toContain("undoStack");
    expect(JSON.stringify(before)).not.toContain("deco_warm_lamp_1");

    runtime.storeLayout.cancelDraft();
    expect(runtime.storeLayout.getDraft()).toBeNull();
    expect(freshSnapshot(runtime, "layout-draft-check")).toEqual(before);

    // 重新进入 → 提交 → 才进入存档。
    runtime.storeLayout.startDraft();
    expect(runtime.storeLayout.moveDraftModule("shelf_daily_main", 30, 20).ok).toBe(true);
    expect(runtime.storeLayout.commitDraft().ok).toBe(true);
    const after = freshSnapshot(runtime, "layout-draft-check");
    expect(after.layout).not.toEqual(defaultLayout);
    expect(after.layout.instances.find((instance) => instance.id === "shelf_daily_main")).toMatchObject({ gridX: 30, gridY: 20 });
    expect(validateGameSaveSnapshot(clone(after), PRODUCTION_GAME_CONFIG)).toEqual(after);
    // 再次启动草稿不会带回上一次草稿/撤销历史。
    const nextDraft = runtime.storeLayout.startDraft();
    expect(nextDraft.working).toEqual(after.layout);
    expect(nextDraft.undoStack).toEqual([]);
    expect(nextDraft.revision).toBe(0);
    runtime.storeLayout.cancelDraft();
  });
});

describe("TASK-011A SaveSlotStore：读档结果暴露布局迁移/回退诊断", () => {
  function storeWith(snapshot: unknown): { store: SaveSlotStore; storage: MemorySaveStorage } {
    const storage = new MemorySaveStorage();
    const store = new SaveSlotStore(storage, PRODUCTION_GAME_CONFIG);
    store.save(snapshot);
    return { store, storage };
  }

  it("合法 v4 存档 → layoutDiagnostics=[]；自定义布局原样保留", () => {
    const snapshot = freshSnapshot();
    const { store } = storeWith(snapshot);
    const loaded = store.load();
    expect(loaded.snapshot).toEqual(snapshot);
    expect(loaded.layoutDiagnostics).toEqual([]);
    expect(loaded.snapshot.layout).toEqual(defaultLayout);

    const runtime = newRuntime();
    runtime.storeLayout.startDraft();
    runtime.storeLayout.moveDraftModule("shelf_daily_main", 30, 20);
    runtime.storeLayout.commitDraft();
    const custom = runtime.exportSaveSnapshot({ savedAt: SAVED_AT, saveId: "layout-slot-custom", uiSequences: EMPTY_UI_SEQUENCES });
    const { store: customStore } = storeWith(custom);
    const loadedCustom = customStore.load();
    expect(loadedCustom.layoutDiagnostics).toEqual([]);
    expect(loadedCustom.snapshot.layout).toEqual(custom.layout);
  });

  it("槽位里是 v3 旧档 → 迁移默认布局 + layoutDiagnostics=[LAYOUT_MIGRATED_DEFAULT_APPLIED]", () => {
    const snapshot = freshSnapshot();
    const v3 = legacyFrom(snapshot, 3);
    const storage = new MemorySaveStorage();
    const store = new SaveSlotStore(storage, PRODUCTION_GAME_CONFIG);
    storage.values.set(store.mainKey, JSON.stringify(v3));
    const loaded = store.load();
    expect(loaded.snapshot.schemaVersion).toBe(4);
    expect(loaded.snapshot.layout).toEqual(defaultLayout);
    expect(loaded.snapshot.economy).toEqual(snapshot.economy);
    expect(loaded.layoutDiagnostics.map((item) => item.code)).toEqual(["LAYOUT_MIGRATED_DEFAULT_APPLIED"]);
    expect(loaded.layoutDiagnostics[0]!.issues).toEqual([]);
    const tryLoaded = store.tryLoad();
    expect(tryLoaded.ok).toBe(true);
    if (tryLoaded.ok) expect(tryLoaded.layoutDiagnostics.map((item) => item.code)).toEqual(["LAYOUT_MIGRATED_DEFAULT_APPLIED"]);

    // 读出的 snapshot 交给 runtime 恢复：已是合法 v4，不再产生额外诊断；布局是默认布局。
    const restored = GameRuntime.restoreFromSave(loaded.snapshot, PRODUCTION_GAME_CONFIG);
    expect(restored.storeLayout.exportSnapshot()).toEqual(defaultLayout);
    expect(restored.getStoreLayoutDiagnostics()).toEqual([]);
  });

  it("槽位里是缺 layout 的 v4 → LAYOUT_MISSING_DEFAULT_APPLIED；非法 layout → LAYOUT_INVALID_DEFAULT_APPLIED（带 issues）", () => {
    const snapshot = freshSnapshot();
    const missing = clone(snapshot) as unknown as Record<string, unknown>;
    delete missing.layout;
    const storageA = new MemorySaveStorage();
    const storeA = new SaveSlotStore(storageA, PRODUCTION_GAME_CONFIG);
    storageA.values.set(storeA.mainKey, JSON.stringify(missing));
    const loadedMissing = storeA.load();
    expect(loadedMissing.snapshot.layout).toEqual(defaultLayout);
    expect(loadedMissing.snapshot.economy).toEqual(snapshot.economy);
    expect(loadedMissing.layoutDiagnostics.map((item) => item.code)).toEqual(["LAYOUT_MISSING_DEFAULT_APPLIED"]);

    const invalid = clone(snapshot) as unknown as Record<string, unknown>;
    (invalid.layout as { instances: Array<{ gridX: number }> }).instances[0]!.gridX = 30.5;
    const storageB = new MemorySaveStorage();
    const storeB = new SaveSlotStore(storageB, PRODUCTION_GAME_CONFIG);
    storageB.values.set(storeB.mainKey, JSON.stringify(invalid));
    const loadedInvalid = storeB.load();
    expect(loadedInvalid.snapshot.layout).toEqual(defaultLayout);
    expect(loadedInvalid.snapshot.economy).toEqual(snapshot.economy);
    expect(loadedInvalid.layoutDiagnostics.map((item) => item.code)).toEqual(["LAYOUT_INVALID_DEFAULT_APPLIED"]);
    expect(loadedInvalid.layoutDiagnostics[0]!.issues.some((item) => item.code === "LAYOUT_INVALID_GRID_COORDINATE")).toBe(true);
    expect(loadedInvalid.snapshot.schemaVersion).toBe(4);
  });

  it("主档不可读回退备份时保留备份槽的布局诊断；保存路径遇到非法 layout 会规范化为默认布局写入", () => {
    const snapshot = freshSnapshot();
    const v3 = legacyFrom(snapshot, 3);
    const storage = new MemorySaveStorage();
    const store = new SaveSlotStore(storage, PRODUCTION_GAME_CONFIG);
    storage.values.set(store.mainKey, "{not-json");
    storage.values.set(store.backupKey, JSON.stringify(v3));
    const loaded = store.load();
    expect(loaded.source).toBe("backup");
    expect(loaded.layoutDiagnostics.map((item) => item.code)).toEqual(["LAYOUT_MIGRATED_DEFAULT_APPLIED"]);
    expect(loaded.snapshot.layout).toEqual(defaultLayout);

    // save() 校验新快照时，非法 layout 会被规范化为默认布局（其它 section 保留）后写入。
    const invalid = clone(snapshot) as unknown as Record<string, unknown>;
    (invalid.layout as { instances: Array<{ catalogId: string }> }).instances[0]!.catalogId = "shelf_missing";
    const freshStorage = new MemorySaveStorage();
    const freshStore = new SaveSlotStore(freshStorage, PRODUCTION_GAME_CONFIG);
    expect(() => freshStore.save(invalid)).not.toThrow();
    const saved = freshStore.load();
    expect(saved.layoutDiagnostics).toEqual([]);
    expect(saved.snapshot.layout).toEqual(defaultLayout);
    expect(saved.snapshot.economy).toEqual(snapshot.economy);
    expect(saved.snapshot.schemaVersion).toBe(4);
    // 写回的存档已是合法 v4，可被严格校验与恢复。
    const restored = GameRuntime.restoreFromSave(saved.snapshot, PRODUCTION_GAME_CONFIG);
    expect(restored.storeLayout.exportSnapshot()).toEqual(defaultLayout);
  });

  it("非法 layout 之外仍有非法 section 时仍严格拒绝（布局回退不掩盖其它存档损坏）", () => {
    const snapshot = freshSnapshot();
    const bad = clone(snapshot) as unknown as Record<string, unknown>;
    (bad.layout as { instances: Array<{ gridX: number }> }).instances[0]!.gridX = 30.5;
    (bad.economy as { walletBalanceCents: number }).walletBalanceCents += 1;
    let thrown: unknown;
    try {
      validateGameSaveSnapshot(clone(bad), PRODUCTION_GAME_CONFIG);
    } catch (error: unknown) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(GameSaveValidationError);
    expect((thrown as GameSaveValidationError).code).toBe("INVALID_SAVE_SECTION");
    expect((thrown as GameSaveValidationError).path).toBe("$.economy");
  });
});

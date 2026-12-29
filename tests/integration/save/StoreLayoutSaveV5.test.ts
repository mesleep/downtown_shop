import { describe, expect, it } from "vitest";
import { GameRuntime } from "../../../assets/scripts/bootstrap/GameRuntime";
import {
  migrateGameSaveV1ToV2,
  migrateGameSaveV1ToV4,
  migrateGameSaveV1ToV5,
  migrateGameSaveV2ToV4,
  migrateGameSaveV2ToV5,
  migrateGameSaveV3ToV4,
  migrateGameSaveV3ToV5,
  migrateGameSaveV4ToV5,
} from "../../../assets/scripts/application/save/GameSaveMigrations";
import {
  GameSaveValidationError,
  validateGameSaveSnapshot,
} from "../../../assets/scripts/application/save/GameSaveSnapshotValidator";
import type { GameSaveSnapshot } from "../../../assets/scripts/application/save/GameSaveSnapshot";
import { toStoreLayoutSnapshotV1 } from "../../../assets/scripts/domain/layout/StoreLayoutRules";
import type {
  StoreLayoutDiagnostic,
  StoreLayoutSnapshot,
  StoreModuleInstance,
} from "../../../assets/scripts/domain/layout/StoreLayoutTypes";
import { SaveSlotStore } from "../../../assets/scripts/infrastructure/storage/SaveSlotStore";
import type { SaveStoragePort } from "../../../assets/scripts/infrastructure/storage/SaveStoragePort";
import { PRODUCTION_GAME_CONFIG } from "../../fixtures/config/ProductionConfigFixture";
import { EMPTY_UI_SEQUENCES } from "../../fixtures/save/SaveRuntimeFixture";

const SAVED_AT = "2026-12-25T01:00:00.000Z";
const defaultLayout = PRODUCTION_GAME_CONFIG.getStoreLayout().defaultLayout;
const defaultExterior = defaultLayout.instances.filter((instance) => instance.area === "exterior");
/** 旧档（v1/v2/v3/v4，或历史 v5 + layout v2）经 v2→v3 迁移后的布局：授予 legacyGranted 的 north_bay。 */
const legacyMigratedLayout: StoreLayoutSnapshot = { ...defaultLayout, unlockedRegions: ["north_bay"] };

class MemorySaveStorage implements SaveStoragePort {
  public readonly values = new Map<string, string>();
  public read(key: string): string | null { return this.values.get(key) ?? null; }
  public write(key: string, value: string): void { this.values.set(key, value); }
  public remove(key: string): void { this.values.delete(key); }
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function newRuntime(): GameRuntime {
  return GameRuntime.createNewFromConfig(PRODUCTION_GAME_CONFIG);
}

function freshSnapshot(runtime: GameRuntime = newRuntime(), saveId = "layout-v5-base"): GameSaveSnapshot {
  return runtime.exportSaveSnapshot({ savedAt: SAVED_AT, saveId, uiSequences: EMPTY_UI_SEQUENCES });
}

/** v4 时代快照：schema 4 + layout v1（仅 interior，无 area/spaceId/slotId）。 */
function toV4Snapshot(snapshot: GameSaveSnapshot): Record<string, unknown> {
  const record = clone(snapshot) as unknown as Record<string, unknown>;
  record.schemaVersion = 4;
  record.layout = toStoreLayoutSnapshotV1(snapshot.layout);
  return record;
}

/** 从当前 v5 快照构造旧档：v4（layout v1）；v3 缺 layout；v2 再缺 weather；v1 再缺 worldEvents。 */
function legacyFrom(snapshot: GameSaveSnapshot, version: 1 | 2 | 3 | 4): Record<string, unknown> {
  if (version === 4) return toV4Snapshot(snapshot);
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

/** 通过 draft 提交一个自定义 interior（shelf_daily 移到 (30,20)），返回 v5 快照。 */
function customInteriorSnapshot(saveId = "layout-v5-custom-interior"): GameSaveSnapshot {
  const runtime = newRuntime();
  runtime.storeLayout.startDraft();
  expect(runtime.storeLayout.moveDraftModule("shelf_daily_main", 30, 20).ok).toBe(true);
  expect(runtime.storeLayout.commitDraft().ok).toBe(true);
  return runtime.exportSaveSnapshot({ savedAt: SAVED_AT, saveId, uiSequences: EMPTY_UI_SEQUENCES });
}

describe("TASK-012D 存档 v5 + layout schemaVersion 3：新局与 v4→v5 迁移", () => {
  it("新局快照 schemaVersion=6、layout=3：12 个整数实例（3 interior + 6 facade + 3 frontage）；往返/恢复/re-export 一致", () => {
    const runtime = newRuntime();
    const snapshot = freshSnapshot(runtime);
    expect(snapshot.schemaVersion).toBe(6);
    expect(snapshot.layout.schemaVersion).toBe(3);
    expect(snapshot.layout.unlockedRegions).toEqual([]);
    expect(snapshot.layout).toEqual(defaultLayout);
    expect(snapshot.layout.instances).toHaveLength(12);
    expect(runtime.getStoreLayoutSnapshot()).toEqual(defaultLayout);
    expect(runtime.getStoreLayoutDiagnostics()).toEqual([]);
    expect(runtime.storeLayout.exportSnapshot()).toEqual(defaultLayout);

    // 纯整数 JSON；字段固定；无草稿/preview/UI 状态。
    for (const instance of snapshot.layout.instances) {
      expect(Number.isSafeInteger(instance.gridX)).toBe(true);
      expect(Number.isSafeInteger(instance.gridY)).toBe(true);
      expect(Number.isInteger(instance.rotation)).toBe(true);
      expect(Number.isInteger(instance.level)).toBe(true);
      expect(Object.keys(instance).sort()).toEqual(["area", "catalogId", "gridX", "gridY", "id", "kind", "level", "rotation", "slotId", "spaceId"]);
    }
    expect(Object.keys(snapshot.layout).sort()).toEqual(["instances", "schemaVersion", "unlockedRegions"]);
    const serialized = JSON.stringify(snapshot);
    for (const forbidden of ["undoStack", "working\"", "draft", "preview", "deco_warm_lamp_1"]) {
      expect(serialized.includes(forbidden), forbidden).toBe(false);
    }

    const validated = validateGameSaveSnapshot(clone(snapshot), PRODUCTION_GAME_CONFIG);
    expect(validated).toEqual(snapshot);
    const restored = GameRuntime.restoreFromSave(clone(snapshot), PRODUCTION_GAME_CONFIG);
    expect(restored.storeLayout.exportSnapshot()).toEqual(snapshot.layout);
    expect(restored.getStoreLayoutSnapshot()).toEqual(snapshot.layout);
    const reExported = restored.exportSaveSnapshot({ savedAt: SAVED_AT, saveId: snapshot.saveId, uiSequences: EMPTY_UI_SEQUENCES });
    expect(reExported).toEqual(snapshot);
    expect(restored.getStoreLayoutDiagnostics()).toEqual([]);

    // 外立面/前坪渲染读取：view 与 definition 可读。
    const view = restored.storeLayout.getExteriorDraftView();
    expect(view.draftActive).toBe(false);
    expect(view.facadeSlots.map((slot) => slot.selectedCatalogId)).toEqual([
      "ext_sign_warm", "ext_awning_red", "ext_lamp_lantern", "ext_window_goods", "ext_window_goods", "ext_door_mat",
    ]);
    expect(view.frontage.modules.map((item) => item.id)).toEqual(["ext_default_bench", "ext_default_bike", "ext_default_plant"]);
  });

  it("v4→v5 直接迁移函数（中间版本仍为 schema v5）：保留 interior（补 area/spaceId/slotId）并追加默认 exterior；幂等、不改入参、保留全部旧 section", () => {
    const internal = customInteriorSnapshot();
    const v4 = toV4Snapshot(internal);
    const before = JSON.stringify(v4);
    const migrated = migrateGameSaveV4ToV5(v4, defaultLayout);
    expect(JSON.stringify(v4)).toBe(before);
    expect(migrated).not.toBe(v4);
    expect(migrated.schemaVersion).toBe(5);
    const layout = migrated.layout as StoreLayoutSnapshot;
    expect(layout.schemaVersion).toBe(2);
    // interior 原样保留（自定义 gridY=20），并补齐 area/spaceId/slotId。
    expect(layout.instances.filter((instance) => instance.area === "interior").map((instance) => instance.id).sort()).toEqual([
      "shelf_daily_main", "shelf_snacks_main", "shelf_stationery_main",
    ]);
    expect(layout.instances.find((instance) => instance.id === "shelf_daily_main")).toMatchObject({
      gridX: 30, gridY: 20, area: "interior", spaceId: "shop_floor", slotId: null, rotation: 0, level: 1,
    });
    // exterior = 默认 exterior（6 facade + 3 frontage），不随机生成。
    expect(layout.instances.filter((instance) => instance.area === "exterior")).toEqual(defaultExterior);
    expect(layout.instances.find((instance) => instance.id === "facade_signboard")).toMatchObject({
      catalogId: "ext_sign_warm", area: "exterior", spaceId: "shop_facade", slotId: "signboard", gridX: 40, gridY: 64,
    });
    expect(layout.instances.find((instance) => instance.id === "ext_default_plant")).toMatchObject({
      catalogId: "ext_pot_plant", area: "exterior", spaceId: "shop_frontage", slotId: null, gridX: 1, gridY: 3,
    });
    // 旧 section 原样保留。
    for (const key of [
      "saveId", "contentVersion", "configFingerprint", "savedAt", "uiSequences",
      "session", "navigation", "economy", "customerSimulation", "checkout", "employee",
      "finance", "consultation", "worldEvents", "weather",
    ]) {
      expect(migrated[key], key).toEqual((v4 as Record<string, unknown>)[key]);
    }
    // 确定性 + 幂等：重复迁移同结果；已是 v5 输入原样拷贝（绝不用默认 exterior 覆盖已有）。
    expect(migrateGameSaveV4ToV5(clone(v4), defaultLayout)).toEqual(migrated);
    expect(migrateGameSaveV4ToV5(migrated, defaultLayout)).toEqual(migrated);
    expect(migrateGameSaveV4ToV5(migrated, defaultLayout)).not.toBe(migrated);
    expect(() => migrateGameSaveV4ToV5({ schemaVersion: 3 })).toThrow(/GAME_SAVE_MIGRATION_UNSUPPORTED_SCHEMA/);
    expect(() => migrateGameSaveV4ToV5({ schemaVersion: 6 })).toThrow(/GAME_SAVE_MIGRATION_UNSUPPORTED_SCHEMA/);
    // v4 的默认 v1 layout（3 货架）→ 迁移后 = 默认 v2 layout（历史 v5 存档仍停在 layout v2，无 unlockedRegions）。
    expect((migrateGameSaveV4ToV5(toV4Snapshot(freshSnapshot()), defaultLayout).layout as StoreLayoutSnapshot)).toEqual({
      schemaVersion: 2,
      instances: defaultLayout.instances,
    });
  });

  it("v4 经统一校验：保留自定义 interior、补默认 exterior、幂等；重复校验后不再有迁移诊断", () => {
    const internal = customInteriorSnapshot();
    const v4 = toV4Snapshot(internal);
    const { diagnostics, sink } = collectDiagnostics();
    const upgraded = validateGameSaveSnapshot(clone(v4), PRODUCTION_GAME_CONFIG, undefined, { onLayoutDiagnostic: sink });
    expect(upgraded.schemaVersion).toBe(6);
    expect(upgraded.layout.schemaVersion).toBe(3);
    expect(upgraded.layout.unlockedRegions).toEqual(["north_bay"]);
    expect(upgraded.layout.instances.find((instance) => instance.id === "shelf_daily_main")).toMatchObject({ gridY: 20, area: "interior" });
    expect(upgraded.layout.instances.filter((instance) => instance.area === "exterior")).toEqual(defaultExterior);
    expect(diagnostics.map((item) => item.code)).toEqual(["LAYOUT_MIGRATED_DEFAULT_APPLIED", "LAYOUT_V2_TO_V3_MIGRATED"]);
    expect(diagnostics[0]!.issues).toEqual([]);
    expect(diagnostics[0]!.message).toContain("v4");
    expect(diagnostics[1]!.issues).toEqual([]);
    for (const key of ["economy", "customerSimulation", "checkout", "session", "weather", "worldEvents", "finance", "employee", "consultation", "navigation", "uiSequences"]) {
      expect(upgraded[key as keyof GameSaveSnapshot], key).toEqual(internal[key as keyof GameSaveSnapshot]);
    }
    // 直接迁移函数与 validator 一致；旧 v1/v2/v3→v5 链式函数也能从 v4 出发（幂等）。
    // 直接迁移仍停在 schema v5；统一校验再追加 v6 的默认营业状态（open）。
    const directV5 = migrateGameSaveV4ToV5(clone(v4), defaultLayout);
    expect(upgraded).toEqual({
      ...directV5,
      schemaVersion: 6,
      shopOperation: { schemaVersion: 1, state: "open" },
      layout: { ...(directV5.layout as StoreLayoutSnapshot), schemaVersion: 3, unlockedRegions: ["north_bay"] },
    });
    // 再次校验已是合法 v5 → 无诊断。
    const second = collectDiagnostics();
    expect(validateGameSaveSnapshot(clone(upgraded), PRODUCTION_GAME_CONFIG, undefined, { onLayoutDiagnostic: second.sink })).toEqual(upgraded);
    expect(second.diagnostics).toEqual([]);

    // 直接 restoreFromSave(v4 原始档)：runtime 记录迁移诊断并可用。
    const restored = GameRuntime.restoreFromSave(clone(v4), PRODUCTION_GAME_CONFIG);
    expect(restored.storeLayout.exportSnapshot()).toEqual(upgraded.layout);
    expect(restored.getStoreLayoutDiagnostics().map((item) => item.code)).toEqual([
      "LAYOUT_MIGRATED_DEFAULT_APPLIED",
      "LAYOUT_V2_TO_V3_MIGRATED",
    ]);
    expect(restored.getStoreLayoutDiagnostics()[0]!.issues).toEqual([]);
    expect(restored.storeLayout.getInstance("shelf_daily_main")).toMatchObject({ gridY: 20, area: "interior" });
  });

  it("v4 漏洞处理：v4 缺 layout → MISSING 诊断 + 整套默认；v4 layout 非法 → INVALID 诊断 + 整套默认（不误报迁移成功）", () => {
    const snapshot = freshSnapshot();
    const v4Missing = toV4Snapshot(snapshot);
    delete v4Missing.layout;
    const missing = collectDiagnostics();
    const missingResult = validateGameSaveSnapshot(clone(v4Missing), PRODUCTION_GAME_CONFIG, undefined, { onLayoutDiagnostic: missing.sink });
    expect(missingResult.schemaVersion).toBe(6);
    expect(missingResult.layout).toEqual(defaultLayout);
    expect(missing.diagnostics.map((item) => item.code)).toEqual(["LAYOUT_MISSING_DEFAULT_APPLIED"]);
    expect(missingResult.economy).toEqual(snapshot.economy);

    // v4 layout 非法（v1 interior 越界）：v4→v5 迁移保留原样 → 校验发现 interior 非法 → 整套默认 + INVALID。
    const v4Bad = toV4Snapshot(snapshot);
    (v4Bad.layout as { instances: Array<{ id: string; gridX: number; gridY: number }> }).instances.find((instance) => instance.id === "shelf_daily_main")!.gridY = 7;
    const bad = collectDiagnostics();
    const badResult = validateGameSaveSnapshot(clone(v4Bad), PRODUCTION_GAME_CONFIG, undefined, { onLayoutDiagnostic: bad.sink });
    expect(badResult.schemaVersion).toBe(6);
    expect(badResult.layout).toEqual(defaultLayout);
    expect(bad.diagnostics.map((item) => item.code)).toEqual(["LAYOUT_INVALID_DEFAULT_APPLIED"]);
    expect(bad.diagnostics[0]!.issues.some((item) => item.code === "LAYOUT_OVERLAPS_FIXED_REGION")).toBe(true);
    // v4 layout 缺 instances → 同样 INVALID 整套默认。
    const v4Malformed = toV4Snapshot(snapshot);
    v4Malformed.layout = { schemaVersion: 1 };
    const malformed = collectDiagnostics();
    const malformedResult = validateGameSaveSnapshot(clone(v4Malformed), PRODUCTION_GAME_CONFIG, undefined, { onLayoutDiagnostic: malformed.sink });
    expect(malformedResult.layout).toEqual(defaultLayout);
    expect(malformed.diagnostics.map((item) => item.code)).toEqual(["LAYOUT_INVALID_DEFAULT_APPLIED"]);
  });

  it("v1/v2/v3 → v5 串联：统一校验与直接迁移函数一致；旧中间版本函数仍停在 v4（layout v1）", () => {
    const snapshot = freshSnapshot();
    const v4 = toV4Snapshot(snapshot);
    const v3 = legacyFrom(snapshot, 3);
    const v2 = legacyFrom(snapshot, 2);
    const v1 = legacyFrom(snapshot, 1);

    // 旧 v3→v4 函数仍产出 schema 4 + layout v1（3 个 interior，无 area/spaceId）。
    const v4FromV3 = migrateGameSaveV3ToV4(clone(v3), defaultLayout);
    expect(v4FromV3.schemaVersion).toBe(4);
    expect((v4FromV3.layout as { schemaVersion: number; instances: unknown[] }).schemaVersion).toBe(1);
    expect((v4FromV3.layout as { instances: unknown[] }).instances).toHaveLength(3);
    // v2→v4 的天气会按 v2 规则重新引导（与当前 v3 快照的 weather 不一定逐值相等），链式结构仍一致。
    expect(migrateGameSaveV1ToV4(migrateGameSaveV2ToV4(clone(v2), defaultLayout, undefined), defaultLayout))
      .toEqual(migrateGameSaveV2ToV4(migrateGameSaveV1ToV2(clone(v1)), defaultLayout, undefined));

    const cases: { readonly legacy: Record<string, unknown>; readonly direct: () => Record<string, unknown> }[] = [
      { legacy: v4, direct: () => migrateGameSaveV4ToV5(clone(v4), defaultLayout) },
      { legacy: v3, direct: () => migrateGameSaveV3ToV5(clone(v3), defaultLayout) },
      { legacy: v2, direct: () => migrateGameSaveV2ToV5(clone(v2), defaultLayout) },
      { legacy: v1, direct: () => migrateGameSaveV1ToV5(clone(v1), defaultLayout) },
    ];
    for (const { legacy, direct } of cases) {
      const { diagnostics, sink } = collectDiagnostics();
      const upgraded = validateGameSaveSnapshot(clone(legacy), PRODUCTION_GAME_CONFIG, undefined, { onLayoutDiagnostic: sink });
      expect(upgraded.schemaVersion).toBe(6);
      expect(upgraded.layout).toEqual(legacyMigratedLayout);
      expect(diagnostics.map((item) => item.code)).toEqual(["LAYOUT_MIGRATED_DEFAULT_APPLIED", "LAYOUT_V2_TO_V3_MIGRATED"]);
      const directLayout = direct().layout as StoreLayoutSnapshot;
      expect(upgraded).toEqual({
        ...direct(),
        schemaVersion: 6,
        shopOperation: { schemaVersion: 1, state: "open" },
        layout: { ...directLayout, schemaVersion: 3, unlockedRegions: ["north_bay"] },
      });
      // 旧数据保留。
      expect(upgraded.economy).toEqual(snapshot.economy);
      expect(upgraded.session).toEqual(snapshot.session);
      expect(upgraded.checkout).toEqual(snapshot.checkout);
      expect(upgraded.customerSimulation).toEqual(snapshot.customerSimulation);
      expect(upgraded.consultation).toEqual(snapshot.consultation);
      expect(upgraded.finance).toEqual(snapshot.finance);
      expect(upgraded.employee).toEqual(snapshot.employee);
      expect(upgraded.navigation).toEqual(snapshot.navigation);
      expect(upgraded.uiSequences).toEqual(snapshot.uiSequences);
      // 幂等：再校验同一旧档一致；迁移后 v5 直接 restore 无诊断。
      expect(validateGameSaveSnapshot(clone(legacy), PRODUCTION_GAME_CONFIG)).toEqual(upgraded);
      const restored = GameRuntime.restoreFromSave(clone(upgraded), PRODUCTION_GAME_CONFIG);
      expect(restored.storeLayout.exportSnapshot()).toEqual(legacyMigratedLayout);
      expect(restored.getStoreLayoutDiagnostics()).toEqual([]);
    }
    // v3/v2/v1 原始档直接 restoreFromSave：runtime 记录迁移诊断。
    const restoredFromV3 = GameRuntime.restoreFromSave(clone(v3), PRODUCTION_GAME_CONFIG);
    expect(restoredFromV3.getStoreLayoutDiagnostics().map((item) => item.code)).toEqual([
      "LAYOUT_MIGRATED_DEFAULT_APPLIED",
      "LAYOUT_V2_TO_V3_MIGRATED",
    ]);
    expect(restoredFromV3.storeLayout.exportSnapshot()).toEqual(legacyMigratedLayout);
  });

  it("旧档不能偷带新 section：v3 带 layout、v3 带 exterior 字段等仍按未知根字段拒绝", () => {
    const snapshot = freshSnapshot();
    const smuggledV3 = legacyFrom(snapshot, 3);
    smuggledV3.layout = snapshot.layout;
    expect(() => validateGameSaveSnapshot(clone(smuggledV3), PRODUCTION_GAME_CONFIG)).toThrowError(/Unknown root field/);
    const smuggledV2 = legacyFrom(snapshot, 2);
    smuggledV2.layout = snapshot.layout;
    expect(() => validateGameSaveSnapshot(clone(smuggledV2), PRODUCTION_GAME_CONFIG)).toThrowError(/Unknown root field/);
    // v4 允许 layout（v1 或缺失）；带未知根字段拒绝。
    const badV4 = toV4Snapshot(snapshot);
    badV4.extra = true;
    expect(() => validateGameSaveSnapshot(clone(badV4), PRODUCTION_GAME_CONFIG)).toThrowError(/Unknown root field/);
  });
});

describe("TASK-012D 存档 v5：layout 分区回退（exterior 独立）与诊断", () => {
  it("v5 缺 layout → 整套默认 + MISSING；layout 非对象/未知字段/schemaVersion 1 → 整套默认 + INVALID", () => {
    const snapshot = freshSnapshot();
    const missing = clone(snapshot) as unknown as Record<string, unknown>;
    delete missing.layout;
    const missingDiag = collectDiagnostics();
    const missingResult = validateGameSaveSnapshot(clone(missing), PRODUCTION_GAME_CONFIG, undefined, { onLayoutDiagnostic: missingDiag.sink });
    expect(missingResult.layout).toEqual(defaultLayout);
    expect(missingResult.economy).toEqual(snapshot.economy);
    expect(missingDiag.diagnostics.map((item) => item.code)).toEqual(["LAYOUT_MISSING_DEFAULT_APPLIED"]);
    const restoredMissing = GameRuntime.restoreFromSave(clone(missing), PRODUCTION_GAME_CONFIG);
    expect(restoredMissing.getStoreLayoutDiagnostics().map((item) => item.code)).toEqual(["LAYOUT_MISSING_DEFAULT_APPLIED"]);
    const reExported = restoredMissing.exportSaveSnapshot({ savedAt: SAVED_AT, saveId: snapshot.saveId, uiSequences: EMPTY_UI_SEQUENCES });
    expect(reExported).toEqual(snapshot);

    const variants: { readonly label: string; readonly layout: unknown; readonly expected: string }[] = [
      { label: "字符串 layout", layout: "not-a-layout", expected: "LAYOUT_INVALID_ROOT" },
      { label: "null layout", layout: null, expected: "LAYOUT_INVALID_ROOT" },
      { label: "缺 instances", layout: { schemaVersion: 2 }, expected: "LAYOUT_MISSING_FIELD" },
      { label: "instances 非数组", layout: { schemaVersion: 2, instances: {} }, expected: "LAYOUT_INVALID_INSTANCES" },
      { label: "layout 根未知字段", layout: { schemaVersion: 2, instances: snapshot.layout.instances, draft: { working: [] } }, expected: "LAYOUT_UNKNOWN_FIELD" },
      { label: "layout schemaVersion 1（v4 遗留未迁移）", layout: toStoreLayoutSnapshotV1(snapshot.layout), expected: "LAYOUT_UNSUPPORTED_SCHEMA" },
      { label: "layout schemaVersion 4（未来/不支持版本）", layout: { schemaVersion: 4, unlockedRegions: [], instances: snapshot.layout.instances }, expected: "LAYOUT_UNSUPPORTED_SCHEMA" },
      { label: "室内实例未知字段", layout: { schemaVersion: 2, instances: snapshot.layout.instances.map((instance) => instance.id === "shelf_daily_main" ? { ...instance, surprise: true } : instance) }, expected: "LAYOUT_UNKNOWN_FIELD" },
      { label: "室内实例缺字段", layout: { schemaVersion: 2, instances: snapshot.layout.instances.map((instance) => { if (instance.id !== "shelf_daily_main") return instance; const { slotId: _slotId, ...rest } = instance; return rest; }) }, expected: "LAYOUT_MISSING_FIELD" },
      { label: "室内实例未知 spaceId", layout: { schemaVersion: 2, instances: snapshot.layout.instances.map((instance) => instance.id === "shelf_daily_main" ? { ...instance, spaceId: "shop_roof" } : instance) }, expected: "LAYOUT_INVALID_SPACE" },
      { label: "重复 id", layout: { schemaVersion: 2, instances: [...snapshot.layout.instances, { ...snapshot.layout.instances[0], id: snapshot.layout.instances[0]!.id }] }, expected: "LAYOUT_DUPLICATE_ID" },
    ];
    for (const variant of variants) {
      const bad = clone(snapshot) as unknown as Record<string, unknown>;
      bad.layout = variant.layout;
      const { diagnostics, sink } = collectDiagnostics();
      const normalized = validateGameSaveSnapshot(clone(bad), PRODUCTION_GAME_CONFIG, undefined, { onLayoutDiagnostic: sink });
      expect(normalized.layout, variant.label).toEqual(defaultLayout);
      expect(diagnostics, variant.label).toHaveLength(1);
      expect(diagnostics[0]!.code, variant.label).toBe("LAYOUT_INVALID_DEFAULT_APPLIED");
      expect(diagnostics[0]!.issues.map((item) => item.code), variant.label).toContain(variant.expected);
      expect(normalized.economy, variant.label).toEqual(snapshot.economy);
      const restored = GameRuntime.restoreFromSave(clone(bad), PRODUCTION_GAME_CONFIG);
      expect(restored.getStoreLayoutDiagnostics().map((item) => item.code), variant.label).toEqual(["LAYOUT_INVALID_DEFAULT_APPLIED"]);
      expect(restored.storeLayout.exportSnapshot(), variant.label).toEqual(defaultLayout);
    }
  });

  it("v5 interior 非法 → 整套默认 + INVALID（exterior 不单独救）；其它 section 数据保留", () => {
    const snapshot = freshSnapshot();
    const bad = clone(snapshot) as unknown as Record<string, unknown>;
    ((bad.layout as { instances: StoreModuleInstance[] }).instances.find((instance) => instance.id === "shelf_daily_main")! as { gridY: number }).gridY = 7; // 压收银台
    const { diagnostics, sink } = collectDiagnostics();
    const normalized = validateGameSaveSnapshot(clone(bad), PRODUCTION_GAME_CONFIG, undefined, { onLayoutDiagnostic: sink });
    expect(normalized.layout).toEqual(defaultLayout); // 整套默认（exterior 也是默认）
    expect(diagnostics).toHaveLength(1);
    expect(diagnostics[0]!.code).toBe("LAYOUT_INVALID_DEFAULT_APPLIED");
    expect(diagnostics[0]!.issues.some((item) => item.code === "LAYOUT_OVERLAPS_FIXED_REGION")).toBe(true);
    expect(normalized.economy).toEqual(snapshot.economy);
    expect(normalized.weather).toEqual(snapshot.weather);

    // interior 目录引用未知 / area 与声明 spaceId 不一致 → 同样整套默认 INVALID。
    for (const mutate of [
      (instances: StoreModuleInstance[]) => { (instances.find((instance) => instance.id === "shelf_daily_main")! as { catalogId: string }).catalogId = "shelf_unknown"; },
      (instances: StoreModuleInstance[]) => { (instances.find((instance) => instance.id === "shelf_daily_main")! as { area: string }).area = "exterior"; },
    ]) {
      const badSpace = clone(snapshot) as unknown as Record<string, unknown>;
      mutate((badSpace.layout as { instances: StoreModuleInstance[] }).instances);
      const diag = collectDiagnostics();
      const result = validateGameSaveSnapshot(clone(badSpace), PRODUCTION_GAME_CONFIG, undefined, { onLayoutDiagnostic: diag.sink });
      expect(result.layout).toEqual(defaultLayout);
      expect(diag.diagnostics[0]!.code).toBe("LAYOUT_INVALID_DEFAULT_APPLIED");
    }
  });

  it("v5 exterior 非法 → 仅回退默认 exterior（自定义 interior 保留）+ INVALID_EXTERIOR；frontage/facade 各类非法都能被识别", () => {
    const snapshot = customInteriorSnapshot(); // interior: shelf_daily gridY=20
    const expectDefaultExterior = (result: GameSaveSnapshot): void => {
      expect(result.layout.instances.filter((instance) => instance.id === "shelf_daily_main")).toMatchObject([{ gridY: 20 }]);
      expect(result.layout.instances.filter((instance) => instance.area === "exterior")).toEqual(defaultExterior);
    };

    const cases: { readonly label: string; readonly mutate: (layout: StoreLayoutSnapshot) => void; readonly expectedCode: string }[] = [
      { label: "前坪压门净空", mutate: (layout) => { const plant = layout.instances.find((instance) => instance.id === "ext_default_plant")!; (plant as { gridX: number }).gridX = 9; (plant as { gridY: number }).gridY = 0; }, expectedCode: "LAYOUT_FRONTAGE_DOOR_CLEARANCE" },
      { label: "前坪越界", mutate: (layout) => { (layout.instances.find((instance) => instance.id === "ext_default_plant") as { gridX: number }).gridX = 23; }, expectedCode: "LAYOUT_FRONTAGE_OUT_OF_BOUNDS" },
      { label: "前坪模块重叠", mutate: (layout) => { const plant = layout.instances.find((instance) => instance.id === "ext_default_plant")!; (plant as { gridX: number }).gridX = 1; (plant as { gridY: number }).gridY = 1; }, expectedCode: "LAYOUT_OVERLAPS_MODULE" },
      { label: "前坪压 facade 槽位/净空", mutate: (layout) => { const plant = layout.instances.find((instance) => instance.id === "ext_default_plant")!; (plant as { gridX: number }).gridX = 10; (plant as { gridY: number }).gridY = 6; }, expectedCode: "LAYOUT_OVERLAPS_FACADE_SLOT" },
      { label: "facade 候选不符", mutate: (layout) => { (layout.instances.find((instance) => instance.id === "facade_signboard") as { catalogId: string }).catalogId = "ext_awning_red"; }, expectedCode: "LAYOUT_FACADE_CATALOG_NOT_ALLOWED" },
      { label: "facade 锚点漂移", mutate: (layout) => { (layout.instances.find((instance) => instance.id === "facade_signboard") as { gridX: number }).gridX = 41; }, expectedCode: "LAYOUT_FACADE_SLOT_MISMATCH" },
      { label: "facade 被旋转", mutate: (layout) => { (layout.instances.find((instance) => instance.id === "facade_signboard") as { rotation: number }).rotation = 90; }, expectedCode: "LAYOUT_FACADE_SLOT_IMMOVABLE" },
      { label: "facade 同槽重复", mutate: (layout) => { (layout.instances as StoreModuleInstance[]).push({ ...layout.instances.find((instance) => instance.id === "facade_signboard")!, id: "facade_signboard_dup", catalogId: "ext_sign_lightbox" }); }, expectedCode: "LAYOUT_DUPLICATE_FACADE_SLOT" },
      { label: "前坪模块塞室内目录", mutate: (layout) => { (layout.instances.find((instance) => instance.id === "ext_default_plant") as { catalogId: string }).catalogId = "deco_plant"; }, expectedCode: "LAYOUT_SPACE_CATALOG_MISMATCH" },
    ];
    for (const testCase of cases) {
      const bad = clone(snapshot) as unknown as Record<string, unknown>;
      testCase.mutate(bad.layout as StoreLayoutSnapshot);
      const { diagnostics, sink } = collectDiagnostics();
      const normalized = validateGameSaveSnapshot(clone(bad), PRODUCTION_GAME_CONFIG, undefined, { onLayoutDiagnostic: sink });
      expect(diagnostics, testCase.label).toHaveLength(1);
      expect(diagnostics[0]!.code, testCase.label).toBe("LAYOUT_INVALID_EXTERIOR_DEFAULT_APPLIED");
      expect(diagnostics[0]!.issues.map((item) => item.code), testCase.label).toContain(testCase.expectedCode);
      expectDefaultExterior(normalized);
      expect(normalized.economy, testCase.label).toEqual(snapshot.economy);
      expect(normalized.customerSimulation, testCase.label).toEqual(snapshot.customerSimulation);
      expect(normalized.weather, testCase.label).toEqual(snapshot.weather);
      expect(normalized.schemaVersion, testCase.label).toBe(6);

      const restored = GameRuntime.restoreFromSave(clone(bad), PRODUCTION_GAME_CONFIG);
      expect(restored.storeLayout.exportSnapshot(), testCase.label).toEqual(normalized.layout);
      expect(restored.getStoreLayoutDiagnostics().map((item) => item.code), testCase.label).toEqual(["LAYOUT_INVALID_EXTERIOR_DEFAULT_APPLIED"]);
      expect(restored.getStoreLayoutDiagnostics()[0]!.issues.length, testCase.label).toBeGreaterThan(0);
      expect(restored.storeLayout.getInstance("shelf_daily_main"), testCase.label).toMatchObject({ gridY: 20 });
    }
  });

  it("v5 exterior 缺失（没有任何 exterior 实例）→ 仅补默认 exterior（interior 保留）+ MISSING_EXTERIOR；frontage 可清空、facade 单槽可置空仍合法", () => {
    const snapshot = customInteriorSnapshot();
    const missingExterior = clone(snapshot) as unknown as Record<string, unknown>;
    (missingExterior.layout as { instances: StoreModuleInstance[] }).instances = (missingExterior.layout as { instances: StoreModuleInstance[] }).instances.filter((instance) => instance.area === "interior");
    const { diagnostics, sink } = collectDiagnostics();
    const normalized = validateGameSaveSnapshot(clone(missingExterior), PRODUCTION_GAME_CONFIG, undefined, { onLayoutDiagnostic: sink });
    expect(diagnostics).toHaveLength(1);
    expect(diagnostics[0]!.code).toBe("LAYOUT_MISSING_EXTERIOR_DEFAULT_APPLIED");
    expect(diagnostics[0]!.issues).toEqual([]);
    expect(normalized.layout.instances.filter((instance) => instance.area === "exterior")).toEqual(defaultExterior);
    expect(normalized.layout.instances.find((instance) => instance.id === "shelf_daily_main")).toMatchObject({ gridY: 20 });
    const restored = GameRuntime.restoreFromSave(clone(missingExterior), PRODUCTION_GAME_CONFIG);
    expect(restored.getStoreLayoutDiagnostics().map((item) => item.code)).toEqual(["LAYOUT_MISSING_EXTERIOR_DEFAULT_APPLIED"]);
    expect(restored.storeLayout.getInstance("shelf_daily_main")).toMatchObject({ gridY: 20 });
    expect(restored.storeLayout.exportSnapshot().instances.filter((instance) => instance.area === "exterior")).toEqual(defaultExterior);

    // 合法边界：清空全部 frontage 但保留 6 facade → 合法，不回退。
    const noFrontage = clone(snapshot);
    (noFrontage as unknown as { layout: StoreLayoutSnapshot }).layout = {
      schemaVersion: 3,
      unlockedRegions: snapshot.layout.unlockedRegions,
      instances: snapshot.layout.instances.filter((instance) => instance.spaceId !== "shop_frontage"),
    };
    const noFrontageDiag = collectDiagnostics();
    const noFrontageResult = validateGameSaveSnapshot(clone(noFrontage), PRODUCTION_GAME_CONFIG, undefined, { onLayoutDiagnostic: noFrontageDiag.sink });
    expect(noFrontageDiag.diagnostics).toEqual([]);
    expect(noFrontageResult.layout.instances.filter((instance) => instance.spaceId === "shop_frontage")).toEqual([]);
    expect(noFrontageResult.layout.instances.filter((instance) => instance.spaceId === "shop_facade")).toHaveLength(6);

    // 合法边界：door_mat 置空（其余 facade + frontage 仍在）→ 合法。
    const noMat = clone(snapshot);
    (noMat as unknown as { layout: StoreLayoutSnapshot }).layout = {
      schemaVersion: 3,
      unlockedRegions: snapshot.layout.unlockedRegions,
      instances: snapshot.layout.instances.filter((instance) => instance.id !== "facade_door_mat"),
    };
    const noMatDiag = collectDiagnostics();
    const noMatResult = validateGameSaveSnapshot(clone(noMat), PRODUCTION_GAME_CONFIG, undefined, { onLayoutDiagnostic: noMatDiag.sink });
    expect(noMatDiag.diagnostics).toEqual([]);
    expect(noMatResult.layout.instances.some((instance) => instance.slotId === "door_mat")).toBe(false);

    // 非法边界：清空全部 frontage 且 facade 只剩一个槽位并把它置空 → 缺 exterior 回退。
    const onlySign = clone(snapshot);
    (onlySign as unknown as { layout: StoreLayoutSnapshot }).layout = {
      schemaVersion: 3,
      unlockedRegions: snapshot.layout.unlockedRegions,
      instances: snapshot.layout.instances.filter((instance) => instance.spaceId === "shop_floor" || instance.id === "facade_signboard"),
    };
    const clearedSign = clone(onlySign) as unknown as Record<string, unknown>;
    (clearedSign.layout as { instances: StoreModuleInstance[] }).instances = (clearedSign.layout as { instances: StoreModuleInstance[] }).instances.filter((instance) => instance.area === "interior");
    const emptyDiag = collectDiagnostics();
    const emptyResult = validateGameSaveSnapshot(clone(clearedSign), PRODUCTION_GAME_CONFIG, undefined, { onLayoutDiagnostic: emptyDiag.sink });
    expect(emptyDiag.diagnostics[0]!.code).toBe("LAYOUT_MISSING_EXTERIOR_DEFAULT_APPLIED");
    expect(emptyResult.layout.instances.filter((instance) => instance.area === "exterior")).toEqual(defaultExterior);
  });

  it("v4/v5 合法但实例顺序非规范 → 按 id 排序规范化（无诊断）；自定义布局（interior+exterior）完整往返", () => {
    const snapshot = freshSnapshot();
    const unsorted = clone(snapshot) as unknown as Record<string, unknown>;
    (unsorted.layout as { instances: unknown[] }).instances.reverse();
    const unsortedDiag = collectDiagnostics();
    const normalized = validateGameSaveSnapshot(clone(unsorted), PRODUCTION_GAME_CONFIG, undefined, { onLayoutDiagnostic: unsortedDiag.sink });
    expect(unsortedDiag.diagnostics).toEqual([]);
    expect(normalized.layout).toEqual(snapshot.layout);

    // 自定义正式布局：interior move + exterior facade/frontage 修改。
    const runtime = newRuntime();
    runtime.storeLayout.startDraft();
    expect(runtime.storeLayout.moveDraftModule("shelf_daily_main", 30, 20).ok).toBe(true);
    expect(runtime.storeLayout.setFacadeSlot("signboard", "ext_sign_lightbox").ok).toBe(true);
    expect(runtime.storeLayout.setFacadeSlot("awning", "ext_awning_cream").ok).toBe(true);
    expect(runtime.storeLayout.setFacadeSlot("door_mat", null).ok).toBe(true);
    expect(runtime.storeLayout.addFrontageModule("ext_pot_flower", 5, 0).ok).toBe(true);
    expect(runtime.storeLayout.moveDraftModule("ext_default_plant", 3, 3).ok).toBe(true);
    const commit = runtime.storeLayout.commitDraft();
    expect(commit.ok).toBe(true);
    if (!commit.ok) throw new Error("commit failed");
    const custom = runtime.exportSaveSnapshot({ savedAt: SAVED_AT, saveId: "layout-v5-custom", uiSequences: EMPTY_UI_SEQUENCES });
    expect(custom.layout).toEqual(commit.snapshot);
    expect(custom.layout).not.toEqual(defaultLayout);
    expect(custom.layout.instances).toHaveLength(12); // 默认 12 - door_mat + ext_pot_flower_1

    const customDiag = collectDiagnostics();
    const validated = validateGameSaveSnapshot(clone(custom), PRODUCTION_GAME_CONFIG, undefined, { onLayoutDiagnostic: customDiag.sink });
    expect(customDiag.diagnostics).toEqual([]);
    expect(validated).toEqual(custom);
    expect(validated.layout).toEqual(custom.layout);
    const restored = GameRuntime.restoreFromSave(clone(custom), PRODUCTION_GAME_CONFIG);
    expect(restored.storeLayout.exportSnapshot()).toEqual(custom.layout);
    expect(restored.getStoreLayoutDiagnostics()).toEqual([]);
    expect(restored.storeLayout.getInstance("facade_signboard")).toMatchObject({ catalogId: "ext_sign_lightbox", slotId: "signboard" });
    expect(restored.storeLayout.getInstance("facade_awning")).toMatchObject({ catalogId: "ext_awning_cream" });
    expect(restored.storeLayout.getInstance("facade_door_mat")).toBeNull();
    expect(restored.storeLayout.getInstance("ext_pot_flower_1")).toMatchObject({ spaceId: "shop_frontage", gridX: 5, gridY: 0 });
    expect(restored.storeLayout.getInstance("ext_default_plant")).toMatchObject({ gridX: 3, gridY: 3 });
    expect(restored.storeLayout.getInstance("shelf_daily_main")).toMatchObject({ gridY: 20 });
    const reExported = restored.exportSaveSnapshot({ savedAt: SAVED_AT, saveId: "layout-v5-custom", uiSequences: EMPTY_UI_SEQUENCES });
    expect(reExported).toEqual(custom);
    // 视图读回自定义选择。
    const view = restored.storeLayout.getExteriorDraftView();
    expect(view.facadeSlots.find((slot) => slot.id === "signboard")!.selectedCatalogId).toBe("ext_sign_lightbox");
    expect(view.facadeSlots.find((slot) => slot.id === "door_mat")!.selectedCatalogId).toBeNull();
    expect(view.frontage.modules.map((item) => item.id)).toEqual(["ext_default_bench", "ext_default_bike", "ext_default_plant", "ext_pot_flower_1"]);
  });

  it("草稿与 preview 永不入存档：startDraft/setFacadeSlot/addFrontage/preview 后 export 仍为正式布局；cancel/commit 语义", () => {
    const runtime = newRuntime();
    const before = freshSnapshot(runtime, "layout-draft-check");
    runtime.storeLayout.startDraft();
    expect(runtime.storeLayout.setFacadeSlot("signboard", "ext_sign_cloth").ok).toBe(true);
    expect(runtime.storeLayout.addFrontageModule("ext_pot_flower", 5, 0).ok).toBe(true);
    expect(runtime.storeLayout.moveDraftModule("ext_default_plant", 3, 3).ok).toBe(true);
    expect(runtime.storeLayout.isDraftDirty()).toBe(true);
    // 非法 preview 也不进存档；但 renderable 含候选。
    expect(runtime.storeLayout.previewMoveDraftModule("shelf_daily_main", 30, 7).ok).toBe(false);
    expect(freshSnapshot(runtime, "layout-draft-check")).toEqual(before);
    expect(runtime.getStoreLayoutSnapshot()).toEqual(defaultLayout);
    expect(JSON.stringify(before)).not.toContain("undoStack");
    expect(JSON.stringify(before)).not.toContain("ext_pot_flower_1");
    expect(runtime.storeLayout.getRenderableSnapshot().instances.find((instance) => instance.id === "shelf_daily_main")).toMatchObject({ gridY: 7 });
    expect(runtime.storeLayout.getRenderableIssues().length).toBeGreaterThan(0);

    runtime.storeLayout.cancelDraft();
    expect(runtime.storeLayout.getDraft()).toBeNull();
    expect(freshSnapshot(runtime, "layout-draft-check")).toEqual(before);
    expect(runtime.storeLayout.getRenderableSnapshot()).toEqual(defaultLayout);
    expect(runtime.storeLayout.getRenderableIssues()).toEqual([]);

    runtime.storeLayout.startDraft();
    expect(runtime.storeLayout.setFacadeSlot("signboard", "ext_sign_lightbox").ok).toBe(true);
    expect(runtime.storeLayout.addFrontageModule("ext_pot_flower", 5, 0).ok).toBe(true);
    expect(runtime.storeLayout.commitDraft().ok).toBe(true);
    const after = freshSnapshot(runtime, "layout-draft-check");
    expect(after.layout).not.toEqual(defaultLayout);
    expect(after.layout.instances.find((instance) => instance.id === "facade_signboard")).toMatchObject({ catalogId: "ext_sign_lightbox" });
    expect(after.layout.instances.find((instance) => instance.id === "ext_pot_flower_1")).toBeDefined();
    expect(validateGameSaveSnapshot(clone(after), PRODUCTION_GAME_CONFIG)).toEqual(after);
    const nextDraft = runtime.storeLayout.startDraft();
    expect(nextDraft.working).toEqual(after.layout);
    expect(nextDraft.undoStack).toEqual([]);
    expect(nextDraft.revision).toBe(0);
    runtime.storeLayout.cancelDraft();
  });

  it("非法 layout 之外仍有非法 section 时仍严格拒绝（布局回退不掩盖其它存档损坏）", () => {
    const snapshot = freshSnapshot();
    const bad = clone(snapshot) as unknown as Record<string, unknown>;
    ((bad.layout as { instances: StoreModuleInstance[] }).instances.find((instance) => instance.id === "ext_default_plant")! as { gridX: number }).gridX = 9; // 压净空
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

describe("TASK-012D SaveSlotStore：读档结果暴露布局迁移/分区回退诊断", () => {
  function storeWith(snapshot: unknown): { store: SaveSlotStore; storage: MemorySaveStorage } {
    const storage = new MemorySaveStorage();
    const store = new SaveSlotStore(storage, PRODUCTION_GAME_CONFIG);
    store.save(snapshot);
    return { store, storage };
  }

  it("合法 v5 存档 → layoutDiagnostics=[]；自定义 v5 布局原样保留", () => {
    const snapshot = freshSnapshot();
    const { store } = storeWith(snapshot);
    const loaded = store.load();
    expect(loaded.snapshot).toEqual(snapshot);
    expect(loaded.layoutDiagnostics).toEqual([]);
    expect(loaded.snapshot.layout).toEqual(defaultLayout);

    const custom = customInteriorSnapshot("layout-slot-custom");
    const { store: customStore } = storeWith(custom);
    const loadedCustom = customStore.load();
    expect(loadedCustom.layoutDiagnostics).toEqual([]);
    expect(loadedCustom.snapshot.layout).toEqual(custom.layout);
    expect(loadedCustom.snapshot.layout.instances.find((instance) => instance.id === "shelf_daily_main")).toMatchObject({ gridY: 20 });
  });

  it("槽位里是 v4 旧档 → 保留 interior + 默认 exterior + layoutDiagnostics=[LAYOUT_MIGRATED_DEFAULT_APPLIED, LAYOUT_V2_TO_V3_MIGRATED]", () => {
    const internal = customInteriorSnapshot();
    const v4 = toV4Snapshot(internal);
    const storage = new MemorySaveStorage();
    const store = new SaveSlotStore(storage, PRODUCTION_GAME_CONFIG);
    storage.values.set(store.mainKey, JSON.stringify(v4));
    const loaded = store.load();
    expect(loaded.snapshot.schemaVersion).toBe(6);
    expect(loaded.snapshot.layout.schemaVersion).toBe(3);
    expect(loaded.snapshot.layout.unlockedRegions).toEqual(["north_bay"]);
    expect(loaded.snapshot.layout.instances.find((instance) => instance.id === "shelf_daily_main")).toMatchObject({ gridY: 20, area: "interior" });
    expect(loaded.snapshot.layout.instances.filter((instance) => instance.area === "exterior")).toEqual(defaultExterior);
    expect(loaded.snapshot.economy).toEqual(internal.economy);
    expect(loaded.layoutDiagnostics.map((item) => item.code)).toEqual(["LAYOUT_MIGRATED_DEFAULT_APPLIED", "LAYOUT_V2_TO_V3_MIGRATED"]);
    expect(loaded.layoutDiagnostics[0]!.issues).toEqual([]);
    const tryLoaded = store.tryLoad();
    expect(tryLoaded.ok).toBe(true);
    if (tryLoaded.ok) expect(tryLoaded.layoutDiagnostics.map((item) => item.code)).toEqual(["LAYOUT_MIGRATED_DEFAULT_APPLIED", "LAYOUT_V2_TO_V3_MIGRATED"]);
    // 读出的 snapshot 交给 runtime：已是合法 v5 → 无额外诊断；布局是迁移后的自定义布局。
    const restored = GameRuntime.restoreFromSave(loaded.snapshot, PRODUCTION_GAME_CONFIG);
    expect(restored.storeLayout.exportSnapshot()).toEqual(loaded.snapshot.layout);
    expect(restored.getStoreLayoutDiagnostics()).toEqual([]);
  });

  it("槽位里是 v5 分区问题：缺 exterior → MISSING_EXTERIOR；非法 exterior → INVALID_EXTERIOR（issues 带码）；interior 保留", () => {
    const snapshot = customInteriorSnapshot();

    const noExterior = clone(snapshot) as unknown as Record<string, unknown>;
    (noExterior.layout as { instances: StoreModuleInstance[] }).instances = (noExterior.layout as { instances: StoreModuleInstance[] }).instances.filter((instance) => instance.area === "interior");
    const storageA = new MemorySaveStorage();
    const storeA = new SaveSlotStore(storageA, PRODUCTION_GAME_CONFIG);
    storageA.values.set(storeA.mainKey, JSON.stringify(noExterior));
    const loadedMissing = storeA.load();
    expect(loadedMissing.snapshot.layout.instances.filter((instance) => instance.area === "exterior")).toEqual(defaultExterior);
    expect(loadedMissing.snapshot.layout.instances.find((instance) => instance.id === "shelf_daily_main")).toMatchObject({ gridY: 20 });
    expect(loadedMissing.snapshot.economy).toEqual(snapshot.economy);
    expect(loadedMissing.layoutDiagnostics.map((item) => item.code)).toEqual(["LAYOUT_MISSING_EXTERIOR_DEFAULT_APPLIED"]);

    const invalid = clone(snapshot) as unknown as Record<string, unknown>;
    const plant = (invalid.layout as { instances: StoreModuleInstance[] }).instances.find((instance) => instance.id === "ext_default_plant")!;
    (plant as { gridX: number }).gridX = 9;
    (plant as { gridY: number }).gridY = 0;
    const storageB = new MemorySaveStorage();
    const storeB = new SaveSlotStore(storageB, PRODUCTION_GAME_CONFIG);
    storageB.values.set(storeB.mainKey, JSON.stringify(invalid));
    const loadedInvalid = storeB.load();
    expect(loadedInvalid.snapshot.layout.instances.filter((instance) => instance.area === "exterior")).toEqual(defaultExterior);
    expect(loadedInvalid.snapshot.layout.instances.find((instance) => instance.id === "shelf_daily_main")).toMatchObject({ gridY: 20 });
    expect(loadedInvalid.snapshot.economy).toEqual(snapshot.economy);
    expect(loadedInvalid.layoutDiagnostics.map((item) => item.code)).toEqual(["LAYOUT_INVALID_EXTERIOR_DEFAULT_APPLIED"]);
    expect(loadedInvalid.layoutDiagnostics[0]!.issues.some((item) => item.code === "LAYOUT_FRONTAGE_DOOR_CLEARANCE")).toBe(true);
  });

  it("主档不可读回退备份时保留备份槽诊断；save() 遇到非法 exterior 会规范化（interior 保留）后写入", () => {
    const snapshot = customInteriorSnapshot();
    const v4 = toV4Snapshot(snapshot);
    const storage = new MemorySaveStorage();
    const store = new SaveSlotStore(storage, PRODUCTION_GAME_CONFIG);
    storage.values.set(store.mainKey, "{not-json");
    storage.values.set(store.backupKey, JSON.stringify(v4));
    const loaded = store.load();
    expect(loaded.source).toBe("backup");
    expect(loaded.layoutDiagnostics.map((item) => item.code)).toEqual(["LAYOUT_MIGRATED_DEFAULT_APPLIED", "LAYOUT_V2_TO_V3_MIGRATED"]);
    expect(loaded.snapshot.layout.instances.find((instance) => instance.id === "shelf_daily_main")).toMatchObject({ gridY: 20 });
    expect(loaded.snapshot.layout.instances.filter((instance) => instance.area === "exterior")).toEqual(defaultExterior);

    // save() 校验新快照：非法 exterior → 规范化为默认 exterior（interior 自定义保留）后写入。
    const invalid = clone(snapshot) as unknown as Record<string, unknown>;
    ((invalid.layout as { instances: StoreModuleInstance[] }).instances.find((instance) => instance.id === "ext_default_plant")! as { gridX: number }).gridX = 9;
    ((invalid.layout as { instances: StoreModuleInstance[] }).instances.find((instance) => instance.id === "ext_default_plant")! as { gridY: number }).gridY = 0;
    const freshStorage = new MemorySaveStorage();
    const freshStore = new SaveSlotStore(freshStorage, PRODUCTION_GAME_CONFIG);
    expect(() => freshStore.save(invalid)).not.toThrow();
    const saved = freshStore.load();
    expect(saved.layoutDiagnostics).toEqual([]);
    expect(saved.snapshot.layout.instances.filter((instance) => instance.area === "exterior")).toEqual(defaultExterior);
    expect(saved.snapshot.layout.instances.find((instance) => instance.id === "shelf_daily_main")).toMatchObject({ gridY: 20 });
    expect(saved.snapshot.economy).toEqual(snapshot.economy);
    expect(saved.snapshot.schemaVersion).toBe(6);
    const restored = GameRuntime.restoreFromSave(saved.snapshot, PRODUCTION_GAME_CONFIG);
    expect(restored.storeLayout.exportSnapshot()).toEqual(saved.snapshot.layout);
  });
});

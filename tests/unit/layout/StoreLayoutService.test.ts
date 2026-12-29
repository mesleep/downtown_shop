import { describe, expect, it } from "vitest";
import {
  resolveStoreLayoutSectionForSave,
  StoreLayoutService,
  StoreLayoutValidationError,
} from "../../../assets/scripts/application/layout/StoreLayoutService";
import { canonicalizeStoreLayoutSnapshot } from "../../../assets/scripts/domain/layout/StoreLayoutRules";
import type {
  StoreLayoutSnapshot,
  StoreModuleInstance,
  StoreModuleRotation,
} from "../../../assets/scripts/domain/layout/StoreLayoutTypes";
import { PRODUCTION_GAME_CONFIG } from "../../fixtures/config/ProductionConfigFixture";

const definition = PRODUCTION_GAME_CONFIG.getStoreLayout();
const defaultSnapshot: StoreLayoutSnapshot = definition.defaultLayout;
const defaultInterior = defaultSnapshot.instances.filter((instance) => instance.spaceId === "shop_floor");
const defaultExterior = defaultSnapshot.instances.filter((instance) => instance.area === "exterior");
const defaultFacade = defaultExterior.filter((instance) => instance.spaceId === "shop_facade");
const defaultFrontage = defaultExterior.filter((instance) => instance.spaceId === "shop_frontage");

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function entryOf(catalogId: string) {
  const entry = definition.modules.find((candidate) => candidate.id === catalogId);
  if (entry === undefined) throw new Error(`missing catalog ${catalogId}`);
  return entry;
}

function instance(
  catalogId: string,
  id: string,
  gridX: number,
  gridY: number,
  rotation: StoreModuleRotation = 0,
): StoreModuleInstance {
  const entry = entryOf(catalogId);
  return { id, catalogId, kind: entry.kind, area: entry.area, spaceId: entry.spaceId, slotId: null, gridX, gridY, rotation, level: 1 };
}

function lamp(id: string, gridX = 35, gridY = 6): StoreModuleInstance {
  return instance("deco_warm_lamp", id, gridX, gridY);
}

function snapshotOf(...instances: StoreModuleInstance[]): StoreLayoutSnapshot {
  return { schemaVersion: 3, unlockedRegions: definition.extensions.map((extension) => extension.id), instances };
}

describe("TASK-011A/012D StoreLayoutService：只读查询 / 恢复 / 分区回退诊断", () => {
  it("createNew：新局布局 = 默认布局（interior+exterior）；只读查询覆盖各空间 footprint / 世界矩形 / 交互点 / 命中 / 目录", () => {
    const service = StoreLayoutService.createNew(definition);
    expect(service.exportSnapshot()).toEqual(defaultSnapshot);
    expect(service.exportSnapshot().schemaVersion).toBe(3);
    expect(service.getSnapshot()).toEqual(defaultSnapshot);
    expect(service.getDiagnostics()).toEqual([]);
    expect(service.getDefinition()).toBe(definition);
    expect(service.getInstances().map((item) => item.id)).toEqual(defaultSnapshot.instances.map((item) => item.id));

    // interior 查询沿用 011A。
    expect(service.getInstance("shelf_daily_main")).toMatchObject({ gridX: 30, gridY: 26, rotation: 0, level: 1, area: "interior", spaceId: "shop_floor", slotId: null });
    expect(service.getInstance("missing")).toBeNull();
    expect(service.getCatalogEntry("shelf_daily")?.shelfContainerId).toBe("shop_shelf_daily");
    expect(service.getCatalogEntry("ext_sign_warm")?.spriteAssetId).toBe("shop_sign_warm");
    expect(service.getCatalogEntry("missing")).toBeNull();
    expect(service.getFootprintCells("shelf_daily_main")).toEqual({ cellsX: 14, cellsY: 4 });
    expect(service.getFootprintCells("facade_signboard")).toEqual({ cellsX: 8, cellsY: 2 });
    expect(service.getFootprintCells("ext_default_plant")).toEqual({ cellsX: 2, cellsY: 3 });
    expect(service.getFootprintCells("missing")).toBeNull();
    expect(service.getWorldRect("shelf_daily_main")).toEqual({ x: 480, y: 416, width: 224, height: 64 });
    expect(service.getWorldRect("facade_signboard")).toEqual({ x: 640, y: 1024, width: 128, height: 32 });
    expect(service.getWorldRect("ext_default_plant")).toEqual({ x: 528, y: 816, width: 32, height: 48 });
    expect(service.getWorldRect("ext_default_bench")).toEqual({ x: 528, y: 768, width: 64, height: 32 });
    expect(service.getWorldRect("ext_default_bike")).toEqual({ x: 832, y: 800, width: 64, height: 48 });
    expect(service.getWorldRect("missing")).toBeNull();
    expect(service.getInteractionPoint("shelf_snacks_main")).toEqual({ x: 248, y: 390, radius: 70 });
    expect(service.getInteractionPoint("facade_signboard")).toBeNull();
    expect(service.getInteractionPoint("ext_default_plant")).toBeNull();
    expect(service.getWorldRect("facade_window_right")).toEqual({ x: 784, y: 936, width: 64, height: 64 });

    expect(service.getModulesAtWorldPoint(600, 430).map((item) => item.id)).toEqual(["shelf_daily_main"]);
    expect(service.getModulesAtWorldPoint(540, 830).map((item) => item.id)).toEqual(["ext_default_plant"]);
    expect(service.getModulesAtWorldPoint(700, 1040).map((item) => item.id)).toEqual(["facade_signboard"]);
    expect(service.getModulesAtWorldPoint(0, 0)).toEqual([]);

    // 店外目录 API。
    expect(service.getFacadeSlotDefinitions().map((slot) => slot.id)).toEqual(["signboard", "awning", "doorlamp", "window_left", "window_right", "door_mat"]);
    expect(service.getFrontageCatalog().map((entry) => entry.id)).toEqual(["ext_pot_plant", "ext_pot_flower", "ext_bench", "ext_bike", "ext_menu_board", "ext_drink_barrel"]);
    const exteriorCatalog = service.getExteriorCatalog();
    expect(exteriorCatalog.facadeSlots).toHaveLength(6);
    expect(exteriorCatalog.frontage).toHaveLength(6);
    expect(exteriorCatalog.modules).toHaveLength(16); // 6 frontage + 10 facade
    expect(exteriorCatalog.definition.storefront).toEqual({ x: 544, y: 896, width: 320, height: 192 });
  });

  it("getExteriorDraftView（无草稿）：facade 槽位候选/当前选择 + 前坪目录/模块 + 几何均齐全", () => {
    const service = StoreLayoutService.createNew(definition);
    const view = service.getExteriorDraftView();
    expect(view.draftActive).toBe(false);
    expect(view.dirty).toBe(false);
    expect(view.revision).toBe(0);
    expect(view.previewActive).toBe(false);
    expect(view.issues).toEqual([]);
    expect(view.snapshot).toEqual(defaultSnapshot);
    expect(view.world).toEqual({ width: 2048, height: 1536 });
    expect(view.storefront).toEqual({ x: 544, y: 896, width: 320, height: 192 });
    expect(view.facadeSlots).toHaveLength(6);

    const sign = view.facadeSlots.find((slot) => slot.id === "signboard")!;
    expect(sign).toMatchObject({
      displayName: "招牌", rect: { x: 640, y: 1024, width: 128, height: 32 }, gridX: 40, gridY: 64,
      defaultCatalogId: "ext_sign_warm", selectedCatalogId: "ext_sign_warm", selectedInstanceId: "facade_signboard", selectedSpriteAssetId: "shop_sign_warm",
    });
    expect(sign.candidates.map((candidate) => candidate.catalogId)).toEqual(["ext_sign_warm", "ext_sign_lightbox", "ext_sign_cloth"]);
    expect(sign.candidates.map((candidate) => candidate.spriteAssetId)).toEqual(["shop_sign_warm", "shop_sign_lightbox", "shop_sign_cloth"]);
    expect(sign.candidates.every((candidate) => candidate.allowed)).toBe(true);
    expect(sign.candidates.filter((candidate) => candidate.selected).map((candidate) => candidate.catalogId)).toEqual(["ext_sign_warm"]);
    for (const slot of view.facadeSlots) {
      expect(slot.selectedCatalogId).toBe(slot.defaultCatalogId);
      expect(slot.candidates.some((candidate) => candidate.selected)).toBe(true);
      expect(slot.allowedCatalogIds.length).toBeGreaterThan(0);
    }

    expect(view.frontage.origin).toEqual({ x: 512, y: 768 });
    expect(view.frontage.rect).toEqual({ x: 512, y: 768, width: 384, height: 128 });
    expect(view.frontage.gridWidth).toBe(24);
    expect(view.frontage.gridHeight).toBe(8);
    expect(view.frontage.doorClearance).toEqual({ x: 656, y: 768, width: 96, height: 128 });
    expect(view.frontage.doorApproach).toEqual({ x: 704, y: 880 });
    expect(view.frontage.catalog.map((entry) => entry.id)).toEqual(["ext_pot_plant", "ext_pot_flower", "ext_bench", "ext_bike", "ext_menu_board", "ext_drink_barrel"]);
    expect(view.frontage.modules.map((item) => item.id)).toEqual(["ext_default_bench", "ext_default_bike", "ext_default_plant"]);
    expect(view.frontage.modules.every((item) => item.spaceId === "shop_frontage")).toBe(true);
  });

  it("exportSnapshot/getSnapshot 返回独立副本：外部修改不污染服务；草稿/preview 永不进入 exportSnapshot", () => {
    const service = StoreLayoutService.createNew(definition);
    const exported = service.exportSnapshot();
    (exported.instances as unknown as StoreModuleInstance[]).push(lamp("snuck_in"));
    (exported.instances[0] as unknown as { gridX: number }).gridX = 0;
    expect(service.exportSnapshot()).toEqual(defaultSnapshot);
    expect(service.getInstance("shelf_daily_main")).toMatchObject({ gridX: 30 });

    service.startDraft();
    expect(service.addDraftModule(lamp("deco_warm_lamp_1")).ok).toBe(true);
    expect(service.exportSnapshot()).toEqual(defaultSnapshot); // 草稿未提交
    expect(service.addFrontageModule("ext_pot_flower", 5, 0).ok).toBe(true);
    expect(service.exportSnapshot()).toEqual(defaultSnapshot);
    service.previewMoveDraftModule("shelf_daily_main", 30, 7);
    expect(service.exportSnapshot()).toEqual(defaultSnapshot); // preview 也不进存档
    expect(service.getRenderableSnapshot()).not.toEqual(defaultSnapshot);
  });

  it("restore：合法 v2 快照（含自定义 interior+exterior）严格恢复并规范化；非法快照抛 StoreLayoutValidationError", () => {
    const custom = clone(defaultSnapshot);
    (custom.instances.find((item) => item.id === "shelf_daily_main") as { gridY: number }).gridY = 20;
    const sign = custom.instances.find((item) => item.id === "facade_signboard")!;
    (sign as { catalogId: string }).catalogId = "ext_sign_lightbox";
    const restored = StoreLayoutService.restore(custom, definition);
    expect(restored.exportSnapshot()).toEqual(custom);
    expect(restored.getDiagnostics()).toEqual([]);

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

  it("restoreOrFallback / resolveStoreLayoutSectionForSave：缺失→默认+诊断；exterior 非法/缺失只回退 exterior（interior 保留）；interior/结构非法→整套默认", () => {
    // 缺失 → 整套默认 + MISSING。
    const missing = StoreLayoutService.restoreOrFallback(undefined, definition);
    expect(missing.service.exportSnapshot()).toEqual(defaultSnapshot);
    expect(missing.diagnostics.map((diagnostic) => diagnostic.code)).toEqual(["LAYOUT_MISSING_DEFAULT_APPLIED"]);
    expect(missing.service.getDiagnostics()).toEqual(missing.diagnostics);

    // 合法自定义 → 原样（按 id 规范排序）。
    const custom: StoreLayoutSnapshot = {
      schemaVersion: 3,
      unlockedRegions: [],
      instances: [
        ...defaultInterior,
        ...defaultFacade.map((item) => item.id === "facade_signboard" ? { ...item, catalogId: "ext_sign_lightbox" } : item),
        ...defaultFrontage.filter((item) => item.id !== "ext_default_bike"),
      ].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)),
    };
    const valid = StoreLayoutService.restoreOrFallback(clone(custom), definition);
    expect(valid.diagnostics).toEqual([]);
    expect(valid.service.exportSnapshot()).toEqual(custom);

    // interior 合法 + exterior 非法（前坪模块压门净空）→ 只回退默认 exterior，interior 自定义保留。
    const movedInterior = clone(defaultSnapshot);
    (movedInterior.instances.find((item) => item.id === "shelf_daily_main") as { gridY: number }).gridY = 20;
    const badExterior = clone(movedInterior);
    const plant = badExterior.instances.find((item) => item.id === "ext_default_plant")!;
    (plant as { gridX: number }).gridX = 9;
    (plant as { gridY: number }).gridY = 0;
    const exteriorInvalid = StoreLayoutService.restoreOrFallback(clone(badExterior), definition);
    expect(exteriorInvalid.diagnostics).toHaveLength(1);
    expect(exteriorInvalid.diagnostics[0]!.code).toBe("LAYOUT_INVALID_EXTERIOR_DEFAULT_APPLIED");
    expect(exteriorInvalid.diagnostics[0]!.issues.some((item) => item.code === "LAYOUT_FRONTAGE_DOOR_CLEARANCE")).toBe(true);
    const afterExteriorInvalid = exteriorInvalid.service.exportSnapshot();
    expect(afterExteriorInvalid.instances.find((item) => item.id === "shelf_daily_main")).toMatchObject({ gridY: 20 }); // interior 保留
    expect(afterExteriorInvalid.instances.filter((item) => item.area === "exterior")).toEqual(defaultExterior); // exterior 回退默认

    // interior 合法 + exterior 缺失（没有任何 exterior 实例）→ 只补默认 exterior，interior 保留。
    const noExterior = snapshotOf(...movedInterior.instances.filter((item) => item.spaceId === "shop_floor"));
    const exteriorMissing = StoreLayoutService.restoreOrFallback(noExterior, definition);
    expect(exteriorMissing.diagnostics.map((diagnostic) => diagnostic.code)).toEqual(["LAYOUT_MISSING_EXTERIOR_DEFAULT_APPLIED"]);
    expect(exteriorMissing.diagnostics[0]!.issues).toEqual([]);
    expect(exteriorMissing.service.exportSnapshot().instances.filter((item) => item.spaceId === "shop_floor")).toEqual(
      movedInterior.instances.filter((item) => item.spaceId === "shop_floor"),
    );
    expect(exteriorMissing.service.exportSnapshot().instances.filter((item) => item.area === "exterior")).toEqual(defaultExterior);

    // interior 非法（压收银台）→ 整套默认 + INVALID（含 issues）。
    const badInterior = clone(defaultSnapshot);
    (badInterior.instances.find((item) => item.id === "shelf_daily_main") as { gridY: number }).gridY = 7;
    const interiorInvalid = StoreLayoutService.restoreOrFallback(badInterior, definition);
    expect(interiorInvalid.diagnostics.map((diagnostic) => diagnostic.code)).toEqual(["LAYOUT_INVALID_DEFAULT_APPLIED"]);
    expect(interiorInvalid.diagnostics[0]!.issues.some((item) => item.code === "LAYOUT_OVERLAPS_FIXED_REGION")).toBe(true);
    expect(interiorInvalid.service.exportSnapshot()).toEqual(defaultSnapshot);

    // 结构非法（未知字段 / 旧 v1 layout）→ 整套默认 + INVALID。
    const badEnvelope = { ...clone(defaultSnapshot), draft: { working: [] } };
    const envelopeInvalid = StoreLayoutService.restoreOrFallback(badEnvelope, definition);
    expect(envelopeInvalid.diagnostics[0]!.code).toBe("LAYOUT_INVALID_DEFAULT_APPLIED");
    expect(envelopeInvalid.service.exportSnapshot()).toEqual(defaultSnapshot);
    const v1Layout = { schemaVersion: 1, instances: defaultInterior.map(({ area: _area, spaceId: _spaceId, slotId: _slotId, ...rest }) => rest) };
    const v1Fallback = StoreLayoutService.restoreOrFallback(v1Layout, definition);
    expect(v1Fallback.diagnostics[0]!.code).toBe("LAYOUT_INVALID_DEFAULT_APPLIED");
    expect(v1Fallback.diagnostics[0]!.issues.some((item) => item.code === "LAYOUT_UNSUPPORTED_SCHEMA")).toBe(true);
    expect(v1Fallback.service.exportSnapshot()).toEqual(defaultSnapshot);

    // 迁移来源 + 合法默认快照 → MIGRATED（v4 缺 layout 走 MISSING）。
    const migrated = resolveStoreLayoutSectionForSave(clone(defaultSnapshot), definition, { migratedFromVersion: 4 });
    expect(migrated.snapshot).toEqual(defaultSnapshot);
    expect(migrated.diagnostics.map((diagnostic) => diagnostic.code)).toEqual(["LAYOUT_MIGRATED_DEFAULT_APPLIED"]);
    expect(migrated.diagnostics[0]!.message).toContain("v4");
    const migrated3 = resolveStoreLayoutSectionForSave(defaultSnapshot, definition, { migratedFromVersion: 3 });
    expect(migrated3.diagnostics.map((diagnostic) => diagnostic.code)).toEqual(["LAYOUT_MIGRATED_DEFAULT_APPLIED"]);
    const missingV4 = resolveStoreLayoutSectionForSave(undefined, definition, { migratedFromVersion: 4 });
    expect(missingV4.diagnostics.map((diagnostic) => diagnostic.code)).toEqual(["LAYOUT_MISSING_DEFAULT_APPLIED"]);
    const missingV3 = resolveStoreLayoutSectionForSave(undefined, definition, { migratedFromVersion: 3 });
    expect(missingV3.diagnostics.map((diagnostic) => diagnostic.code)).toEqual(["LAYOUT_MIGRATED_DEFAULT_APPLIED"]);
  });

  it("validateLayout / validatePlacement / validateFrontagePlacement / validateFacadeSelection（011B/012D 预览用；不改状态）", () => {
    const service = StoreLayoutService.createNew(definition);
    expect(service.validateLayout(clone(defaultSnapshot)).ok).toBe(true);
    const invalid = clone(defaultSnapshot);
    (invalid.instances.find((item) => item.id === "shelf_daily_main") as { gridX: number }).gridX = 58;
    expect(service.validateLayout(invalid).ok).toBe(false);

    // interior 旧 API。
    expect(service.validatePlacement(instance("shelf_daily", "shelf_daily_main", 30, 20), "shelf_daily_main")).toEqual([]);
    expect(service.validatePlacement(instance("shelf_daily", "shelf_daily_main", 30, 7), "shelf_daily_main").some((item) => item.code === "LAYOUT_OVERLAPS_FIXED_REGION")).toBe(true);

    // 前坪候选。
    expect(service.validateFrontagePlacement("ext_pot_flower", 5, 0)).toEqual([]);
    expect(service.validateFrontagePlacement("ext_pot_flower", 9, 0).some((item) => item.code === "LAYOUT_FRONTAGE_DOOR_CLEARANCE")).toBe(true);
    expect(service.validateFrontagePlacement("ext_pot_flower", 23, 0).some((item) => item.code === "LAYOUT_FRONTAGE_OUT_OF_BOUNDS")).toBe(true);
    expect(service.validateFrontagePlacement("shelf_snacks", 5, 0).some((item) => item.code === "LAYOUT_SPACE_CATALOG_MISMATCH")).toBe(true);
    expect(service.validateFrontagePlacement("ext_missing", 5, 0).some((item) => item.code === "LAYOUT_UNKNOWN_CATALOG_ID")).toBe(true);
    // 移动已有前坪模块（ignoreInstanceId）：plant → (3,3) 合法；→ (9,0) 压净空。
    expect(service.validateFrontagePlacement("ext_pot_plant", 3, 3, 0, "ext_default_plant")).toEqual([]);
    expect(service.validateFrontagePlacement("ext_pot_plant", 9, 0, 0, "ext_default_plant").some((item) => item.code === "LAYOUT_FRONTAGE_DOOR_CLEARANCE")).toBe(true);

    // facade 候选。
    expect(service.validateFacadeSelection("signboard", "ext_sign_lightbox")).toEqual([]);
    expect(service.validateFacadeSelection("signboard", "ext_sign_warm")).toEqual([]);
    expect(service.validateFacadeSelection("signboard", null)).toEqual([]); // 其余 exterior 仍在
    expect(service.validateFacadeSelection("door_mat", null)).toEqual([]);
    expect(service.validateFacadeSelection("signboard", "ext_awning_red").some((item) => item.code === "LAYOUT_FACADE_CATALOG_NOT_ALLOWED")).toBe(true);
    expect(service.validateFacadeSelection("roof", "ext_sign_warm").some((item) => item.code === "LAYOUT_UNKNOWN_FACADE_SLOT")).toBe(true);
    // 只剩一个 exterior 实例时，把它置空 → LAYOUT_MISSING_EXTERIOR。
    const onlySign = StoreLayoutService.restore(snapshotOf(...defaultInterior, defaultFacade.find((item) => item.id === "facade_signboard")!), definition);
    expect(onlySign.validateFacadeSelection("signboard", null).some((item) => item.code === "LAYOUT_MISSING_EXTERIOR")).toBe(true);
    // 服务状态未被这些只读校验改变。
    expect(service.exportSnapshot()).toEqual(defaultSnapshot);
  });
});

describe("TASK-012D StoreLayoutService：11B/12D 统一草稿 + exterior 操作", () => {
  it("未进入草稿：所有 draft / exterior / preview 操作失败（LAYOUT_DRAFT_NOT_ACTIVE），状态不变", () => {
    const service = StoreLayoutService.createNew(definition);
    expect(service.getDraft()).toBeNull();
    expect(service.isDraftDirty()).toBe(false);
    expect(service.hasDraftPreview()).toBe(false);
    const outcomes = [
      service.addDraftModule(lamp("lamp_1")),
      service.moveDraftModule("shelf_daily_main", 30, 20),
      service.rotateDraftModule("shelf_daily_main", 90),
      service.deleteDraftModule("shelf_stationery_main"),
      service.setFacadeSlot("signboard", "ext_sign_lightbox"),
      service.addFrontageModule("ext_pot_flower", 5, 0),
      service.undoDraftOperation(),
      service.commitDraft(),
    ];
    for (const outcome of outcomes) {
      expect(outcome.ok).toBe(false);
      if (!outcome.ok) expect(outcome.issues.map((item) => item.code)).toEqual(["LAYOUT_DRAFT_NOT_ACTIVE"]);
    }
    const preview = service.previewSetFacadeSlot("signboard", "ext_sign_lightbox");
    expect(preview.ok).toBe(false);
    expect(preview.issues.map((item) => item.code)).toEqual(["LAYOUT_DRAFT_NOT_ACTIVE"]);
    expect(service.hasDraftPreview()).toBe(false);
    expect(service.getDraft()).toBeNull();
    expect(service.exportSnapshot()).toEqual(defaultSnapshot);
    expect(service.getRenderableSnapshot()).toEqual(defaultSnapshot);
    expect(service.getRenderableIssues()).toEqual([]);
    service.cancelDraft(); // 无草稿时安全 no-op
    service.clearDraftPreview();
    expect(service.getDraft()).toBeNull();
  });

  it("startDraft 幂等；addFrontageModule/setFacadeSlot/move/rotate/delete/undo；export 不变；commit 原子更新并清草稿", () => {
    const service = StoreLayoutService.createNew(definition);
    const started = service.startDraft();
    expect(started.working).toEqual(defaultSnapshot);
    expect(service.startDraft()).toBe(started);
    expect(service.getDraft()).toBe(started);
    expect(service.isDraftDirty()).toBe(false);

    // 新增前坪模块：自动 id ext_pot_flower_1；成功 outcome 带 instance。
    const added = service.addFrontageModule("ext_pot_flower", 5, 0);
    expect(added.ok).toBe(true);
    if (!added.ok) throw new Error("addFrontageModule failed");
    expect(added.instance).toMatchObject({ id: "ext_pot_flower_1", catalogId: "ext_pot_flower", area: "exterior", spaceId: "shop_frontage", slotId: null, gridX: 5, gridY: 0, rotation: 0, level: 1 });
    expect(service.isDraftDirty()).toBe(true);
    expect(service.getDraft()!.working.instances).toHaveLength(13);
    // 再添加同 catalog → 递增 id。
    const addedAgain = service.addFrontageModule("ext_pot_flower", 7, 0);
    expect(addedAgain.ok).toBe(true);
    if (addedAgain.ok) expect(addedAgain.instance!.id).toBe("ext_pot_flower_2");

    // 压门净空失败，草稿不变。
    const doorBlocked = service.addFrontageModule("ext_pot_flower", 9, 0);
    expect(doorBlocked.ok).toBe(false);
    if (!doorBlocked.ok) expect(doorBlocked.issues.map((item) => item.code)).toContain("LAYOUT_FRONTAGE_DOOR_CLEARANCE");
    // 非前坪目录（室内货架）不能 addFrontageModule。
    const wrongCatalog = service.addFrontageModule("shelf_snacks", 5, 2);
    expect(wrongCatalog.ok).toBe(false);
    if (!wrongCatalog.ok) expect(wrongCatalog.issues.map((item) => item.code)).toContain("LAYOUT_SPACE_CATALOG_MISMATCH");
    const unknownCatalog = service.addFrontageModule("ext_missing", 5, 2);
    expect(unknownCatalog.ok).toBe(false);
    if (!unknownCatalog.ok) expect(unknownCatalog.issues.map((item) => item.code)).toContain("LAYOUT_UNKNOWN_CATALOG_ID");

    // facade 替换：招牌 → 灯箱；雨棚 → 米色；门垫 → 置空。
    const sign = service.setFacadeSlot("signboard", "ext_sign_lightbox");
    expect(sign.ok).toBe(true);
    const awning = service.setFacadeSlot("awning", "ext_awning_cream");
    expect(awning.ok).toBe(true);
    const clearedMat = service.setFacadeSlot("door_mat", null);
    expect(clearedMat.ok).toBe(true);
    expect(service.getDraft()!.working.instances.some((item) => item.slotId === "door_mat")).toBe(false);
    const badSign = service.setFacadeSlot("signboard", "ext_awning_red");
    expect(badSign.ok).toBe(false);
    if (!badSign.ok) expect(badSign.issues.map((item) => item.code)).toContain("LAYOUT_FACADE_CATALOG_NOT_ALLOWED");

    // 前坪移动 / 旋转 / 删除；facade 移动失败。
    expect(service.moveDraftModule("ext_default_plant", 3, 3).ok).toBe(true);
    expect(service.rotateDraftModule("ext_default_bike", 90).ok).toBe(true);
    expect(service.deleteDraftModule("ext_pot_flower_2").ok).toBe(true);
    const facadeMove = service.moveDraftModule("facade_signboard", 41, 64);
    expect(facadeMove.ok).toBe(false);
    if (!facadeMove.ok) expect(facadeMove.issues.map((item) => item.code)).toContain("LAYOUT_FACADE_SLOT_IMMOVABLE");
    // 草稿期间正式布局/export 完全不变。
    expect(service.exportSnapshot()).toEqual(defaultSnapshot);
    expect(service.getRenderableSnapshot()).toEqual(canonicalizeStoreLayoutSnapshot(service.getDraft()!.working));

    // 只读视图反映草稿（facade 当前选择 + 前坪模块 + dirty）。
    const view = service.getExteriorDraftView();
    expect(view.draftActive).toBe(true);
    expect(view.dirty).toBe(true);
    expect(view.revision).toBe(service.getDraft()!.revision);
    expect(view.previewActive).toBe(false);
    expect(view.issues).toEqual([]);
    expect(view.facadeSlots.find((slot) => slot.id === "signboard")).toMatchObject({ selectedCatalogId: "ext_sign_lightbox", selectedInstanceId: "facade_signboard", selectedSpriteAssetId: "shop_sign_lightbox" });
    expect(view.facadeSlots.find((slot) => slot.id === "awning")).toMatchObject({ selectedCatalogId: "ext_awning_cream" });
    expect(view.facadeSlots.find((slot) => slot.id === "door_mat")).toMatchObject({ selectedCatalogId: null, selectedInstanceId: null, selectedSpriteAssetId: null });
    expect(view.frontage.modules.map((item) => item.id)).toEqual(["ext_default_bench", "ext_default_bike", "ext_default_plant", "ext_pot_flower_1"]);
    expect(view.frontage.modules.find((item) => item.id === "ext_default_plant")).toMatchObject({ gridX: 3, gridY: 3 });
    expect(view.frontage.modules.find((item) => item.id === "ext_default_bike")).toMatchObject({ rotation: 90 });

    // undo：撤销最近一次 delete → flower_2 回来。
    const undone = service.undoDraftOperation();
    expect(undone.ok).toBe(true);
    expect(service.getDraft()!.working.instances.some((item) => item.id === "ext_pot_flower_2")).toBe(true);

    // commit：原子提交 interior+exterior；正式布局更新、草稿清空。
    const committed = service.commitDraft();
    expect(committed.ok).toBe(true);
    if (!committed.ok) throw new Error("commit failed");
    expect(committed.snapshot.instances).toHaveLength(13);
    expect(committed.snapshot.instances.find((item) => item.id === "facade_signboard")).toMatchObject({ catalogId: "ext_sign_lightbox", slotId: "signboard" });
    expect(committed.snapshot.instances.find((item) => item.id === "facade_awning")).toMatchObject({ catalogId: "ext_awning_cream" });
    expect(committed.snapshot.instances.some((item) => item.slotId === "door_mat")).toBe(false);
    expect(committed.snapshot.instances.find((item) => item.id === "ext_default_plant")).toMatchObject({ gridX: 3, gridY: 3 });
    expect(committed.snapshot.instances.find((item) => item.id === "ext_pot_flower_2")).toMatchObject({ gridX: 7, gridY: 0 });
    expect(service.exportSnapshot()).toEqual(committed.snapshot);
    expect(service.getDraft()).toBeNull();
    expect(service.isDraftDirty()).toBe(false);
    expect(service.getRenderableSnapshot()).toEqual(committed.snapshot);
    expect(service.getRenderableIssues()).toEqual([]);
    // 读 API 反映提交后的正式布局。
    expect(service.getWorldRect("facade_signboard")).toEqual({ x: 640, y: 1024, width: 128, height: 32 });
    expect(service.getWorldRect("ext_default_plant")).toEqual({ x: 560, y: 816, width: 32, height: 48 });
    expect(service.getWorldRect("facade_door_mat")).toBeNull();
    expect(service.getInstance("facade_door_mat")).toBeNull();
    // 无草稿再次 commit → LAYOUT_DRAFT_NOT_ACTIVE。
    const again = service.commitDraft();
    expect(again.ok).toBe(false);
    if (!again.ok) expect(again.issues[0]!.code).toBe("LAYOUT_DRAFT_NOT_ACTIVE");
    // 新草稿基于提交后的正式布局（不是上次草稿/撤销历史）。
    const nextDraft = service.startDraft();
    expect(nextDraft.working).toEqual(committed.snapshot);
    expect(nextDraft.undoStack).toEqual([]);
    expect(nextDraft.revision).toBe(0);
  });

  it("cancelDraft 完全回滚（含 exterior 改动与 preview）；之后重新进入草稿回到提交前状态", () => {
    const service = StoreLayoutService.createNew(definition);
    const before = service.exportSnapshot();
    service.startDraft();
    expect(service.setFacadeSlot("signboard", "ext_sign_cloth").ok).toBe(true);
    expect(service.addFrontageModule("ext_drink_barrel", 18, 0).ok).toBe(true);
    expect(service.moveDraftModule("ext_default_plant", 3, 3).ok).toBe(true);
    expect(service.rotateDraftModule("ext_default_bike", 90).ok).toBe(true);
    expect(service.previewMoveDraftModule("shelf_daily_main", 30, 7).ok).toBe(false);
    expect(service.isDraftDirty()).toBe(true);
    expect(service.exportSnapshot()).toEqual(before);

    service.cancelDraft();
    expect(service.getDraft()).toBeNull();
    expect(service.hasDraftPreview()).toBe(false);
    expect(service.isDraftDirty()).toBe(false);
    expect(service.getRenderableSnapshot()).toEqual(before);
    expect(service.getRenderableIssues()).toEqual([]);
    expect(service.exportSnapshot()).toEqual(before);
    expect(service.getInstance("ext_drink_barrel_0")).toBeNull();
    expect(service.getInstance("facade_signboard")).toMatchObject({ catalogId: "ext_sign_warm" });
    expect(service.getInstance("ext_default_plant")).toMatchObject({ gridX: 1, gridY: 3 });

    const next = service.startDraft();
    expect(next.working).toEqual(before);
    expect(next.undoStack).toEqual([]);
    expect(next.revision).toBe(0);
  });

  it("提交失败（草稿整份非法，例如手工篡改）：正式布局与草稿都保留，可继续修正/取消", () => {
    const service = StoreLayoutService.createNew(definition);
    service.startDraft();
    expect(service.moveDraftModule("shelf_daily_main", 30, 20).ok).toBe(true);
    const draft = service.getDraft()!;
    // 手工把草稿改成非法（两个前坪模块压门净空 + 重叠）。
    const broken: StoreLayoutSnapshot = {
      ...draft.working,
      instances: [...draft.working.instances, instance("ext_pot_flower", "ext_pot_flower_bad", 9, 0), instance("ext_pot_plant", "ext_pot_plant_bad", 9, 0)],
    };
    (draft as { working: StoreLayoutSnapshot }).working = broken;
    const rejected = service.commitDraft();
    expect(rejected.ok).toBe(false);
    if (!rejected.ok) {
      expect(rejected.issues.some((item) => item.code === "LAYOUT_FRONTAGE_DOOR_CLEARANCE")).toBe(true);
    }
    expect(service.exportSnapshot()).toEqual(defaultSnapshot);
    expect(service.getDraft()).not.toBeNull();
    expect(service.getRenderableIssues().length).toBeGreaterThan(0); // 非法草稿的 issues 可查询（无 preview 时校验草稿）
    expect(service.getExteriorDraftView().issues.length).toBeGreaterThan(0);
    service.cancelDraft();
    expect(service.getDraft()).toBeNull();
    expect(service.getRenderableIssues()).toEqual([]);
    expect(service.exportSnapshot()).toEqual(defaultSnapshot);
  });
});

describe("TASK-012D StoreLayoutService：renderable snapshot 与非法预览（红显）", () => {
  it("无草稿：getRenderableSnapshot = exportSnapshot；有草稿：含草稿改动；preview 含候选（可非法）+ issues，且不修改 draft", () => {
    const service = StoreLayoutService.createNew(definition);
    expect(service.getRenderableSnapshot()).toEqual(service.exportSnapshot());
    expect(service.exportPreviewSnapshot()).toEqual(defaultSnapshot);
    expect(service.getRenderableIssues()).toEqual([]);

    service.startDraft();
    expect(service.setFacadeSlot("signboard", "ext_sign_lightbox").ok).toBe(true);
    expect(service.addFrontageModule("ext_pot_flower", 5, 0).ok).toBe(true);
    const draftWorking = canonicalizeStoreLayoutSnapshot(service.getDraft()!.working);
    expect(service.getRenderableSnapshot()).toEqual(draftWorking);

    // 非法移动预览：daily → (30,7) 压收银台。draft 不变；renderable 含候选；issues 非空。
    const invalid = service.previewMoveDraftModule("shelf_daily_main", 30, 7);
    expect(invalid.ok).toBe(false);
    expect(invalid.issues.some((item) => item.code === "LAYOUT_OVERLAPS_FIXED_REGION")).toBe(true);
    expect(service.hasDraftPreview()).toBe(true);
    expect(service.getRenderableSnapshot().instances.find((item) => item.id === "shelf_daily_main")).toMatchObject({ gridX: 30, gridY: 7 });
    expect(service.getRenderableIssues().some((item) => item.code === "LAYOUT_OVERLAPS_FIXED_REGION")).toBe(true);
    expect(service.getDraft()!.working.instances.find((item) => item.id === "shelf_daily_main")).toMatchObject({ gridX: 30, gridY: 26 });
    expect(service.exportSnapshot()).toEqual(defaultSnapshot); // preview 不进存档
    const view = service.getExteriorDraftView();
    expect(view.previewActive).toBe(true);
    expect(view.issues.some((item) => item.code === "LAYOUT_OVERLAPS_FIXED_REGION")).toBe(true);
    expect(view.snapshot.instances.find((item) => item.id === "shelf_daily_main")).toMatchObject({ gridX: 30, gridY: 7 });

    // 非法前坪候选预览：压门净空 → 快照含候选模块（用于红显），issues 带门净空码。
    const frontagePreview = service.previewAddFrontageModule("ext_pot_flower", 9, 0);
    expect(frontagePreview.ok).toBe(false);
    expect(frontagePreview.issues.some((item) => item.code === "LAYOUT_FRONTAGE_DOOR_CLEARANCE")).toBe(true);
    const previewSnapshot = service.getRenderableSnapshot();
    const previewModule = previewSnapshot.instances.find((item) => item.spaceId === "shop_frontage" && item.gridX === 9 && item.gridY === 0);
    expect(previewModule).toBeDefined();
    expect(previewModule).toMatchObject({ catalogId: "ext_pot_flower", area: "exterior" });
    expect(service.getExteriorDraftView().frontage.modules.some((item) => item.id === previewModule!.id)).toBe(true);
    // 候选 id 是 preview 专用（不会与将来真正 add 的 id 相同），draft 未被修改。
    expect(previewModule!.id).toContain("preview");
    expect(service.getDraft()!.working.instances.some((item) => item.id === previewModule!.id)).toBe(false);

    // 非法 facade 预览：把雨棚候选塞进招牌槽 → 快照候选 catalog 被替换 + issue。
    const facadePreview = service.previewSetFacadeSlot("signboard", "ext_awning_red");
    expect(facadePreview.ok).toBe(false);
    expect(facadePreview.issues.some((item) => item.code === "LAYOUT_FACADE_CATALOG_NOT_ALLOWED")).toBe(true);
    expect(service.getRenderableSnapshot().instances.find((item) => item.id === "facade_signboard")).toMatchObject({ catalogId: "ext_awning_red" });
    const facadeView = service.getExteriorDraftView();
    expect(facadeView.previewActive).toBe(true);
    expect(facadeView.facadeSlots.find((slot) => slot.id === "signboard")).toMatchObject({ selectedCatalogId: "ext_awning_red" });
    expect(facadeView.facadeSlots.find((slot) => slot.id === "signboard")!.candidates.some((candidate) => candidate.selected && candidate.catalogId === "ext_awning_red")).toBe(true);

    // 合法预览：把 plant 移到 (3,3) → ok，issues []，快照含候选。
    const plantPreview = service.previewMoveDraftModule("ext_default_plant", 3, 3);
    expect(plantPreview.ok).toBe(true);
    expect(plantPreview.issues).toEqual([]);
    expect(service.getRenderableIssues()).toEqual([]);
    expect(service.getRenderableSnapshot().instances.find((item) => item.id === "ext_default_plant")).toMatchObject({ gridX: 3, gridY: 3 });
    expect(service.getExteriorDraftView().previewActive).toBe(true);

    // clearDraftPreview → 回到草稿 working；draft 未被改动。
    service.clearDraftPreview();
    expect(service.hasDraftPreview()).toBe(false);
    expect(service.getRenderableSnapshot()).toEqual(draftWorking);
    expect(service.getRenderableIssues()).toEqual([]);

    // 成功 op 自动清 preview，并更新 draft working。
    service.previewMoveDraftModule("shelf_daily_main", 30, 7);
    expect(service.hasDraftPreview()).toBe(true);
    const moved = service.moveDraftModule("shelf_daily_main", 30, 20);
    expect(moved.ok).toBe(true);
    expect(service.hasDraftPreview()).toBe(false);
    expect(service.getRenderableSnapshot().instances.find((item) => item.id === "shelf_daily_main")).toMatchObject({ gridX: 30, gridY: 20 });
    expect(service.getRenderableIssues()).toEqual([]);

    // undo / commit / cancel 也清 preview。
    service.previewMoveDraftModule("shelf_daily_main", 30, 7);
    expect(service.undoDraftOperation().ok).toBe(true);
    expect(service.hasDraftPreview()).toBe(false);
    service.previewMoveDraftModule("shelf_daily_main", 30, 7);
    expect(service.commitDraft().ok).toBe(true);
    expect(service.hasDraftPreview()).toBe(false);
    expect(service.getRenderableSnapshot()).toEqual(service.exportSnapshot());

    service.startDraft();
    service.previewMoveDraftModule("shelf_daily_main", 30, 7);
    service.cancelDraft();
    expect(service.hasDraftPreview()).toBe(false);
    expect(service.getRenderableSnapshot()).toEqual(service.exportSnapshot());
  });

  it("预览 add 前坪模块的候选 id 不与已有实例冲突；预览替换 facade 时保留原实例 id/槽位", () => {
    const service = StoreLayoutService.createNew(definition);
    service.startDraft();
    // 先真实添加 ext_pot_flower_1（不会被预览 id 占用）。
    const added = service.addFrontageModule("ext_pot_flower", 5, 0);
    expect(added.ok).toBe(true);
    const preview = service.previewAddFrontageModule("ext_pot_flower", 7, 0);
    expect(preview.ok).toBe(true);
    expect(preview.snapshot.instances.filter((item) => item.catalogId === "ext_pot_flower")).toHaveLength(2);
    const previewInstance = preview.snapshot.instances.find((item) => item.id.includes("preview"))!;
    expect(previewInstance.id).toBe("ext_pot_flower_preview");
    expect(service.getDraft()!.working.instances.some((item) => item.id === "ext_pot_flower_preview")).toBe(false);
    // 真正添加第二个 → 是 ext_pot_flower_2，不撞预览 id。
    const second = service.addFrontageModule("ext_pot_flower", 7, 0);
    expect(second.ok).toBe(true);
    if (second.ok) expect(second.instance!.id).toBe("ext_pot_flower_2");

    const previewSign = service.previewSetFacadeSlot("signboard", "ext_sign_cloth");
    expect(previewSign.ok).toBe(true);
    expect(previewSign.snapshot.instances.find((item) => item.id === "facade_signboard")).toMatchObject({ catalogId: "ext_sign_cloth", slotId: "signboard", gridX: 40, gridY: 64 });
  });
});

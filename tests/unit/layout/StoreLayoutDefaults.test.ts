import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { ConfigSource } from "../../../assets/scripts/application/config/ConfigSource";
import { LoadGameConfig } from "../../../assets/scripts/application/config/LoadGameConfig";
import {
  canonicalJson,
  collectConfigFingerprintData,
  computeConfigFingerprint,
} from "../../../assets/scripts/application/save/ConfigFingerprint";
import {
  buildGameConfigRegistry,
  ConfigValidationError,
} from "../../../assets/scripts/domain/config/ConfigValidator";
import {
  BUILTIN_STORE_LAYOUT_RESOURCE,
  getBuiltinStoreLayoutDefinition,
} from "../../../assets/scripts/domain/layout/DefaultStoreLayout";
import {
  getStoreModuleInteractionPoint,
  getStoreModuleRect,
  storeRectsOverlap,
  validateStoreLayoutResource,
  validateStoreLayoutSnapshot,
} from "../../../assets/scripts/domain/layout/StoreLayoutRules";
import {
  STORE_DECORATION_EFFECT_KINDS,
  STORE_LAYOUT_RESOURCE_NAME,
  type StoreDecorationEffect,
  type StoreLayoutDefinition,
} from "../../../assets/scripts/domain/layout/StoreLayoutTypes";
import {
  PRODUCTION_CONFIG_DIR,
  PRODUCTION_GAME_CONFIG,
  readProductionConfigRaw,
} from "../../fixtures/config/ProductionConfigFixture";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function productionLayoutRaw(): Record<string, unknown> {
  return JSON.parse(readFileSync(resolve(PRODUCTION_CONFIG_DIR, `${STORE_LAYOUT_RESOURCE_NAME}.json`), "utf8")) as Record<string, unknown>;
}

/**
 * TASK-012E 店外装饰效果口径（与 default-store-layout.json、StoreLayoutEffects.resolveExterior 一致）：
 * 12 个带效果的外景目录（3 招牌 / 2 门灯 / 门垫 / 前坪 6 种）与 4 个纯外观候选（雨棚 ×2、橱窗 ×2，effects=[]）。
 * 全部店外效果 radiusCells=8；attraction 系 capBps=1500；first_purchase_intent capBps=500。
 */
const EXPECTED_EXTERIOR_EFFECTS: Readonly<Record<string, readonly StoreDecorationEffect[]>> = {
  ext_pot_plant: [{ kind: "shop_attraction", targetTags: ["customer"], radiusCells: 8, valueBps: 100, capBps: 1500 }],
  ext_pot_flower: [{ kind: "first_purchase_intent", targetTags: ["customer"], radiusCells: 8, valueBps: 200, capBps: 500 }],
  ext_bench: [{ kind: "shop_attraction", targetTags: ["customer"], radiusCells: 8, valueBps: 200, capBps: 1500 }],
  ext_bike: [{ kind: "footfall_weight", targetTags: ["shop"], radiusCells: 8, valueBps: 100, capBps: 1500 }],
  ext_menu_board: [{ kind: "shop_attraction", targetTags: ["customer"], radiusCells: 8, valueBps: 400, capBps: 1500 }],
  ext_drink_barrel: [{ kind: "first_purchase_intent", targetTags: ["customer"], radiusCells: 8, valueBps: 400, capBps: 500 }],
  ext_sign_warm: [{ kind: "footfall_weight", targetTags: ["shop"], radiusCells: 8, valueBps: 500, capBps: 1500 }],
  ext_sign_lightbox: [{ kind: "footfall_weight", targetTags: ["shop"], radiusCells: 8, valueBps: 500, capBps: 1500 }],
  ext_sign_cloth: [{ kind: "footfall_weight", targetTags: ["shop"], radiusCells: 8, valueBps: 500, capBps: 1500 }],
  ext_awning_red: [],
  ext_awning_cream: [],
  ext_lamp_lantern: [{ kind: "shop_attraction", targetTags: ["shop"], radiusCells: 8, valueBps: 300, capBps: 1500 }],
  ext_lamp_sconce: [{ kind: "shop_attraction", targetTags: ["shop"], radiusCells: 8, valueBps: 300, capBps: 1500 }],
  ext_window_goods: [],
  ext_window_flowers: [],
  ext_door_mat: [{ kind: "shop_attraction", targetTags: ["customer"], radiusCells: 8, valueBps: 100, capBps: 1500 }],
};

function buildFromRaw(
  mutate: (raw: { manifest: Record<string, unknown>; collections: Map<string, unknown> }) => void,
): { registry: ReturnType<typeof buildGameConfigRegistry>; raw: ReturnType<typeof readProductionConfigRaw> } {
  const source = readProductionConfigRaw();
  const raw = {
    manifest: clone(source.manifest) as Record<string, unknown>,
    collections: new Map<string, unknown>([...source.collections].map(([name, value]) => [name, clone(value)])),
  };
  mutate(raw);
  return { registry: buildGameConfigRegistry(raw.manifest, raw.collections), raw };
}

function expectConfigError(action: () => unknown, code: string, collection = "default-store-layout"): ConfigValidationError {
  let caught: unknown;
  try {
    action();
  } catch (error: unknown) {
    caught = error;
  }
  expect(caught, `expected ConfigValidationError ${code}`).toBeInstanceOf(ConfigValidationError);
  const validationError = caught as ConfigValidationError;
  expect(
    validationError.issues.some((issue) => issue.code === code && issue.collection === collection),
    validationError.message,
  ).toBe(true);
  return validationError;
}

describe("TASK-011A/012D default-store-layout.json（schemaVersion 2）", () => {
  it("正式资源与内置镜像逐字段一致，生产 config 从 JSON 加载（无回退诊断）；定义含 interior + exterior", () => {
    const rawLayout = productionLayoutRaw();
    expect(canonicalJson(rawLayout)).toBe(canonicalJson(BUILTIN_STORE_LAYOUT_RESOURCE));
    expect(canonicalJson(PRODUCTION_GAME_CONFIG.getStoreLayout())).toBe(canonicalJson(getBuiltinStoreLayoutDefinition()));
    expect(PRODUCTION_GAME_CONFIG.getStoreLayoutDiagnostics()).toEqual([]);
    const definition = PRODUCTION_GAME_CONFIG.getStoreLayout();
    expect(definition.schemaVersion).toBe(3);
    expect(definition.gridSize).toBe(16);
    expect(definition.world).toEqual({ width: 960, height: 704 });
    expect(definition.exterior.world).toEqual({ width: 2048, height: 1536 });
    expect(rawLayout.schemaVersion).toBe(3);
    expect(rawLayout.gridSize).toBe(16);
    // 默认实例顺序 = 规范化排序（按 id）：3 interior + 6 facade + 3 frontage = 12。
    expect(definition.defaultLayout.schemaVersion).toBe(3);
    expect(definition.defaultLayout.unlockedRegions).toEqual([]);
    expect(definition.defaultLayout.instances.map((instance) => instance.id)).toEqual([
      "ext_default_bench", "ext_default_bike", "ext_default_plant",
      "facade_awning", "facade_door_mat", "facade_doorlamp", "facade_signboard", "facade_window_left", "facade_window_right",
      "shelf_daily_main", "shelf_snacks_main", "shelf_stationery_main",
    ]);
    expect(definition.defaultLayout.instances.filter((instance) => instance.area === "interior")).toHaveLength(3);
    expect(definition.defaultLayout.instances.filter((instance) => instance.spaceId === "shop_facade")).toHaveLength(6);
    expect(definition.defaultLayout.instances.filter((instance) => instance.spaceId === "shop_frontage")).toHaveLength(3);
  });

  it("室内默认布局沿用 011A：3 个 level 1 货架，16px 对齐，坐标/交互点与烘焙商店一致", () => {
    const definition = PRODUCTION_GAME_CONFIG.getStoreLayout();
    const validated = validateStoreLayoutSnapshot(definition.defaultLayout, definition);
    expect(validated.ok).toBe(true);
    if (!validated.ok) throw new Error("default layout invalid");
    expect(validated.snapshot).toEqual(definition.defaultLayout);

    const shopRegion = PRODUCTION_GAME_CONFIG.getRegion("scene_shop");
    expect(definition.world.width).toBe(shopRegion.gridWidth * shopRegion.tileSize);
    expect(definition.world.height).toBe(shopRegion.gridHeight * shopRegion.tileSize);

    const baked = [
      { id: "shelf_snacks_main", rect: { x: 140, y: 420, width: 220, height: 60 }, interaction: { x: 250, y: 390 } },
      { id: "shelf_daily_main", rect: { x: 480, y: 420, width: 220, height: 60 }, interaction: { x: 590, y: 390 } },
      { id: "shelf_stationery_main", rect: { x: 760, y: 420, width: 150, height: 60 }, interaction: { x: 835, y: 390 } },
    ] as const;
    for (const expected of baked) {
      const instance = definition.defaultLayout.instances.find((candidate) => candidate.id === expected.id);
      expect(instance, expected.id).toBeDefined();
      expect(instance).toMatchObject({ area: "interior", spaceId: "shop_floor", slotId: null, kind: "shelf", rotation: 0, level: 1 });
      const entry = definition.modules.find((candidate) => candidate.id === instance!.catalogId);
      expect(entry, expected.id).toBeDefined();
      const rect = getStoreModuleRect(entry!, instance!, definition);
      expect(rect.x % 16).toBe(0);
      expect(rect.y % 16).toBe(0);
      expect(rect.width % 16).toBe(0);
      expect(rect.height % 16).toBe(0);
      expect(Math.abs(rect.x - expected.rect.x)).toBeLessThanOrEqual(16);
      expect(Math.abs(rect.y - expected.rect.y)).toBeLessThanOrEqual(16);
      expect(Math.abs(rect.width - expected.rect.width)).toBeLessThanOrEqual(16);
      expect(Math.abs(rect.height - expected.rect.height)).toBeLessThanOrEqual(16);
      const interaction = getStoreModuleInteractionPoint(entry!, instance!, definition);
      expect(interaction).not.toBeNull();
      expect(Math.abs(interaction!.x - expected.interaction.x)).toBeLessThanOrEqual(16);
      expect(Math.abs(interaction!.y - expected.interaction.y)).toBeLessThanOrEqual(16);
      for (const fixed of definition.fixedRegions) {
        expect(storeRectsOverlap(rect, fixed.rect), `${expected.id} vs ${fixed.id}`).toBe(false);
      }
    }
    // 关键坐标锁定（改默认布局必须同步更新并说明原因）。
    const snacks = definition.defaultLayout.instances.find((instance) => instance.id === "shelf_snacks_main")!;
    const snacksEntry = definition.modules.find((entry) => entry.id === "shelf_snacks")!;
    expect(getStoreModuleRect(snacksEntry, snacks, definition)).toEqual({ x: 144, y: 416, width: 208, height: 64 });
    expect(getStoreModuleInteractionPoint(snacksEntry, snacks, definition)).toEqual({ x: 248, y: 390, radius: 70 });
  });

  it("外立面固定槽位：6 槽 rect/anchor/候选/默认与 lead 几何逐值一致；facade 默认实例精确落位", () => {
    const definition = PRODUCTION_GAME_CONFIG.getStoreLayout();
    const exterior = definition.exterior;
    // 自店外立面 base 320×192：x=544..864, y=896..1088；前坪 384×128：x=512..896, y=768..896（24×8 格）。
    expect(exterior.storefront).toEqual({ x: 544, y: 896, width: 320, height: 192 });
    expect(exterior.frontage).toEqual({ x: 512, y: 768, width: 384, height: 128 });
    expect(exterior.doorApproach).toEqual({ x: 704, y: 880 });
    expect(exterior.doorClearance).toEqual({ x: 656, y: 768, width: 96, height: 128 });
    expect(exterior.frontage.width / definition.gridSize).toBe(24);
    expect(exterior.frontage.height / definition.gridSize).toBe(8);

    const expectedSlots = [
      { id: "signboard", displayName: "招牌", rect: { x: 640, y: 1024, width: 128, height: 32 }, gridX: 40, gridY: 64, defaultCatalogId: "ext_sign_warm", allowed: ["ext_sign_warm", "ext_sign_lightbox", "ext_sign_cloth"] },
      { id: "awning", displayName: "雨棚", rect: { x: 624, y: 936, width: 160, height: 64 }, gridX: 39, gridY: 58, defaultCatalogId: "ext_awning_red", allowed: ["ext_awning_red", "ext_awning_cream"] },
      { id: "doorlamp", displayName: "门灯", rect: { x: 648, y: 936, width: 32, height: 32 }, gridX: 40, gridY: 58, defaultCatalogId: "ext_lamp_lantern", allowed: ["ext_lamp_lantern", "ext_lamp_sconce"] },
      { id: "window_left", displayName: "左橱窗", rect: { x: 560, y: 936, width: 64, height: 64 }, gridX: 35, gridY: 58, defaultCatalogId: "ext_window_goods", allowed: ["ext_window_goods", "ext_window_flowers"] },
      { id: "window_right", displayName: "右橱窗", rect: { x: 784, y: 936, width: 64, height: 64 }, gridX: 49, gridY: 58, defaultCatalogId: "ext_window_goods", allowed: ["ext_window_goods", "ext_window_flowers"] },
      { id: "door_mat", displayName: "门垫", rect: { x: 680, y: 880, width: 48, height: 16 }, gridX: 42, gridY: 55, defaultCatalogId: "ext_door_mat", allowed: ["ext_door_mat"] },
    ] as const;
    expect(exterior.facadeSlots.map((slot) => slot.id)).toEqual(expectedSlots.map((slot) => slot.id));
    for (const expected of expectedSlots) {
      const slot = exterior.facadeSlots.find((candidate) => candidate.id === expected.id)!;
      expect(slot).toMatchObject({
        displayName: expected.displayName, rect: expected.rect, gridX: expected.gridX, gridY: expected.gridY,
        defaultCatalogId: expected.defaultCatalogId,
      });
      expect(slot.allowedCatalogIds).toEqual([...expected.allowed]);
      expect(slot.gridX).toBe(Math.floor(slot.rect.x / 16));
      expect(slot.gridY).toBe(Math.floor(slot.rect.y / 16));
      // 槽位 rect 宽高都是 16 的整数倍（footprint = rect/16）。
      expect(slot.rect.width % 16).toBe(0);
      expect(slot.rect.height % 16).toBe(0);

      // 默认实例：id = facade_<slotId>，area exterior、spaceId shop_facade、slotId 对应、anchor 格一致、rotation 0。
      const selected = definition.defaultLayout.instances.filter((instance) => instance.spaceId === "shop_facade" && instance.slotId === slot.id);
      expect(selected, expected.id).toHaveLength(1);
      const instance = selected[0]!;
      expect(instance).toMatchObject({
        id: `facade_${slot.id}`, catalogId: slot.defaultCatalogId, kind: "decoration",
        area: "exterior", spaceId: "shop_facade", slotId: slot.id,
        gridX: slot.gridX, gridY: slot.gridY, rotation: 0, level: 1,
      });
      const entry = definition.modules.find((candidate) => candidate.id === instance.catalogId)!;
      // facade 的世界 rect 由槽位决定（catalog 不再各带 rect）；getStoreModuleRect 传入 definition 时返回槽位 rect。
      expect(getStoreModuleRect(entry, instance, definition)).toEqual(slot.rect);
    }
    // 默认选择：sign=ext_sign_warm, awning=ext_awning_red, doorlamp=ext_lamp_lantern, windows=ext_window_goods, door_mat=ext_door_mat。
    const facadeDefaultBySlot = new Map(
      definition.defaultLayout.instances
        .filter((instance) => instance.spaceId === "shop_facade" && instance.slotId !== null)
        .map((instance) => [instance.slotId, instance.catalogId]),
    );
    expect(facadeDefaultBySlot.get("signboard")).toBe("ext_sign_warm");
    expect(facadeDefaultBySlot.get("awning")).toBe("ext_awning_red");
    expect(facadeDefaultBySlot.get("doorlamp")).toBe("ext_lamp_lantern");
    expect(facadeDefaultBySlot.get("window_left")).toBe("ext_window_goods");
    expect(facadeDefaultBySlot.get("window_right")).toBe("ext_window_goods");
    expect(facadeDefaultBySlot.get("door_mat")).toBe("ext_door_mat");
  });

  it("前坪（shop_frontage）默认 3 模块精确落位，全部在门净空列之外且在前坪内、不压任何 facade 槽位", () => {
    const definition = PRODUCTION_GAME_CONFIG.getStoreLayout();
    const exterior = definition.exterior;
    const frontage = definition.defaultLayout.instances.filter((instance) => instance.spaceId === "shop_frontage");
    const expected = [
      { id: "ext_default_plant", catalogId: "ext_pot_plant", gridX: 1, gridY: 3, rect: { x: 528, y: 816, width: 32, height: 48 } },
      { id: "ext_default_bench", catalogId: "ext_bench", gridX: 1, gridY: 0, rect: { x: 528, y: 768, width: 64, height: 32 } },
      { id: "ext_default_bike", catalogId: "ext_bike", gridX: 20, gridY: 2, rect: { x: 832, y: 800, width: 64, height: 48 } },
    ] as const;
    expect(frontage.map((instance) => instance.id).sort()).toEqual(expected.map((item) => item.id).sort());
    for (const item of expected) {
      const instance = definition.defaultLayout.instances.find((candidate) => candidate.id === item.id)!;
      expect(instance).toMatchObject({
        catalogId: item.catalogId, kind: "decoration", area: "exterior", spaceId: "shop_frontage", slotId: null,
        gridX: item.gridX, gridY: item.gridY, rotation: 0, level: 1,
      });
      const entry = definition.modules.find((candidate) => candidate.id === item.catalogId)!;
      const rect = getStoreModuleRect(entry, instance, definition);
      expect(rect).toEqual(item.rect);
      // 在前坪内。
      expect(rect.x).toBeGreaterThanOrEqual(exterior.frontage.x);
      expect(rect.y).toBeGreaterThanOrEqual(exterior.frontage.y);
      expect(rect.x + rect.width).toBeLessThanOrEqual(exterior.frontage.x + exterior.frontage.width);
      expect(rect.y + rect.height).toBeLessThanOrEqual(exterior.frontage.y + exterior.frontage.height);
      // 不在门净空列 x=656..752, y=768..896 内。
      expect(storeRectsOverlap(rect, exterior.doorClearance), `${item.id} 占门净空`).toBe(false);
      // 不压 facade 槽位（含 door_mat 680..728,880..896）。
      for (const slot of exterior.facadeSlots) expect(storeRectsOverlap(rect, slot.rect), `${item.id} vs ${slot.id}`).toBe(false);
      // 不进入主路（主路 y=640..768，紧邻前坪南侧）。
      expect(rect.y).toBeGreaterThanOrEqual(768);
    }
    // 三组默认前坪模块互不重叠；门锚点 (704,880) 落在净空内。
    const rects = expected.map((item) => item.rect);
    for (let index = 0; index < rects.length; index += 1) {
      for (let other = index + 1; other < rects.length; other += 1) {
        expect(storeRectsOverlap(rects[index]!, rects[other]!)).toBe(false);
      }
    }
    expect(exterior.doorApproach.x).toBeGreaterThanOrEqual(exterior.doorClearance.x);
    expect(exterior.doorApproach.x).toBeLessThanOrEqual(exterior.doorClearance.x + exterior.doorClearance.width);
    expect(exterior.doorApproach.y).toBeGreaterThanOrEqual(exterior.doorClearance.y);
    expect(exterior.doorApproach.y).toBeLessThanOrEqual(exterior.doorClearance.y + exterior.doorClearance.height);
  });

  it("目录：3 货架 + 6 室内装饰 + 6 前坪装饰 + 10 外立面候选，元数据（area/spaceId/slotIds/sprite/footprint）齐全", () => {
    const definition = PRODUCTION_GAME_CONFIG.getStoreLayout();
    const shelves = definition.modules.filter((entry) => entry.kind === "shelf");
    const interiorDecorations = definition.modules.filter((entry) => entry.kind === "decoration" && entry.spaceId === "shop_floor");
    const frontage = definition.modules.filter((entry) => entry.spaceId === "shop_frontage");
    const facade = definition.modules.filter((entry) => entry.spaceId === "shop_facade");
    expect(shelves.slice(0, 3).map((entry) => entry.id)).toEqual(["shelf_snacks", "shelf_daily", "shelf_stationery"]);
    expect(shelves).toHaveLength(12);
    expect(shelves.slice(3).map((entry) => entry.id)).toEqual([
      "shelf_snacks_small", "shelf_snacks_large", "shelf_snacks_special",
      "shelf_daily_small", "shelf_daily_large", "shelf_daily_special",
      "shelf_stationery_small", "shelf_stationery_large", "shelf_stationery_special",
    ]);
    expect(interiorDecorations.map((entry) => entry.id)).toEqual([
      "deco_plant", "deco_warm_lamp", "deco_flower_stand", "deco_signboard", "deco_rug", "deco_drink_display",
    ]);
    expect(frontage.map((entry) => entry.id)).toEqual([
      "ext_pot_plant", "ext_pot_flower", "ext_bench", "ext_bike", "ext_menu_board", "ext_drink_barrel",
    ]);
    expect(facade.map((entry) => entry.id)).toEqual([
      "ext_sign_warm", "ext_sign_lightbox", "ext_sign_cloth",
      "ext_awning_red", "ext_awning_cream",
      "ext_lamp_lantern", "ext_lamp_sconce",
      "ext_window_goods", "ext_window_flowers",
      "ext_door_mat",
    ]);
    expect(definition.modules).toHaveLength(34);

    // 货架：沿用 011A（productCategories / shelfContainerId / interactionPoint），并新增 area/spaceId。
    const shop = PRODUCTION_GAME_CONFIG.getPrimaryShop();
    const categoryIds = new Set(PRODUCTION_GAME_CONFIG.getCategories().map((category) => category.id));
    for (const entry of shelves) {
      expect(entry).toMatchObject({ area: "interior", spaceId: "shop_floor", rotatable: true });
      expect(entry.slotIds).toEqual([]);
      expect(entry.footprint.cellsX).toBeGreaterThan(0);
      expect(entry.footprint.cellsY).toBeGreaterThan(0);
      expect(entry.spriteAssetId.trim()).not.toBe("");
      for (const categoryId of entry.productCategories) expect(categoryIds.has(categoryId), categoryId).toBe(true);
      expect(entry.shelfContainerId).not.toBeNull();
      expect(shop.shelfContainerIds).toContain(entry.shelfContainerId);
      expect(entry.interactionPoint).not.toBeNull();
      expect(entry.interactionPoint!.radius).toBeGreaterThan(0);
      expect(entry.tags).toEqual([]);
      expect(entry.effects).toEqual([]);
      expect(entry.shelfCapacity).toBeGreaterThan(0);
      expect(entry.shelfSpecCostCents).toBeGreaterThanOrEqual(0);
      expect(typeof entry.shelfEnforceCategories).toBe("boolean");
      expect(entry.artKey.trim()).not.toBe("");
    }
    expect([...new Set(shelves.map((entry) => entry.shelfContainerId))]).toEqual(shop.shelfContainerIds);
    expect(shelves.find((entry) => entry.id === "shelf_snacks")!.productCategories).toEqual(["category_snacks"]);
    expect(new Set(shelves.find((entry) => entry.id === "shelf_daily")!.productCategories)).toEqual(new Set(["category_drinks", "category_food"]));
    expect(shelves.find((entry) => entry.id === "shelf_stationery")!.productCategories).toEqual(["category_stationery"]);

    // 室内装饰：沿用 011A（tags/effects；至少 2 种增益类型元数据），area interior。
    const effectKinds = new Set<string>();
    for (const entry of interiorDecorations) {
      expect(entry).toMatchObject({ area: "interior", spaceId: "shop_floor", slotIds: [] });
      expect(entry.tags.length).toBeGreaterThan(0);
      expect(entry.productCategories).toEqual([]);
      expect(entry.shelfContainerId).toBeNull();
      expect(entry.interactionPoint).toBeNull();
      for (const effect of entry.effects) effectKinds.add(effect.kind);
    }
    expect(effectKinds.size).toBeGreaterThanOrEqual(2);
    expect(effectKinds.has("local_price_multiplier")).toBe(true);
    expect(effectKinds.has("local_purchase_weight")).toBe(true);
    expect(interiorDecorations.find((entry) => entry.id === "deco_plant")!.rotatable).toBe(false);
    expect(interiorDecorations.find((entry) => entry.id === "deco_warm_lamp")!.rotatable).toBe(false);
    expect(interiorDecorations.find((entry) => entry.id === "deco_rug")!.rotatable).toBe(true);

    // 前坪 6 种：footprint 与 lead 规格一致（2×3 / 4×2 / 4×3），spriteAssetId 对齐美术 key，允许旋转。
    const frontageSpec: readonly [string, number, number, string][] = [
      ["ext_pot_plant", 2, 3, "deco_pot_plant"],
      ["ext_pot_flower", 2, 3, "deco_pot_flower"],
      ["ext_bench", 4, 2, "deco_bench"],
      ["ext_bike", 4, 3, "deco_bike"],
      ["ext_menu_board", 2, 3, "deco_menu_board"],
      ["ext_drink_barrel", 2, 3, "deco_drink_barrel"],
    ];
    for (const [id, cellsX, cellsY, spriteAssetId] of frontageSpec) {
      const entry = frontage.find((candidate) => candidate.id === id)!;
      expect(entry, id).toMatchObject({
        kind: "decoration", area: "exterior", spaceId: "shop_frontage", slotIds: [], rotatable: true,
        footprint: { cellsX, cellsY }, spriteAssetId,
      });
      expect(entry.shelfContainerId).toBeNull();
      expect(entry.interactionPoint).toBeNull();
      expect(entry.productCategories).toEqual([]);
      expect(entry.tags.length).toBeGreaterThan(0);
      // TASK-012E：前坪 6 种装饰均带一条合法外景效果（数值与表一致，不再全空）。
      expect(entry.effects).toEqual(EXPECTED_EXTERIOR_EFFECTS[id]);
      expect(entry.effects.length, id).toBeGreaterThan(0);
      expect(entry.displayName.trim()).not.toBe("");
    }

    // 外立面 10 候选：sprite 对齐美术 key；rotatable=false；slotIds 指向真实槽位且与 allowedCatalogIds 双向一致。
    const facadeSpriteBySlot: Record<string, string[]> = {
      signboard: ["shop_sign_warm", "shop_sign_lightbox", "shop_sign_cloth"],
      awning: ["shop_awning_red", "shop_awning_cream"],
      doorlamp: ["shop_lamp_lantern", "shop_lamp_sconce"],
      window_left: ["shop_window_goods", "shop_window_flowers"],
      window_right: ["shop_window_goods", "shop_window_flowers"],
      door_mat: ["shop_door_mat"],
    };
    for (const entry of facade) {
      expect(entry).toMatchObject({ kind: "decoration", area: "exterior", spaceId: "shop_facade", rotatable: false });
      expect(entry.slotIds.length).toBeGreaterThan(0);
      // TASK-012E：招牌 ×3 / 门灯 ×2 / 门垫带效果；雨棚 ×2 与橱窗 ×2 保持纯外观 effects=[]。
      expect(entry.effects, entry.id).toEqual(EXPECTED_EXTERIOR_EFFECTS[entry.id]);
      for (const slotId of entry.slotIds) {
        const slot = definition.exterior.facadeSlots.find((candidate) => candidate.id === slotId)!;
        expect(slot.allowedCatalogIds).toContain(entry.id);
        expect(Object.values(facadeSpriteBySlot[slotId] ?? [])).toContain(entry.spriteAssetId);
        expect(entry.footprint).toEqual({ cellsX: slot.rect.width / 16, cellsY: slot.rect.height / 16 });
      }
    }
    // window_left / window_right 共享候选 id（同一 catalog 可用于两个槽位）。
    expect(facade.find((entry) => entry.id === "ext_window_goods")!.slotIds).toEqual(["window_left", "window_right"]);
    expect(facade.find((entry) => entry.id === "ext_window_flowers")!.slotIds).toEqual(["window_left", "window_right"]);
    for (const slot of definition.exterior.facadeSlots) {
      for (const catalogId of slot.allowedCatalogIds) {
        const entry = facade.find((candidate) => candidate.id === catalogId)!;
        expect(entry.slotIds).toContain(slot.id);
        expect(Object.values(facadeSpriteBySlot[slot.id] ?? [])).toContain(entry.spriteAssetId);
      }
    }
    // TASK-012E 汇总：所有外景目录都有预期效果表项；恰好 12 个带非空合法效果、4 个纯外观保持为空。
    const exteriorDecorations = definition.modules.filter((entry) => entry.area === "exterior");
    expect(exteriorDecorations).toHaveLength(16);
    for (const entry of exteriorDecorations) {
      const expected = EXPECTED_EXTERIOR_EFFECTS[entry.id];
      expect(expected, entry.id).toBeDefined();
      expect(entry.effects, entry.id).toEqual(expected);
      for (const effect of entry.effects) {
        expect(STORE_DECORATION_EFFECT_KINDS).toContain(effect.kind);
        expect(effect.radiusCells, `${entry.id} radiusCells`).toBe(8);
        expect(effect.valueBps, `${entry.id} valueBps`).toBeGreaterThan(0);
        expect(effect.capBps, `${entry.id} capBps`).toBeGreaterThanOrEqual(effect.valueBps);
        expect(effect.targetTags.length, `${entry.id} targetTags`).toBeGreaterThan(0);
      }
    }
    expect(exteriorDecorations.filter((entry) => entry.effects.length > 0).map((entry) => entry.id)).toEqual([
      "ext_pot_plant", "ext_pot_flower", "ext_bench", "ext_bike", "ext_menu_board", "ext_drink_barrel",
      "ext_sign_warm", "ext_sign_lightbox", "ext_sign_cloth", "ext_lamp_lantern", "ext_lamp_sconce", "ext_door_mat",
    ]);
    expect(exteriorDecorations.filter((entry) => entry.effects.length === 0).map((entry) => entry.id)).toEqual([
      "ext_awning_red", "ext_awning_cream", "ext_window_goods", "ext_window_flowers",
    ]);
    // facade 默认实例效果覆盖：signboard / doorlamp / door_mat 均带效果；awning / windows 纯外观（按任务表）。
    const facadeDefaults = definition.defaultLayout.instances.filter((instance) => instance.spaceId === "shop_facade");
    const facadeEffectsByInstanceId = new Map(
      facadeDefaults.map((instance) => [instance.id, definition.modules.find((entry) => entry.id === instance.catalogId)!.effects]),
    );
    expect(facadeEffectsByInstanceId.get("facade_signboard")!.map((effect) => effect.kind)).toEqual(["footfall_weight"]);
    expect(facadeEffectsByInstanceId.get("facade_doorlamp")!.map((effect) => effect.kind)).toEqual(["shop_attraction"]);
    expect(facadeEffectsByInstanceId.get("facade_door_mat")!.map((effect) => effect.kind)).toEqual(["shop_attraction"]);
    expect(facadeEffectsByInstanceId.get("facade_awning")).toEqual([]);
    expect(facadeEffectsByInstanceId.get("facade_window_left")).toEqual([]);
    expect(facadeEffectsByInstanceId.get("facade_window_right")).toEqual([]);
    for (const instance of facadeDefaults) {
      const entry = definition.modules.find((candidate) => candidate.id === instance.catalogId)!;
      if (entry.effects.length > 0) expect(facadeEffectsByInstanceId.get(instance.id), instance.id).toEqual(entry.effects);
    }
    // 室内外目录不混放：interior 模块全为 shop_floor，ext_* 全为 exterior。
    for (const entry of definition.modules) {
      if (entry.id.startsWith("ext_")) expect(entry.area).toBe("exterior");
      else expect(entry.area).toBe("interior");
    }
  });

  it("固定区域与 locations.json 对齐（经 config 区域归一化）；室内门锚点 accessPoint=(480,104,r56) 对齐 TASK-012B", () => {
    const definition = PRODUCTION_GAME_CONFIG.getStoreLayout();
    const shop = PRODUCTION_GAME_CONFIG.getRegion("scene_shop");

    const expectedFixedIds = [
      "wall_top", "wall_left", "wall_right", "wall_bottom_left", "wall_bottom_right",
      "entrance", "checkout_counter", "storage_rack",
    ];
    expect(definition.fixedRegions.map((region) => region.id).sort()).toEqual([...expectedFixedIds].sort());
    for (const region of definition.fixedRegions) {
      if (region.kind === "wall" || region.kind === "checkout" || region.kind === "storage") {
        const obstacle = shop.obstacles.find((candidate) => candidate.id === region.id);
        expect(obstacle, `location obstacle ${region.id}`).toBeDefined();
        expect(region.rect).toEqual({ x: obstacle!.x, y: obstacle!.y, width: obstacle!.width, height: obstacle!.height });
      }
    }
    // 入口 rect 保持不变（门洞 x=400..560 向店内 6 格 y=0..96）；accessPoint 采用室内门锚点 (480,104,r56)。
    const entrance = definition.fixedRegions.find((region) => region.kind === "entrance")!;
    expect(entrance.id).toBe("entrance");
    expect(entrance.rect).toEqual({ x: 400, y: 0, width: 160, height: 96 });
    const door = shop.doors.find((candidate) => candidate.id === "shop_to_street")!;
    expect(entrance.accessPoint).toEqual({ x: door.x, y: door.y, radius: door.interactionRadius });
    expect(entrance.accessPoint).toEqual({ x: 480, y: 104, radius: 56 });
    // 门锚点圆心允许在 entrance rect 上沿外 8px 内（104 > 96）；交互圆必须覆盖门口。
    expect(entrance.accessPoint!.y).toBeGreaterThanOrEqual(entrance.rect.y);
    expect(entrance.accessPoint!.y).toBeLessThanOrEqual(entrance.rect.y + entrance.rect.height + 16);
    expect(entrance.accessPoint!.y - entrance.accessPoint!.radius).toBeLessThanOrEqual(entrance.rect.y + entrance.rect.height);
    const exitView = shop.exits.find((candidate) => candidate.id === "shop_to_street")!;
    expect(exitView.position).toEqual({ x: door.x, y: door.y });

    // 收银台 / 库存区 accessPoint 复用 locations.json 的烘焙交互点。
    const checkout = definition.fixedRegions.find((region) => region.id === "checkout_counter")!;
    const checkoutInteraction = shop.interactions.find((interaction) => interaction.id === "shop_checkout")!;
    expect(checkout.accessPoint).toEqual({ x: checkoutInteraction.position.x, y: checkoutInteraction.position.y, radius: checkoutInteraction.interactionRadius });
    const storage = definition.fixedRegions.find((region) => region.id === "storage_rack")!;
    const storageInteraction = shop.interactions.find((interaction) => interaction.id === "shop_storage")!;
    expect(storage.accessPoint).toEqual({ x: storageInteraction.position.x, y: storageInteraction.position.y, radius: storageInteraction.interactionRadius });

    // 固定设施不可作为模块放置（固定区域 id 不是目录模块）。
    for (const region of definition.fixedRegions) {
      expect(definition.modules.some((entry) => entry.id === region.id)).toBe(false);
    }
    const attempted = validateStoreLayoutSnapshot({
      schemaVersion: 3,
      unlockedRegions: [],
      instances: [
        ...definition.defaultLayout.instances.filter((instance) => instance.spaceId !== "shop_floor"),
        { id: "move_checkout", catalogId: "checkout_counter", kind: "shelf", area: "interior", spaceId: "shop_floor", slotId: null, gridX: 30, gridY: 10, rotation: 0, level: 1 },
      ],
    }, definition);
    expect(attempted.ok).toBe(false);
    if (!attempted.ok) expect(attempted.issues.some((issue) => issue.code === "LAYOUT_UNKNOWN_CATALOG_ID")).toBe(true);
  });

  it("外立面几何关系自洽：storefront 在前坪上方不重叠、门净空在 frontage 内、门锚点在净空内、槽位在 storefront/街区世界内", () => {
    const definition = PRODUCTION_GAME_CONFIG.getStoreLayout();
    const exterior = definition.exterior;
    expect(exterior.storefront.y).toBeGreaterThanOrEqual(exterior.frontage.y + exterior.frontage.height);
    expect(exterior.frontage.x).toBeGreaterThanOrEqual(0);
    expect(exterior.frontage.x + exterior.frontage.width).toBeLessThanOrEqual(exterior.world.width);
    expect(exterior.doorClearance.x).toBeGreaterThanOrEqual(exterior.frontage.x);
    expect(exterior.doorClearance.y).toBeGreaterThanOrEqual(exterior.frontage.y);
    expect(exterior.doorClearance.x + exterior.doorClearance.width).toBeLessThanOrEqual(exterior.frontage.x + exterior.frontage.width);
    expect(exterior.doorClearance.y + exterior.doorClearance.height).toBeLessThanOrEqual(exterior.frontage.y + exterior.frontage.height);
    expect(exterior.doorClearance.width * exterior.doorClearance.height).toBeGreaterThanOrEqual(96 * 96);
    for (const slot of exterior.facadeSlots) {
      expect(slot.rect.x).toBeGreaterThanOrEqual(0);
      expect(slot.rect.y).toBeGreaterThanOrEqual(0);
      expect(slot.rect.x + slot.rect.width).toBeLessThanOrEqual(exterior.world.width);
      expect(slot.rect.y + slot.rect.height).toBeLessThanOrEqual(exterior.world.height);
    }
    // 主路 y=640..768 紧邻前坪南侧：前坪最低 y=768 不在主路内。
    expect(exterior.frontage.y).toBe(768);
    // 场景区域 world 尺寸与本定义一致（scene_old_street 64×48 格 × 32）。
    const street = PRODUCTION_GAME_CONFIG.getRegion("scene_old_street");
    expect(exterior.world.width).toBe(street.gridWidth * street.tileSize);
    expect(exterior.world.height).toBe(street.gridHeight * street.tileSize);
  });
});

describe("TASK-011A/012D 布局资源加载、校验与指纹边界", () => {
  it("布局定义/加载诊断不进入 configFingerprint：不含 layout 的旧 config 与含 layout 的生产 config 指纹相同", () => {
    const fingerprint = computeConfigFingerprint(PRODUCTION_GAME_CONFIG);
    // 布局 definitions（default-store-layout.json）不进指纹：改动它不会改变指纹。
    // 注意：locations/doors 等其它配置内容由 TASK-012A/B 调整时指纹会变，v02-alpha fixture 的
    // configFingerprint 由 fixture 测试单独守护（不在本断言里重复锁定）。
    const fingerprintData = collectConfigFingerprintData(PRODUCTION_GAME_CONFIG);
    expect(Object.keys(fingerprintData)).not.toContain("getStoreLayout");
    expect(Object.keys(fingerprintData)).not.toContain("getStoreLayoutDiagnostics");

    // 不提供布局资源 → 内置镜像回退（带诊断），指纹仍然完全一致。
    const { registry } = buildFromRaw((raw) => {
      raw.collections.delete(STORE_LAYOUT_RESOURCE_NAME);
    });
    expect(registry.getStoreLayoutDiagnostics().map((diagnostic) => diagnostic.code)).toEqual(["LAYOUT_RESOURCE_MISSING_BUILTIN_FALLBACK"]);
    expect(canonicalJson(registry.getStoreLayout())).toBe(canonicalJson(PRODUCTION_GAME_CONFIG.getStoreLayout()));
    expect(computeConfigFingerprint(registry)).toBe(fingerprint);

    // 改动布局默认实例/槽位不影响指纹（布局变化由读档布局校验回退默认 + 诊断处理，而不是整档拒绝）。
    const { registry: changedRegistry } = buildFromRaw((raw) => {
      const layout = raw.collections.get(STORE_LAYOUT_RESOURCE_NAME) as { defaultLayout: { instances: Array<{ id: string; gridY: number }> } };
      layout.defaultLayout.instances.find((instance) => instance.id === "shelf_daily_main")!.gridY = 20;
      layout.defaultLayout.instances.find((instance) => instance.id === "ext_default_plant")!.gridY = 4;
    });
    expect(computeConfigFingerprint(changedRegistry)).toBe(fingerprint);
    expect(changedRegistry.getStoreLayout().defaultLayout.instances.find((instance) => instance.id === "ext_default_plant")!.gridY).toBe(4);
  });

  it("布局资源缺失 → 内置镜像 + 诊断；提供但不合法 → ConfigValidationError（fail-fast，不静默修复）", () => {
    const missing = buildFromRaw((raw) => {
      raw.collections.delete(STORE_LAYOUT_RESOURCE_NAME);
    }).registry;
    expect(missing.getStoreLayoutDiagnostics()).toHaveLength(1);
    expect(missing.getStoreLayoutDiagnostics()[0]!.code).toBe("LAYOUT_RESOURCE_MISSING_BUILTIN_FALLBACK");
    expect(missing.getStoreLayoutDiagnostics()[0]!.issues).toEqual([]);
    expect(missing.getStoreLayout().modules).toHaveLength(34);

    expectConfigError(() => buildFromRaw((raw) => {
      (raw.collections.get(STORE_LAYOUT_RESOURCE_NAME) as Record<string, unknown>).schemaVersion = 1;
    }).registry, "LAYOUT_DEFINITION_UNSUPPORTED_SCHEMA");
    expectConfigError(() => buildFromRaw((raw) => {
      (raw.collections.get(STORE_LAYOUT_RESOURCE_NAME) as Record<string, unknown>).gridSize = 8;
    }).registry, "LAYOUT_DEFINITION_GRID_MISMATCH");
    expectConfigError(() => buildFromRaw((raw) => {
      ((raw.collections.get(STORE_LAYOUT_RESOURCE_NAME) as Record<string, unknown>).world as Record<string, unknown>).height = 720;
    }).registry, "LAYOUT_WORLD_MISMATCH_REGION");
    // 缺少 exterior 块。
    expectConfigError(() => buildFromRaw((raw) => {
      delete (raw.collections.get(STORE_LAYOUT_RESOURCE_NAME) as Record<string, unknown>).exterior;
    }).registry, "LAYOUT_MISSING_FIELD");

    // 货架目录引用不存在的类别 / 货架容器。
    expectConfigError(() => buildFromRaw((raw) => {
      const layout = raw.collections.get(STORE_LAYOUT_RESOURCE_NAME) as { modules: Array<{ id: string; productCategories?: string[] }> };
      layout.modules.find((entry) => entry.id === "shelf_snacks")!.productCategories = ["category_missing"];
    }).registry, "LAYOUT_DEFINITION_UNKNOWN_CATEGORY_REFERENCE");
    expectConfigError(() => buildFromRaw((raw) => {
      const layout = raw.collections.get(STORE_LAYOUT_RESOURCE_NAME) as { modules: Array<{ id: string; shelfContainerId?: string }> };
      layout.modules.find((entry) => entry.id === "shelf_snacks")!.shelfContainerId = "shop_shelf_missing";
    }).registry, "LAYOUT_DEFINITION_UNKNOWN_SHELF_CONTAINER_REFERENCE");

    // 默认布局越界 / 浮点坐标 / 未知模块 / 缺 exterior → 作为布局资源非法 fail-fast。
    expectConfigError(() => buildFromRaw((raw) => {
      const layout = raw.collections.get(STORE_LAYOUT_RESOURCE_NAME) as { defaultLayout: { instances: Array<{ id: string; gridX: number }> } };
      layout.defaultLayout.instances.find((instance) => instance.id === "shelf_daily_main")!.gridX = 58;
    }).registry, "LAYOUT_DEFINITION_INVALID_DEFAULT_LAYOUT");
    expectConfigError(() => buildFromRaw((raw) => {
      const layout = raw.collections.get(STORE_LAYOUT_RESOURCE_NAME) as { defaultLayout: { instances: Array<Record<string, unknown>> } };
      layout.defaultLayout.instances.find((instance) => instance.id === "shelf_daily_main")!.gridX = 30.5;
    }).registry, "LAYOUT_DEFINITION_INVALID_DEFAULT_LAYOUT");
    expectConfigError(() => buildFromRaw((raw) => {
      const layout = raw.collections.get(STORE_LAYOUT_RESOURCE_NAME) as { defaultLayout: { instances: Array<Record<string, unknown>> } };
      layout.defaultLayout.instances.find((instance) => instance.id === "shelf_daily_main")!.catalogId = "shelf_unknown";
    }).registry, "LAYOUT_DEFINITION_INVALID_DEFAULT_LAYOUT");

    // 目录重复 id / footprint 非整数 / 未知装饰增益 kind。
    expectConfigError(() => buildFromRaw((raw) => {
      const layout = raw.collections.get(STORE_LAYOUT_RESOURCE_NAME) as { modules: Array<Record<string, unknown>> };
      layout.modules.push({ ...layout.modules[0] });
    }).registry, "LAYOUT_DEFINITION_DUPLICATE_MODULE_ID");
    expectConfigError(() => buildFromRaw((raw) => {
      const layout = raw.collections.get(STORE_LAYOUT_RESOURCE_NAME) as { modules: Array<{ id: string; footprint: Record<string, unknown> }> };
      layout.modules.find((entry) => entry.id === "shelf_snacks")!.footprint.cellsX = 1.5;
    }).registry, "LAYOUT_DEFINITION_INVALID_FOOTPRINT");
    expectConfigError(() => buildFromRaw((raw) => {
      const layout = raw.collections.get(STORE_LAYOUT_RESOURCE_NAME) as { modules: Array<{ id: string; effects: Array<Record<string, unknown>> }> };
      layout.modules.find((entry) => entry.id === "deco_warm_lamp")!.effects[0]!.kind = "global_teleport";
    }).registry, "LAYOUT_DEFINITION_INVALID_EFFECT");
  });

  it("TASK-012D exterior 资源校验：槽位/候选/前坪/默认选择非法均给出稳定问题码", () => {
    // 槽位锚点与 rect 不一致。
    expectConfigError(() => buildFromRaw((raw) => {
      const layout = raw.collections.get(STORE_LAYOUT_RESOURCE_NAME) as { exterior: { facadeSlots: Array<{ id: string; gridX: number }> } };
      layout.exterior.facadeSlots.find((slot) => slot.id === "signboard")!.gridX = 41;
    }).registry, "LAYOUT_DEFINITION_INVALID_FACADE_SLOT");
    // 槽位候选不存在 / facade 候选引用了不允许的槽位。
    expectConfigError(() => buildFromRaw((raw) => {
      const layout = raw.collections.get(STORE_LAYOUT_RESOURCE_NAME) as { exterior: { facadeSlots: Array<{ id: string; allowedCatalogIds: string[] }> } };
      layout.exterior.facadeSlots.find((slot) => slot.id === "awning")!.allowedCatalogIds = ["ext_awning_red", "ext_missing"];
    }).registry, "LAYOUT_DEFINITION_INVALID_FACADE_SLOT");
    expectConfigError(() => buildFromRaw((raw) => {
      const layout = raw.collections.get(STORE_LAYOUT_RESOURCE_NAME) as { modules: Array<{ id: string; slotIds: string[] }> };
      layout.modules.find((entry) => entry.id === "ext_sign_warm")!.slotIds = ["awning"];
    }).registry, "LAYOUT_DEFINITION_INVALID_FACADE_SLOT");
    // facade 候选 rotatable=true / footprint 与槽位不符。
    expectConfigError(() => buildFromRaw((raw) => {
      const layout = raw.collections.get(STORE_LAYOUT_RESOURCE_NAME) as { modules: Array<{ id: string; rotatable: boolean }> };
      layout.modules.find((entry) => entry.id === "ext_sign_warm")!.rotatable = true;
    }).registry, "LAYOUT_DEFINITION_INVALID_MODULE");
    expectConfigError(() => buildFromRaw((raw) => {
      const layout = raw.collections.get(STORE_LAYOUT_RESOURCE_NAME) as { modules: Array<{ id: string; footprint: { cellsX: number; cellsY: number } }> };
      layout.modules.find((entry) => entry.id === "ext_sign_warm")!.footprint = { cellsX: 4, cellsY: 2 };
    }).registry, "LAYOUT_DEFINITION_INVALID_FOOTPRINT");
    // 前坪 footprint 超过前坪尺寸。
    expectConfigError(() => buildFromRaw((raw) => {
      const layout = raw.collections.get(STORE_LAYOUT_RESOURCE_NAME) as { modules: Array<{ id: string; footprint: { cellsX: number; cellsY: number } }> };
      layout.modules.find((entry) => entry.id === "ext_bike")!.footprint = { cellsX: 24, cellsY: 9 };
    }).registry, "LAYOUT_DEFINITION_INVALID_FOOTPRINT");
    // 店外出现货架 → 目录非法。
    expectConfigError(() => buildFromRaw((raw) => {
      const layout = raw.collections.get(STORE_LAYOUT_RESOURCE_NAME) as { modules: Array<{ id: string; spaceId: string; area: string; kind: string }> };
      const sign = layout.modules.find((entry) => entry.id === "ext_sign_warm")!;
      sign.spaceId = "shop_floor";
      sign.area = "interior";
      sign.kind = "shelf";
    }).registry, "LAYOUT_DEFINITION_INVALID_MODULE");

    // exterior 几何：前坪与 storefront 重叠 / 门净空出前坪 / 门锚点不在净空。
    expectConfigError(() => buildFromRaw((raw) => {
      const layout = raw.collections.get(STORE_LAYOUT_RESOURCE_NAME) as { exterior: { storefront: { y: number } } };
      layout.exterior.storefront.y = 880; // 压到前坪 y=768..896
    }).registry, "LAYOUT_DEFINITION_INVALID_EXTERIOR");
    expectConfigError(() => buildFromRaw((raw) => {
      const layout = raw.collections.get(STORE_LAYOUT_RESOURCE_NAME) as { exterior: { doorClearance: { x: number; y: number } } };
      layout.exterior.doorClearance.x = 512;
      layout.exterior.doorClearance.y = 700; // 门净空越出前坪 y=768..896
    }).registry, "LAYOUT_DEFINITION_INVALID_EXTERIOR");
    expectConfigError(() => buildFromRaw((raw) => {
      const layout = raw.collections.get(STORE_LAYOUT_RESOURCE_NAME) as { exterior: { doorApproach: { x: number } } };
      layout.exterior.doorApproach.x = 600; // 不在净空 x=656..752 内
    }).registry, "LAYOUT_DEFINITION_INVALID_EXTERIOR");

    // 默认布局：facade 默认选择与槽位 defaultCatalogId 不一致 / 默认形态缺 exterior。
    expectConfigError(() => buildFromRaw((raw) => {
      const layout = raw.collections.get(STORE_LAYOUT_RESOURCE_NAME) as { defaultLayout: { instances: Array<{ id: string; catalogId: string }> } };
      layout.defaultLayout.instances.find((instance) => instance.id === "facade_signboard")!.catalogId = "ext_sign_lightbox";
    }).registry, "LAYOUT_DEFINITION_INVALID_DEFAULT_LAYOUT");
    expectConfigError(() => buildFromRaw((raw) => {
      const layout = raw.collections.get(STORE_LAYOUT_RESOURCE_NAME) as { defaultLayout: { instances: Array<{ area: string; spaceId: string }> } };
      layout.defaultLayout.instances = layout.defaultLayout.instances.filter((instance) => instance.area === "interior");
    }).registry, "LAYOUT_DEFINITION_INVALID_DEFAULT_LAYOUT");
    // 默认前坪模块压门净空。
    expectConfigError(() => buildFromRaw((raw) => {
      const layout = raw.collections.get(STORE_LAYOUT_RESOURCE_NAME) as { defaultLayout: { instances: Array<{ id: string; gridX: number; gridY: number }> } };
      const plant = layout.defaultLayout.instances.find((instance) => instance.id === "ext_default_plant")!;
      plant.gridX = 10; // world x=512+160=672..704 → 压 x=656..752
      plant.gridY = 1;
    }).registry, "LAYOUT_DEFINITION_INVALID_DEFAULT_LAYOUT");
  });

  it("LoadGameConfig 额外读取 default-store-layout.json；读取失败回退内置并带原因诊断", async () => {
    const source = readProductionConfigRaw();
    const collections = new Map<string, unknown>([...source.collections].filter(([name]) => name !== STORE_LAYOUT_RESOURCE_NAME));

    class ExtraLayoutSource implements ConfigSource {
      public constructor(private readonly layout: unknown, private readonly failLayout: boolean) {}
      public async loadCollection(collectionName: string): Promise<unknown> {
        if (collectionName === "manifest") return source.manifest;
        if (collectionName === STORE_LAYOUT_RESOURCE_NAME) {
          if (this.failLayout) throw new Error("resource default-store-layout missing");
          return this.layout;
        }
        if (!collections.has(collectionName)) throw new Error(`Missing ${collectionName}`);
        return collections.get(collectionName);
      }
    }

    const loaded = await new LoadGameConfig(new ExtraLayoutSource(productionLayoutRaw(), false)).execute();
    expect(loaded.getStoreLayoutDiagnostics()).toEqual([]);
    expect(canonicalJson(loaded.getStoreLayout())).toBe(canonicalJson(PRODUCTION_GAME_CONFIG.getStoreLayout()));

    const fallback = await new LoadGameConfig(new ExtraLayoutSource(undefined, true)).execute();
    expect(fallback.getStoreLayoutDiagnostics()).toHaveLength(1);
    expect(fallback.getStoreLayoutDiagnostics()[0]!.code).toBe("LAYOUT_RESOURCE_MISSING_BUILTIN_FALLBACK");
    expect(fallback.getStoreLayoutDiagnostics()[0]!.message).toContain("resource default-store-layout missing");
    expect(canonicalJson(fallback.getStoreLayout())).toBe(canonicalJson(PRODUCTION_GAME_CONFIG.getStoreLayout()));

    const invalid = productionLayoutRaw();
    (invalid.modules as Array<Record<string, unknown>>)[0]!.footprint = { cellsX: 0, cellsY: 4 };
    let caught: unknown;
    try {
      await new LoadGameConfig(new ExtraLayoutSource(invalid, false)).execute();
    } catch (error: unknown) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(ConfigValidationError);
    expect((caught as ConfigValidationError).issues.some((issue) => issue.collection === STORE_LAYOUT_RESOURCE_NAME)).toBe(true);
  });

  it("validateStoreLayoutResource 对目录/固定区域/默认布局的非法输入给出稳定问题码", () => {
    const base = productionLayoutRaw() as {
      fixedRegions: Array<Record<string, unknown>>;
      modules: Array<Record<string, unknown>>;
      defaultLayout: { instances: Array<Record<string, unknown>> };
    };
    const definitions: StoreLayoutDefinition[] = [];
    const collect = (mutate: (raw: typeof base) => void): string[] => {
      const raw = clone(base);
      mutate(raw);
      const result = validateStoreLayoutResource(raw);
      if (result.definition !== null) definitions.push(result.definition);
      return result.issues.map((issue) => issue.code);
    };
    expect(collect((raw) => { raw.fixedRegions = []; })).toContain("LAYOUT_DEFINITION_INVALID_FIXED_REGIONS");
    expect(collect((raw) => { raw.modules = []; })).toContain("LAYOUT_DEFINITION_INVALID_MODULES");
    expect(collect((raw) => { raw.fixedRegions[0]!.kind = "portal"; })).toContain("LAYOUT_DEFINITION_INVALID_FIXED_REGION");
    expect(collect((raw) => { delete raw.fixedRegions[0]!.rect; })).toContain("LAYOUT_DEFINITION_INVALID_FIXED_REGION");
    expect(collect((raw) => { raw.modules.find((entry) => entry.id === "deco_warm_lamp")!.rotatable = "yes"; })).toContain("LAYOUT_DEFINITION_INVALID_MODULE");
    expect(collect((raw) => { (raw.modules.find((entry) => entry.id === "deco_warm_lamp")!.effects as Array<{ capBps: number }>)[0]!.capBps = 100; })).toContain("LAYOUT_DEFINITION_INVALID_EFFECT");
    expect(collect((raw) => { raw.defaultLayout.instances.push(clone(raw.defaultLayout.instances[0]!)); })).toContain("LAYOUT_DEFINITION_INVALID_DEFAULT_LAYOUT");
    expect(collect((raw) => { (raw as unknown as Record<string, unknown>).extra = 1; })).toContain("LAYOUT_UNKNOWN_FIELD");
    // 以上全部非法输入都不得产出 definition；合法原始资源仍能解析。
    expect(definitions).toHaveLength(0);
    expect(validateStoreLayoutResource(base).definition).not.toBeNull();
    const duplicated = clone(base);
    duplicated.defaultLayout.instances.push(clone(duplicated.defaultLayout.instances[0]!));
    const dupResult = validateStoreLayoutResource(duplicated);
    expect(dupResult.definition).toBeNull();
    expect(dupResult.issues.some((issue) => issue.path.startsWith("$.defaultLayout") && issue.message.includes("LAYOUT_DUPLICATE_ID"))).toBe(true);
  });
});

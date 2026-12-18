import { describe, expect, it } from "vitest";
import type { ConfigSource } from "../../../assets/scripts/application/config/ConfigSource";
import { LoadGameConfig } from "../../../assets/scripts/application/config/LoadGameConfig";
import { findNearestInteractionTarget } from "../../../assets/scripts/application/world/InteractionTarget";
import { WorldNavigation } from "../../../assets/scripts/application/world/WorldNavigation";
import type { ItemDefinition } from "../../../assets/scripts/domain/config/ConfigTypes";
import {
  buildGameConfigRegistry,
  ConfigValidationError,
} from "../../../assets/scripts/domain/config/ConfigValidator";
import {
  createTestSession,
  readProductionConfigRaw,
  TEST_GAME_CONFIG,
} from "../../fixtures/config/ProductionConfigFixture";

interface RawBundle {
  manifest: Record<string, unknown>;
  collections: Map<string, Record<string, unknown>>;
}

function cloneProductionBundle(): RawBundle {
  const raw = readProductionConfigRaw();
  const manifest = JSON.parse(JSON.stringify(raw.manifest)) as Record<string, unknown>;
  const collections = new Map<string, Record<string, unknown>>();
  for (const [name, value] of raw.collections) {
    collections.set(name, JSON.parse(JSON.stringify(value)) as Record<string, unknown>);
  }
  return { manifest, collections };
}

function itemsOf(bundle: RawBundle): Array<Record<string, unknown>> {
  return (bundle.collections.get("items") as { items: Array<Record<string, unknown>> }).items;
}

function locationsOf(bundle: RawBundle): Array<Record<string, unknown>> {
  return (bundle.collections.get("locations") as { locations: Array<Record<string, unknown>> }).locations;
}

function expectConfigError(action: () => unknown, code: string, collection?: string): ConfigValidationError {
  try {
    action();
  } catch (error: unknown) {
    expect(error).toBeInstanceOf(ConfigValidationError);
    const validationError = error as ConfigValidationError;
    expect(
      validationError.issues.some(
        (issue) => issue.code === code && (collection === undefined || issue.collection === collection),
      ),
      validationError.message,
    ).toBe(true);
    return validationError;
  }
  throw new Error(`Expected ConfigValidationError ${code}`);
}

class MemoryConfigSource implements ConfigSource {
  public constructor(
    private readonly manifest: unknown,
    private readonly collections: ReadonlyMap<string, unknown>,
  ) {}

  public async loadCollection(collectionName: string): Promise<unknown> {
    if (collectionName === "manifest") {
      return this.manifest;
    }
    if (!this.collections.has(collectionName)) {
      throw new Error(`Missing file: ${collectionName}.json`);
    }
    return this.collections.get(collectionName);
  }
}

describe("TASK-004 配置校验与错误处理", () => {
  it("C03 缺失配置集合文件时报告文件/集合，不返回残缺注册表", async () => {
    const bundle = cloneProductionBundle();
    bundle.collections.delete("items");
    const source = new MemoryConfigSource(bundle.manifest, bundle.collections);
    let caught: unknown;
    try {
      await new LoadGameConfig(source).execute();
    } catch (error: unknown) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(ConfigValidationError);
    expect((caught as ConfigValidationError).issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ collection: "items", code: "COLLECTION_LOAD_FAILED" }),
      ]),
    );
  });

  it("C04 拒绝不支持的 schemaVersion（manifest 与集合文件）", () => {
    const manifestBundle = cloneProductionBundle();
    manifestBundle.manifest.schemaVersion = 2;
    expectConfigError(() => buildGameConfigRegistry(manifestBundle.manifest, manifestBundle.collections), "UNSUPPORTED_SCHEMA_VERSION", "manifest");

    const collectionBundle = cloneProductionBundle();
    (collectionBundle.collections.get("items") as Record<string, unknown>).schemaVersion = 2;
    expectConfigError(() => buildGameConfigRegistry(collectionBundle.manifest, collectionBundle.collections), "UNSUPPORTED_SCHEMA_VERSION", "items");
  });

  it("manifest 拒绝重复集合、未知集合、缺失必要集合与非法内容版本", () => {
    const unknown = cloneProductionBundle();
    (unknown.manifest.collections as unknown[]).push("npc_profiles");
    expectConfigError(() => buildGameConfigRegistry(unknown.manifest, unknown.collections), "UNKNOWN_COLLECTION", "manifest");

    const duplicate = cloneProductionBundle();
    (duplicate.manifest.collections as unknown[]).push("items");
    expectConfigError(() => buildGameConfigRegistry(duplicate.manifest, duplicate.collections), "DUPLICATE_COLLECTION", "manifest");

    const missing = cloneProductionBundle();
    (missing.manifest.collections as unknown[]).pop();
    expectConfigError(() => buildGameConfigRegistry(missing.manifest, missing.collections), "MISSING_COLLECTION", "manifest");

    const badVersion = cloneProductionBundle();
    badVersion.manifest.contentVersion = "not-a-version";
    expectConfigError(() => buildGameConfigRegistry(badVersion.manifest, badVersion.collections), "INVALID_CONTENT_VERSION", "manifest");
  });

  it("C05 拒绝重复商品 ID", () => {
    const bundle = cloneProductionBundle();
    const items = itemsOf(bundle);
    items.push({ ...items[0] });
    expectConfigError(() => buildGameConfigRegistry(bundle.manifest, bundle.collections), "DUPLICATE_ID", "items");
  });

  it("C06 拒绝不存在的商品类别引用", () => {
    const bundle = cloneProductionBundle();
    itemsOf(bundle)[0]!.categoryId = "category_missing";
    expectConfigError(() => buildGameConfigRegistry(bundle.manifest, bundle.collections), "UNKNOWN_CATEGORY_REFERENCE", "items");
  });

  it("C07 拒绝不存在的供应商引用", () => {
    const bundle = cloneProductionBundle();
    itemsOf(bundle)[0]!.supplierIds = ["supplier_missing"];
    expectConfigError(() => buildGameConfigRegistry(bundle.manifest, bundle.collections), "UNKNOWN_SUPPLIER_REFERENCE", "items");
  });

  it("C08 拒绝负数、小数或非数值金额", () => {
    for (const illegal of [-1, 1.5, "110", null]) {
      const bundle = cloneProductionBundle();
      itemsOf(bundle)[0]!.basePurchasePriceCents = illegal;
      expectConfigError(() => buildGameConfigRegistry(bundle.manifest, bundle.collections), "INVALID_MONEY", "items");
    }
  });

  it("C09 拒绝不存在的设备或店铺等级引用", () => {
    const equipment = cloneProductionBundle();
    itemsOf(equipment)[0]!.requiredEquipmentIds = ["equipment_missing"];
    expectConfigError(() => buildGameConfigRegistry(equipment.manifest, equipment.collections), "UNKNOWN_EQUIPMENT_REFERENCE", "items");

    const level = cloneProductionBundle();
    itemsOf(level)[0]!.unlockShopLevel = 99;
    expectConfigError(() => buildGameConfigRegistry(level.manifest, level.collections), "UNKNOWN_SHOP_LEVEL_REFERENCE", "items");
  });

  it("C10 复用 RegionRegistry 校验地图出口目标与区域引用", () => {
    const bundle = cloneProductionBundle();
    const shop = locationsOf(bundle)[0]!;
    const exits = shop.exits as Array<Record<string, unknown>>;
    exits[0]!.targetRegionId = "scene_missing";
    const error = expectConfigError(() => buildGameConfigRegistry(bundle.manifest, bundle.collections), "INVALID_REGION_REGISTRY", "locations");
    expect(error.message).toContain("scene_missing");
  });

  it("C11 拒绝位于障碍内或边界外的出生点", () => {
    const inside = cloneProductionBundle();
    const shop = locationsOf(inside)[0]!;
    const spawns = shop.spawns as Array<Record<string, unknown>>;
    spawns[0]!.position = { x: 200, y: 450 };
    expectConfigError(() => buildGameConfigRegistry(inside.manifest, inside.collections), "INVALID_REGION_REGISTRY", "locations");

    const outside = cloneProductionBundle();
    const shopOutside = locationsOf(outside)[0]!;
    (shopOutside.spawns as Array<Record<string, unknown>>)[0]!.position = { x: -1, y: 150 };
    expectConfigError(() => buildGameConfigRegistry(outside.manifest, outside.collections), "INVALID_REGION_REGISTRY", "locations");
  });

  it("C12 查询结果冻结，任何修改尝试都不会改变注册表内部状态", () => {
    const registry = TEST_GAME_CONFIG;
    const items = registry.getItems();
    const first = registry.getItem("item_bottled_water");
    expect(Object.isFrozen(items)).toBe(true);
    expect(Object.isFrozen(first)).toBe(true);
    expect(Object.isFrozen(first.tags)).toBe(true);
    expect(() => (items as ItemDefinition[]).push(first)).toThrow();
    expect(() => {
      (first as { name: string }).name = "被篡改";
    }).toThrow();
    expect(registry.getItemCount()).toBe(10);
    expect(registry.getItem("item_bottled_water").name).toBe("瓶装矿泉水");
    expect(registry.getItems()).toHaveLength(10);
  });

  it("C13 实验 A：fixture 新增铅笔商品无需修改商品系统代码，注册表可查询且数量增加", () => {
    const bundle = cloneProductionBundle();
    const items = itemsOf(bundle);
    items.push({
      id: "item_pencil",
      name: "铅笔",
      categoryId: "category_stationery",
      tags: ["stationery", "writing", "student"],
      unit: "支",
      basePurchasePriceCents: 50,
      referenceRetailPriceCents: 100,
      unlockShopLevel: 1,
      requiredEquipmentIds: [],
      supplierIds: ["supplier_market"],
      shelfType: "general",
      shelfLifeDays: null,
      seasonTags: [],
      festivalIds: [],
      assetKey: "placeholder_item",
    });
    const suppliers = (bundle.collections.get("suppliers") as { suppliers: Array<Record<string, unknown>> }).suppliers;
    (suppliers[0]!.itemIds as string[]).push("item_pencil");
    const extended = buildGameConfigRegistry(bundle.manifest, bundle.collections);
    expect(extended.getItemCount()).toBe(11);
    expect(extended.getItem("item_pencil")).toMatchObject({
      name: "铅笔",
      categoryId: "category_stationery",
      basePurchasePriceCents: 50,
      referenceRetailPriceCents: 100,
    });
    expect(extended.getSupplier("supplier_market").itemIds).toContain("item_pencil");
    // 实验只在 fixture 的深拷贝中进行，正式十种商品数据保持不变。
    expect(TEST_GAME_CONFIG.getItemCount()).toBe(10);
    expect(() => TEST_GAME_CONFIG.getItem("item_pencil")).toThrow();
  });

  it("C14 实验 B：仅改 fixture 的地图配置，通用碰撞与交互检测使用新位置", () => {
    const bundle = cloneProductionBundle();
    const shop = locationsOf(bundle)[0]!;
    const obstacles = shop.obstacles as Array<Record<string, unknown>>;
    const shelf = obstacles.find((obstacle) => obstacle.id === "shelf_snacks");
    expect(shelf).toBeDefined();
    if (shelf !== undefined) shelf.x = 160;
    const interactions = shop.interactions as Array<Record<string, unknown>>;
    const snackInteraction = interactions.find((interaction) => interaction.id === "shop_shelf_snacks");
    expect(snackInteraction).toBeDefined();
    if (snackInteraction !== undefined) snackInteraction.position = { x: 250, y: 300 };
    const modified = buildGameConfigRegistry(bundle.manifest, bundle.collections);

    expect(modified.getRegion("scene_shop").obstacles.find((obstacle) => obstacle.id === "shelf_snacks")?.x).toBe(160);
    expect(findNearestInteractionTarget(modified.getRegion("scene_shop"), { x: 250, y: 300 })?.target.id).toBe("shop_shelf_snacks");
    expect(findNearestInteractionTarget(TEST_GAME_CONFIG.getRegion("scene_shop"), { x: 250, y: 300 })).toBeNull();

    const location = { regionId: "scene_shop", position: { x: 145, y: 390 }, facing: "down" as const };
    const modifiedNavigation = new WorldNavigation(
      createTestSession({ randomSeed: 0x12345678 }),
      modified.getRegionRegistry(),
      { moveSpeedUnitsPerSecond: modified.getBalance().moveSpeedUnitsPerSecond, initialLocation: location },
    );
    const moved = modifiedNavigation.movePlayer({ x: 0, y: 1 }, 0.5);
    expect(moved.blocked).toBe(false);
    // TASK-006A 正式移速 192：0.5 秒移动 96 单位（历史 TEST_GAME_CONFIG 仍显式固定 128）。
    expect(moved.position.y).toBeCloseTo(486, 6);

    const originalNavigation = new WorldNavigation(
      createTestSession({ randomSeed: 0x12345678 }),
      TEST_GAME_CONFIG.getRegionRegistry(),
      { moveSpeedUnitsPerSecond: TEST_GAME_CONFIG.getBalance().moveSpeedUnitsPerSecond, initialLocation: location },
    );
    const blocked = originalNavigation.movePlayer({ x: 0, y: 1 }, 0.5);
    expect(blocked.blocked).toBe(true);
    expect(blocked.position.y).toBeCloseTo(410, 6);
    expect(TEST_GAME_CONFIG.getRegion("scene_shop").obstacles.find((obstacle) => obstacle.id === "shelf_snacks")?.x).toBe(140);
  });
});

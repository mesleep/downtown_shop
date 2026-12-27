import { describe, expect, it } from "vitest";
import type { ConfigSource } from "../../../assets/scripts/application/config/ConfigSource";
import { LoadGameConfig } from "../../../assets/scripts/application/config/LoadGameConfig";
import { findNearestInteractionTarget } from "../../../assets/scripts/application/world/InteractionTarget";
import { drivePlayer } from "../../fixtures/motion/PlayerMotionTestHelper";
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

/** 旧版 exits 形状（无 doors）：位置为门前站位锚点、displayName 为提示语；用于验证兼容迁移。 */
const LEGACY_EXITS: Record<string, Array<Record<string, unknown>>> = {
  scene_shop: [
    {
      id: "shop_to_street", position: { x: 480, y: 104 }, interactionRadius: 56, displayName: "回到老街",
      targetRegionId: "scene_old_street", targetSpawnId: "street_from_shop",
    },
  ],
  scene_old_street: [
    {
      id: "street_to_shop", position: { x: 704, y: 880 }, interactionRadius: 52, displayName: "进入小城杂货店",
      targetRegionId: "scene_shop", targetSpawnId: "shop_from_street",
    },
    {
      id: "street_to_market", position: { x: 1344, y: 400 }, interactionRadius: 52, displayName: "进入农贸批发部",
      targetRegionId: "scene_market", targetSpawnId: "market_from_street",
    },
  ],
  scene_market: [
    {
      id: "market_to_street", position: { x: 104, y: 416 }, interactionRadius: 56, displayName: "回到老街",
      targetRegionId: "scene_old_street", targetSpawnId: "street_from_market",
    },
  ],
};

function convertToLegacyExits(bundle: RawBundle): void {
  for (const location of locationsOf(bundle)) {
    const regionId = String(location.id);
    delete location.doors;
    location.exits = (LEGACY_EXITS[regionId] ?? []).map((exit) => ({
      ...exit,
      position: { ...(exit.position as Record<string, number>) },
    }));
  }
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

  it("C10 复用 RegionRegistry 校验门目标区域/出生点与互指配对", () => {
    const bundle = cloneProductionBundle();
    const shop = locationsOf(bundle)[0]!;
    const doors = shop.doors as Array<Record<string, unknown>>;
    doors[0]!.targetRegionId = "scene_missing";
    const error = expectConfigError(() => buildGameConfigRegistry(bundle.manifest, bundle.collections), "INVALID_REGION_REGISTRY", "locations");
    expect(error.message).toContain("scene_missing");

    const unpaired = cloneProductionBundle();
    (locationsOf(unpaired)[0]!.doors as Array<Record<string, unknown>>)[0]!.targetDoorId = "missing_door";
    expectConfigError(() => buildGameConfigRegistry(unpaired.manifest, unpaired.collections), "INVALID_REGION_REGISTRY", "locations");
  });

  it("C10b 旧版 exits（无 doors）规范化为真实门：默认几何/朝向/美术/启用，自动配对并派生 exits", () => {
    const bundle = cloneProductionBundle();
    convertToLegacyExits(bundle);
    const legacy = buildGameConfigRegistry(bundle.manifest, bundle.collections);
    const expectedPairs: Record<string, string> = {
      shop_to_street: "street_to_shop",
      street_to_shop: "shop_to_street",
      street_to_market: "market_to_street",
      market_to_street: "street_to_market",
    };
    // roads 与旧版 exits 互不影响：街道道路保留，自店/市场本就没有 roads。
    expect(legacy.getRegion("scene_old_street").roads).toEqual(TEST_GAME_CONFIG.getRegion("scene_old_street").roads);
    expect(legacy.getRegion("scene_shop").roads ?? []).toEqual([]);
    expect(legacy.getRegion("scene_market").roads ?? []).toEqual([]);
    for (const region of legacy.getRegions()) {
      expect(region.doors).toHaveLength(LEGACY_EXITS[region.id]!.length);
      for (const door of region.doors) {
        // 旧版没有的字段使用可调整默认值。
        expect(door).toMatchObject({
          width: 64, height: 64, facing: "up", artId: "door.legacy.outside", enabled: true,
        });
        const legacyExit = LEGACY_EXITS[region.id]!.find((exit) => exit.id === door.id)!;
        expect(door.prompt).toBe(legacyExit.displayName);
        expect(door.x).toBe((legacyExit.position as { x: number }).x);
        expect(door.y).toBe((legacyExit.position as { y: number }).y);
        expect(door.interactionRadius).toBe(legacyExit.interactionRadius);
        expect(door.targetDoorId).toBe(expectedPairs[door.id]);
      }
      expect(region.exits).toHaveLength(region.doors.length);
      for (const exit of region.exits) {
        expect(exit.door?.id).toBe(exit.id);
        expect(exit.position).toEqual({ x: exit.door!.x, y: exit.door!.y });
        expect(exit.interactionRadius).toBe(exit.door!.interactionRadius);
        // displayName = 目标区域展示名；旧版 displayName 作为门 prompt 保留在 door.prompt。
        expect(exit.displayName).toBe(legacy.getRegion(exit.targetRegionId).displayName);
        expect(exit.door!.prompt).toBe(
          LEGACY_EXITS[region.id]!.find((legacy) => legacy.id === exit.id)!.displayName,
        );
      }
    }
    expect(legacy.getRegion("scene_market").doors[0]).toMatchObject({
      id: "market_to_street", x: 104, y: 416, interactionRadius: 56,
      targetRegionId: "scene_old_street", targetSpawnId: "street_from_market", targetDoorId: "street_to_market",
    });

    // 单向/缺反向的旧版出口不能静默生成单程门：比如批发部回街的 exit 找不到老街反向出口时整张配置被拒绝。
    const oneWay = cloneProductionBundle();
    convertToLegacyExits(oneWay);
    const street = locationsOf(oneWay)[1]!;
    street.exits = (street.exits as Array<Record<string, unknown>>).filter((exit) => exit.id !== "street_to_market");
    const error = expectConfigError(() => buildGameConfigRegistry(oneWay.manifest, oneWay.collections), "INVALID_LEGACY_EXIT_PAIRING", "locations");
    expect(error.message).toContain("market_to_street");
  });

  it("C10c 拒绝非法 doors/roads 字段：混用 exits、未知字段、非法门字段与越界/越界道路", () => {
    const mixed = cloneProductionBundle();
    locationsOf(mixed)[0]!.exits = [LEGACY_EXITS.scene_shop![0]!];
    expectConfigError(() => buildGameConfigRegistry(mixed.manifest, mixed.collections), "CONFLICTING_PORTAL_SOURCE", "locations");

    // 既没有 doors 也没有旧版 exits：区域没有出入口来源，拒绝（而不是静默生成空门列表）。
    const noPortals = cloneProductionBundle();
    delete locationsOf(noPortals)[0]!.doors;
    expectConfigError(() => buildGameConfigRegistry(noPortals.manifest, noPortals.collections), "INVALID_COLLECTION", "locations");

    const unknownDoorField = cloneProductionBundle();
    (locationsOf(unknownDoorField)[0]!.doors as Array<Record<string, unknown>>)[0]!.clickable = true;
    expectConfigError(() => buildGameConfigRegistry(unknownDoorField.manifest, unknownDoorField.collections), "UNKNOWN_FIELD", "locations");

    const invalidDoorFields: ReadonlyArray<readonly [string, unknown, string]> = [
      ["facing", "north", "INVALID_ENUM"],
      ["width", 64.5, "INVALID_SIZE"],
      ["height", 0, "INVALID_SIZE"],
      ["interactionRadius", 0, "INVALID_RADIUS"],
      ["enabled", "true", "INVALID_TYPE"],
      ["x", -1, "INVALID_POSITION"],
      ["targetDoorId", "Bad-ID", "INVALID_ID"],
    ];
    for (const [field, value, code] of invalidDoorFields) {
      const bundle = cloneProductionBundle();
      (locationsOf(bundle)[0]!.doors as Array<Record<string, unknown>>)[0]![field] = value;
      expectConfigError(() => buildGameConfigRegistry(bundle.manifest, bundle.collections), code, "locations");
    }

    // 门点击热区越出世界：锚点 x=10 时向左 32px 的接近区为负。
    const doorOut = cloneProductionBundle();
    (locationsOf(doorOut)[1]!.doors as Array<Record<string, unknown>>)[0]!.x = 10;
    expectConfigError(() => buildGameConfigRegistry(doorOut.manifest, doorOut.collections), "DOOR_OUT_OF_BOUNDS", "locations");

    // 门前站位落在建筑障碍内：由 RegionRegistry 拒绝。
    const anchorBlocked = cloneProductionBundle();
    const blockedDoor = (locationsOf(anchorBlocked)[1]!.doors as Array<Record<string, unknown>>)[0]!;
    blockedDoor.x = 704;
    blockedDoor.y = 920;
    expectConfigError(() => buildGameConfigRegistry(anchorBlocked.manifest, anchorBlocked.collections), "INVALID_REGION_REGISTRY", "locations");

    const unknownRoadField = cloneProductionBundle();
    (locationsOf(unknownRoadField)[1]!.roads as Array<Record<string, unknown>>)[0]!.collision = false;
    expectConfigError(() => buildGameConfigRegistry(unknownRoadField.manifest, unknownRoadField.collections), "UNKNOWN_FIELD", "locations");

    const invalidRoadFields: ReadonlyArray<readonly [string, unknown, string]> = [
      ["x", -1, "INVALID_POSITION"],
      ["y", 1.5, "INVALID_POSITION"],
      ["width", 0, "INVALID_SIZE"],
      ["height", "128", "INVALID_SIZE"],
    ];
    for (const [field, value, code] of invalidRoadFields) {
      const bundle = cloneProductionBundle();
      (locationsOf(bundle)[1]!.roads as Array<Record<string, unknown>>)[0]![field] = value;
      expectConfigError(() => buildGameConfigRegistry(bundle.manifest, bundle.collections), code, "locations");
    }

    const roadOut = cloneProductionBundle();
    const road = (locationsOf(roadOut)[1]!.roads as Array<Record<string, unknown>>)[0]!;
    road.x = 2000;
    road.width = 100;
    expectConfigError(() => buildGameConfigRegistry(roadOut.manifest, roadOut.collections), "ROAD_OUT_OF_BOUNDS", "locations");

    const badRoads = cloneProductionBundle();
    locationsOf(badRoads)[1]!.roads = {};
    expectConfigError(() => buildGameConfigRegistry(badRoads.manifest, badRoads.collections), "INVALID_COLLECTION", "locations");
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
    const moved = drivePlayer(modifiedNavigation, { x: 0, y: 1 }, 0.5);
    expect(moved.blocked).toBe(false);
    // TASK-015F-10：生产默认 160px/s 下从静止起步 0.5s = 6步加速(6.6667+2.6667) + 24步满速(64.0) = 73.3333px。
    expect(moved.position.y).toBeCloseTo(390 + 73.33333333333333, 5);

    const originalNavigation = new WorldNavigation(
      createTestSession({ randomSeed: 0x12345678 }),
      TEST_GAME_CONFIG.getRegionRegistry(),
      { moveSpeedUnitsPerSecond: TEST_GAME_CONFIG.getBalance().moveSpeedUnitsPerSecond, initialLocation: location },
    );
    const blocked = drivePlayer(originalNavigation, { x: 0, y: 1 }, 0.5);
    expect(blocked.blocked).toBe(true);
    expect(blocked.position.y).toBeCloseTo(410, 6);
    expect(TEST_GAME_CONFIG.getRegion("scene_shop").obstacles.find((obstacle) => obstacle.id === "shelf_snacks")?.x).toBe(140);
  });
});

import { describe, expect, it } from "vitest";
import { PRODUCTION_GAME_CONFIG, readProductionConfigRaw, TEST_GAME_CONFIG } from "../../fixtures/config/ProductionConfigFixture";
import { buildGameConfigRegistry } from "../../../assets/scripts/domain/config/ConfigValidator";

describe("TASK-004 正式内容文件校验", () => {
  it("C01/C02 实际 resources/configs 的 manifest 与全部必要集合加载成功", () => {
    const raw = readProductionConfigRaw();
    const registry = buildGameConfigRegistry(raw.manifest, raw.collections);
    expect(registry).toBeInstanceOf(Object);
    expect(registry.getContentVersion()).toBe("0.1.0");
    expect(registry.getManifest().collections).toEqual([
      "balance",
      "categories",
      "items",
      "suppliers",
      "equipment",
      "shop_levels",
      "shops",
      "locations",
      "customer_archetypes",
    "customer_spawn_rules",
    "customer_routes",
    "checkout_rules",
    "employees",
    "finance_rules",
    "growth_rules",
    ]);
    expect(registry.getCategories().map((record) => record.id)).toEqual([
      "category_food_and_drinks",
      "category_drinks",
      "category_snacks",
      "category_food",
      "category_education_and_office",
      "category_stationery",
    ]);
    expect(registry.getItemCount()).toBe(10);
    expect(registry.getSuppliers().map((record) => record.id)).toEqual(["supplier_market"]);
    expect(registry.getEquipment()).toHaveLength(2);
    expect(registry.getShopLevels().map((record) => record.level)).toEqual([1, 2]);
    expect(registry.getShops().map((record) => record.id)).toEqual(["shop_main"]);
    expect(registry.getPrimaryShop()).toMatchObject({
      regionId: "scene_shop",
      level: 1,
      initialEquipmentIds: ["equipment_basic_checkout"],
      warehouseContainerId: "warehouse_main",
      warehouseCapacity: 200,
      shelfCapacity: 40,
    });
    expect(registry.getRegions().map((record) => record.id)).toEqual([
      "scene_shop",
      "scene_old_street",
      "scene_market",
    ]);
  });

  it("正式十种商品的 ID、名称、类别、进价与参考售价与策划表一致", () => {
    const expected: readonly [string, string, string, number, number][] = [
      ["item_bottled_water", "瓶装矿泉水", "category_drinks", 110, 150],
      ["item_spicy_snack", "辣条", "category_snacks", 65, 100],
      ["item_instant_noodle", "袋装方便面", "category_food", 185, 250],
      ["item_potato_chips", "薯片", "category_snacks", 300, 400],
      ["item_biscuit", "饼干", "category_snacks", 210, 300],
      ["item_gel_pen", "中性笔", "category_stationery", 90, 150],
      ["item_exercise_book", "作业本", "category_stationery", 60, 100],
      ["item_boxed_milk", "盒装常温奶", "category_drinks", 210, 300],
      ["item_eraser", "橡皮", "category_stationery", 60, 100],
      ["item_chewing_gum", "口香糖", "category_snacks", 100, 150],
    ];
    for (const [id, name, categoryId, purchase, retail] of expected) {
      expect(TEST_GAME_CONFIG.getItem(id)).toMatchObject({
        name,
        categoryId,
        basePurchasePriceCents: purchase,
        referenceRetailPriceCents: retail,
        unlockShopLevel: 1,
        supplierIds: ["supplier_market"],
      });
    }
  });

  it("平衡参数与三张地图来自正式配置，供应商与采购交互点引用合法", () => {
    const balance = PRODUCTION_GAME_CONFIG.getBalance();
    expect(balance).toMatchObject({
      initialTime: { dayIndex: 0, minuteOfDay: 480 },
      realMillisecondsPerGameMinute: 625,
      initialFundsCents: 100000,
      moveSpeedUnitsPerSecond: 192,
      tileSize: 32,
      collisionHalfWidth: 14,
      collisionHalfHeight: 10,
      initialRegionId: "scene_shop",
      initialSpawnId: "shop_start",
    });
    expect(TEST_GAME_CONFIG.getRegion("scene_shop")).toMatchObject({ gridWidth: 30, gridHeight: 22 });
    expect(TEST_GAME_CONFIG.getRegion("scene_old_street")).toMatchObject({
      displayName: "老城街区",
      gridWidth: 64,
      gridHeight: 48,
    });
    expect(TEST_GAME_CONFIG.getRegion("scene_market")).toMatchObject({ gridWidth: 42, gridHeight: 26 });
    expect(TEST_GAME_CONFIG.getRegion("scene_old_street").doors.map((door) => door.id)).toEqual([
      "street_to_shop",
      "street_to_market",
    ]);
    expect(TEST_GAME_CONFIG.getRegion("scene_old_street").roads?.map((road) => road.id)).toEqual([
      "main_ew",
      "main_ns",
      "north_lane",
      "south_lane",
      "west_lane",
    ]);
    expect(TEST_GAME_CONFIG.getSupplier("supplier_market")).toMatchObject({
      name: "农贸市场批发商",
      regionId: "scene_market",
      interactionPointId: "supplier_market",
    });
    expect(TEST_GAME_CONFIG.getSupplier("supplier_market").itemIds).toHaveLength(10);
  });
});

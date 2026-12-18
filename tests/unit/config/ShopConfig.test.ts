import { describe, expect, it } from "vitest";
import { ConfigValidationError } from "../../../assets/scripts/domain/config/ConfigValidator";
import { buildTestConfigWith } from "../../fixtures/economy/EconomyFixture";

function expectIssue(action: () => unknown, code: string, collection = "shops"): void {
  try {
    action();
  } catch (error: unknown) {
    expect(error).toBeInstanceOf(ConfigValidationError);
    const validation = error as ConfigValidationError;
    expect(validation.issues.some((issue) => issue.code === code && issue.collection === collection), validation.message).toBe(true);
    return;
  }
  throw new Error(`Expected ConfigValidationError ${code}`);
}

function mutateShop(mutate: (shop: Record<string, unknown>) => void): () => unknown {
  return () => buildTestConfigWith((_manifest, collections) => {
    const shops = (collections.get("shops") as { shops: Array<Record<string, unknown>> }).shops;
    const first = shops[0];
    if (first === undefined) throw new Error("fixture has no shop");
    mutate(first);
  });
}

describe("TASK-005 shops.json 配置契约与引用校验", () => {
  it("正式门店引用有效等级/设备/区域/稳定货架交互点；非法引用分别拒绝", () => {
    expectIssue(mutateShop((shop) => { shop.level = 99; }), "INVALID_SHOP_LEVEL");
    expectIssue(
      () => buildTestConfigWith((_manifest, collections) => {
        const levels = collections.get("shop_levels") as { shop_levels: Array<Record<string, unknown>> };
        levels.shop_levels = levels.shop_levels.filter((record) => record.level !== 1);
      }),
      "UNKNOWN_SHOP_LEVEL_REFERENCE",
    );
    expectIssue(mutateShop((shop) => { shop.initialEquipmentIds = ["equipment_missing"]; }), "UNKNOWN_EQUIPMENT_REFERENCE");
    expectIssue(mutateShop((shop) => { shop.regionId = "scene_missing"; }), "UNKNOWN_REGION_REFERENCE");
    expectIssue(mutateShop((shop) => { shop.shelfContainerIds = ["shelf_missing"]; }), "UNKNOWN_INTERACTION_REFERENCE");
    // 货架绑定必须是该门店区域内 type=shelf 的交互点，不能拿收银台/仓库交互点冒充。
    expectIssue(mutateShop((shop) => { shop.shelfContainerIds = ["shop_checkout"]; }), "INVALID_INTERACTION_TYPE");
    expectIssue(mutateShop((shop) => { shop.shelfContainerIds = ["shop_storage"]; }), "INVALID_INTERACTION_TYPE");
  });

  it("仓库与货架容器 ID 必须独立且货架非空；门店 ID 唯一", () => {
    expectIssue(mutateShop((shop) => { shop.shelfContainerIds = ["warehouse_main"]; }), "DUPLICATE_CONTAINER_ID");
    expectIssue(mutateShop((shop) => { shop.shelfContainerIds = []; }), "INVALID_COLLECTION");
    expectIssue(mutateShop((shop) => { shop.id = "Bad ID"; }), "INVALID_ID");
    expectIssue(
      () => buildTestConfigWith((_manifest, collections) => {
        const shops = (collections.get("shops") as { shops: Array<Record<string, unknown>> }).shops;
        shops.push({ ...shops[0] });
      }),
      "DUPLICATE_ID",
    );
  });

  it("容量与价格边界必须为正安全整数；参考售价必须落在门店允许范围内", () => {
    expectIssue(mutateShop((shop) => { shop.warehouseCapacity = 0; }), "INVALID_CAPACITY");
    expectIssue(mutateShop((shop) => { shop.shelfCapacity = -1; }), "INVALID_CAPACITY");
    expectIssue(mutateShop((shop) => { shop.shelfCapacity = 1.5; }), "INVALID_CAPACITY");
    expectIssue(mutateShop((shop) => { shop.retailPriceMinCents = 0; }), "INVALID_MONEY");
    expectIssue(mutateShop((shop) => { shop.retailPriceMinCents = 500; shop.retailPriceMaxCents = 100; }), "INVALID_PRICE_BOUNDS");
    expectIssue(mutateShop((shop) => { shop.retailPriceMinCents = 500; shop.retailPriceMaxCents = 1000; }), "INVALID_RETAIL_PRICE_BOUNDS");
    expectIssue(mutateShop((shop) => { shop.warehouseCapacity = "200"; }), "INVALID_CAPACITY");
  });

  it("manifest 必须声明 shops；缺少集合文件/声明不会静默以默认门店继续", () => {
    expectIssue(
      () => buildTestConfigWith((manifest) => {
        (manifest.collections as string[]).splice((manifest.collections as string[]).indexOf("shops"), 1);
      }),
      "MISSING_COLLECTION",
      "manifest",
    );
    expectIssue(
      () => buildTestConfigWith((_manifest, collections) => { collections.delete("shops"); }),
      "MISSING_COLLECTION",
      "shops",
    );
  });
});

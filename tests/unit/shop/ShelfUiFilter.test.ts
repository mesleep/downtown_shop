import { describe, expect, it } from "vitest";
import { ShopUiController } from "../../../assets/scripts/presentation/shop/ShopUiController";
import { createTestSession, PRODUCTION_GAME_CONFIG } from "../../fixtures/config/ProductionConfigFixture";
import { createEconomy, purchase, setPrice, SNACK_SHELF, WAREHOUSE_ID } from "../../fixtures/economy/EconomyFixture";

function setup() {
  const economy = createEconomy(PRODUCTION_GAME_CONFIG);
  purchase(economy, "filter-buy", [{ itemId: "item_bottled_water", quantity: 30 }, { itemId: "item_spicy_snack", quantity: 20 }, { itemId: "item_biscuit", quantity: 10 }]);
  return { economy, ui: new ShopUiController(createTestSession(), economy, PRODUCTION_GAME_CONFIG) };
}
describe("TASK-006B B26/B27/B38 补货界面筛选与门店一键补货", () => {
  it("B26 默认仅显示仓库可补货，分类与状态筛选组合；无结果不自动退回全部", () => {
    const { ui } = setup();
    expect(ui.openShelf(SNACK_SHELF)).toBe(true);
    expect(ui.getShelfView()).toMatchObject({ filter: "restockable" });
    expect(ui.getShelfView()?.visibleItems.map((x) => x.itemId)).toEqual(["item_bottled_water", "item_spicy_snack", "item_biscuit"]);
    expect(ui.getShelfView()?.items).toHaveLength(10);
    expect(ui.setShelfCategoryFilter("category_snacks")).toBe(true);
    expect(ui.getShelfView()?.visibleItems.map((x) => x.itemId)).toEqual(["item_spicy_snack", "item_biscuit"]);
    expect(ui.setShelfFilter("listed")).toBe(true);
    expect(ui.getShelfView()?.visibleItems).toEqual([]);
    expect(ui.getShelfView()?.filter).toBe("listed");
    expect(ui.setShelfFilter("all")).toBe(true);
    expect(ui.getShelfView()?.visibleItems).toHaveLength(4);
    expect(ui.setShelfFilter("restockable")).toBe(true);
    expect(ui.setShelfCategoryFilter("category_stationery")).toBe(true);
    expect(ui.getShelfView()?.visibleItems).toEqual([]);
  });
  it("B27/B38 一键补货覆盖全门店并结果反馈；保留价模式切回及手动补货/定价仍可用", () => {
    const { economy, ui } = setup();
    setPrice(economy, "item_bottled_water", 190);
    ui.openShelf(SNACK_SHELF);
    expect(ui.toggleAutoRestockPricingMode()).toBe("keep");
    const keep = ui.executeStoreAutoRestock();
    expect(keep).toMatchObject({ restockedQuantity: 60, restockedItemCount: 3, fullySuccessful: true });
    expect(economy.getRetailPrice("item_bottled_water")).toBe(190);
    expect(economy.getInventoryRecord(WAREHOUSE_ID, "item_bottled_water")?.quantity ?? 0).toBe(0);
    expect(ui.getFeedback()).toMatchObject({ kind: "success" });
    // 全部商品已移出仓库；重复点击不产生负库存或额外收入。
    expect(ui.executeStoreAutoRestock()).toBeNull();
    expect(ui.getFeedback()).toMatchObject({ kind: "info" });
    expect(economy.getTotalInventoryQuantity()).toBe(60);
    // 手动补货和精确改价可用。
    purchase(economy, "manual-buy", [{ itemId: "item_bottled_water", quantity: 2 }]);
    ui.closeModal(); ui.openShelf(SNACK_SHELF);
    expect(economy.getRetailPrice("item_bottled_water")).toBe(190);
  });
});

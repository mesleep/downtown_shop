import { describe, expect, it } from "vitest";
import { ShopUiController } from "../../../assets/scripts/presentation/shop/ShopUiController";
import { createTestSession, PRODUCTION_GAME_CONFIG } from "../../fixtures/config/ProductionConfigFixture";
import { createEconomy, purchase, SNACK_SHELF, WAREHOUSE_ID } from "../../fixtures/economy/EconomyFixture";

describe("TASK-008D D06/D07 补货与定价分页、满货架表达", () => {
  it("D06 补货/定价分页切换，切页清空未确认草稿且不改真实经营状态", () => {
    const economy = createEconomy(PRODUCTION_GAME_CONFIG);
    purchase(economy, "tabs-buy", [{ itemId: "item_bottled_water", quantity: 10 }]);
    const ui = new ShopUiController(createTestSession(), economy, PRODUCTION_GAME_CONFIG);
    ui.openShelf(SNACK_SHELF);
    expect(ui.getShelfTab()).toBe("restock");
    expect(ui.getShelfView()?.tab).toBe("restock");
    ui.selectShelfItem("item_bottled_water");
    ui.setShelfQuantity(5);
    expect(ui.getShelfView()?.detail?.restockDraftQuantity).toBe(5);
    expect(ui.setShelfTab("price")).toBe(true);
    expect(ui.getShelfTab()).toBe("price");
    expect(ui.getShelfView()?.tab).toBe("price");
    expect(ui.getShelfView()?.filter).toBe("all");
    expect(ui.getShelfView()?.detail?.restockDraftQuantity).toBe(0);
    expect(economy.getTotalShelfQuantity()).toBe(0);
    // 定价页可以直接进行价格草稿操作，确认后才改实际价。
    ui.setShelfPriceFromSlider(0.5);
    expect(ui.getShelfView()?.detail?.priceDirty).toBe(true);
    expect(economy.getRetailPrice("item_bottled_water")).toBe(150);
    expect(ui.confirmShelfPrice()).toBe(true);
    expect(economy.getRetailPrice("item_bottled_water")).not.toBe(150);
    expect(ui.setShelfTab("restock")).toBe(true);
    expect(ui.getShelfView()?.filter).toBe("restockable");
    expect(ui.setShelfTab("price")).toBe(true);
    expect(ui.closeModal()).toBeUndefined();
    expect(ui.getShelfTab()).toBe("restock");
  });

  it("D07 货架已满且仓库有待上架时，可补货筛选不再列出商品，并保留满货架提示数据", () => {
    const economy = createEconomy(PRODUCTION_GAME_CONFIG);
    purchase(economy, "full-buy", [{ itemId: "item_bottled_water", quantity: 60 }]);
    const ui = new ShopUiController(createTestSession(), economy, PRODUCTION_GAME_CONFIG);
    ui.openShelf(SNACK_SHELF);
    ui.selectShelfItem("item_bottled_water");
    ui.setShelfQuantity(40);
    expect(ui.restockSelected()).toBe(true);
    expect(economy.getInventoryRecord(WAREHOUSE_ID, "item_bottled_water")?.quantity).toBe(20);
    const view = ui.getShelfView();
    expect(view).toMatchObject({ usedQuantity: 40, capacity: 40, isFull: true, remainingCapacity: 0, filter: "restockable" });
    expect(view?.visibleItems).toEqual([]);
    expect(view?.items.find((item) => item.itemId === "item_bottled_water")?.warehouseQuantity).toBe(20);
    expect(view?.detail).toMatchObject({ itemId: "item_bottled_water", maxRestockQuantity: 0 });
    // 这些偏 REST 的入口也应拒绝；视图层同样传入 disabled:!canRestock 且不绑定触摸。
    expect(ui.fillShelfToCapacity()).toBe(false);
    expect(ui.restockSelected()).toBe(false);
    expect(ui.openRestockQuantityEditor()).toBe(false);
    expect(ui.getShelfView()?.detail?.restockDraftQuantity).toBe(0);
    expect(economy.getTotalShelfQuantity()).toBe(40);
    expect(economy.getWarehouseTotalQuantity()).toBe(20);
    // 满货架时仍能切换全部并选择该商品定价/下架；可补货的筛选结果仅为空。
    expect(ui.setShelfFilter("all")).toBe(true);
    expect(ui.getShelfView()?.visibleItems).toHaveLength(10);
    expect(ui.setShelfFilter("restockable")).toBe(true);
    expect(ui.getShelfView()?.visibleItems).toEqual([]);
    // 切到定价页选中商品后下架未预留，释放容量后可补货筛选恢复正常。
    expect(ui.setShelfTab("price")).toBe(true);
    expect(ui.getShelfView()?.detail?.itemId).toBe("item_bottled_water");
    expect(ui.removeAllAvailableSelected()).toBe(true);
    expect(ui.setShelfTab("restock")).toBe(true);
    expect(ui.getShelfView()?.isFull).toBe(false);
    expect(ui.getShelfView()?.visibleItems.map((item) => item.itemId)).toContain("item_bottled_water");
  });
});

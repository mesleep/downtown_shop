import { describe, expect, it } from "vitest";
import { ShopUiController } from "../../../assets/scripts/presentation/shop/ShopUiController";
import { createTestSession, PRODUCTION_GAME_CONFIG } from "../../fixtures/config/ProductionConfigFixture";
import { createEconomy, WAREHOUSE_ID } from "../../fixtures/economy/EconomyFixture";

function setup() {
  const economy = createEconomy(PRODUCTION_GAME_CONFIG);
  return { economy, ui: new ShopUiController(createTestSession(), economy, PRODUCTION_GAME_CONFIG) };
}
describe("TASK-006B B18–B25 双栏购物车采购控制器", () => {
  it("B18/B20 唯一草稿跨分类保留；B19 左右数量修改同源一致", () => {
    const { ui } = setup();
    expect(ui.openPurchase("supplier_market")).toBe(true);
    // TASK-017：库存进度条统一刻度 = 仓库 200 + 3×货架 40 = 320 件。
    expect(ui.getPurchaseView()?.stockReferenceQuantity).toBe(320);
    expect(ui.getPurchaseView()?.categories.map((c) => c.id)).toEqual(["category_food_and_drinks", "category_education_and_office"]);
    expect(ui.getPurchaseView()?.selectedCategoryId).toBe("category_food_and_drinks");
    expect(ui.getPurchaseView()?.visibleLines).toHaveLength(7);
    expect(ui.setPurchaseCategoryFilter("category_food_and_drinks")).toBe(true);
    expect(ui.getPurchaseView()?.visibleLines.map((l) => l.itemId)).toEqual([
      "item_bottled_water", "item_spicy_snack", "item_instant_noodle", "item_potato_chips", "item_biscuit", "item_boxed_milk", "item_chewing_gum",
    ]);
    expect(ui.setPurchaseQuantity("item_bottled_water", 20)).toBe(true);
    expect(ui.setPurchaseCategoryFilter("category_snacks")).toBe(true);
    expect(ui.getPurchaseView()?.visibleLines.map((l) => l.itemId)).toEqual(["item_spicy_snack", "item_potato_chips", "item_biscuit", "item_chewing_gum"]);
    expect(ui.setPurchaseQuantity("item_spicy_snack", 30)).toBe(true);
    expect(ui.setPurchaseCategoryFilter("category_stationery")).toBe(true);
    expect(ui.setPurchaseQuantity("item_gel_pen", 5)).toBe(true);
    let view = ui.getPurchaseView()!;
    expect(view.cartLines.map((l) => [l.itemId, l.selectedQuantity, l.lineTotalCents])).toEqual([
      ["item_bottled_water", 20, 2200], ["item_spicy_snack", 30, 1950], ["item_gel_pen", 5, 450],
    ]);
    expect(view.draftQuantity).toBe(55); expect(view.draftTotalCents).toBe(4600);
    expect(ui.stepPurchaseQuantity("item_bottled_water", -1)).toBe(true);
    expect(ui.adjustPurchaseQuantity("item_bottled_water", 2)).toBe(true);
    view = ui.getPurchaseView()!;
    expect(view.lines.find((l) => l.itemId === "item_bottled_water")?.selectedQuantity).toBe(21);
    expect(view.cartLines.find((l) => l.itemId === "item_bottled_water")?.selectedQuantity).toBe(21);
  });
  it("B21/B22/B23/B24 上限随资金/容量动态；移除/清空；滑条只改草稿；明确提交一次才入库", () => {
    const { economy, ui } = setup();
    const beforeWallet = economy.getWalletBalanceCents(); const beforeLedger = JSON.stringify(economy.getLedgerEntries());
    ui.openPurchase("supplier_market");
    ui.setPurchaseQuantity("item_bottled_water", 10);
    let line = ui.getPurchaseView()!.lines.find((l) => l.itemId === "item_bottled_water")!;
    expect(line).toMatchObject({ categoryId: "category_drinks", primaryCategoryId: "category_food_and_drinks", stockStatus: "out" });
    expect(ui.setPurchaseQuantityFromSlider("item_bottled_water", 0.6)).toBe(true);
    expect(ui.getPurchaseView()?.draftQuantity).toBeGreaterThan(10);
    expect(economy.getWalletBalanceCents()).toBe(beforeWallet);
    expect(JSON.stringify(economy.getLedgerEntries())).toBe(beforeLedger);
    expect(economy.getInventoryRecord(WAREHOUSE_ID, "item_bottled_water")).toBeNull();
    expect(ui.removePurchaseLine("item_bottled_water")).toBe(true);
    expect(ui.getPurchaseView()?.cartLines).toEqual([]);
    ui.setPurchaseQuantity("item_bottled_water", 2); ui.setPurchaseQuantity("item_spicy_snack", 1);
    ui.clearPurchaseDraft();
    expect(ui.getPurchaseView()?.cartLines).toEqual([]);
    ui.setPurchaseQuantity("item_bottled_water", 2);
    expect(ui.submitPurchase()).toBe(true);
    expect(economy.getWalletBalanceCents()).toBe(beforeWallet - 220);
    expect(economy.getInventoryRecord(WAREHOUSE_ID, "item_bottled_water")?.quantity).toBe(2);
    expect(ui.getPurchaseView()?.cartLines).toEqual([]);
    expect(ui.submitPurchase()).toBe(true);
    expect(economy.getInventoryRecord(WAREHOUSE_ID, "item_bottled_water")?.quantity).toBe(2);
    expect(economy.getWalletBalanceCents()).toBe(beforeWallet - 220);
    line = ui.getPurchaseView()!.lines.find((l) => l.itemId === "item_bottled_water")!;
    expect(line.stockStatus).toBe("low");
  });
  it("B25 采购失败保留草稿并披露真实原因，不部分扣款入库", () => {
    const { economy, ui } = setup();
    const beforeWallet = economy.getWalletBalanceCents(); const before = JSON.stringify(economy.exportSnapshot());
    ui.openPurchase("supplier_market");
    expect(ui.setPurchaseQuantity("item_bottled_water", 999)).toBe(true);
    expect(ui.submitPurchase()).toBe(false);
    expect(ui.getFeedback()).toMatchObject({ kind: "error" });
    expect(ui.getPurchaseView()?.cartLines[0]?.selectedQuantity).toBe(999);
    expect(economy.getWalletBalanceCents()).toBe(beforeWallet);
    expect(JSON.stringify(economy.exportSnapshot())).toBe(before);
  });
});

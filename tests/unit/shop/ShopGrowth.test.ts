import { describe, expect, it } from "vitest";
import { PayOperatingExpense } from "../../../assets/scripts/application/economy/PayOperatingExpense";
import { BeginServingOrder } from "../../../assets/scripts/application/economy/BeginServingOrder";
import { CheckoutOrder } from "../../../assets/scripts/application/economy/CheckoutOrder";
import { UpgradeShop } from "../../../assets/scripts/application/shop/UpgradeShop";
import { ShopEconomy } from "../../../assets/scripts/domain/shop/ShopEconomy";
import { planAutomaticRestock } from "../../../assets/scripts/application/shop/AutomaticRestockPlanner";
import { ShopUiController } from "../../../assets/scripts/presentation/shop/ShopUiController";
import { createTestSession, PRODUCTION_GAME_CONFIG } from "../../fixtures/config/ProductionConfigFixture";
import { createEconomy, purchase, reserve, SHOP_ID, SNACK_SHELF, transfer, WAREHOUSE_ID, WATER } from "../../fixtures/economy/EconomyFixture";

const t = { dayIndex: 0, minuteOfDay: 900 };
function completedSales(economy: ReturnType<typeof createEconomy>, count: number): void {
  for (let i = 1; i <= count; i += 1) {
    const orderId = `growth-sale-${i}`;
    reserve(economy, orderId, [{ itemId: WATER, containerId: SNACK_SHELF, quantity: 2 }]);
    new BeginServingOrder(economy).execute({ orderId });
    new CheckoutOrder(economy).execute({ orderId }, { dayIndex: 0, minuteOfDay: 800 + i });
  }
}
describe("TASK-008B 店铺升级、设备解锁与容量成长", () => {
  it("需满足真实成交与资金条件；成功原子扣统一资金、升级到2、解锁扫码、扩仓/架、写upgrade账本且重复不扣", () => {
    const economy = createEconomy(PRODUCTION_GAME_CONFIG);
    purchase(economy, "growth-buy", [{ itemId: WATER, quantity: 20 }]);
    transfer(economy, "growth-shelf", WATER, WAREHOUSE_ID, SNACK_SHELF, 10);
    expect(economy.getUpgradeQuote()).toMatchObject({ currentLevel: 1, currentName: "街边小卖部", nextLevel: 2, nextName: "社区杂货店", costCents: 20000, requiredCompletedSales: 3, completedSales: 0, eligible: false });
    expect(economy.getUpgradeQuote().reasons[0]).toContain("还需完成 3 笔真实成交");
    completedSales(economy, 3);
    const beforeWallet = economy.getWalletBalanceCents();
    const quote = economy.getUpgradeQuote();
    expect(quote).toMatchObject({ completedSales: 3, eligible: true, reasons: [], unlocksEquipmentIds: ["equipment_qr_payment"] });
    const result = new UpgradeShop(economy).execute({ upgradeId: "growth-level-2", shopId: SHOP_ID }, t);
    expect(result).toMatchObject({ fromLevel: 1, toLevel: 2, costCents: 20000, idempotent: false });
    expect(economy.getShopLevel()).toBe(2);
    expect(economy.getWalletBalanceCents()).toBe(beforeWallet - 20000);
    expect(economy.getEquipmentIds()).toEqual(["equipment_basic_checkout", "equipment_qr_payment"]);
    expect(economy.getInventoryRecord(WAREHOUSE_ID, WATER)?.quantity).toBe(10);
    expect(economy.getContainerCapacity(WAREHOUSE_ID)).toBe(260);
    expect(economy.getContainerCapacity(SNACK_SHELF)).toBe(50);
    expect(economy.getLedgerEntries().filter((e) => e.type === "upgrade")).toEqual([expect.objectContaining({ type: "upgrade", cashDeltaCents: -20000, revenueCents: 0, costOfGoodsSoldCents: 0, operatingExpenseCents: 0 })]);
    expect(economy.getDailySummary(0)).toMatchObject({ operatingExpenseCents: 0, netProfitCents: 240 });
    expect(new UpgradeShop(economy).execute({ upgradeId: "growth-level-2", shopId: SHOP_ID }, t)).toMatchObject({ idempotent: true, costCents: 20000 });
    expect(economy.getWalletBalanceCents()).toBe(beforeWallet - 20000);
    expect(economy.getUpgradeQuote()).toMatchObject({ currentLevel: 2, nextLevel: null, eligible: false });
    expect(() => new UpgradeShop(economy).execute({ upgradeId: "growth-level-3", shopId: SHOP_ID }, t)).toThrow();
    // 升级后的完整经济快照可恢复，等级/设备/扩容/账本全部保持。
    const snapshot = JSON.parse(JSON.stringify(economy.exportSnapshot()));
    const restored = ShopEconomy.restore(JSON.parse(JSON.stringify(snapshot)), PRODUCTION_GAME_CONFIG);
    expect(restored.getShopLevel()).toBe(2);
    expect(restored.getEquipmentIds()).toContain("equipment_qr_payment");
    expect(restored.getContainerCapacity(WAREHOUSE_ID)).toBe(260);
    expect(JSON.stringify(restored.exportSnapshot())).toBe(JSON.stringify(snapshot));
    const ui = new ShopUiController(createTestSession(), restored, PRODUCTION_GAME_CONFIG);
    expect(ui.getGuidance()).toBe("");
    ui.openPurchase("supplier_market");
    expect(ui.getPurchaseView()).toMatchObject({ warehouseCapacity: 260, warehouseRemainingCapacity: 250, stockReferenceQuantity: 410 });
    expect(ui.getPurchaseView()?.lines.find(line => line.itemId === WATER)?.maxPurchasableQuantity).toBe(250);
    ui.closeModal();
    ui.openShelf(SNACK_SHELF);
    expect(ui.getShelfView()).toMatchObject({ capacity: 50, remainingCapacity: 46 });
    ui.closeModal();
    purchase(restored, "growth-extra", [{ itemId: WATER, quantity: 150 }]);
    expect(planAutomaticRestock(restored, PRODUCTION_GAME_CONFIG, SHOP_ID).totalQuantity).toBe(146);
    // 篡改：2级但缺升级交易/容量仍为基础值均拒绝。
    const missing = JSON.parse(JSON.stringify(snapshot)); missing.transactions = missing.transactions.filter((x: any) => x.type !== "upgrade"); expect(() => ShopEconomy.restore(missing, PRODUCTION_GAME_CONFIG)).toThrow();
    const wrongLevel = JSON.parse(JSON.stringify(snapshot)); wrongLevel.shopLevel = 1; expect(() => ShopEconomy.restore(wrongLevel, PRODUCTION_GAME_CONFIG)).toThrow();
  });
  it("成交达标但资金不足时拒绝且不扣款/不改等级容量", () => {
    const economy = createEconomy(PRODUCTION_GAME_CONFIG);
    new PayOperatingExpense(economy).execute({ expenseId: "growth-drain", shopId: SHOP_ID, category: "rent", amountCents: 85000 }, t);
    purchase(economy, "growth-buy2", [{ itemId: WATER, quantity: 20 }]);
    transfer(economy, "growth-shelf2", WATER, WAREHOUSE_ID, SNACK_SHELF, 10);
    completedSales(economy, 3);
    const quote = economy.getUpgradeQuote();
    expect(quote).toMatchObject({ completedSales: 3, eligible: false });
    expect(quote.reasons.some((r) => r.includes("资金不足"))).toBe(true);
    const before = JSON.stringify(economy.exportSnapshot());
    expect(() => new UpgradeShop(economy).execute({ upgradeId: "growth-fail", shopId: SHOP_ID }, t)).toThrow();
    expect(JSON.stringify(economy.exportSnapshot())).toBe(before);
    expect(economy.getShopLevel()).toBe(1);
    expect(economy.getEquipmentIds()).toEqual(["equipment_basic_checkout"]);
    expect(economy.getContainerCapacity(SNACK_SHELF)).toBe(40);
  });
});

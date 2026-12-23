import { describe, expect, it } from "vitest";
import { ShopUiController } from "../../../assets/scripts/presentation/shop/ShopUiController";
import { createTestSession, PRODUCTION_GAME_CONFIG } from "../../fixtures/config/ProductionConfigFixture";
import { createEconomy, WAREHOUSE_ID } from "../../fixtures/economy/EconomyFixture";

describe("TASK-009C supplier_availability 效果真实阻断采购（UI 提交路径）", () => {
  it("不可用时不能打开采购；停留弹窗后变为不可用则提交被拒且不改资金/库存；恢复后正常", () => {
    const economy = createEconomy(PRODUCTION_GAME_CONFIG);
    let available = false;
    const ui = new ShopUiController(createTestSession(), economy, PRODUCTION_GAME_CONFIG, null, null, () => available);
    const walletBefore = economy.getWalletBalanceCents();
    expect(ui.openPurchase("supplier_market")).toBe(false);
    expect(ui.isOpen()).toBe(false);
    expect(ui.getFeedback()).toMatchObject({ kind: "error", message: expect.stringMatching(/暂停供货/) });
    expect(economy.getWalletBalanceCents()).toBe(walletBefore);

    available = true;
    expect(ui.openPurchase("supplier_market")).toBe(true);
    expect(ui.setPurchaseQuantity("item_bottled_water", 2)).toBe(true);
    available = false; // 采购期间事件生效：提交时必须重新读取效果
    expect(ui.submitPurchase()).toBe(false);
    expect(ui.getFeedback()).toMatchObject({ kind: "error", message: expect.stringMatching(/暂停供货/) });
    expect(economy.getWalletBalanceCents()).toBe(walletBefore);
    expect(economy.getInventoryRecord(WAREHOUSE_ID, "item_bottled_water")).toBeNull();

    available = true;
    expect(ui.submitPurchase()).toBe(true);
    expect(ui.getFeedback()).toMatchObject({ kind: "success" });
    expect(ui.getActiveModal()).toBe("purchase"); // 采购弹窗保留以便继续采购；关键是一次提交只入账一次
    expect(economy.getInventoryRecord(WAREHOUSE_ID, "item_bottled_water")?.quantity).toBe(2);
    expect(economy.getWalletBalanceCents()).toBeLessThan(walletBefore);
  });
});

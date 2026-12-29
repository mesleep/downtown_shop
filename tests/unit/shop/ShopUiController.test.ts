import { describe, expect, it } from "vitest";
import type { GameConfigRegistry } from "../../../assets/scripts/domain/config/ConfigRegistry";
import type { ShopEconomy } from "../../../assets/scripts/domain/shop/ShopEconomy";
import { ShopUiController } from "../../../assets/scripts/presentation/shop/ShopUiController";
import { createTestNavigation, createTestSession, TEST_GAME_CONFIG } from "../../fixtures/config/ProductionConfigFixture";
import {
  beginServing,
  buildTestConfigWith,
  checkout,
  createEconomy,
  purchase,
  reserve,
  SHOP_ID,
  SNACK_SHELF,
  transfer,
  WAREHOUSE_ID,
  WATER,
} from "../../fixtures/economy/EconomyFixture";

function withInitialFunds(initialFundsCents: number): GameConfigRegistry {
  return buildTestConfigWith((_manifest, collections) => {
    const balance = collections.get("balance") as { balance: Record<string, unknown> };
    balance.balance.initialFundsCents = initialFundsCents;
  });
}

function createUi(economy: ShopEconomy = createEconomy(), session = createTestSession()): {
  economy: ShopEconomy;
  session: ReturnType<typeof createTestSession>;
  ui: ShopUiController;
} {
  const ui = new ShopUiController(session, economy, TEST_GAME_CONFIG);
  return { economy, session, ui };
}

function createUiWithConfig(economy: ShopEconomy, config: GameConfigRegistry): {
  session: ReturnType<typeof createTestSession>;
  ui: ShopUiController;
} {
  const session = createTestSession();
  return { session, ui: new ShopUiController(session, economy, config) };
}

function summaryMap(rows: readonly { label: string; value: string }[]): Record<string, string> {
  return Object.fromEntries(rows.map((row) => [row.label, row.value]));
}

describe("TASK-006 U01–U08 采购、库存与货架界面控制器", () => {
  it("U01 采购点打开统一采购界面，读取全部十种商品、配置价格、持有库存与暂停令牌", () => {
    const { economy, session, ui } = createUi();
    expect(ui.openPurchase("supplier_market")).toBe(true);
    expect(ui.getActiveModal()).toBe("purchase");
    expect(session.getPauseCount()).toBe(1);
    expect(session.isPaused()).toBe(true);
    const view = ui.getPurchaseView();
    expect(view).not.toBeNull();
    expect(view?.supplierName).toBe("农贸市场批发商");
    expect(view?.walletBalanceCents).toBe(300000);
    expect(view?.warehouseRemainingCapacity).toBe(200);
    expect(view?.lines).toHaveLength(10);
    expect(view?.lines.find((line) => line.itemId === WATER)).toMatchObject({
      name: "瓶装矿泉水", purchasePriceCents: 110, referenceRetailPriceCents: 150, ownedQuantity: 0, selectedQuantity: 0, lineTotalCents: 0,
    });
    expect(ui.openPurchase("supplier_missing")).toBe(false);
    expect(ui.getFeedback()?.kind).toBe("error");
    ui.closeModal();
    expect(ui.getActiveModal()).toBeNull();
    expect(session.getPauseCount()).toBe(0);
    expect(economy.getWalletBalanceCents()).toBe(300000);
  });

  it("U02 多商品采购报价与实际扣款/入库/账本一致，成功后清空草稿并自动刷新", () => {
    const { economy, ui } = createUi();
    ui.openPurchase("supplier_market");
    ui.adjustPurchaseQuantity(WATER, 10);
    ui.adjustPurchaseQuantity("item_spicy_snack", 3);
    const view = ui.getPurchaseView();
    expect(view?.draftQuantity).toBe(13);
    expect(view?.draftTotalCents).toBe(1100 + 195);
    expect(view?.projectedBalanceCents).toBe(300000 - 1295);
    expect(view?.lines.find((line) => line.itemId === WATER)?.lineTotalCents).toBe(1100);
    expect(ui.submitPurchase()).toBe(true);
    expect(economy.getWalletBalanceCents()).toBe(300000 - 1295);
    expect(economy.getInventoryRecord(WAREHOUSE_ID, WATER)).toMatchObject({ quantity: 10, totalCostCents: 1100 });
    expect(economy.getInventoryRecord(WAREHOUSE_ID, "item_spicy_snack")).toMatchObject({ quantity: 3, totalCostCents: 195 });
    expect(economy.getLedgerEntries()).toHaveLength(1);
    expect(ui.getLastPurchaseResult()).toMatchObject({ totalCostCents: 1295, idempotent: false });
    expect(ui.getFeedback()?.kind).toBe("success");
    expect(ui.getPurchaseView()?.lines.every((line) => line.selectedQuantity === 0)).toBe(true);
    expect(ui.getPurchaseView()?.draftTotalCents).toBe(0);
    expect(ui.getPurchaseView()?.lines.find((line) => line.itemId === WATER)?.ownedQuantity).toBe(10);
  });

  it("U03 同一明确提交生成稳定请求ID；双击/重复提交不产生第二次扣款、入库或账本", () => {
    const { economy, ui } = createUi();
    ui.openPurchase("supplier_market");
    ui.adjustPurchaseQuantity(WATER, 10);
    expect(ui.submitPurchase()).toBe(true);
    const requestId = ui.getLastPurchaseResult()?.transactionId;
    expect(requestId).toMatch(/^purchase:ui_purchase_1$/);
    const before = JSON.stringify(economy.exportSnapshot());
    expect(ui.submitPurchase()).toBe(true);
    expect(ui.submitPurchase()).toBe(true);
    expect(JSON.stringify(economy.exportSnapshot())).toBe(before);
    expect(economy.getWalletBalanceCents()).toBe(298900);
    expect(economy.getLedgerEntries()).toHaveLength(1);
    expect(economy.getInventoryRecord(WAREHOUSE_ID, WATER)?.quantity).toBe(10);
  });

  it("U04 资金不足/容量不足显示明确错误、保留草稿且经济状态不变；重试复用失败请求ID", () => {
    const config = withInitialFunds(1000);
    const economy = createEconomy(config);
    const { session, ui } = createUiWithConfig(economy, config);
    ui.openPurchase("supplier_market");
    ui.setPurchaseQuantity(WATER, 10);
    const before = JSON.stringify(economy.exportSnapshot());
    expect(ui.submitPurchase()).toBe(false);
    expect(ui.getFeedback()?.kind).toBe("error");
    expect(ui.getFeedback()?.message).toContain("资金不足");
    expect(ui.getPurchaseRequestId()).toBe("ui_purchase_1");
    expect(ui.submitPurchase()).toBe(false);
    expect(ui.getPurchaseRequestId()).toBe("ui_purchase_1");
    expect(JSON.stringify(economy.exportSnapshot())).toBe(before);
    expect(economy.getWalletBalanceCents()).toBe(1000);
    expect(ui.getPurchaseView()?.lines.find((line) => line.itemId === WATER)?.selectedQuantity).toBe(10);
    ui.setPurchaseQuantity(WATER, 9);
    expect(ui.getPurchaseRequestId()).toBeNull();
    expect(ui.submitPurchase()).toBe(true);
    expect(economy.getWalletBalanceCents()).toBe(10);
    expect(economy.getInventoryRecord(WAREHOUSE_ID, WATER)?.quantity).toBe(9);
    expect(session.isPaused()).toBe(true);

    const capacityEconomy = createEconomy(buildTestConfigWith((_manifest, collections) => {
      const shops = (collections.get("shops") as { shops: Array<Record<string, unknown>> }).shops;
      shops[0]!.warehouseCapacity = 3;
    }));
    const capacityUi = new ShopUiController(createTestSession(), capacityEconomy, buildTestConfigWith((_manifest, collections) => {
      const shops = (collections.get("shops") as { shops: Array<Record<string, unknown>> }).shops;
      shops[0]!.warehouseCapacity = 3;
    }));
    capacityUi.openPurchase("supplier_market");
    capacityUi.setPurchaseQuantity(WATER, 4);
    const capBefore = JSON.stringify(capacityEconomy.exportSnapshot());
    expect(capacityUi.submitPurchase()).toBe(false);
    expect(capacityUi.getFeedback()?.message).toContain("容量不足");
    expect(JSON.stringify(capacityEconomy.exportSnapshot())).toBe(capBefore);
  });

  it("U05 仓库数据正确展示仓库/货架/预留数量、实际成本、占用与库存价值", () => {
    const economy = createEconomy();
    purchase(economy, "ui-stock-p", [{ itemId: WATER, quantity: 10 }, { itemId: "item_spicy_snack", quantity: 8 }]);
    transfer(economy, "ui-stock-t", WATER, WAREHOUSE_ID, SNACK_SHELF, 6);
    reserve(economy, "ui-stock-r", [{ itemId: WATER, containerId: SNACK_SHELF, quantity: 4 }]);
    const { ui } = createUi(economy);
    expect(ui.openInventory()).toBe(true);
    const view = ui.getInventoryView();
    expect(view).toMatchObject({ warehouseUsed: 12, warehouseCapacity: 200, warehouseValueCents: 440 + 520 });
    expect(view?.lines.find((line) => line.itemId === WATER)).toMatchObject({
      warehouseQuantity: 4, shelfQuantity: 6, reservedQuantity: 4, totalCostCents: 1100,
    });
    expect(view?.lines.find((line) => line.itemId === "item_spicy_snack")).toMatchObject({
      warehouseQuantity: 8, shelfQuantity: 0, reservedQuantity: 0, totalCostCents: 520,
    });
    expect(economy.getWalletBalanceCents()).toBe(300000 - 1100 - 520);
  });

  it("U06 货架补货通过真实转移用例，各容器数量/成本正确，货架视图自动刷新", () => {
    const economy = createEconomy();
    purchase(economy, "ui-restock-p", [{ itemId: WATER, quantity: 10 }]);
    const { ui } = createUi(economy);
    expect(ui.openShelf(SNACK_SHELF)).toBe(true);
    expect(ui.getShelfView()).toMatchObject({ shelfName: "零食货架", capacity: 40, usedQuantity: 0, remainingCapacity: 40 });
    expect(ui.getShelfView()?.detail).toMatchObject({
      itemId: WATER, warehouseQuantity: 10, shelfQuantity: 0, referenceRetailPriceCents: 150, actualPriceCents: 150,
    });
    ui.adjustShelfQuantity(6);
    expect(ui.getShelfView()?.detail).toMatchObject({ restockDraftQuantity: 6, warehouseAfterRestock: 4 });
    expect(ui.restockSelected()).toBe(true);
    expect(economy.getInventoryRecord(WAREHOUSE_ID, WATER)).toMatchObject({ quantity: 4, totalCostCents: 440 });
    expect(economy.getInventoryRecord(SNACK_SHELF, WATER)).toMatchObject({ quantity: 6, reservedQuantity: 0, totalCostCents: 660 });
    expect(ui.getShelfView()).toMatchObject({ usedQuantity: 6, remainingCapacity: 34 });
    expect(ui.getShelfView()?.detail).toMatchObject({ restockDraftQuantity: 0, shelfQuantity: 6, warehouseQuantity: 4 });
    expect(ui.getFeedback()?.kind).toBe("success");
    expect(economy.getLedgerEntries()).toHaveLength(1);
    expect(economy.getWalletBalanceCents()).toBe(298900);
  });

  it("U07 下架只移动未预留库存；预留4件时只下架2件，随后无可下架时明确提示且状态不变", () => {
    const economy = createEconomy();
    purchase(economy, "ui-down-p", [{ itemId: WATER, quantity: 10 }]);
    transfer(economy, "ui-down-t", WATER, WAREHOUSE_ID, SNACK_SHELF, 6);
    reserve(economy, "ui-down-r", [{ itemId: WATER, containerId: SNACK_SHELF, quantity: 4 }]);
    const { ui } = createUi(economy);
    ui.openShelf(SNACK_SHELF);
    expect(ui.getShelfView()?.detail).toMatchObject({ shelfQuantity: 6, reservedQuantity: 4, availableQuantity: 2 });
    expect(ui.removeAllAvailableSelected()).toBe(true);
    expect(economy.getInventoryRecord(SNACK_SHELF, WATER)).toMatchObject({ quantity: 4, reservedQuantity: 4, totalCostCents: 440 });
    expect(economy.getInventoryRecord(WAREHOUSE_ID, WATER)).toMatchObject({ quantity: 6, totalCostCents: 660 });
    expect(economy.getOrder("ui-down-r")?.status).toBe("reserved");
    expect(ui.getShelfView()?.detail).toMatchObject({ availableQuantity: 0, shelfQuantity: 4, reservedQuantity: 4 });
    const before = JSON.stringify(economy.exportSnapshot());
    expect(ui.removeAllAvailableSelected()).toBe(false);
    expect(ui.getFeedback()?.message).toContain("预留");
    expect(JSON.stringify(economy.exportSnapshot())).toBe(before);
  });

  it("U08 定价操作使用真实 SetRetailPrice 用例，整数分步进/恢复参考价/越界失败不改状态", () => {
    const economy = createEconomy();
    purchase(economy, "ui-price-p", [{ itemId: WATER, quantity: 10 }]);
    transfer(economy, "ui-price-t", WATER, WAREHOUSE_ID, SNACK_SHELF, 6);
    reserve(economy, "ui-price-r", [{ itemId: WATER, containerId: SNACK_SHELF, quantity: 2 }]);
    const { ui } = createUi(economy);
    ui.openShelf(SNACK_SHELF);
    expect(ui.adjustShelfPrice(10)).toBe(true);
    expect(economy.getRetailPrice(WATER)).toBe(160);
    expect(economy.getOrder("ui-price-r")?.lines[0]?.unitPriceCents).toBe(150);
    expect(ui.adjustShelfPrice(-100)).toBe(true);
    expect(economy.getRetailPrice(WATER)).toBe(60);
    expect(ui.getShelfView()?.detail).toMatchObject({
      actualPriceCents: 60, referenceRetailPriceCents: 150, referenceUnitGrossProfitCents: 40, actualUnitGrossProfitCents: -50,
    });
    expect(ui.restoreReferencePrice()).toBe(true);
    expect(economy.getRetailPrice(WATER)).toBe(150);
    const before = JSON.stringify(economy.exportSnapshot());
    expect(ui.setShelfPrice(0)).toBe(false);
    expect(ui.getFeedback()?.kind).toBe("error");
    expect(ui.setShelfPrice(1000001)).toBe(false);
    expect(economy.getRetailPrice(WATER)).toBe(150);
    expect(JSON.stringify(economy.exportSnapshot())).toBe(before);
  });
});

describe("TASK-006 U09–U14 试营业顾客、结算刷新、暂停与跨场景", () => {
  function stockedForSale(): ShopEconomy {
    const economy = createEconomy();
    purchase(economy, "ui-sale-p", [{ itemId: WATER, quantity: 10 }]);
    transfer(economy, "ui-sale-t", WATER, WAREHOUSE_ID, SNACK_SHELF, 6);
    return economy;
  }

  it("U09 无可用货架商品时正常缺货提示；试营业订单不超过实际可用量且不依赖商品名称", () => {
    const empty = createEconomy();
    const emptyUi = createUi(empty).ui;
    emptyUi.openCheckout();
    expect(emptyUi.createTrialCustomerOrder()).toBe(false);
    expect(emptyUi.getFeedback()?.message).toContain("没有可售商品");
    expect(empty.getOrders()).toHaveLength(0);
    expect(emptyUi.getPendingOrderId()).toBeNull();

    const economy = createEconomy();
    purchase(economy, "ui-short-p", [{ itemId: WATER, quantity: 10 }]);
    transfer(economy, "ui-short-t", WATER, WAREHOUSE_ID, SNACK_SHELF, 2);
    const shortUi = createUi(economy).ui;
    shortUi.openCheckout();
    expect(shortUi.createTrialCustomerOrder()).toBe(true);
    const order = economy.getOrder("trial_order_1");
    expect(order?.lines).toEqual([{ itemId: WATER, containerId: SNACK_SHELF, quantity: 2, unitPriceCents: 150 }]);
    expect(order?.customerId).toBe("trial_customer_1");
    expect(economy.getInventoryRecord(SNACK_SHELF, WATER)).toMatchObject({ quantity: 2, reservedQuantity: 2 });

    const full = stockedForSale();
    const fullUi = createUi(full).ui;
    fullUi.openCheckout();
    expect(fullUi.createTrialCustomerOrder()).toBe(true);
    expect(full.getOrder("trial_order_1")?.lines[0]).toMatchObject({ quantity: 4 });
    expect(fullUi.getCheckoutView()?.order).toMatchObject({ orderId: "trial_order_1", status: "reserved", totalCents: 600 });
    expect(fullUi.createTrialCustomerOrder()).toBe(false);
    expect(full.getOrders()).toHaveLength(1);
  });

  it("U10 试营业订单必须 reserved→serving→completed；未 serving 直接收款失败且不留部分变更", () => {
    const economy = stockedForSale();
    const { ui } = createUi(economy);
    ui.openCheckout();
    expect(ui.createTrialCustomerOrder()).toBe(true);
    const before = JSON.stringify(economy.exportSnapshot());
    expect(ui.completePendingCheckout()).toBe(false);
    expect(ui.getFeedback()?.message).toContain("收银中");
    expect(JSON.stringify(economy.exportSnapshot())).toBe(before);
    expect(economy.getOrder("trial_order_1")?.status).toBe("reserved");
    expect(ui.beginServingPendingOrder()).toBe(true);
    expect(economy.getOrder("trial_order_1")?.status).toBe("serving");
    expect(ui.getCheckoutView()?.order?.status).toBe("serving");
    expect(ui.completePendingCheckout()).toBe(true);
    expect(economy.getOrder("trial_order_1")?.status).toBe("completed");
    expect(ui.getPendingOrderId()).toBeNull();
    expect(ui.getCheckoutView()?.receipt).toMatchObject({
      orderId: "trial_order_1", revenueCents: 600, costOfGoodsSoldCents: 440, grossProfitCents: 160,
    });
    expect(economy.getWalletBalanceCents()).toBe(299500);
    expect(ui.completePendingCheckout()).toBe(true);
    expect(economy.getWalletBalanceCents()).toBe(299500);
  });

  it("U11 关闭收银台取消未完成订单、释放预留、不增加收入；每位顾客订单ID独立", () => {
    const economy = stockedForSale();
    const { session, ui } = createUi(economy);
    ui.openCheckout();
    expect(ui.createTrialCustomerOrder()).toBe(true);
    expect(economy.getInventoryRecord(SNACK_SHELF, WATER)).toMatchObject({ quantity: 6, reservedQuantity: 4 });
    ui.closeModal();
    expect(ui.getActiveModal()).toBeNull();
    expect(ui.getPendingOrderId()).toBeNull();
    expect(session.getPauseCount()).toBe(0);
    expect(economy.getOrder("trial_order_1")?.status).toBe("cancelled");
    expect(economy.getInventoryRecord(SNACK_SHELF, WATER)).toMatchObject({ quantity: 6, reservedQuantity: 0 });
    expect(economy.getWalletBalanceCents()).toBe(298900);
    expect(economy.getLedgerEntries()).toHaveLength(1);

    ui.openCheckout();
    expect(ui.createTrialCustomerOrder()).toBe(true);
    expect(ui.getPendingOrderId()).toBe("trial_order_2");
    expect(economy.getOrder("trial_order_2")?.customerId).toBe("trial_customer_2");
    ui.beginServingPendingOrder();
    ui.closeModal();
    expect(economy.getOrder("trial_order_2")?.status).toBe("cancelled");
    expect(economy.getInventoryRecord(SNACK_SHELF, WATER)).toMatchObject({ quantity: 6, reservedQuantity: 0 });
    expect(economy.getWalletBalanceCents()).toBe(298900);
    expect(economy.getLedgerEntries()).toHaveLength(1);
  });

  it("U12 完成销售后收银经营摘要与库存界面自动刷新；引导按经营状态推导", () => {
    const economy = stockedForSale();
    const { ui } = createUi(economy);
    expect(ui.getGuidance()).toContain("3 / 3");
    ui.openCheckout();
    const before = summaryMap(ui.getCheckoutView()?.summaryRows ?? []);
    expect(before).toMatchObject({
      "当前资金": "¥2989.00", "仓库库存": "4 件", "货架库存": "6 件", "当日采购支出": "¥11.00",
      "当日营业额": "¥0.00", "当日销售成本": "¥0.00", "当日毛利润": "¥0.00", "当前库存价值": "¥11.00",
    });
    ui.createTrialCustomerOrder();
    ui.beginServingPendingOrder();
    expect(ui.completePendingCheckout()).toBe(true);
    const after = summaryMap(ui.getCheckoutView()?.summaryRows ?? []);
    expect(after).toEqual({
      "当前资金": "¥2995.00", "仓库库存": "4 件", "货架库存": "2 件", "当日采购支出": "¥11.00",
      "当日营业额": "¥6.00", "当日销售成本": "¥4.40", "当日毛利润": "¥1.60", "当前库存价值": "¥6.60",
    });
    expect(ui.getGuidance()).toBe("");
    ui.closeModal();
    ui.openInventory();
    expect(ui.getInventoryView()?.lines.find((line) => line.itemId === WATER)).toMatchObject({
      warehouseQuantity: 4, shelfQuantity: 2, reservedQuantity: 0, totalCostCents: 660,
    });
    expect(ui.getInventoryView()?.warehouseValueCents).toBe(440);
  });

  it("U13 弹窗只持有并释放自身暂停令牌，不破坏手动/后台等其他暂停状态", () => {
    const { session, ui } = createUi();
    const manual = session.acquirePause("manual-debug");
    expect(session.getPauseCount()).toBe(1);
    ui.openPurchase("supplier_market");
    expect(session.getPauseCount()).toBe(2);
    ui.closeModal();
    expect(session.getPauseCount()).toBe(1);
    expect(session.isPaused()).toBe(true);
    ui.openShelf(SNACK_SHELF);
    expect(session.getPauseCount()).toBe(2);
    ui.closeModal();
    expect(session.getPauseCount()).toBe(1);
    session.releasePause(manual);
    expect(session.getPauseCount()).toBe(0);
    expect(session.isPaused()).toBe(false);
    ui.openCheckout();
    expect(session.getPauseCount()).toBe(1);
    ui.closeModal();
    ui.closeModal();
    expect(session.getPauseCount()).toBe(0);
    // 连续切换弹窗只释放旧令牌再取得一个新令牌，不会累积锁。
    ui.openPurchase("supplier_market");
    ui.openInventory();
    expect(session.getPauseCount()).toBe(1);
    ui.closeModal();
    expect(session.getPauseCount()).toBe(0);
  });

  it("U14 控制器操作后跨场景资金/库存保持，返回门店可继续整理与销售", async () => {
    const economy = createEconomy();
    const session = createTestSession();
    const navigation = createTestNavigation(session);
    const ui = new ShopUiController(session, economy, TEST_GAME_CONFIG);
    ui.openPurchase("supplier_market");
    ui.setPurchaseQuantity(WATER, 10);
    expect(ui.submitPurchase()).toBe(true);
    ui.closeModal();
    const loader = { loadScene: async (_name: string): Promise<void> => {} };
    await navigation.transitionToExit("shop_to_street", loader);
    await navigation.transitionToExit("street_to_market", loader);
    expect(navigation.getCurrentRegion().id).toBe("scene_market");
    expect(economy.getWalletBalanceCents()).toBe(298900);
    expect(economy.getInventoryRecord(WAREHOUSE_ID, WATER)?.quantity).toBe(10);
    await navigation.transitionToExit("market_to_street", loader);
    await navigation.transitionToExit("street_to_shop", loader);
    expect(navigation.getCurrentRegion().id).toBe("scene_shop");
    ui.openShelf(SNACK_SHELF);
    ui.setShelfQuantity(6);
    expect(ui.restockSelected()).toBe(true);
    ui.closeModal();
    ui.openCheckout();
    expect(ui.createTrialCustomerOrder()).toBe(true);
    expect(ui.beginServingPendingOrder()).toBe(true);
    expect(ui.completePendingCheckout()).toBe(true);
    expect(economy.getWalletBalanceCents()).toBe(299500);
    expect(economy.getInventoryRecord(WAREHOUSE_ID, WATER)?.quantity).toBe(4);
    expect(economy.getInventoryRecord(SNACK_SHELF, WATER)?.quantity).toBe(2);
    expect(economy.shopId).toBe(SHOP_ID);
    // 直接调用 TASK-005 核心的路径与控制器一致，未复制业务计算。
    expect(economy.getDailySummary(session.getTime().dayIndex).grossProfitCents).toBe(160);
  });

  it("临时引导按 未采购→已采购未上架→已上架未销售 推导，首次成交后消失", () => {
    const economy = createEconomy();
    const { ui } = createUi(economy);
    expect(ui.getGuidance()).toContain("1 / 3");
    expect(ui.getGuidance("scene_old_street")).toContain("右下");
    expect(ui.getGuidance("scene_market")).toContain("中央批发柜台");
    purchase(economy, "guide-p", [{ itemId: WATER, quantity: 10 }]);
    expect(ui.getGuidance()).toContain("2 / 3");
    expect(ui.getGuidance("scene_market")).toContain("左侧出口");
    expect(ui.getGuidance("scene_old_street")).toContain("左上");
    transfer(economy, "guide-t", WATER, WAREHOUSE_ID, SNACK_SHELF, 6);
    expect(ui.getGuidance()).toContain("3 / 3");
    reserve(economy, "guide-r", [{ itemId: WATER, containerId: SNACK_SHELF, quantity: 1 }]);
    beginServing(economy, "guide-r");
    checkout(economy, "guide-r");
    expect(ui.getGuidance()).toBe("");
  });
});

describe("一键进货", () => {
  it("保留手选，全部各加一件，分类各加五件，确认前不动资金，确认后只记一次", () => {
    const { ui, economy } = createUi();
    expect(ui.addPurchaseBatch()).toBe(0);
    ui.openPurchase("supplier_market");
    ui.setPurchaseCategoryFilter(null);
    ui.stepPurchaseQuantity(WATER, 2);
    const before = economy.getWalletBalanceCents();
    expect(ui.addPurchaseBatch()).toBe(10);
    const category = ui.getPurchaseView()!.lines.find(l => l.itemId === WATER)!.categoryId;
    ui.setPurchaseCategoryFilter(category);
    const n = ui.getPurchaseView()!.visibleLines.length;
    expect(ui.addPurchaseBatch(5)).toBe(n * 5);
    const draft = ui.getPurchaseView()!;
    expect(draft.lines.find(l => l.itemId === WATER)?.selectedQuantity).toBe(8);
    expect(draft.lines.filter(l => l.categoryId !== category).every(l => l.selectedQuantity === 1)).toBe(true);
    expect(economy.getWalletBalanceCents()).toBe(before);
    expect(economy.getWarehouseTotalQuantity()).toBe(0);
    expect(ui.submitPurchase()).toBe(true);
    ui.submitPurchase();
    expect(economy.getWalletBalanceCents()).toBe(before - draft.draftTotalCents);
    expect(economy.getWarehouseTotalQuantity()).toBe(12 + n * 5);
  });
  it("跳过超预算商品，满仓不再追加", () => {
    const config = withInitialFunds(65);
    const { ui } = createUiWithConfig(createEconomy(config), config);
    ui.openPurchase("supplier_market");
    ui.setPurchaseCategoryFilter(null);
    expect(ui.addPurchaseBatch()).toBe(1);
    expect(ui.getPurchaseView()?.draftTotalCents).toBe(65);
    expect(ui.addPurchaseBatch()).toBe(0);
    const full = createUi().ui;
    full.openPurchase("supplier_market");
    full.setPurchaseCategoryFilter(null);
    full.setPurchaseQuantity(WATER, 198);
    expect(full.addPurchaseBatch(5)).toBe(2);
    expect(full.getPurchaseView()?.draftQuantity).toBe(200);
    expect(full.addPurchaseBatch()).toBe(0);
    expect(full.getFeedback()?.message).toContain("仓位已满");
  });
});

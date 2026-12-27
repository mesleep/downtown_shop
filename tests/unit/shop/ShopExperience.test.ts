import { describe, expect, it } from "vitest";
import { drivePlayer } from "../../fixtures/motion/PlayerMotionTestHelper";
import type { GameConfigRegistry } from "../../../assets/scripts/domain/config/ConfigRegistry";
import { ShopUiController } from "../../../assets/scripts/presentation/shop/ShopUiController";
import {
  classifyStockStatus,
  priceCentsToSliderFraction,
  priceSliderBounds,
  sliderFractionToPriceCents,
  sliderFractionToQuantity,
  stockStatusLabel,
} from "../../../assets/scripts/presentation/shop/StockStatus";
import {
  createTestNavigation,
  createTestSession,
  PRODUCTION_GAME_CONFIG,
} from "../../fixtures/config/ProductionConfigFixture";
import {
  buildTestConfigWith,
  createEconomy,
  reserve,
  SHOP_ID,
  SNACK_SHELF,
  WAREHOUSE_ID,
  WATER,
} from "../../fixtures/economy/EconomyFixture";

function formalUi(): { economy: ReturnType<typeof createEconomy>; session: ReturnType<typeof createTestSession>; ui: ShopUiController } {
  const economy = createEconomy(PRODUCTION_GAME_CONFIG);
  const session = createTestSession();
  return { economy, session, ui: new ShopUiController(session, economy, PRODUCTION_GAME_CONFIG) };
}

function customUi(mutate: (collections: Map<string, Record<string, unknown>>) => void): {
  economy: ReturnType<typeof createEconomy>;
  ui: ShopUiController;
  config: GameConfigRegistry;
} {
  const config = buildTestConfigWith((_manifest, collections) => mutate(collections));
  const economy = createEconomy(config);
  return { economy, ui: new ShopUiController(createTestSession(), economy, config), config };
}

function buyAndRestock(ui: ShopUiController, buyQuantity: number, restockQuantity: number): void {
  expect(ui.openPurchase("supplier_market")).toBe(true);
  expect(ui.setPurchaseQuantity(WATER, buyQuantity)).toBe(true);
  expect(ui.submitPurchase()).toBe(true);
  ui.closeModal();
  expect(ui.openShelf(SNACK_SHELF)).toBe(true);
  expect(ui.selectShelfItem(WATER)).toBe(true);
  if (restockQuantity > 0) {
    expect(ui.setShelfQuantity(restockQuantity)).toBe(true);
    expect(ui.restockSelected()).toBe(true);
  }
}

function checkoutOne(ui: ShopUiController): void {
  expect(ui.openCheckout()).toBe(true);
  expect(ui.createTrialCustomerOrder()).toBe(true);
  expect(ui.beginServingPendingOrder()).toBe(true);
  expect(ui.completePendingCheckout()).toBe(true);
}

describe("TASK-006A UX-T01–UX-T17 经营体验优化", () => {
  it("UX-T01 正式配置为1000元/160速度（015F-10 用户再提速 G 方案），地图与时钟参数不变；历史fixture独立保留3000/128", () => {
    const balance = PRODUCTION_GAME_CONFIG.getBalance();
    expect(balance.initialFundsCents).toBe(100000);
    expect(balance.moveSpeedUnitsPerSecond).toBe(160);
    expect(balance.realMillisecondsPerGameMinute).toBe(625);
    expect(balance.initialTime).toEqual({ dayIndex: 0, minuteOfDay: 480 });
    expect(PRODUCTION_GAME_CONFIG.getRegion("scene_shop")).toMatchObject({ gridWidth: 30, gridHeight: 22 });
    const session = createTestSession();
    const navigation = createTestNavigation(session, {
      moveSpeedUnitsPerSecond: PRODUCTION_GAME_CONFIG.getBalance().moveSpeedUnitsPerSecond,
    });
    expect(navigation.getMoveSpeed()).toBe(160);
    const moved = drivePlayer(navigation, { x: 1, y: 0 }, 0.5);
    expect(moved.blocked).toBe(false);
    // TASK-015F-10 生产默认 160px/s：从静止起步 0.5s = 6步加速(6.6667+2.6667) + 24步满速(64.0) = 73.3333px（不再瞬时满速）。
    expect(moved.position.x).toBeCloseTo(balance.initialRegionId === "scene_shop" ? 480 + 73.33333333333333 : 0, 5);
  });

  it("UX-T02 采购滑条覆盖任意合法整数数量并可精确设定", () => {
    const { ui } = formalUi();
    ui.openPurchase("supplier_market");
    expect(ui.getPurchaseView()?.lines.find((line) => line.itemId === WATER)?.maxPurchasableQuantity).toBe(200);
    expect(ui.setPurchaseQuantityFromSlider(WATER, 0)).toBe(true);
    expect(ui.getPurchaseView()?.lines.find((line) => line.itemId === WATER)?.selectedQuantity).toBe(0);
    expect(ui.setPurchaseQuantityFromSlider(WATER, 0.337)).toBe(true);
    expect(ui.getPurchaseView()?.lines.find((line) => line.itemId === WATER)?.selectedQuantity).toBe(67);
    expect(ui.setPurchaseQuantity(WATER, 73)).toBe(true);
    expect(ui.getPurchaseView()?.lines.find((line) => line.itemId === WATER)?.selectedQuantity).toBe(73);
    expect(ui.stepPurchaseQuantity(WATER, 1)).toBe(true);
    expect(ui.getPurchaseView()?.lines.find((line) => line.itemId === WATER)?.selectedQuantity).toBe(74);
    expect(ui.setPurchaseQuantityFromSlider(WATER, 1)).toBe(true);
    expect(ui.getPurchaseView()?.lines.find((line) => line.itemId === WATER)?.selectedQuantity).toBe(200);
    expect(sliderFractionToQuantity(0.5, 5)).toBe(3);
    expect(sliderFractionToQuantity(Number.NaN, 5)).toBe(0);
  });

  it("UX-T03 采购滑条上限正确考虑余额和仓库容量", () => {
    const { ui } = customUi((collections) => {
      const balance = collections.get("balance") as { balance: Record<string, unknown> };
      balance.balance.initialFundsCents = 500;
    });
    ui.openPurchase("supplier_market");
    const water = ui.getPurchaseView()?.lines.find((line) => line.itemId === WATER);
    expect(water?.maxPurchasableQuantity).toBe(4);
    expect(ui.setPurchaseQuantityFromSlider(WATER, 1)).toBe(true);
    expect(ui.getPurchaseView()?.lines.find((line) => line.itemId === WATER)?.selectedQuantity).toBe(4);
    expect(ui.stepPurchaseQuantity(WATER, 1)).toBe(true);
    expect(ui.getPurchaseView()?.lines.find((line) => line.itemId === WATER)?.selectedQuantity).toBe(4);
  });

  it("UX-T04 多商品草稿共享剩余预算与容量上限", () => {
    const { ui } = customUi((collections) => {
      const balance = collections.get("balance") as { balance: Record<string, unknown> };
      balance.balance.initialFundsCents = 500;
    });
    ui.openPurchase("supplier_market");
    expect(ui.setPurchaseQuantity("item_spicy_snack", 7)).toBe(true);
    expect(ui.getPurchaseView()?.lines.find((line) => line.itemId === WATER)?.maxPurchasableQuantity).toBe(0);
    expect(ui.setPurchaseQuantityFromSlider(WATER, 1)).toBe(true);
    expect(ui.getPurchaseView()?.lines.find((line) => line.itemId === WATER)?.selectedQuantity).toBe(0);
    expect(ui.setPurchaseQuantity("item_spicy_snack", 4)).toBe(true);
    expect(ui.getPurchaseView()?.lines.find((line) => line.itemId === WATER)?.maxPurchasableQuantity).toBe(2);
    expect(ui.setPurchaseQuantityFromSlider(WATER, 1)).toBe(true);
    expect(ui.getPurchaseView()?.lines.find((line) => line.itemId === WATER)?.selectedQuantity).toBe(2);
    expect(ui.setPurchaseQuantity("item_spicy_snack", 0)).toBe(true);
    expect(ui.getPurchaseView()?.lines.find((line) => line.itemId === WATER)?.maxPurchasableQuantity).toBe(4);
  });

  it("UX-T05 拖动采购滑条仅修改草稿，资金/库存/账本/快照不变", () => {
    const { economy, ui } = formalUi();
    ui.openPurchase("supplier_market");
    const before = JSON.stringify(economy.exportSnapshot());
    for (const fraction of [0, 0.1, 0.5, 1]) {
      expect(ui.setPurchaseQuantityFromSlider(WATER, fraction)).toBe(true);
      expect(JSON.stringify(economy.exportSnapshot())).toBe(before);
    }
    expect(economy.getWalletBalanceCents()).toBe(100000);
    expect(economy.getLedgerEntries()).toHaveLength(0);
  });

  it("UX-T06 明确确认采购才执行真实交易且仅扣款一次", () => {
    const { economy, ui } = formalUi();
    ui.openPurchase("supplier_market");
    ui.setPurchaseQuantityFromSlider(WATER, 0.05);
    expect(economy.getWalletBalanceCents()).toBe(100000);
    expect(ui.submitPurchase()).toBe(true);
    expect(economy.getWalletBalanceCents()).toBe(100000 - 10 * 110);
    expect(economy.getLedgerEntries()).toHaveLength(1);
    expect(ui.submitPurchase()).toBe(true);
    expect(economy.getWalletBalanceCents()).toBe(100000 - 10 * 110);
    expect(economy.getLedgerEntries()).toHaveLength(1);
  });

  it("UX-T07 补货最大值取仓库可转移量与货架剩余容量较小值", () => {
    const { economy, ui } = formalUi();
    buyAndRestock(ui, 40, 35);
    const detail = ui.getShelfView()?.detail;
    expect(detail?.maxRestockQuantity).toBe(5);
    expect(detail?.warehouseQuantity).toBe(5);
    expect(ui.setShelfQuantityFromSlider(1)).toBe(true);
    expect(ui.getShelfView()?.detail?.restockDraftQuantity).toBe(5);
    expect(ui.setShelfQuantityFromSlider(0.5)).toBe(true);
    expect(ui.getShelfView()?.detail?.restockDraftQuantity).toBe(3);
    expect(economy.getInventoryRecord(SNACK_SHELF, WATER)?.quantity).toBe(35);
  });

  it("UX-T08 一键补满按货架剩余容量真实转移库存", () => {
    const { economy, ui } = formalUi();
    buyAndRestock(ui, 60, 0);
    expect(ui.getShelfView()?.detail?.maxRestockQuantity).toBe(40);
    expect(ui.fillShelfToCapacity()).toBe(true);
    expect(economy.getInventoryRecord(SNACK_SHELF, WATER)?.quantity).toBe(40);
    expect(economy.getInventoryRecord(WAREHOUSE_ID, WATER)?.quantity).toBe(20);
    expect(ui.getShelfView()?.usedQuantity).toBe(40);
    expect(ui.fillShelfToCapacity()).toBe(false);
  });

  it("UX-T09 批量下架只移未预留库存，预留库存绝不被侵占", () => {
    const { economy, ui } = formalUi();
    buyAndRestock(ui, 10, 6);
    reserve(economy, "opt-reserved", [{ itemId: WATER, containerId: SNACK_SHELF, quantity: 4 }]);
    expect(ui.removeAllAvailableSelected()).toBe(true);
    expect(economy.getInventoryRecord(SNACK_SHELF, WATER)).toMatchObject({ quantity: 4, reservedQuantity: 4 });
    expect(economy.getInventoryRecord(WAREHOUSE_ID, WATER)?.quantity).toBe(6);
    expect(ui.removeAllAvailableSelected()).toBe(false);
    expect(ui.getFeedback()?.kind).toBe("error");
  });

  it("UX-T10 定价滑条动态范围且只产生整数分草稿", () => {
    const { economy, ui } = formalUi();
    buyAndRestock(ui, 10, 6);
    const detail = ui.getShelfView()?.detail;
    expect(detail).toMatchObject({ priceSliderMinCents: 50, priceSliderMaxCents: 300, proposedPriceCents: 150 });
    expect(priceSliderBounds(250)).toEqual({ minCents: 83, maxCents: 500 });
    expect(ui.setShelfPriceFromSlider(0)).toBe(true);
    expect(ui.getShelfView()?.detail?.proposedPriceCents).toBe(50);
    expect(ui.setShelfPriceFromSlider(0.333)).toBe(true);
    expect(ui.getShelfView()?.detail?.proposedPriceCents).toBe(Math.round(50 + 0.333 * 250));
    expect(economy.getRetailPrice(WATER)).toBe(150);
    expect(priceCentsToSliderFraction(150, 50, 300)).toBeCloseTo(0.4, 9);
    expect(sliderFractionToPriceCents(0.4, 50, 300)).toBe(150);
    expect(sliderFractionToPriceCents(2, 50, 300)).toBe(300);
  });

  it("UX-T11 精确分调整、确认定价与恢复参考价正常", () => {
    const { economy, ui } = formalUi();
    buyAndRestock(ui, 10, 6);
    expect(ui.previewShelfPrice(120)).toBe(true);
    expect(ui.nudgeShelfPrice(1)).toBe(true);
    expect(ui.getShelfView()?.detail?.proposedPriceCents).toBe(121);
    expect(economy.getRetailPrice(WATER)).toBe(150);
    expect(ui.confirmShelfPrice()).toBe(true);
    expect(economy.getRetailPrice(WATER)).toBe(121);
    expect(ui.getShelfView()?.detail?.priceDirty).toBe(false);
    expect(ui.previewShelfPrice(150)).toBe(true);
    expect(ui.confirmShelfPrice()).toBe(true);
    expect(economy.getRetailPrice(WATER)).toBe(150);
    expect(ui.restoreReferencePrice()).toBe(true);
    expect(economy.getRetailPrice(WATER)).toBe(150);
  });

  it("UX-T12 低于进价给出促销提示但核心允许确认，滑条外可精调到1分", () => {
    const { economy, ui } = formalUi();
    buyAndRestock(ui, 10, 6);
    expect(ui.previewShelfPrice(50)).toBe(true);
    expect(ui.getShelfView()?.detail).toMatchObject({ priceBelowCost: true, proposedUnitGrossProfitCents: -60 });
    expect(ui.getFeedback()?.message).toContain("低于进货价");
    expect(economy.getRetailPrice(WATER)).toBe(150);
    expect(ui.confirmShelfPrice()).toBe(true);
    expect(economy.getRetailPrice(WATER)).toBe(50);
    expect(ui.previewShelfPrice(2)).toBe(true);
    expect(ui.nudgeShelfPrice(-1)).toBe(true);
    expect(ui.getShelfView()?.detail?.proposedPriceCents).toBe(1);
    expect(ui.confirmShelfPrice()).toBe(true);
    expect(economy.getRetailPrice(WATER)).toBe(1);
    expect(ui.nudgeShelfPrice(-1)).toBe(false);
  });

  it("UX-T13 改价草稿/确认均不改变已锁定订单价格", () => {
    const { economy, ui } = formalUi();
    buyAndRestock(ui, 10, 6);
    reserve(economy, "opt-locked", [{ itemId: WATER, containerId: SNACK_SHELF, quantity: 4 }]);
    ui.previewShelfPrice(200);
    expect(economy.getOrder("opt-locked")?.lines[0]?.unitPriceCents).toBe(150);
    expect(ui.confirmShelfPrice()).toBe(true);
    expect(economy.getRetailPrice(WATER)).toBe(200);
    expect(economy.getOrder("opt-locked")?.lines[0]?.unitPriceCents).toBe(150);
  });

  it("UX-T14 库存状态阈值集中且带文字标签，货架明细正确分类", () => {
    expect(classifyStockStatus(0, 40)).toBe("out");
    expect(classifyStockStatus(1, 40)).toBe("low");
    expect(classifyStockStatus(4, 40)).toBe("low");
    expect(classifyStockStatus(10, 40)).toBe("low");
    expect(classifyStockStatus(11, 40)).toBe("sufficient");
    expect(classifyStockStatus(25, 40)).toBe("sufficient");
    expect(classifyStockStatus(39, 40)).toBe("sufficient");
    expect(classifyStockStatus(40, 40)).toBe("full");
    expect(classifyStockStatus(0, 0)).toBe("out");
    expect(["out", "low", "sufficient", "full"].map((status) => stockStatusLabel(status as never))).toEqual([
      "缺货", "库存不足", "库存充足", "已满",
    ]);
    const { ui } = formalUi();
    buyAndRestock(ui, 10, 6);
    const items = ui.getShelfView()?.items ?? [];
    expect(items.find((item) => item.itemId === WATER)?.stockStatus).toBe("low");
    expect(items.find((item) => item.itemId === "item_spicy_snack")?.stockStatus).toBe("out");
  });

  it("UX-T15 正式1000元完整案例：采购10瓶→上架6→售4，资金99500/毛利160", () => {
    const { economy, ui } = formalUi();
    expect(economy.getWalletBalanceCents()).toBe(100000);
    buyAndRestock(ui, 10, 6);
    expect(economy.getWalletBalanceCents()).toBe(98900);
    checkoutOne(ui);
    expect(economy.getWalletBalanceCents()).toBe(99500);
    expect(economy.getRetailPrice(WATER)).toBe(150);
    expect(economy.getDailySummary(0)).toMatchObject({
      salesRevenueCents: 600, costOfGoodsSoldCents: 440, grossProfitCents: 160, remainingInventoryValueCents: 660,
    });
    const view = ui.getCheckoutView();
    expect(view).toMatchObject({ walletBalanceCents: 99500, remainingInventoryQuantity: 6, firstSaleCelebration: true });
    expect(ui.getFeedback()?.message).toContain("小店的第一笔生意");
  });

  it("UX-T16 首次销售成就反馈只出现一次，下一笔为普通反馈", () => {
    const { economy, ui } = formalUi();
    buyAndRestock(ui, 10, 6);
    checkoutOne(ui);
    expect(ui.getCheckoutView()?.firstSaleCelebration).toBe(true);
    expect(ui.completePendingCheckout()).toBe(true);
    expect(economy.getWalletBalanceCents()).toBe(99500);
    expect(ui.createTrialCustomerOrder()).toBe(true);
    expect(ui.getCheckoutView()?.firstSaleCelebration).toBe(false);
    expect(ui.beginServingPendingOrder()).toBe(true);
    expect(ui.completePendingCheckout()).toBe(true);
    expect(ui.getCheckoutView()?.firstSaleCelebration).toBe(false);
    expect(ui.getFeedback()?.message).toContain("交易完成");
    expect(ui.getFeedback()?.message).not.toContain("第一笔");
  });

  it("UX-T17 关闭弹窗释放自身暂停令牌、清空草稿且不改真实状态；历史3000 fixture仍在", () => {
    const { economy, session, ui } = formalUi();
    const before = JSON.stringify(economy.exportSnapshot());
    ui.openPurchase("supplier_market");
    ui.setPurchaseQuantityFromSlider(WATER, 0.5);
    expect(session.getPauseCount()).toBe(1);
    ui.closeModal();
    expect(session.getPauseCount()).toBe(0);
    expect(ui.isOpen()).toBe(false);
    expect(JSON.stringify(economy.exportSnapshot())).toBe(before);
    ui.openPurchase("supplier_market");
    expect(ui.getPurchaseView()?.draftQuantity).toBe(0);
    ui.closeModal();
    const legacy = createEconomy();
    expect(legacy.getWalletBalanceCents()).toBe(300000);
    expect(SHOP_ID).toBe("shop_main");
  });

describe("TASK-006A 补充验收 FIX-02/FIX-03", () => {
  it("数字键盘精确编辑采购数量：仅数字/范围校验/确认只改草稿/取消不改", () => {
    const { economy, ui } = formalUi();
    ui.openPurchase("supplier_market");
    expect(ui.openPurchaseQuantityEditor(WATER)).toBe(true);
    expect(ui.inputNumericKey("clear")).toBe(true);
    expect(ui.inputNumericKey("x")).toBe(false);
    for (const key of ["3", "6"]) expect(ui.inputNumericKey(key)).toBe(true);
    expect(ui.getNumericEditor()?.text).toBe("36");
    expect(ui.confirmNumericEditor()).toBe(true);
    expect(ui.getPurchaseView()?.lines.find((line) => line.itemId === WATER)?.selectedQuantity).toBe(36);
    expect(economy.getWalletBalanceCents()).toBe(100000);
    expect(economy.getLedgerEntries()).toHaveLength(0);
    ui.openPurchaseQuantityEditor(WATER);
    ui.inputNumericKey("clear");
    for (const key of ["2", "0", "1"]) expect(ui.inputNumericKey(key)).toBe(true);
    expect(ui.confirmNumericEditor()).toBe(false);
    expect(ui.getNumericEditor()?.error).toContain("超出");
    expect(ui.getNumericEditor()?.text).toBe("201");
    ui.cancelNumericEditor();
    expect(ui.getPurchaseView()?.lines.find((line) => line.itemId === WATER)?.selectedQuantity).toBe(36);
  });

  it("数字键盘精确编辑补货数量并拒绝超范围，不移动真实库存", () => {
    const { economy, ui } = formalUi();
    buyAndRestock(ui, 10, 0);
    ui.openRestockQuantityEditor();
    ui.inputNumericKey("clear");
    ui.inputNumericKey("6");
    expect(ui.confirmNumericEditor()).toBe(true);
    expect(ui.getShelfView()?.detail?.restockDraftQuantity).toBe(6);
    expect(economy.getInventoryRecord(SNACK_SHELF, WATER)?.quantity ?? 0).toBe(0);
    ui.openRestockQuantityEditor();
    ui.inputNumericKey("clear");
    ui.inputNumericKey("9");
    ui.inputNumericKey("9");
    expect(ui.confirmNumericEditor()).toBe(false);
    expect(ui.getNumericEditor()?.error).toContain("最多可补货量 10");
    ui.cancelNumericEditor();
    expect(ui.getShelfView()?.detail?.restockDraftQuantity).toBe(6);
  });

  it("数字键盘精确输入元转整数分、拒绝非法/负数/多小数，确认先生效草稿", () => {
    const { economy, ui } = formalUi();
    buyAndRestock(ui, 10, 6);
    ui.openPriceEditor();
    ui.inputNumericKey("clear");
    for (const key of ["1", ".", "2", "3"]) ui.inputNumericKey(key);
    expect(ui.getNumericEditor()?.text).toBe("1.23");
    expect(ui.confirmNumericEditor()).toBe(true);
    expect(ui.getShelfView()?.detail?.proposedPriceCents).toBe(123);
    expect(economy.getRetailPrice(WATER)).toBe(150);
    ui.openPriceEditor();
    ui.inputNumericKey("clear");
    ui.inputNumericKey("-");
    expect(ui.getNumericEditor()?.error).toContain("只允许数字");
    ui.inputNumericKey("clear");
    ui.inputNumericKey("0");
    ui.inputNumericKey(".");
    ui.inputNumericKey("0");
    expect(ui.confirmNumericEditor()).toBe(false);
    expect(ui.getNumericEditor()?.error).toContain("大于0");
    ui.cancelNumericEditor();
    expect(economy.getRetailPrice(WATER)).toBe(150);
    expect(ui.confirmShelfPrice()).toBe(true);
    expect(economy.getRetailPrice(WATER)).toBe(123);
  });

  it("FIX-03 混合货架整体已满与单商品自身库存/预留可售状态分离", () => {
    const { economy, ui } = formalUi();
    ui.openPurchase("supplier_market");
    ui.setPurchaseQuantity(WATER, 20);
    ui.setPurchaseQuantity("item_spicy_snack", 15);
    ui.setPurchaseQuantity("item_biscuit", 5);
    expect(ui.submitPurchase()).toBe(true);
    ui.closeModal();
    ui.openShelf(SNACK_SHELF);
    ui.selectShelfItem(WATER);
    ui.setShelfQuantity(20);
    expect(ui.restockSelected()).toBe(true);
    ui.selectShelfItem("item_spicy_snack");
    ui.setShelfQuantity(15);
    expect(ui.restockSelected()).toBe(true);
    ui.selectShelfItem("item_biscuit");
    ui.setShelfQuantity(5);
    expect(ui.restockSelected()).toBe(true);
    const full = ui.getShelfView();
    expect(full?.usedQuantity).toBe(40);
    expect(full?.isFull).toBe(true);
    expect(full?.remainingCapacity).toBe(0);
    expect(full?.items.find((item) => item.itemId === WATER)).toMatchObject({ shelfQuantity: 20, stockStatus: "sufficient" });
    expect(full?.items.find((item) => item.itemId === "item_spicy_snack")).toMatchObject({ shelfQuantity: 15, stockStatus: "sufficient" });
    expect(full?.items.find((item) => item.itemId === "item_biscuit")).toMatchObject({ shelfQuantity: 5, stockStatus: "low" });
    expect(full?.detail?.maxRestockQuantity).toBe(0);
    reserve(economy, "fix03-reserved", [{ itemId: "item_biscuit", containerId: SNACK_SHELF, quantity: 5 }]);
    ui.selectShelfItem("item_biscuit");
    const reserved = ui.getShelfView()?.items.find((item) => item.itemId === "item_biscuit");
    expect(reserved).toMatchObject({ shelfQuantity: 5, reservedQuantity: 5, availableQuantity: 0, availableStatus: "out", stockStatus: "out" });
  });
});
});

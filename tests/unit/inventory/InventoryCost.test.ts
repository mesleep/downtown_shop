import { describe, expect, it } from "vitest";
import { EconomyError } from "../../../assets/scripts/domain/economy/EconomyError";
import { InventoryContainer } from "../../../assets/scripts/domain/inventory/InventoryContainer";
import {
  calculateCostOutCents,
  calculateRemainingCostCents,
} from "../../../assets/scripts/domain/inventory/InventoryRecord";
import { ShopEconomy } from "../../../assets/scripts/domain/shop/ShopEconomy";
import {
  beginServing,
  checkout,
  createEconomy,
  DAILY_SHELF,
  purchase,
  reserve,
  SNACK_SHELF,
  transfer,
  WAREHOUSE_ID,
  WATER,
  withPurchasePrice,
} from "../../fixtures/economy/EconomyFixture";
import { TEST_GAME_CONFIG } from "../../fixtures/config/ProductionConfigFixture";

function expectCode(action: () => unknown, code: string): void {
  try {
    action();
  } catch (error: unknown) {
    expect(error).toBeInstanceOf(EconomyError);
    expect((error as EconomyError).code).toBe(code);
    return;
  }
  throw new Error(`Expected EconomyError ${code}`);
}

describe("TASK-005 库存、移动加权成本与整分分摊", () => {
  it("E12 两次不同采购价按移动加权平均合并：10×110 + 10×130 = 20件/2400分，平均120分", () => {
    const economy = createEconomy(withPurchasePrice(WATER, 110));
    purchase(economy, "avg-1", [{ itemId: WATER, quantity: 10 }]);
    const between = ShopEconomy.restore(economy.exportSnapshot(), withPurchasePrice(WATER, 130));
    purchase(between, "avg-2", [{ itemId: WATER, quantity: 10 }]);
    expect(between.getInventoryRecord(WAREHOUSE_ID, WATER)).toMatchObject({
      quantity: 20,
      reservedQuantity: 0,
      totalCostCents: 2400,
    });
    expect(between.getWalletBalanceCents()).toBe(300000 - 1100 - 1300);
    expect(between.getInventoryValueCents()).toBe(2400);
  });

  it("E11/E12 部分转移6件分摊720分，商品总数量20与总成本2400守恒，钱包/账本不重复计费", () => {
    const economy = createEconomy(withPurchasePrice(WATER, 110));
    purchase(economy, "move-1", [{ itemId: WATER, quantity: 10 }]);
    const config2 = withPurchasePrice(WATER, 130);
    const weighted = ShopEconomy.restore(economy.exportSnapshot(), config2);
    purchase(weighted, "move-2", [{ itemId: WATER, quantity: 10 }]);
    const walletBefore = weighted.getWalletBalanceCents();
    const ledgerBefore = weighted.getLedgerEntries().length;
    const moved = transfer(weighted, "move-shelf", WATER, WAREHOUSE_ID, SNACK_SHELF, 6);
    expect(moved.costCents).toBe(720);
    expect(moved.idempotent).toBe(false);
    expect(weighted.getInventoryRecord(WAREHOUSE_ID, WATER)).toMatchObject({ quantity: 14, totalCostCents: 1680 });
    expect(weighted.getInventoryRecord(SNACK_SHELF, WATER)).toMatchObject({ quantity: 6, totalCostCents: 720 });
    expect(weighted.getTotalInventoryQuantity()).toBe(20);
    expect(weighted.getInventoryValueCents()).toBe(2400);
    expect(weighted.getWalletBalanceCents()).toBe(walletBefore);
    expect(weighted.getLedgerEntries()).toHaveLength(ledgerBefore);
    expect(weighted.getDailySummary(0)).toMatchObject({
      purchaseSpendingCents: 2400,
      salesRevenueCents: 0,
      costOfGoodsSoldCents: 0,
      netCashChangeCents: -2400,
      remainingInventoryValueCents: 2400,
    });
    // 下架回仓库成本与数量同样守恒。
    const back = transfer(weighted, "move-back", WATER, SNACK_SHELF, WAREHOUSE_ID, 6);
    expect(back.costCents).toBe(720);
    expect(weighted.getInventoryRecord(SNACK_SHELF, WATER)).toBeNull();
    expect(weighted.getInventoryRecord(WAREHOUSE_ID, WATER)).toMatchObject({ quantity: 20, totalCostCents: 2400 });
  });

  it("E12/E24 301分/3件：逐件按 floor 分摊100、100、101，最后一件结清剩余成本归零", () => {
    expect(calculateCostOutCents(301, 3, 1)).toBe(100);
    expect(calculateCostOutCents(201, 2, 1)).toBe(100);
    expect(calculateCostOutCents(101, 1, 1)).toBe(101);
    expect(calculateRemainingCostCents(301, 3, 1)).toBe(201);
    const economy = createEconomy(withPurchasePrice(WATER, 100));
    purchase(economy, "round-1", [{ itemId: WATER, quantity: 2 }]);
    const config2 = withPurchasePrice(WATER, 101);
    const weighted = ShopEconomy.restore(economy.exportSnapshot(), config2);
    purchase(weighted, "round-2", [{ itemId: WATER, quantity: 1 }]);
    expect(weighted.getInventoryRecord(WAREHOUSE_ID, WATER)).toMatchObject({ quantity: 3, totalCostCents: 301 });
    expect(transfer(weighted, "round-shelf", WATER, WAREHOUSE_ID, SNACK_SHELF, 3).costCents).toBe(301);
    const costs: number[] = [];
    for (let index = 1; index <= 3; index += 1) {
      reserve(weighted, `round-order-${index}`, [{ itemId: WATER, containerId: SNACK_SHELF, quantity: 1 }]);
      beginServing(weighted, `round-order-${index}`);
      costs.push(checkout(weighted, `round-order-${index}`).costOfGoodsSoldCents);
      expect(weighted.getInventoryRecord(SNACK_SHELF, WATER)?.totalCostCents ?? 0).toBe([201, 101, 0][index - 1]);
    }
    expect(costs).toEqual([100, 100, 101]);
    expect(costs.reduce((sum, value) => sum + value, 0)).toBe(301);
    expect(weighted.getInventoryRecord(SNACK_SHELF, WATER)).toBeNull();
    expect(weighted.getInventoryValueCents()).toBe(0);
    expect(weighted.getWalletBalanceCents()).toBe(300000 - 301 + 3 * 150);
    const summary = weighted.getDailySummary(0);
    expect(summary).toMatchObject({
      purchaseSpendingCents: 301,
      salesRevenueCents: 450,
      costOfGoodsSoldCents: 301,
      grossProfitCents: 149,
      netCashChangeCents: 149,
      remainingInventoryValueCents: 0,
    });
  });

  it("E10 容器容量按总件数限制，超容量拒绝且原库存/成本不变", () => {
    const container = new InventoryContainer("test_shelf", "shelf", 3);
    container.addStock("a", 2, 200);
    container.addStock("b", 1, 50);
    expect(container.getTotalQuantity()).toBe(3);
    expect(container.getRemainingCapacity()).toBe(0);
    expectCode(() => container.addStock("c", 1, 10), "CAPACITY_EXCEEDED");
    expect(container.getTotalQuantity()).toBe(3);
    expect(container.getRecord("c")).toBeNull();
    expect(container.getTotalCostCents()).toBe(250);
  });

  it("E18 预留库存不可转移/下架；未预留部分可动，非法移动不改数量/成本/预留", () => {
    const container = new InventoryContainer("test_shelf", "shelf", 10);
    container.addStock("a", 5, 550);
    container.reserve("a", 2);
    expectCode(() => container.removeAvailable("a", 4), "INSUFFICIENT_AVAILABLE_STOCK");
    expect(container.getRecord("a")).toMatchObject({ quantity: 5, reservedQuantity: 2, totalCostCents: 550 });
    expect(container.removeAvailable("a", 3)).toBe(330);
    expect(container.getRecord("a")).toMatchObject({ quantity: 2, reservedQuantity: 2, totalCostCents: 220 });
    expectCode(() => container.removeAvailable("a", 1), "INSUFFICIENT_AVAILABLE_STOCK");
    expect(container.getRecord("a")).toMatchObject({ quantity: 2, reservedQuantity: 2, totalCostCents: 220 });
    expectCode(() => container.releaseReservation("a", 3), "RESERVATION_MISMATCH");
    container.releaseReservation("a", 1);
    expect(container.getAvailableQuantity("a")).toBe(1);
  });

  it("库存记录返回只读副本，外部修改不会破坏容器内部数据", () => {
    const economy = createEconomy(TEST_GAME_CONFIG);
    purchase(economy, "copy-guard", [{ itemId: WATER, quantity: 2 }]);
    const record = economy.getInventoryRecord(WAREHOUSE_ID, WATER);
    expect(record).not.toBeNull();
    expect(Object.isFrozen(record)).toBe(true);
    expect(() => { (record as { quantity: number }).quantity = 999; }).toThrow();
    const records = economy.getContainerRecords(WAREHOUSE_ID);
    expect(Object.isFrozen(records)).toBe(true);
    expect(() => (records as unknown as unknown[]).push({})).toThrow();
    expect(economy.getInventoryRecord(WAREHOUSE_ID, WATER)?.quantity).toBe(2);
    expect(economy.getInventoryRecord(DAILY_SHELF, WATER)).toBeNull();
  });
});

import { describe, expect, it } from "vitest";
import { PurchaseStock } from "../../../assets/scripts/application/economy/PurchaseStock";
import { EconomyError } from "../../../assets/scripts/domain/economy/EconomyError";
import {
  beginServing,
  buildTestConfigWith,
  cancel,
  checkout,
  createEconomy,
  DAILY_SHELF,
  DAY0_MORNING,
  DAY0_NOON,
  DAY1_MORNING,
  purchase,
  reserve,
  setPrice,
  SHOP_ID,
  SNACK_SHELF,
  SPICY,
  transfer,
  WAREHOUSE_ID,
  WATER,
} from "../../fixtures/economy/EconomyFixture";
import { TEST_GAME_CONFIG } from "../../fixtures/config/ProductionConfigFixture";
import { ShopEconomy } from "../../../assets/scripts/domain/shop/ShopEconomy";
import type { GameConfigRegistry } from "../../../assets/scripts/domain/config/ConfigRegistry";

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

function withInitialFunds(initialFundsCents: number): GameConfigRegistry {
  return buildTestConfigWith((_manifest, collections) => {
    const balance = collections.get("balance") as { balance: Record<string, unknown> };
    balance.balance.initialFundsCents = initialFundsCents;
  });
}

function stockedWater(quantity = 10, shelfQuantity = 6): ShopEconomy {
  const economy = createEconomy();
  purchase(economy, `stock-${quantity}`, [{ itemId: WATER, quantity }]);
  if (shelfQuantity > 0) {
    transfer(economy, `shelf-${quantity}-${shelfQuantity}`, WATER, WAREHOUSE_ID, SNACK_SHELF, shelfQuantity);
  }
  return economy;
}

describe("TASK-005 采购、库存转移、定价与订单", () => {
  it("E03 正常采购扣款并入库，写采购账本且按日汇总", () => {
    const economy = createEconomy();
    const result = purchase(economy, "p-normal", [{ itemId: WATER, quantity: 10 }]);
    expect(result).toMatchObject({ transactionId: "purchase:p-normal", totalCostCents: 1100, idempotent: false });
    expect(economy.getWalletBalanceCents()).toBe(298900);
    expect(economy.getInventoryRecord(WAREHOUSE_ID, WATER)).toMatchObject({
      quantity: 10, reservedQuantity: 0, totalCostCents: 1100,
    });
    expect(economy.getInventoryRecord(SNACK_SHELF, WATER)).toBeNull();
    expect(economy.getLedgerEntries()).toEqual([
      expect.objectContaining({
        entryId: "entry:purchase:p-normal",
        transactionId: "purchase:p-normal",
        shopId: SHOP_ID,
        type: "purchase",
        gameTime: DAY0_MORNING,
        cashDeltaCents: -1100,
        revenueCents: 0,
        costOfGoodsSoldCents: 0,
        operatingExpenseCents: 0,
      }),
    ]);
    expect(economy.getDailySummary(0)).toEqual({
      shopId: SHOP_ID,
      dayIndex: 0,
      purchaseSpendingCents: 1100,
      salesRevenueCents: 0,
      costOfGoodsSoldCents: 0,
      grossProfitCents: 0,
      operatingExpenseCents: 0,
      netProfitCents: 0,
      netCashChangeCents: -1100,
      remainingInventoryValueCents: 1100,
    });
  });

  it("E04 采购资金不足时整笔失败，钱包/库存/账本/幂等记录/汇总均不变", () => {
    const economy = createEconomy(withInitialFunds(1000));
    expect(economy.getWalletBalanceCents()).toBe(1000);
    const before = JSON.stringify(economy.exportSnapshot());
    expectCode(() => purchase(economy, "p-insufficient", [{ itemId: WATER, quantity: 10 }]), "INSUFFICIENT_FUNDS");
    expect(JSON.stringify(economy.exportSnapshot())).toBe(before);
    expect(economy.getWalletBalanceCents()).toBe(1000);
    expect(economy.getTotalInventoryQuantity()).toBe(0);
    expect(economy.getLedgerEntries()).toHaveLength(0);
  });

  it("E05 无效供应商或商品拒绝，状态不变", () => {
    const economy = createEconomy();
    const before = JSON.stringify(economy.exportSnapshot());
    expectCode(
      () => purchase(economy, "bad-supplier", [{ itemId: WATER, quantity: 1 }], DAY0_MORNING, "supplier_missing"),
      "UNKNOWN_SUPPLIER",
    );
    expectCode(() => purchase(economy, "bad-item", [{ itemId: "item_missing", quantity: 1 }]), "UNKNOWN_ITEM");
    expectCode(() => purchase(economy, "empty-lines", []), "EMPTY_PURCHASE");
    expectCode(
      () => purchase(economy, "duplicate-lines", [{ itemId: WATER, quantity: 1 }, { itemId: WATER, quantity: 1 }]),
      "DUPLICATE_PURCHASE_LINE",
    );
    expectCode(
      () => purchase(economy, "bad-quantity", [{ itemId: WATER, quantity: 0 }]),
      "INVALID_QUANTITY",
    );
    expect(JSON.stringify(economy.exportSnapshot())).toBe(before);
  });

  it("E06 商品店铺等级与必需设备解锁条件检查，失败无变更", () => {
    const lockedByLevel = createEconomy(buildTestConfigWith((_manifest, collections) => {
      const items = (collections.get("items") as { items: Array<Record<string, unknown>> }).items;
      const item = items.find((candidate) => candidate.id === SPICY);
      if (item === undefined) throw new Error("missing spicy");
      item.unlockShopLevel = 2;
    }));
    const levelBefore = JSON.stringify(lockedByLevel.exportSnapshot());
    expectCode(() => purchase(lockedByLevel, "locked-level", [{ itemId: SPICY, quantity: 1 }]), "ITEM_LOCKED_BY_SHOP_LEVEL");
    expect(JSON.stringify(lockedByLevel.exportSnapshot())).toBe(levelBefore);
    // 未受等级限制的矿泉水仍可购买，证明是通用配置检查而非按商品名分支。
    expect(purchase(lockedByLevel, "still-allowed", [{ itemId: WATER, quantity: 1 }]).totalCostCents).toBe(110);

    const lockedByEquipment = createEconomy(buildTestConfigWith((_manifest, collections) => {
      const items = (collections.get("items") as { items: Array<Record<string, unknown>> }).items;
      const item = items.find((candidate) => candidate.id === SPICY);
      if (item === undefined) throw new Error("missing spicy");
      item.requiredEquipmentIds = ["equipment_qr_payment"];
    }));
    const equipmentBefore = JSON.stringify(lockedByEquipment.exportSnapshot());
    expectCode(() => purchase(lockedByEquipment, "locked-equipment", [{ itemId: SPICY, quantity: 1 }]), "EQUIPMENT_REQUIRED");
    expect(JSON.stringify(lockedByEquipment.exportSnapshot())).toBe(equipmentBefore);
    expect(lockedByEquipment.getEquipmentIds()).toEqual(["equipment_basic_checkout"]);
  });

  it("E07 多商品采购全部成功或全部失败；失败不留第一行的扣款/入库", () => {
    const ok = createEconomy();
    const result = purchase(ok, "multi-ok", [{ itemId: WATER, quantity: 2 }, { itemId: SPICY, quantity: 3 }]);
    expect(result.totalCostCents).toBe(415);
    expect(ok.getWalletBalanceCents()).toBe(300000 - 415);
    expect(ok.getInventoryRecord(WAREHOUSE_ID, WATER)).toMatchObject({ quantity: 2, totalCostCents: 220 });
    expect(ok.getInventoryRecord(WAREHOUSE_ID, SPICY)).toMatchObject({ quantity: 3, totalCostCents: 195 });
    expect(ok.getLedgerEntries()).toHaveLength(1);
    expect(ok.getLedgerEntries()[0]?.cashDeltaCents).toBe(-415);

    const poor = createEconomy(withInitialFunds(150));
    const before = JSON.stringify(poor.exportSnapshot());
    expectCode(
      () => purchase(poor, "multi-fail", [{ itemId: WATER, quantity: 1 }, { itemId: SPICY, quantity: 1 }]),
      "INSUFFICIENT_FUNDS",
    );
    expect(JSON.stringify(poor.exportSnapshot())).toBe(before);
    expect(poor.getWalletBalanceCents()).toBe(150);
    expect(poor.getInventoryRecord(WAREHOUSE_ID, WATER)).toBeNull();
    expect(poor.getInventoryRecord(WAREHOUSE_ID, SPICY)).toBeNull();
    expect(poor.getLedgerEntries()).toHaveLength(0);

    // 混合合法与非法商品同样整笔失败。
    const valid = createEconomy();
    const validBefore = JSON.stringify(valid.exportSnapshot());
    expectCode(
      () => purchase(valid, "multi-bad-item", [{ itemId: WATER, quantity: 1 }, { itemId: "item_missing", quantity: 1 }]),
      "UNKNOWN_ITEM",
    );
    expect(JSON.stringify(valid.exportSnapshot())).toBe(validBefore);
  });

  it("E08 仓库容量限制按总件数检查，超限不扣款/不入库", () => {
    const economy = createEconomy(buildTestConfigWith((_manifest, collections) => {
      const shops = (collections.get("shops") as { shops: Array<Record<string, unknown>> }).shops;
      shops[0]!.warehouseCapacity = 3;
    }));
    purchase(economy, "cap-1", [{ itemId: WATER, quantity: 2 }]);
    const before = JSON.stringify(economy.exportSnapshot());
    expectCode(() => purchase(economy, "cap-2", [{ itemId: SPICY, quantity: 2 }]), "CAPACITY_EXCEEDED");
    expect(JSON.stringify(economy.exportSnapshot())).toBe(before);
    expect(economy.getWarehouseTotalQuantity()).toBe(2);
    purchase(economy, "cap-fill", [{ itemId: SPICY, quantity: 1 }]);
    expect(economy.getWarehouseTotalQuantity()).toBe(3);
    expectCode(() => purchase(economy, "cap-over", [{ itemId: WATER, quantity: 1 }]), "CAPACITY_EXCEEDED");
    expect(economy.getWalletBalanceCents()).toBe(300000 - 220 - 65);
  });

  it("E09/E10 仓库到货架转移只动数量与成本，货架容量限制拒绝且不改状态", () => {
    const economy = createEconomy();
    purchase(economy, "tr-purchase", [{ itemId: WATER, quantity: 50 }]);
    const walletBefore = economy.getWalletBalanceCents();
    const ledgerBefore = economy.getLedgerEntries().length;
    const before = JSON.stringify(economy.exportSnapshot());
    expectCode(() => transfer(economy, "too-much-shelf", WATER, WAREHOUSE_ID, SNACK_SHELF, 41), "CAPACITY_EXCEEDED");
    expect(JSON.stringify(economy.exportSnapshot())).toBe(before);
    expect(economy.getInventoryRecord(WAREHOUSE_ID, WATER)).toMatchObject({ quantity: 50, totalCostCents: 5500 });
    expect(economy.getInventoryRecord(SNACK_SHELF, WATER)).toBeNull();

    const moved = transfer(economy, "fill-shelf", WATER, WAREHOUSE_ID, SNACK_SHELF, 40);
    expect(moved.costCents).toBe(4400);
    expect(economy.getInventoryRecord(SNACK_SHELF, WATER)).toMatchObject({ quantity: 40, totalCostCents: 4400 });
    expect(economy.getInventoryRecord(WAREHOUSE_ID, WATER)).toMatchObject({ quantity: 10, totalCostCents: 1100 });
    expect(economy.getWalletBalanceCents()).toBe(walletBefore);
    expect(economy.getLedgerEntries()).toHaveLength(ledgerBefore);
    expectCode(() => transfer(economy, "shelf-full", WATER, WAREHOUSE_ID, SNACK_SHELF, 1), "CAPACITY_EXCEEDED");
    expect(economy.getInventoryRecord(SNACK_SHELF, WATER)?.quantity).toBe(40);
  });

  it("E13 实际零售价只改门店经营状态，不修改静态 ItemDefinition/配置；边界与非法价格拒绝", () => {
    const economy = createEconomy();
    const itemBefore = TEST_GAME_CONFIG.getItem(WATER);
    const result = setPrice(economy, WATER, 200);
    expect(result).toEqual({ shopId: SHOP_ID, itemId: WATER, previousPriceCents: 150, priceCents: 200 });
    expect(economy.getRetailPrice(WATER)).toBe(200);
    expect(TEST_GAME_CONFIG.getItem(WATER)).toBe(itemBefore);
    expect(TEST_GAME_CONFIG.getItem(WATER).referenceRetailPriceCents).toBe(150);
    expect(Object.isFrozen(TEST_GAME_CONFIG.getItem(WATER))).toBe(true);
    // 低于进货成本是允许的（促销/清库存），但仍须为正且满足配置边界。
    expect(setPrice(economy, WATER, 50).priceCents).toBe(50);
    for (const invalid of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 1000001]) {
      expect(() => setPrice(economy, WATER, invalid)).toThrow(EconomyError);
    }
    expect(economy.getRetailPrice(WATER)).toBe(50);
    expectCode(() => setPrice(economy, "item_missing", 150), "UNKNOWN_ITEM");
    expect(economy.getRetailPrice(WATER)).toBe(50);
  });

  it("E14 正常订单预留只增 reservedQuantity 并锁定售价，不增收入/不扣实际库存", () => {
    const economy = stockedWater();
    const walletBefore = economy.getWalletBalanceCents();
    const ledgerBefore = economy.getLedgerEntries().length;
    const result = reserve(economy, "order-normal", [{ itemId: WATER, containerId: SNACK_SHELF, quantity: 4 }]);
    expect(result).toEqual({ orderId: "order-normal", status: "reserved", totalCents: 600 });
    expect(economy.getInventoryRecord(SNACK_SHELF, WATER)).toMatchObject({
      quantity: 6, reservedQuantity: 4, totalCostCents: 660,
    });
    expect(economy.getOrder("order-normal")).toEqual({
      orderId: "order-normal",
      shopId: SHOP_ID,
      customerId: "customer_test",
      status: "reserved",
      lines: [{ itemId: WATER, containerId: SNACK_SHELF, quantity: 4, unitPriceCents: 150 }],
    });
    expect(economy.getWalletBalanceCents()).toBe(walletBefore);
    expect(economy.getLedgerEntries()).toHaveLength(ledgerBefore);
    expect(economy.getDailySummary(0).salesRevenueCents).toBe(0);
    // 订单与库存查询结果为只读副本。
    const order = economy.getOrder("order-normal");
    expect(Object.isFrozen(order)).toBe(true);
    expect(Object.isFrozen(order?.lines)).toBe(true);
    expectCode(
      () => reserve(economy, "order-normal", [{ itemId: WATER, containerId: SNACK_SHELF, quantity: 1 }]),
      "ORDER_ID_ALREADY_EXISTS",
    );
  });

  it("E15 超量预留拒绝；多行订单任一行不足时整单不预留，重复商品行明确拒绝", () => {
    const economy = stockedWater();
    const before = JSON.stringify(economy.exportSnapshot());
    expectCode(
      () => reserve(economy, "order-over", [{ itemId: WATER, containerId: SNACK_SHELF, quantity: 7 }]),
      "INSUFFICIENT_AVAILABLE_STOCK",
    );
    expect(JSON.stringify(economy.exportSnapshot())).toBe(before);
    expectCode(
      () => reserve(economy, "order-dup-line", [
        { itemId: WATER, containerId: SNACK_SHELF, quantity: 1 },
        { itemId: WATER, containerId: SNACK_SHELF, quantity: 2 },
      ]),
      "DUPLICATE_ORDER_LINE",
    );
    expectCode(
      () => reserve(economy, "order-warehouse", [{ itemId: WATER, containerId: WAREHOUSE_ID, quantity: 1 }]),
      "INVALID_SALE_CONTAINER",
    );
    expect(JSON.stringify(economy.exportSnapshot())).toBe(before);

    // 多商品订单：矿泉水够、零食不够，水也不得被预留。
    purchase(economy, "spicy-stock", [{ itemId: SPICY, quantity: 10 }]);
    transfer(economy, "spicy-shelf", SPICY, WAREHOUSE_ID, SNACK_SHELF, 6);
    const multiBefore = JSON.stringify(economy.exportSnapshot());
    expectCode(
      () => reserve(economy, "order-multi-fail", [
        { itemId: WATER, containerId: SNACK_SHELF, quantity: 2 },
        { itemId: SPICY, containerId: SNACK_SHELF, quantity: 7 },
      ]),
      "INSUFFICIENT_AVAILABLE_STOCK",
    );
    expect(JSON.stringify(economy.exportSnapshot())).toBe(multiBefore);
    expect(economy.getInventoryRecord(SNACK_SHELF, WATER)?.reservedQuantity).toBe(0);
    expect(economy.getInventoryRecord(SNACK_SHELF, SPICY)?.reservedQuantity).toBe(0);
    expect(economy.getOrder("order-multi-fail")).toBeNull();
  });

  it("E16 多订单竞争同一库存不会超卖；E17 取消订单释放全部预留（reserved/serving）", () => {
    const economy = stockedWater(10, 6);
    reserve(economy, "order-a", [{ itemId: WATER, containerId: SNACK_SHELF, quantity: 4 }]);
    const before = JSON.stringify(economy.exportSnapshot());
    expectCode(
      () => reserve(economy, "order-b", [{ itemId: WATER, containerId: SNACK_SHELF, quantity: 3 }]),
      "INSUFFICIENT_AVAILABLE_STOCK",
    );
    expect(JSON.stringify(economy.exportSnapshot())).toBe(before);
    expect(economy.getInventoryRecord(SNACK_SHELF, WATER)?.reservedQuantity).toBe(4);
    expect(economy.getOrder("order-b")).toBeNull();
    expect(economy.getWalletBalanceCents()).toBe(300000 - 1100);
    expect(economy.getLedgerEntries()).toHaveLength(1);

    expect(cancel(economy, "order-a")).toEqual({ orderId: "order-a", status: "cancelled", idempotent: false });
    expect(economy.getInventoryRecord(SNACK_SHELF, WATER)?.reservedQuantity).toBe(0);
    expect(economy.getOrder("order-a")?.status).toBe("cancelled");
    expect(cancel(economy, "order-a")).toEqual({ orderId: "order-a", status: "cancelled", idempotent: true });
    expect(economy.getInventoryRecord(SNACK_SHELF, WATER)?.reservedQuantity).toBe(0);
    expect(economy.getWalletBalanceCents()).toBe(300000 - 1100);

    reserve(economy, "order-b", [{ itemId: WATER, containerId: SNACK_SHELF, quantity: 3 }]);
    expect(economy.getInventoryRecord(SNACK_SHELF, WATER)?.reservedQuantity).toBe(3);
    beginServing(economy, "order-b");
    expect(cancel(economy, "order-b").idempotent).toBe(false);
    expect(economy.getOrder("order-b")?.status).toBe("cancelled");
    expect(economy.getInventoryRecord(SNACK_SHELF, WATER)?.reservedQuantity).toBe(0);
    expect(economy.getInventoryRecord(SNACK_SHELF, WATER)?.quantity).toBe(6);
    expect(economy.getLedgerEntries()).toHaveLength(1);
  });

  it("E18 预留商品不可转移/下架；仅未预留量可移动且成本守恒", () => {
    const economy = stockedWater(10, 6);
    reserve(economy, "order-reserved", [{ itemId: WATER, containerId: SNACK_SHELF, quantity: 4 }]);
    const before = JSON.stringify(economy.exportSnapshot());
    expectCode(() => transfer(economy, "move-reserved", WATER, SNACK_SHELF, WAREHOUSE_ID, 3), "INSUFFICIENT_AVAILABLE_STOCK");
    expect(JSON.stringify(economy.exportSnapshot())).toBe(before);
    expect(economy.getInventoryRecord(SNACK_SHELF, WATER)).toMatchObject({ quantity: 6, reservedQuantity: 4, totalCostCents: 660 });
    // 可用2件可以移走；预留4件仍完整留在货架。
    const moved = transfer(economy, "move-available", WATER, SNACK_SHELF, WAREHOUSE_ID, 2);
    expect(moved.costCents).toBe(220);
    expect(economy.getInventoryRecord(SNACK_SHELF, WATER)).toMatchObject({ quantity: 4, reservedQuantity: 4, totalCostCents: 440 });
    expect(economy.getInventoryRecord(WAREHOUSE_ID, WATER)).toMatchObject({ quantity: 6, totalCostCents: 660 });
    expect(economy.getTotalInventoryQuantity()).toBe(10);
    expect(economy.getInventoryValueCents()).toBe(1100);
    // 仓库不能向已满/不足货架转移预留；同时从仓库向另一个空货架仍可补货。
    const other = transfer(economy, "move-other-shelf", WATER, WAREHOUSE_ID, DAILY_SHELF, 2);
    expect(other.costCents).toBe(220);
    expect(economy.getInventoryRecord(DAILY_SHELF, WATER)).toMatchObject({ quantity: 2, reservedQuantity: 0, totalCostCents: 220 });
  });
});

describe("TASK-005 收银结算、幂等、价格锁定与守恒", () => {
  it("E19/E25 正常销售原子结算：扣库存/释放预留/计销售成本/入账，采购支出与销售成本不重复统计", () => {
    const economy = stockedWater(10, 6);
    reserve(economy, "sale-normal", [{ itemId: WATER, containerId: SNACK_SHELF, quantity: 4 }]);
    expect(beginServing(economy, "sale-normal")).toEqual({ orderId: "sale-normal", status: "serving", idempotent: false });
    const result = checkout(economy, "sale-normal", DAY0_NOON);
    expect(result).toEqual({
      transactionId: "sale:sale-normal",
      orderId: "sale-normal",
      revenueCents: 600,
      costOfGoodsSoldCents: 440,
      idempotent: false,
    });
    expect(economy.getWalletBalanceCents()).toBe(298900 + 600);
    expect(economy.getInventoryRecord(SNACK_SHELF, WATER)).toMatchObject({ quantity: 2, reservedQuantity: 0, totalCostCents: 220 });
    expect(economy.getInventoryRecord(WAREHOUSE_ID, WATER)).toMatchObject({ quantity: 4, reservedQuantity: 0, totalCostCents: 440 });
    expect(economy.getOrder("sale-normal")?.status).toBe("completed");
    const entries = economy.getLedgerEntries();
    expect(entries).toHaveLength(2);
    expect(entries[0]).toMatchObject({ type: "purchase", cashDeltaCents: -1100, revenueCents: 0, costOfGoodsSoldCents: 0 });
    expect(entries[1]).toMatchObject({
      entryId: "entry:sale:sale-normal",
      transactionId: "sale:sale-normal",
      type: "sale",
      gameTime: DAY0_NOON,
      cashDeltaCents: 600,
      revenueCents: 600,
      costOfGoodsSoldCents: 440,
      operatingExpenseCents: 0,
    });
    expect(economy.getDailySummary(0)).toEqual({
      shopId: SHOP_ID,
      dayIndex: 0,
      purchaseSpendingCents: 1100,
      salesRevenueCents: 600,
      costOfGoodsSoldCents: 440,
      grossProfitCents: 160,
      operatingExpenseCents: 0,
      netProfitCents: 160,
      netCashChangeCents: -500,
      remainingInventoryValueCents: 660,
    });
    // 钱包=初始资金+全部现金变化；库存价值+已售成本=采购总成本，未把采购成本再当销售成本扣一次。
    expect(economy.getWalletBalanceCents()).toBe(300000 + entries.reduce((sum, entry) => sum + entry.cashDeltaCents, 0));
    expect(economy.getInventoryValueCents() + result.costOfGoodsSoldCents).toBe(1100);
    expect(economy.getDailySummary(1)).toMatchObject({
      purchaseSpendingCents: 0, salesRevenueCents: 0, costOfGoodsSoldCents: 0, grossProfitCents: 0, netCashChangeCents: 0,
    });
  });

  it("E20 销售失败不产生部分变更：reserved 未 serving、非法时间、取消/完成后再结算均拒绝", () => {
    const economy = stockedWater(10, 6);
    reserve(economy, "sale-fail", [{ itemId: WATER, containerId: SNACK_SHELF, quantity: 4 }]);
    let before = JSON.stringify(economy.exportSnapshot());
    expectCode(() => checkout(economy, "sale-fail"), "ORDER_NOT_SERVING");
    expect(JSON.stringify(economy.exportSnapshot())).toBe(before);

    beginServing(economy, "sale-fail");
    before = JSON.stringify(economy.exportSnapshot());
    expectCode(() => checkout(economy, "sale-fail", { dayIndex: 0, minuteOfDay: 1440 }), "INVALID_GAME_TIME");
    expect(JSON.stringify(economy.exportSnapshot())).toBe(before);
    expect(economy.getWalletBalanceCents()).toBe(298900);
    expect(economy.getInventoryRecord(SNACK_SHELF, WATER)).toMatchObject({ quantity: 6, reservedQuantity: 4, totalCostCents: 660 });
    expect(economy.getOrder("sale-fail")?.status).toBe("serving");
    expect(economy.getLedgerEntries()).toHaveLength(1);

    cancel(economy, "sale-fail");
    before = JSON.stringify(economy.exportSnapshot());
    expectCode(() => checkout(economy, "sale-fail"), "ORDER_CANCELLED");
    expect(JSON.stringify(economy.exportSnapshot())).toBe(before);
    expectCode(() => checkout(economy, "order-missing"), "ORDER_NOT_FOUND");
    expect(JSON.stringify(economy.exportSnapshot())).toBe(before);

    // 多行订单成功路径中若任意一行预留不匹配，前面行也不能被扣减；通过合法操作制造已结算后的重放/状态错误。
    reserve(economy, "sale-good", [{ itemId: WATER, containerId: SNACK_SHELF, quantity: 1 }]);
    beginServing(economy, "sale-good");
    checkout(economy, "sale-good");
    before = JSON.stringify(economy.exportSnapshot());
    expectCode(() => cancel(economy, "sale-good"), "ORDER_ALREADY_COMPLETED");
    expectCode(() => beginServing(economy, "sale-good"), "INVALID_ORDER_STATUS");
    expect(JSON.stringify(economy.exportSnapshot())).toBe(before);
  });

  it("E21 采购、转移、销售重复请求幂等：不重复扣款/入库/移动/收款/写账本", () => {
    const economy = createEconomy();
    const firstPurchase = purchase(economy, "idem-purchase", [{ itemId: WATER, quantity: 10 }]);
    const afterPurchase = JSON.stringify(economy.exportSnapshot());
    expect(purchase(economy, "idem-purchase", [{ itemId: WATER, quantity: 10 }])).toEqual({ ...firstPurchase, idempotent: true });
    expect(JSON.stringify(economy.exportSnapshot())).toBe(afterPurchase);

    const firstTransfer = transfer(economy, "idem-transfer", WATER, WAREHOUSE_ID, SNACK_SHELF, 6);
    const afterTransfer = JSON.stringify(economy.exportSnapshot());
    expect(transfer(economy, "idem-transfer", WATER, WAREHOUSE_ID, SNACK_SHELF, 6)).toEqual({ ...firstTransfer, idempotent: true });
    expect(JSON.stringify(economy.exportSnapshot())).toBe(afterTransfer);
    expect(economy.getInventoryRecord(WAREHOUSE_ID, WATER)?.quantity).toBe(4);
    expect(economy.getInventoryRecord(SNACK_SHELF, WATER)?.quantity).toBe(6);

    reserve(economy, "idem-sale", [{ itemId: WATER, containerId: SNACK_SHELF, quantity: 4 }]);
    beginServing(economy, "idem-sale");
    const firstSale = checkout(economy, "idem-sale");
    const afterSale = JSON.stringify(economy.exportSnapshot());
    expect(checkout(economy, "idem-sale", DAY1_MORNING)).toEqual({ ...firstSale, idempotent: true });
    expect(JSON.stringify(economy.exportSnapshot())).toBe(afterSale);
    expect(economy.getWalletBalanceCents()).toBe(300000 - 1100 + 600);
    expect(economy.getInventoryRecord(SNACK_SHELF, WATER)).toMatchObject({ quantity: 2, totalCostCents: 220 });
    expect(economy.getLedgerEntries()).toHaveLength(2);
    // 幂等重放返回原交易结果，不因后续其他交易改变已记录的收入/成本。
    purchase(economy, "idem-later", [{ itemId: SPICY, quantity: 1 }]);
    expect(checkout(economy, "idem-sale", DAY1_MORNING)).toEqual({ ...firstSale, idempotent: true });
    expect(economy.getLedgerEntries()).toHaveLength(3);
  });

  it("E22 相同交易 ID 被用于不同参数时明确拒绝且不覆盖原交易/状态", () => {
    const economy = createEconomy();
    purchase(economy, "collision", [{ itemId: WATER, quantity: 10 }]);
    const afterPurchase = JSON.stringify(economy.exportSnapshot());
    expectCode(() => purchase(economy, "collision", [{ itemId: WATER, quantity: 11 }]), "IDEMPOTENCY_CONFLICT");
    expectCode(() => purchase(economy, "collision", [{ itemId: SPICY, quantity: 1 }]), "IDEMPOTENCY_CONFLICT");
    expect(JSON.stringify(economy.exportSnapshot())).toBe(afterPurchase);
    // 不同商品行顺序是同一参数，合法幂等重放。
    const reordered = purchase(economy, "collision-order", [{ itemId: SPICY, quantity: 1 }, { itemId: WATER, quantity: 1 }]);
    const replay = purchase(economy, "collision-order", [{ itemId: WATER, quantity: 1 }, { itemId: SPICY, quantity: 1 }]);
    expect(reordered.totalCostCents).toBe(175);
    expect(replay).toEqual({ ...reordered, idempotent: true });

    transfer(economy, "collision-transfer", WATER, WAREHOUSE_ID, SNACK_SHELF, 2);
    const afterTransfer = JSON.stringify(economy.exportSnapshot());
    expectCode(() => transfer(economy, "collision-transfer", WATER, WAREHOUSE_ID, SNACK_SHELF, 3), "IDEMPOTENCY_CONFLICT");
    expectCode(() => transfer(economy, "collision-transfer", WATER, SNACK_SHELF, WAREHOUSE_ID, 2), "IDEMPOTENCY_CONFLICT");
    expect(JSON.stringify(economy.exportSnapshot())).toBe(afterTransfer);
  });

  it("E23 已预留订单使用锁定售价；改价后新订单才用新价", () => {
    const economy = stockedWater(10, 6);
    reserve(economy, "locked-price", [{ itemId: WATER, containerId: SNACK_SHELF, quantity: 4 }]);
    setPrice(economy, WATER, 200);
    expect(economy.getRetailPrice(WATER)).toBe(200);
    expect(economy.getOrder("locked-price")?.lines[0]?.unitPriceCents).toBe(150);
    beginServing(economy, "locked-price");
    const oldOrder = checkout(economy, "locked-price");
    expect(oldOrder.revenueCents).toBe(600);
    expect(economy.getWalletBalanceCents()).toBe(298900 + 600);
    reserve(economy, "new-price", [{ itemId: WATER, containerId: SNACK_SHELF, quantity: 1 }]);
    expect(economy.getOrder("new-price")?.lines[0]?.unitPriceCents).toBe(200);
    beginServing(economy, "new-price");
    expect(checkout(economy, "new-price").revenueCents).toBe(200);
    expect(economy.getWalletBalanceCents()).toBe(298900 + 600 + 200);
    expect(economy.getLedgerEntries().filter((entry) => entry.type === "sale").map((entry) => entry.revenueCents)).toEqual([600, 200]);
  });

  it("E25 采购支出只在采购时流出，销售只按售价收款并把售出成本作为费用列示，不再次扣现金", () => {
    const economy = stockedWater(10, 6);
    const walletAfterPurchase = economy.getWalletBalanceCents();
    reserve(economy, "conservation-sale", [{ itemId: WATER, containerId: SNACK_SHELF, quantity: 4 }]);
    beginServing(economy, "conservation-sale");
    const sale = checkout(economy, "conservation-sale");
    expect(walletAfterPurchase).toBe(300000 - 1100);
    expect(economy.getWalletBalanceCents()).toBe(walletAfterPurchase + sale.revenueCents);
    expect(economy.getWalletBalanceCents()).not.toBe(walletAfterPurchase + sale.revenueCents - sale.costOfGoodsSoldCents);
    const summary = economy.getDailySummary(0);
    expect(summary.netCashChangeCents).toBe(-1100 + 600);
    expect(summary.purchaseSpendingCents).toBe(1100);
    expect(summary.costOfGoodsSoldCents).toBe(440);
    expect(summary.grossProfitCents).toBe(160);
    expect(summary.remainingInventoryValueCents).toBe(660);
    expect(summary.remainingInventoryValueCents + summary.costOfGoodsSoldCents).toBe(summary.purchaseSpendingCents);
  });

  it("非法业务输入（数量/时间/店铺/容器/方向）全部拒绝，不产生副作用", () => {
    const economy = stockedWater(10, 6);
    const before = JSON.stringify(economy.exportSnapshot());
    expectCode(() => transfer(economy, "bad-transfer-same", WATER, WAREHOUSE_ID, WAREHOUSE_ID, 1), "INVALID_TRANSFER");
    expectCode(() => transfer(economy, "bad-transfer-shelf", WATER, SNACK_SHELF, DAILY_SHELF, 1), "INVALID_TRANSFER");
    expectCode(() => transfer(economy, "bad-transfer-quantity", WATER, WAREHOUSE_ID, SNACK_SHELF, 0), "INVALID_QUANTITY");
    expectCode(() => transfer(economy, "bad-transfer-container", WATER, WAREHOUSE_ID, "container_missing", 1), "UNKNOWN_CONTAINER");
    expectCode(
      () => new PurchaseStock(economy).execute({
        purchaseId: "bad-shop", shopId: "shop_missing", supplierId: "supplier_market",
        lines: [{ itemId: WATER, quantity: 1 }],
      }, DAY0_MORNING),
      "SHOP_NOT_FOUND",
    );
    expectCode(() => setPrice(economy, WATER, 0), "INVALID_PRICE");
    expect(JSON.stringify(economy.exportSnapshot())).toBe(before);
    expect(economy.getInventoryRecord(WAREHOUSE_ID, WATER)?.quantity).toBe(4);
    expect(economy.getInventoryRecord(SNACK_SHELF, WATER)?.quantity).toBe(6);
    expect(economy.getInventoryValueCents()).toBe(1100);
  });
});

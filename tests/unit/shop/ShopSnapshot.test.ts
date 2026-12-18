import { describe, expect, it } from "vitest";
import { EconomyError } from "../../../assets/scripts/domain/economy/EconomyError";
import { ShopEconomy } from "../../../assets/scripts/domain/shop/ShopEconomy";
import type { EconomySnapshot } from "../../../assets/scripts/domain/shop/ShopState";
import { TEST_GAME_CONFIG } from "../../fixtures/config/ProductionConfigFixture";
import {
  beginServing,
  buildTestConfigWith,
  cancel,
  checkout,
  createEconomy,
  DAY0_MORNING,
  DAY0_NOON,
  purchase,
  reserve,
  setPrice,
  SNACK_SHELF,
  STATIONERY_SHELF,
  transfer,
  WAREHOUSE_ID,
  WATER,
} from "../../fixtures/economy/EconomyFixture";

function richEconomy(): { economy: ShopEconomy; snapshot: EconomySnapshot } {
  const economy = createEconomy();
  purchase(economy, "snap-buy", [{ itemId: WATER, quantity: 10 }]);
  transfer(economy, "snap-transfer", WATER, WAREHOUSE_ID, SNACK_SHELF, 6);
  reserve(economy, "snap-done", [{ itemId: WATER, containerId: SNACK_SHELF, quantity: 1 }]);
  beginServing(economy, "snap-done");
  checkout(economy, "snap-done", DAY0_NOON);
  setPrice(economy, WATER, 200);
  reserve(economy, "snap-serving", [{ itemId: WATER, containerId: SNACK_SHELF, quantity: 2 }]);
  beginServing(economy, "snap-serving");
  reserve(economy, "snap-reserved", [{ itemId: WATER, containerId: SNACK_SHELF, quantity: 1 }]);
  reserve(economy, "snap-cancel", [{ itemId: WATER, containerId: SNACK_SHELF, quantity: 1 }]);
  cancel(economy, "snap-cancel");
  return { economy, snapshot: economy.exportSnapshot() };
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function expectInvalid(action: () => unknown): void {
  try {
    action();
  } catch (error: unknown) {
    expect(error).toBeInstanceOf(EconomyError);
    expect((error as EconomyError).code).toBe("INVALID_ECONOMY_SNAPSHOT");
    return;
  }
  throw new Error("Expected INVALID_ECONOMY_SNAPSHOT");
}

describe("TASK-005 E26/E27/E29 经营快照往返、严格恢复与配置扩展", () => {
  it("E26 经营快照 JSON 往返保持钱包/价格/库存成本/订单/预留/幂等记录/账本完全一致", () => {
    const { economy, snapshot } = richEconomy();
    expect(snapshot).toMatchObject({
      schemaVersion: 1,
      shopId: "shop_main",
      shopLevel: 1,
      equipmentIds: ["equipment_basic_checkout"],
      walletBalanceCents: 300000 - 1100 + 150,
    });
    expect(snapshot.orders.map((order) => [order.orderId, order.status])).toEqual([
      ["snap-done", "completed"],
      ["snap-serving", "serving"],
      ["snap-reserved", "reserved"],
      ["snap-cancel", "cancelled"],
    ]);
    expect(snapshot.containers.find((container) => container.containerId === SNACK_SHELF)?.records[0]).toMatchObject({
      itemId: WATER, quantity: 5, reservedQuantity: 3, totalCostCents: 550,
    });
    expect(snapshot.ledger).toHaveLength(2);
    expect(snapshot.transactions.map((record) => record.transactionId)).toEqual([
      "purchase:snap-buy", "transfer:snap-transfer", "sale:snap-done",
    ]);
    const json = JSON.stringify(snapshot);
    const parsed = JSON.parse(json) as unknown;
    const restored = ShopEconomy.restore(parsed, TEST_GAME_CONFIG);
    expect(restored).not.toBe(economy);
    expect(JSON.stringify(restored.exportSnapshot())).toBe(json);
    expect(restored.exportSnapshot()).toEqual(snapshot);
    expect(restored.getRetailPrice(WATER)).toBe(200);
    expect(restored.getOrder("snap-serving")?.status).toBe("serving");
    expect(restored.getOrder("snap-done")?.status).toBe("completed");
    expect(restored.getInventoryRecord(SNACK_SHELF, WATER)).toMatchObject({ quantity: 5, reservedQuantity: 3, totalCostCents: 550 });
    expect(restored.getDailySummary(0)).toEqual(economy.getDailySummary(0));

    // 恢复后已完成交易不会再次结算；serving 订单仍可正常继续结算。
    const walletBeforeReplay = restored.getWalletBalanceCents();
    const ledgerBeforeReplay = restored.getLedgerEntries().length;
    expect(checkout(restored, "snap-done", DAY0_NOON).idempotent).toBe(true);
    expect(restored.getWalletBalanceCents()).toBe(walletBeforeReplay);
    expect(restored.getLedgerEntries()).toHaveLength(ledgerBeforeReplay);
    const resumed = checkout(restored, "snap-serving");
    expect(resumed).toMatchObject({ revenueCents: 400, costOfGoodsSoldCents: 220, idempotent: false });
    expect(restored.getWalletBalanceCents()).toBe(walletBeforeReplay + 400);
    expect(restored.getInventoryRecord(SNACK_SHELF, WATER)).toMatchObject({ quantity: 3, reservedQuantity: 1, totalCostCents: 330 });
    expect(restored.getOrder("snap-serving")?.status).toBe("completed");
    expect(restored.getOrder("snap-reserved")?.status).toBe("reserved");
  });

  it("E27 拒绝版本/门店/等级/设备/商品引用或钱包/价格非法快照", () => {
    const { snapshot } = richEconomy();
    expectInvalid(() => ShopEconomy.restore(null, TEST_GAME_CONFIG));
    expectInvalid(() => ShopEconomy.restore([], TEST_GAME_CONFIG));
    expectInvalid(() => ShopEconomy.restore({ ...clone(snapshot), schemaVersion: 2 }, TEST_GAME_CONFIG));
    expectInvalid(() => ShopEconomy.restore({ ...clone(snapshot), shopId: "shop_missing" }, TEST_GAME_CONFIG));
    expectInvalid(() => ShopEconomy.restore({ ...clone(snapshot), shopLevel: 99 }, TEST_GAME_CONFIG));
    expectInvalid(() => ShopEconomy.restore({ ...clone(snapshot), equipmentIds: ["equipment_missing"] }, TEST_GAME_CONFIG));
    expectInvalid(() => ShopEconomy.restore({ ...clone(snapshot), equipmentIds: ["equipment_basic_checkout", "equipment_basic_checkout"] }, TEST_GAME_CONFIG));
    for (const wallet of [-1, 1.5, Number.MAX_SAFE_INTEGER + 1, "300000"]) {
      expectInvalid(() => ShopEconomy.restore({ ...clone(snapshot), walletBalanceCents: wallet }, TEST_GAME_CONFIG));
    }
    const badPrice = clone(snapshot) as unknown as { retailPrices: Array<Record<string, unknown>> };
    badPrice.retailPrices[0]!.itemId = "item_missing";
    expectInvalid(() => ShopEconomy.restore(badPrice, TEST_GAME_CONFIG));
    const priceOutOfBounds = clone(snapshot) as unknown as { retailPrices: Array<Record<string, unknown>> };
    priceOutOfBounds.retailPrices[0]!.priceCents = 0;
    expectInvalid(() => ShopEconomy.restore(priceOutOfBounds, TEST_GAME_CONFIG));
    const duplicatePrice = clone(snapshot) as unknown as { retailPrices: Array<Record<string, unknown>> };
    duplicatePrice.retailPrices.push({ ...duplicatePrice.retailPrices[0] });
    expectInvalid(() => ShopEconomy.restore(duplicatePrice, TEST_GAME_CONFIG));
    const missingPrice = clone(snapshot) as unknown as { retailPrices: Array<Record<string, unknown>> };
    missingPrice.retailPrices.pop();
    expectInvalid(() => ShopEconomy.restore(missingPrice, TEST_GAME_CONFIG));
    const noPrices = clone(snapshot) as unknown as { retailPrices: Array<Record<string, unknown>> };
    noPrices.retailPrices = [];
    expectInvalid(() => ShopEconomy.restore(noPrices, TEST_GAME_CONFIG));
  });

  it("E27 拒绝负库存/超额预留/零库存带成本/超容量/缺容器/未知商品等非法库存", () => {
    const { snapshot } = richEconomy();
    const mutateContainer = (mutate: (container: any) => void): unknown => {
      const copy = clone(snapshot) as any;
      const shelf = copy.containers.find((container: any) => container.containerId === SNACK_SHELF);
      mutate(shelf);
      return copy;
    };
    expectInvalid(() => ShopEconomy.restore(mutateContainer((shelf) => { shelf.records[0].quantity = -1; }), TEST_GAME_CONFIG));
    expectInvalid(() => ShopEconomy.restore(mutateContainer((shelf) => { shelf.records[0].reservedQuantity = 6; }), TEST_GAME_CONFIG));
    expectInvalid(() => ShopEconomy.restore(mutateContainer((shelf) => { shelf.records[0].totalCostCents = -1; }), TEST_GAME_CONFIG));
    expectInvalid(() => ShopEconomy.restore(mutateContainer((shelf) => { shelf.records[0].itemId = "item_missing"; }), TEST_GAME_CONFIG));
    expectInvalid(() => ShopEconomy.restore(mutateContainer((shelf) => { shelf.records[0].containerId = WAREHOUSE_ID; }), TEST_GAME_CONFIG));
    expectInvalid(() => ShopEconomy.restore(mutateContainer((shelf) => {
      shelf.records.push({ itemId: "item_spicy_snack", containerId: SNACK_SHELF, quantity: 0, reservedQuantity: 0, totalCostCents: 1 });
    }), TEST_GAME_CONFIG));
    expectInvalid(() => ShopEconomy.restore(mutateContainer((shelf) => {
      shelf.records[0].quantity = 41;
      shelf.records[0].reservedQuantity = 0;
    }), TEST_GAME_CONFIG));
    const missingContainer = clone(snapshot) as any;
    missingContainer.containers.pop();
    expectInvalid(() => ShopEconomy.restore(missingContainer, TEST_GAME_CONFIG));
    const duplicateContainer = clone(snapshot) as any;
    duplicateContainer.containers.push(clone(duplicateContainer.containers[0]));
    expectInvalid(() => ShopEconomy.restore(duplicateContainer, TEST_GAME_CONFIG));
    const unknownContainer = clone(snapshot) as any;
    unknownContainer.containers[0].containerId = "container_missing";
    expectInvalid(() => ShopEconomy.restore(unknownContainer, TEST_GAME_CONFIG));
  });

  it("E27 拒绝订单/预留不匹配、重复订单、非法状态/行/价格", () => {
    const { snapshot } = richEconomy();
    const mutateShelf = (reserved: number): unknown => {
      const copy = clone(snapshot) as any;
      copy.containers.find((container: any) => container.containerId === SNACK_SHELF).records[0].reservedQuantity = reserved;
      return copy;
    };
    expectInvalid(() => ShopEconomy.restore(mutateShelf(0), TEST_GAME_CONFIG));
    expectInvalid(() => ShopEconomy.restore(mutateShelf(2), TEST_GAME_CONFIG));
    const unknownItem = clone(snapshot) as any;
    unknownItem.orders.find((order: any) => order.orderId === "snap-reserved").lines[0].itemId = "item_missing";
    expectInvalid(() => ShopEconomy.restore(unknownItem, TEST_GAME_CONFIG));
    const badStatus = clone(snapshot) as any;
    badStatus.orders.find((order: any) => order.orderId === "snap-reserved").status = "paid";
    expectInvalid(() => ShopEconomy.restore(badStatus, TEST_GAME_CONFIG));
    const duplicateOrder = clone(snapshot) as any;
    duplicateOrder.orders.push(clone(duplicateOrder.orders[0]));
    expectInvalid(() => ShopEconomy.restore(duplicateOrder, TEST_GAME_CONFIG));
    const warehouseOrder = clone(snapshot) as any;
    warehouseOrder.orders.find((order: any) => order.orderId === "snap-reserved").lines[0].containerId = WAREHOUSE_ID;
    expectInvalid(() => ShopEconomy.restore(warehouseOrder, TEST_GAME_CONFIG));
    const badPrice = clone(snapshot) as any;
    badPrice.orders.find((order: any) => order.orderId === "snap-reserved").lines[0].unitPriceCents = 0;
    expectInvalid(() => ShopEconomy.restore(badPrice, TEST_GAME_CONFIG));
    const duplicateLine = clone(snapshot) as any;
    const reserved = duplicateLine.orders.find((order: any) => order.orderId === "snap-reserved");
    reserved.lines.push({ ...reserved.lines[0] });
    expectInvalid(() => ShopEconomy.restore(duplicateLine, TEST_GAME_CONFIG));
  });

  it("E27 拒绝钱包与账本不一致、重复交易记录、账本缺幂等记录、已完成订单缺销售记录", () => {
    const { snapshot } = richEconomy();
    const walletMismatch = clone(snapshot) as any;
    walletMismatch.walletBalanceCents += 1;
    expectInvalid(() => ShopEconomy.restore(walletMismatch, TEST_GAME_CONFIG));
    const duplicateTransaction = clone(snapshot) as any;
    duplicateTransaction.transactions.push(clone(duplicateTransaction.transactions[0]));
    expectInvalid(() => ShopEconomy.restore(duplicateTransaction, TEST_GAME_CONFIG));
    const missingTransaction = clone(snapshot) as any;
    missingTransaction.transactions = missingTransaction.transactions.filter((record: any) => record.type !== "sale");
    expectInvalid(() => ShopEconomy.restore(missingTransaction, TEST_GAME_CONFIG));
    const missingLedger = clone(snapshot) as any;
    missingLedger.ledger.pop();
    expectInvalid(() => ShopEconomy.restore(missingLedger, TEST_GAME_CONFIG));
    const badTime = clone(snapshot) as any;
    badTime.ledger[0].gameTime.minuteOfDay = 1440;
    expectInvalid(() => ShopEconomy.restore(badTime, TEST_GAME_CONFIG));
    const badType = clone(snapshot) as any;
    badType.ledger[0].type = "transfer";
    expectInvalid(() => ShopEconomy.restore(badType, TEST_GAME_CONFIG));
    const badAmounts = clone(snapshot) as any;
    badAmounts.ledger[1].cashDeltaCents += 1;
    expectInvalid(() => ShopEconomy.restore(badAmounts, TEST_GAME_CONFIG));
    const missingPurchaseLedger = clone(snapshot) as any;
    missingPurchaseLedger.ledger.shift();
    expectInvalid(() => ShopEconomy.restore(missingPurchaseLedger, TEST_GAME_CONFIG));
    const badTransfer = clone(snapshot) as any;
    const transferRecord = badTransfer.transactions.find((record: any) => record.type === "transfer");
    transferRecord.quantity = -1;
    expectInvalid(() => ShopEconomy.restore(badTransfer, TEST_GAME_CONFIG));
    const completedWithoutSale = clone(snapshot) as any;
    completedWithoutSale.transactions = completedWithoutSale.transactions.filter((record: any) => record.type !== "sale");
    completedWithoutSale.ledger.pop();
    expectInvalid(() => ShopEconomy.restore(completedWithoutSale, TEST_GAME_CONFIG));
  });

  it("E29 配置新增铅笔后通用经营系统无需改代码即可采购/上架/预留/结算，原正式数据不变", () => {
    const extended = buildTestConfigWith((_manifest, collections) => {
      const items = (collections.get("items") as { items: Array<Record<string, unknown>> }).items;
      items.push({
        id: "item_pencil", name: "铅笔", categoryId: "category_stationery",
        tags: ["stationery", "writing", "student"], unit: "支",
        basePurchasePriceCents: 50, referenceRetailPriceCents: 100,
        unlockShopLevel: 1, requiredEquipmentIds: [], supplierIds: ["supplier_market"],
        shelfType: "general", shelfLifeDays: null, seasonTags: [], festivalIds: [], assetKey: "placeholder_item",
      });
      const suppliers = (collections.get("suppliers") as { suppliers: Array<Record<string, unknown>> }).suppliers;
      (suppliers[0]!.itemIds as string[]).push("item_pencil");
    });
    expect(extended.getItemCount()).toBe(11);
    const economy = ShopEconomy.createNew(extended);
    expect(economy.getRetailPrice("item_pencil")).toBe(100);
    purchase(economy, "pencil-buy", [{ itemId: "item_pencil", quantity: 10 }]);
    expect(economy.getInventoryRecord(WAREHOUSE_ID, "item_pencil")).toMatchObject({ quantity: 10, totalCostCents: 500 });
    transfer(economy, "pencil-shelf", "item_pencil", WAREHOUSE_ID, STATIONERY_SHELF, 6);
    reserve(economy, "pencil-order", [{ itemId: "item_pencil", containerId: STATIONERY_SHELF, quantity: 2 }]);
    beginServing(economy, "pencil-order");
    const sale = checkout(economy, "pencil-order", DAY0_MORNING);
    expect(sale).toMatchObject({ revenueCents: 200, costOfGoodsSoldCents: 100 });
    expect(economy.getWalletBalanceCents()).toBe(300000 - 500 + 200);
    expect(economy.getInventoryRecord(STATIONERY_SHELF, "item_pencil")).toMatchObject({ quantity: 4, totalCostCents: 200 });
    const roundTrip = ShopEconomy.restore(JSON.parse(JSON.stringify(economy.exportSnapshot())), extended);
    expect(roundTrip.exportSnapshot()).toEqual(economy.exportSnapshot());
    expect(TEST_GAME_CONFIG.getItemCount()).toBe(10);
    expect(() => TEST_GAME_CONFIG.getItem("item_pencil")).toThrow();
  });
});

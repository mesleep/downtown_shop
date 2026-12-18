import { describe, expect, it } from "vitest";
import type { ConfigSource } from "../../../assets/scripts/application/config/ConfigSource";
import { BeginServingOrder } from "../../../assets/scripts/application/economy/BeginServingOrder";
import { CheckoutOrder } from "../../../assets/scripts/application/economy/CheckoutOrder";
import { PurchaseStock } from "../../../assets/scripts/application/economy/PurchaseStock";
import { ReserveSaleOrder } from "../../../assets/scripts/application/economy/ReserveSaleOrder";
import { SetRetailPrice } from "../../../assets/scripts/application/economy/SetRetailPrice";
import { TransferStock } from "../../../assets/scripts/application/economy/TransferStock";
import { GameRuntime } from "../../../assets/scripts/bootstrap/GameRuntime";
import { readProductionConfigRaw } from "../../fixtures/config/ProductionConfigFixture";
import { SHOP_ID, SNACK_SHELF, SPICY, WAREHOUSE_ID, WATER } from "../../fixtures/economy/EconomyFixture";

class MemoryConfigSource implements ConfigSource {
  public constructor(
    private readonly manifest: unknown,
    private readonly collections: ReadonlyMap<string, unknown>,
  ) {}

  public async loadCollection(collectionName: string): Promise<unknown> {
    if (collectionName === "manifest") return this.manifest;
    if (!this.collections.has(collectionName)) throw new Error(`Missing ${collectionName}`);
    return this.collections.get(collectionName);
  }
}

describe("TASK-005 完整经营交易案例与 GameRuntime 跨场景接入", () => {
  it("矿泉水采购与销售验收案例 + E28 跨三场景经营状态保持/不重新初始化", async () => {
    const raw = readProductionConfigRaw();
    const source = new MemoryConfigSource(raw.manifest, raw.collections);
    const runtime = await GameRuntime.getOrLoad(source);
    const economy = runtime.economy;
    expect(economy).toBeDefined();
    expect(economy.getWalletBalanceCents()).toBe(runtime.config.getBalance().initialFundsCents);
    expect(economy.getWalletBalanceCents()).toBe(100000);
    expect(economy.getTotalInventoryQuantity()).toBe(0);

    // TASK-006A 正式新参数：钱包100000分，采购10瓶×110分后98900，仓库10瓶/1100分。
    const purchase = new PurchaseStock(economy).execute({
      purchaseId: "acceptance-water-buy",
      shopId: SHOP_ID,
      supplierId: "supplier_market",
      lines: [{ itemId: WATER, quantity: 10 }],
    }, runtime.session.getTime());
    expect(purchase.totalCostCents).toBe(1100);
    expect(economy.getWalletBalanceCents()).toBe(98900);
    expect(economy.getInventoryRecord(WAREHOUSE_ID, WATER)).toMatchObject({ quantity: 10, reservedQuantity: 0, totalCostCents: 1100 });

    // 上架6瓶、仓库留4瓶；销售前钱包298900分，库存价值仍1100分，销售额/销售成本/毛利均0。
    const transfer = new TransferStock(economy).execute({
      transferId: "acceptance-water-shelf", shopId: SHOP_ID, itemId: WATER,
      fromContainerId: WAREHOUSE_ID, toContainerId: SNACK_SHELF, quantity: 6,
    });
    expect(transfer.costCents).toBe(660);
    expect(economy.getInventoryRecord(WAREHOUSE_ID, WATER)).toMatchObject({ quantity: 4, totalCostCents: 440 });
    expect(economy.getInventoryRecord(SNACK_SHELF, WATER)).toMatchObject({ quantity: 6, reservedQuantity: 0, totalCostCents: 660 });
    expect(economy.getDailySummary(0)).toMatchObject({
      purchaseSpendingCents: 1100,
      salesRevenueCents: 0,
      costOfGoodsSoldCents: 0,
      grossProfitCents: 0,
      netCashChangeCents: -1100,
      remainingInventoryValueCents: 1100,
    });

    // 顾客预留4瓶：只锁定售价和预留，不确认收入/不扣实际数量。
    const reserved = new ReserveSaleOrder(economy).execute({
      orderId: "acceptance-water-order", shopId: SHOP_ID, customerId: "acceptance_customer",
      lines: [{ itemId: WATER, containerId: SNACK_SHELF, quantity: 4 }],
    });
    expect(reserved.totalCents).toBe(600);
    expect(economy.getInventoryRecord(SNACK_SHELF, WATER)).toMatchObject({ quantity: 6, reservedQuantity: 4, totalCostCents: 660 });
    expect(economy.getWalletBalanceCents()).toBe(98900);
    expect(economy.getDailySummary(0)).toMatchObject({ salesRevenueCents: 0, costOfGoodsSoldCents: 0, grossProfitCents: 0 });

    // 预留后改价到200分，原订单仍按锁定150分结算。
    new SetRetailPrice(economy).execute({ shopId: SHOP_ID, itemId: WATER, priceCents: 200 });
    expect(economy.getRetailPrice(WATER)).toBe(200);
    expect(economy.getOrder("acceptance-water-order")?.lines[0]?.unitPriceCents).toBe(150);
    runtime.session.advanceRealTime(625);
    const transactionTime = runtime.session.getTime();
    expect(transactionTime).toEqual({ dayIndex: 0, minuteOfDay: 481 });
    new BeginServingOrder(economy).execute({ orderId: "acceptance-water-order" });
    const sale = new CheckoutOrder(economy).execute({ orderId: "acceptance-water-order" }, transactionTime);
    expect(sale).toMatchObject({ revenueCents: 600, costOfGoodsSoldCents: 440, idempotent: false });

    // 完成销售后：钱包99500分=¥995.00；销售额/销售成本/毛利不变（600/440/160）。
    expect(economy.getWalletBalanceCents()).toBe(99500);
    expect(economy.getInventoryRecord(WAREHOUSE_ID, WATER)).toMatchObject({ quantity: 4, totalCostCents: 440 });
    expect(economy.getInventoryRecord(SNACK_SHELF, WATER)).toMatchObject({ quantity: 2, reservedQuantity: 0, totalCostCents: 220 });
    expect(economy.getOrder("acceptance-water-order")?.status).toBe("completed");
    const summary = economy.getDailySummary(0);
    expect(summary).toEqual({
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
    expect(economy.getLedgerEntries()[1]).toMatchObject({
      type: "sale", gameTime: transactionTime, cashDeltaCents: 600, revenueCents: 600, costOfGoodsSoldCents: 440,
    });
    // 幂等重放不改变结果。
    expect(new CheckoutOrder(economy).execute({ orderId: "acceptance-water-order" }, transactionTime).idempotent).toBe(true);
    expect(economy.getWalletBalanceCents()).toBe(99500);
    expect(economy.getLedgerEntries()).toHaveLength(2);

    const beforeTravel = JSON.stringify(economy.exportSnapshot());
    const loader = { loadScene: async (_sceneName: string): Promise<void> => {} };
    await runtime.navigation.transitionToExit("shop_to_street", loader);
    expect(runtime.navigation.getCurrentRegion().id).toBe("scene_old_street");
    expect(runtime.economy).toBe(economy);
    expect(JSON.stringify(runtime.economy.exportSnapshot())).toBe(beforeTravel);
    await runtime.navigation.transitionToExit("street_to_market", loader);
    expect(runtime.navigation.getCurrentRegion().id).toBe("scene_market");
    expect(JSON.stringify(runtime.economy.exportSnapshot())).toBe(beforeTravel);
    await runtime.navigation.transitionToExit("market_to_street", loader);
    await runtime.navigation.transitionToExit("street_to_shop", loader);
    expect(runtime.navigation.getCurrentRegion().id).toBe("scene_shop");
    expect(runtime.session.isPaused()).toBe(false);
    expect(runtime.economy).toBe(economy);
    expect(JSON.stringify(runtime.economy.exportSnapshot())).toBe(beforeTravel);
    expect(runtime.economy.getWalletBalanceCents()).toBe(99500);
    expect(runtime.economy.getRetailPrice(WATER)).toBe(200);
    expect(runtime.economy.getTotalInventoryQuantity()).toBe(6);
    expect(runtime.economy.getDailySummary(0)).toEqual(summary);

    // 返回门店后可继续经营，不重置为100000或重新建库存。
    new PurchaseStock(economy).execute({
      purchaseId: "after-return-buy", shopId: SHOP_ID, supplierId: "supplier_market",
      lines: [{ itemId: SPICY, quantity: 1 }],
    }, runtime.session.getTime());
    expect(runtime.economy.getWalletBalanceCents()).toBe(99500 - 65);
    expect(runtime.economy.getInventoryRecord(WAREHOUSE_ID, SPICY)).toMatchObject({ quantity: 1, totalCostCents: 65 });
    const forbiddenReload: ConfigSource = {
      async loadCollection(): Promise<unknown> {
        throw new Error("跨场景/重复启动不应重新加载配置或重建经营状态");
      },
    };
    const reused = await GameRuntime.getOrLoad(forbiddenReload);
    expect(reused).toBe(runtime);
    expect(reused.config).toBe(runtime.config);
    expect(reused.session).toBe(runtime.session);
    expect(reused.navigation).toBe(runtime.navigation);
    expect(reused.economy).toBe(runtime.economy);
    expect(reused.economy.getWalletBalanceCents()).toBe(99435);
  });
});

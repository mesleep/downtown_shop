import { describe, expect, it } from "vitest";
import { readCustomerShelfOffers } from "../../../assets/scripts/application/customer/CustomerShopOffers";
import { ShopEconomyCustomerGateway } from "../../../assets/scripts/application/customer/ShopEconomyCustomerGateway";
import { EmployeeAutomation } from "../../../assets/scripts/application/employee/EmployeeAutomation";
import { OperatingFinance } from "../../../assets/scripts/application/finance/OperatingFinance";
import { planAutomaticRestock } from "../../../assets/scripts/application/shop/AutomaticRestockPlanner";
import { CheckoutService } from "../../../assets/scripts/application/shop/CheckoutService";
import { ExecuteAutomaticRestock } from "../../../assets/scripts/application/shop/ExecuteAutomaticRestock";
import { SetRetailPrice } from "../../../assets/scripts/application/economy/SetRetailPrice";
import { CustomerStoreSimulation } from "../../../assets/scripts/domain/customer/CustomerStoreSimulation";
import { XorShift32Random } from "../../../assets/scripts/domain/random/DeterministicRandom";
import { ShopEconomy } from "../../../assets/scripts/domain/shop/ShopEconomy";
import { PRODUCTION_GAME_CONFIG } from "../../fixtures/config/ProductionConfigFixture";
import { purchase, SHOP_ID, WAREHOUSE_ID } from "../../fixtures/economy/EconomyFixture";

/**
 * TASK-008C TEST-03：使用当前正式配置（含 V0.2 Alpha TUNING）连续推进 14 个营业日。
 * 所有顾客、预留、收银、员工、费用、销售与自动补货均走生产类；补货是玩家的正常一键补货，
 * 不是直接写库存/钱包。每日开店前补齐每品 16 件总库存，营业中每 15 分钟执行一次真实一键补货。
 */
function totalStock(economy: ShopEconomy, itemId: string): number {
  const shop = PRODUCTION_GAME_CONFIG.getShop(SHOP_ID);
  let total = economy.getInventoryRecord(WAREHOUSE_ID, itemId)?.quantity ?? 0;
  for (const shelf of shop.shelfContainerIds) total += economy.getInventoryRecord(shelf, itemId)?.quantity ?? 0;
  return total;
}

function simulate(seed: number, days: number, priceBps = 10000) {
  const config = PRODUCTION_GAME_CONFIG;
  const economy = ShopEconomy.createNew(config);
  const items = config.getItems();
  if (priceBps !== 10000) {
    const shop = config.getShop(SHOP_ID);
    for (const item of items) {
      const price = Math.max(shop.retailPriceMinCents, Math.min(shop.retailPriceMaxCents, Math.round(item.referenceRetailPriceCents * priceBps / 10000)));
      new SetRetailPrice(economy).execute({ shopId: SHOP_ID, itemId: item.id, priceCents: price });
    }
  }
  let negativeWallet = false;
  let purchaseFailures = 0;
  let restockFailures = 0;
  let restockUnits = 0;
  const buyToTarget = (id: string, day: number, minuteOfDay: number, target: number): void => {
    const lines = items.map((item) => ({ itemId: item.id, quantity: Math.max(0, target - totalStock(economy, item.id)) }))
      .filter((line) => line.quantity > 0).sort((left, right) => right.quantity - left.quantity);
    if (lines.length === 0) return;
    let free = economy.getContainerCapacity(WAREHOUSE_ID) - economy.getWarehouseTotalQuantity();
    const capped = lines.map((line) => ({ itemId: line.itemId, quantity: Math.min(line.quantity, free) }))
      .filter((line) => line.quantity > 0);
    free = economy.getContainerCapacity(WAREHOUSE_ID) - economy.getWarehouseTotalQuantity();
    if (capped.some((line) => line.quantity > free)) return;
    try {
      purchase(economy, id, capped, { dayIndex: day, minuteOfDay });
    } catch {
      purchaseFailures += 1;
    }
  };
  const autoRestock = (id: string): void => {
    const plan = planAutomaticRestock(economy, config, SHOP_ID, "keep");
    if (plan.totalQuantity <= 0) return;
    const result = new ExecuteAutomaticRestock(economy, config).execute(plan, id);
    restockUnits += result.restockedQuantity;
    if (!result.fullySuccessful) restockFailures += 1;
  };

  buyToTarget("v02_init_purchase", 0, 470, 16);
  autoRestock("v02_restock_init");
  const simulation = new CustomerStoreSimulation({
    shopId: SHOP_ID, archetypes: config.getCustomerArchetypes(), spawnRules: config.getCustomerSpawnRules(),
    route: config.getCustomerRoute(SHOP_ID), knownCategoryIds: config.getCategories().map((x) => x.id),
    knownItemIds: items.map((x) => x.id), knownContainerIds: config.getShop(SHOP_ID).shelfContainerIds,
  }, XorShift32Random.fromSeed(seed), { getShelfOffers: (id) => readCustomerShelfOffers(economy, config, id) },
  new ShopEconomyCustomerGateway(economy), 480);
  const checkout = new CheckoutService(economy, simulation, config, config.getCheckoutRules());
  const automation = new EmployeeAutomation(economy, config, simulation, checkout,
    config.getEmployee("employee_young_clerk"), 480);
  const finance = new OperatingFinance(economy, config.getFinanceRules(), 480);
  const onDutyAtStart: boolean[] = [];
  const onDutyAtEnd: boolean[] = [];
  const completedAt: number[] = [];
  const dayArrivals: number[] = [];
  const dayServed: number[] = [];
  let previousArrivals = 0;
  let previousServed = 0;

  for (let day = 0; day < days; day += 1) {
    const start = day === 0 ? 480 : day * 1440 + 480;
    const end = day * 1440 + 1200;
    if (day > 0) {
      autoRestock(`v02_restock_preopen_d${day}`);
      buyToTarget(`v02_purchase_d${day}`, day, 470, 16);
      autoRestock(`v02_restock_afterbuy_d${day}`);
      simulation.advanceTo(start);
      automation.advanceTo(start);
      checkout.advanceTo(start);
      finance.advanceTo(start);
    } else {
      automation.advanceTo(480);
      finance.advanceTo(480);
    }
    onDutyAtStart.push(automation.isOnDuty() && automation.getPresentationState().stationedAtCheckout);
    for (let minute = start + 1; minute <= end; minute += 1) {
      if (minute % 15 === 0) autoRestock(`v02_restock_m${minute}`);
      simulation.advanceTo(minute);
      automation.advanceTo(minute);
      const done = checkout.advanceTo(minute);
      if (done !== null) completedAt.push(done.completedAtMinute);
      finance.advanceTo(minute);
      if (economy.getWalletBalanceCents() < 0) negativeWallet = true;
    }
    onDutyAtEnd.push(automation.isOnDuty());
    const stats = simulation.getOperatingStatistics();
    dayArrivals.push(stats.arrivals - previousArrivals);
    dayServed.push(stats.served - previousServed);
    previousArrivals = stats.arrivals;
    previousServed = stats.served;
  }

  const daily = Array.from({ length: days }, (_, day) => economy.getDailySummary(day));
  const ledger = economy.getLedgerEntries();
  const ledgerSum = (type: string, field: "cashDeltaCents" | "revenueCents" | "operatingExpenseCents" | "costOfGoodsSoldCents"): number =>
    ledger.filter((entry) => entry.type === type).reduce((sum, entry) => sum + entry[field], 0);
  return {
    seed, negativeWallet, purchaseFailures, restockFailures, restockUnits,
    walletCents: economy.getWalletBalanceCents(), inventoryValueCents: economy.getInventoryValueCents(),
    totals: finance.getTotals(), bills: finance.getBills(), onDutyAtStart, onDutyAtEnd,
    completedOrders: economy.getOrders().filter((order) => order.status === "completed").length,
    completedAt, daily, dayArrivals, dayServed, ledger,
    ledgerCashSum: ledger.reduce((sum, entry) => sum + entry.cashDeltaCents, 0),
    ledgerRevenue: ledgerSum("sale", "revenueCents"), ledgerExpense: ledgerSum("expense", "operatingExpenseCents"),
    ledgerCogs: ledgerSum("sale", "costOfGoodsSoldCents"),
    sheet: simulation.getOperatingStatistics(),
    totalRevenueCents: daily.reduce((sum, day) => sum + day.salesRevenueCents, 0),
    totalGrossProfitCents: daily.reduce((sum, day) => sum + day.grossProfitCents, 0),
    totalNetProfitCents: daily.reduce((sum, day) => sum + day.netProfitCents, 0),
  };
}

describe("TASK-008C TEST-03 多营业日及费用一致性", () => {
  it("14 个营业日、12 个确定性种子：员工上下班、真实交易、费用自动支付与账本一致，调参后可覆盖费用", () => {
    const seeds = [11, 29, 47, 101, 202, 303, 404, 505, 606, 707, 808, 909];
    const runs = seeds.map((seed) => simulate(seed, 14));
    for (const run of runs) {
      expect(run.negativeWallet).toBe(false);
      expect(run.purchaseFailures).toBe(0);
      expect(run.restockFailures).toBe(0);
      expect(run.completedOrders).toBeGreaterThan(150);
      expect(run.sheet.served).toBe(run.completedOrders);
      expect(run.onDutyAtStart).toEqual(Array(14).fill(true));
      expect(run.onDutyAtEnd).toEqual(Array(14).fill(false));
      expect(run.totals.overdueCents).toBe(0);
      expect(run.totals.pendingBills).toBe(0);
      expect(run.totals.totalPaidCents).toBeGreaterThan(0);
      expect(run.bills.filter((bill) => bill.kind === "wage").every((bill) => bill.status === "paid")).toBe(true);
      expect(run.bills.filter((bill) => bill.kind === "rent").every((bill) => bill.status === "paid")).toBe(true);
      // 钱包 = 全部账本现金流（含采购、销售、费用）；日汇总收入/成本/已付费用与真实账本逐项一致。
      expect(run.walletCents).toBe(100000 + run.ledgerCashSum);
      expect(run.daily.reduce((sum, day) => sum + day.salesRevenueCents, 0)).toBe(run.ledgerRevenue);
      expect(run.daily.reduce((sum, day) => sum + day.costOfGoodsSoldCents, 0)).toBe(run.ledgerCogs);
      expect(run.daily.reduce((sum, day) => sum + day.operatingExpenseCents, 0)).toBe(run.ledgerExpense);
      for (const day of run.daily) {
        expect(day.netProfitCents).toBe(day.salesRevenueCents - day.costOfGoodsSoldCents - day.operatingExpenseCents);
        expect(day.netCashChangeCents).toBe(day.salesRevenueCents - day.purchaseSpendingCents - day.operatingExpenseCents);
      }
      expect(run.completedAt.length).toBe(new Set(run.completedAt).size);
      expect(run.inventoryValueCents).toBeGreaterThanOrEqual(0);
    }
    const avg = (pick: (run: ReturnType<typeof simulate>) => number): number => runs.reduce((sum, run) => sum + pick(run), 0) / runs.length;
    expect(avg((run) => run.walletCents)).toBeGreaterThan(90000);
    expect(avg((run) => run.sheet.served)).toBeGreaterThan(300);
    expect(avg((run) => run.sheet.served / run.sheet.arrivals)).toBeGreaterThan(0.75);
  }, 30_000);
});


describe("TASK-008D D08 高/参考/低价对照模拟", () => {
  it("12 种子 × 14 日：高价抑制成交与毛利/净收益，低价换量但单位毛利不足以弥补", () => {
    const seeds = [11, 29, 47, 101, 202, 303, 404, 505, 606, 707, 808, 909];
    const run = (bps: number) => seeds.map((seed) => simulate(seed, 14, bps));
    const high = run(12000), reference = run(10000), low = run(8000);
    const total = (runs: ReturnType<typeof simulate>[], pick: (x: ReturnType<typeof simulate>) => number): number => runs.reduce((sum, x) => sum + pick(x), 0);
    const served = (runs: ReturnType<typeof simulate>[]) => total(runs, (x) => x.sheet.served) / runs.length / 14;
    const revenue = (runs: ReturnType<typeof simulate>[]) => total(runs, (x) => x.totalRevenueCents) / runs.length / 14 / 100;
    const gross = (runs: ReturnType<typeof simulate>[]) => total(runs, (x) => x.totalGrossProfitCents) / runs.length / 14 / 100;
    const net = (runs: ReturnType<typeof simulate>[]) => total(runs, (x) => x.totalNetProfitCents) / runs.length / 14 / 100;
    const priceLeft = (runs: ReturnType<typeof simulate>[]) => total(runs, (x) => x.sheet.leftByReason.price_too_high) / total(runs, (x) => x.sheet.arrivals) * 100;
    expect(reference.every((x) => x.negativeWallet === false && x.totals.overdueCents === 0)).toBe(true);
    expect(served(high)).toBeLessThan(served(reference) * 0.6);
    expect(priceLeft(high)).toBeGreaterThan(50);
    expect(revenue(high)).toBeLessThan(revenue(reference));
    expect(gross(high)).toBeLessThan(gross(reference));
    expect(net(high)).toBeLessThan(net(reference));
    expect(served(low)).toBeGreaterThan(served(reference) * 0.9);
    expect(revenue(low)).toBeLessThan(revenue(reference));
    expect(gross(low)).toBeLessThan(gross(reference));
    expect(net(low)).toBeLessThan(net(reference));
    // 对照数据（12种子14日均值；价格倍率为参考价百分比；TASK-012E 起含默认外部布局吸引力 +13% 的到店客量）：
    // 120% -> 1.5单/日; 110% -> 10.3单/日量级; 100% -> 28.3单/日、净+11.0元/日; 80% -> 28.3单/日量级。
    // 相对关系（高价显著压低成交/营收/毛利/净收益，低价以量换收入但单位毛利更低）保持不变；
    // TASK-018 修正缺货商品起量只分一半的问题，参考价日均净值由 11.2 调整至 11.0。
    const rounded = (v: number): number => Math.round(v * 10) / 10;
    expect(rounded(served(high))).toBe(1.5);
    expect(rounded(served(reference))).toBe(28.3);
    expect(rounded(served(low))).toBe(28.3);
    expect(rounded(net(reference))).toBe(11.0);
  }, 60_000);
});

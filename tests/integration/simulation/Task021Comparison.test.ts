import { expect, it } from "vitest";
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
 * TASK-021：基于 TASK-008C 的生产经营模拟，隔离三日策略对比。
 * 所有顾客、预留、收银、员工、费用、销售与自动补货均走生产类；补货是玩家的正常一键补货，
 * 不是直接写库存/钱包。每日开店前补齐所选每品 5 件总库存，营业中每 15 分钟执行一次真实一键补货。
 */
function totalStock(economy: ShopEconomy, itemId: string): number {
  const shop = PRODUCTION_GAME_CONFIG.getShop(SHOP_ID);
  let total = economy.getInventoryRecord(WAREHOUSE_ID, itemId)?.quantity ?? 0;
  for (const shelf of shop.shelfContainerIds) total += economy.getInventoryRecord(shelf, itemId)?.quantity ?? 0;
  return total;
}

function simulate(seed: number, days: number, priceBps = 10000, limit = 10, role: "cashier" | "restock" = "cashier") {
  const config = PRODUCTION_GAME_CONFIG;
  const economy = ShopEconomy.createNew(config);
  const items = config.getItems().slice(0,limit);
  if (priceBps !== 10000) {
    const shop = config.getShop(SHOP_ID);
    for (const item of items) { if (item.id !== "item_spicy_snack") continue;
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

  buyToTarget("v02_init_purchase", 0, 470, 5);
  autoRestock("v02_restock_init");
  const simulation = new CustomerStoreSimulation({
    shopId: SHOP_ID, archetypes: config.getCustomerArchetypes(), spawnRules: config.getCustomerSpawnRules(),
    route: config.getCustomerRoute(SHOP_ID), knownCategoryIds: config.getCategories().map((x) => x.id),
    knownItemIds: config.getItems().map((x) => x.id), knownContainerIds: config.getShop(SHOP_ID).shelfContainerIds,
  }, XorShift32Random.fromSeed(seed), { getShelfOffers: (id) => readCustomerShelfOffers(economy, config, id) },
  new ShopEconomyCustomerGateway(economy), 480);
  const checkout = new CheckoutService(economy, simulation, config, config.getCheckoutRules());
  const automation = new EmployeeAutomation(economy, config, simulation, checkout,
    config.getEmployee("employee_young_clerk"), 480);
  automation.assignTask(role);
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
      buyToTarget(`v02_purchase_d${day}`, day, 470, 5);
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
    spicy: economy.getOrders().filter(o=>o.status==="completed").flatMap(o=>o.lines).filter(l=>l.itemId==="item_spicy_snack").reduce((n,l)=>n+l.quantity,0), seed, negativeWallet, purchaseFailures, restockFailures, restockUnits,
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


it("TASK-021 经营对照 · 同种子同补货频率", () => {
  for(const [label,price,n,role] of [["标准",10000,10,"cashier"],["辣条120%",12000,10,"cashier"],["仅前五品",10000,5,"cashier"],["只补货无收银",10000,10,"restock"]] as const){
    const runs=[11,29,47].map(seed=>simulate(seed,3,price,n,role));
    const rows=runs.map(r=>[r.completedOrders,r.spicy,r.totalRevenueCents,r.totalNetProfitCents,r.sheet.leftByReason.out_of_stock,r.sheet.leftByReason.queue_timeout]);
    console.log(label,JSON.stringify(rows));
    for(const r of runs) expect(r.totalRevenueCents).toBe(r.ledgerRevenue);
  }
});

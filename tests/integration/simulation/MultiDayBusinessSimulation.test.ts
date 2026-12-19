import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { readCustomerShelfOffers } from "../../../assets/scripts/application/customer/CustomerShopOffers";
import { ShopEconomyCustomerGateway } from "../../../assets/scripts/application/customer/ShopEconomyCustomerGateway";
import { EmployeeAutomation } from "../../../assets/scripts/application/employee/EmployeeAutomation";
import { OperatingFinance } from "../../../assets/scripts/application/finance/OperatingFinance";
import { ExecuteAutomaticRestock } from "../../../assets/scripts/application/shop/ExecuteAutomaticRestock";
import { planAutomaticRestock } from "../../../assets/scripts/application/shop/AutomaticRestockPlanner";
import { CheckoutService } from "../../../assets/scripts/application/shop/CheckoutService";
import { CustomerStoreSimulation } from "../../../assets/scripts/domain/customer/CustomerStoreSimulation";
import { parseCustomerRoutesConfig } from "../../../assets/scripts/domain/customer/CustomerRoutes";
import { XorShift32Random } from "../../../assets/scripts/domain/random/DeterministicRandom";
import { PRODUCTION_GAME_CONFIG } from "../../fixtures/config/ProductionConfigFixture";
import { createEconomy, purchase, WAREHOUSE_ID } from "../../fixtures/economy/EconomyFixture";

/**
 * TASK-007D 固定种子多营业日探索性脚本（不是最终经济结论）：
 * 统一采购/自动上架/真实顾客模拟/员工自动收银/费用事务全走生产代码，不直接写钱包或订单。
 * 价格策略：参考零售价；库存：开日采购每件16件；只观察到访结束，单场景不跨日初始化。
 */
function simulate(seed: number, days: number) {
  const config = PRODUCTION_GAME_CONFIG;
  const economy = createEconomy(config);
  purchase(economy, "sim-buy", config.getItems().map((item) => ({ itemId: item.id, quantity: 16 })), { dayIndex: 0, minuteOfDay: 470 });
  const plan = planAutomaticRestock(economy, config, economy.shopId, "keep");
  const restock = new ExecuteAutomaticRestock(economy, config).execute(plan, "sim-restock");
  const route = parseCustomerRoutesConfig(JSON.parse(readFileSync("assets/resources/configs/customer_routes.json", "utf8")),
    (id) => config.getRegion(id), new Set([economy.shopId]), () => config.getShop(economy.shopId).shelfContainerIds).routes[0]!;
  const random = XorShift32Random.fromSeed(seed);
  const sim = new CustomerStoreSimulation({ shopId: economy.shopId, archetypes: config.getCustomerArchetypes(), spawnRules: config.getCustomerSpawnRules(), route,
    knownCategoryIds: config.getCategories().map((x) => x.id), knownItemIds: config.getItems().map((x) => x.id), knownContainerIds: config.getShop(economy.shopId).shelfContainerIds },
    { nextUint32: () => random.nextUint32(), nextFloat: () => random.nextFloat(), snapshot: () => random.snapshot() },
    { getShelfOffers: (id) => readCustomerShelfOffers(economy, config, id) }, new ShopEconomyCustomerGateway(economy), 480);
  const checkout = new CheckoutService(economy, sim, config, config.getCheckoutRules());
  const employee = config.getEmployee("employee_young_clerk");
  const automation = new EmployeeAutomation(economy, config, sim, checkout, employee, 480);
  automation.advanceTo(480);
  const finance = new OperatingFinance(economy, config.getFinanceRules(), 480);
  const completionMinutes: number[] = [];
  for (let day = 0; day < days; day += 1) {
    const start = day === 0 ? 481 : day * 1440 + 480;
    const end = day * 1440 + 1200;
    for (let minute = start; minute <= end; minute += 1) {
      sim.advanceTo(minute); automation.advanceTo(minute); const done = checkout.advanceTo(minute); if (done !== null) completionMinutes.push(done.completedAtMinute); finance.advanceTo(minute);
    }
  }
  return { seed, completionMinutes, endingWalletCents: economy.getWalletBalanceCents(), restockQuantity: restock.restockedQuantity,
    summaries: Array.from({ length: days }, (_, i) => economy.getDailySummary(i)), operating: sim.getOperatingStatistics(),
    finance: finance.getTotals(), completedOrders: economy.getOrders().filter((o) => o.status === "completed").length,
    expenseEntries: economy.getLedgerEntries().filter((e) => e.type === "expense").length,
    shelfUnits: config.getShop(economy.shopId).shelfContainerIds.reduce((n, id) => n + (economy.getContainerCapacity(id) > 0 ? config.getItems().reduce((m, item) => m + (economy.getInventoryRecord(id, item.id)?.quantity ?? 0), 0) : 0), 0),
    warehouseUnits: config.getItems().reduce((m, item) => m + (economy.getInventoryRecord(WAREHOUSE_ID, item.id)?.quantity ?? 0), 0) };
}
describe("TASK-007D 多营业日确定性模拟（探索性TUNING，不作最终平衡）", () => {
  it("固定种子连续3营业日全链路可推进、现金不为负、账本/费用/订单/预留一致并输出观察数据", () => {
    const report = [11, 29, 47].map((seed) => simulate(seed, 3));
    for (const r of report) {
      expect(r.endingWalletCents).toBeGreaterThanOrEqual(0);
      expect(r.operating.served).toBeLessThanOrEqual(r.operating.arrivals);
      expect(r.operating.served).toBe(r.completedOrders);
      // 修复“正在serving的订单被候队耐心超时取消→收银卡死”后，3日应能实际连续结算约40单，而非2-3单。
      expect(r.completedOrders).toBeGreaterThanOrEqual(30);
      expect(r.completionMinutes).toHaveLength(r.completedOrders);
      expect(r.operating.arrivals).toBeGreaterThan(r.operating.served);
      expect(r.operating.leftByReason.out_of_stock + r.operating.leftByReason.price_too_high).toBeGreaterThan(0);
      expect(r.finance.totalPaidCents + r.finance.unpaidCents).toBeGreaterThan(0);
      expect(r.expenseEntries).toBeGreaterThan(0);
      expect(r.summaries.reduce((sum, d) => sum + d.operatingExpenseCents, 0)).toBe(r.finance.totalPaidCents);
      const sold = r.summaries.reduce((sum, d) => sum + d.costOfGoodsSoldCents, 0);
      expect(sold).toBeGreaterThan(0);
    }
    console.log("TUNING_SIM_REPORT", JSON.stringify(report));
  });
});

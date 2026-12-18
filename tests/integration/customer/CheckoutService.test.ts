import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { readCustomerShelfOffers } from "../../../assets/scripts/application/customer/CustomerShopOffers";
import { ShopEconomyCustomerGateway } from "../../../assets/scripts/application/customer/ShopEconomyCustomerGateway";
import { CheckoutService } from "../../../assets/scripts/application/shop/CheckoutService";
import { CustomerStoreSimulation } from "../../../assets/scripts/domain/customer/CustomerStoreSimulation";
import { parseCustomerRoutesConfig } from "../../../assets/scripts/domain/customer/CustomerRoutes";
import { XorShift32Random } from "../../../assets/scripts/domain/random/DeterministicRandom";
import { ShopUiController } from "../../../assets/scripts/presentation/shop/ShopUiController";
import { createTestSession } from "../../fixtures/config/ProductionConfigFixture";
import { PRODUCTION_GAME_CONFIG } from "../../fixtures/config/ProductionConfigFixture";
import { createEconomy, purchase, SNACK_SHELF, transfer, WAREHOUSE_ID, WATER } from "../../fixtures/economy/EconomyFixture";

function setup(options: { maxActive?: number; visitEndMinute?: number; scanPreferenceBps?: number; scanUnlocked?: boolean; rules?: ConstructorParameters<typeof CheckoutService>[3] } = {}) {
  const economy = createEconomy(PRODUCTION_GAME_CONFIG);
  purchase(economy, "co-buy", [{ itemId: WATER, quantity: 10 }]);
  transfer(economy, "co-shelf", WATER, WAREHOUSE_ID, SNACK_SHELF, 6);
  const route = parseCustomerRoutesConfig(JSON.parse(readFileSync("assets/resources/configs/customer_routes.json", "utf8")),
    (id) => PRODUCTION_GAME_CONFIG.getRegion(id), new Set(["shop_main"]), () => PRODUCTION_GAME_CONFIG.getShop("shop_main").shelfContainerIds).routes[0]!;
  const base = PRODUCTION_GAME_CONFIG.getCustomerArchetype("customer_student");
  const archetype = { ...base, id: "customer_checkout_test", spawnWeight: 1, preferredCategoryWeights: { category_drinks: 1 },
    scanPaymentPreferenceBps: options.scanPreferenceBps ?? 0, purchaseQuantityMin: 2, purchaseQuantityMax: 2, budgetMinCents: 300, budgetMaxCents: 300,
    priceToleranceMinBps: 20000, priceToleranceMaxBps: 20000, browsingMinutesMin: 1, browsingMinutesMax: 1,
    patienceMinutesMin: 40, patienceMinutesMax: 40 };
  const sim = new CustomerStoreSimulation({ shopId: "shop_main", archetypes: [archetype], route,
    spawnRules: { checkIntervalMinutes: 1, spawnProbabilityBps: 10000, maxActiveCustomers: options.maxActive ?? 6, visitStartMinuteOfDay: 0, visitEndMinuteOfDay: options.visitEndMinute ?? 482, maxSpawnPerCheck: 1 } },
    XorShift32Random.fromSeed(7), { getShelfOffers: (id) => readCustomerShelfOffers(economy, PRODUCTION_GAME_CONFIG, id) },
    new ShopEconomyCustomerGateway(economy), 480);
  const checkout = new CheckoutService(economy, sim, PRODUCTION_GAME_CONFIG, options.rules, () => options.scanUnlocked === true);
  return { economy, sim, checkout };
}
describe("TASK-007C 正式收银与真实销售", () => {
  it("只因到达队首而开始，现金12分钟后自动完成一次交易；重复推进不重复结算", () => {
    const { economy, sim, checkout } = setup();
    expect(checkout.enterStation(490)).toBe(true);
    expect(checkout.getActive()).toBeNull(); // 尚无人到队首
    expect(checkout.getView()).toMatchObject({ stationOccupied: true, waitingCount: 0, completedCount: 0 });
    sim.advanceTo(505);
    sim.getCheckoutQueue().markArrived("customer_000001");
    const wallet = economy.getWalletBalanceCents();
    expect(checkout.advanceTo(505)).toBeNull();
    expect(checkout.getActive()).toMatchObject({ customerId: "customer_000001", paymentMethod: "cash", startedAtMinute: 505, completesAtMinute: 517, totalCents: 300 });
    expect(economy.getOrder("store_order_shop_main_customer_000001_1")?.status).toBe("serving");
    expect(checkout.advanceTo(516)).toBeNull();
    expect(economy.getWalletBalanceCents()).toBe(wallet);
    const result = checkout.advanceTo(517);
    expect(result).toMatchObject({ customerId: "customer_000001", paymentMethod: "cash", revenueCents: 300, completedAtMinute: 517 });
    expect(economy.getWalletBalanceCents()).toBe(wallet + 300);
    expect(economy.getOrder("store_order_shop_main_customer_000001_1")?.status).toBe("completed");
    expect(economy.getInventoryRecord(SNACK_SHELF, WATER)).toMatchObject({ quantity: 4, reservedQuantity: 0 });
    expect(economy.getLedgerEntries().filter((e) => e.type === "sale")).toHaveLength(1);
    expect(sim.getActiveCustomers()[0]?.status).toBe("leaving");
    expect(checkout.advanceTo(517)).toBeNull();
    expect(economy.getWalletBalanceCents()).toBe(wallet + 300);
    expect(checkout.getView()).toMatchObject({ active: null, waitingCount: 0, completedCount: 1 });
  });
  it("提前到达重复计时不重置；离开岗位明确取消当前订单、释放预留并让顾客离店，不收钱", () => {
    const { economy, sim, checkout } = setup();
    sim.advanceTo(505); sim.getCheckoutQueue().markArrived("customer_000001");
    checkout.enterStation(505);
    expect(checkout.getActive()?.completesAtMinute).toBe(517);
    expect(checkout.enterStation(510)).toBe(true);
    expect(checkout.getActive()?.completesAtMinute).toBe(517);
    const wallet = economy.getWalletBalanceCents();
    expect(checkout.leaveStation()).toBe(true);
    expect(economy.getOrder("store_order_shop_main_customer_000001_1")?.status).toBe("cancelled");
    expect(economy.getInventoryRecord(SNACK_SHELF, WATER)).toMatchObject({ quantity: 6, reservedQuantity: 0 });
    expect(sim.getActiveCustomers()[0]).toMatchObject({ status: "leaving", leaveReason: "service_interrupted", orderId: null });
    expect(economy.getWalletBalanceCents()).toBe(wallet);
    expect(economy.getLedgerEntries().every((e) => e.type === "purchase")).toBe(true);
    expect(checkout.advanceTo(530)).toBeNull();
    expect(economy.getWalletBalanceCents()).toBe(wallet);
  });
  it("正式收银界面打开不冻结统一时钟，按游戏分钟显示进度；离开岗位走同一取消策略", () => {
    const { economy, sim, checkout } = setup();
    const session = createTestSession();
    const ui = new ShopUiController(session, economy, PRODUCTION_GAME_CONFIG, checkout);
    expect(ui.openCheckout()).toBe(true);
    expect(ui.isOfficialCheckout()).toBe(true);
    expect(session.isPaused()).toBe(false); // 与采购/货架冻结弹窗不同
    expect(ui.getOfficialCheckoutView()).toMatchObject({ stationOccupied: true, active: null, waitingCount: 0 });
    sim.advanceTo(505); checkout.advanceTo(505);
    expect(ui.getOfficialCheckoutView()).toMatchObject({ active: { customerId: "customer_000001", paymentMethod: "cash", completesAtMinute: 517 }, progressBps: 0 });
    checkout.advanceTo(511);
    expect(ui.getOfficialCheckoutView()?.progressBps).toBe(5000);
    ui.closeModal();
    expect(session.isPaused()).toBe(false);
    expect(ui.isOfficialCheckout()).toBe(false);
    expect(economy.getOrder("store_order_shop_main_customer_000001_1")?.status).toBe("cancelled");
    expect(economy.getWalletBalanceCents()).toBe(98900);
    // 重新到岗：已取消顾客离店，不再被服务或产生收入。
    checkout.enterStation(512);
    expect(checkout.advanceTo(530)).toBeNull();
    expect(economy.getWalletBalanceCents()).toBe(98900);
  });
  it("连续接待两名真实排队顾客：队首前移后自动开始下一单，各只结算一次；可用扫码设备时6分钟完成", () => {
    const { economy, sim, checkout } = setup({ maxActive: 2, visitEndMinute: 483, scanPreferenceBps: 10000, scanUnlocked: true });
    const wallet = economy.getWalletBalanceCents();
    sim.advanceTo(512);
    expect(sim.getQueueEntries().map((q) => q.customerId)).toEqual(["customer_000001", "customer_000002"]);
    expect(sim.getQueueEntries().every((q) => q.arrival === "arrived")).toBe(true);
    checkout.enterStation(512);
    expect(checkout.getActive()).toMatchObject({ customerId: "customer_000001", paymentMethod: "scan", startedAtMinute: 512, completesAtMinute: 518, totalCents: 300 });
    // 统一分钟逐分推进模拟运行时；完成首单后第二名自动前移/开始。
    let firstDone: ReturnType<typeof checkout.advanceTo> = null;
    for (let minute = 512; minute <= 535; minute += 1) {
      sim.advanceTo(minute);
      const done = checkout.advanceTo(minute);
      if (done !== null) firstDone = firstDone ?? done;
    }
    expect(firstDone).toMatchObject({ customerId: "customer_000001", paymentMethod: "scan", revenueCents: 300, completedAtMinute: 518 });
    expect(checkout.getView()).toMatchObject({ completedCount: 2, active: null, waitingCount: 0 });
    expect(checkout.getLastResult()).toMatchObject({ customerId: "customer_000002", paymentMethod: "scan", revenueCents: 300 });
    expect(economy.getWalletBalanceCents()).toBe(wallet + 600);
    expect(economy.getInventoryRecord(SNACK_SHELF, WATER)).toMatchObject({ quantity: 2, reservedQuantity: 0 });
    expect(economy.getLedgerEntries().filter((e) => e.type === "sale")).toHaveLength(2);
    expect(economy.getOrders().filter((o) => o.status === "completed")).toHaveLength(2);
    expect(economy.getOrders().filter((o) => o.status === "serving" || o.status === "reserved")).toEqual([]);
  });
  it("扫码偏好顾客在设备未解锁时按配置回落现金12分钟，不伪报扫码", () => {
    const { sim, checkout } = setup({ scanPreferenceBps: 10000, scanUnlocked: false });
    sim.advanceTo(505); checkout.enterStation(505);
    expect(checkout.getActive()).toMatchObject({ paymentMethod: "cash", completesAtMinute: 517 });
  });
});

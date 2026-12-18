import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { readCustomerShelfOffers } from "../../../assets/scripts/application/customer/CustomerShopOffers";
import { ShopEconomyCustomerGateway } from "../../../assets/scripts/application/customer/ShopEconomyCustomerGateway";
import { CustomerStoreSimulation } from "../../../assets/scripts/domain/customer/CustomerStoreSimulation";
import { parseCustomerRoutesConfig } from "../../../assets/scripts/domain/customer/CustomerRoutes";
import { XorShift32Random } from "../../../assets/scripts/domain/random/DeterministicRandom";
import { PRODUCTION_GAME_CONFIG } from "../../fixtures/config/ProductionConfigFixture";
import { createEconomy, purchase, SNACK_SHELF, transfer, WAREHOUSE_ID, WATER } from "../../fixtures/economy/EconomyFixture";

function setup(seed = 7, capacity = 3) {
  const economy = createEconomy(PRODUCTION_GAME_CONFIG);
  purchase(economy, "flow-buy", [{ itemId: WATER, quantity: 10 }]);
  transfer(economy, "flow-shelf", WATER, WAREHOUSE_ID, SNACK_SHELF, 6);
  const route = parseCustomerRoutesConfig(JSON.parse(readFileSync("assets/resources/configs/customer_routes.json", "utf8")),
    (id) => PRODUCTION_GAME_CONFIG.getRegion(id), new Set(PRODUCTION_GAME_CONFIG.getShops().map((s) => s.id)),
    (shopId) => PRODUCTION_GAME_CONFIG.getShop(shopId).shelfContainerIds).routes[0]!;
  const base = PRODUCTION_GAME_CONFIG.getCustomerArchetype("customer_student");
  const archetype = { ...base, id: "customer_water_buyer", spawnWeight: 1, preferredCategoryWeights: { category_drinks: 1 },
    purchaseQuantityMin: 2, purchaseQuantityMax: 2, budgetMinCents: 300, budgetMaxCents: 300,
    priceToleranceMinBps: 20000, priceToleranceMaxBps: 20000, browsingMinutesMin: 1, browsingMinutesMax: 1,
    patienceMinutesMin: 40, patienceMinutesMax: 40 };
  const sim = new CustomerStoreSimulation({
    shopId: "shop_main", archetypes: [archetype], route, checkoutCapacity: capacity,
    spawnRules: { checkIntervalMinutes: 1, spawnProbabilityBps: 10000, maxActiveCustomers: 6, visitStartMinuteOfDay: 0, visitEndMinuteOfDay: 482, maxSpawnPerCheck: 1 },
    knownCategoryIds: PRODUCTION_GAME_CONFIG.getCategories().map((c) => c.id), knownItemIds: PRODUCTION_GAME_CONFIG.getItems().map((c) => c.id),
    knownContainerIds: PRODUCTION_GAME_CONFIG.getShop("shop_main").shelfContainerIds,
  }, XorShift32Random.fromSeed(seed), { getShelfOffers: (shopId) => readCustomerShelfOffers(economy, PRODUCTION_GAME_CONFIG, shopId) },
  new ShopEconomyCustomerGateway(economy), 480);
  return { economy, sim, route };
}
describe("TASK-007B CB04–CB08/CB11–CB14/CB16/CB24 真实顾客进店→预留→排队→超时", () => {
  it("仅到架后复验并真实预留；等待超时取消释放，无销售收入或资金增长", () => {
    const { economy, sim } = setup();
    const wallet = economy.getWalletBalanceCents();
    expect(economy.getInventoryRecord(SNACK_SHELF, WATER)).toMatchObject({ quantity: 6, reservedQuantity: 0 });
    sim.advanceTo(489);
    let c = sim.getActiveCustomers()[0]!;
    expect(c.status).toBe("walking_to_shelf");
    expect(c.orderId).toBeNull();
    expect(economy.getInventoryRecord(SNACK_SHELF, WATER)).toMatchObject({ quantity: 6, reservedQuantity: 0 });
    expect(c.plan?.lines[0]).toMatchObject({ itemId: WATER, containerId: SNACK_SHELF, quantity: 2, quotedUnitPriceCents: 150 });
    sim.advanceTo(492);
    c = sim.getActiveCustomers()[0]!;
    expect(c.status).toBe("walking_to_queue");
    expect(c.orderId).toBe("store_order_shop_main_customer_000001_1");
    expect(c.plan?.estimatedTotalCents).toBe(300);
    expect(sim.getQueueEntries()).toEqual([{ customerId: c.id, arrival: "walking", joinedAtMinute: 492 }]);
    const gateway = new ShopEconomyCustomerGateway(economy);
    expect(gateway.inspect(c.orderId!)).toMatchObject({ status: "reserved", customerId: c.id, lines: [{ itemId: WATER, quantity: 2, unitPriceCents: 150 }] });
    expect(economy.getWalletBalanceCents()).toBe(wallet);
    expect(economy.getInventoryRecord(SNACK_SHELF, WATER)).toMatchObject({ quantity: 6, reservedQuantity: 2 });
    expect(economy.getInventoryRecord(WAREHOUSE_ID, WATER)?.quantity).toBe(4);
    expect(economy.getLedgerEntries().every((entry) => entry.type === "purchase")).toBe(true);
    // 重复推进/重算不会重复预留。
    sim.advanceTo(492);
    expect(economy.getInventoryRecord(SNACK_SHELF, WATER)?.reservedQuantity).toBe(2);
    sim.advanceTo(493);
    expect(sim.getActiveCustomers()[0]?.status).toBe("walking_to_queue");
    sim.advanceTo(505);
    expect(sim.getActiveCustomers()[0]?.status).toBe("queued");
    // 无人收银，等待耐心耗尽：真取消订单释放预留，随后走出口。
    sim.advanceTo(529);
    c = sim.getActiveCustomers()[0]!;
    expect(c.status).toBe("leaving");
    expect(c.leaveReason).toBe("queue_timeout");
    expect(c.orderId).toBeNull();
    expect(sim.getLastLeaveReason()).toBe("queue_timeout");
    expect(sim.getQueueEntries()).toEqual([]);
    expect(gateway.inspect("store_order_shop_main_customer_000001_1")).toMatchObject({ status: "cancelled" });
    expect(economy.getInventoryRecord(SNACK_SHELF, WATER)).toMatchObject({ quantity: 6, reservedQuantity: 0 });
    sim.advanceTo(560);
    expect(sim.getActiveCustomers()).toEqual([]);
    expect(economy.getWalletBalanceCents()).toBe(wallet);
    expect(economy.getLedgerEntries().every((entry) => entry.type === "purchase")).toBe(true);
  });
  it("CB05 一次推进与分段推进状态一致；空货架不产生订单并按缺货离开", () => {
    const one = setup(11); const many = setup(11);
    one.sim.advanceTo(560);
    for (const target of [481, 482, 488, 489, 492, 500, 529, 530, 560]) many.sim.advanceTo(target);
    expect(one.sim.exportSnapshot()).toEqual(many.sim.exportSnapshot());
    const empty = createEconomy(PRODUCTION_GAME_CONFIG);
    const route = one.route; const archetype = { ...PRODUCTION_GAME_CONFIG.getCustomerArchetype("customer_student"), id: "customer_empty", preferredCategoryWeights: { category_drinks: 1 }, browsingMinutesMin: 1, browsingMinutesMax: 1, patienceMinutesMin: 20, patienceMinutesMax: 20 };
    const sim = new CustomerStoreSimulation({ shopId: "shop_main", archetypes: [archetype], route,
      spawnRules: { checkIntervalMinutes: 1, spawnProbabilityBps: 10000, maxActiveCustomers: 6, visitStartMinuteOfDay: 0, visitEndMinuteOfDay: 482, maxSpawnPerCheck: 1 } },
      XorShift32Random.fromSeed(3), { getShelfOffers: (id) => readCustomerShelfOffers(empty, PRODUCTION_GAME_CONFIG, id) },
      new ShopEconomyCustomerGateway(empty), 480);
    sim.advanceTo(489);
    expect(sim.getActiveCustomers()[0]).toMatchObject({ status: "leaving", leaveReason: "out_of_stock", orderId: null });
    expect(empty.getOrders()).toEqual([]);
  });
});

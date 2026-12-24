import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PRODUCTION_GAME_CONFIG } from "../../fixtures/config/ProductionConfigFixture";
import {
  beginServing,
  checkout,
  createEconomy,
  purchase,
  SNACK_SHELF,
  transfer,
  WAREHOUSE_ID,
  WATER,
  SPICY,
} from "../../fixtures/economy/EconomyFixture";
import { CustomerStoreSimulation } from "../../../assets/scripts/domain/customer/CustomerStoreSimulation";
import { parseCustomerRoutesConfig, type CustomerRouteDefinition } from "../../../assets/scripts/domain/customer/CustomerRoutes";
import { validateCustomerJourney } from "../../../assets/scripts/domain/customer/CustomerMovement";
import { readCustomerShelfOffers } from "../../../assets/scripts/application/customer/CustomerShopOffers";
import { ShopEconomyCustomerGateway } from "../../../assets/scripts/application/customer/ShopEconomyCustomerGateway";
import type { CustomerDemandPolicy, ShelfOffer } from "../../../assets/scripts/domain/customer/CustomerSimulation";
import { XorShift32Random } from "../../../assets/scripts/domain/random/DeterministicRandom";

const ROUTE: CustomerRouteDefinition = parseCustomerRoutesConfig(
  JSON.parse(readFileSync("assets/resources/configs/customer_routes.json", "utf8")),
  (id) => PRODUCTION_GAME_CONFIG.getRegion(id),
  new Set(PRODUCTION_GAME_CONFIG.getShops().map((shop) => shop.id)),
  (shopId) => PRODUCTION_GAME_CONFIG.getShop(shopId).shelfContainerIds,
).routes[0]!;

const ARCHETYPE = {
  ...PRODUCTION_GAME_CONFIG.getCustomerArchetype("customer_student"),
  id: "customer_layout_test", spawnWeight: 1,
  preferredCategoryWeights: { category_drinks: 1, category_snacks: 1 },
  purchaseQuantityMin: 1, purchaseQuantityMax: 1,
  budgetMinCents: 5000, budgetMaxCents: 5000,
  priceToleranceMinBps: 20000, priceToleranceMaxBps: 20000,
  browsingMinutesMin: 1, browsingMinutesMax: 1,
  patienceMinutesMin: 40, patienceMinutesMax: 40,
};
const SPAWN = { checkIntervalMinutes: 1, spawnProbabilityBps: 10000, maxActiveCustomers: 4, visitStartMinuteOfDay: 0, visitEndMinuteOfDay: 482, maxSpawnPerCheck: 1 };

function stockEconomy(): ReturnType<typeof createEconomy> {
  const economy = createEconomy();
  purchase(economy, "layout-water", [{ itemId: WATER, quantity: 8 }]);
  purchase(economy, "layout-spicy", [{ itemId: SPICY, quantity: 8 }]);
  purchase(economy, "layout-chips", [{ itemId: "item_potato_chips", quantity: 8 }]);
  transfer(economy, "layout-water-shelf", WATER, WAREHOUSE_ID, SNACK_SHELF, 6);
  transfer(economy, "layout-spicy-shelf", SPICY, WAREHOUSE_ID, SNACK_SHELF, 6);
  transfer(economy, "layout-chips-shelf", "item_potato_chips", WAREHOUSE_ID, SNACK_SHELF, 6);
  return economy;
}

function makeSim(economy: ReturnType<typeof createEconomy>, policy: CustomerDemandPolicy | undefined, route = ROUTE, seed = 7) {
  return new CustomerStoreSimulation({
    shopId: "shop_main", archetypes: [ARCHETYPE], route, checkoutCapacity: 3,
    spawnRules: SPAWN,
    knownCategoryIds: PRODUCTION_GAME_CONFIG.getCategories().map((c) => c.id),
    knownItemIds: PRODUCTION_GAME_CONFIG.getItems().map((c) => c.id),
    knownContainerIds: PRODUCTION_GAME_CONFIG.getShop("shop_main").shelfContainerIds,
  }, XorShift32Random.fromSeed(seed), { getShelfOffers: (shopId) => readCustomerShelfOffers(economy, PRODUCTION_GAME_CONFIG, shopId) },
  new ShopEconomyCustomerGateway(economy), 480, policy);
}

describe("TASK-011D/012E 顾客策略钩子与动态路线更新（CustomerStoreSimulation）", () => {
  it("first_purchase_intent 倍率进入首次选购权重：目标商品被强 boost 时确定选中", () => {
    const economy = stockEconomy();
    const base: CustomerDemandPolicy = {
      assess: () => ({ demandMultiplierBps: 10000, priceAcceptanceMultiplierBps: 10000 }),
      categoryDemandMultiplierBps: (_shopId, categoryId) => categoryId === "category_snacks" ? 100000 : 0,
      firstPurchaseIntentMultiplierBps: (_shopId, offer: ShelfOffer) => offer.itemId === "item_potato_chips" ? 500000 : 10000,
    };
    const sim = makeSim(economy, base);
    sim.advanceTo(490);
    const c = sim.getActiveCustomers()[0]!;
    expect(c.plan?.lines[0]?.itemId).toBe("item_potato_chips");
  });

  it("local_patience_bonus 延长目标商品的选购/候队截止时间；无加成保持原截止", () => {
    const economy = stockEconomy();
    const boosted = makeSim(economy, {
      assess: () => ({ demandMultiplierBps: 10000, priceAcceptanceMultiplierBps: 10000 }),
      patienceMultiplierBps: (_shopId, offer) => offer.itemId === "item_bottled_water" ? 12000 : 10000,
    });
    // 让顾客一定选择瓶装水：提高其购买权重
    const waterPolicy: CustomerDemandPolicy = {
      assess: (_shopId, offer) => ({ demandMultiplierBps: offer.itemId === "item_bottled_water" ? 100000 : 100, priceAcceptanceMultiplierBps: 10000 }),
      patienceMultiplierBps: (_shopId, offer) => offer.itemId === "item_bottled_water" ? 12000 : 10000,
    };
    const sim = makeSim(economy, waterPolicy);
    sim.advanceTo(492);
    const c = sim.getActiveCustomers()[0]!;
    expect(c.plan?.lines[0]?.itemId).toBe("item_bottled_water");
    // 原耐心 40 分钟 → +12% → 额外 ceil(40×0.12)=5 分钟；与无加成策略同一时刻决策，截止差应恰好 5 分钟。
    const plainPolicy: CustomerDemandPolicy = {
      assess: (_shopId, offer) => ({ demandMultiplierBps: offer.itemId === "item_bottled_water" ? 100000 : 100, priceAcceptanceMultiplierBps: 10000 }),
    };
    const plain = makeSim(stockEconomy(), plainPolicy);
    plain.advanceTo(492);
    const p = plain.getActiveCustomers()[0]!;
    expect(p.plan?.lines[0]?.itemId).toBe("item_bottled_water");
    // 同一时刻决策（同 seed/同购买策略）：+20% 耐心（12000 bps）使截止时间恰好晚 ceil(40×0.20)=8 分钟。
    expect(c.patienceDeadlineMinute - p.patienceDeadlineMinute).toBe(8);
    expect(p.patienceDeadlineMinute - p.statusSinceMinute).toBeLessThanOrEqual(40);
    void boosted;
  });

  it("spawnProbabilityMultiplierBps 放大到店概率（同一随机序列下 base 未刷出、2× 必刷出）", () => {
    let chosenSeed = -1;
    for (let seed = 1; seed <= 200; seed += 1) {
      const economy = stockEconomy();
      const baseSim = makeSim(economy, { assess: () => ({ demandMultiplierBps: 10000, priceAcceptanceMultiplierBps: 10000 }) }, ROUTE, seed);
      // 用较低基础概率找出中性策略下 480..481 未刷出的种子：base=5000，2×=10000。
      const lowRules = { ...SPAWN, spawnProbabilityBps: 5000 };
      const lowSim = new CustomerStoreSimulation({
        shopId: "shop_main", archetypes: [ARCHETYPE], route: ROUTE, checkoutCapacity: 3, spawnRules: lowRules,
        knownCategoryIds: PRODUCTION_GAME_CONFIG.getCategories().map((c) => c.id),
        knownItemIds: PRODUCTION_GAME_CONFIG.getItems().map((c) => c.id),
        knownContainerIds: PRODUCTION_GAME_CONFIG.getShop("shop_main").shelfContainerIds,
      }, XorShift32Random.fromSeed(seed), { getShelfOffers: (shopId) => readCustomerShelfOffers(economy, PRODUCTION_GAME_CONFIG, shopId) },
      new ShopEconomyCustomerGateway(economy), 480, { assess: () => ({ demandMultiplierBps: 10000, priceAcceptanceMultiplierBps: 10000 }) });
      lowSim.advanceTo(483);
      baseSim.advanceTo(483);
      if (lowSim.getOperatingStatistics().arrivals === 0) { chosenSeed = seed; break; }
    }
    expect(chosenSeed).toBeGreaterThan(0);
    const economy = stockEconomy();
    const lowRules = { ...SPAWN, spawnProbabilityBps: 5000 };
    const boostedSim = new CustomerStoreSimulation({
      shopId: "shop_main", archetypes: [ARCHETYPE], route: ROUTE, checkoutCapacity: 3, spawnRules: lowRules,
      knownCategoryIds: PRODUCTION_GAME_CONFIG.getCategories().map((c) => c.id),
      knownItemIds: PRODUCTION_GAME_CONFIG.getItems().map((c) => c.id),
      knownContainerIds: PRODUCTION_GAME_CONFIG.getShop("shop_main").shelfContainerIds,
    }, XorShift32Random.fromSeed(chosenSeed), { getShelfOffers: (shopId) => readCustomerShelfOffers(economy, PRODUCTION_GAME_CONFIG, shopId) },
    new ShopEconomyCustomerGateway(economy), 480, {
      assess: () => ({ demandMultiplierBps: 10000, priceAcceptanceMultiplierBps: 10000 }),
      spawnProbabilityMultiplierBps: () => 20000,
    });
    boostedSim.advanceTo(483);
    expect(boostedSim.getOperatingStatistics().arrivals).toBeGreaterThanOrEqual(1);
  });

  it("updateRoute：确定性重建路线后顾客数/状态/订单不变，行程改用新路线并仍可续跑、快照可恢复", () => {
    const economy = stockEconomy();
    const sim = makeSim(economy, {
      assess: (_shopId, offer) => ({ demandMultiplierBps: offer.itemId === WATER ? 100000 : 100, priceAcceptanceMultiplierBps: 10000 }),
    });
    sim.advanceTo(496);
    const before = sim.getActiveCustomers();
    expect(before.length).toBeGreaterThanOrEqual(1);
    const beforeSnapshot = JSON.parse(JSON.stringify({ ids: before.map((c) => c.id), statuses: before.map((c) => c.status), orders: before.map((c) => c.orderId), queue: sim.getQueueEntries().map((q) => q.customerId) }));
    // 构造同构但几何改变的新路线：等待点/队列点整体平移 16px；保留原 ID 与全部边（等价重排布局后的新路线）。
    const shifted = (p: { x: number; y: number }) => ({ x: p.x + 16, y: p.y });
    const newRoute: CustomerRouteDefinition = {
      ...ROUTE,
      waitingPointIds: [...ROUTE.waitingPointIds],
      queuePointIds: [...ROUTE.queuePointIds],
      shelfAccessPoints: ROUTE.shelfAccessPoints.map((a) => ({ ...a })),
      points: ROUTE.points.map((p) => ({ ...p, position: p.id.startsWith("shelf_access") || p.id === "customer_entrance" || p.id === "customer_exit" ? { ...p.position } : shifted(p.position) })),
      edges: ROUTE.edges.map((e) => ({ ...e })),
    };
    sim.updateRoute(newRoute);
    const after = sim.getActiveCustomers();
    expect(after.map((c) => c.id)).toEqual(beforeSnapshot.ids);
    expect(after.map((c) => c.status)).toEqual(beforeSnapshot.statuses);
    expect(after.map((c) => c.orderId)).toEqual(beforeSnapshot.orders);
    expect(sim.getQueueEntries().map((q) => q.customerId)).toEqual(beforeSnapshot.queue);
    for (const c of after) {
      expect(() => validateCustomerJourney(newRoute, c.journey)).not.toThrow();
      expect(c.journey.path.length).toBeGreaterThan(0);
      expect(sim.getCustomerLocation(c.id)).not.toBeNull();
    }
    // 继续推进不抛错，状态机正常运行
    expect(() => sim.advanceTo(505)).not.toThrow();
    // 用同一新路线重建模拟器并恢复 updateRoute 后的快照（应该验证通过；证明动态路线与顾客行程自洽可存档）
    const snapshot = sim.exportSnapshot();
    // 恢复需要同一经济账本/订单（检查 gateway.inspect）；真实读档会从存档重建等价经济，这里直接复用。
    const restored = makeSim(economy, undefined, newRoute);
    expect(() => restored.restoreSnapshot(JSON.parse(JSON.stringify(snapshot)))).not.toThrow();
    expect(restored.getActiveCustomers().map((c) => c.id)).toEqual(snapshot.active.map((c) => c.id));
    void beginServing; void checkout;
  });
});

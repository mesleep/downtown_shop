import { describe, expect, it } from "vitest";
import { XorShift32Random } from "../../../assets/scripts/domain/random/DeterministicRandom";
import { CustomerSimulation, type CustomerDemandPolicy, type CustomerShopQuery, type CustomerSimulationConfig, type ShelfOffer } from "../../../assets/scripts/domain/customer/CustomerSimulation";
import { PRODUCTION_GAME_CONFIG } from "../../fixtures/config/ProductionConfigFixture";
import { buildTestConfigWith } from "../../fixtures/economy/EconomyFixture";
import { readCustomerShelfOffers } from "../../../assets/scripts/application/customer/CustomerShopOffers";
import { createEconomy, purchase, reserve, setPrice, SNACK_SHELF, WATER, WAREHOUSE_ID, transfer } from "../../fixtures/economy/EconomyFixture";

function config(overrides: Partial<CustomerSimulationConfig> = {}): CustomerSimulationConfig {
  return { shopId: "shop_main", archetypes: PRODUCTION_GAME_CONFIG.getCustomerArchetypes(), spawnRules: PRODUCTION_GAME_CONFIG.getCustomerSpawnRules(), knownCategoryIds: PRODUCTION_GAME_CONFIG.getCategories().map((x) => x.id), knownItemIds: PRODUCTION_GAME_CONFIG.getItems().map((x) => x.id), knownContainerIds: PRODUCTION_GAME_CONFIG.getShop("shop_main").shelfContainerIds, ...overrides };
}
const emptyQuery: CustomerShopQuery = { getShelfOffers: () => [] };
const offers: readonly ShelfOffer[] = [
  { itemId: "item_spicy_snack", categoryId: "category_snacks", referencePriceCents: 100, actualPriceCents: 100, availableQuantity: 20, containerId: "shop_shelf_snacks" },
  { itemId: "item_bottled_water", categoryId: "category_drinks", referencePriceCents: 150, actualPriceCents: 150, availableQuantity: 20, containerId: "shop_shelf_snacks" },
  { itemId: "item_instant_noodle", categoryId: "category_food", referencePriceCents: 250, actualPriceCents: 250, availableQuantity: 20, containerId: "shop_shelf_snacks" },
  { itemId: "item_gel_pen", categoryId: "category_stationery", referencePriceCents: 150, actualPriceCents: 150, availableQuantity: 20, containerId: "shop_shelf_stationery" },
];
const query: CustomerShopQuery = { getShelfOffers: () => offers };

describe("TASK-007A 顾客核心（阶段测试）", () => {
  it("CU01 正式四原型与生成规则加载", () => {
    expect(PRODUCTION_GAME_CONFIG.getCustomerArchetypes().map((a) => a.id)).toEqual([
      "customer_student", "customer_resident", "customer_office_worker", "customer_frugal_resident",
    ]);
    expect(PRODUCTION_GAME_CONFIG.getCustomerSpawnRules()).toMatchObject({
      shopId: "shop_main", checkIntervalMinutes: 15, spawnProbabilityBps: 7000, maxActiveCustomers: 6, visitStartMinuteOfDay: 480, visitEndMinuteOfDay: 1200, maxSpawnPerCheck: 1,
    });
  });
  it("CU02 非法引用、预算范围、权重及时段被拒绝", () => {
    expect(() => buildTestConfigWith((_m, c) => {
      const a = c.get("customer_archetypes") as { archetypes: Array<Record<string, unknown>> };
      (a.archetypes[0]!.preferredCategoryWeights as Record<string, number>).category_missing = 10;
    })).toThrow();
    const badWeight = PRODUCTION_GAME_CONFIG.getCustomerArchetypes().map((a, i) => i === 0 ? { ...a, spawnWeight: 0 } : a);
    expect(() => new CustomerSimulation(config({ archetypes: badWeight }), XorShift32Random.fromSeed(1), emptyQuery, 480)).toThrow();
    const badTime = { ...PRODUCTION_GAME_CONFIG.getCustomerSpawnRules(), visitStartMinuteOfDay: 1200, visitEndMinuteOfDay: 480 };
    expect(() => new CustomerSimulation(config({ spawnRules: badTime }), XorShift32Random.fromSeed(1), emptyQuery, 480)).toThrow();
  });
  it("CU03–CU06 相同种子序列一致、按间隔时段生成、上限/分段步进一致", () => {
    const a = new CustomerSimulation(config(), XorShift32Random.fromSeed(12345), emptyQuery, 480);
    const b = new CustomerSimulation(config(), XorShift32Random.fromSeed(12345), emptyQuery, 480);
    const c = new CustomerSimulation(config(), XorShift32Random.fromSeed(12345), emptyQuery, 480);
    a.advanceTo(3600); b.advanceTo(3600);
    for (let t = 480; t < 3600; t += 15) c.advanceTo(t + 15);
    expect(JSON.stringify(a.getActiveCustomers())).toBe(JSON.stringify(b.getActiveCustomers()));
    expect(JSON.stringify(c.exportSnapshot())).toBe(JSON.stringify(a.exportSnapshot()));
    expect(a.exportSnapshot().nextCustomerSequence).toBeGreaterThan(1);
    const late = new CustomerSimulation(config(), XorShift32Random.fromSeed(12345), emptyQuery, 480);
    late.advanceTo(490);
    expect(late.getActiveCustomers()).toHaveLength(0); // 490 尚未到下一个 15 分钟检查点
    expect(a.getActiveCustomers().every((x) => x.id.startsWith("customer_"))).toBe(true);
    const snap = a.exportSnapshot();
    expect(snap.active.length).toBeLessThanOrEqual(6);
    const restored = new CustomerSimulation(config(), XorShift32Random.fromSeed(99), emptyQuery, 480);
    restored.restoreSnapshot(JSON.parse(JSON.stringify(snap)));
    expect(JSON.stringify(restored.exportSnapshot())).toBe(JSON.stringify(snap));
    expect(() => restored.restoreSnapshot({ ...snap, schemaVersion: 2 })).toThrow();
    expect(() => restored.restoreSnapshot({ ...snap, active: [{}] })).toThrow();
  });
  it("CU07–CU15 自主偏好/可售量/预算/价格拒绝/最新价格/就绪计划且不改经济快照", () => {
    const one = { ...PRODUCTION_GAME_CONFIG.getCustomerSpawnRules(), spawnProbabilityBps: 10000, maxActiveCustomers: 1, maxSpawnPerCheck: 1 };
    const sim = new CustomerSimulation(config({ spawnRules: one }), XorShift32Random.fromSeed(7), query, 480);
    const before = JSON.stringify(query.getShelfOffers("shop_main"));
    sim.advanceTo(510);
    const snap = sim.exportSnapshot();
    expect(snap.nextCustomerSequence).toBeGreaterThan(1);
    expect(snap.lastLeaveReason === "out_of_stock" || snap.active.some((x) => x.status === "ready_to_order" || x.status === "leaving")).toBe(true);
    expect(JSON.stringify(query.getShelfOffers("shop_main"))).toBe(before);
    for (const c of snap.active) if (c.plan) {
      expect(c.plan.estimatedTotalCents).toBeLessThanOrEqual(c.budgetCents);
      for (const l of c.plan.lines) {
        const o = offers.find((x) => x.itemId === l.itemId)!;
        expect(l.quantity).toBeLessThanOrEqual(o.availableQuantity);
        expect(l.quotedUnitPriceCents).toBe(o.actualPriceCents);
      }
    }
    const expensive = offers.map((o) => ({ ...o, actualPriceCents: 99999 }));
    const reject = new CustomerSimulation(config({ spawnRules: one }), XorShift32Random.fromSeed(7), { getShelfOffers: () => expensive }, 480);
    reject.advanceTo(510);
    expect(reject.exportSnapshot().lastLeaveReason).toBe("price_too_high");
  });
});

describe("TASK-007A 扩展覆盖", () => {
  const student = PRODUCTION_GAME_CONFIG.getCustomerArchetype("customer_student");
  const retiree = { ...student, id: "customer_retired", displayName: "退休居民", spawnWeight: 1, budgetMinCents: 300, budgetMaxCents: 300, purchaseQuantityMin: 1, purchaseQuantityMax: 1, priceToleranceMinBps: 20000, priceToleranceMaxBps: 20000, browsingMinutesMin: 1, browsingMinutesMax: 1, patienceMinutesMin: 20, patienceMinutesMax: 20, preferredCategoryWeights: { category_snacks: 1 } };
  it("CU05 活跃顾客达到上限后不再生成，离店后释放名额", () => {
    const longBrowse = { ...retiree, id: "customer_browser", spawnWeight: 1, browsingMinutesMin: 100, browsingMinutesMax: 100, patienceMinutesMin: 120, patienceMinutesMax: 120 };
    const rules = { checkIntervalMinutes: 1, spawnProbabilityBps: 10000, maxActiveCustomers: 6, visitStartMinuteOfDay: 480, visitEndMinuteOfDay: 1200, maxSpawnPerCheck: 1 };
    const sim = new CustomerSimulation(config({ archetypes: [longBrowse], spawnRules: rules }), XorShift32Random.fromSeed(5), emptyQuery, 480);
    sim.advanceTo(500);
    expect(sim.getActiveCustomers()).toHaveLength(6);
    expect(sim.exportSnapshot().nextCustomerSequence).toBe(7);
    sim.advanceTo(700);
    expect(sim.getActiveCustomers().length).toBeLessThanOrEqual(6);
    expect(sim.exportSnapshot().nextCustomerSequence).toBeGreaterThan(7);
  });
  it("CU16 已就绪顾客耐心耗尽原因离店并释放名额", () => {
    const rules = { ...PRODUCTION_GAME_CONFIG.getCustomerSpawnRules(), spawnProbabilityBps: 10000, maxActiveCustomers: 1 };
    const sim = new CustomerSimulation(config({ archetypes: [retiree], spawnRules: rules }), XorShift32Random.fromSeed(9), query, 480);
    sim.advanceTo(500);
    const ready = sim.getActiveCustomers().find((c) => c.status === "ready_to_order");
    expect(ready).toBeDefined();
    if (ready) {
      sim.advanceTo(ready.patienceDeadlineMinute);
      expect(sim.getLastLeaveReason()).toBe("patience_exhausted");
      expect(sim.getActiveCustomers().some((c) => c.id === ready.id && c.status === "ready_to_order")).toBe(false);
    }
  });
  it("CU12 可接受价格但预算不足时离开", () => {
    const rules = { ...PRODUCTION_GAME_CONFIG.getCustomerSpawnRules(), spawnProbabilityBps: 10000, maxActiveCustomers: 1 };
    const pricey = [{ ...offers[0]!, actualPriceCents: 1000, referencePriceCents: 1000 }];
    const sim = new CustomerSimulation(config({ archetypes: [retiree], spawnRules: rules }), XorShift32Random.fromSeed(7), { getShelfOffers: () => pricey }, 480);
    sim.advanceTo(520);
    expect(sim.exportSnapshot().lastLeaveReason).toBe("budget_insufficient");
    expect(sim.exportSnapshot().active.every((c) => c.plan === null)).toBe(true);
  });
  it("CU23 仅配置增加退休居民原型即可运行，无需改决策代码", () => {
    const rules = { ...PRODUCTION_GAME_CONFIG.getCustomerSpawnRules(), spawnProbabilityBps: 10000, maxActiveCustomers: 1 };
    const sim = new CustomerSimulation(config({ archetypes: [retiree], spawnRules: rules }), XorShift32Random.fromSeed(13), query, 480);
    sim.advanceTo(510);
    expect(sim.getActiveCustomers()[0]).toMatchObject({ archetypeId: "customer_retired", budgetCents: 300, status: "ready_to_order" });
  });
  it("实验B 非中性需求/价格接受倍率由策略注入并影响结果；中性策略同价格拒绝", () => {
    const rules = { ...PRODUCTION_GAME_CONFIG.getCustomerSpawnRules(), spawnProbabilityBps: 10000, maxActiveCustomers: 1 };
    const tightArchetype = { ...retiree, priceToleranceMinBps: 9000, priceToleranceMaxBps: 9000 };
    const tightOffer = [{ ...offers[0]!, actualPriceCents: 140, referencePriceCents: 100 }];
    // 100 × 90% = 90；实际140应拒绝。先验证普通中性策略。
    const neutral = new CustomerSimulation(config({ archetypes: [tightArchetype], spawnRules: rules }), XorShift32Random.fromSeed(11), { getShelfOffers: () => tightOffer }, 480);
    neutral.advanceTo(510);
    expect(neutral.getLastLeaveReason()).toBe("price_too_high");
    const policy: CustomerDemandPolicy = { assess: () => ({ demandMultiplierBps: 18000, priceAcceptanceMultiplierBps: 18000 }) };
    // 90 × 180% = 162 ≥ 140，非中性政策使可接受并产生需求计划。
    const boosted = new CustomerSimulation(config({ archetypes: [tightArchetype], spawnRules: rules }), XorShift32Random.fromSeed(11), { getShelfOffers: () => tightOffer }, 480, policy);
    boosted.advanceTo(510);
    expect(boosted.getActiveCustomers()[0]).toMatchObject({ status: "ready_to_order", plan: { lines: [{ itemId: "item_spicy_snack", quantity: 1, quotedUnitPriceCents: 140 }] } });
  });
});

describe("TASK-007A 严格快照引用与计划契约", () => {
  it("CU21/22 恢复拒绝未知商品/容器/类别、负价/零数量、错误合计、重复与超限", () => {
    const rules = { ...PRODUCTION_GAME_CONFIG.getCustomerSpawnRules(), spawnProbabilityBps: 10000, maxActiveCustomers: 1 };
    const retiree = { ...PRODUCTION_GAME_CONFIG.getCustomerArchetype("customer_student"), id: "customer_retired", displayName: "退休居民", spawnWeight: 1, budgetMinCents: 300, budgetMaxCents: 300, purchaseQuantityMin: 1, purchaseQuantityMax: 1, priceToleranceMinBps: 20000, priceToleranceMaxBps: 20000, browsingMinutesMin: 1, browsingMinutesMax: 1, patienceMinutesMin: 20, patienceMinutesMax: 20, preferredCategoryWeights: { category_snacks: 1 } };
    const sim = new CustomerSimulation(config({ archetypes: [retiree], spawnRules: rules }), XorShift32Random.fromSeed(13), query, 480);
    sim.advanceTo(500);
    const good = JSON.parse(JSON.stringify(sim.exportSnapshot()));
    expect(good.active[0].status).toBe("ready_to_order");
    const restore = (snap: unknown) => { const r = new CustomerSimulation(config({ archetypes: [retiree] }), XorShift32Random.fromSeed(1), query, 480); r.restoreSnapshot(snap); return r; };
    expect(JSON.stringify(restore(good).exportSnapshot())).toBe(JSON.stringify(good));
    const mutate = (fn: (copy: any) => void) => { const copy = JSON.parse(JSON.stringify(good)); fn(copy); return copy; };
    expect(() => restore(mutate((s) => { s.active[0].plan.lines[0].itemId = "item_missing"; }))).toThrow();
    expect(() => restore(mutate((s) => { s.active[0].plan.lines[0].containerId = "shelf_missing"; }))).toThrow();
    expect(() => restore(mutate((s) => { s.active[0].intent.categoryId = "category_missing"; }))).toThrow();
    expect(() => restore(mutate((s) => { s.active[0].plan.lines[0].quotedUnitPriceCents = -1; }))).toThrow();
    expect(() => restore(mutate((s) => { s.active[0].plan.lines[0].quantity = 0; }))).toThrow();
    expect(() => restore(mutate((s) => { s.active[0].plan.estimatedTotalCents += 1; }))).toThrow();
    expect(() => restore(mutate((s) => { s.active.push({ ...s.active[0] }); s.nextCustomerSequence = 3; }))).toThrow();
    expect(() => restore(mutate((s) => { s.active[0].budgetCents = 999999; }))).toThrow();
    expect(() => restore(mutate((s) => { s.lastLeaveReason = "free_text"; }))).toThrow();
    expect(() => restore(mutate((s) => { s.schemaVersion = 2; }))).toThrow();
    expect(() => restore(mutate((s) => { s.active[0].status = "completed"; }))).toThrow();
  });
});
describe("TASK-007A 真实ShopEconomy只读报价适配", () => {
  it("CU09 仓库库存不可直接购买；CU10 预留扣减可售；CU14 售价读取最新值且报价不改经济", () => {
    const economy = createEconomy(PRODUCTION_GAME_CONFIG);
    expect(readCustomerShelfOffers(economy, PRODUCTION_GAME_CONFIG, economy.shopId)).toEqual([]);
    purchase(economy, "cu09-warehouse", [{ itemId: WATER, quantity: 10 }]);
    expect(economy.getInventoryRecord(SNACK_SHELF, WATER)).toBeNull();
    expect(readCustomerShelfOffers(economy, PRODUCTION_GAME_CONFIG, economy.shopId)).toEqual([]);
    // 仍可从正式用例入架，仅适配器提供货架报价。
    transfer(economy, "cu09-shelf", WATER, WAREHOUSE_ID, SNACK_SHELF, 6);
    expect(readCustomerShelfOffers(economy, PRODUCTION_GAME_CONFIG, economy.shopId)).toEqual([
      { itemId: WATER, categoryId: "category_drinks", referencePriceCents: 150, actualPriceCents: 150, availableQuantity: 6, containerId: SNACK_SHELF },
    ]);
    reserve(economy, "cu10-reserve", [{ itemId: WATER, containerId: SNACK_SHELF, quantity: 4 }]);
    expect(readCustomerShelfOffers(economy, PRODUCTION_GAME_CONFIG, economy.shopId)[0]).toMatchObject({ availableQuantity: 2, actualPriceCents: 150 });
    setPrice(economy, WATER, 199);
    const before = JSON.stringify(economy.exportSnapshot());
    const offers = readCustomerShelfOffers(economy, PRODUCTION_GAME_CONFIG, economy.shopId);
    expect(offers[0]).toMatchObject({ actualPriceCents: 199, availableQuantity: 2 });
    expect(JSON.stringify(economy.exportSnapshot())).toBe(before);
  });
});

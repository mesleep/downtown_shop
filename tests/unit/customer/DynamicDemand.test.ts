import { describe, expect, it } from "vitest";
import { CustomerSimulation, type CustomerArchetype, type CustomerDemandPolicy, type ShelfOffer } from "../../../assets/scripts/domain/customer/CustomerSimulation";
import { XorShift32Random } from "../../../assets/scripts/domain/random/DeterministicRandom";

const WATER = "item_bottled_water"; const MILK = "item_boxed_milk"; const SNACK = "item_spicy_snack";
const offers: readonly ShelfOffer[] = [
  { itemId: WATER, categoryId: "category_drinks", referencePriceCents: 150, actualPriceCents: 150, availableQuantity: 50, containerId: "shelf" },
  { itemId: MILK, categoryId: "category_drinks", referencePriceCents: 200, actualPriceCents: 200, availableQuantity: 50, containerId: "shelf" },
  { itemId: SNACK, categoryId: "category_snacks", referencePriceCents: 100, actualPriceCents: 100, availableQuantity: 50, containerId: "shelf" },
];
const base: CustomerArchetype = {
  id: "customer_demand_test", displayName: "需求测试顾客", spawnWeight: 1,
  budgetMinCents: 1000, budgetMaxCents: 1000, preferredCategoryWeights: { category_drinks: 1, category_snacks: 1 },
  purchaseQuantityMin: 1, purchaseQuantityMax: 1, priceToleranceMinBps: 10000, priceToleranceMaxBps: 10000,
  browsingMinutesMin: 1, browsingMinutesMax: 1, patienceMinutesMin: 20, patienceMinutesMax: 20,
};
function policy(drinksCategoryBps = 10000, waterDemandBps = 10000, priceAcceptanceBps = 10000): CustomerDemandPolicy {
  return {
    assess: (_shopId, offer) => ({ demandMultiplierBps: offer.itemId === WATER ? waterDemandBps : 10000, priceAcceptanceMultiplierBps: priceAcceptanceBps }),
    categoryDemandMultiplierBps: (_shopId, categoryId) => categoryId === "category_drinks" ? drinksCategoryBps : 10000,
  };
}
const drinksOnly: CustomerArchetype = { ...base, preferredCategoryWeights: { category_drinks: 1 } };
function run(seed: number, p: CustomerDemandPolicy, stock: readonly ShelfOffer[] = offers, archetype: CustomerArchetype = base) {
  const sim = new CustomerSimulation({ shopId: "shop_main", archetypes: [archetype],
    spawnRules: { checkIntervalMinutes: 1, spawnProbabilityBps: 10000, maxActiveCustomers: 1, visitStartMinuteOfDay: 0, visitEndMinuteOfDay: 1439, maxSpawnPerCheck: 1 } },
    XorShift32Random.fromSeed(seed), { getShelfOffers: () => stock }, 480, p);
  sim.advanceTo(483);
  return sim.getActiveCustomers()[0]!;
}
const seeds = Array.from({ length: 80 }, (_, i) => i + 1);
describe("TASK-007D 动态需求/价格接受度接口独立验证", () => {
  it("商品需求倍率改变同类商品被选概率，不改变其他条件", () => {
    const baseline = seeds.map((s) => run(s, policy(), offers, drinksOnly).plan?.lines[0]?.itemId);
    const promoted = seeds.map((s) => run(s, policy(10000, 30000), offers, drinksOnly).plan?.lines[0]?.itemId);
    const waterBase = baseline.filter((id) => id === WATER).length; const waterPromoted = promoted.filter((id) => id === WATER).length;
    expect(waterBase).toBeGreaterThan(0); expect(waterPromoted).toBeGreaterThan(waterBase);
    expect(baseline.every((id) => id === WATER || id === MILK)).toBe(true);
  });
  it("价格接受度倍率改变可接受最高价：150→270分使160分从拒绝变接受；0需求倍率拒绝", () => {
    const priceStock = [{ ...offers[0]!, actualPriceCents: 160 }];
    const rejected = run(3, policy(10000, 10000, 10000), priceStock, drinksOnly);
    expect(rejected).toMatchObject({ status: "leaving", leaveReason: "price_too_high" }); expect(rejected.plan).toBeNull();
    const accepted = run(3, policy(10000, 10000, 18000), priceStock, drinksOnly);
    expect(accepted.status).not.toBe("leaving");
    expect(accepted.plan?.lines[0]).toMatchObject({ itemId: WATER, quantity: 1, quotedUnitPriceCents: 160 });
    const zeroDemand = run(3, policy(10000, 0, 18000), priceStock, drinksOnly);
    expect(zeroDemand.status).toBe("leaving");
    expect(zeroDemand.plan).toBeNull();
  });
  it("类别需求倍率改变该类总体购物意愿：降低饮料类别需求显著减少饮料类选择，0时不再选择该类", () => {
    const baseline = seeds.map((s) => run(s, policy()).intent?.categoryId);
    const depressed = seeds.map((s) => run(s, policy(5000)).intent?.categoryId);
    const zeroPolicy: CustomerDemandPolicy = { assess: () => ({ demandMultiplierBps: 10000, priceAcceptanceMultiplierBps: 10000 }), categoryDemandMultiplierBps: () => 0 };
    const zero = seeds.map((s) => run(s, zeroPolicy));
    const baseDrinks = baseline.filter((c) => c === "category_drinks").length;
    const lowDrinks = depressed.filter((c) => c === "category_drinks").length;
    expect(baseDrinks).toBeGreaterThan(lowDrinks); expect(lowDrinks).toBeGreaterThan(0);
    expect(zero.every((c) => c.status === "leaving" && c.leaveReason === "no_matching_items")).toBe(true);
  });
});

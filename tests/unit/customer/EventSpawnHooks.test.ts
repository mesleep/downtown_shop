import { describe, expect, it } from "vitest";
import { ShopEconomyCustomerGateway } from "../../../assets/scripts/application/customer/ShopEconomyCustomerGateway";
import { CustomerStoreSimulation } from "../../../assets/scripts/domain/customer/CustomerStoreSimulation";
import type { CustomerDemandPolicy } from "../../../assets/scripts/domain/customer/CustomerSimulation";
import { XorShift32Random } from "../../../assets/scripts/domain/random/DeterministicRandom";
import { PRODUCTION_GAME_CONFIG } from "../../fixtures/config/ProductionConfigFixture";
import { createEconomy } from "../../fixtures/economy/EconomyFixture";

const config = PRODUCTION_GAME_CONFIG;
const shop = config.getPrimaryShop();
const archetypes = config.getCustomerArchetypes().slice(0, 3); // student / resident / office worker
const route = config.getCustomerRoute(shop.id);
const knownCategoryIds = config.getCategories().map((c) => c.id);
const knownItemIds = config.getItems().map((i) => i.id);
const economy = createEconomy(config);

function simulate(seed: number, policy: CustomerDemandPolicy): CustomerStoreSimulation {
  const sim = new CustomerStoreSimulation({
    shopId: shop.id, archetypes, route, checkoutCapacity: 3,
    spawnRules: { checkIntervalMinutes: 1, spawnProbabilityBps: 10000, maxActiveCustomers: 6, visitStartMinuteOfDay: 0, visitEndMinuteOfDay: 1439, maxSpawnPerCheck: 1 },
    knownCategoryIds, knownItemIds, knownContainerIds: shop.shelfContainerIds,
  }, XorShift32Random.fromSeed(seed), { getShelfOffers: () => [] }, new ShopEconomyCustomerGateway(economy), 0, policy);
  sim.advanceTo(1);
  return sim;
}

function policy(overrides: Partial<CustomerDemandPolicy>): CustomerDemandPolicy {
  return { assess: () => ({ demandMultiplierBps: 10000, priceAcceptanceMultiplierBps: 10000 }), ...overrides };
}

describe("TASK-009C 顾客生成读取活动事件钩子", () => {
  it("spawnProbabilityMultiplierBps=0 阻止生成（真实 CustomerStoreSimulation 读取），恢复10000后生成", () => {
    const blocked = policy({ spawnProbabilityMultiplierBps: () => 0 });
    const normal = policy({ spawnProbabilityMultiplierBps: () => 10000 });
    expect(simulate(7, blocked).getActiveCustomers()).toHaveLength(0);
    expect(simulate(7, normal).getActiveCustomers()).toHaveLength(1);
  });

  it("archetypeSpawnWeightMultiplierBps 改变顾客原型权重（学生×5更常来）", () => {
    const base = policy({});
    const boosted = policy({
      spawnProbabilityMultiplierBps: () => 10000,
      archetypeSpawnWeightMultiplierBps: (_shopId, archetypeId) => archetypeId === "customer_student" ? 50000 : 10000,
    });
    const count = (p: CustomerDemandPolicy): number => {
      let students = 0;
      for (let seed = 1; seed <= 160; seed += 1) {
        const c = simulate(seed, p).getActiveCustomers()[0];
        if (c?.archetypeId === "customer_student") students += 1;
      }
      return students;
    };
    const baseStudents = count(base);
    const boostedStudents = count(boosted);
    expect(baseStudents).toBeGreaterThan(25);
    expect(boostedStudents).toBeGreaterThan(baseStudents + 30);
  });
});

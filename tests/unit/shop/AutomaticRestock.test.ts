import { describe, expect, it } from "vitest";
import { planAutomaticRestock } from "../../../assets/scripts/application/shop/AutomaticRestockPlanner";
import { ExecuteAutomaticRestock } from "../../../assets/scripts/application/shop/ExecuteAutomaticRestock";
import { PRODUCTION_GAME_CONFIG } from "../../fixtures/config/ProductionConfigFixture";
import { createEconomy, purchase, transfer, reserve, setPrice, SHOP_ID, WAREHOUSE_ID, SNACK_SHELF } from "../../fixtures/economy/EconomyFixture";

function stockValue(economy: ReturnType<typeof createEconomy>): number {
  const shop = PRODUCTION_GAME_CONFIG.getShop(SHOP_ID);
  let total = 0;
  for (const container of [WAREHOUSE_ID, ...shop.shelfContainerIds]) for (const item of PRODUCTION_GAME_CONFIG.getItems()) {
    total += economy.getInventoryRecord(container, item.id)?.totalCostCents ?? 0;
  }
  return total;
}
describe("TASK-006B B27–B37 门店一键补货与参考定价", () => {
  it("B27–B32 多商品跨全部合法货架公平分轮，只移仓库可用量，数量/成本守恒且无资金收入变化", () => {
    const economy = createEconomy(PRODUCTION_GAME_CONFIG);
    purchase(economy, "auto-buy", [{ itemId: "item_bottled_water", quantity: 30 }, { itemId: "item_spicy_snack", quantity: 20 }, { itemId: "item_biscuit", quantity: 10 }]);
    const beforeWallet = economy.getWalletBalanceCents(); const beforeCost = stockValue(economy); const beforeLedger = JSON.stringify(economy.getLedgerEntries());
    const plan = planAutomaticRestock(economy, PRODUCTION_GAME_CONFIG, SHOP_ID, "reference");
    expect(plan.totalQuantity).toBe(60);
    expect(plan.lines.length).toBeGreaterThan(3);
    for (const shelfId of PRODUCTION_GAME_CONFIG.getShop(SHOP_ID).shelfContainerIds) {
      const used = PRODUCTION_GAME_CONFIG.getItems().reduce((sum, item) => sum + (economy.getInventoryRecord(shelfId, item.id)?.quantity ?? 0), 0);
      expect(used).toBe(0); // planner只读
      expect((plan.lines.filter((l) => l.toContainerId === shelfId).reduce((s, l) => s + l.quantity, 0))).toBeLessThanOrEqual(40);
    }
    const result = new ExecuteAutomaticRestock(economy, PRODUCTION_GAME_CONFIG).execute(plan, "auto-plan-1");
    expect(result).toMatchObject({ restockedQuantity: 60, restockedItemCount: 3, remainingWarehouseQuantity: 0, fullySuccessful: true, failures: [] });
    expect(result.pricing.every((x) => x.applied && x.mode === "reference")).toBe(true);
    expect(stockValue(economy)).toBe(beforeCost);
    expect(economy.getWalletBalanceCents()).toBe(beforeWallet);
    expect(JSON.stringify(economy.getLedgerEntries())).toBe(beforeLedger);
    expect(economy.getTotalInventoryQuantity()).toBe(60);
    for (const itemId of ["item_bottled_water", "item_spicy_snack", "item_biscuit"]) {
      const shelfQty = PRODUCTION_GAME_CONFIG.getShop(SHOP_ID).shelfContainerIds.reduce((sum, shelf) => sum + (economy.getInventoryRecord(shelf, itemId)?.quantity ?? 0), 0);
      expect(shelfQty).toBeGreaterThan(0);
    }
  });
  it("B33/B34/B35 参考价模式覆盖成功商品实际价、keep保留、已锁订单不变", () => {
    const economy = createEconomy(PRODUCTION_GAME_CONFIG);
    purchase(economy, "ref-buy", [{ itemId: "item_bottled_water", quantity: 10 }]);
    const plan = planAutomaticRestock(economy, PRODUCTION_GAME_CONFIG, SHOP_ID, "reference");
    new ExecuteAutomaticRestock(economy, PRODUCTION_GAME_CONFIG).execute(plan, "ref-auto");
    setPrice(economy, "item_bottled_water", 180);
    reserve(economy, "locked-auto", [{ itemId: "item_bottled_water", containerId: SNACK_SHELF, quantity: 2 }]);
    purchase(economy, "ref-buy-2", [{ itemId: "item_bottled_water", quantity: 2 }]);
    const refPlan = planAutomaticRestock(economy, PRODUCTION_GAME_CONFIG, SHOP_ID, "reference");
    const refResult = new ExecuteAutomaticRestock(economy, PRODUCTION_GAME_CONFIG).execute(refPlan, "ref-auto-2");
    expect(refResult.pricing.find((x) => x.itemId === "item_bottled_water")).toMatchObject({ applied: true, priceCents: 150 });
    expect(economy.getRetailPrice("item_bottled_water")).toBe(150);
    expect(economy.getOrder("locked-auto")?.lines[0]?.unitPriceCents).toBe(180);
    setPrice(economy, "item_bottled_water", 190);
    purchase(economy, "ref-buy-3", [{ itemId: "item_bottled_water", quantity: 2 }]);
    const keep = planAutomaticRestock(economy, PRODUCTION_GAME_CONFIG, SHOP_ID, "keep");
    const keepResult = new ExecuteAutomaticRestock(economy, PRODUCTION_GAME_CONFIG).execute(keep, "keep-auto");
    expect(keepResult.pricing).toEqual([expect.objectContaining({ mode: "keep", applied: false, priceCents: 190 })]);
    expect(economy.getRetailPrice("item_bottled_water")).toBe(190);
  });
  it("B36/B37 容量受限剩余留仓；重复同一计划不重复移动/定价/扣款", () => {
    const economy = createEconomy(PRODUCTION_GAME_CONFIG);
    purchase(economy, "cap-buy", [{ itemId: "item_bottled_water", quantity: 130 }]);
    const plan = planAutomaticRestock(economy, PRODUCTION_GAME_CONFIG, SHOP_ID);
    expect(plan.totalQuantity).toBe(120);
    const executor = new ExecuteAutomaticRestock(economy, PRODUCTION_GAME_CONFIG);
    const first = executor.execute(plan, "cap-auto");
    expect(first).toMatchObject({ restockedQuantity: 120, remainingWarehouseQuantity: 10, fullySuccessful: true });
    expect(economy.getInventoryRecord(WAREHOUSE_ID, "item_bottled_water")?.quantity).toBe(10);
    const snap = JSON.stringify(economy.exportSnapshot()); const wallet = economy.getWalletBalanceCents();
    const again = executor.execute(plan, "cap-auto");
    expect(again.restockedQuantity).toBe(0);
    expect(JSON.stringify(economy.exportSnapshot())).toBe(snap);
    expect(economy.getWalletBalanceCents()).toBe(wallet);
    expect(economy.getLedgerEntries().every((entry) => entry.type === "purchase")).toBe(true);
  });
});

it("只有十个空位时，缺货商品先分满十件，再考虑低库存商品", () => {
  const economy = createEconomy(PRODUCTION_GAME_CONFIG);
  const [empty, low, filler] = PRODUCTION_GAME_CONFIG.getItems().map(item => item.id);
  purchase(economy, "stock", [{itemId: empty!, quantity: 10}, {itemId: low!, quantity: 12}, {itemId: filler!, quantity: 109}]);
  const shelves = PRODUCTION_GAME_CONFIG.getShop(SHOP_ID).shelfContainerIds;
  shelves.forEach((id, i) => transfer(economy, "fill-" + i, filler!, WAREHOUSE_ID, id, i < 2 ? 40 : 29));
  transfer(economy, "low", low!, WAREHOUSE_ID, shelves[2]!, 1);
  const plan = planAutomaticRestock(economy, PRODUCTION_GAME_CONFIG, SHOP_ID);
  expect(plan.lines).toEqual([{itemId: empty, toContainerId: shelves[2], quantity: 10}]);
});

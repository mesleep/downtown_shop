import { describe, expect, it } from "vitest";
import { PayOperatingExpense } from "../../../assets/scripts/application/economy/PayOperatingExpense";
import { ShopEconomy } from "../../../assets/scripts/domain/shop/ShopEconomy";
import { PRODUCTION_GAME_CONFIG } from "../../fixtures/config/ProductionConfigFixture";
import { createEconomy, SHOP_ID } from "../../fixtures/economy/EconomyFixture";

const day0 = { dayIndex: 0, minuteOfDay: 600 }; const day1 = { dayIndex: 1, minuteOfDay: 600 };
describe("TASK-008A 经营费用事务：工资/房租经经济核心、净收益、幂等与快照", () => {
  it("工资与房租经统一事务扣钱包并写expense账本；日汇总扣经营费用得净收益；不重复扣款", () => {
    const economy = createEconomy(PRODUCTION_GAME_CONFIG);
    const pay = new PayOperatingExpense(economy);
    expect(pay.execute({ expenseId: "wage_d0_employee_young_clerk", shopId: SHOP_ID, category: "wage", amountCents: 8000 }, day0)).toMatchObject({ amountCents: 8000, idempotent: false });
    expect(economy.getWalletBalanceCents()).toBe(100000 - 8000);
    expect(economy.getLedgerEntries()).toEqual([expect.objectContaining({ type: "expense", cashDeltaCents: -8000, revenueCents: 0, costOfGoodsSoldCents: 0, operatingExpenseCents: 8000 })]);
    expect(pay.execute({ expenseId: "wage_d0_employee_young_clerk", shopId: SHOP_ID, category: "wage", amountCents: 8000 }, day0)).toMatchObject({ idempotent: true, amountCents: 8000 });
    expect(economy.getWalletBalanceCents()).toBe(92000);
    expect(economy.getLedgerEntries()).toHaveLength(1);
    expect(pay.execute({ expenseId: "rent_d1_shop_main", shopId: SHOP_ID, category: "rent", amountCents: 15000 }, day1)).toMatchObject({ idempotent: false });
    expect(economy.getWalletBalanceCents()).toBe(77000);
    expect(economy.getDailySummary(0)).toMatchObject({ purchaseSpendingCents: 0, salesRevenueCents: 0, operatingExpenseCents: 8000, grossProfitCents: 0, netProfitCents: -8000, netCashChangeCents: -8000 });
    expect(economy.getDailySummary(1)).toMatchObject({ operatingExpenseCents: 15000, netProfitCents: -15000, netCashChangeCents: -15000 });
    expect(() => pay.execute({ expenseId: "wage_d0_employee_young_clerk", shopId: SHOP_ID, category: "rent", amountCents: 8000 }, day0)).toThrow();
  });
  it("同ID不同参数冲突、余额不足整笔拒绝不写账本/交易；快照往返与非法expense账本拒绝", () => {
    const economy = createEconomy(PRODUCTION_GAME_CONFIG);
    const pay = new PayOperatingExpense(economy);
    pay.execute({ expenseId: "rent_d0", shopId: SHOP_ID, category: "rent", amountCents: 10000 }, day0);
    const before = JSON.stringify(economy.exportSnapshot()); const wallet = economy.getWalletBalanceCents();
    expect(() => pay.execute({ expenseId: "rent_d0", shopId: SHOP_ID, category: "rent", amountCents: 10001 }, day0)).toThrow();
    expect(() => pay.execute({ expenseId: "rent_d0", shopId: SHOP_ID, category: "wage", amountCents: 10000 }, day0)).toThrow();
    expect(() => pay.execute({ expenseId: "huge", shopId: SHOP_ID, category: "rent", amountCents: wallet + 1 }, day0)).toThrow();
    expect(() => pay.execute({ expenseId: "neg", shopId: SHOP_ID, category: "rent", amountCents: -1 }, day0)).toThrow();
    expect(JSON.stringify(economy.exportSnapshot())).toBe(before);
    const raw = JSON.parse(before);
    const restored = ShopEconomy.restore(JSON.parse(JSON.stringify(raw)), PRODUCTION_GAME_CONFIG);
    expect(JSON.stringify(restored.exportSnapshot())).toBe(before);
    expect(restored.getDailySummary(0)).toMatchObject({ operatingExpenseCents: 10000, netProfitCents: -10000 });
    const badCash = JSON.parse(JSON.stringify(raw)); badCash.ledger[0].cashDeltaCents = -9999; expect(() => ShopEconomy.restore(badCash, PRODUCTION_GAME_CONFIG)).toThrow();
    const badType = JSON.parse(JSON.stringify(raw)); badType.transactions[0].type = "purchase"; expect(() => ShopEconomy.restore(badType, PRODUCTION_GAME_CONFIG)).toThrow();
    const orphan = JSON.parse(JSON.stringify(raw)); orphan.transactions = []; expect(() => ShopEconomy.restore(orphan, PRODUCTION_GAME_CONFIG)).toThrow();
  });
});

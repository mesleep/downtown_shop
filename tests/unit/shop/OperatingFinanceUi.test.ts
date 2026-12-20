import { describe, expect, it } from "vitest";
import { PayOperatingExpense } from "../../../assets/scripts/application/economy/PayOperatingExpense";
import { OperatingFinance } from "../../../assets/scripts/application/finance/OperatingFinance";
import type { CheckoutService } from "../../../assets/scripts/application/shop/CheckoutService";
import { ShopUiController } from "../../../assets/scripts/presentation/shop/ShopUiController";
import { createTestSession, PRODUCTION_GAME_CONFIG } from "../../fixtures/config/ProductionConfigFixture";
import { createEconomy, SHOP_ID } from "../../fixtures/economy/EconomyFixture";

/** FIX-02 只测试账单页使用的两个操作：进入岗位 + 离开岗位。 */
function checkoutStub(): CheckoutService {
  return { enterStation: () => true, leaveStation: () => true } as unknown as CheckoutService;
}

function setup() {
  const config = PRODUCTION_GAME_CONFIG;
  const session = createTestSession();
  const economy = createEconomy(config);
  const finance = new OperatingFinance(economy, config.getFinanceRules(), 480);
  const ui = new ShopUiController(session, economy, config, checkoutStub(), finance);
  return { config, session, economy, finance, ui };
}

describe("TASK-008C FIX-02 经营报告账单页", () => {
  it("显示下一次工资/房租日期与金额；可提前补缴、支付后跳到下一次、重复支付不重复扣款", () => {
    const { session, economy, finance, ui } = setup();
    expect(ui.openCheckout()).toBe(true);
    expect(ui.getCheckoutReportTab()).toBe("checkout");
    expect(ui.getOperatingFinanceView()).toBeNull();
    expect(ui.setCheckoutReportTab("bills")).toBe(true);
    let view = ui.getOperatingFinanceView();
    expect(view).not.toBeNull();
    expect(view?.walletBalanceCents).toBe(100000);
    expect(view?.nextWage).toMatchObject({ kind: "wage", amountCents: 1000, dueAtMinute: 2580, dueLabel: "第 2 日 19:00", status: "upcoming" });
    expect(view?.nextRent).toMatchObject({ kind: "rent", amountCents: 1000, dueAtMinute: 2040, dueLabel: "第 2 日 10:00", status: "upcoming" });
    expect(view?.bills).toEqual([]);

    session.advanceGameMinutes(1560); // 480 -> 第2日 10:00
    finance.advanceTo(2040);
    view = ui.getOperatingFinanceView();
    expect(economy.getWalletBalanceCents()).toBe(99000); // 到期自动支付房租（新 TUNING ¥10/日）
    expect(view?.bills.find((bill) => bill.kind === "rent")).toMatchObject({ status: "paid", statusLabel: "已支付", canPay: false, paidAtLabel: "第 2 日 10:00" });
    expect(view?.bills.find((bill) => bill.kind === "wage")).toMatchObject({ status: "upcoming", statusLabel: "即将到期", canPay: true });
    expect(view?.nextWage).toMatchObject({ dueAtMinute: 2580, status: "upcoming" });
    expect(view?.nextRent).toMatchObject({ dueAtMinute: 3480, dueLabel: "第 3 日 10:00", status: "upcoming" });

    const wageBill = view!.bills.find((bill) => bill.kind === "wage")!;
    expect(ui.payOperatingBill(wageBill.billId)).toBe(true);
    expect(ui.getFeedback()).toMatchObject({ kind: "success" });
    expect(economy.getWalletBalanceCents()).toBe(98000);
    expect(economy.getLedgerEntries().filter((entry) => entry.type === "expense")).toHaveLength(2);
    view = ui.getOperatingFinanceView();
    expect(view?.totals).toMatchObject({ totalPaidCents: 2000, unpaidCents: 0, overdueCents: 0 });
    expect(view?.nextWage).toMatchObject({ dueAtMinute: 4020, dueLabel: "第 3 日 19:00", status: "upcoming" });
    expect(view?.nextRent).toMatchObject({ dueAtMinute: 3480, status: "upcoming" });

    const beforeRepeat = JSON.stringify(economy.exportSnapshot());
    expect(ui.payOperatingBill(wageBill.billId)).toBe(true);
    expect(ui.getFeedback()).toMatchObject({ kind: "info" });
    expect(JSON.stringify(economy.exportSnapshot())).toBe(beforeRepeat);
  });

  it("余额不足时到期保留待支付、宽限后显示逾期，手动补缴失败不改钱包/账本", () => {
    const { session, economy, finance, ui } = setup();
    new PayOperatingExpense(economy).execute({ expenseId: "ui-drain", shopId: SHOP_ID, category: "rent", amountCents: 99500 }, { dayIndex: 0, minuteOfDay: 500 });
    expect(economy.getWalletBalanceCents()).toBe(500);
    ui.openCheckout();
    ui.setCheckoutReportTab("bills");
    session.advanceGameMinutes(1560);
    finance.advanceTo(2040);
    let view = ui.getOperatingFinanceView();
    const rentBill = view?.bills.find((bill) => bill.kind === "rent")!;
    expect(rentBill).toMatchObject({ status: "pending", statusLabel: "待支付", canPay: true });
    expect(rentBill.graceUntilLabel).toBe("第 2 日 13:00");
    expect(view?.totals).toMatchObject({ unpaidCents: 2000, overdueCents: 0 });
    expect(view?.nextRent).toMatchObject({ status: "pending", statusLabel: "待支付", dueAtMinute: 2040 });
    const before = JSON.stringify(economy.exportSnapshot());
    expect(ui.payOperatingBill(rentBill.billId)).toBe(false);
    expect(ui.getFeedback()?.kind).toBe("error");
    expect(ui.getFeedback()?.message).toContain("余额不足");
    expect(JSON.stringify(economy.exportSnapshot())).toBe(before);

    session.advanceGameMinutes(181); // -> 第2日 13:01，超过 180 分钟宽限
    finance.advanceTo(2221);
    view = ui.getOperatingFinanceView();
    expect(view?.bills.find((bill) => bill.kind === "rent")).toMatchObject({ status: "overdue", statusLabel: "已逾期", canPay: true });
    expect(view?.totals).toMatchObject({ unpaidCents: 2000, overdueCents: 1000 });
    expect(view?.nextRent).toMatchObject({ status: "overdue", statusLabel: "已逾期" });
    expect(ui.payOperatingBill(rentBill.billId)).toBe(false);
    expect(JSON.stringify(economy.exportSnapshot())).toBe(before);
    expect(economy.getWalletBalanceCents()).toBe(500);
  });
});

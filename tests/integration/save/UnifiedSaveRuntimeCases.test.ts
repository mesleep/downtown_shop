import { describe, expect, it } from "vitest";
import { GameRuntime } from "../../../assets/scripts/bootstrap/GameRuntime";
import { validateGameSaveSnapshot } from "../../../assets/scripts/application/save/GameSaveSnapshotValidator";
import { PRODUCTION_GAME_CONFIG } from "../../fixtures/config/ProductionConfigFixture";
import {
  advanceSaveRuntimeBy,
  advanceSaveRuntimeTo,
  currentAbsMinute,
  runSaveRuntimeUntil,
  SAVE_UI_SEQUENCES,
  stockShopForSales,
} from "../../fixtures/save/SaveRuntimeFixture";
import { DAILY_SHELF, transfer, WAREHOUSE_ID, WATER } from "../../fixtures/economy/EconomyFixture";

const SAVED_AT = "2026-12-20T14:00:00.000Z";

describe("TASK-012A unified save: finance and employee restock continuity", () => {
  it("keeps paid/unpaid finance bills and never charges a restored paid bill twice", () => {
    const runtime = GameRuntime.createNewFromConfig(PRODUCTION_GAME_CONFIG);
    stockShopForSales(runtime);
    const paidAtMinute = runSaveRuntimeUntil(
      runtime,
      (candidate) => candidate.operatingFinance.getBills().some((bill) => bill.status === "paid"),
      1700,
      "an automatically paid finance bill",
    );
    const before = runtime.exportSaveSnapshot({ savedAt: SAVED_AT, saveId: "save-finance-1", uiSequences: SAVE_UI_SEQUENCES });
    const paidBills = before.finance.bills.filter((bill) => bill.status === "paid");
    const unpaidBills = before.finance.bills.filter((bill) => bill.status !== "paid");
    expect(paidBills.length).toBeGreaterThanOrEqual(1);
    // Day-1 rent is due at 06:00 (minute 2040); wage is due at 19:00 (minute 2580), so both paid and unpaid exist here.
    expect(unpaidBills.length).toBeGreaterThanOrEqual(1);
    expect(paidAtMinute).toBeGreaterThanOrEqual(2040);
    expect(before.economy.transactions.filter((transaction) => transaction.type === "expense")).toHaveLength(paidBills.length);
    expect(before.economy.ledger.filter((entry) => entry.type === "expense")).toHaveLength(paidBills.length);
    const walletBefore = before.economy.walletBalanceCents;
    const totalsBefore = runtime.operatingFinance.getTotals();
    expect(totalsBefore.totalPaidCents).toBe(paidBills.reduce((sum, bill) => sum + bill.amountCents, 0));

    const restored = GameRuntime.restoreFromSave(JSON.parse(JSON.stringify(before)), PRODUCTION_GAME_CONFIG);
    expect(restored.operatingFinance.exportSnapshot()).toEqual(before.finance);
    expect(restored.operatingFinance.getBills()).toEqual(runtime.operatingFinance.getBills());
    expect(restored.operatingFinance.getTotals()).toEqual(totalsBefore);
    expect(restored.operatingFinance.getLastError()).toBeNull();
    expect(restored.economy.getWalletBalanceCents()).toBe(walletBefore);
    expect(restored.economy.getLedgerEntries()).toEqual(runtime.economy.getLedgerEntries());
    expect(restored.economy.getOrders()).toEqual(runtime.economy.getOrders());

    // Manually paying an already-paid bill is idempotent and must not add an expense.
    const paidBill = paidBills[0]!;
    expect(restored.operatingFinance.payBill(paidBill.billId, currentAbsMinute(restored))).toBe(true);
    expect(restored.economy.getLedgerEntries().filter((entry) => entry.type === "expense")).toHaveLength(paidBills.length);

    // Advance while no new bill is due: restored bills are not recreated/repaid.
    advanceSaveRuntimeBy(restored, 20);
    const expensesAfter = restored.economy.getLedgerEntries().filter((entry) => entry.type === "expense");
    expect(expensesAfter).toHaveLength(paidBills.length);
    expect(restored.operatingFinance.getBills().filter((bill) => bill.status === "paid").map((bill) => bill.billId)).toEqual(paidBills.map((bill) => bill.billId));
    expect(restored.operatingFinance.getBills().find((bill) => bill.billId === paidBill.billId)?.paidAtMinute).toBe(paidBill.paidAtMinute);
    expect(restored.economy.exportSnapshot().transactions.filter((transaction) => transaction.type === "expense")).toHaveLength(paidBills.length);
    expect(() => validateGameSaveSnapshot(JSON.parse(JSON.stringify(restored.exportSaveSnapshot({
      savedAt: "2026-12-20T14:10:00.000Z", saveId: "save-finance-2", uiSequences: SAVE_UI_SEQUENCES,
    }))), PRODUCTION_GAME_CONFIG)).not.toThrow();
  });

  it("persists the employee restock sequence so a restored restock uses the next transaction ID, not a colliding one", () => {
    const runtime = GameRuntime.createNewFromConfig(PRODUCTION_GAME_CONFIG);
    stockShopForSales(runtime, 4, { warehouseEach: 16 });
    const employee = runtime.config.getEmployees()[0]!;
    expect(runtime.employeeAutomation.assignTask("restock")).toBe(true);
    expect(runtime.checkoutService.getOperatorId()).toBeNull();
    const restockMinute = runSaveRuntimeUntil(
      runtime,
      (candidate) => candidate.employeeAutomation.getLastRestockResult() !== null,
      60,
      "the first employee restock",
    );
    expect(runtime.employeeAutomation.exportSnapshot()).toMatchObject({ task: "restock", onDuty: true, nextRestockSequence: 2, lastRestockMinute: restockMinute });
    expect(runtime.employeeAutomation.getLastRestockResult()?.fullySuccessful).toBe(true);
    const before = runtime.exportSaveSnapshot({ savedAt: SAVED_AT, saveId: "save-restock-1", uiSequences: SAVE_UI_SEQUENCES });
    const restockPrefix = `transfer:employee_${employee.id}_`;
    const employeeTxBefore = before.economy.transactions
      .filter((transaction) => transaction.type === "transfer" && transaction.transactionId.startsWith(restockPrefix))
      .map((transaction) => transaction.transactionId);
    expect(employeeTxBefore.length).toBeGreaterThan(0);
    expect(employeeTxBefore.every((id) => id.startsWith(`${restockPrefix}1:transfer:`))).toBe(true);
    expect(before.employee!.nextRestockSequence).toBe(2);

    const restored = GameRuntime.restoreFromSave(JSON.parse(JSON.stringify(before)), PRODUCTION_GAME_CONFIG);
    expect(restored.employeeAutomation.exportSnapshot()).toEqual(before.employee);
    expect(restored.employeeAutomation.getTask()).toBe("restock");
    expect(restored.employeeAutomation.isOnDuty()).toBe(true);
    expect(restored.employeeAutomation.getPresentationState()).toEqual({ task: "restock", onDuty: true, stationedAtCheckout: false });
    expect(restored.checkoutService.getOperatorId()).toBeNull();
    // Presentation-only last-restock feedback is not persisted; the saved minute/sequence are.
    expect(restored.employeeAutomation.getLastRestockResult()).toBeNull();
    expect(restored.employeeAutomation.exportSnapshot().nextRestockSequence).toBe(2);

    // Free shelf space and move stock back to the warehouse so the next 15-minute interval really restocks.
    const shelfWaterBefore = restored.economy.getInventoryRecord(DAILY_SHELF, WATER)?.quantity ?? 0;
    expect(shelfWaterBefore).toBeGreaterThan(1);
    const returnQuantity = Math.min(20, shelfWaterBefore);
    transfer(restored.economy, "save_fixture_return_water", WATER, DAILY_SHELF, WAREHOUSE_ID, returnQuantity);
    advanceSaveRuntimeTo(restored, restockMinute + 15);
    const employeeAfter = restored.employeeAutomation.exportSnapshot();
    expect(employeeAfter.nextRestockSequence).toBe(3);
    expect(employeeAfter.lastRestockMinute).toBe(restockMinute + 15);
    expect(restored.employeeAutomation.getLastRestockResult()).toMatchObject({
      planId: `employee_${employee.id}_2`, fullySuccessful: true,
    });
    const after = restored.exportSaveSnapshot({ savedAt: "2026-12-20T14:15:00.000Z", saveId: "save-restock-2", uiSequences: SAVE_UI_SEQUENCES });
    const employeeTxAfter = after.economy.transactions
      .filter((transaction) => transaction.type === "transfer" && transaction.transactionId.startsWith(restockPrefix))
      .map((transaction) => transaction.transactionId);
    expect(employeeTxAfter.some((id) => id.startsWith(`${restockPrefix}2:transfer:`))).toBe(true);
    expect(employeeTxAfter.filter((id) => id.startsWith(`${restockPrefix}1:transfer:`))).toEqual(employeeTxBefore);
    expect(new Set(employeeTxAfter).size).toBe(employeeTxAfter.length);
    expect(() => validateGameSaveSnapshot(JSON.parse(JSON.stringify(after)), PRODUCTION_GAME_CONFIG)).not.toThrow();
  });
});

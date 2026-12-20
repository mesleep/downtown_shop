import { describe, expect, it } from "vitest";
import { GameRuntime } from "../../../assets/scripts/bootstrap/GameRuntime";
import { validateGameSaveSnapshot } from "../../../assets/scripts/application/save/GameSaveSnapshotValidator";
import { PRODUCTION_GAME_CONFIG } from "../../fixtures/config/ProductionConfigFixture";
import {
  advanceSaveRuntimeBy,
  advanceSaveRuntimeOneMinute,
  currentAbsMinute,
  runUntilEmployeeCheckout,
  SAVE_UI_SEQUENCES,
  stockShopForSales,
} from "../../fixtures/save/SaveRuntimeFixture";

const SAVED_AT = "2026-12-20T13:00:00.000Z";
const SAVE_ID = "save-active-employee-checkout";

describe("TASK-012A unified save: active employee checkout", () => {
  it("restores an in-progress employee service verbatim and settles it exactly once without cancel/duplicate", () => {
    const runtime = GameRuntime.createNewFromConfig(PRODUCTION_GAME_CONFIG);
    stockShopForSales(runtime);
    const employee = runtime.config.getEmployees()[0]!;
    const startedMinute = runUntilEmployeeCheckout(runtime);
    const activeBefore = runtime.checkoutService.getActive()!;
    const before = runtime.exportSaveSnapshot({ savedAt: SAVED_AT, saveId: SAVE_ID, uiSequences: SAVE_UI_SEQUENCES });

    expect(activeBefore.customerId).toMatch(/^customer_\d{6}$/);
    expect(before.session.clock.time.dayIndex * 1440 + before.session.clock.time.minuteOfDay).toBe(startedMinute);
    expect(activeBefore.startedAtMinute).toBe(startedMinute);
    expect(activeBefore.completesAtMinute).toBe(startedMinute + 12); // basic checkout is cash; scan equipment isn't unlocked
    expect(before.checkout.occupiedBy).toBe(employee.id);
    expect(before.checkout.active).toEqual(activeBefore);
    expect(before.checkout.completedCount).toBe(0);
    expect(before.checkout.lastResult).toBeNull();
    expect(before.customerSimulation.queue.entries[0]).toMatchObject({ customerId: activeBefore.customerId, arrival: "arrived" });
    expect(before.economy.orders.filter((order) => order.status === "serving").map((order) => order.orderId)).toEqual([activeBefore.orderId]);
    expect(before.economy.orders.filter((order) => order.status === "completed")).toHaveLength(0);
    expect(before.economy.ledger.filter((entry) => entry.type === "sale")).toHaveLength(0);
    expect(before.employee).toMatchObject({ task: "cashier", onDuty: true, nextRestockSequence: 1 });

    // Validate the pasted JSON and restore; neither RestoringCustomerReservationGateway mapping nor
    // EmployeeAutomation.syncStation may cancel/recreate the active service.
    const pasted = JSON.parse(JSON.stringify(before)) as unknown;
    expect(() => validateGameSaveSnapshot(pasted, PRODUCTION_GAME_CONFIG)).not.toThrow();
    const restored = GameRuntime.restoreFromSave(pasted, PRODUCTION_GAME_CONFIG);
    const walletBefore = before.economy.walletBalanceCents;
    const ledgerCountBefore = before.economy.ledger.length;
    const reservedBefore = before.economy.containers.flatMap((container) => container.records)
      .filter((record) => record.reservedQuantity > 0)
      .map((record) => `${record.containerId}:${record.itemId}:${record.reservedQuantity}`);

    expect(restored.checkoutService.getActive()).toEqual(activeBefore);
    expect(restored.checkoutService.isOccupied()).toBe(true);
    expect(restored.checkoutService.getOperatorId()).toBe(employee.id);
    expect(restored.employeeAutomation.getTask()).toBe("cashier");
    expect(restored.employeeAutomation.isOnDuty()).toBe(true);
    expect(restored.employeeAutomation.getPresentationState()).toEqual({ task: "cashier", onDuty: true, stationedAtCheckout: true });
    expect(restored.employeeAutomation.exportSnapshot()).toEqual(before.employee);
    expect(restored.economy.getOrder(activeBefore.orderId)?.status).toBe("serving");
    expect(restored.economy.getLedgerEntries()).toHaveLength(ledgerCountBefore);
    expect(restored.economy.getWalletBalanceCents()).toBe(walletBefore);
    expect(restored.economy.getOrders()).toEqual(runtime.economy.getOrders());
    expect(restored.customerSimulation.getQueueEntries()[0]?.customerId).toBe(activeBefore.customerId);
    const reservedAfter = restored.economy.exportSnapshot().containers.flatMap((container) => container.records)
      .filter((record) => record.reservedQuantity > 0)
      .map((record) => `${record.containerId}:${record.itemId}:${record.reservedQuantity}`);
    expect(reservedAfter).toEqual(reservedBefore);

    // Advance to just before completesAt: the same active service must remain intact, no early sale.
    while (currentAbsMinute(restored) < activeBefore.completesAtMinute - 1) {
      advanceSaveRuntimeOneMinute(restored);
      expect(restored.checkoutService.getActive()?.orderId).toBe(activeBefore.orderId);
      expect(restored.checkoutService.getLastResult()).toBeNull();
      expect(restored.economy.getLedgerEntries().filter((entry) => entry.type === "sale")).toHaveLength(0);
    }
    expect(restored.checkoutService.getView().progressBps).toBeGreaterThanOrEqual(0);

    // At completesAt the restored active order settles exactly once at the original minute.
    advanceSaveRuntimeOneMinute(restored);
    expect(currentAbsMinute(restored)).toBe(activeBefore.completesAtMinute);
    const result = restored.checkoutService.getLastResult();
    expect(result).toMatchObject({
      orderId: activeBefore.orderId, customerId: activeBefore.customerId, paymentMethod: activeBefore.paymentMethod,
      revenueCents: activeBefore.totalCents, completedAtMinute: activeBefore.completesAtMinute, firstSale: true,
    });
    expect(restored.economy.getOrder(activeBefore.orderId)?.status).toBe("completed");
    const salesAfter = restored.economy.getLedgerEntries().filter((entry) => entry.type === "sale");
    expect(salesAfter).toHaveLength(1);
    expect(salesAfter[0]!.transactionId).toBe(`sale:${activeBefore.orderId}`);
    expect(salesAfter[0]!.revenueCents).toBe(activeBefore.totalCents);
    expect(restored.economy.getWalletBalanceCents()).toBe(walletBefore + activeBefore.totalCents);
    expect(restored.checkoutService.getView().completedCount).toBe(1);
    expect(restored.customerSimulation.getOperatingStatistics().served).toBe(1);
    // The served customer is leaving with orderId cleared.
    expect(restored.customerSimulation.getActiveCustomers().filter((customer) => customer.orderId === activeBefore.orderId)).toHaveLength(0);

    // Further ticks must not replay the same order/sale/ledger row.
    advanceSaveRuntimeBy(restored, 3);
    expect(restored.economy.getLedgerEntries().filter((entry) => entry.transactionId === `sale:${activeBefore.orderId}`)).toHaveLength(1);
    const after = restored.exportSaveSnapshot({ savedAt: "2026-12-20T13:05:00.000Z", saveId: "save-active-after", uiSequences: SAVE_UI_SEQUENCES });
    expect(after.economy.transactions.filter((transaction) => transaction.transactionId === `sale:${activeBefore.orderId}`)).toHaveLength(1);
    expect(after.economy.orders.filter((order) => order.orderId === activeBefore.orderId)).toHaveLength(1);
    expect(() => validateGameSaveSnapshot(JSON.parse(JSON.stringify(after)), PRODUCTION_GAME_CONFIG)).not.toThrow();
  });
});

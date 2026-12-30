import { describe, expect, it } from "vitest";
import { GameRuntime } from "../../../assets/scripts/bootstrap/GameRuntime";
import { validateGameSaveSnapshot } from "../../../assets/scripts/application/save/GameSaveSnapshotValidator";
import { PRODUCTION_GAME_CONFIG } from "../../fixtures/config/ProductionConfigFixture";
import {
  advanceSaveRuntimeBy,
  currentAbsMinute,
  runSaveRuntimeUntil,
  runUntilEmployeeCheckout,
  runUntilFirstCompletedSale,
  SAVE_UI_SEQUENCES,
  stockShopForSales,
} from "../../fixtures/save/SaveRuntimeFixture";

const SAVED_AT = "2026-12-20T12:34:56.789Z";
const SAVE_ID = "save-roundtrip-001";

function captureRuntime(runtime: GameRuntime): ReturnType<GameRuntime["exportSaveSnapshot"]> {
  return runtime.exportSaveSnapshot({ savedAt: SAVED_AT, saveId: SAVE_ID, uiSequences: SAVE_UI_SEQUENCES });
}

describe("TASK-012A unified save: full runtime round-trip", () => {
  it("captures and restores progressed customers/reservations/sales/consultation/location without losing or duplicating state", () => {
    const runtime = GameRuntime.createNewFromConfig(PRODUCTION_GAME_CONFIG);
    stockShopForSales(runtime);
    // Move the player so restored location and facing are demonstrably not just the initial spawn.
    runtime.navigation.movePlayer({ x: 1, y: 0 }, 0.5);
    const movedLocation = runtime.navigation.getLocationSnapshot();
    expect(movedLocation.facing).toBe("right");

    const firstSaleMinute = runUntilFirstCompletedSale(runtime);
    expect(firstSaleMinute).toBeGreaterThan(480);
    const activeMinute = runUntilEmployeeCheckout(runtime);
    expect(activeMinute).toBeGreaterThanOrEqual(firstSaleMinute);
    // Require at least one consultation request too, so that section is non-trivial.
    runSaveRuntimeUntil(runtime, (candidate) => candidate.consultationService.getRequests().length > 0, 60, "a consultation request");
    const before = captureRuntime(runtime);
    expect(before.session.clock.time.dayIndex * 1440 + before.session.clock.time.minuteOfDay).toBe(currentAbsMinute(runtime));
    expect(before.customerSimulation.active.length).toBeGreaterThan(0);
    expect(before.consultation.requests.length).toBeGreaterThan(0);
    expect(before.checkout.active).not.toBeNull();
    expect(before.checkout.occupiedBy).toBe(PRODUCTION_GAME_CONFIG.getEmployees()[0]!.id);
    expect(before.employee!.nextRestockSequence).toBe(1);
    expect(before.uiSequences).toEqual(SAVE_UI_SEQUENCES);
    expect(before.economy.ledger.filter((entry) => entry.type === "sale").length).toBe(1);

    // The snapshot is pure JSON: JSON round-trip and strict validation accept it, including
    // canonical section round-trip against throwaway restored services.
    const pasted = JSON.parse(JSON.stringify(before)) as unknown;
    const validated = validateGameSaveSnapshot(pasted, PRODUCTION_GAME_CONFIG);
    expect(validated.configFingerprint).toBe(before.configFingerprint);
    expect(validated).toEqual(before);

    const restored = GameRuntime.restoreFromSave(JSON.parse(JSON.stringify(before)), PRODUCTION_GAME_CONFIG);
    expect(restored).not.toBe(runtime);
    expect(GameRuntime.peek()).toBe(restored);
    expect(restored.getRestoredUiSequences()).toEqual(SAVE_UI_SEQUENCES);
    expect(restored.session.isPaused()).toBe(false);
    expect(restored.session.getPauseCount()).toBe(0);
    expect(restored.isManualPauseActive()).toBe(false);

    // Every serialized section equals the saved snapshot exactly.
    expect(captureRuntime(restored)).toEqual(before);
    expect(restored.navigation.getLocationSnapshot()).toEqual(movedLocation);
    expect(restored.navigation.getLocationSnapshot().facing).toBe("right");
    expect(restored.economy.getWalletBalanceCents()).toBe(runtime.economy.getWalletBalanceCents());
    expect(restored.economy.getInventoryValueCents()).toBe(runtime.economy.getInventoryValueCents());
    expect(restored.economy.getLedgerEntries()).toEqual(runtime.economy.getLedgerEntries());
    expect(restored.economy.getOrders()).toEqual(runtime.economy.getOrders());
    expect(restored.customerSimulation.getActiveCustomers()).toEqual(runtime.customerSimulation.getActiveCustomers());
    expect(restored.customerSimulation.getQueueEntries()).toEqual(runtime.customerSimulation.getQueueEntries());
    expect(restored.consultationService.getRequests()).toEqual(runtime.consultationService.getRequests());
    expect(restored.employeeAutomation.getPresentationState()).toEqual(runtime.employeeAutomation.getPresentationState());
    expect(restored.checkoutService.getLastResult()).toEqual(runtime.checkoutService.getLastResult());
    expect(restored.checkoutService.getActive()).toEqual(runtime.checkoutService.getActive());
    expect(restored.session.getSnapshot().random).toEqual(runtime.session.getSnapshot().random);
    expect(restored.session.getTime()).toEqual(runtime.session.getTime());
    // A restored mid-service employee checkout continues to be the same serving order.
    const restoredActive = restored.checkoutService.getActive()!;
    expect(restored.economy.getOrder(restoredActive.orderId)?.status).toBe("serving");
    expect(restored.economy.getOrder(restoredActive.orderId)?.customerId).toBe(restoredActive.customerId);

    // Deterministic continuation: advancing both the saved-in-memory original and the restored
    // runtime by the same minutes yields byte-equivalent pure snapshots (RNG, queue, finance...).
    const continuationSavedAt = "2026-12-20T12:40:00.000Z";
    advanceSaveRuntimeBy(runtime, 25);
    advanceSaveRuntimeBy(restored, 25);
    const originalNext = runtime.exportSaveSnapshot({ savedAt: continuationSavedAt, saveId: "continuation", uiSequences: SAVE_UI_SEQUENCES });
    const restoredNext = restored.exportSaveSnapshot({ savedAt: continuationSavedAt, saveId: "continuation", uiSequences: SAVE_UI_SEQUENCES });
    expect(restoredNext).toEqual(originalNext);
    expect(restoredNext.session.clock.time).not.toEqual(before.session.clock.time);
  });
});

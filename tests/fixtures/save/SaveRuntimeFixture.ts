import type { GameRuntime } from "../../../assets/scripts/bootstrap/GameRuntime";
import type { UiSequencesSnapshot } from "../../../assets/scripts/application/save/GameSaveSnapshot";
import { DAILY_SHELF, purchase, SNACK_SHELF, STATIONERY_SHELF, transfer, WAREHOUSE_ID } from "../economy/EconomyFixture";

/** Matches stockShopForSales(): one UI purchase request plus one UI transfer per item (10 items). */
export const SAVE_UI_SEQUENCES: UiSequencesSnapshot = {
  purchaseRequestSequence: 1,
  autoRestockSequence: 0,
  transferSequence: 10,
  trialOrderSequence: 0,
};

/** For runtimes where no ShopUiController action has issued any ID yet. */
export const EMPTY_UI_SEQUENCES: UiSequencesSnapshot = {
  purchaseRequestSequence: 0,
  autoRestockSequence: 0,
  transferSequence: 0,
  trialOrderSequence: 0,
};

export function currentAbsMinute(runtime: GameRuntime): number {
  const time = runtime.session.getTime();
  return time.dayIndex * 1440 + time.minuteOfDay;
}

/**
 * Mirrors GameBootstrap.update's per-minute driver order:
 * session clock -> world events -> weather -> event weather influences -> customers -> consultation -> employee -> checkout -> finance.
 */
export function advanceSaveRuntimeOneMinute(runtime: GameRuntime): void {
  runtime.session.advanceGameMinutes(1);
  const absMinute = currentAbsMinute(runtime);
  runtime.worldEvents.advanceTo(absMinute);
  runtime.weather.advanceTo(absMinute);
  runtime.syncEventWeatherInfluences();
  runtime.customerSimulation.advanceTo(absMinute);
  runtime.consultationService.advanceTo(absMinute);
  if(runtime.employeeRoster)runtime.employeeRoster.advanceTo(absMinute);else runtime.employeeAutomation.advanceTo(absMinute);
  runtime.checkoutService.advanceTo(absMinute);
  runtime.operatingFinance.advanceTo(absMinute);
}

export function advanceSaveRuntimeBy(runtime: GameRuntime, minutes: number): void {
  for (let index = 0; index < minutes; index += 1) advanceSaveRuntimeOneMinute(runtime);
}

export function advanceSaveRuntimeTo(runtime: GameRuntime, targetAbsMinute: number): void {
  const current = currentAbsMinute(runtime);
  if (targetAbsMinute < current) throw new Error(`Cannot rewind runtime from ${current} to ${targetAbsMinute}.`);
  advanceSaveRuntimeBy(runtime, targetAbsMinute - current);
}

export function runSaveRuntimeUntil(
  runtime: GameRuntime,
  predicate: (runtime: GameRuntime) => boolean,
  maxMinutes = 900,
  label = "condition",
): number {
  for (let step = 0; step <= maxMinutes; step += 1) {
    if (predicate(runtime)) return currentAbsMinute(runtime);
    if (step === maxMinutes) break;
    advanceSaveRuntimeOneMinute(runtime);
  }
  throw new Error(`Runtime condition not reached within ${maxMinutes} minutes: ${label}`);
}

function shelfForCategory(categoryId: string): string {
  if (categoryId === "category_snacks") return SNACK_SHELF;
  if (categoryId === "category_stationery") return STATIONERY_SHELF;
  return DAILY_SHELF;
}

/**
 * Real producer actions: one UI-style purchase of every item and one UI-style shelf transfer
 * per item at the current session minute. Leaves `perItem` of every item on its shelf
 * (snacks shelf holds 4 items, stationery 3, daily 3: perItem <= 10 fits the 40 capacity)
 * and optionally `warehouseEach` extra units in the warehouse for employee restock tests.
 * UI sequence counters therefore become SAVE_UI_SEQUENCES.
 */
export function stockShopForSales(
  runtime: GameRuntime,
  perItem = 10,
  options: { readonly warehouseEach?: number } = {},
): { readonly purchaseId: string; readonly transferCount: number } {
  const config = runtime.config;
  const time = runtime.session.getTime();
  const items = config.getItems();
  const purchaseId = "ui_purchase_1";
  const boughtEach = perItem + (options.warehouseEach ?? 0);
  purchase(runtime.economy, purchaseId, items.map((item) => ({ itemId: item.id, quantity: boughtEach })), time);
  let transferCount = 0;
  for (const item of items) {
    const categoryId = config.getItem(item.id).categoryId;
    transferCount += 1;
    transfer(runtime.economy, `ui_transfer_${transferCount}`, item.id, WAREHOUSE_ID, shelfForCategory(categoryId), perItem);
  }
  return { purchaseId, transferCount };
}

export function runUntilEmployeeCheckout(runtime: GameRuntime, maxMinutes = 600): number {
  const employeeId = runtime.config.getEmployees()[0]!.id;
  return runSaveRuntimeUntil(
    runtime,
    (candidate) => candidate.checkoutService.getActive() !== null && candidate.checkoutService.getOperatorId() === employeeId,
    maxMinutes,
    "an active employee checkout",
  );
}

export function runUntilFirstCompletedSale(runtime: GameRuntime, maxMinutes = 600): number {
  return runSaveRuntimeUntil(runtime, (candidate) => candidate.checkoutService.getLastResult() !== null, maxMinutes, "a completed checkout sale");
}

import { describe, expect, it } from "vitest";
import { GameRuntime } from "../../../assets/scripts/bootstrap/GameRuntime";
import {
  computeConfigFingerprint,
  fnv1a64Hex,
} from "../../../assets/scripts/application/save/ConfigFingerprint";
import {
  GameSaveValidationError,
  validateGameSaveSnapshot,
} from "../../../assets/scripts/application/save/GameSaveSnapshotValidator";
import type { GameSaveSnapshot } from "../../../assets/scripts/application/save/GameSaveSnapshot";
import { buildGameConfigRegistry } from "../../../assets/scripts/domain/config/ConfigValidator";
import type { GameConfigRegistry } from "../../../assets/scripts/domain/config/ConfigRegistry";
import { readProductionConfigRaw, PRODUCTION_GAME_CONFIG } from "../../fixtures/config/ProductionConfigFixture";
import {
  currentAbsMinute,
  EMPTY_UI_SEQUENCES,
  runSaveRuntimeUntil,
  runUntilEmployeeCheckout,
  SAVE_UI_SEQUENCES,
  stockShopForSales,
} from "../../fixtures/save/SaveRuntimeFixture";

const SAVED_AT = "2026-12-20T15:00:00.000Z";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function buildConfigWith(mutate: (manifest: Record<string, unknown>, collections: Map<string, Record<string, unknown>>) => void): GameConfigRegistry {
  const raw = readProductionConfigRaw();
  const manifest = clone(raw.manifest) as Record<string, unknown>;
  const collections = new Map<string, Record<string, unknown>>(
    [...raw.collections].map(([name, value]) => [name, clone(value) as Record<string, unknown>]),
  );
  mutate(manifest, collections);
  return buildGameConfigRegistry(manifest, collections);
}

function freshSnapshot(): GameSaveSnapshot {
  const runtime = GameRuntime.createNewFromConfig(PRODUCTION_GAME_CONFIG);
  return runtime.exportSaveSnapshot({ savedAt: SAVED_AT, saveId: "validator-fresh", uiSequences: EMPTY_UI_SEQUENCES });
}

function activeCheckoutSnapshot(): { readonly runtime: GameRuntime; readonly snapshot: GameSaveSnapshot } {
  const runtime = GameRuntime.createNewFromConfig(PRODUCTION_GAME_CONFIG);
  stockShopForSales(runtime);
  runUntilEmployeeCheckout(runtime);
  return { runtime, snapshot: runtime.exportSaveSnapshot({ savedAt: SAVED_AT, saveId: "validator-active", uiSequences: SAVE_UI_SEQUENCES }) };
}

function expectValidationError(action: () => unknown, code: string, pattern?: RegExp): void {
  let thrown: unknown;
  try {
    action();
  } catch (error: unknown) {
    thrown = error;
  }
  expect(thrown, `expected ${code}`).toBeInstanceOf(GameSaveValidationError);
  expect((thrown as GameSaveValidationError).code).toBe(code);
  if (pattern !== undefined) expect((thrown as GameSaveValidationError).message).toMatch(pattern);
}

describe("TASK-012A unified save validator", () => {
  it("accepts a valid snapshot and computes a deterministic fingerprint covering items, manifest and consultation fields", () => {
    const valid = freshSnapshot();
    expect(validateGameSaveSnapshot(clone(valid), PRODUCTION_GAME_CONFIG)).toEqual(valid);
    expect(fnv1a64Hex("")).toBe("cbf29ce484222325");
    expect(fnv1a64Hex("小城有间店")).toBe(fnv1a64Hex("小城有间店"));
    const fingerprint = computeConfigFingerprint(PRODUCTION_GAME_CONFIG);
    expect(fingerprint).toMatch(/^fnv1a64:[0-9a-f]{16}$/);
    expect(computeConfigFingerprint(PRODUCTION_GAME_CONFIG)).toBe(fingerprint);
    expect(valid.configFingerprint).toBe(fingerprint);

    const changedItem = buildConfigWith((_manifest, collections) => {
      const items = collections.get("items") as { items: Array<Record<string, unknown>> };
      (items.items[0] as Record<string, unknown>).basePurchasePriceCents = Number(items.items[0]!.basePurchasePriceCents) + 1;
    });
    const changedConsultation = buildConfigWith((_manifest, collections) => {
      const spawn = collections.get("customer_spawn_rules") as Record<string, unknown>;
      spawn.consultationPatienceMinutes = Number(spawn.consultationPatienceMinutes) + 1;
    });
    const changedContent = buildConfigWith((manifest) => { manifest.contentVersion = "9.9.9-test"; });
    expect(computeConfigFingerprint(changedItem)).not.toBe(fingerprint);
    expect(computeConfigFingerprint(changedConsultation)).not.toBe(fingerprint);
    expect(computeConfigFingerprint(changedContent)).not.toBe(fingerprint);
    expect(() => validateGameSaveSnapshot(clone(valid), changedConsultation)).toThrowError(/SAVE_CONFIG_FINGERPRINT_MISMATCH/);
  });

  it("rejects root/schema/content/fingerprint/timestamp problems with readable codes and never treats Alpha data as v1", () => {
    const valid = freshSnapshot();
    expectValidationError(() => validateGameSaveSnapshot(null, PRODUCTION_GAME_CONFIG), "INVALID_SAVE_ROOT");
    expectValidationError(() => validateGameSaveSnapshot([], PRODUCTION_GAME_CONFIG), "INVALID_SAVE_ROOT");
    expectValidationError(() => validateGameSaveSnapshot({ ...clone(valid), schemaVersion: 7 }, PRODUCTION_GAME_CONFIG), "UNSUPPORTED_SAVE_SCHEMA_VERSION", /schemaVersion 7/);
    const alpha = clone(valid) as unknown as Record<string, unknown>;
    delete alpha.schemaVersion;
    alpha.state = {};
    alpha.rngState = { algorithm: "xorshift32-v1", state: 1 };
    expectValidationError(() => validateGameSaveSnapshot(alpha, PRODUCTION_GAME_CONFIG), "UNSUPPORTED_SAVE_SCHEMA_VERSION", /legacy Alpha/);
    expectValidationError(() => validateGameSaveSnapshot({ ...clone(valid), surprise: true }, PRODUCTION_GAME_CONFIG), "INVALID_SAVE_ROOT", /Unknown root field/);
    const missing = clone(valid) as unknown as Record<string, unknown>;
    delete missing.checkout;
    expectValidationError(() => validateGameSaveSnapshot(missing, PRODUCTION_GAME_CONFIG), "INVALID_SAVE_ROOT", /checkout/);
    const missingWeather = clone(valid) as unknown as Record<string, unknown>;
    delete missingWeather.weather;
    expectValidationError(() => validateGameSaveSnapshot(missingWeather, PRODUCTION_GAME_CONFIG), "INVALID_SAVE_ROOT", /weather/);
    expectValidationError(() => validateGameSaveSnapshot({ ...clone(valid), savedAt: "yesterday" }, PRODUCTION_GAME_CONFIG), "INVALID_SAVE_TIMESTAMP");
    expectValidationError(() => validateGameSaveSnapshot({ ...clone(valid), contentVersion: "9.9.9" }, PRODUCTION_GAME_CONFIG), "SAVE_CONTENT_VERSION_MISMATCH");
    expectValidationError(() => validateGameSaveSnapshot({ ...clone(valid), configFingerprint: "fnv1a64:0000000000000000" }, PRODUCTION_GAME_CONFIG), "SAVE_CONFIG_FINGERPRINT_MISMATCH");
  });

  it("accepts a v1 V0.2 snapshot and additively upgrades it through v2/v3/v4 to v5 with empty world events, deterministic weather and the default layout (interior + exterior)", () => {
    const valid = freshSnapshot();
    const legacy = clone(valid) as unknown as Record<string, unknown>;
    legacy.schemaVersion = 1;
    delete legacy.worldEvents;
    delete legacy.weather;
    delete legacy.layout;
    const t0 = valid.session.clock.time;
    const savedAtMinute = t0.dayIndex * 1440 + t0.minuteOfDay;
    const layoutDiagnostics: string[] = [];
    const upgraded = validateGameSaveSnapshot(legacy, PRODUCTION_GAME_CONFIG, undefined, {
      onLayoutDiagnostic: (diagnostic) => layoutDiagnostics.push(diagnostic.code),
    });
    expect(upgraded.schemaVersion).toBe(6);
    // TASK-011A/012D/025：旧档迁移补齐 default-store-layout.json 的默认布局（v3：interior + exterior + unlockedRegions），
    // 并给出迁移诊断（旧档 v1 → 默认布局 → layout v2→v3，授予 legacyGranted 的 north_bay）。
    expect(upgraded.layout.schemaVersion).toBe(3);
    expect(upgraded.layout).toEqual({
      ...PRODUCTION_GAME_CONFIG.getStoreLayout().defaultLayout,
      unlockedRegions: ["north_bay"],
    });
    expect(upgraded.layout.instances).toHaveLength(12);
    expect(layoutDiagnostics).toEqual(["LAYOUT_MIGRATED_DEFAULT_APPLIED", "LAYOUT_V2_TO_V3_MIGRATED"]);
    expect(upgraded.worldEvents).toMatchObject({ schemaVersion: 1, eventSequence: 0, activeEvents: [], firedOccurrences: [], cooldowns: [], history: [] });
    const t = valid.session.clock.time;
    expect(upgraded.worldEvents.lastProcessedMinute).toBe(t.dayIndex * 1440 + t.minuteOfDay);
    // TASK-010A: weather is bootstrapped only at the saved minute; no past weather is replayed/rolled.
    expect(upgraded.weather).toMatchObject({ schemaVersion: 1, lastProcessedMinute: savedAtMinute, windowSequence: 1, influences: [] });
    expect(upgraded.weather.naturalWindow.startsAtMinute).toBe(savedAtMinute);
    expect(upgraded.weather.current.startsAtMinute).toBe(savedAtMinute);
    expect(upgraded.weather.forecast.length).toBeGreaterThan(0);
    expect(upgraded.weather.forecast[0]!.startsAtMinute).toBe(upgraded.weather.current.endsAtMinute);
    // All v1 sections are preserved verbatim; nothing is replanned.
    expect(upgraded.session).toEqual(valid.session);
    expect(upgraded.economy).toEqual(valid.economy);
    expect(upgraded.consultation).toEqual(valid.consultation);
    // deterministic + repeatable migration for the same v1 input
    expect(validateGameSaveSnapshot(clone(legacy), PRODUCTION_GAME_CONFIG)).toEqual(upgraded);
    expect(() => validateGameSaveSnapshot({ ...legacy, worldEvents: valid.worldEvents }, PRODUCTION_GAME_CONFIG)).toThrowError(/Unknown root field/);
    expect(() => validateGameSaveSnapshot({ ...legacy, weather: valid.weather }, PRODUCTION_GAME_CONFIG)).toThrowError(/Unknown root field/);
    // A v1 save must not smuggle a layout section either.
    expect(() => validateGameSaveSnapshot({ ...legacy, layout: valid.layout }, PRODUCTION_GAME_CONFIG)).toThrowError(/Unknown root field/);
  });

  it("accepts a v2 TASK-009C snapshot and additively upgrades it to v5: weather bootstrapped at the saved minute, default layout (interior + exterior) added, worldEvents unchanged, no reroll", () => {
    const { runtime, snapshot } = activeCheckoutSnapshot();
    const v2 = clone(snapshot) as unknown as Record<string, unknown>;
    delete v2.weather;
    delete v2.layout;
    v2.schemaVersion = 2;
    const savedAtMinute = currentAbsMinute(runtime);
    const layoutDiagnostics: string[] = [];
    const upgraded = validateGameSaveSnapshot(clone(v2), PRODUCTION_GAME_CONFIG, undefined, {
      onLayoutDiagnostic: (diagnostic) => layoutDiagnostics.push(diagnostic.code),
    });
    expect(upgraded.schemaVersion).toBe(6);
    expect(upgraded.layout.schemaVersion).toBe(3);
    expect(upgraded.layout).toEqual({
      ...PRODUCTION_GAME_CONFIG.getStoreLayout().defaultLayout,
      unlockedRegions: ["north_bay"],
    });
    expect(layoutDiagnostics).toEqual(["LAYOUT_MIGRATED_DEFAULT_APPLIED", "LAYOUT_V2_TO_V3_MIGRATED"]);
    // Events, session RNG and every old section are preserved exactly.
    expect(upgraded.worldEvents).toEqual(snapshot.worldEvents);
    expect(upgraded.session.random).toEqual(snapshot.session.random);
    expect(upgraded.economy).toEqual(snapshot.economy);
    expect(upgraded.weather).toMatchObject({ schemaVersion: 1, lastProcessedMinute: savedAtMinute, windowSequence: 1, influences: [] });
    expect(upgraded.weather.naturalWindow.startsAtMinute).toBe(savedAtMinute);
    expect(upgraded.weather.current.startsAtMinute).toBe(savedAtMinute);
    expect(upgraded.weather.forecast.length).toBeGreaterThan(0);
    // deterministic + repeatable; restored runtime re-exports exactly the upgraded weather/worldEvents.
    expect(validateGameSaveSnapshot(clone(v2), PRODUCTION_GAME_CONFIG)).toEqual(upgraded);
    const restored = GameRuntime.restoreFromSave(clone(upgraded), PRODUCTION_GAME_CONFIG);
    expect(restored.weather.exportSnapshot()).toEqual(upgraded.weather);
    expect(restored.worldEvents.exportSnapshot()).toEqual(snapshot.worldEvents);
    expect(restored.getCurrentWeather().kind).toBe(upgraded.weather.current.kind);
    expect(restored.storeLayout.exportSnapshot()).toEqual(upgraded.layout);
    // A v2 save must not smuggle a weather section.
    expect(() => validateGameSaveSnapshot({ ...clone(v2), weather: snapshot.weather }, PRODUCTION_GAME_CONFIG)).toThrowError(/Unknown root field/);
  });

  it("rejects corrupt/unknown nested data, invalid checkout snapshots, and never adopts partial state", () => {
    const { runtime, snapshot } = activeCheckoutSnapshot();
    const expected = clone(snapshot);
    const restoreSameOptions = { savedAt: snapshot.savedAt, saveId: snapshot.saveId, uiSequences: snapshot.uiSequences! };
    expect(GameRuntime.peek()).toBe(runtime);

    const badOrderLineMissing = clone(snapshot);
    (badOrderLineMissing.checkout.active as unknown as { totalCents: number }).totalCents += 1;
    expectValidationError(() => validateGameSaveSnapshot(badOrderLineMissing, PRODUCTION_GAME_CONFIG), "INVALID_SAVE_SECTION", /checkout/);

    const badQueue = clone(snapshot);
    (badQueue.customerSimulation as unknown as { queue: { entries: unknown[] } }).queue.entries = [];
    expectValidationError(() => validateGameSaveSnapshot(badQueue, PRODUCTION_GAME_CONFIG), "INVALID_SAVE_SECTION", /customerSimulation/);

    const badCheckoutTiming = clone(snapshot);
    (badCheckoutTiming.checkout.active as unknown as { completesAtMinute: number }).completesAtMinute += 1;
    expectValidationError(() => validateGameSaveSnapshot(badCheckoutTiming, PRODUCTION_GAME_CONFIG), "INVALID_SAVE_SECTION", /checkout/);

    const badEmployeeExtra = clone(snapshot) as unknown as { employee: Record<string, unknown> };
    badEmployeeExtra.employee.unexpected = true;
    expectValidationError(() => validateGameSaveSnapshot(badEmployeeExtra, PRODUCTION_GAME_CONFIG), "INVALID_SAVE_SECTION", /employee/);

    const badEmployeeMissing = clone(snapshot) as unknown as { employee: Record<string, unknown> };
    delete badEmployeeMissing.employee.nextRestockSequence;
    expectValidationError(() => validateGameSaveSnapshot(badEmployeeMissing, PRODUCTION_GAME_CONFIG), "INVALID_SAVE_SECTION", /employee/);

    const badEconomy = clone(snapshot);
    (badEconomy.economy as unknown as { walletBalanceCents: number }).walletBalanceCents += 1;
    expectValidationError(() => validateGameSaveSnapshot(badEconomy, PRODUCTION_GAME_CONFIG), "INVALID_SAVE_SECTION", /economy/);

    const duplicateOrder = clone(snapshot);
    (duplicateOrder.economy.orders as unknown[]).push(clone(duplicateOrder.economy.orders[0]));
    expectValidationError(() => validateGameSaveSnapshot(duplicateOrder, PRODUCTION_GAME_CONFIG), "INVALID_SAVE_SECTION", /economy/);

    // Failing GameRuntime.restoreFromSave never replaces the current runtime or mutates it.
    for (const bad of [badOrderLineMissing, badQueue, badCheckoutTiming, badEmployeeExtra, badEmployeeMissing, badEconomy, duplicateOrder]) {
      expect(() => GameRuntime.restoreFromSave(clone(bad), PRODUCTION_GAME_CONFIG)).toThrow(GameSaveValidationError);
      expect(GameRuntime.peek()).toBe(runtime);
    }
    expect(runtime.exportSaveSnapshot(restoreSameOptions)).toEqual(expected);

    // Standalone CheckoutService.restoreSnapshot validates and is atomic.
    const checkoutBefore = runtime.checkoutService.exportSnapshot();
    const badCheckout = clone(checkoutBefore) as unknown as { active: { completesAtMinute: number }; completedCount: number };
    badCheckout.active.completesAtMinute += 1;
    expect(() => runtime.checkoutService.restoreSnapshot(badCheckout)).toThrowError(/INVALID_CHECKOUT_SNAPSHOT/);
    expect(runtime.checkoutService.exportSnapshot()).toEqual(checkoutBefore);
    const badCount = clone(checkoutBefore) as unknown as { completedCount: number };
    badCount.completedCount = 2;
    expect(() => runtime.checkoutService.restoreSnapshot(badCount)).toThrowError(/INVALID_CHECKOUT_SNAPSHOT/);
    expect(runtime.checkoutService.exportSnapshot()).toEqual(checkoutBefore);
    expect(() => runtime.checkoutService.restoreSnapshot(clone(checkoutBefore))).not.toThrow();
    expect(runtime.checkoutService.exportSnapshot()).toEqual(checkoutBefore);
  });

  it("rejects cross-domain inconsistencies: time alignment, serving/active link, employee operator, UI counters and restock sequence", () => {
    const fresh = freshSnapshot();
    const unaligned = clone(fresh);
    (unaligned.customerSimulation as unknown as { lastProcessedMinute: number }).lastProcessedMinute -= 1;
    expectValidationError(() => validateGameSaveSnapshot(unaligned, PRODUCTION_GAME_CONFIG), "SAVE_CROSS_DOMAIN_INCONSISTENT", /lastProcessedMinute/);
    // Weather section can be internally valid at a different minute than the rest of the save
    // (e.g. a driver advanced weather but not customers); cross-domain alignment must reject it.
    const weatherAheadRuntime = GameRuntime.peek()!;
    weatherAheadRuntime.weather.advanceTo(currentAbsMinute(weatherAheadRuntime) + 1);
    const weatherAhead = weatherAheadRuntime.exportSaveSnapshot({ savedAt: SAVED_AT, saveId: "weather-ahead", uiSequences: EMPTY_UI_SEQUENCES });
    expectValidationError(() => validateGameSaveSnapshot(weatherAhead, PRODUCTION_GAME_CONFIG), "SAVE_CROSS_DOMAIN_INCONSISTENT", /weather\.lastProcessedMinute/);

    const { snapshot } = activeCheckoutSnapshot();
    const servingWithoutActive = clone(snapshot);
    (servingWithoutActive.checkout as unknown as { active: null }).active = null;
    expectValidationError(() => validateGameSaveSnapshot(servingWithoutActive, PRODUCTION_GAME_CONFIG), "SAVE_CROSS_DOMAIN_INCONSISTENT", /serving order|checkout\.active/);

    const wrongOperator = clone(snapshot);
    (wrongOperator.employee as unknown as { task: string }).task = "restock";
    expectValidationError(() => validateGameSaveSnapshot(wrongOperator, PRODUCTION_GAME_CONFIG), "SAVE_CROSS_DOMAIN_INCONSISTENT", /occupiedBy/);

    const missingUi = clone(snapshot) as unknown as Record<string, unknown>;
    delete missingUi.uiSequences;
    expectValidationError(() => validateGameSaveSnapshot(missingUi, PRODUCTION_GAME_CONFIG), "INVALID_UI_SEQUENCES", /uiSequences is required/);
    const collidingUi = clone(snapshot);
    (collidingUi.uiSequences as unknown as { purchaseRequestSequence: number }).purchaseRequestSequence = 0;
    expectValidationError(() => validateGameSaveSnapshot(collidingUi, PRODUCTION_GAME_CONFIG), "INVALID_UI_SEQUENCES", /purchaseRequestSequence/);
    const wrongUiShape = clone(snapshot) as unknown as { uiSequences: Record<string, unknown> };
    wrongUiShape.uiSequences.unexpected = 1;
    expectValidationError(() => validateGameSaveSnapshot(wrongUiShape, PRODUCTION_GAME_CONFIG), "INVALID_UI_SEQUENCES", /Unknown UI sequence field/);

    // Employee restock sequence must exceed the highest employee transaction sequence already in the economy.
    const restockRuntime = GameRuntime.createNewFromConfig(PRODUCTION_GAME_CONFIG);
    stockShopForSales(restockRuntime, 4, { warehouseEach: 16 });
    restockRuntime.employeeAutomation.assignTask("restock");
    runSaveRuntimeUntil(restockRuntime, (candidate) => candidate.employeeAutomation.getLastRestockResult() !== null, 60, "first restock");
    const restockSnapshot = restockRuntime.exportSaveSnapshot({ savedAt: SAVED_AT, saveId: "validator-restock", uiSequences: SAVE_UI_SEQUENCES });
    expect(restockSnapshot.employee!.nextRestockSequence).toBe(2);
    const collidingRestock = clone(restockSnapshot);
    (collidingRestock.employee as unknown as { nextRestockSequence: number; lastRestockMinute: number | null }).nextRestockSequence = 1;
    (collidingRestock.employee as unknown as { nextRestockSequence: number; lastRestockMinute: number | null }).lastRestockMinute = null;
    expectValidationError(() => validateGameSaveSnapshot(collidingRestock, PRODUCTION_GAME_CONFIG), "SAVE_CROSS_DOMAIN_INCONSISTENT", /nextRestockSequence/);
  });
});

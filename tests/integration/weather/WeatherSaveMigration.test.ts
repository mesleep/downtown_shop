import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { cloneDefaultWeatherRules } from "../../../assets/scripts/application/weather/DefaultWeatherRules";
import { GameSaveValidationError } from "../../../assets/scripts/application/save/GameSaveErrors";
import {
  migrateGameSaveV1ToV2,
  migrateGameSaveV1ToV3,
  migrateGameSaveV2ToV3,
} from "../../../assets/scripts/application/save/GameSaveMigrations";
import { validateGameSaveSnapshot } from "../../../assets/scripts/application/save/GameSaveSnapshotValidator";
import { GameRuntime } from "../../../assets/scripts/bootstrap/GameRuntime";
import { WeatherRulesValidationError } from "../../../assets/scripts/domain/weather/WeatherRulesValidator";
import type { WorldEventPack } from "../../../assets/scripts/domain/events/WorldEventTypes";
import type { GameSaveSnapshot } from "../../../assets/scripts/application/save/GameSaveSnapshot";
import { PRODUCTION_GAME_CONFIG } from "../../fixtures/config/ProductionConfigFixture";
import {
  advanceSaveRuntimeBy,
  currentAbsMinute,
  SAVE_UI_SEQUENCES,
  stockShopForSales,
} from "../../fixtures/save/SaveRuntimeFixture";

const SAVED_AT = "2026-12-24T09:00:00.000Z";
const V1_FIXTURE_PATH = resolve(__dirname, "../../fixtures/save/v02-alpha-save.json");
const defaultLayout = PRODUCTION_GAME_CONFIG.getStoreLayout().defaultLayout;
/** 旧档（v1/v2/v3）补齐默认布局后再经 layout v2→v3 迁移：授予 legacyGranted 的 north_bay。 */
const legacyMigratedLayout = { ...defaultLayout, unlockedRegions: ["north_bay"] };

/** Deterministic event pack used only to prove worldEvents is preserved verbatim by migration. */
const testEventPack: WorldEventPack = {
  schemaVersion: 1,
  packVersion: "1.0.0",
  events: [{
    schemaVersion: 1,
    eventId: "event_weather_migration_test_001",
    name: "天气迁移测试事件",
    category: "town",
    description: "",
    priority: 50,
    durationMinutes: 720,
    trigger: { type: "scheduled", season: "spring", dayRange: [1, 1], startMinuteOfDay: 480, conditions: [] },
    effects: [{ type: "category_demand_multiplier", targetId: "category_drinks", value: 1.2 }],
    tags: ["test"],
    cooldownDays: 3,
  }],
};

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function v3SnapshotWithActiveEvent(): { readonly runtime: GameRuntime; readonly snapshot: GameSaveSnapshot; readonly v2: Record<string, unknown> } {
  const runtime = GameRuntime.createNewFromConfig(PRODUCTION_GAME_CONFIG, testEventPack);
  stockShopForSales(runtime);
  advanceSaveRuntimeBy(runtime, 30);
  const snapshot = runtime.exportSaveSnapshot({ savedAt: SAVED_AT, saveId: "weather-migration-v2", uiSequences: SAVE_UI_SEQUENCES });
  expect(snapshot.worldEvents.activeEvents).toHaveLength(1);
  expect(snapshot.worldEvents.activeEvents[0]!.eventId).toBe("event_weather_migration_test_001");
  const v2 = clone(snapshot) as unknown as Record<string, unknown>;
  delete v2.weather;
  delete v2.layout; // v2 早于 TASK-011A，不得携带 layout（否则按“偷带新 section”拒绝）
  v2.schemaVersion = 2;
  return { runtime, snapshot, v2 };
}

describe("TASK-010A 统一存档 v3 迁移：v2→v3（weather 加法）", () => {
  it("独立迁移函数：只加 weather，存档分钟引导首个自然窗口；不改 worldEvents/其它 section/入参", () => {
    const { runtime, snapshot, v2 } = v3SnapshotWithActiveEvent();
    const inputBefore = JSON.stringify(v2);
    const migrated = migrateGameSaveV2ToV3(v2);
    expect(JSON.stringify(v2)).toBe(inputBefore); // 不修改入参
    expect(migrated).not.toBe(v2);
    expect(migrated.schemaVersion).toBe(3);
    expect(migrated.weather).toBeDefined();
    // 旧的每个 section 原样保留（尤其事件调度/活动/冷却/历史与 Session RNG）
    for (const key of ["session", "navigation", "economy", "customerSimulation", "checkout", "employee", "finance", "consultation", "worldEvents", "uiSequences"]) {
      expect(migrated[key], key).toEqual((v2 as Record<string, unknown>)[key]);
    }
    expect(migrated.worldEvents).toEqual(snapshot.worldEvents);
    expect((migrated.session as { random: unknown }).random).toEqual(snapshot.session.random);

    const savedAtMinute = currentAbsMinute(runtime);
    const weather = migrated.weather as GameSaveSnapshot["weather"];
    expect(weather.schemaVersion).toBe(1);
    expect(weather.lastProcessedMinute).toBe(savedAtMinute);
    expect(weather.windowSequence).toBe(1); // 只在存档分钟引导，不重放 0..savedMinute 的过去天气
    expect(weather.influences).toEqual([]);
    expect(weather.naturalWindow.startsAtMinute).toBe(savedAtMinute);
    expect(weather.current.startsAtMinute).toBe(savedAtMinute);
    expect(weather.current.endsAtMinute).toBe(weather.naturalWindow.endsAtMinute);
    expect(weather.forecast.length).toBeGreaterThan(0);
    expect(weather.forecast[0]!.startsAtMinute).toBe(weather.current.endsAtMinute);
  });

  it("确定性、可重复、幂等：同 v2 输入多次迁移相等；对 v3 输入原样复制；非法版本显式抛错", () => {
    const { v2 } = v3SnapshotWithActiveEvent();
    const first = migrateGameSaveV2ToV3(clone(v2));
    const second = migrateGameSaveV2ToV3(clone(v2));
    expect(second).toEqual(first);
    expect(migrateGameSaveV2ToV3(first)).toEqual(first); // 已是 v3：幂等
    expect(() => migrateGameSaveV2ToV3({ schemaVersion: 1 })).toThrow(/GAME_SAVE_MIGRATION_UNSUPPORTED_SCHEMA/);
    expect(() => migrateGameSaveV2ToV3({ schemaVersion: 4 })).toThrow(/GAME_SAVE_MIGRATION_UNSUPPORTED_SCHEMA/);
    expect(() => migrateGameSaveV2ToV3({})).toThrow(/GAME_SAVE_MIGRATION_UNSUPPORTED_SCHEMA/);
  });

  it("迁移种子由 (rules.defaultSeed, savedMinute, session.random.state) 确定性派生：不同分钟/不同随机态得到不同天气", () => {
    const { v2 } = v3SnapshotWithActiveEvent();
    const base = migrateGameSaveV2ToV3(clone(v2)).weather as GameSaveSnapshot["weather"];
    const later = clone(v2);
    (later.session as { clock: { time: { minuteOfDay: number } } }).clock.time.minuteOfDay = 600;
    const laterWeather = migrateGameSaveV2ToV3(later).weather as GameSaveSnapshot["weather"];
    expect(laterWeather.lastProcessedMinute).toBe(600);
    expect(laterWeather.naturalWindow.startsAtMinute).toBe(600);
    expect(laterWeather).not.toEqual(base);

    const rngChanged = clone(v2);
    (rngChanged.session as { random: { state: number } }).random.state = 987654321;
    const rngChangedWeather = migrateGameSaveV2ToV3(rngChanged).weather as GameSaveSnapshot["weather"];
    // 同一存档分钟，不同旧 Session RNG 状态 → 不同天气种子/后续计划；旧 RNG 只是读取输入。
    expect(rngChangedWeather).not.toEqual(base);
    expect((rngChanged.session as { random: { state: number } }).random.state).toBe(987654321);
    expect(migrateGameSaveV2ToV3(rngChanged).weather).toEqual(rngChangedWeather);
  });

  it("v2→v5 经统一校验与恢复：活动事件/冷却/天气保留，默认布局（v2 interior+exterior）补齐，可继续推进并再次保存合法", () => {
    const { runtime, snapshot, v2 } = v3SnapshotWithActiveEvent();
    const migrated = validateGameSaveSnapshot(clone(v2), PRODUCTION_GAME_CONFIG);
    expect(migrated.schemaVersion).toBe(6);
    // TASK-011A/012D/025：v2→v3→v4→v5→layout v3 串联；默认布局来自 default-store-layout.json，不随机生成模块；
    // 旧档同时获授 legacyGranted 的 north_bay 扩建区。
    expect(migrated.layout).toEqual(legacyMigratedLayout);
    expect(migrated.worldEvents).toEqual(snapshot.worldEvents);
    expect(migrated.weather.lastProcessedMinute).toBe(currentAbsMinute(runtime));
    // 同一输入重复校验/迁移一致
    expect(validateGameSaveSnapshot(clone(v2), PRODUCTION_GAME_CONFIG)).toEqual(migrated);

    const restored = GameRuntime.restoreFromSave(clone(migrated), PRODUCTION_GAME_CONFIG, testEventPack);
    expect(restored.getWeatherSnapshot()).toEqual(migrated.weather);
    expect(restored.worldEvents.exportSnapshot()).toEqual(migrated.worldEvents);
    expect(restored.storeLayout.exportSnapshot()).toEqual(migrated.layout);
    // 已迁移的 v5 快照再次恢复不再产生诊断；直接从 v2 旧档恢复时由 runtime 记录迁移诊断。
    expect(restored.getStoreLayoutDiagnostics()).toEqual([]);
    const restoredFromV2 = GameRuntime.restoreFromSave(clone(v2), PRODUCTION_GAME_CONFIG, testEventPack);
    expect(restoredFromV2.getStoreLayoutDiagnostics().map((diagnostic) => diagnostic.code)).toEqual([
      "LAYOUT_MIGRATED_DEFAULT_APPLIED",
      "LAYOUT_V2_TO_V3_MIGRATED",
    ]);
    expect(restoredFromV2.storeLayout.exportSnapshot()).toEqual(migrated.layout);
    expect(restored.worldEvents.getActiveEventViews().map((view) => view.eventId)).toEqual(["event_weather_migration_test_001"]);
    expect(restored.getCurrentWeather().kind).toBe(migrated.weather.current.kind);

    // 继续推进：天气/事件都能正常前进并再次生成合法 v3 快照。
    advanceSaveRuntimeBy(restored, 120);
    const after = restored.exportSaveSnapshot({ savedAt: "2026-12-24T10:00:00.000Z", saveId: "weather-migration-after", uiSequences: SAVE_UI_SEQUENCES });
    expect(after.weather.lastProcessedMinute).toBe(currentAbsMinute(restored));
    expect(validateGameSaveSnapshot(clone(after), PRODUCTION_GAME_CONFIG)).toEqual(after);
    expect(validateGameSaveSnapshot(clone(after), PRODUCTION_GAME_CONFIG, undefined)).toBeDefined();
  });

  it("迁移使用传入的天气规则：自定义规则迁移的 v3 仅在相同规则下可校验/恢复；非法规则 fail-fast", () => {
    const { v2 } = v3SnapshotWithActiveEvent();
    const customRules = cloneDefaultWeatherRules() as unknown as Record<string, any>;
    customRules.forecast = { horizonMinutes: 1440, maxEntries: 24 };
    customRules.rng.defaultSeed = 424242;
    customRules.kinds.snow.label = "大雪";
    const migrated = migrateGameSaveV2ToV3(clone(v2), customRules);
    const migratedAgain = migrateGameSaveV2ToV3(clone(v2), customRules);
    expect(migratedAgain).toEqual(migrated);
    // TASK-011A/012D/025：v3 仍能通过统一校验并被补成 v6（layout v3），weather 用同一套自定义规则校验。
    const validatedCustom = validateGameSaveSnapshot(clone(migrated), PRODUCTION_GAME_CONFIG, customRules);
    expect(validatedCustom.schemaVersion).toBe(6);
    expect(validatedCustom.layout).toEqual(legacyMigratedLayout);
    expect(validatedCustom.weather).toEqual(migrated.weather);
    expect(validatedCustom.worldEvents).toEqual(migrated.worldEvents);
    expect(validatedCustom.session).toEqual(migrated.session);
    expect(() => validateGameSaveSnapshot(clone(migrated), PRODUCTION_GAME_CONFIG)).toThrow(GameSaveValidationError);
    const restored = GameRuntime.restoreFromSave(clone(migrated), PRODUCTION_GAME_CONFIG, undefined, customRules);
    expect(restored.getWeatherForecast().horizonMinutes).toBe(1440);
    expect(restored.getWeatherSnapshot()).toEqual(migrated.weather);
    const invalidRules = { ...customRules, forecast: { horizonMinutes: 0, maxEntries: 24 } };
    expect(() => migrateGameSaveV2ToV3(clone(v2), invalidRules)).toThrow(WeatherRulesValidationError);
  });

  it("损坏/不兼容输入仍被拒绝：坏 v2 时间、v2 偷带 weather、篡改迁移后的预报", () => {
    const { v2 } = v3SnapshotWithActiveEvent();
    const badTime = clone(v2);
    (badTime.session as { clock: { time: { minuteOfDay: number } } }).clock.time.minuteOfDay = 9999;
    let thrown: unknown;
    try { validateGameSaveSnapshot(badTime, PRODUCTION_GAME_CONFIG); } catch (error: unknown) { thrown = error; }
    expect(thrown).toBeInstanceOf(GameSaveValidationError);
    expect((thrown as GameSaveValidationError).code).toBe("INVALID_SAVE_SECTION");

    const smuggled = clone(v2) as Record<string, unknown>;
    smuggled.weather = (validateGameSaveSnapshot(clone(v2), PRODUCTION_GAME_CONFIG)).weather;
    expect(() => validateGameSaveSnapshot(smuggled, PRODUCTION_GAME_CONFIG)).toThrow(/Unknown root field/);

    const migrated = validateGameSaveSnapshot(clone(v2), PRODUCTION_GAME_CONFIG);
    const tamperedForecast = clone(migrated) as unknown as Record<string, any>;
    tamperedForecast.weather.forecast[0].kind = tamperedForecast.weather.forecast[0].kind === "snow" ? "sunny" : "snow";
    let thrown2: unknown;
    try { validateGameSaveSnapshot(tamperedForecast, PRODUCTION_GAME_CONFIG); } catch (error: unknown) { thrown2 = error; }
    expect(thrown2).toBeInstanceOf(GameSaveValidationError);
    expect((thrown2 as GameSaveValidationError).code).toBe("INVALID_SAVE_SECTION");
    expect((thrown2 as GameSaveValidationError).message).toMatch(/weather/);

    const missingWeather = clone(migrated) as unknown as Record<string, unknown>;
    delete missingWeather.weather;
    expect(() => validateGameSaveSnapshot(missingWeather, PRODUCTION_GAME_CONFIG)).toThrow(/weather/);
  });
});

describe("TASK-010A 统一存档 v3 迁移：v1→v2→v3 串联", () => {
  it("v1 fixture 原件保持 v1；v1→v2→v3 与直接函数相等；天气在 579 分钟引导，事件空状态不变", () => {
    const rawText = readFileSync(V1_FIXTURE_PATH, "utf8");
    const raw = JSON.parse(rawText) as Record<string, unknown>;
    expect(raw.schemaVersion).toBe(1);

    const v2 = migrateGameSaveV1ToV2(clone(raw));
    expect(v2.schemaVersion).toBe(2);
    expect(v2.weather).toBeUndefined();
    expect(v2.worldEvents).toMatchObject({ schemaVersion: 1, lastProcessedMinute: 579, eventSequence: 0, activeEvents: [], firedOccurrences: [], cooldowns: [], history: [] });

    const chained = migrateGameSaveV2ToV3(migrateGameSaveV1ToV2(clone(raw)));
    const direct = migrateGameSaveV1ToV3(clone(raw));
    expect(direct).toEqual(chained);
    expect(direct.schemaVersion).toBe(3);
    expect((direct.weather as any).lastProcessedMinute).toBe(579);
    expect((direct.weather as any).naturalWindow.startsAtMinute).toBe(579);
    expect(direct.worldEvents).toEqual(v2.worldEvents);
    // 旧 v1 section 均在迁移后保留
    for (const key of ["session", "navigation", "economy", "customerSimulation", "checkout", "employee", "finance", "consultation", "uiSequences"]) {
      expect(direct[key], key).toEqual(raw[key]);
    }
    // TASK-011A/012D：统一校验把 v1 一路迁到 v5；旧的 v1→v3 各 section 必须与直接 v1→v5 结果逐项相等。
    const validated = validateGameSaveSnapshot(clone(raw), PRODUCTION_GAME_CONFIG);
    expect(validated.schemaVersion).toBe(6);
    expect(validated.layout).toEqual(legacyMigratedLayout);
    const validatedRecord = validated as unknown as Record<string, unknown>;
    const directRecord = direct as Record<string, unknown>;
    for (const key of ["session", "navigation", "economy", "customerSimulation", "checkout", "employee", "finance", "consultation", "worldEvents", "weather", "uiSequences"]) {
      expect(validatedRecord[key], key).toEqual(directRecord[key]);
    }
    // 幂等：对 v3/ v2 结果再调用 v1→v3 不重复引导/不重抽
    expect(migrateGameSaveV1ToV3(direct)).toEqual(direct);
    expect(migrateGameSaveV1ToV3(clone(v2))).toEqual(direct);
    // fixture 文件未被读写修改，仍为 v1；重复读取/迁移结果一致
    expect(JSON.parse(readFileSync(V1_FIXTURE_PATH, "utf8"))).toEqual(raw);
    expect(JSON.parse(readFileSync(V1_FIXTURE_PATH, "utf8")).schemaVersion).toBe(1);
    expect(validateGameSaveSnapshot(JSON.parse(readFileSync(V1_FIXTURE_PATH, "utf8")), PRODUCTION_GAME_CONFIG)).toEqual(validated);
  });

  it("v1 迁移（经统一校验）后可恢复并继续推进；再保存为合法 v3", () => {
    const raw = JSON.parse(readFileSync(V1_FIXTURE_PATH, "utf8")) as unknown;
    const restored = GameRuntime.restoreFromSave(raw, PRODUCTION_GAME_CONFIG);
    const weather = restored.getWeatherSnapshot();
    expect(weather.lastProcessedMinute).toBe(579);
    expect(restored.getCurrentWeather().kind).toBe(weather.current.kind);
    expect(weather.forecast.length).toBeGreaterThan(0);
    // fixture 时点有在途员工收银；继续推进应可正常保存/校验。
    advanceSaveRuntimeBy(restored, 60);
    const after = restored.exportSaveSnapshot({ savedAt: "2026-12-24T11:00:00.000Z", saveId: "v1-migrated-after", uiSequences: { purchaseRequestSequence: 1, autoRestockSequence: 0, transferSequence: 10, trialOrderSequence: 0 } });
    expect(after.schemaVersion).toBe(6);
    expect(after.layout).toEqual(legacyMigratedLayout);
    expect(after.weather.lastProcessedMinute).toBe(currentAbsMinute(restored));
    expect(validateGameSaveSnapshot(clone(after), PRODUCTION_GAME_CONFIG)).toEqual(after);
  });
});

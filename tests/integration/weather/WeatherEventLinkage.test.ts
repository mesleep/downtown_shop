import { describe, expect, it } from "vitest";
import { cloneDefaultWeatherBusinessRules } from "../../../assets/scripts/application/weather/DefaultWeatherBusinessRules";
import { StoreLayoutDemandPolicy } from "../../../assets/scripts/application/layout/StoreLayoutDemandPolicy";
import { validateGameSaveSnapshot } from "../../../assets/scripts/application/save/GameSaveSnapshotValidator";
import { GameRuntime } from "../../../assets/scripts/bootstrap/GameRuntime";
import {
  combineWeatherBusinessBps,
  getSeasonCategoryDemandBps,
  getWeatherCategoryDemandBps,
  getWeatherSpawnProbabilityBps,
} from "../../../assets/scripts/domain/weather/WeatherBusinessRules";
import { createWeatherSeasonResolver } from "../../../assets/scripts/domain/weather/WeatherSeason";
import type { WeatherKind } from "../../../assets/scripts/domain/weather/WeatherTypes";
import { DEFAULT_CALENDAR_CONFIG } from "../../../assets/scripts/domain/time/GameCalendar";
import type { WorldEventPack } from "../../../assets/scripts/domain/events/WorldEventTypes";
import { PRODUCTION_GAME_CONFIG } from "../../fixtures/config/ProductionConfigFixture";
import {
  advanceSaveRuntimeBy,
  currentAbsMinute,
  EMPTY_UI_SEQUENCES,
  SAVE_UI_SEQUENCES,
  stockShopForSales,
} from "../../fixtures/save/SaveRuntimeFixture";

const SAVED_AT = "2026-12-24T13:00:00.000Z";
const businessRules = cloneDefaultWeatherBusinessRules();
const seasonAt = createWeatherSeasonResolver(DEFAULT_CALENDAR_CONFIG);

interface WeatherEventSpec {
  readonly eventId: string;
  readonly kind: WeatherKind;
  readonly priority: number;
  readonly durationMinutes: number;
  readonly startMinuteOfDay?: number;
  readonly season?: "spring" | "summer" | "autumn" | "winter";
  readonly dayRange?: readonly [number, number];
  /** 放在 weather_override 之前的旧效果（决定 effectIndex）。 */
  readonly effectsBefore?: readonly Record<string, unknown>[];
  readonly effectsAfter?: readonly Record<string, unknown>[];
  readonly cooldownDays?: number;
}

function weatherEvent(spec: WeatherEventSpec): Record<string, unknown> {
  return {
    schemaVersion: 1,
    eventId: spec.eventId,
    name: "天气测试事件",
    category: "weather",
    description: "",
    priority: 80,
    durationMinutes: spec.durationMinutes,
    trigger: {
      type: "scheduled",
      season: spec.season ?? "spring",
      dayRange: spec.dayRange ?? [1, 1],
      startMinuteOfDay: spec.startMinuteOfDay ?? 480,
      conditions: [],
    },
    effects: [
      ...(spec.effectsBefore ?? []),
      { type: "weather_override", targetId: spec.kind, value: spec.priority },
      ...(spec.effectsAfter ?? []),
    ],
    tags: ["test"],
    cooldownDays: spec.cooldownDays ?? 0,
  };
}

function packOf(events: readonly Record<string, unknown>[]): WorldEventPack {
  return { schemaVersion: 1, packVersion: "1.0.0", events } as unknown as WorldEventPack;
}

const EMPTY_PACK: WorldEventPack = { schemaVersion: 1, packVersion: "1.0.0", events: [] };

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function wiredPolicy(runtime: GameRuntime): StoreLayoutDemandPolicy {
  return (runtime.customerSimulation as unknown as { policy: StoreLayoutDemandPolicy }).policy;
}
/** TASK-012E：运行时策略 = 天气/季节/事件基础倍率 × 已提交外部布局吸引力（默认 +13%）。 */
function withLayoutAttraction(runtime: GameRuntime, baseSpawnBps: number): number {
  const attractionBps = runtime.storeLayoutEffects.resolveExterior().attractionBonusBps;
  return Math.round((baseSpawnBps * (10000 + attractionBps)) / 10000);
}

/** Current expected category bps from weather rules + spring (all these tests run in spring 480..~710). */
function springExpected(runtime: GameRuntime, categoryId: string, eventCategoryBps = 10000, eventSpawnBps = 10000): { category: number; spawn: number } {
  const kind = runtime.getCurrentWeather().kind;
  const minute = currentAbsMinute(runtime);
  const season = seasonAt(minute);
  return {
    category: combineWeatherBusinessBps(
      eventCategoryBps,
      getWeatherCategoryDemandBps(businessRules, kind, categoryId),
      getSeasonCategoryDemandBps(businessRules, season, categoryId),
    ),
    spawn: withLayoutAttraction(runtime, combineWeatherBusinessBps(eventSpawnBps, getWeatherSpawnProbabilityBps(businessRules, kind))),
  };
}

describe("TASK-010C 事件合法影响天气（weather_override → WeatherInfluence → 唯一天气权威）", () => {
  it("WorldEventRuntime.getActiveWeatherEffects 投影：eventInstanceId/effectIndex/kind/有效期/priority；只读、不改状态", () => {
    const pack = packOf([weatherEvent({
      eventId: "event_weather_override_001", kind: "high_heat", priority: 500, durationMinutes: 120,
      effectsBefore: [{ type: "category_demand_multiplier", targetId: "category_drinks", value: 1.3 }],
    })]);
    const runtime = GameRuntime.createNewFromConfig(PRODUCTION_GAME_CONFIG, pack);
    const snapshotBefore = runtime.getWeatherSnapshot();
    const projections = runtime.worldEvents.getActiveWeatherEffects();
    expect(projections).toEqual([{
      eventInstanceId: "world_event_000001",
      effectIndex: 1, // weather_override 是 effects 数组第 2 项（前有旧类别效果）
      kind: "high_heat",
      startsAtMinute: 480,
      endsAtMinute: 600,
      priority: 500,
    }]);
    expect(runtime.worldEvents.getActiveWeatherEffects()).toEqual(projections);
    expect(runtime.getWeatherSnapshot()).toEqual(snapshotBefore); // 投影只读，不改天气/不消费 RNG
    // 适配器按 effectIndex 生成 influenceId；effectIndex 0 是旧类别效果，不产生天气影响。
    expect(runtime.weather.getInfluences().map((entry) => entry.influenceId)).toEqual(["weather_event:world_event_000001:1"]);
    // 默认旧事件/空 pack 没有天气投影。
    expect(GameRuntime.createNewFromConfig(PRODUCTION_GAME_CONFIG).worldEvents.getActiveWeatherEffects()).toEqual([]);
  });

  it("新局 480 触发 weather_override：当前天气被覆盖、influence 持久化、策略按组合倍率读取；事件结束自动回退自然天气", () => {
    const pack = packOf([weatherEvent({
      eventId: "event_weather_override_002", kind: "high_heat", priority: 500, durationMinutes: 120,
      effectsBefore: [{ type: "category_demand_multiplier", targetId: "category_drinks", value: 1.3 }],
    })]);
    const runtime = GameRuntime.createNewFromConfig(PRODUCTION_GAME_CONFIG, pack);
    expect(runtime.worldEvents.getActiveEventViews().map((view) => view.eventId)).toEqual(["event_weather_override_002"]);
    const natural = runtime.weather.getNaturalWindow();
    const current = runtime.getCurrentWeather();
    expect(current).toMatchObject({ kind: "high_heat", label: "高温", source: "influence", influenceId: "weather_event:world_event_000001:1", naturalKind: natural.kind });
    expect(current.startsAtMinute).toBe(480);
    expect(current.endsAtMinute).toBeLessThanOrEqual(600); // 受自然窗口边界或事件结束边界限制
    expect(runtime.weather.getInfluences()).toEqual([{
      influenceId: "weather_event:world_event_000001:1", sourceId: "world_event_000001", kind: "high_heat",
      startsAtMinute: 480, endsAtMinute: 600, priority: 500,
    }]);
    // 组合策略：事件饮料 ×1.3 × 高温冷饮 1.25 × 春中性 = 16250；热食 10000；客流=高温 9700（无事件客流效果）。
    const policy = wiredPolicy(runtime);
    expect(policy.categoryDemandMultiplierBps("shop_main", "category_drinks")).toBe(16250);
    expect(policy.categoryDemandMultiplierBps("shop_main", "category_drinks")).toBe(combineWeatherBusinessBps(13000, 12500, 10000));
    expect(policy.categoryDemandMultiplierBps("shop_main", "category_food")).toBe(10000);
    expect(policy.spawnProbabilityMultiplierBps("shop_main")).toBe(withLayoutAttraction(runtime, 9700));
    expect(policy.assess("shop_main", { itemId: "item_bottled_water", categoryId: "category_drinks" } as never)).toEqual({ demandMultiplierBps: 10000, priceAcceptanceMultiplierBps: 10000 });

    const before = runtime.exportSaveSnapshot({ savedAt: SAVED_AT, saveId: "weather-event-active", uiSequences: EMPTY_UI_SEQUENCES });
    expect(before.schemaVersion).toBe(6);
    expect(before.weather.influences).toHaveLength(1);
    expect(validateGameSaveSnapshot(clone(before), PRODUCTION_GAME_CONFIG)).toEqual(before);

    // 推进 120 分钟：事件 600 到期；世界事件移除、天气影响移除、自然窗口保留并恢复自然 kind。
    advanceSaveRuntimeBy(runtime, 120);
    expect(currentAbsMinute(runtime)).toBe(600);
    expect(runtime.worldEvents.getActiveEventViews()).toEqual([]);
    expect(runtime.worldEvents.getActiveWeatherEffects()).toEqual([]);
    expect(runtime.weather.getInfluences()).toEqual([]);
    expect(runtime.weather.getNaturalWindow().startsAtMinute).toBeLessThanOrEqual(600);
    const reverted = runtime.getCurrentWeather();
    expect(reverted.kind).toBe(reverted.naturalKind);
    expect(reverted.source).toBe("natural");
    expect(reverted.influenceId).toBeNull();
    const expected = springExpected(runtime, "category_drinks");
    expect(policy.categoryDemandMultiplierBps("shop_main", "category_drinks")).toBe(expected.category);
    expect(policy.spawnProbabilityMultiplierBps("shop_main")).toBe(expected.spawn);
    expect(policy.categoryDemandMultiplierBps("shop_main", "category_drinks")).not.toBe(16250);
    const after = runtime.exportSaveSnapshot({ savedAt: SAVED_AT, saveId: "weather-event-ended", uiSequences: EMPTY_UI_SEQUENCES });
    expect(after.weather.influences).toEqual([]);
    expect(validateGameSaveSnapshot(clone(after), PRODUCTION_GAME_CONFIG)).toEqual(after);
  });

  it("两个活动天气事件按 priority 竞争：高 priority 胜；高事件先结束后低 priority 接管；全部结束回自然", () => {
    const pack = packOf([
      weatherEvent({ eventId: "event_weather_low_001", kind: "light_rain", priority: 10, durationMinutes: 180 }),
      weatherEvent({ eventId: "event_weather_high_001", kind: "heavy_rain", priority: 100, durationMinutes: 60 }),
    ]);
    const runtime = GameRuntime.createNewFromConfig(PRODUCTION_GAME_CONFIG, pack);
    expect(runtime.worldEvents.getActiveWeatherEffects().map((entry) => entry.eventInstanceId)).toEqual(["world_event_000001", "world_event_000002"]);
    expect(runtime.weather.getInfluences().map((entry) => [entry.influenceId, entry.kind, entry.priority])).toEqual([
      ["weather_event:world_event_000001:0", "light_rain", 10],
      ["weather_event:world_event_000002:0", "heavy_rain", 100],
    ]);
    expect(runtime.getCurrentWeather()).toMatchObject({ kind: "heavy_rain", source: "influence", influenceId: "weather_event:world_event_000002:0" });
    expect(wiredPolicy(runtime).spawnProbabilityMultiplierBps("shop_main")).toBe(withLayoutAttraction(runtime, 7500));

    // 540：暴雨事件（60 分钟）结束；小雨事件（180 分钟）继续 → 接管为 light_rain。
    advanceSaveRuntimeBy(runtime, 60);
    expect(runtime.worldEvents.getActiveEventViews().map((view) => view.eventId)).toEqual(["event_weather_low_001"]);
    expect(runtime.weather.getInfluences().map((entry) => entry.influenceId)).toEqual(["weather_event:world_event_000001:0"]);
    expect(runtime.getCurrentWeather()).toMatchObject({ kind: "light_rain", source: "influence", influenceId: "weather_event:world_event_000001:0" });
    expect(wiredPolicy(runtime).spawnProbabilityMultiplierBps("shop_main")).toBe(withLayoutAttraction(runtime, 9300));

    // 660：两个事件都结束 → 自然天气。
    advanceSaveRuntimeBy(runtime, 120);
    expect(runtime.worldEvents.getActiveEventViews()).toEqual([]);
    expect(runtime.weather.getInfluences()).toEqual([]);
    expect(runtime.getCurrentWeather().kind).toBe(runtime.getCurrentWeather().naturalKind);
    expect(runtime.getCurrentWeather().source).toBe("natural");
    expect(validateGameSaveSnapshot(clone(runtime.exportSaveSnapshot({ savedAt: SAVED_AT, saveId: "weather-event-two-ended", uiSequences: EMPTY_UI_SEQUENCES })), PRODUCTION_GAME_CONFIG)).toBeDefined();
  });

  it("中途开始的事件（540..600）：480 无影响；540 覆盖为降雪（热食↑、冷饮↓、客流↓）；600 后恢复自然", () => {
    const pack = packOf([weatherEvent({
      eventId: "event_weather_late_001", kind: "snow", priority: 200, durationMinutes: 60, startMinuteOfDay: 540,
    })]);
    const runtime = GameRuntime.createNewFromConfig(PRODUCTION_GAME_CONFIG, pack);
    expect(runtime.worldEvents.getActiveEventViews()).toEqual([]);
    expect(runtime.weather.getInfluences()).toEqual([]);
    expect(runtime.getCurrentWeather().source).toBe("natural");

    advanceSaveRuntimeBy(runtime, 60);
    expect(currentAbsMinute(runtime)).toBe(540);
    expect(runtime.worldEvents.getActiveEventViews().map((view) => view.eventId)).toEqual(["event_weather_late_001"]);
    expect(runtime.weather.getInfluences()).toEqual([{
      influenceId: "weather_event:world_event_000001:0", sourceId: "world_event_000001", kind: "snow",
      startsAtMinute: 540, endsAtMinute: 600, priority: 200,
    }]);
    expect(runtime.getCurrentWeather()).toMatchObject({ kind: "snow", label: "降雪", source: "influence", influenceId: "weather_event:world_event_000001:0" });
    const policy = wiredPolicy(runtime);
    expect(policy.spawnProbabilityMultiplierBps("shop_main")).toBe(withLayoutAttraction(runtime, 8000));
    expect(policy.categoryDemandMultiplierBps("shop_main", "category_food")).toBe(12000);
    expect(policy.categoryDemandMultiplierBps("shop_main", "category_drinks")).toBe(9000);
    expect(policy.categoryDemandMultiplierBps("shop_main", "category_stationery")).toBe(10000);

    advanceSaveRuntimeBy(runtime, 60);
    expect(currentAbsMinute(runtime)).toBe(600);
    expect(runtime.weather.getInfluences()).toEqual([]);
    expect(runtime.getCurrentWeather().kind).toBe(runtime.getCurrentWeather().naturalKind);
    expect(wiredPolicy(runtime).spawnProbabilityMultiplierBps("shop_main")).toBe(springExpected(runtime, "category_drinks").spawn);
  });

  it("事件进行中存档→恢复：weather.influences 随 v3 恢复；同 pack 对账为 no-op；继续推进与未中断一致；事件结束回退", () => {
    const pack = packOf([weatherEvent({
      eventId: "event_weather_save_001", kind: "high_heat", priority: 500, durationMinutes: 120,
      effectsBefore: [{ type: "category_demand_multiplier", targetId: "category_drinks", value: 1.3 }],
    })]);
    const runtime = GameRuntime.createNewFromConfig(PRODUCTION_GAME_CONFIG, pack);
    stockShopForSales(runtime);
    advanceSaveRuntimeBy(runtime, 30); // 510：事件活动（480..600）
    const before = runtime.exportSaveSnapshot({ savedAt: SAVED_AT, saveId: "weather-event-save", uiSequences: SAVE_UI_SEQUENCES });
    expect(before.weather.influences.map((entry) => entry.influenceId)).toEqual(["weather_event:world_event_000001:1"]);
    expect(validateGameSaveSnapshot(clone(before), PRODUCTION_GAME_CONFIG)).toEqual(before);

    const restored = GameRuntime.restoreFromSave(clone(before), PRODUCTION_GAME_CONFIG, pack);
    expect(restored.getWeatherSnapshot()).toEqual(before.weather);
    expect(restored.weather.getInfluences()).toEqual(before.weather.influences);
    expect(restored.getCurrentWeather()).toEqual(runtime.getCurrentWeather());
    expect(restored.getCurrentWeather()).toMatchObject({ kind: "high_heat", source: "influence" });
    expect(wiredPolicy(restored).categoryDemandMultiplierBps("shop_main", "category_drinks")).toBe(16250);
    // 同一 pack 恢复后再次对账：幂等 unchanged。
    expect(restored.syncEventWeatherInfluences()).toEqual({ applied: [], removed: [], unchanged: ["weather_event:world_event_000001:1"] });
    expect(restored.getWeatherSnapshot()).toEqual(before.weather);

    // 恢复后继续推进 200 分钟（越过 600）：与未中断 runtime 完全一致。
    advanceSaveRuntimeBy(runtime, 200);
    advanceSaveRuntimeBy(restored, 200);
    expect(currentAbsMinute(restored)).toBe(710);
    expect(restored.getWeatherSnapshot()).toEqual(runtime.getWeatherSnapshot());
    expect(restored.weather.getInfluences()).toEqual([]);
    expect(restored.worldEvents.getActiveEventViews()).toEqual([]);
    expect(restored.worldEvents.getHistory().map((entry) => entry.eventId)).toEqual(["event_weather_save_001"]);
    expect(restored.getWeatherSnapshot().influences).toEqual([]);
    expect(restored.getCurrentWeather().kind).toBe(restored.getCurrentWeather().naturalKind);
    const afterOriginal = runtime.exportSaveSnapshot({ savedAt: SAVED_AT, saveId: "weather-event-after-original", uiSequences: SAVE_UI_SEQUENCES });
    const afterRestored = restored.exportSaveSnapshot({ savedAt: SAVED_AT, saveId: "weather-event-after-restored", uiSequences: SAVE_UI_SEQUENCES });
    expect(afterRestored.weather).toEqual(afterOriginal.weather);
    expect(afterRestored.worldEvents).toEqual(afterOriginal.worldEvents);
    expect(validateGameSaveSnapshot(clone(afterRestored), PRODUCTION_GAME_CONFIG)).toEqual(afterRestored);
  });

  it("恢复时事件包变化：事件被移除/效果改变时按 009C 语义对账（未知事件保留记录、忽略效果；不阻断读档）", () => {
    const pack = packOf([weatherEvent({ eventId: "event_weather_evolve_001", kind: "high_heat", priority: 500, durationMinutes: 120 })]);
    const runtime = GameRuntime.createNewFromConfig(PRODUCTION_GAME_CONFIG, pack);
    advanceSaveRuntimeBy(runtime, 30); // 510 事件活动
    const snapshot = runtime.exportSaveSnapshot({ savedAt: SAVED_AT, saveId: "weather-event-evolve", uiSequences: EMPTY_UI_SEQUENCES });
    expect(snapshot.weather.influences).toHaveLength(1);

    // 1) 新版事件包移除该事件：活动记录保留（未知 eventId），但其天气影响在恢复后对账中被移除，自然天气恢复。
    const restoredRemoved = GameRuntime.restoreFromSave(clone(snapshot), PRODUCTION_GAME_CONFIG, EMPTY_PACK);
    expect(restoredRemoved.worldEvents.exportSnapshot().activeEvents.map((entry) => entry.eventId)).toEqual(["event_weather_evolve_001"]);
    expect(restoredRemoved.worldEvents.getActiveWeatherEffects()).toEqual([]);
    expect(restoredRemoved.worldEvents.getActiveEventViews()).toEqual([]);
    expect(restoredRemoved.weather.getInfluences()).toEqual([]);
    expect(restoredRemoved.getCurrentWeather().kind).toBe(restoredRemoved.getCurrentWeather().naturalKind);
    expect(restoredRemoved.getCurrentWeather().source).toBe("natural");
    const repaired = restoredRemoved.exportSaveSnapshot({ savedAt: SAVED_AT, saveId: "weather-event-evolve-repaired", uiSequences: EMPTY_UI_SEQUENCES });
    expect(repaired.weather.influences).toEqual([]);
    expect(validateGameSaveSnapshot(clone(repaired), PRODUCTION_GAME_CONFIG)).toEqual(repaired);
    // 旧事件记录仍会按正常流程到期结束（不重抽/不清空世界事件历史）。
    advanceSaveRuntimeBy(restoredRemoved, 100);
    expect(restoredRemoved.worldEvents.getActiveEventViews()).toEqual([]);
    expect(restoredRemoved.worldEvents.getHistory().map((entry) => entry.eventId)).toEqual(["event_weather_evolve_001"]);

    // 2) 同一 eventId 的效果升级（high_heat → snow, priority 500 → 300）：恢复后旧影响被替换为新影响，天气随之更新。
    const changedPack = packOf([weatherEvent({ eventId: "event_weather_evolve_001", kind: "snow", priority: 300, durationMinutes: 120 })]);
    const restoredChanged = GameRuntime.restoreFromSave(clone(snapshot), PRODUCTION_GAME_CONFIG, changedPack);
    expect(restoredChanged.weather.getInfluences()).toEqual([{
      influenceId: "weather_event:world_event_000001:0", sourceId: "world_event_000001", kind: "snow",
      startsAtMinute: 480, endsAtMinute: 600, priority: 300,
    }]);
    expect(restoredChanged.getCurrentWeather()).toMatchObject({ kind: "snow", source: "influence" });
    expect(wiredPolicy(restoredChanged).categoryDemandMultiplierBps("shop_main", "category_food")).toBe(12000);
    const changed = restoredChanged.exportSaveSnapshot({ savedAt: SAVED_AT, saveId: "weather-event-evolve-changed", uiSequences: EMPTY_UI_SEQUENCES });
    expect(validateGameSaveSnapshot(clone(changed), PRODUCTION_GAME_CONFIG)).toEqual(changed);
  });

  it("旧六效果事件保持有效且不产生天气影响：事件倍率 × 天气/季节倍率；结束后只剩天气/季节", () => {
    const pack = packOf([{
      schemaVersion: 1, eventId: "event_legacy_effects_001", name: "旧效果事件", category: "market", description: "",
      priority: 55, durationMinutes: 120,
      trigger: { type: "scheduled", season: "spring", dayRange: [1, 1], startMinuteOfDay: 480, conditions: [] },
      effects: [
        { type: "category_demand_multiplier", targetId: "category_drinks", value: 1.3 },
        { type: "shop_footfall_multiplier", targetId: "shop_main", value: 0.9 },
      ],
      tags: ["legacy"], cooldownDays: 0,
    }]);
    const runtime = GameRuntime.createNewFromConfig(PRODUCTION_GAME_CONFIG, pack);
    expect(runtime.worldEvents.getActiveEventViews().map((view) => view.eventId)).toEqual(["event_legacy_effects_001"]);
    expect(runtime.worldEvents.getActiveWeatherEffects()).toEqual([]);
    expect(runtime.weather.getInfluences()).toEqual([]);
    expect(runtime.getCurrentWeather().source).toBe("natural");
    const kind = runtime.getCurrentWeather().kind;
    const expectedDrinks = combineWeatherBusinessBps(13000, getWeatherCategoryDemandBps(businessRules, kind, "category_drinks"), 10000);
    const expectedSpawn = withLayoutAttraction(runtime, combineWeatherBusinessBps(9000, getWeatherSpawnProbabilityBps(businessRules, kind)));
    expect(wiredPolicy(runtime).categoryDemandMultiplierBps("shop_main", "category_drinks")).toBe(expectedDrinks);
    expect(wiredPolicy(runtime).spawnProbabilityMultiplierBps("shop_main")).toBe(expectedSpawn);

    advanceSaveRuntimeBy(runtime, 120);
    expect(runtime.worldEvents.getActiveEventViews()).toEqual([]);
    expect(runtime.worldEvents.getCategoryDemandMultiplierBps("category_drinks")).toBe(10000);
    expect(runtime.weather.getInfluences()).toEqual([]);
    const naturalKind = runtime.getCurrentWeather().kind;
    expect(wiredPolicy(runtime).categoryDemandMultiplierBps("shop_main", "category_drinks")).toBe(getWeatherCategoryDemandBps(businessRules, naturalKind, "category_drinks"));
    expect(wiredPolicy(runtime).spawnProbabilityMultiplierBps("shop_main")).toBe(withLayoutAttraction(runtime, getWeatherSpawnProbabilityBps(businessRules, naturalKind)));
  });
});

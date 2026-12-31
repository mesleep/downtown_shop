import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { cloneDefaultWeatherRules } from "../../../assets/scripts/application/weather/DefaultWeatherRules";
import { GameSaveValidationError } from "../../../assets/scripts/application/save/GameSaveErrors";
import { validateGameSaveSnapshot } from "../../../assets/scripts/application/save/GameSaveSnapshotValidator";
import { GameRuntime } from "../../../assets/scripts/bootstrap/GameRuntime";
import { DEFAULT_CALENDAR_CONFIG } from "../../../assets/scripts/domain/time/GameCalendar";
import { SaveSlotStore } from "../../../assets/scripts/infrastructure/storage/SaveSlotStore";
import type { SaveStoragePort } from "../../../assets/scripts/infrastructure/storage/SaveStoragePort";
import { PRODUCTION_GAME_CONFIG } from "../../fixtures/config/ProductionConfigFixture";
import {
  advanceSaveRuntimeBy,
  currentAbsMinute,
  EMPTY_UI_SEQUENCES,
  SAVE_UI_SEQUENCES,
  stockShopForSales,
} from "../../fixtures/save/SaveRuntimeFixture";

const SAVED_AT = "2026-12-24T08:00:00.000Z";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

class MemorySaveStorage implements SaveStoragePort {
  public readonly values = new Map<string, string>();
  public read(key: string): string | null { return this.values.get(key) ?? null; }
  public write(key: string, value: string): void { this.values.set(key, value); }
  public remove(key: string): void { this.values.delete(key); }
}

function capture(runtime: GameRuntime, saveId: string, uiSequences = EMPTY_UI_SEQUENCES) {
  return runtime.exportSaveSnapshot({ savedAt: SAVED_AT, saveId, uiSequences });
}

describe("TASK-010A GameRuntime 天气接入：创建、查询、推进、存档恢复", () => {
  it("新运行时在初始分钟创建独立天气流，read-only 查询 API 与统一快照相互一致", () => {
    const runtime = GameRuntime.createNewFromConfig(PRODUCTION_GAME_CONFIG);
    expect(runtime.weather.getLastProcessedMinute()).toBe(480);
    expect(runtime.weather.getWindowSequence()).toBe(1);
    const snapshot = capture(runtime, "weather-int-new");
    expect(snapshot.schemaVersion).toBe(6);
    expect(snapshot.weather).toEqual(runtime.getWeatherSnapshot());
    expect(runtime.getWeatherSnapshot()).toEqual(runtime.weather.exportSnapshot());
    expect(runtime.getCurrentWeather()).toEqual(runtime.weather.getCurrentWeather());
    expect(runtime.getWeatherForecast()).toEqual(runtime.weather.getForecast());
    expect(runtime.getCurrentWeather()).toMatchObject({ atMinute: 480, remainingMinutes: snapshot.weather.current.endsAtMinute - 480, source: "natural", influenceId: null });
    expect(runtime.getWeatherForecast().entries.length).toBeGreaterThan(0);
    expect(runtime.getWeatherForecast().accuracy).toBe("exact");
    expect(snapshot.weather.forecast.length).toBe(runtime.getWeatherForecast().entries.length);
    expect(snapshot.weather.forecast[0]!.startsAtMinute).toBe(snapshot.weather.current.endsAtMinute);
    expect(validateGameSaveSnapshot(clone(snapshot), PRODUCTION_GAME_CONFIG)).toEqual(snapshot);

    // 恢复后与存档一致（不重抽），并重新暴露相同查询。
    const restored = GameRuntime.restoreFromSave(clone(snapshot), PRODUCTION_GAME_CONFIG);
    expect(restored.getWeatherSnapshot()).toEqual(snapshot.weather);
    expect(restored.getCurrentWeather()).toEqual(runtime.getCurrentWeather());
    expect(restored.getWeatherForecast()).toEqual(runtime.getWeatherForecast());
  });

  it("推进→统一存档→校验→恢复：天气/预报/独立 RNG 原样恢复；继续推进与未中断运行一致（无重抽）", () => {
    const runtime = GameRuntime.createNewFromConfig(PRODUCTION_GAME_CONFIG);
    stockShopForSales(runtime);
    advanceSaveRuntimeBy(runtime, 900);
    const before = capture(runtime, "weather-int-roundtrip", SAVE_UI_SEQUENCES);
    expect(before.weather.lastProcessedMinute).toBe(currentAbsMinute(runtime));
    expect(before.weather.windowSequence).toBeGreaterThan(1); // 已跨过多个自然窗口
    expect(before.weather.forecast.length).toBeGreaterThan(0);
    expect(before.worldEvents.lastProcessedMinute).toBe(currentAbsMinute(runtime));
    const validated = validateGameSaveSnapshot(clone(before), PRODUCTION_GAME_CONFIG);
    expect(validated).toEqual(before);
    expect(validated.weather).toEqual(runtime.getWeatherSnapshot());

    const restored = GameRuntime.restoreFromSave(clone(before), PRODUCTION_GAME_CONFIG);
    expect(restored.getWeatherSnapshot()).toEqual(before.weather);
    expect(restored.getWeatherSnapshot().rng).toEqual(before.weather.rng);
    expect(restored.getCurrentWeather()).toEqual(runtime.getCurrentWeather());
    expect(restored.getWeatherForecast()).toEqual(runtime.getWeatherForecast());
    expect(restored.session.getSnapshot().random).toEqual(before.session.random);
    expect(restored.worldEvents.exportSnapshot()).toEqual(before.worldEvents);

    // 同一份存档恢复两次结果一致（恢复不消费任何随机）。
    expect(GameRuntime.restoreFromSave(clone(before), PRODUCTION_GAME_CONFIG).getWeatherSnapshot()).toEqual(before.weather);
    // 恢复后继续推进：与从未中断的 runtime 完全一致（无重抽/无窗口错位）。
    advanceSaveRuntimeBy(runtime, 700);
    advanceSaveRuntimeBy(restored, 700);
    const afterOriginal = capture(runtime, "weather-int-after-original", SAVE_UI_SEQUENCES);
    const afterRestored = capture(restored, "weather-int-after-restored", SAVE_UI_SEQUENCES);
    expect(afterRestored.weather).toEqual(afterOriginal.weather);
    expect(afterRestored.worldEvents).toEqual(afterOriginal.worldEvents);
    expect(afterRestored.session.random).toEqual(afterOriginal.session.random);
    expect(afterRestored.weather.windowSequence).toBeGreaterThan(before.weather.windowSequence);
    expect(validateGameSaveSnapshot(clone(afterRestored), PRODUCTION_GAME_CONFIG)).toEqual(afterRestored);
  });

  it("独立随机流：天气推进不改变 Session RNG；顾客/事件消耗 Session RNG 也不改变天气序列", () => {
    const weatherOnly = GameRuntime.createNewFromConfig(PRODUCTION_GAME_CONFIG);
    const sessionRngBefore = weatherOnly.session.getSnapshot().random;
    weatherOnly.weather.advanceTo(480 + 2000);
    expect(weatherOnly.session.getSnapshot().random).toEqual(sessionRngBefore);
    expect(weatherOnly.session.getSnapshot().random.state).toBe(sessionRngBefore.state);
    weatherOnly.weather.advanceTo(480 + 2000); // no-op
    expect(weatherOnly.session.getSnapshot().random).toEqual(sessionRngBefore);

    // 另一局：先让顾客/事件随机流消耗大量 Session RNG（不推进天气），再推进天气到同一分钟。
    const mixed = GameRuntime.createNewFromConfig(PRODUCTION_GAME_CONFIG);
    mixed.session.advanceGameMinutes(2000);
    const abs = currentAbsMinute(mixed);
    mixed.worldEvents.advanceTo(abs);
    mixed.customerSimulation.advanceTo(abs);
    expect(mixed.session.getSnapshot().random).not.toEqual(sessionRngBefore);
    const weatherBeforeAdvance = mixed.getWeatherSnapshot();
    expect(weatherBeforeAdvance).toEqual(GameRuntime.createNewFromConfig(PRODUCTION_GAME_CONFIG).getWeatherSnapshot());
    // 同一初始种子/起点、不同 Session RNG 历史 → 天气序列完全相同。
    mixed.weather.advanceTo(abs);
    expect(mixed.getWeatherSnapshot()).toEqual(weatherOnly.getWeatherSnapshot());
    expect(mixed.getWeatherSnapshot().rng).toEqual(weatherOnly.getWeatherSnapshot().rng);
  });

  it("合法影响经统一存档持久化：恢复后继续强制天气；到期后与未中断运行一致", () => {
    const runtime = GameRuntime.createNewFromConfig(PRODUCTION_GAME_CONFIG);
    stockShopForSales(runtime);
    advanceSaveRuntimeBy(runtime, 100);
    const now = currentAbsMinute(runtime);
    const natural = runtime.weather.getNaturalWindow();
    const influenceEnd = Math.min(now + 30, natural.endsAtMinute);
    const forcedKind = natural.kind === "snow" ? "sunny" : "snow";
    expect(runtime.weather.applyInfluence({
      influenceId: "world_event:world_event_000001:0",
      sourceId: "world_event_000001",
      kind: forcedKind,
      startsAtMinute: now,
      endsAtMinute: influenceEnd,
      priority: 100,
    })).toBe("applied");
    expect(runtime.getCurrentWeather()).toMatchObject({ kind: forcedKind, source: "influence", influenceId: "world_event:world_event_000001:0" });
    const snapshot = capture(runtime, "weather-int-influence", SAVE_UI_SEQUENCES);
    expect(snapshot.weather.influences).toHaveLength(1);
    expect(validateGameSaveSnapshot(clone(snapshot), PRODUCTION_GAME_CONFIG).weather).toEqual(snapshot.weather);

    const restored = GameRuntime.restoreFromSave(clone(snapshot), PRODUCTION_GAME_CONFIG);
    expect(restored.getWeatherSnapshot().influences).toEqual(snapshot.weather.influences);
    expect(restored.getCurrentWeather()).toEqual(runtime.getCurrentWeather());
    expect(restored.getCurrentWeather().kind).toBe(forcedKind);

    // 推进越过影响结束：未中断与恢复后的两局天气一致，影响自动清除。
    advanceSaveRuntimeBy(runtime, 80);
    advanceSaveRuntimeBy(restored, 80);
    expect(runtime.getWeatherSnapshot().influences).toEqual([]);
    expect(restored.getWeatherSnapshot()).toEqual(runtime.getWeatherSnapshot());
    expect(restored.getWeatherSnapshot().current.kind).toBe(runtime.getWeatherSnapshot().current.kind);
    const after = capture(restored, "weather-int-influence-after", SAVE_UI_SEQUENCES);
    expect(validateGameSaveSnapshot(clone(after), PRODUCTION_GAME_CONFIG)).toEqual(after);
  });

  it("暂停不推进：手动暂停期间 advanceRealTime 返回 0，天气/快照不变；恢复后按绝对分钟对齐", () => {
    const runtime = GameRuntime.createNewFromConfig(PRODUCTION_GAME_CONFIG);
    advanceSaveRuntimeBy(runtime, 60);
    const before = capture(runtime, "weather-int-paused", EMPTY_UI_SEQUENCES);
    expect(runtime.toggleManualPause()).toBe(true);
    expect(runtime.isManualPauseActive()).toBe(true);
    expect(runtime.session.isPaused()).toBe(true);
    const pausedAdvance = runtime.session.advanceRealTime(10_000);
    expect(pausedAdvance.elapsedGameMinutes).toBe(0);
    // 与 GameBootstrap.update 一致：暂停分支在调用 weather.advanceTo 之前 return，因此这里不推进天气。
    expect(runtime.exportSaveSnapshot({ savedAt: SAVED_AT, saveId: "weather-int-paused", uiSequences: EMPTY_UI_SEQUENCES })).toEqual(before);
    expect(runtime.getWeatherSnapshot()).toEqual(before.weather);

    expect(runtime.toggleManualPause()).toBe(false);
    const resumed = runtime.session.advanceRealTime(625 * 5);
    expect(resumed.elapsedGameMinutes).toBe(5);
    runtime.weather.advanceTo(currentAbsMinute(runtime));
    expect(runtime.getWeatherSnapshot().lastProcessedMinute).toBe(currentAbsMinute(runtime));
    expect(() => runtime.weather.advanceTo(currentAbsMinute(runtime) - 1)).toThrow(/WEATHER_RUNTIME_TIME_REWIND/);
  });

  it("GameBootstrap 驱动顺序：暂停分支之后、顾客之前按同一绝对分钟推进天气，再对账事件天气影响，并加载/传递天气规则与新局显式粗格 profile", () => {
    const source = readFileSync(resolve(__dirname, "../../../assets/scripts/bootstrap/GameBootstrap.ts"), "utf8");
    const pauseIndex = source.indexOf("if (session.isPaused())");
    const eventsIndex = source.indexOf("runtime.worldEvents.advanceTo(absMinute)");
    const weatherIndex = source.indexOf("runtime.weather.advanceTo(absMinute)");
    const syncIndex = source.indexOf("runtime.syncEventWeatherInfluences()");
    const customerIndex = source.indexOf("runtime.customerSimulation.advanceTo(absMinute)");
    expect(pauseIndex).toBeGreaterThan(0);
    expect(eventsIndex).toBeGreaterThan(pauseIndex);
    expect(weatherIndex).toBeGreaterThan(eventsIndex);
    expect(syncIndex).toBeGreaterThan(weatherIndex);
    expect(customerIndex).toBeGreaterThan(syncIndex);
    // 场景切换/已有 runtime 时 loader 不重复调用，但新建/读档必须共用同一份天气规则。
    expect(source).toContain("loadCocosWeatherRules");
    expect(source).toContain("loadCocosWeatherBusinessRules");
    expect(source).toContain("createNewFromConfig(base.config, this.eventPackRaw, this.weatherRulesRaw, this.weatherBusinessRulesRaw, \"coarse80-v1\", \"physical-v1\",\"crowd-v1\",\"management-v1\",\"prepared-food-v1\",this.manualWorkMode(),this.soloStartMode(),this.scheduledWorkMode(),this.enduranceMode(),this.equipmentGrowthMode(),this.backroomLayoutMode(),this.backroomRestMode(),this.dailyOperationsMode(),this.procurementMode(),this.flexibleBackroomMode())");
    expect(source).toContain("restoreFromSave(loaded.snapshot, base.config, this.eventPackRaw, this.weatherRulesRaw, this.weatherBusinessRulesRaw)");
    expect(source).toContain("weatherRulesRaw: this.weatherRulesRaw");
  });

  it("自定义天气规则贯穿 create→validate→restore→SaveSlotStore：必须用与运行时相同的规则校验", () => {
    const customRules = cloneDefaultWeatherRules() as unknown as Record<string, any>;
    customRules.forecast = { horizonMinutes: 1440, maxEntries: 32 };
    customRules.kinds.sunny.label = "大晴天";
    customRules.rng.defaultSeed = 424242;
    const runtime = GameRuntime.createNewFromConfig(PRODUCTION_GAME_CONFIG, undefined, customRules);
    expect(runtime.getWeatherForecast().horizonMinutes).toBe(1440);
    expect(runtime.getWeatherForecast().entries.length).toBeGreaterThan(0);
    const snapshot = capture(runtime, "weather-int-custom-rules");
    expect(snapshot.weather.forecast.length).toBeLessThanOrEqual(32);

    // 内置默认规则（horizon 2880）与自定义规则快照不一致：明确拒绝，不静默用错规则。
    expect(() => validateGameSaveSnapshot(clone(snapshot), PRODUCTION_GAME_CONFIG)).toThrow(GameSaveValidationError);
    expect(validateGameSaveSnapshot(clone(snapshot), PRODUCTION_GAME_CONFIG, customRules)).toEqual(snapshot);
    const restored = GameRuntime.restoreFromSave(clone(snapshot), PRODUCTION_GAME_CONFIG, undefined, customRules);
    expect(restored.getWeatherSnapshot()).toEqual(snapshot.weather);
    expect(restored.getWeatherForecast()).toEqual(runtime.getWeatherForecast());
    expect(restored.getCurrentWeather().label).toBe(runtime.getCurrentWeather().label);
    expect(() => GameRuntime.restoreFromSave(clone(snapshot), PRODUCTION_GAME_CONFIG)).toThrow(GameSaveValidationError);

    const storage = new MemorySaveStorage();
    const forum = new SaveSlotStore(storage, PRODUCTION_GAME_CONFIG, { weatherRulesRaw: customRules });
    expect(forum.save(clone(snapshot)).metadata.saveId).toBe(snapshot.saveId);
    expect(forum.load().snapshot).toEqual(snapshot);
    const builtinStore = new SaveSlotStore(new MemorySaveStorage(), PRODUCTION_GAME_CONFIG);
    expect(() => builtinStore.save(clone(snapshot))).toThrow(/INVALID_SAVE_SECTION|forecast|weather/i);
  });

  it("天气使用配置日历的季边界（28 日/季）：推进跨季时新自然窗口从夏季开始并遵循夏季权重", () => {
    const runtime = GameRuntime.createNewFromConfig(PRODUCTION_GAME_CONFIG);
    const summerStart = 28 * 1440;
    // 推进到夏季开始 2000 分钟后：自然窗口最长 600 分钟，当前自然窗口必定从夏季内开始。
    runtime.weather.advanceTo(summerStart + 2000);
    const window = runtime.weather.getNaturalWindow();
    expect(window.startsAtMinute).toBeGreaterThanOrEqual(summerStart);
    expect(window.startsAtMinute).toBeLessThanOrEqual(summerStart + 2000);
    expect(DEFAULT_CALENDAR_CONFIG.daysPerSeason).toBe(28);
    expect(PRODUCTION_GAME_CONFIG.getBalance().calendar.daysPerSeason).toBe(28);
    // 判定为第 2 季（夏季，1-based 季节索引 1）：自然窗口 start 落在既有日历的夏季范围。
    const dayIndex = Math.floor(window.startsAtMinute / 1440);
    expect(Math.floor(dayIndex / 28)).toBe(1);
    expect(runtime.getCurrentWeather().naturalKind).not.toBe("snow"); // 夏季雪权重 0
    expect(runtime.getWeatherSnapshot().naturalWindow.startsAtMinute).toBeGreaterThanOrEqual(summerStart);
  });
});

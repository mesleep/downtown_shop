import { describe, expect, it } from "vitest";
import { cloneDefaultWeatherRules } from "../../../assets/scripts/application/weather/DefaultWeatherRules";
import {
  createEventWeatherInfluence,
  EVENT_WEATHER_INFLUENCE_PREFIX,
  EventWeatherInfluenceAdapter,
  WeatherInfluenceAdapterError,
  type EventWeatherEffect,
} from "../../../assets/scripts/application/weather/WeatherInfluenceAdapter";
import { WeatherRuntime } from "../../../assets/scripts/application/weather/WeatherRuntime";
import { DEFAULT_CALENDAR_CONFIG } from "../../../assets/scripts/domain/time/GameCalendar";
import { WeatherInfluenceValidationError } from "../../../assets/scripts/domain/weather/WeatherInfluence";
import { createWeatherSeasonResolver } from "../../../assets/scripts/domain/weather/WeatherSeason";

const rules = cloneDefaultWeatherRules();
const seasonAt = createWeatherSeasonResolver(DEFAULT_CALENDAR_CONFIG);
const START = 480;
const SEED = 12345;

function newRuntime(): WeatherRuntime {
  return WeatherRuntime.createNew({ rules, seasonAt, startMinute: START, initialSeed: SEED });
}

function effect(partial: Partial<EventWeatherEffect> = {}): EventWeatherEffect {
  return {
    eventInstanceId: "world_event_000001",
    effectIndex: 0,
    kind: "light_rain",
    startsAtMinute: START,
    endsAtMinute: START + 20,
    priority: 50,
    ...partial,
  };
}

describe("TASK-010A 事件→天气适配器（010C 窄接口）", () => {
  it("createEventWeatherInfluence 生成确定性 ID：weather_event:<instanceId>:<effectIndex>", () => {
    const mapped = createEventWeatherInfluence(effect({ effectIndex: 2 }));
    expect(EVENT_WEATHER_INFLUENCE_PREFIX).toBe("weather_event:");
    expect(mapped).toEqual({
      influenceId: "weather_event:world_event_000001:2",
      sourceId: "world_event_000001",
      kind: "light_rain",
      startsAtMinute: START,
      endsAtMinute: START + 20,
      priority: 50,
    });
    expect(createEventWeatherInfluence(effect({ effectIndex: 2 }))).toEqual(mapped);
    expect(() => createEventWeatherInfluence(effect({ eventInstanceId: "BAD ID" }))).toThrow(WeatherInfluenceAdapterError);
    expect(() => createEventWeatherInfluence(effect({ effectIndex: -1 }))).toThrow(WeatherInfluenceAdapterError);
    expect(() => createEventWeatherInfluence(effect({ effectIndex: 1.5 }))).toThrow(WeatherInfluenceAdapterError);
  });

  it("sync 把活动事件天气效果写入唯一的 WeatherRuntime 状态：当前天气被覆盖、影响带 source/priority/有效期", () => {
    const runtime = newRuntime();
    const adapter = new EventWeatherInfluenceAdapter(runtime);
    const natural = runtime.getNaturalWindow();
    const result = adapter.sync([effect()]);
    expect(result).toEqual({ applied: ["weather_event:world_event_000001:0"], removed: [], unchanged: [] });
    expect(runtime.getInfluences()).toEqual([{
      influenceId: "weather_event:world_event_000001:0",
      sourceId: "world_event_000001",
      kind: "light_rain",
      startsAtMinute: START,
      endsAtMinute: START + 20,
      priority: 50,
    }]);
    expect(runtime.getCurrentWeather()).toMatchObject({
      kind: "light_rain", source: "influence", influenceId: "weather_event:world_event_000001:0",
      startsAtMinute: START, endsAtMinute: START + 20, naturalKind: natural.kind,
    });
    expect(runtime.getNaturalWindow()).toEqual(natural); // 自然基线未被改写
  });

  it("sync 幂等：重复调用 unchanged、不重复影响；对同一投影顺序无关", () => {
    const runtime = newRuntime();
    const adapter = new EventWeatherInfluenceAdapter(runtime);
    const effects = [
      effect({ effectIndex: 0, kind: "light_rain", endsAtMinute: START + 20 }),
      effect({ effectIndex: 1, kind: "cloudy", endsAtMinute: START + 15, priority: 10 }),
    ];
    const first = adapter.sync(effects);
    expect(first.applied).toEqual(["weather_event:world_event_000001:0", "weather_event:world_event_000001:1"]);
    expect(first.removed).toEqual([]);
    const snapshot = runtime.exportSnapshot();
    const second = adapter.sync(effects);
    expect(second).toEqual({
      applied: [],
      removed: [],
      unchanged: ["weather_event:world_event_000001:0", "weather_event:world_event_000001:1"],
    });
    expect(runtime.exportSnapshot()).toEqual(snapshot);
    // 逆序投影：same desired set → no-op，状态不变。
    expect(adapter.sync([...effects].reverse())).toEqual(second);
    expect(runtime.exportSnapshot()).toEqual(snapshot);
  });

  it("事件结束（投影消失）→ 移除其影响并回退自然天气；其它来源的合法影响不受影响", () => {
    const runtime = newRuntime();
    const adapter = new EventWeatherInfluenceAdapter(runtime);
    // 非事件来源（例如 TASK-010C 的任务/手动影响）不在适配器管理范围，必须保留。
    runtime.applyInfluence({
      influenceId: "manual_other_001", sourceId: "manual_other", kind: "cloudy",
      startsAtMinute: START, endsAtMinute: START + 20, priority: 5,
    });
    const natural = runtime.getNaturalWindow();
    adapter.sync([effect({ kind: "heavy_rain", priority: 50 })]);
    expect(runtime.getCurrentWeather().kind).toBe("heavy_rain");

    const cleared = adapter.sync([]);
    expect(cleared.removed).toEqual(["weather_event:world_event_000001:0"]);
    expect(runtime.getInfluences().map((entry) => entry.influenceId)).toEqual(["manual_other_001"]);
    expect(runtime.getCurrentWeather()).toMatchObject({ kind: "cloudy", influenceId: "manual_other_001" });
    expect(runtime.getNaturalWindow()).toEqual(natural);
    expect(adapter.sync([])).toEqual({ applied: [], removed: [], unchanged: [] });
  });

  it("事件效果变化（同 influenceId 不同字段）：先替换旧影响再应用新影响；当前天气/预报使用新值", () => {
    const runtime = newRuntime();
    const adapter = new EventWeatherInfluenceAdapter(runtime);
    adapter.sync([effect({ kind: "light_rain" })]);
    const before = runtime.exportSnapshot();
    expect(before.influences[0]!.kind).toBe("light_rain");
    const changed = adapter.sync([effect({ kind: "snow", priority: 80 })]);
    expect(changed.removed).toEqual(["weather_event:world_event_000001:0"]);
    expect(changed.applied).toEqual(["weather_event:world_event_000001:0"]);
    expect(runtime.getInfluences()).toEqual([{
      influenceId: "weather_event:world_event_000001:0", sourceId: "world_event_000001", kind: "snow",
      startsAtMinute: START, endsAtMinute: START + 20, priority: 80,
    }]);
    expect(runtime.getCurrentWeather().kind).toBe("snow");

    // 把变化后的状态读档恢复，再用同一投影 sync：幂等、无需重建适配器状态。
    const restored = WeatherRuntime.restoreFromSnapshot(runtime.exportSnapshot(), { rules, seasonAt });
    const restoredAdapter = new EventWeatherInfluenceAdapter(restored);
    const replayed = restoredAdapter.sync([effect({ kind: "snow", priority: 80 })]);
    expect(replayed).toEqual({ applied: [], removed: [], unchanged: ["weather_event:world_event_000001:0"] });
    expect(restored.exportSnapshot()).toEqual(runtime.exportSnapshot());
  });

  it("多个事件实例的影响按 priority 竞争；字典序 tie-break 与 Runtime 一致；投影顺序不影响结果", () => {
    const effects = [
      effect({ eventInstanceId: "world_event_000002", effectIndex: 0, kind: "snow", priority: 20 }),
      effect({ eventInstanceId: "world_event_000001", effectIndex: 0, kind: "heavy_rain", priority: 30 }),
      effect({ eventInstanceId: "world_event_000003", effectIndex: 0, kind: "cloudy", priority: 30 }),
    ];
    const forward = newRuntime();
    const reverse = newRuntime();
    const adapterA = new EventWeatherInfluenceAdapter(forward);
    const adapterB = new EventWeatherInfluenceAdapter(reverse);
    adapterA.sync(effects);
    adapterB.sync([...effects].reverse());
    expect(forward.exportSnapshot()).toEqual(reverse.exportSnapshot());
    // priority 30 中 world_event_000001 的 influenceId 字典序更小 → 胜出。
    expect(forward.getCurrentWeather()).toMatchObject({ kind: "heavy_rain", influenceId: "weather_event:world_event_000001:0" });
    expect(forward.getInfluences().map((entry) => entry.influenceId)).toEqual([
      "weather_event:world_event_000001:0",
      "weather_event:world_event_000002:0",
      "weather_event:world_event_000003:0",
    ]);
    // 高 priority 事件离开后，次高接管。
    adapterA.sync(effects.filter((entry) => entry.eventInstanceId !== "world_event_000001"));
    expect(forward.getCurrentWeather()).toMatchObject({ kind: "cloudy", influenceId: "weather_event:world_event_000003:0" });
  });

  it("已到期的 desired 效果被跳过（不因过期事件崩驱动），对应自有影响被清理", () => {
    const runtime = newRuntime();
    const adapter = new EventWeatherInfluenceAdapter(runtime);
    adapter.sync([effect()]);
    runtime.advanceTo(START + 20); // 影响在 20 分钟处已由 runtime 自动移除
    expect(runtime.getInfluences()).toEqual([]);
    const result = adapter.sync([effect()]); // 010C 若在事件结束后仍投影旧效果（已到期）也不抛错
    expect(result.applied).toEqual([]);
    expect(runtime.getInfluences()).toEqual([]);

    // 已存在但过期的自有影响（手工构造）也会被移除；过期影响不会再写回。
    const staleRuntime = newRuntime();
    const staleAdapter = new EventWeatherInfluenceAdapter(staleRuntime);
    staleAdapter.sync([effect()]);
    staleRuntime.advanceTo(START + 5);
    const expiredEffect = effect({ endsAtMinute: START + 5 });
    const cleaned = staleAdapter.sync([expiredEffect]);
    expect(cleaned.removed).toEqual(["weather_event:world_event_000001:0"]);
    expect(staleRuntime.getInfluences()).toEqual([]);
  });

  it("拒绝重复投影（同一 eventInstanceId+effectIndex 冲突）与非法效果字段", () => {
    const runtime = newRuntime();
    const adapter = new EventWeatherInfluenceAdapter(runtime);
    expect(() => adapter.sync([effect(), effect({ kind: "snow" })])).toThrow(WeatherInfluenceAdapterError);
    expect(runtime.getInfluences()).toEqual([]);
    expect(() => adapter.sync([effect({ kind: "tornado" as never })])).toThrow(WeatherInfluenceValidationError);
    expect(() => adapter.sync([effect({ startsAtMinute: START + 20, endsAtMinute: START + 20 })])).toThrow(WeatherInfluenceValidationError);
    expect(() => adapter.sync([effect({ priority: -1 })])).toThrow(WeatherInfluenceValidationError);
    expect(runtime.getInfluences()).toEqual([]);
    // 事件 ID 非稳定键 → 适配器错误（不会写入非法 sourceId/influenceId）。
    expect(() => adapter.sync([effect({ eventInstanceId: "World Event 1" })])).toThrow(WeatherInfluenceAdapterError);
  });

  it("适配器只管理 weather_event: 前缀：手工合法影响（其它前缀）不被 sync([]) 清除", () => {
    const runtime = newRuntime();
    const adapter = new EventWeatherInfluenceAdapter(runtime);
    runtime.applyInfluence({
      influenceId: "manual_keep_001", sourceId: "manual_keep", kind: "cloudy",
      startsAtMinute: START, endsAtMinute: START + 20, priority: 1,
    });
    adapter.sync([effect()]);
    expect(runtime.getInfluences()).toHaveLength(2);
    adapter.sync([]);
    expect(runtime.getInfluences().map((entry) => entry.influenceId)).toEqual(["manual_keep_001"]);
    // 自定义 owned 判定可用于其它命名空间。
    const customAdapter = new EventWeatherInfluenceAdapter(runtime, (entry) => entry.influenceId.startsWith("manual_keep_"));
    const customCleared = customAdapter.sync([]);
    expect(customCleared.removed).toEqual(["manual_keep_001"]);
    expect(runtime.getInfluences()).toEqual([]);
  });
});

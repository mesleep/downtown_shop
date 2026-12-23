import { describe, expect, it } from "vitest";
import { cloneDefaultWeatherRules } from "../../../assets/scripts/application/weather/DefaultWeatherRules";
import { WeatherRuntime } from "../../../assets/scripts/application/weather/WeatherRuntime";
import { XorShift32Random } from "../../../assets/scripts/domain/random/DeterministicRandom";
import { DEFAULT_CALENDAR_CONFIG } from "../../../assets/scripts/domain/time/GameCalendar";
import { rollWeatherNaturalWindow } from "../../../assets/scripts/domain/weather/WeatherRandom";
import { createWeatherSeasonResolver } from "../../../assets/scripts/domain/weather/WeatherSeason";
import {
  collectEffectivePiecesForWindow,
  computeCurrentWeatherWindow,
  computeWeatherForecast,
  effectiveWeatherKindAt,
  winningInfluenceAt,
} from "../../../assets/scripts/domain/weather/WeatherTimeline";
import type {
  WeatherInfluence,
  WeatherNaturalWindow,
  WeatherRules,
} from "../../../assets/scripts/domain/weather/WeatherTypes";

const rules = cloneDefaultWeatherRules();
const seasonAt = createWeatherSeasonResolver(DEFAULT_CALENDAR_CONFIG);

function influence(partial: Partial<WeatherInfluence> & Pick<WeatherInfluence, "influenceId" | "kind">): WeatherInfluence {
  return {
    sourceId: "world_event_000001",
    startsAtMinute: 0,
    endsAtMinute: 100,
    priority: 10,
    ...partial,
  };
}

const sunnyNatural: WeatherNaturalWindow = { kind: "sunny", startsAtMinute: 0, endsAtMinute: 300 };

describe("TASK-010A 影响优先级与生效天气", () => {
  it("无活动影响回退自然窗口 kind；活动区间左闭右开 [start, end)", () => {
    expect(winningInfluenceAt(0, [])).toBeNull();
    expect(effectiveWeatherKindAt(10, sunnyNatural, [])).toBe("sunny");
    const active = influence({ influenceId: "weather_event:a:0", kind: "light_rain", startsAtMinute: 100, endsAtMinute: 200 });
    expect(winningInfluenceAt(99, [active])).toBeNull();
    expect(winningInfluenceAt(100, [active])?.influenceId).toBe("weather_event:a:0");
    expect(winningInfluenceAt(199, [active])?.influenceId).toBe("weather_event:a:0");
    expect(winningInfluenceAt(200, [active])).toBeNull();
    expect(effectiveWeatherKindAt(150, sunnyNatural, [active])).toBe("light_rain");
    expect(effectiveWeatherKindAt(200, sunnyNatural, [active])).toBe("sunny");
  });

  it("priority 大者胜；同 priority 时 influenceId 字典序小者胜（与插入顺序无关）", () => {
    const low = influence({ influenceId: "weather_event:a:0", kind: "light_rain", priority: 10, startsAtMinute: 50, endsAtMinute: 250 });
    const high = influence({ influenceId: "weather_event:z:0", kind: "snow", priority: 20, startsAtMinute: 100, endsAtMinute: 150 });
    expect(winningInfluenceAt(120, [low, high])?.influenceId).toBe("weather_event:z:0");
    expect(winningInfluenceAt(120, [high, low])?.influenceId).toBe("weather_event:z:0");
    expect(winningInfluenceAt(160, [low, high])?.influenceId).toBe("weather_event:a:0");
    expect(winningInfluenceAt(60, [low, high])?.influenceId).toBe("weather_event:a:0");

    const samePriorityB = influence({ influenceId: "weather_event:b:0", kind: "heavy_rain", priority: 10, startsAtMinute: 50, endsAtMinute: 250 });
    // a:0 与 b:0 同 priority：a 字典序更小，无论数组顺序/开始时间。
    for (const ordered of [[low, samePriorityB], [samePriorityB, low]]) {
      expect(winningInfluenceAt(120, ordered)?.kind).toBe("light_rain");
    }
    // 同 priority 但 a 已结束时 b 仍生效
    expect(winningInfluenceAt(260, [low, samePriorityB])).toBeNull();
  });
});

describe("TASK-010A 当前生效段（自然窗口 × 影响边界）", () => {
  it("无影响时当前段等于自然窗口", () => {
    expect(computeCurrentWeatherWindow(sunnyNatural, [], 0)).toEqual({ kind: "sunny", startsAtMinute: 0, endsAtMinute: 300 });
    expect(computeCurrentWeatherWindow(sunnyNatural, [], 150)).toEqual({ kind: "sunny", startsAtMinute: 0, endsAtMinute: 300 });
    expect(computeCurrentWeatherWindow(sunnyNatural, [], 299)).toEqual({ kind: "sunny", startsAtMinute: 0, endsAtMinute: 300 });
  });

  it("影响覆盖当前时：段起点被影响 start 截断、终点被影响 end 或自然窗口 end 截断", () => {
    const future = influence({ influenceId: "weather_event:f:0", kind: "light_rain", startsAtMinute: 100, endsAtMinute: 200 });
    // 影响尚未开始：当前段在本窗口内延伸至影响开始边界（天气将在 100 改变）。
    expect(computeCurrentWeatherWindow(sunnyNatural, [future], 50)).toEqual({ kind: "sunny", startsAtMinute: 0, endsAtMinute: 100 });
    // 影响生效中：段 = [start, end)。
    expect(computeCurrentWeatherWindow(sunnyNatural, [future], 150)).toEqual({ kind: "light_rain", startsAtMinute: 100, endsAtMinute: 200 });
    // 影响结束后回到自然 kind：段 = [影响结束, 自然窗口结束)。
    expect(computeCurrentWeatherWindow(sunnyNatural, [future], 250)).toEqual({ kind: "sunny", startsAtMinute: 200, endsAtMinute: 300 });
    // 边界分钟归属右侧段（左闭右开）。
    expect(computeCurrentWeatherWindow(sunnyNatural, [future], 100)).toEqual({ kind: "light_rain", startsAtMinute: 100, endsAtMinute: 200 });
    expect(computeCurrentWeatherWindow(sunnyNatural, [future], 200)).toEqual({ kind: "sunny", startsAtMinute: 200, endsAtMinute: 300 });
  });

  it("跨整个自然窗口的影响不会越出自然窗口边界；当前段仍以自然窗口为上限", () => {
    const long = influence({ influenceId: "weather_event:long:0", kind: "heavy_rain", startsAtMinute: 0, endsAtMinute: 5000 });
    expect(computeCurrentWeatherWindow(sunnyNatural, [long], 150)).toEqual({ kind: "heavy_rain", startsAtMinute: 0, endsAtMinute: 300 });
    const startsBefore = influence({ influenceId: "weather_event:early:0", kind: "cloudy", startsAtMinute: 0, endsAtMinute: 120 });
    expect(computeCurrentWeatherWindow(sunnyNatural, [startsBefore], 30)).toEqual({ kind: "cloudy", startsAtMinute: 0, endsAtMinute: 120 });
    expect(computeCurrentWeatherWindow(sunnyNatural, [startsBefore], 130)).toEqual({ kind: "sunny", startsAtMinute: 120, endsAtMinute: 300 });
  });

  it("多个影响：高 priority 决定 kind，但其边界也受其它影响起止切分；kind 相同仍保留决策边界", () => {
    const low = influence({ influenceId: "weather_event:a:0", kind: "light_rain", priority: 10, startsAtMinute: 50, endsAtMinute: 250 });
    const high = influence({ influenceId: "weather_event:b:0", kind: "snow", priority: 20, startsAtMinute: 100, endsAtMinute: 150 });
    expect(computeCurrentWeatherWindow(sunnyNatural, [low, high], 75)).toEqual({ kind: "light_rain", startsAtMinute: 50, endsAtMinute: 100 });
    expect(computeCurrentWeatherWindow(sunnyNatural, [low, high], 120)).toEqual({ kind: "snow", startsAtMinute: 100, endsAtMinute: 150 });
    expect(computeCurrentWeatherWindow(sunnyNatural, [low, high], 160)).toEqual({ kind: "light_rain", startsAtMinute: 150, endsAtMinute: 250 });
    expect(computeCurrentWeatherWindow(sunnyNatural, [low, high], 260)).toEqual({ kind: "sunny", startsAtMinute: 250, endsAtMinute: 300 });

    // 低优先级影响与自然 kind 相同（cloudy）时也保留其 start 边界：段仍从 50 开始。
    const naturalCloudy: WeatherNaturalWindow = { kind: "cloudy", startsAtMinute: 0, endsAtMinute: 300 };
    const sameKind = influence({ influenceId: "weather_event:cloudy:0", kind: "cloudy", priority: 5, startsAtMinute: 50, endsAtMinute: 100 });
    expect(computeCurrentWeatherWindow(naturalCloudy, [sameKind], 75)).toEqual({ kind: "cloudy", startsAtMinute: 50, endsAtMinute: 100 });
    expect(computeCurrentWeatherWindow(naturalCloudy, [sameKind], 150)).toEqual({ kind: "cloudy", startsAtMinute: 100, endsAtMinute: 300 });
  });

  it("分钟不在自然窗口内时显式报错（不静默回退）", () => {
    expect(() => computeCurrentWeatherWindow(sunnyNatural, [], 300)).toThrow(/WEATHER_TIMELINE_WINDOW_MISMATCH/);
    expect(() => computeCurrentWeatherWindow(sunnyNatural, [], -1)).toThrow(/WEATHER_TIMELINE_WINDOW_MISMATCH/);
    expect(() => collectEffectivePiecesForWindow(sunnyNatural, [], 300)).toThrow(/WEATHER_TIMELINE_WINDOW_MISMATCH/);
  });

  it("collectEffectivePiecesForWindow 从 fromMinute 起切出连续生效段", () => {
    const future = influence({ influenceId: "weather_event:f:0", kind: "light_rain", startsAtMinute: 100, endsAtMinute: 200 });
    expect(collectEffectivePiecesForWindow(sunnyNatural, [future], 50)).toEqual([
      { kind: "sunny", startsAtMinute: 50, endsAtMinute: 100 },
      { kind: "light_rain", startsAtMinute: 100, endsAtMinute: 200 },
      { kind: "sunny", startsAtMinute: 200, endsAtMinute: 300 },
    ]);
    // 起点正好在影响边界：边界归右侧段。
    expect(collectEffectivePiecesForWindow(sunnyNatural, [future], 100)).toEqual([
      { kind: "light_rain", startsAtMinute: 100, endsAtMinute: 200 },
      { kind: "sunny", startsAtMinute: 200, endsAtMinute: 300 },
    ]);
  });
});

describe("TASK-010A 确定性精确预报", () => {
  function rngAfterWindow(): ReturnType<XorShift32Random["snapshot"]> {
    // 模拟“当前自然窗口已抽完”的 RNG 状态：先消费两次。
    const rng = XorShift32Random.fromSeed(123456789);
    rng.nextUint32();
    rng.nextUint32();
    return rng.snapshot();
  }

  it("预报首段接在当前段尾部、段间首尾相接、不消费真实 RNG 状态（纯函数）", () => {
    const rngState = rngAfterWindow();
    const before = JSON.stringify(rngState);
    const forecast = computeWeatherForecast({
      naturalWindow: sunnyNatural,
      rng: rngState,
      influences: [],
      lastProcessedMinute: 150,
      rules,
      seasonAt,
    });
    expect(JSON.stringify(rngState)).toBe(before);
    expect(forecast.length).toBeGreaterThan(0);
    expect(forecast[0]!.startsAtMinute).toBe(300);
    for (let index = 1; index < forecast.length; index += 1) {
      expect(forecast[index]!.startsAtMinute).toBe(forecast[index - 1]!.endsAtMinute);
    }
    // 与独立克隆 RNG 手工推演的下一自然窗口一致。
    const clone = XorShift32Random.fromSnapshot(rngState);
    const next = rollNextWindow(clone, 300);
    expect(forecast[0]).toEqual({ kind: next.kind, startsAtMinute: 300, endsAtMinute: next.endsAtMinute });
    // 同输入重复计算完全一致。
    expect(computeWeatherForecast({ naturalWindow: sunnyNatural, rng: rngState, influences: [], lastProcessedMinute: 150, rules, seasonAt })).toEqual(forecast);
  });

  function rollNextWindow(rng: XorShift32Random, startMinute: number): WeatherNaturalWindow {
    // 测试侧独立复算（不经过 computeWeatherForecast）。
    return rollWeatherNaturalWindow(rng, startMinute, rules, seasonAt);
  }

  it("horizon 规则：只纳入 start <= now+horizon 的段，最后一段可越过 horizon；默认 2880 分钟覆盖至少 2 天", () => {
    const forecast = computeWeatherForecast({
      naturalWindow: sunnyNatural,
      rng: rngAfterWindow(),
      influences: [],
      lastProcessedMinute: 0,
      rules,
      seasonAt,
    });
    const horizonEnd = 0 + rules.forecast.horizonMinutes;
    expect(forecast.length).toBeGreaterThan(0);
    for (const entry of forecast) {
      expect(entry.startsAtMinute).toBeLessThanOrEqual(horizonEnd);
      expect(entry.endsAtMinute).toBeGreaterThan(entry.startsAtMinute);
    }
    const last = forecast[forecast.length - 1]!;
    expect(last.endsAtMinute).toBeGreaterThan(horizonEnd);
    expect(forecast.length).toBeLessThanOrEqual(rules.forecast.maxEntries);
    // 覆盖 [current.end, horizon] 的连续计划，无空洞。
    expect(forecast[0]!.startsAtMinute).toBe(300);
  });

  it("horizon 小于当前剩余窗口时可为空（不虚构变化）；按 start 精确截断", () => {
    const shortRules: WeatherRules = { ...cloneDefaultWeatherRules(), forecast: { horizonMinutes: 60, maxEntries: 64 } };
    // 当前自然窗口到 300，horizon 只到 60：没有任何未来段在 horizon 内开始。
    expect(computeWeatherForecast({ naturalWindow: sunnyNatural, rng: rngAfterWindow(), influences: [], lastProcessedMinute: 0, rules: shortRules, seasonAt })).toEqual([]);
    // 若当前段在 30 结束，则 [30, ...] 的首段可纳入；之后段若 start > 60 被排除。
    const shortNatural: WeatherNaturalWindow = { kind: "sunny", startsAtMinute: 0, endsAtMinute: 30 };
    const forecast = computeWeatherForecast({ naturalWindow: shortNatural, rng: rngAfterWindow(), influences: [], lastProcessedMinute: 10, rules: shortRules, seasonAt });
    expect(forecast.length).toBeGreaterThan(0);
    expect(forecast[0]!.startsAtMinute).toBe(30);
    expect(forecast[0]!.startsAtMinute).toBeLessThanOrEqual(70);
    for (const entry of forecast) expect(entry.startsAtMinute).toBeLessThanOrEqual(70);
    const last = forecast[forecast.length - 1]!;
    expect(last.endsAtMinute).toBeGreaterThan(70);
  });

  it("maxEntries 上限：规则截断时预报仍连续、确定性", () => {
    const cappedRules: WeatherRules = { ...cloneDefaultWeatherRules(), forecast: { horizonMinutes: 2880, maxEntries: 2 } };
    const forecast = computeWeatherForecast({
      naturalWindow: sunnyNatural,
      rng: rngAfterWindow(),
      influences: [],
      lastProcessedMinute: 0,
      rules: cappedRules,
      seasonAt,
    });
    expect(forecast).toHaveLength(2);
    expect(forecast[0]!.startsAtMinute).toBe(300);
    expect(forecast[1]!.startsAtMinute).toBe(forecast[0]!.endsAtMinute);
    expect(forecast[1]!.endsAtMinute).toBeLessThanOrEqual(2880);
    const horizonRules: WeatherRules = { ...cloneDefaultWeatherRules(), forecast: { horizonMinutes: 2880, maxEntries: 1 } };
    expect(computeWeatherForecast({ naturalWindow: sunnyNatural, rng: rngAfterWindow(), influences: [], lastProcessedMinute: 0, rules: horizonRules, seasonAt })).toHaveLength(1);
  });

  it("预报包含已登记未来影响：当前段按边界切分、后续段 kind 被影响覆盖并在到期后回到自然 kind", () => {
    // 自然 sunny [0,300)；影响 light_rain [100,500)。
    const rain = influence({ influenceId: "weather_event:rain:0", kind: "light_rain", startsAtMinute: 100, endsAtMinute: 500, priority: 30 });
    const forecast = computeWeatherForecast({
      naturalWindow: sunnyNatural,
      rng: rngAfterWindow(),
      influences: [rain],
      lastProcessedMinute: 50,
      rules,
      seasonAt,
    });
    // now=50：当前段 [0,100) sunny；预报先列 [100,300) light_rain。
    expect(computeCurrentWeatherWindow(sunnyNatural, [rain], 50)).toEqual({ kind: "sunny", startsAtMinute: 0, endsAtMinute: 100 });
    expect(forecast[0]).toEqual({ kind: "light_rain", startsAtMinute: 100, endsAtMinute: 300 });
    // 下一自然窗口从 300 开始；影响持续到 500，之后恢复该自然窗口自己的 kind。
    const nextNatural = rollNextWindow(XorShift32Random.fromSnapshot(rngAfterWindow()), 300);
    const nextEnd = nextNatural.endsAtMinute;
    expect(forecast[1]!.startsAtMinute).toBe(300);
    if (nextEnd <= 500) {
      // 该自然窗口完全落在影响内：整段 light_rain；再下一段 start=nextEnd 仍在影响内。
      expect(forecast[1]).toEqual({ kind: "light_rain", startsAtMinute: 300, endsAtMinute: nextEnd });
      expect(forecast[2]!.startsAtMinute).toBe(nextEnd);
      expect(forecast[2]!.kind).toBe("light_rain");
    } else {
      expect(forecast[1]).toEqual({ kind: "light_rain", startsAtMinute: 300, endsAtMinute: 500 });
      expect(forecast[2]).toEqual({ kind: nextNatural.kind, startsAtMinute: 500, endsAtMinute: nextEnd });
    }
  });

  it("预报使用 RNG 克隆推演：同一 rng 状态下，多次预报不会消耗/改变真实 runtime 的随机状态", () => {
    const runtime = WeatherRuntime.createNew({ rules, seasonAt, startMinute: 480, initialSeed: 20261224 });
    const before = runtime.exportSnapshot();
    runtime.getForecast();
    runtime.getForecast();
    expect(runtime.exportSnapshot()).toEqual(before);
    expect(runtime.getRandomState()).toEqual(before.rng);
  });
});

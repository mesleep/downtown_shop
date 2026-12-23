import { describe, expect, it } from "vitest";
import { XorShift32Random } from "../../../assets/scripts/domain/random/DeterministicRandom";
import { cloneDefaultWeatherRules } from "../../../assets/scripts/application/weather/DefaultWeatherRules";
import {
  deriveWeatherSeed,
  rollWeatherDuration,
  rollWeatherKind,
  rollWeatherNaturalWindow,
  WeatherRandomError,
} from "../../../assets/scripts/domain/weather/WeatherRandom";
import {
  createWeatherSeasonResolver,
  WeatherSeasonCalendarError,
} from "../../../assets/scripts/domain/weather/WeatherSeason";
import { WEATHER_KINDS } from "../../../assets/scripts/domain/weather/WeatherTypes";
import { DEFAULT_CALENDAR_CONFIG } from "../../../assets/scripts/domain/time/GameCalendar";

const rules = cloneDefaultWeatherRules();
const seasonAt = createWeatherSeasonResolver(DEFAULT_CALENDAR_CONFIG);

/** Deterministic fake RNG that returns the supplied uint32 values in order and counts calls. */
function fakeRandom(values: readonly number[]): { nextUint32(): number; calls: number } {
  const state = { calls: 0, nextUint32(): number { const value = values[state.calls]; state.calls += 1; return value ?? 0; } };
  return state;
}

describe("TASK-010A 天气独立 RNG：种子派生", () => {
  it("deriveWeatherSeed 确定性、非零、与输入顺序/取值相关，可接受分钟等大安全整数", () => {
    expect(deriveWeatherSeed(20261224, 2654435769, 480)).toBe(deriveWeatherSeed(20261224, 2654435769, 480));
    const a = deriveWeatherSeed(20261224, 2654435769, 480);
    expect(Number.isInteger(a) && a >= 1 && a <= 0xffffffff).toBe(true);
    expect(deriveWeatherSeed(20261224, 2654435769, 481)).not.toBe(a);
    expect(deriveWeatherSeed(2654435769, 20261224, 480)).not.toBe(a);
    expect(deriveWeatherSeed(20261224, 2654435769)).not.toBe(a);
    // 大绝对值输入（分钟/天索引）可折叠，不溢出；无输入也得到非零种子。
    expect(deriveWeatherSeed(Number.MAX_SAFE_INTEGER)).not.toBe(0);
    expect(deriveWeatherSeed()).toBe(deriveWeatherSeed());
    expect(deriveWeatherSeed()).not.toBe(0);
    for (let index = 0; index < 200; index += 1) {
      expect(deriveWeatherSeed(index, 20261224, index * 1440 + 77)).not.toBe(0);
    }
  });

  it("deriveWeatherSeed 拒绝负数/非安全整数，避免静默取模", () => {
    for (const bad of [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER + 1]) {
      expect(() => deriveWeatherSeed(1, bad as number)).toThrow(WeatherRandomError);
    }
  });
});

describe("TASK-010A 天气独立 RNG：权重边界与时长", () => {
  it("按 WEATHER_KINDS 固定顺序累计权重：春季 40/28/22/10 的每个边界精确落点", () => {
    const spring = rules.seasons.spring.weights;
    const cases: readonly [number, string][] = [
      [0, "sunny"], [39, "sunny"], [40, "cloudy"], [67, "cloudy"],
      [68, "light_rain"], [89, "light_rain"], [90, "heavy_rain"], [99, "heavy_rain"],
    ];
    for (const [value, expected] of cases) {
      expect(rollWeatherKind(fakeRandom([value]), spring), `roll ${value}`).toBe(expected);
    }
  });

  it("各季节权重边界：冬季 0 权重类型永不出现（高温），雪从 70 起；夏/秋高温边界正确", () => {
    const winter = rules.seasons.winter.weights;
    expect(rollWeatherKind(fakeRandom([69]), winter)).toBe("heavy_rain");
    expect(rollWeatherKind(fakeRandom([70]), winter)).toBe("snow");
    expect(rollWeatherKind(fakeRandom([99]), winter)).toBe("snow");
    for (let roll = 0; roll < 100; roll += 1) {
      expect(rollWeatherKind(fakeRandom([roll]), winter)).not.toBe("high_heat");
      expect(rollWeatherKind(fakeRandom([roll]), rules.seasons.spring.weights)).not.toBe("snow");
    }
    const summer = rules.seasons.summer.weights;
    expect(rollWeatherKind(fakeRandom([81]), summer)).toBe("heavy_rain");
    expect(rollWeatherKind(fakeRandom([82]), summer)).toBe("high_heat");
    const autumn = rules.seasons.autumn.weights;
    expect(rollWeatherKind(fakeRandom([91]), autumn)).toBe("heavy_rain");
    expect(rollWeatherKind(fakeRandom([92]), autumn)).toBe("high_heat");
  });

  it("取模回绕与 uint32 上限：nextUint32() % totalWeight", () => {
    const spring = rules.seasons.spring.weights;
    expect(rollWeatherKind(fakeRandom([100]), spring)).toBe("sunny"); // 100 % 100 = 0
    expect(rollWeatherKind(fakeRandom([139]), spring)).toBe("sunny"); // 39
    expect(rollWeatherKind(fakeRandom([140]), spring)).toBe("cloudy"); // 40
    expect(rollWeatherKind(fakeRandom([0xffffffff]), spring)).toBe("heavy_rain"); // 4294967295 % 100 = 95
  });

  it("拒绝非法权重（负数/非整数/总和为 0），不静默回退", () => {
    const zero = { sunny: 0, cloudy: 0, light_rain: 0, heavy_rain: 0, high_heat: 0, snow: 0 };
    expect(() => rollWeatherKind(fakeRandom([0]), zero)).toThrow(WeatherRandomError);
    expect(() => rollWeatherKind(fakeRandom([0]), { ...rules.seasons.spring.weights, sunny: -1 })).toThrow(WeatherRandomError);
    expect(() => rollWeatherKind(fakeRandom([0]), { ...rules.seasons.spring.weights, sunny: 1.5 })).toThrow(WeatherRandomError);
  });

  it("时长闭区间边界：min + nextUint32() % (max-min+1)", () => {
    // sunny 240..540 → span 301
    expect(rollWeatherDuration(fakeRandom([0]), 240, 540)).toBe(240);
    expect(rollWeatherDuration(fakeRandom([300]), 240, 540)).toBe(540);
    expect(rollWeatherDuration(fakeRandom([301]), 240, 540)).toBe(240);
    expect(rollWeatherDuration(fakeRandom([601]), 240, 540)).toBe(540);
    // 单点区间 min == max 仍固定消耗一次 nextUint32
    const rng = fakeRandom([12345]);
    expect(rollWeatherDuration(rng, 7, 7)).toBe(7);
    expect(rng.calls).toBe(1);
    expect(() => rollWeatherDuration(fakeRandom([0]), 10, 9)).toThrow(WeatherRandomError);
    expect(() => rollWeatherDuration(fakeRandom([0]), 0, 9)).toThrow(WeatherRandomError);
    expect(() => rollWeatherDuration(fakeRandom([0]), 1, 2.5)).toThrow(WeatherRandomError);
  });

  it("rollWeatherNaturalWindow：先 kind 后 duration，固定两次随机消耗，startMinute 决定季节", () => {
    // 春季：roll 40 → cloudy；durationRoll 300 → 180 + 300 = 480
    const springRng = fakeRandom([40, 300]);
    expect(rollWeatherNaturalWindow(springRng, 480, rules, seasonAt)).toEqual({ kind: "cloudy", startsAtMinute: 480, endsAtMinute: 960 });
    expect(springRng.calls).toBe(2);

    // 夏季开始分钟（第 28 天 00:00 = 40320）：roll 82 → high_heat；durationRoll 0 → 300
    const summerStart = 28 * 1440;
    expect(seasonAt(summerStart)).toBe("summer");
    const summerRng = fakeRandom([82, 0]);
    expect(rollWeatherNaturalWindow(summerRng, summerStart, rules, seasonAt)).toEqual({
      kind: "high_heat", startsAtMinute: summerStart, endsAtMinute: summerStart + 300,
    });

    // 冬季（第 84 天 00:00）：roll 70 → snow；durationRoll 299 → 180 + 299 = 479
    const winterStart = 84 * 1440;
    expect(seasonAt(winterStart)).toBe("winter");
    const winterRng = fakeRandom([70, 299]);
    expect(rollWeatherNaturalWindow(winterRng, winterStart, rules, seasonAt)).toEqual({
      kind: "snow", startsAtMinute: winterStart, endsAtMinute: winterStart + 479,
    });
  });

  it("窗口可以跨季：kind/时长只按开始分钟的季节抽取，不会在季边界重抽", () => {
    const springLastMinute = 28 * 1440 - 1;
    // 春季权重 roll 40 → cloudy；时长 480 → 结束进入夏季，但仍是 spring 抽出的 cloudy。
    const rng = fakeRandom([40, 300]);
    const natural = rollWeatherNaturalWindow(rng, springLastMinute, rules, seasonAt);
    expect(natural).toEqual({ kind: "cloudy", startsAtMinute: springLastMinute, endsAtMinute: springLastMinute + 480 });
    expect(seasonAt(natural.startsAtMinute)).toBe("spring");
    expect(seasonAt(natural.endsAtMinute)).toBe("summer");
    expect(rng.calls).toBe(2);
  });

  it("季节解析复用既有 28 日/四季日历，不保存第二套季节状态", () => {
    expect(seasonAt(0)).toBe("spring");
    expect(seasonAt(27 * 1440 + 1439)).toBe("spring");
    expect(seasonAt(28 * 1440)).toBe("summer");
    expect(seasonAt(56 * 1440)).toBe("autumn");
    expect(seasonAt(84 * 1440)).toBe("winter");
    expect(seasonAt(111 * 1440 + 1439)).toBe("winter");
    expect(seasonAt(112 * 1440)).toBe("spring"); // 第 2 年
    // 自定义 calendar order（非默认顺序）同样只读 CalendarConfig。
    const reversed = createWeatherSeasonResolver({ minutesPerDay: 1440, daysPerSeason: 2, seasonOrder: ["winter", "spring", "summer", "autumn"] });
    expect([0, 2, 4, 6].map((day) => reversed(day * 1440))).toEqual(["winter", "spring", "summer", "autumn"]);
    expect(reversed(8 * 1440)).toBe("winter");
  });

  it("拒绝非 1440 分钟日 / 非法日历 / 非法分钟，避免出现第二套日长语义", () => {
    expect(() => createWeatherSeasonResolver({ ...DEFAULT_CALENDAR_CONFIG, minutesPerDay: 720 })).toThrow(WeatherSeasonCalendarError);
    expect(() => createWeatherSeasonResolver({ ...DEFAULT_CALENDAR_CONFIG, daysPerSeason: 0 })).toThrow(WeatherSeasonCalendarError);
    expect(() => createWeatherSeasonResolver({ ...DEFAULT_CALENDAR_CONFIG, seasonOrder: [] })).toThrow(WeatherSeasonCalendarError);
    expect(() => seasonAt(-1)).toThrow(WeatherSeasonCalendarError);
    expect(() => seasonAt(1.5)).toThrow(WeatherSeasonCalendarError);
  });
});

describe("TASK-010A 天气独立 RNG：确定性经验分布（固定种子，非统计随机）", () => {
  it("长序列抽样频率接近季节权重，且零权重类型永不出现、时长始终在范围内", () => {
    const samples = 4000;
    for (const season of ["spring", "summer", "autumn", "winter"] as const) {
      const weights = rules.seasons[season].weights;
      const total = WEATHER_KINDS.reduce((sum, kind) => sum + weights[kind], 0);
      const rng = XorShift32Random.fromSeed(deriveWeatherSeed(20261224, 777, samples));
      const counts = Object.fromEntries(WEATHER_KINDS.map((kind) => [kind, 0])) as Record<string, number>;
      for (let index = 0; index < samples; index += 1) {
        const kind = rollWeatherKind(rng, weights);
        counts[kind] = (counts[kind] ?? 0) + 1;
      }
      for (const kind of WEATHER_KINDS) {
        const expected = weights[kind] / total;
        if (expected === 0) {
          expect(counts[kind], `${season}.${kind} must never occur`).toBe(0);
        } else {
          expect(Math.abs(counts[kind]! / samples - expected), `${season}.${kind} frequency`).toBeLessThan(0.035);
        }
      }
    }
  });

  it("连续自然窗口（真实 xorshift 流）都满足时长区间与季节可达性", () => {
    const rng = XorShift32Random.fromSeed(deriveWeatherSeed(20261224, 2654435769, 480));
    let startMinute = 0;
    const seen = new Set<string>();
    for (let index = 0; index < 500; index += 1) {
      const natural = rollWeatherNaturalWindow(rng, startMinute, rules, seasonAt);
      const range = rules.kinds[natural.kind];
      const duration = natural.endsAtMinute - natural.startsAtMinute;
      expect(duration).toBeGreaterThanOrEqual(range.minDurationMinutes);
      expect(duration).toBeLessThanOrEqual(range.maxDurationMinutes);
      const season = seasonAt(startMinute);
      expect(rules.seasons[season].weights[natural.kind]).toBeGreaterThan(0);
      seen.add(natural.kind);
      startMinute = natural.endsAtMinute;
    }
    expect(Array.from(seen).sort()).toEqual([...WEATHER_KINDS].sort());
  });
});

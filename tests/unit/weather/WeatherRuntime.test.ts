import { describe, expect, it } from "vitest";
import { cloneDefaultWeatherRules } from "../../../assets/scripts/application/weather/DefaultWeatherRules";
import { WeatherRuntime, WeatherRuntimeError } from "../../../assets/scripts/application/weather/WeatherRuntime";
import { XorShift32Random } from "../../../assets/scripts/domain/random/DeterministicRandom";
import { DEFAULT_CALENDAR_CONFIG } from "../../../assets/scripts/domain/time/GameCalendar";
import { WeatherInfluenceValidationError } from "../../../assets/scripts/domain/weather/WeatherInfluence";
import { rollWeatherDuration, rollWeatherKind } from "../../../assets/scripts/domain/weather/WeatherRandom";
import { WeatherSnapshotValidationError } from "../../../assets/scripts/domain/weather/WeatherSnapshotValidator";
import { createWeatherSeasonResolver } from "../../../assets/scripts/domain/weather/WeatherSeason";
import type { WeatherInfluence, WeatherKind } from "../../../assets/scripts/domain/weather/WeatherTypes";

const rules = cloneDefaultWeatherRules();
const seasonAt = createWeatherSeasonResolver(DEFAULT_CALENDAR_CONFIG);
const START = 480;
const SEED = 12345;

function newRuntime(startMinute = START, initialSeed = SEED): WeatherRuntime {
  return WeatherRuntime.createNew({ rules, seasonAt, startMinute, initialSeed });
}

function influence(partial: Partial<WeatherInfluence> & Pick<WeatherInfluence, "influenceId" | "kind">): WeatherInfluence {
  return {
    sourceId: "manual_source",
    startsAtMinute: START,
    endsAtMinute: START + 10,
    priority: 100,
    ...partial,
  };
}

function otherKind(kind: WeatherKind): WeatherKind {
  return kind === "snow" ? "sunny" : "snow";
}

/** Independent re-implementation of the two-draw roll, used to verify runtime determinism. */
function expectedWindow(startMinute: number, seed: number, drawsBefore = 0): { kind: WeatherKind; startsAtMinute: number; endsAtMinute: number } {
  const rng = XorShift32Random.fromSeed(seed);
  for (let index = 0; index < drawsBefore; index += 1) rng.nextUint32();
  const season = seasonAt(startMinute);
  const kind = rollWeatherKind(rng, rules.seasons[season].weights);
  const range = rules.kinds[kind];
  const duration = rollWeatherDuration(rng, range.minDurationMinutes, range.maxDurationMinutes);
  return { kind, startsAtMinute: startMinute, endsAtMinute: startMinute + duration };
}

describe("TASK-010A 天气运行时：引导与独立确定性随机流", () => {
  it("createNew 在 startMinute 生成首个自然窗口并固定按 kind→duration 消费两次天气 RNG", () => {
    const runtime = newRuntime();
    const snapshot = runtime.exportSnapshot();
    const expected = expectedWindow(START, SEED);
    const manualRng = XorShift32Random.fromSeed(SEED);
    manualRng.nextUint32();
    manualRng.nextUint32();
    expect(snapshot.schemaVersion).toBe(1);
    expect(snapshot.lastProcessedMinute).toBe(START);
    expect(snapshot.windowSequence).toBe(1);
    expect(snapshot.naturalWindow).toEqual(expected);
    expect(snapshot.current).toEqual(expected);
    expect(snapshot.influences).toEqual([]);
    expect(snapshot.rng).toEqual({ algorithm: "xorshift32-v1", state: manualRng.snapshot().state });
    expect(runtime.getRandomState()).toEqual(snapshot.rng);
    expect(runtime.getNaturalWindow()).toEqual(expected);
    expect(runtime.getLastProcessedMinute()).toBe(START);
    expect(runtime.getWindowSequence()).toBe(1);
    expect(runtime.getCurrentWeather()).toEqual({
      atMinute: START,
      kind: expected.kind,
      label: rules.kinds[expected.kind].label,
      startsAtMinute: START,
      endsAtMinute: expected.endsAtMinute,
      remainingMinutes: expected.endsAtMinute - START,
      naturalKind: expected.kind,
      source: "natural",
      influenceId: null,
    });
    const forecast = runtime.getForecast();
    expect(forecast).toMatchObject({ generatedAtMinute: START, horizonMinutes: 2880, horizonEndsAtMinute: START + 2880, accuracy: "exact" });
    expect(forecast.entries.length).toBeGreaterThan(0);
    expect(forecast.entries[0]!.startsAtMinute).toBe(expected.endsAtMinute);
    expect(forecast.entries[0]!.label).toBe(rules.kinds[forecast.entries[0]!.kind].label);
    expect(runtime.getKindLabel("snow")).toBe("降雪");
  });

  it("相同规则/种子/起点完全复现；不同种子产生不同随机流（不靠全局/现实随机）", () => {
    const a = newRuntime(START, 12345).exportSnapshot();
    const b = newRuntime(START, 12345).exportSnapshot();
    const c = newRuntime(START, 54321).exportSnapshot();
    expect(a).toEqual(b);
    expect(a.rng).not.toEqual(c.rng);
    expect(a).not.toEqual(c);
  });

  it("拒绝非法起点/种子", () => {
    expect(() => newRuntime(-1)).toThrow(WeatherRuntimeError);
    expect(() => newRuntime(1.5)).toThrow(WeatherRuntimeError);
    for (const badSeed of [0, -1, 1.5, 0x100000000]) {
      expect(() => newRuntime(START, badSeed as number)).toThrow(WeatherRuntimeError);
    }
  });

  it("推进只在自然窗口边界消费天气 RNG：窗口内推进 state 不变，跨边界后窗口序号 +1", () => {
    const runtime = newRuntime();
    const first = runtime.exportSnapshot();
    runtime.advanceTo(START + 5);
    const mid = runtime.exportSnapshot();
    expect(mid.lastProcessedMinute).toBe(START + 5);
    expect(mid.rng).toEqual(first.rng);
    expect(mid.windowSequence).toBe(1);
    expect(mid.naturalWindow).toEqual(first.naturalWindow);
    expect(mid.current).toEqual(first.current);
    expect(runtime.getCurrentWeather().remainingMinutes).toBe(first.current.endsAtMinute - (START + 5));

    runtime.advanceTo(first.naturalWindow.endsAtMinute);
    const second = runtime.exportSnapshot();
    const expectedSecond = expectedWindow(first.naturalWindow.endsAtMinute, SEED, 2);
    expect(second.windowSequence).toBe(2);
    expect(second.naturalWindow).toEqual(expectedSecond);
    expect(second.current).toEqual(expectedSecond);
    expect(second.rng).not.toEqual(first.rng);
    expect(second.lastProcessedMinute).toBe(first.naturalWindow.endsAtMinute);

    // 推进到同一分钟是幂等的 no-op。
    const beforeNoop = runtime.exportSnapshot();
    runtime.advanceTo(first.naturalWindow.endsAtMinute);
    expect(runtime.exportSnapshot()).toEqual(beforeNoop);
  });

  it("大步快进与逐分钟推进得到完全相同的状态（不跳边界、不重抽、不丢窗口）", () => {
    const target = START + 5000;
    const step = newRuntime();
    for (let minute = START + 1; minute <= target; minute += 1) step.advanceTo(minute);
    const jump = newRuntime();
    jump.advanceTo(target);
    expect(jump.exportSnapshot()).toEqual(step.exportSnapshot());
    expect(jump.getWindowSequence()).toBe(step.getWindowSequence());
    expect(jump.getWindowSequence()).toBeGreaterThan(3);
  });

  it("时间回退/非法推进显式报错，不改变状态", () => {
    const runtime = newRuntime();
    runtime.advanceTo(START + 30);
    const before = runtime.exportSnapshot();
    expect(() => runtime.advanceTo(START + 29)).toThrowError(/WEATHER_RUNTIME_TIME_REWIND/);
    let thrown: unknown;
    try { runtime.advanceTo(START + 29); } catch (error: unknown) { thrown = error; }
    expect(thrown).toBeInstanceOf(WeatherRuntimeError);
    expect((thrown as WeatherRuntimeError).code).toBe("WEATHER_RUNTIME_TIME_REWIND");
    for (const bad of [-1, 1.5, Number.NaN]) {
      expect(() => runtime.advanceTo(bad)).toThrow(WeatherRuntimeError);
    }
    expect(runtime.exportSnapshot()).toEqual(before);
  });

  it("跨季：新自然窗口用其开始分钟的既有日历季节权重抽取（春→夏、冬），且旧窗口可跨季保持时长", () => {
    const springEnd = 28 * 1440 - 1; // 春季最后一分钟
    const rng = newRuntime(springEnd, 999);
    const first = rng.getNaturalWindow();
    expect(first.startsAtMinute).toBe(springEnd);
    expect(first.endsAtMinute).toBeGreaterThan(28 * 1440); // 首个窗口从春季开始、可跨入夏季
    rng.advanceTo(first.endsAtMinute + 1);
    const window = rng.getNaturalWindow();
    expect(window.startsAtMinute).toBe(first.endsAtMinute);
    expect(seasonAt(window.startsAtMinute)).toBe("summer");
    expect(rules.seasons.summer.weights[window.kind]).toBeGreaterThan(0);
    expect(window.kind).not.toBe("snow"); // 夏季雪权重为 0，不会抽到

    const winter = newRuntime(84 * 1440, 424242);
    expect(winter.getNaturalWindow().startsAtMinute).toBe(84 * 1440);
    expect(seasonAt(84 * 1440)).toBe("winter");
    expect(rules.seasons.winter.weights[winter.getNaturalWindow().kind]).toBeGreaterThan(0);
    expect(winter.getNaturalWindow().kind).not.toBe("high_heat");
  });

  it("getForecast/getCurrentWeather/exportSnapshot 返回副本，修改不影响运行态", () => {
    const runtime = newRuntime();
    const snapshot = runtime.exportSnapshot();
    (snapshot.current as { kind: string }).kind = "snow";
    (snapshot.forecast[0] as { kind: string }).kind = "snow";
    (snapshot.rng as { state: number }).state = 1;
    const forecast = runtime.getForecast();
    (forecast.entries[0] as { kind: string }).kind = "snow";
    (runtime.getNaturalWindow() as { kind: string }).kind = "snow";
    runtime.getInfluences(); // copy, no influences yet
    const after = runtime.exportSnapshot();
    expect(after.current.kind).not.toBe("snow");
    expect(after.rng.state).not.toBe(1);
    expect(after).toEqual(expectedFreshSnapshot());
  });
});

function expectedFreshSnapshot(): ReturnType<WeatherRuntime["exportSnapshot"]> {
  return newRuntime().exportSnapshot();
}

describe("TASK-010A 合法天气影响（applyInfluence / remove）", () => {
  it("生效中的影响覆盖当前天气（不改自然基线），到期后自动回退；影响项有序持久化", () => {
    const runtime = newRuntime();
    const natural = runtime.getNaturalWindow();
    const forced = otherKind(natural.kind);
    const start = natural.startsAtMinute;
    const end = start + 10;
    expect(runtime.applyInfluence(influence({ influenceId: "manual_test_001", kind: forced, startsAtMinute: start, endsAtMinute: end }))).toBe("applied");
    const current = runtime.getCurrentWeather();
    expect(current).toMatchObject({ kind: forced, startsAtMinute: start, endsAtMinute: end, naturalKind: natural.kind, source: "influence", influenceId: "manual_test_001" });
    expect(current.label).toBe(rules.kinds[forced].label);
    expect(runtime.getNaturalWindow()).toEqual(natural);
    expect(runtime.getWindowSequence()).toBe(1);
    expect(runtime.getInfluences()).toEqual([influence({ influenceId: "manual_test_001", kind: forced, startsAtMinute: start, endsAtMinute: end })]);

    runtime.advanceTo(start + 5);
    expect(runtime.getCurrentWeather().kind).toBe(forced);
    runtime.advanceTo(end);
    const reverted = runtime.getCurrentWeather();
    expect(reverted.kind).toBe(natural.kind);
    expect(reverted.source).toBe("natural");
    expect(reverted.influenceId).toBeNull();
    expect(reverted.startsAtMinute).toBe(start);
    expect(reverted.endsAtMinute).toBe(natural.endsAtMinute);
    expect(runtime.getInfluences()).toEqual([]);
    expect(runtime.exportSnapshot().influences).toEqual([]);
    expect(runtime.getWindowSequence()).toBe(1); // 仍同一自然窗口，仅影响到期
  });

  it("未来影响：当前段在影响开始边界截断，预报纳入强制天气；推进到边界后生效", () => {
    const runtime = newRuntime();
    const natural = runtime.getNaturalWindow();
    const start = natural.startsAtMinute;
    const futureStart = start + 20;
    const futureEnd = start + 40;
    const forced = otherKind(natural.kind);
    runtime.applyInfluence(influence({ influenceId: "manual_future_001", kind: forced, startsAtMinute: futureStart, endsAtMinute: futureEnd }));
    expect(runtime.getCurrentWeather()).toMatchObject({
      kind: natural.kind, startsAtMinute: start, endsAtMinute: futureStart, source: "natural", influenceId: null,
    });
    const forecast = runtime.getForecast().entries;
    expect(forecast[0]).toEqual({ kind: forced, label: rules.kinds[forced].label, startsAtMinute: futureStart, endsAtMinute: futureEnd });
    expect(forecast[1]).toMatchObject({ kind: natural.kind, startsAtMinute: futureEnd, endsAtMinute: natural.endsAtMinute });

    runtime.advanceTo(futureStart);
    expect(runtime.getCurrentWeather()).toMatchObject({ kind: forced, startsAtMinute: futureStart, endsAtMinute: futureEnd, source: "influence", influenceId: "manual_future_001" });
    runtime.advanceTo(futureEnd);
    // 影响到期被移除后没有残留边界：当前段重新合并为整个自然窗口 [start, naturalEnd)。
    expect(runtime.getCurrentWeather()).toMatchObject({ kind: natural.kind, startsAtMinute: start, endsAtMinute: natural.endsAtMinute, source: "natural" });
    expect(runtime.getInfluences()).toEqual([]);
  });

  it("多个影响：priority 大者胜；同 priority 时 influenceId 字典序小者胜；移除后次高者接管", () => {
    const runtime = newRuntime();
    const natural = runtime.getNaturalWindow();
    const start = natural.startsAtMinute;
    const low = influence({ influenceId: "manual_low_001", kind: "light_rain", priority: 10, startsAtMinute: start, endsAtMinute: start + 20 });
    const high = influence({ influenceId: "manual_high_001", kind: "heavy_rain", priority: 20, startsAtMinute: start, endsAtMinute: start + 20 });
    runtime.applyInfluence(low);
    expect(runtime.getCurrentWeather().kind).toBe("light_rain");
    runtime.applyInfluence(high);
    expect(runtime.getCurrentWeather()).toMatchObject({ kind: "heavy_rain", influenceId: "manual_high_001" });
    // 同 priority 字典序：a 胜 b；与插入顺序无关（两者 priority 30 高于 high 的 20）。
    runtime.applyInfluence(influence({ influenceId: "manual_tie_b", kind: "sunny", priority: 30, startsAtMinute: start, endsAtMinute: start + 20 }));
    runtime.applyInfluence(influence({ influenceId: "manual_tie_a", kind: "cloudy", priority: 30, startsAtMinute: start, endsAtMinute: start + 20 }));
    expect(runtime.getCurrentWeather()).toMatchObject({ kind: "cloudy", influenceId: "manual_tie_a" });
    // 移除 tie_a 后，同 priority 30 的 tie_b 接管。
    expect(runtime.getInfluences().map((entry) => entry.influenceId)).toEqual(["manual_high_001", "manual_low_001", "manual_tie_a", "manual_tie_b"]);
    expect(runtime.removeInfluence("manual_tie_a")).toBe(true);
    expect(runtime.getCurrentWeather().influenceId).toBe("manual_tie_b");
    expect(runtime.removeInfluence("manual_tie_b")).toBe(true);
    expect(runtime.getCurrentWeather()).toMatchObject({ kind: "heavy_rain", influenceId: "manual_high_001" });
    expect(runtime.removeInfluence("manual_high_001")).toBe(true);
    expect(runtime.getCurrentWeather()).toMatchObject({ kind: "light_rain", influenceId: "manual_low_001" });
    expect(runtime.removeInfluence("manual_low_001")).toBe(true);
    expect(runtime.getCurrentWeather().source).toBe("natural");
    expect(runtime.removeInfluence("manual_low_001")).toBe(false);
  });

  it("applyInfluence 幂等：同 ID 同字段 → unchanged 不重复；同 ID 不同字段 → CONFLICT 且状态不变", () => {
    const runtime = newRuntime();
    const natural = runtime.getNaturalWindow();
    const entry = influence({ influenceId: "manual_idem_001", kind: otherKind(natural.kind), startsAtMinute: natural.startsAtMinute, endsAtMinute: natural.startsAtMinute + 10 });
    expect(runtime.applyInfluence(entry)).toBe("applied");
    expect(runtime.applyInfluence({ ...entry })).toBe("unchanged");
    expect(runtime.getInfluences()).toHaveLength(1);
    const before = runtime.exportSnapshot();
    let thrown: unknown;
    try { runtime.applyInfluence({ ...entry, priority: 5 }); } catch (error: unknown) { thrown = error; }
    expect(thrown).toBeInstanceOf(WeatherRuntimeError);
    expect((thrown as WeatherRuntimeError).code).toBe("WEATHER_INFLUENCE_CONFLICT");
    expect(runtime.exportSnapshot()).toEqual(before);
  });

  it("影响数量上限 64：超过抛 WEATHER_INFLUENCE_LIMIT；0 priority 影响也合法且能覆盖自然天气", () => {
    const runtime = newRuntime();
    const natural = runtime.getNaturalWindow();
    const start = natural.startsAtMinute;
    for (let index = 0; index < 64; index += 1) {
      const id = `manual_limit_${String(index).padStart(3, "0")}`;
      expect(runtime.applyInfluence(influence({ influenceId: id, kind: "cloudy", startsAtMinute: start, endsAtMinute: start + 43200, priority: 0 }))).toBe("applied");
    }
    expect(runtime.getInfluences()).toHaveLength(64);
    expect(runtime.getCurrentWeather()).toMatchObject({ kind: "cloudy", source: "influence", influenceId: "manual_limit_000" });
    let thrown: unknown;
    try {
      runtime.applyInfluence(influence({ influenceId: "manual_limit_999", kind: "sunny", startsAtMinute: start, endsAtMinute: start + 10 }));
    } catch (error: unknown) { thrown = error; }
    expect(thrown).toBeInstanceOf(WeatherRuntimeError);
    expect((thrown as WeatherRuntimeError).code).toBe("WEATHER_INFLUENCE_LIMIT");
    expect(runtime.getInfluences()).toHaveLength(64);
  });

  it("removeInfluencesBySource 只移除该来源；未知来源/未知 ID 返回 0/false", () => {
    const runtime = newRuntime();
    const natural = runtime.getNaturalWindow();
    const start = natural.startsAtMinute;
    runtime.applyInfluence(influence({ influenceId: "event_one_a", sourceId: "event_one", kind: "light_rain", startsAtMinute: start, endsAtMinute: start + 20, priority: 5 }));
    runtime.applyInfluence(influence({ influenceId: "event_one_b", sourceId: "event_one", kind: "heavy_rain", startsAtMinute: start, endsAtMinute: start + 20, priority: 6 }));
    runtime.applyInfluence(influence({ influenceId: "event_two_a", sourceId: "event_two", kind: "cloudy", startsAtMinute: start, endsAtMinute: start + 20, priority: 1 }));
    expect(runtime.removeInfluencesBySource("nobody_here")).toBe(0);
    expect(runtime.removeInfluencesBySource("event_one")).toBe(2);
    expect(runtime.getInfluences().map((entry) => entry.influenceId)).toEqual(["event_two_a"]);
    expect(runtime.getCurrentWeather()).toMatchObject({ kind: "cloudy", influenceId: "event_two_a" });
    expect(runtime.removeInfluencesBySource("event_two")).toBe(1);
    expect(runtime.getCurrentWeather().source).toBe("natural");
  });

  it("拒绝非法影响（未知字段/坏 kind/倒置区间/过期/坏 ID/坏 priority/超长），不修改状态", () => {
    const runtime = newRuntime();
    const before = runtime.exportSnapshot();
    const natural = runtime.getNaturalWindow();
    const start = natural.startsAtMinute;
    const valid = influence({ influenceId: "manual_bad_001", kind: "sunny", startsAtMinute: start, endsAtMinute: start + 10 });
    const cases: readonly [unknown, string?][] = [
      [null],
      ["text"],
      [{ ...valid, extra: true }],
      [{ ...valid, influenceId: "X-BAD" }],
      [{ ...valid, sourceId: "BAD SOURCE" }],
      [{ ...valid, kind: "tornado" }],
      [{ ...valid, startsAtMinute: -1 }],
      [{ ...valid, startsAtMinute: start + 10, endsAtMinute: start + 10 }],
      [{ ...valid, endsAtMinute: start + 43201 }],
      [{ ...valid, priority: -1 }],
      [{ ...valid, priority: 1_000_001 }],
      [{ ...valid, priority: 1.5 }],
      [{ ...valid, startsAtMinute: start - 10, endsAtMinute: start }, "WEATHER_INFLUENCE_EXPIRED"], // 已过期（end <= lastProcessedMinute）
    ];
    for (const [input, expectedCode] of cases) {
      let thrown: unknown;
      try { runtime.applyInfluence(input); } catch (error: unknown) { thrown = error; }
      expect(thrown, `input ${JSON.stringify(input)}`).toBeInstanceOf(WeatherInfluenceValidationError);
      if (expectedCode !== undefined) expect((thrown as WeatherInfluenceValidationError).code).toBe(expectedCode);
    }
    expect(runtime.exportSnapshot()).toEqual(before);
    // 过期影响明确报 WEATHER_INFLUENCE_EXPIRED
    let expired: unknown;
    try { runtime.applyInfluence({ ...valid, startsAtMinute: start - 10, endsAtMinute: start }); } catch (error: unknown) { expired = error; }
    expect((expired as WeatherInfluenceValidationError).code).toBe("WEATHER_INFLUENCE_EXPIRED");
  });
});

describe("TASK-010A 天气运行时：恢复不重抽与损坏拒绝", () => {
  it("restoreFromSnapshot 原样恢复 current/natural/rng/influences/forecast，不消耗 RNG；之后与未中断运行完全一致", () => {
    const original = newRuntime();
    const natural = original.getNaturalWindow();
    original.applyInfluence(influence({
      influenceId: "manual_restore_001", kind: "light_rain",
      startsAtMinute: natural.startsAtMinute, endsAtMinute: natural.startsAtMinute + 500, priority: 50,
    }));
    original.advanceTo(START + 777);
    const snapshot = original.exportSnapshot();
    const detached = JSON.parse(JSON.stringify(snapshot)) as typeof snapshot;

    const restored = WeatherRuntime.restoreFromSnapshot(detached, { rules, seasonAt });
    expect(restored.exportSnapshot()).toEqual(snapshot);
    expect(restored.getRandomState()).toEqual(snapshot.rng);
    expect(restored.getInfluences()).toEqual(snapshot.influences);
    expect(restored.getForecast()).toEqual(original.getForecast());
    expect(restored.getCurrentWeather()).toEqual(original.getCurrentWeather());

    // 独立继续推进相同分钟数：完全相同（无重抽/无重放）。
    original.advanceTo(START + 3200);
    restored.advanceTo(START + 3200);
    expect(restored.exportSnapshot()).toEqual(original.exportSnapshot());
    expect(restored.getWindowSequence()).toBe(original.getWindowSequence());
    // 从同一快照再次恢复两次得到相同状态（不消费、不随机）。
    expect(WeatherRuntime.restoreFromSnapshot(detached, { rules, seasonAt }).exportSnapshot()).toEqual(snapshot);
    expect(WeatherRuntime.restoreFromSnapshot(detached, { rules, seasonAt }).exportSnapshot()).toEqual(snapshot);
  });

  it("恢复后影响到期/跨窗口的推进与从未中断的 runtime 一致", () => {
    const original = newRuntime(START, 777);
    original.applyInfluence(influence({
      influenceId: "manual_restore_002", kind: "heavy_rain",
      startsAtMinute: original.getNaturalWindow().endsAtMinute - 5, endsAtMinute: original.getNaturalWindow().endsAtMinute + 120, priority: 50,
    }));
    original.advanceTo(START + 30);
    const restored = WeatherRuntime.restoreFromSnapshot(original.exportSnapshot(), { rules, seasonAt });
    for (let minute = START + 31; minute <= START + 900; minute += 1) {
      original.advanceTo(minute);
      restored.advanceTo(minute);
    }
    expect(restored.exportSnapshot()).toEqual(original.exportSnapshot());
    expect(restored.getInfluences()).toEqual([]);
  });

  it("损坏快照被严格拒绝：篡改预报/当前段/rng/预报首段错位/过期影响", () => {
    const runtime = newRuntime();
    runtime.advanceTo(START + 30);
    const good = runtime.exportSnapshot();
    const clone = (): any => JSON.parse(JSON.stringify(good)) as any;

    const badForecast = clone();
    badForecast.forecast[0].kind = badForecast.forecast[0].kind === "snow" ? "sunny" : "snow";
    expect(() => WeatherRuntime.restoreFromSnapshot(badForecast, { rules, seasonAt })).toThrow(WeatherSnapshotValidationError);

    const badCurrent = clone();
    badCurrent.current.kind = badCurrent.current.kind === "snow" ? "sunny" : "snow";
    expect(() => WeatherRuntime.restoreFromSnapshot(badCurrent, { rules, seasonAt })).toThrow(WeatherSnapshotValidationError);

    const badRng = clone();
    badRng.rng.state = 0;
    expect(() => WeatherRuntime.restoreFromSnapshot(badRng, { rules, seasonAt })).toThrow(WeatherSnapshotValidationError);

    const badFirst = clone();
    badFirst.forecast[0].startsAtMinute += 1;
    expect(() => WeatherRuntime.restoreFromSnapshot(badFirst, { rules, seasonAt })).toThrow(WeatherSnapshotValidationError);

    const badWindow = clone();
    badWindow.naturalWindow.endsAtMinute += 1;
    expect(() => WeatherRuntime.restoreFromSnapshot(badWindow, { rules, seasonAt })).toThrow(WeatherSnapshotValidationError);

    const expiredInfluence = clone();
    expiredInfluence.influences = [{
      influenceId: "manual_expired_001", sourceId: "manual_source", kind: "sunny",
      startsAtMinute: START, endsAtMinute: START + 30, priority: 10,
    }];
    expect(() => WeatherRuntime.restoreFromSnapshot(expiredInfluence, { rules, seasonAt })).toThrow(WeatherSnapshotValidationError);

    // 未篡改的副本仍然可恢复。
    expect(WeatherRuntime.restoreFromSnapshot(clone(), { rules, seasonAt }).exportSnapshot()).toEqual(good);
  });
});

import { describe, expect, it } from "vitest";
import { cloneDefaultWeatherRules } from "../../../assets/scripts/application/weather/DefaultWeatherRules";
import { WeatherRuntime } from "../../../assets/scripts/application/weather/WeatherRuntime";
import { DEFAULT_CALENDAR_CONFIG } from "../../../assets/scripts/domain/time/GameCalendar";
import {
  validateWeatherRuntimeSnapshot,
  WeatherSnapshotValidationError,
} from "../../../assets/scripts/domain/weather/WeatherSnapshotValidator";
import { createWeatherSeasonResolver } from "../../../assets/scripts/domain/weather/WeatherSeason";
import type { WeatherInfluence, WeatherKind, WeatherRuntimeSnapshot } from "../../../assets/scripts/domain/weather/WeatherTypes";

const rules = cloneDefaultWeatherRules();
const seasonAt = createWeatherSeasonResolver(DEFAULT_CALENDAR_CONFIG);
const context = { rules, seasonAt };

function validSnapshot(): WeatherRuntimeSnapshot {
  const runtime = WeatherRuntime.createNew({ rules, seasonAt, startMinute: 480, initialSeed: 12345 });
  runtime.advanceTo(510);
  return runtime.exportSnapshot();
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

type MutableSnapshot = {
  schemaVersion: number;
  lastProcessedMinute: number;
  windowSequence: number;
  current: Record<string, any>;
  naturalWindow: Record<string, any>;
  rng: Record<string, any>;
  influences: any[];
  forecast: Array<Record<string, any>>;
  [key: string]: any;
};

function mutable(): MutableSnapshot {
  return clone(validSnapshot()) as unknown as MutableSnapshot;
}

function expectSnapshotError(action: () => unknown, code: string, pathPattern?: RegExp): void {
  let thrown: unknown;
  try {
    action();
  } catch (error: unknown) {
    thrown = error;
  }
  expect(thrown, `expected ${code}`).toBeInstanceOf(WeatherSnapshotValidationError);
  const error = thrown as WeatherSnapshotValidationError;
  expect(error.code).toBe(code);
  if (pathPattern !== undefined) expect(error.path).toMatch(pathPattern);
}

function otherKind(kind: WeatherKind): WeatherKind {
  return kind === "snow" ? "sunny" : "snow";
}

const influence = (partial: Partial<WeatherInfluence> & Pick<WeatherInfluence, "influenceId">): WeatherInfluence => ({
  sourceId: "manual_source",
  kind: "cloudy",
  startsAtMinute: 500,
  endsAtMinute: 540,
  priority: 10,
  ...partial,
});

describe("TASK-010A weather section 严格校验：合法快照", () => {
  it("接受运行态导出的快照并返回等值深拷贝；不修改入参", () => {
    const snapshot = validSnapshot();
    const before = JSON.stringify(snapshot);
    const validated = validateWeatherRuntimeSnapshot(snapshot, context);
    expect(validated).toEqual(snapshot);
    expect(validated).not.toBe(snapshot);
    expect(validated.current).not.toBe(snapshot.current);
    expect(validated.naturalWindow).not.toBe(snapshot.naturalWindow);
    expect(validated.rng).not.toBe(snapshot.rng);
    expect(validated.influences).not.toBe(snapshot.influences);
    expect(validated.forecast).not.toBe(snapshot.forecast);
    expect(JSON.stringify(snapshot)).toBe(before);
    expect(validateWeatherRuntimeSnapshot(validated, context)).toEqual(snapshot);
    // 修改输出不影响入参
    (validated.current as { kind: string }).kind = "snow";
    expect(snapshot.current.kind).not.toBe("snow");
  });

  it("接受含生效/未来合法影响的快照（按 influenceId 升序），以及未来自然窗口完全落在影响内的状态", () => {
    const runtime = WeatherRuntime.createNew({ rules, seasonAt, startMinute: 480, initialSeed: 12345 });
    const natural = runtime.getNaturalWindow();
    runtime.applyInfluence(influence({
      influenceId: "manual_valid_a", kind: "light_rain",
      startsAtMinute: natural.startsAtMinute, endsAtMinute: natural.startsAtMinute + 20, priority: 20,
    }));
    runtime.applyInfluence(influence({
      influenceId: "manual_valid_b", kind: "cloudy",
      startsAtMinute: natural.startsAtMinute + 10, endsAtMinute: natural.endsAtMinute + 50, priority: 10,
    }));
    runtime.advanceTo(natural.startsAtMinute + 15);
    const snapshot = runtime.exportSnapshot();
    expect(snapshot.influences.map((entry) => entry.influenceId)).toEqual(["manual_valid_a", "manual_valid_b"]);
    expect(validateWeatherRuntimeSnapshot(snapshot, context)).toEqual(snapshot);
  });

  it("合法快照的校验是确定性的（重复校验相同结果）", () => {
    const snapshot = validSnapshot();
    expect(validateWeatherRuntimeSnapshot(clone(snapshot), context)).toEqual(validateWeatherRuntimeSnapshot(clone(snapshot), context));
  });
});

describe("TASK-010A weather section 严格校验：根/字段/范围", () => {
  it("拒绝非对象、未知根字段、缺失字段、错误版本与非法序号", () => {
    expectSnapshotError(() => validateWeatherRuntimeSnapshot(null, context), "WEATHER_SNAPSHOT_ROOT_INVALID", /^\$$/);
    expectSnapshotError(() => validateWeatherRuntimeSnapshot([], context), "WEATHER_SNAPSHOT_ROOT_INVALID");
    const extra = mutable();
    extra.unexpected = true;
    expectSnapshotError(() => validateWeatherRuntimeSnapshot(extra, context), "WEATHER_SNAPSHOT_UNKNOWN_FIELD", /\$\.unexpected/);
    const missing = mutable();
    delete (missing as Record<string, any>).forecast;
    expectSnapshotError(() => validateWeatherRuntimeSnapshot(missing, context), "WEATHER_SNAPSHOT_FIELD_INVALID", /\$\.forecast/);
    const version = mutable();
    version.schemaVersion = 2;
    expectSnapshotError(() => validateWeatherRuntimeSnapshot(version, context), "WEATHER_SNAPSHOT_VERSION_UNSUPPORTED", /\$\.schemaVersion/);
    const sequence = mutable();
    sequence.windowSequence = 0;
    expectSnapshotError(() => validateWeatherRuntimeSnapshot(sequence, context), "WEATHER_SNAPSHOT_FIELD_INVALID", /\$\.windowSequence/);
    for (const badMinute of [-1, 1.5, "480"]) {
      const bad = mutable();
      bad.lastProcessedMinute = badMinute as number;
      expectSnapshotError(() => validateWeatherRuntimeSnapshot(bad, context), "WEATHER_SNAPSHOT_FIELD_INVALID", /\$\.lastProcessedMinute/);
    }
  });

  it("拒绝自然窗口越界/时长越界/开始季节权重为 0/当前分钟不在窗口内", () => {
    const outside = mutable();
    outside.lastProcessedMinute = outside.naturalWindow.endsAtMinute as number;
    expectSnapshotError(() => validateWeatherRuntimeSnapshot(outside, context), "WEATHER_SNAPSHOT_FIELD_INVALID", /\$\.naturalWindow/);

    const tooLong = mutable();
    tooLong.naturalWindow.endsAtMinute = (tooLong.naturalWindow.startsAtMinute as number) + 10081;
    expectSnapshotError(() => validateWeatherRuntimeSnapshot(tooLong, context), "WEATHER_SNAPSHOT_FIELD_INVALID", /\$\.naturalWindow$/);

    const inverted = mutable();
    inverted.naturalWindow.endsAtMinute = inverted.naturalWindow.startsAtMinute as number;
    expectSnapshotError(() => validateWeatherRuntimeSnapshot(inverted, context), "WEATHER_SNAPSHOT_FIELD_INVALID", /\$\.naturalWindow\.endsAtMinute/);

    // 春季（480 分钟所在季节）权重 snow=0：自然窗口 kind 绝不可能是雪。
    const snowInSpring = mutable();
    snowInSpring.naturalWindow = { kind: "snow", startsAtMinute: 480, endsAtMinute: 780 };
    snowInSpring.current = { kind: "snow", startsAtMinute: 480, endsAtMinute: 780 };
    snowInSpring.lastProcessedMinute = 480;
    expectSnapshotError(() => validateWeatherRuntimeSnapshot(snowInSpring, context), "WEATHER_SNAPSHOT_FIELD_INVALID", /\$\.naturalWindow\.kind/);

    const unknownKind = mutable();
    unknownKind.naturalWindow.kind = "tornado";
    expectSnapshotError(() => validateWeatherRuntimeSnapshot(unknownKind, context), "WEATHER_SNAPSHOT_FIELD_INVALID", /\$\.naturalWindow\.kind/);

    const extra = mutable();
    extra.naturalWindow.label = "晴";
    expectSnapshotError(() => validateWeatherRuntimeSnapshot(extra, context), "WEATHER_SNAPSHOT_UNKNOWN_FIELD", /\$\.naturalWindow\.label/);
  });

  it("拒绝非法 current：不在 natural 内、包含关系错误、未知字段、kind 被篡改导致不一致", () => {
    const outside = mutable();
    outside.current = { kind: outside.current.kind, startsAtMinute: 480, endsAtMinute: (outside.naturalWindow.endsAtMinute as number) + 1 };
    expectSnapshotError(() => validateWeatherRuntimeSnapshot(outside, context), "WEATHER_SNAPSHOT_FIELD_INVALID", /\$\.current/);

    const beforeStart = mutable();
    beforeStart.current.startsAtMinute = 479;
    expectSnapshotError(() => validateWeatherRuntimeSnapshot(beforeStart, context), "WEATHER_SNAPSHOT_FIELD_INVALID", /\$\.current/);

    const notContaining = mutable();
    (notContaining.current as Record<string, any>).startsAtMinute = 511;
    expectSnapshotError(() => validateWeatherRuntimeSnapshot(notContaining, context), "WEATHER_SNAPSHOT_FIELD_INVALID", /\$\.current/);

    const tamperedKind = mutable();
    tamperedKind.current.kind = otherKind(tamperedKind.current.kind as WeatherKind);
    expectSnapshotError(() => validateWeatherRuntimeSnapshot(tamperedKind, context), "WEATHER_SNAPSHOT_INCONSISTENT", /\$\.current/);

    const extra = mutable();
    extra.current.label = "晴";
    expectSnapshotError(() => validateWeatherRuntimeSnapshot(extra, context), "WEATHER_SNAPSHOT_UNKNOWN_FIELD", /\$\.current\.label/);

    const badKind = mutable();
    badKind.current.kind = "tornado";
    expectSnapshotError(() => validateWeatherRuntimeSnapshot(badKind, context), "WEATHER_SNAPSHOT_FIELD_INVALID", /\$\.current\.kind/);
  });

  it("拒绝非法 RNG 状态（算法/0/越界/额外字段）", () => {
    const cases: readonly [(rng: Record<string, any>) => void, string][] = [
      [(rng) => { rng.algorithm = "lcg"; }, "WEATHER_SNAPSHOT_FIELD_INVALID"],
      [(rng) => { rng.state = 0; }, "WEATHER_SNAPSHOT_FIELD_INVALID"],
      [(rng) => { rng.state = 0x100000000; }, "WEATHER_SNAPSHOT_FIELD_INVALID"],
      [(rng) => { rng.state = 1.5; }, "WEATHER_SNAPSHOT_FIELD_INVALID"],
      [(rng) => { rng.extra = 1; }, "WEATHER_SNAPSHOT_UNKNOWN_FIELD"],
    ];
    for (const [mutate, code] of cases) {
      const bad = mutable();
      mutate(bad.rng);
      expectSnapshotError(() => validateWeatherRuntimeSnapshot(bad, context), code, /\$\.rng/);
    }
    const missing = mutable();
    delete (missing as Record<string, any>).rng;
    expectSnapshotError(() => validateWeatherRuntimeSnapshot(missing, context), "WEATHER_SNAPSHOT_FIELD_INVALID", /\$\.rng/);
  });
});

describe("TASK-010A weather section 严格校验：forecast 与 influences", () => {
  it("拒绝被篡改的预报：kind/end 与确定性重算不一致、首段未接当前段、段间不连续、超上限、未知字段", () => {
    const tamperedKind = mutable();
    tamperedKind.forecast[0]!.kind = otherKind(tamperedKind.forecast[0]!.kind as WeatherKind);
    expectSnapshotError(() => validateWeatherRuntimeSnapshot(tamperedKind, context), "WEATHER_SNAPSHOT_INCONSISTENT", /\$\.forecast/);

    const tamperedEnd = mutable();
    // 改最后一段的结束（保持段间连续，仅违反与 RNG 重算结果的一致性）。
    const lastForecast = tamperedEnd.forecast[tamperedEnd.forecast.length - 1]!;
    lastForecast.endsAtMinute = (lastForecast.endsAtMinute as number) + 1;
    expectSnapshotError(() => validateWeatherRuntimeSnapshot(tamperedEnd, context), "WEATHER_SNAPSHOT_INCONSISTENT", /\$\.forecast/);

    const firstStart = mutable();
    firstStart.forecast[0]!.startsAtMinute = (firstStart.current.endsAtMinute as number) + 1;
    expectSnapshotError(() => validateWeatherRuntimeSnapshot(firstStart, context), "WEATHER_SNAPSHOT_FIELD_INVALID", /\$\.forecast\[0\]\.startsAtMinute/);

    const gap = mutable();
    gap.forecast[1]!.startsAtMinute = (gap.forecast[0]!.endsAtMinute as number) + 1;
    expectSnapshotError(() => validateWeatherRuntimeSnapshot(gap, context), "WEATHER_SNAPSHOT_FIELD_INVALID", /\$\.forecast\[1\]\.startsAtMinute/);

    const tooMany = mutable();
    const template = tooMany.forecast[0]!;
    tooMany.forecast = Array.from({ length: rules.forecast.maxEntries + 1 }, (_, index) => ({
      ...template, startsAtMinute: index * 10, endsAtMinute: index * 10 + 10,
    }));
    expectSnapshotError(() => validateWeatherRuntimeSnapshot(tooMany, context), "WEATHER_SNAPSHOT_FIELD_INVALID", /\$\.forecast$/);

    const extra = mutable();
    extra.forecast[0]!.label = "晴";
    expectSnapshotError(() => validateWeatherRuntimeSnapshot(extra, context), "WEATHER_SNAPSHOT_UNKNOWN_FIELD", /\$\.forecast\[0\]\.label/);

    const missing = mutable();
    delete missing.forecast[0]!.endsAtMinute;
    expectSnapshotError(() => validateWeatherRuntimeSnapshot(missing, context), "WEATHER_SNAPSHOT_FIELD_INVALID", /\$\.forecast\[0\]\.endsAtMinute/);

    const badKind = mutable();
    badKind.forecast[0]!.kind = "tornado";
    expectSnapshotError(() => validateWeatherRuntimeSnapshot(badKind, context), "WEATHER_SNAPSHOT_FIELD_INVALID", /\$\.forecast\[0\]\.kind/);
  });

  it("拒绝非法影响：未排序/重复/未知字段/过期/坏 ID/非法区间/超长/超过 64 条", () => {
    const a = influence({ influenceId: "manual_valid_a", startsAtMinute: 500, endsAtMinute: 560 });
    const b = influence({ influenceId: "manual_valid_b", startsAtMinute: 500, endsAtMinute: 560 });
    // 用真实 runtime 构造“影响 + 预报/当前”一致的状态，再分别破坏。
    const runtime = WeatherRuntime.createNew({ rules, seasonAt, startMinute: 480, initialSeed: 12345 });
    runtime.applyInfluence(a);
    runtime.applyInfluence(b);
    runtime.advanceTo(510);
    const good = runtime.exportSnapshot() as unknown as MutableSnapshot;
    expect(good.influences.map((entry) => entry.influenceId)).toEqual(["manual_valid_a", "manual_valid_b"]);
    expect(validateWeatherRuntimeSnapshot(good, context)).toEqual(good);

    const unsorted = clone(good);
    unsorted.influences = [unsorted.influences[1]!, unsorted.influences[0]!];
    expectSnapshotError(() => validateWeatherRuntimeSnapshot(unsorted, context), "WEATHER_SNAPSHOT_FIELD_INVALID", /\$\.influences\[1\]\.influenceId/);

    const duplicate = clone(good);
    duplicate.influences[1]!.influenceId = duplicate.influences[0]!.influenceId;
    expectSnapshotError(() => validateWeatherRuntimeSnapshot(duplicate, context), "WEATHER_SNAPSHOT_FIELD_INVALID", /\$\.influences\[1\]\.influenceId/);

    const extra = clone(good);
    extra.influences[0]!.label = "小雨";
    expectSnapshotError(() => validateWeatherRuntimeSnapshot(extra, context), "WEATHER_SNAPSHOT_FIELD_INVALID", /\$\.influences\[0\]\.label/);

    const expired = clone(good);
    expired.influences = [{ ...influence({ influenceId: "manual_expired_001" }), startsAtMinute: 480, endsAtMinute: 510 }];
    expectSnapshotError(() => validateWeatherRuntimeSnapshot(expired, context), "WEATHER_SNAPSHOT_FIELD_INVALID", /\$\.influences\[0\]\.endsAtMinute/);

    const badId = clone(good);
    badId.influences[0]!.influenceId = "INVALID ID";
    expectSnapshotError(() => validateWeatherRuntimeSnapshot(badId, context), "WEATHER_SNAPSHOT_FIELD_INVALID", /\$\.influences\[0\]\.influenceId/);

    const badInterval = clone(good);
    badInterval.influences[0]!.startsAtMinute = badInterval.influences[0]!.endsAtMinute as number;
    expectSnapshotError(() => validateWeatherRuntimeSnapshot(badInterval, context), "WEATHER_SNAPSHOT_FIELD_INVALID", /\$\.influences\[0\]\.endsAtMinute/);

    const tooLong = clone(good);
    tooLong.influences[0]!.endsAtMinute = (tooLong.influences[0]!.startsAtMinute as number) + 43201;
    expectSnapshotError(() => validateWeatherRuntimeSnapshot(tooLong, context), "WEATHER_SNAPSHOT_FIELD_INVALID", /\$\.influences\[0\]\.endsAtMinute/);

    const tooMany = clone(good);
    tooMany.influences = Array.from({ length: 65 }, (_, index) => influence({
      influenceId: `manual_many_${String(index).padStart(3, "0")}`,
      sourceId: "manual_source", kind: "cloudy", startsAtMinute: 480, endsAtMinute: 500, priority: 10,
    }));
    expectSnapshotError(() => validateWeatherRuntimeSnapshot(tooMany, context), "WEATHER_SNAPSHOT_FIELD_INVALID", /\$\.influences$/);
  });

  it("影响已写入但 current/forecast 未同步 → INCONSISTENT（单一权威，禁止陈旧派生状态）", () => {
    const stale = mutable();
    stale.influences = [influence({
      influenceId: "manual_added_001", kind: "light_rain",
      startsAtMinute: 520, endsAtMinute: 540, priority: 20,
    })];
    // 未更新 current/forecast：重算会立即发现不一致。
    expectSnapshotError(() => validateWeatherRuntimeSnapshot(stale, context), "WEATHER_SNAPSHOT_INCONSISTENT", /\$\.(current|forecast)/);
  });
});

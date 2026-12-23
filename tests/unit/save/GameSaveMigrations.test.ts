import { describe, expect, it } from "vitest";
import {
  migrateGameSaveV1ToV2,
  migrateGameSaveV1ToV3,
  migrateGameSaveV2ToV3,
} from "../../../assets/scripts/application/save/GameSaveMigrations";
import { DEFAULT_CALENDAR_CONFIG } from "../../../assets/scripts/domain/time/GameCalendar";
import type { WeatherRuntimeSnapshot } from "../../../assets/scripts/domain/weather/WeatherTypes";

function legacy(minute = 579): Record<string, unknown> {
  return { schemaVersion: 1, saveId: "legacy-1", session: { clock: { time: { dayIndex: 2, minuteOfDay: minute } } }, sample: { keep: true } };
}

describe("TASK-009C 独立可重复 v1→v2 迁移函数", () => {
  it("只增加 v2 worldEvents 空状态并保留全部旧 section；不重放/不抽随机", () => {
    const input = legacy(); const before = JSON.stringify(input);
    const migrated = migrateGameSaveV1ToV2(input);
    expect(input).toEqual(JSON.parse(before)); // 不修改入参
    expect(migrated).toMatchObject({ schemaVersion: 2, saveId: "legacy-1", sample: { keep: true } });
    expect(migrated.worldEvents).toEqual({ schemaVersion: 1, lastProcessedMinute: 2 * 1440 + 579, eventSequence: 0, activeEvents: [], firedOccurrences: [], cooldowns: [], history: [] });
    expect(before).toBe(JSON.stringify(input));
  });
  it("对相同输入可重复执行结果一致；对 v2 输入幂等（原样复制）", () => {
    const first = migrateGameSaveV1ToV2(legacy(12)); const second = migrateGameSaveV1ToV2(legacy(12));
    expect(second).toEqual(first);
    const v2 = { schemaVersion: 2, worldEvents: { marker: 1 } };
    expect(migrateGameSaveV1ToV2(v2)).toEqual(v2);
  });
  it("损坏 session 时间时迁移为安全空状态但随后仍会被 v2 validator 拒绝（不猜测业务语义）", () => {
    const migrated = migrateGameSaveV1ToV2({ schemaVersion: 1, session: { clock: { time: { dayIndex: -1, minuteOfDay: 9999 } } } });
    expect(migrated).toMatchObject({ schemaVersion: 2 });
    expect((migrated.worldEvents as { lastProcessedMinute: number }).lastProcessedMinute).toBe(0);
  });
});

function legacyV2(minute = 579, randomState = 123456789): Record<string, unknown> {
  return {
    schemaVersion: 2,
    saveId: "legacy-2",
    session: {
      config: { calendar: JSON.parse(JSON.stringify(DEFAULT_CALENDAR_CONFIG)), timeSpeed: { realMillisecondsPerGameMinute: 625 } },
      clock: { time: { dayIndex: 2, minuteOfDay: minute }, accumulatedMilliseconds: 0 },
      random: { algorithm: "xorshift32-v1", state: randomState },
    },
    worldEvents: { schemaVersion: 1, lastProcessedMinute: 2 * 1440 + minute, eventSequence: 3, activeEvents: [{ marker: "keep-me" }], firedOccurrences: ["k"], cooldowns: [], history: [] },
    sample: { keep: true },
  };
}

function weatherOf(migrated: Record<string, unknown>): WeatherRuntimeSnapshot {
  return migrated.weather as WeatherRuntimeSnapshot;
}

describe("TASK-010A 独立可重复 v2→v3 迁移函数（weather 加法）", () => {
  it("只增加 weather：在存档分钟引导，不重放过去；worldEvents/其它旧 section/入参都不变", () => {
    const input = legacyV2(579);
    const before = JSON.stringify(input);
    const migrated = migrateGameSaveV2ToV3(input);
    expect(JSON.stringify(input)).toBe(before); // 不修改入参
    expect(migrated.schemaVersion).toBe(3);
    expect(migrated.saveId).toBe("legacy-2");
    expect(migrated.sample).toEqual({ keep: true });
    expect(migrated.worldEvents).toEqual(input.worldEvents);
    expect(migrated.session).toEqual(input.session); // Session RNG 状态未被消费/改写
    const weather = weatherOf(migrated);
    const savedMinute = 2 * 1440 + 579;
    expect(weather.schemaVersion).toBe(1);
    expect(weather.lastProcessedMinute).toBe(savedMinute);
    expect(weather.windowSequence).toBe(1);
    expect(weather.naturalWindow.startsAtMinute).toBe(savedMinute);
    expect(weather.current.startsAtMinute).toBe(savedMinute);
    expect(weather.current.endsAtMinute).toBe(weather.naturalWindow.endsAtMinute);
    expect(weather.windowSequence).toBe(1);
    expect(weather.influences).toEqual([]);
    expect(weather.forecast.length).toBeGreaterThan(0);
    expect(weather.forecast[0]!.startsAtMinute).toBe(weather.current.endsAtMinute);
    expect(weather.rng.algorithm).toBe("xorshift32-v1");
    expect(weather.rng.state).toBeGreaterThan(0);
  });

  it("确定性、可重复、幂等：同输入同结果；v3 输入原样复制；非法版本抛错", () => {
    const first = migrateGameSaveV2ToV3(legacyV2(120));
    const second = migrateGameSaveV2ToV3(legacyV2(120));
    expect(second).toEqual(first);
    expect(migrateGameSaveV2ToV3(first)).toEqual(first);
    expect(() => migrateGameSaveV2ToV3({ schemaVersion: 1 })).toThrow(/GAME_SAVE_MIGRATION_UNSUPPORTED_SCHEMA/);
    expect(() => migrateGameSaveV2ToV3({ schemaVersion: 4 })).toThrow(/GAME_SAVE_MIGRATION_UNSUPPORTED_SCHEMA/);
    expect(() => migrateGameSaveV1ToV2({ schemaVersion: 3 })).toThrow(/GAME_SAVE_MIGRATION_UNSUPPORTED_SCHEMA/);
  });

  it("种子混合 (defaultSeed, savedMinute, session.random.state)：不同分钟/不同随机态得到不同天气流", () => {
    const base = weatherOf(migrateGameSaveV2ToV3(legacyV2(120)));
    const nextMinute = weatherOf(migrateGameSaveV2ToV3(legacyV2(121)));
    expect(nextMinute.lastProcessedMinute).toBe(2 * 1440 + 121);
    expect(nextMinute.naturalWindow.startsAtMinute).toBe(2 * 1440 + 121);
    expect(nextMinute).not.toEqual(base);
    const otherState = weatherOf(migrateGameSaveV2ToV3(legacyV2(120, 987654321)));
    expect(otherState).not.toEqual(base);
    expect(otherState.rng).not.toEqual(base.rng);
    expect(weatherOf(migrateGameSaveV2ToV3(legacyV2(120, 987654321)))).toEqual(otherState);
  });

  it("损坏时间时迁移回退 0（不猜测），留给后续严格校验拒绝；缺失日历回退内置默认日历", () => {
    const badTime = legacyV2(579);
    (badTime.session as { clock: { time: { minuteOfDay: number } } }).clock.time.minuteOfDay = 9999;
    expect(weatherOf(migrateGameSaveV2ToV3(badTime)).lastProcessedMinute).toBe(0);
    const noCalendar = legacyV2(12);
    delete (noCalendar.session as { config?: unknown }).config;
    const migrated = migrateGameSaveV2ToV3(noCalendar);
    expect(weatherOf(migrated).lastProcessedMinute).toBe(2 * 1440 + 12);
    expect(weatherOf(migrated).forecast.length).toBeGreaterThan(0);
  });
});

describe("TASK-010A 独立可重复 v1→v3 串联迁移函数", () => {
  it("v1→v2→v3 串联与直接 v1→v3 相等：事件空状态 + 天气引导在存档分钟；不重放/不重抽；可重复/幂等", () => {
    const v1 = legacy(579);
    const before = JSON.stringify(v1);
    const chained = migrateGameSaveV2ToV3(migrateGameSaveV1ToV2(v1));
    const direct = migrateGameSaveV1ToV3(v1);
    expect(JSON.stringify(v1)).toBe(before);
    expect(direct).toEqual(chained);
    expect(direct.schemaVersion).toBe(3);
    expect(direct.sample).toEqual({ keep: true });
    const savedMinute = 2 * 1440 + 579;
    expect(direct.worldEvents).toEqual({
      schemaVersion: 1, lastProcessedMinute: savedMinute, eventSequence: 0,
      activeEvents: [], firedOccurrences: [], cooldowns: [], history: [],
    });
    expect(weatherOf(direct).lastProcessedMinute).toBe(savedMinute);
    expect(weatherOf(direct).naturalWindow.startsAtMinute).toBe(savedMinute);
    expect(weatherOf(direct).forecast.length).toBeGreaterThan(0);
    // 幂等：对 v3/v2 结果再调用 v1→v3 不再加/不重抽
    expect(migrateGameSaveV1ToV3(direct)).toEqual(direct);
    expect(migrateGameSaveV1ToV3(migrateGameSaveV1ToV2(v1))).toEqual(direct);
    // 重复执行确定性
    expect(migrateGameSaveV1ToV3(legacy(579))).toEqual(direct);
  });

  it("v1 的天气种子与 v2 一样只依赖存档分钟与旧 Session RNG：无 Session 随机态时仍确定非零", () => {
    const migrated = migrateGameSaveV1ToV3(legacy(12));
    expect(weatherOf(migrated).rng.state).toBeGreaterThan(0);
    expect(weatherOf(migrated).lastProcessedMinute).toBe(2 * 1440 + 12);
    expect(migrateGameSaveV1ToV3(legacy(12))).toEqual(migrated);
  });
});

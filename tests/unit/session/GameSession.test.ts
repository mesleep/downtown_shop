import { describe, expect, it } from "vitest";
import {
  GameSession,
  SessionError,
} from "../../../assets/scripts/application/session/GameSession";
import type { SessionSnapshot } from "../../../assets/scripts/application/session/SessionSnapshot";
import type { SeasonId } from "../../../assets/scripts/domain/time/GameCalendar";
import { ClockError } from "../../../assets/scripts/domain/time/WorldClock";
import { createTestSession } from "../../fixtures/config/ProductionConfigFixture";

function cloneSnapshot(snapshot: SessionSnapshot): SessionSnapshot {
  return JSON.parse(JSON.stringify(snapshot)) as SessionSnapshot;
}

function expectSessionError(action: () => void, code: SessionError["code"]): void {
  try {
    action();
  } catch (error: unknown) {
    expect(error).toBeInstanceOf(SessionError);
    expect((error as SessionError).code).toBe(code);
    return;
  }
  throw new Error("Expected SessionError");
}

describe("GameSession", () => {
  it("新会话默认从第 1 天 08:00、默认速度与确定性随机状态开始", () => {
    const session = createTestSession();
    expect(session.getTime()).toEqual({ dayIndex: 0, minuteOfDay: 480 });
    expect(session.getDate()).toEqual({
      year: 1,
      seasonId: "spring",
      dayOfSeason: 1,
      hour: 8,
      minute: 0,
    });
    expect(session.getConfig()).toEqual({
      calendar: {
        minutesPerDay: 1440,
        daysPerSeason: 28,
        seasonsPerYear: 4,
        seasonOrder: ["spring", "summer", "autumn", "winter"],
      },
      timeSpeed: { realMillisecondsPerGameMinute: 625 },
    });
    expect(session.getSnapshot().sessionFormatVersion).toBe(1);
    expect(session.getSnapshot().random.algorithm).toBe("xorshift32-v1");
    expect(session.isPaused()).toBe(false);
  });

  it("T15 会话快照 JSON 往返后时间、余量与 RNG 后续序列一致", () => {
    const original = createTestSession({ randomSeed: 0x12345678 });
    original.advanceRealTime(1000);
    original.nextRandomUint32();
    original.nextRandomUint32();
    original.nextRandomUint32();
    const snapshot = original.getSnapshot();
    const json = JSON.stringify(snapshot);
    const restored = GameSession.restore(JSON.parse(json) as unknown);

    expect(restored.getTime()).toEqual(original.getTime());
    expect(restored.getDate()).toEqual(original.getDate());
    expect(restored.getSnapshot()).toEqual(snapshot);
    expect(restored.getSnapshot().clock.accumulatedMilliseconds).toBe(375);

    const originalTail = Array.from({ length: 8 }, () => original.nextRandomUint32());
    const restoredTail = Array.from({ length: 8 }, () => restored.nextRandomUint32());
    expect(restoredTail).toEqual(originalTail);

    expect(original.advanceRealTime(250).to).toEqual(restored.advanceRealTime(250).to);
    expect(original.getTime()).toEqual(restored.getTime());
    expect(original.getSnapshot()).toEqual(restored.getSnapshot());
  });

  it("T16 明确拒绝无效快照与不支持的会话格式版本", () => {
    const session = createTestSession({ randomSeed: 0x12345678 });
    session.advanceRealTime(1000);
    const base = session.getSnapshot();

    expectSessionError(() => GameSession.restore(null), "INVALID_SESSION_SNAPSHOT");
    expectSessionError(() => GameSession.restore([]), "INVALID_SESSION_SNAPSHOT");
    expectSessionError(
      () => GameSession.restore({ ...base, sessionFormatVersion: 2 }),
      "UNSUPPORTED_SESSION_FORMAT_VERSION",
    );
    expectSessionError(() => GameSession.restore({}), "UNSUPPORTED_SESSION_FORMAT_VERSION");

    const invalidSnapshots: unknown[] = [];
    const withoutConfig = cloneSnapshot(base) as unknown as Record<string, unknown>;
    delete withoutConfig.config;
    invalidSnapshots.push(withoutConfig);

    const negativeDay = cloneSnapshot(base);
    (negativeDay.clock.time as { dayIndex: number }).dayIndex = -1;
    invalidSnapshots.push(negativeDay);

    const minuteTooLarge = cloneSnapshot(base);
    (minuteTooLarge.clock.time as { minuteOfDay: number }).minuteOfDay = 1440;
    invalidSnapshots.push(minuteTooLarge);

    const remainderTooLarge = cloneSnapshot(base);
    (remainderTooLarge.clock as { accumulatedMilliseconds: number }).accumulatedMilliseconds = 625;
    invalidSnapshots.push(remainderTooLarge);

    const remainderNegative = cloneSnapshot(base);
    (remainderNegative.clock as { accumulatedMilliseconds: number }).accumulatedMilliseconds = -1;
    invalidSnapshots.push(remainderNegative);

    const zeroRandomState = cloneSnapshot(base);
    (zeroRandomState.random as { state: number }).state = 0;
    invalidSnapshots.push(zeroRandomState);

    const unknownAlgorithm = cloneSnapshot(base);
    (unknownAlgorithm.random as { algorithm: string }).algorithm = "xorshift64-v2";
    invalidSnapshots.push(unknownAlgorithm);

    const invalidCalendar = cloneSnapshot(base);
    (invalidCalendar.config.calendar as { minutesPerDay: number }).minutesPerDay = 0;
    invalidSnapshots.push(invalidCalendar);

    const invalidSpeed = cloneSnapshot(base);
    (invalidSpeed.config.timeSpeed as { realMillisecondsPerGameMinute: number }).realMillisecondsPerGameMinute = 0;
    invalidSnapshots.push(invalidSpeed);

    for (const invalid of invalidSnapshots) {
      expectSessionError(() => GameSession.restore(invalid), "INVALID_SESSION_SNAPSHOT");
    }
  });

  it("T17 外部修改快照、配置或查询结果不影响内部会话；恢复后修改源快照也不影响恢复结果", () => {
    const session = createTestSession({ randomSeed: 0x12345678 });
    session.advanceRealTime(1000);
    const baseline = session.getSnapshot();

    const exposed = session.getSnapshot();
    (exposed.clock.time as { dayIndex: number }).dayIndex = 99;
    (exposed.clock as { accumulatedMilliseconds: number }).accumulatedMilliseconds = 999;
    (exposed.random as { state: number }).state = 0;
    (exposed.config.timeSpeed as { realMillisecondsPerGameMinute: number }).realMillisecondsPerGameMinute = 1;
    (exposed.config.calendar.seasonOrder as SeasonId[]).push("winter");
    expect(session.getSnapshot()).toEqual(baseline);

    const time = session.getTime();
    (time as { minuteOfDay: number }).minuteOfDay = 0;
    const date = session.getDate();
    (date as { year: number }).year = 999;
    const config = session.getConfig();
    (config.calendar as { minutesPerDay: number }).minutesPerDay = 1;
    expect(session.getTime()).toEqual(baseline.clock.time);
    expect(session.getDate().year).toBe(1);
    expect(session.getConfig()).toEqual(baseline.config);

    const source = cloneSnapshot(baseline);
    const restored = GameSession.restore(source);
    (source.clock.time as { minuteOfDay: number }).minuteOfDay = 0;
    (source.random as { state: number }).state = 0;
    (source.config.calendar.seasonOrder as SeasonId[]).push("spring");
    expect(restored.getSnapshot()).toEqual(baseline);
  });

  it("查询、快照、日历和 HUD 所需的只读访问不消耗 RNG 序列", () => {
    const queried = createTestSession({ randomSeed: 0x12345678 });
    const control = createTestSession({ randomSeed: 0x12345678 });
    queried.getTime();
    queried.getDate();
    queried.getConfig();
    queried.getSnapshot();
    queried.getSnapshot();
    queried.getRandomAlgorithm();
    queried.isPaused();
    queried.getPauseCount();

    expect(Array.from({ length: 6 }, () => queried.nextRandomUint32())).toEqual(
      Array.from({ length: 6 }, () => control.nextRandomUint32()),
    );
  });

  it("暂停令牌由会话协调；暂停时现实时间不推进，显式推进被拒绝，令牌不进入快照", () => {
    const session = createTestSession();
    session.advanceRealTime(1000);
    const manual = session.acquirePause("manual");
    const background = session.acquirePause("app-background");
    expect(session.getPauseCount()).toBe(2);

    const before = session.getTime();
    expect(session.advanceRealTime(9_999_999).to).toEqual(before);
    expect(session.getSnapshot().clock.accumulatedMilliseconds).toBe(375);
    expect(() => session.advanceGameMinutes(1)).toThrowError(ClockError);

    const restoredWhilePaused = GameSession.restore(session.getSnapshot());
    expect(restoredWhilePaused.isPaused()).toBe(false);
    expect(restoredWhilePaused.getPauseCount()).toBe(0);

    session.releasePause(manual);
    expect(session.isPaused()).toBe(true);
    expect(session.advanceRealTime(10_000).to).toEqual(before);
    session.releasePause(background);
    expect(session.isPaused()).toBe(false);
    expect(session.advanceRealTime(250).elapsedGameMinutes).toBe(1);
    expect(session.getTime()).toEqual({ dayIndex: 0, minuteOfDay: 482 });
  });

  it("T19 自定义速度与日历在会话和 JSON 恢复后保持含义一致", () => {
    const custom = createTestSession({
      calendarConfig: {
        minutesPerDay: 120,
        daysPerSeason: 2,
        seasonsPerYear: 2,
        seasonOrder: ["autumn", "winter"],
      },
      timeSpeed: { realMillisecondsPerGameMinute: 100 },
      initialTime: { dayIndex: 3, minuteOfDay: 119 },
      randomSeed: 7,
    });
    custom.advanceRealTime(100);
    expect(custom.getTime()).toEqual({ dayIndex: 4, minuteOfDay: 0 });
    expect(custom.getDate()).toEqual({
      year: 2,
      seasonId: "autumn",
      dayOfSeason: 1,
      hour: 0,
      minute: 0,
    });

    const restored = GameSession.restore(JSON.parse(JSON.stringify(custom.getSnapshot())) as unknown);
    expect(restored.getConfig()).toEqual(custom.getConfig());
    expect(restored.getTime()).toEqual(custom.getTime());
    expect(restored.getDate()).toEqual(custom.getDate());
    expect(restored.advanceRealTime(100).to).toEqual(custom.advanceRealTime(100).to);
    expect(restored.getTime()).toEqual(custom.getTime());
  });

  it("随机数由会话统一消费并可复现", () => {
    const first = createTestSession({ randomSeed: 1 });
    const second = createTestSession({ randomSeed: 1 });
    const firstUint = first.nextRandomUint32();
    const secondUint = second.nextRandomUint32();
    expect(firstUint).toBe(270369);
    expect(secondUint).toBe(firstUint);
    expect(first.nextRandomFloat()).toBe(second.nextRandomFloat());
  });
});

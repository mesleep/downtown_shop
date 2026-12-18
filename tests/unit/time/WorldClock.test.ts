import { describe, expect, it } from "vitest";
import { GameCalendar } from "../../../assets/scripts/domain/time/GameCalendar";
import { PauseError } from "../../../assets/scripts/domain/time/PauseTokens";
import { ClockError, WorldClock } from "../../../assets/scripts/domain/time/WorldClock";

function expectClockError(action: () => void, code: ClockError["code"]): void {
  try {
    action();
  } catch (error: unknown) {
    expect(error).toBeInstanceOf(ClockError);
    expect((error as ClockError).code).toBe(code);
    return;
  }
  throw new Error("Expected ClockError");
}

describe("WorldClock", () => {
  it("T01 新游戏从第 1 天 08:00（dayIndex 0 / minuteOfDay 480）开始", () => {
    const clock = new WorldClock();
    expect(clock.getTime()).toEqual({ dayIndex: 0, minuteOfDay: 480 });
    expect(clock.getAccumulatedMilliseconds()).toBe(0);
    expect(clock.isPaused()).toBe(false);
    expect(clock.getTimeSpeed()).toEqual({ realMillisecondsPerGameMinute: 625 });
  });

  it("T02 推进 625ms 恰好增加 1 游戏分钟", () => {
    const clock = new WorldClock();
    const result = clock.advanceRealTime(625);
    expect(result).toEqual({
      from: { dayIndex: 0, minuteOfDay: 480 },
      to: { dayIndex: 0, minuteOfDay: 481 },
      elapsedGameMinutes: 1,
      crossedDays: 0,
      crossedSeasons: 0,
    });
    expect(clock.getAccumulatedMilliseconds()).toBe(0);
  });

  it("T03 多次短时间累积保留整数毫秒余量（1000ms + 250ms）", () => {
    const clock = new WorldClock();
    expect(clock.advanceRealTime(1000).elapsedGameMinutes).toBe(1);
    expect(clock.getTime()).toEqual({ dayIndex: 0, minuteOfDay: 481 });
    expect(clock.getAccumulatedMilliseconds()).toBe(375);

    expect(clock.advanceRealTime(250).elapsedGameMinutes).toBe(1);
    expect(clock.getTime()).toEqual({ dayIndex: 0, minuteOfDay: 482 });
    expect(clock.getAccumulatedMilliseconds()).toBe(0);
  });

  it("T04 不同分段推进相同总时长得到相同最终时间与余量", () => {
    const totalMilliseconds = 625 * 1440 * 2 + 333;
    const oneShot = new WorldClock();
    oneShot.advanceRealTime(totalMilliseconds);

    const segmented = new WorldClock();
    const segments = [1, 17, 123, 1000, 500000];
    const used = segments.reduce((sum, value) => sum + value, 0);
    segments.push(totalMilliseconds - used);
    let elapsed = 0;
    for (const segment of segments) {
      elapsed += segmented.advanceRealTime(segment).elapsedGameMinutes;
    }

    expect(segmented.getTime()).toEqual(oneShot.getTime());
    expect(segmented.getAccumulatedMilliseconds()).toBe(oneShot.getAccumulatedMilliseconds());
    expect(elapsed).toBe(oneShot.advanceRealTime(0).elapsedGameMinutes + 2880);
    expect(oneShot.getAccumulatedMilliseconds()).toBe(333);
  });

  it("T05 23:59 跨天到次日 00:00", () => {
    const clock = new WorldClock({ initialTime: { dayIndex: 0, minuteOfDay: 1439 } });
    const result = clock.advanceRealTime(625);
    expect(result.to).toEqual({ dayIndex: 1, minuteOfDay: 0 });
    expect(result.elapsedGameMinutes).toBe(1);
    expect(result.crossedDays).toBe(1);
    expect(result.crossedSeasons).toBe(0);
  });

  it("T06 春季最后一天跨入夏季", () => {
    const clock = new WorldClock({ initialTime: { dayIndex: 27, minuteOfDay: 480 } });
    const result = clock.advanceGameMinutes(1440);
    expect(result.to).toEqual({ dayIndex: 28, minuteOfDay: 480 });
    expect(result.crossedDays).toBe(1);
    expect(result.crossedSeasons).toBe(1);
    expect(new GameCalendar().getDate(result.to)).toMatchObject({
      year: 1,
      seasonId: "summer",
      dayOfSeason: 1,
    });
  });

  it("T07 冬季最后一天跨年", () => {
    const clock = new WorldClock({ initialTime: { dayIndex: 111, minuteOfDay: 480 } });
    const result = clock.advanceGameMinutes(1440);
    expect(result.to).toEqual({ dayIndex: 112, minuteOfDay: 480 });
    expect(result.crossedDays).toBe(1);
    expect(result.crossedSeasons).toBe(1);
    expect(new GameCalendar().getDate(result.to)).toMatchObject({
      year: 2,
      seasonId: "spring",
      dayOfSeason: 1,
    });
  });

  it("T08 一次推进多个游戏日时日期、跨日与跨季计数正确", () => {
    const clock = new WorldClock();
    const minutes = 2 * 112 * 1440 + 5 * 1440 + 17;
    const result = clock.advanceGameMinutes(minutes);
    expect(result.elapsedGameMinutes).toBe(minutes);
    expect(result.to).toEqual({ dayIndex: 229, minuteOfDay: 497 });
    expect(result.crossedDays).toBe(229);
    expect(result.crossedSeasons).toBe(8);
    expect(new GameCalendar().getDate(result.to)).toMatchObject({
      year: 3,
      seasonId: "spring",
      dayOfSeason: 6,
      hour: 8,
      minute: 17,
    });
  });

  it("T09 暂停期间传入现实时间不推进、不累积，并保留原余量", () => {
    const clock = new WorldClock();
    clock.advanceRealTime(1000);
    const token = clock.acquirePause("manual");
    const before = clock.getTime();
    const pausedResult = clock.advanceRealTime(3_600_000);
    expect(pausedResult.from).toEqual(before);
    expect(pausedResult.to).toEqual(before);
    expect(pausedResult.elapsedGameMinutes).toBe(0);
    expect(pausedResult.crossedDays).toBe(0);
    expect(pausedResult.crossedSeasons).toBe(0);
    expect(clock.getAccumulatedMilliseconds()).toBe(375);

    clock.releasePause(token);
    expect(clock.advanceRealTime(250).elapsedGameMinutes).toBe(1);
    expect(clock.getAccumulatedMilliseconds()).toBe(0);
  });

  it("T10 多个暂停令牌必须全部释放才能继续；重复释放不影响其他令牌", () => {
    const clock = new WorldClock();
    const manual = clock.acquirePause("manual");
    const dialogue = clock.acquirePause("dialogue");
    const menu = clock.acquirePause("menu");
    expect(clock.getPauseCount()).toBe(3);

    clock.releasePause(manual);
    expect(clock.isPaused()).toBe(true);
    expect(clock.getPauseCount()).toBe(2);
    clock.releasePause(manual);
    clock.releasePause("not-a-token");
    expect(clock.getPauseCount()).toBe(2);
    expect(clock.advanceRealTime(625).elapsedGameMinutes).toBe(0);

    clock.releasePause(dialogue);
    expect(clock.isPaused()).toBe(true);
    expect(clock.advanceRealTime(625).elapsedGameMinutes).toBe(0);

    clock.releasePause(menu);
    expect(clock.isPaused()).toBe(false);
    expect(clock.getPauseCount()).toBe(0);
    expect(clock.advanceRealTime(625).elapsedGameMinutes).toBe(1);
  });

  it("T11 后台挂起令牌期间不补算后台时间，恢复后只累积新时间", () => {
    const clock = new WorldClock();
    clock.advanceRealTime(1000);
    const background = clock.acquirePause("app-background");
    const before = clock.getTime();
    expect(clock.advanceRealTime(10_000_000).to).toEqual(before);
    expect(clock.getAccumulatedMilliseconds()).toBe(375);
    clock.releasePause(background);
    expect(clock.advanceRealTime(250).elapsedGameMinutes).toBe(1);
    expect(clock.getTime()).toEqual({ dayIndex: 0, minuteOfDay: 482 });
    expect(clock.getAccumulatedMilliseconds()).toBe(0);
  });

  it("显式推进游戏分钟不改变既有毫秒余量；暂停时拒绝显式推进", () => {
    const clock = new WorldClock();
    clock.advanceRealTime(1000);
    const result = clock.advanceGameMinutes(60);
    expect(result.to).toEqual({ dayIndex: 0, minuteOfDay: 541 });
    expect(clock.getAccumulatedMilliseconds()).toBe(375);

    const token = clock.acquirePause("menu");
    const before = clock.getTime();
    expectClockError(() => clock.advanceGameMinutes(1), "CLOCK_PAUSED");
    expect(clock.getTime()).toEqual(before);
    expect(clock.getAccumulatedMilliseconds()).toBe(375);
    clock.releasePause(token);
  });

  it("T18 非法现实时间、游戏分钟和溢出输入被拒绝且状态不变", () => {
    const clock = new WorldClock();
    clock.advanceRealTime(1000);
    const before = clock.getTime();
    const remainder = clock.getAccumulatedMilliseconds();

    for (const value of [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER + 1]) {
      expectClockError(() => clock.advanceRealTime(value), "INVALID_ELAPSED_MILLISECONDS");
    }
    expectClockError(() => clock.advanceRealTime(Number.MAX_SAFE_INTEGER), "TIME_OVERFLOW");
    for (const value of [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER + 1]) {
      expectClockError(() => clock.advanceGameMinutes(value), "INVALID_GAME_MINUTES");
    }
    expectClockError(() => clock.advanceGameMinutes(Number.MAX_SAFE_INTEGER), "TIME_OVERFLOW");

    expect(clock.getTime()).toEqual(before);
    expect(clock.getAccumulatedMilliseconds()).toBe(remainder);
  });

  it("T19 自定义时间速度与日历按配置运行，并验证配置边界", () => {
    const calendar = new GameCalendar({
      minutesPerDay: 120,
      daysPerSeason: 2,
      seasonsPerYear: 2,
      seasonOrder: ["autumn", "winter"],
    });
    const clock = new WorldClock({
      calendar,
      timeSpeed: { realMillisecondsPerGameMinute: 100 },
      initialTime: { dayIndex: 3, minuteOfDay: 119 },
    });
    const result = clock.advanceRealTime(100);
    expect(result.to).toEqual({ dayIndex: 4, minuteOfDay: 0 });
    expect(result.crossedDays).toBe(1);
    expect(result.crossedSeasons).toBe(1);
    expect(calendar.getDate(result.to)).toEqual({
      year: 2,
      seasonId: "autumn",
      dayOfSeason: 1,
      hour: 0,
      minute: 0,
    });

    expectClockError(
      () => new WorldClock({ timeSpeed: { realMillisecondsPerGameMinute: 0 } }),
      "INVALID_TIME_SPEED",
    );
    expectClockError(
      () => new WorldClock({ timeSpeed: { realMillisecondsPerGameMinute: 1.5 } }),
      "INVALID_TIME_SPEED",
    );
    expectClockError(
      () => new WorldClock({ initialAccumulatedMilliseconds: 625 }),
      "INVALID_INITIAL_ACCUMULATED_MILLISECONDS",
    );
    try {
      clock.acquirePause("  ");
      throw new Error("Expected PauseError");
    } catch (error: unknown) {
      expect(error).toBeInstanceOf(PauseError);
      expect((error as PauseError).code).toBe("INVALID_PAUSE_REASON");
    }
  });

  it("返回的时间对象与内部状态隔离", () => {
    const clock = new WorldClock();
    const time = clock.getTime();
    (time as { minuteOfDay: number }).minuteOfDay = 0;
    const result = clock.advanceGameMinutes(1);
    (result.to as { minuteOfDay: number }).minuteOfDay = 0;
    expect(clock.getTime()).toEqual({ dayIndex: 0, minuteOfDay: 481 });
  });
});

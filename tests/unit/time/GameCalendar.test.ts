import { describe, expect, it } from "vitest";
import {
  CalendarError,
  DEFAULT_CALENDAR_CONFIG,
  GameCalendar,
  type SeasonId,
} from "../../../assets/scripts/domain/time/GameCalendar";

function expectCalendarError(action: () => void, code: "INVALID_CALENDAR_CONFIG" | "INVALID_GAME_TIME"): void {
  try {
    action();
  } catch (error: unknown) {
    expect(error).toBeInstanceOf(CalendarError);
    expect((error as CalendarError).code).toBe(code);
    return;
  }
  throw new Error("Expected CalendarError");
}

describe("GameCalendar", () => {
  it("默认日历规则为 1440 分/日、28 日/季、四季一年", () => {
    expect(DEFAULT_CALENDAR_CONFIG).toEqual({
      minutesPerDay: 1440,
      daysPerSeason: 28,
      seasonsPerYear: 4,
      seasonOrder: ["spring", "summer", "autumn", "winter"],
    });
    const calendar = new GameCalendar();
    expect(calendar.getConfig()).toEqual(DEFAULT_CALENDAR_CONFIG);
    expect(calendar.getDaysPerYear()).toBe(112);
  });

  it("从统一时间推导年、季节、季内天与时分", () => {
    const calendar = new GameCalendar();
    const cases: Array<{
      dayIndex: number;
      year: number;
      seasonId: SeasonId;
      dayOfSeason: number;
    }> = [
      { dayIndex: 0, year: 1, seasonId: "spring", dayOfSeason: 1 },
      { dayIndex: 27, year: 1, seasonId: "spring", dayOfSeason: 28 },
      { dayIndex: 28, year: 1, seasonId: "summer", dayOfSeason: 1 },
      { dayIndex: 56, year: 1, seasonId: "autumn", dayOfSeason: 1 },
      { dayIndex: 84, year: 1, seasonId: "winter", dayOfSeason: 1 },
      { dayIndex: 111, year: 1, seasonId: "winter", dayOfSeason: 28 },
      { dayIndex: 112, year: 2, seasonId: "spring", dayOfSeason: 1 },
    ];

    for (const item of cases) {
      expect(calendar.getDate({ dayIndex: item.dayIndex, minuteOfDay: 0 })).toEqual({
        year: item.year,
        seasonId: item.seasonId,
        dayOfSeason: item.dayOfSeason,
        hour: 0,
        minute: 0,
      });
    }

    expect(calendar.getDate({ dayIndex: 112, minuteOfDay: 480 })).toEqual({
      year: 2,
      seasonId: "spring",
      dayOfSeason: 1,
      hour: 8,
      minute: 0,
    });
    expect(calendar.getDate({ dayIndex: 0, minuteOfDay: 1439 })).toMatchObject({
      hour: 23,
      minute: 59,
    });
  });

  it("支持自定义季节顺序、季长、年长和每日分钟数", () => {
    const calendar = new GameCalendar({
      minutesPerDay: 120,
      daysPerSeason: 2,
      seasonsPerYear: 2,
      seasonOrder: ["winter", "summer"],
    });

    expect(calendar.getDaysPerYear()).toBe(4);
    expect(calendar.getDate({ dayIndex: 5, minuteOfDay: 61 })).toEqual({
      year: 2,
      seasonId: "winter",
      dayOfSeason: 2,
      hour: 1,
      minute: 1,
    });
  });

  it("日历查询结果和配置副本不泄漏内部状态", () => {
    const calendar = new GameCalendar();
    const config = calendar.getConfig();
    (config.seasonOrder as SeasonId[]).push("winter");
    expect(calendar.getConfig()).toEqual(DEFAULT_CALENDAR_CONFIG);
    expect(calendar.getDate({ dayIndex: 0, minuteOfDay: 0 })).toMatchObject({ seasonId: "spring" });
  });

  it("拒绝非法时间且不产生猜测的日期", () => {
    const calendar = new GameCalendar();
    for (const time of [
      { dayIndex: -1, minuteOfDay: 0 },
      { dayIndex: 0, minuteOfDay: -1 },
      { dayIndex: 0, minuteOfDay: 1440 },
      { dayIndex: 1.5, minuteOfDay: 0 },
      { dayIndex: 0, minuteOfDay: 1.2 },
      { dayIndex: Number.NaN, minuteOfDay: 0 },
      { dayIndex: 0, minuteOfDay: Number.POSITIVE_INFINITY },
    ]) {
      expectCalendarError(() => calendar.getDate(time), "INVALID_GAME_TIME");
    }
  });

  it("拒绝非法日历配置", () => {
    const valid = {
      minutesPerDay: 1440,
      daysPerSeason: 28,
      seasonsPerYear: 4,
      seasonOrder: ["spring", "summer", "autumn", "winter"] as SeasonId[],
    };
    const invalidConfigs: unknown[] = [
      null,
      { ...valid, minutesPerDay: 0 },
      { ...valid, minutesPerDay: 1441 },
      { ...valid, minutesPerDay: 1440.5 },
      { ...valid, daysPerSeason: 0 },
      { ...valid, daysPerSeason: Number.MAX_SAFE_INTEGER, seasonsPerYear: 4 },
      { ...valid, seasonsPerYear: 5 },
      { ...valid, seasonOrder: ["spring", "summer", "autumn"] },
      { ...valid, seasonOrder: ["spring", "summer", "autumn", "spring"] },
      { ...valid, seasonOrder: ["spring", "summer", "autumn", "monsoon"] },
    ];

    for (const config of invalidConfigs) {
      expectCalendarError(() => new GameCalendar(config as never), "INVALID_CALENDAR_CONFIG");
    }
  });
});

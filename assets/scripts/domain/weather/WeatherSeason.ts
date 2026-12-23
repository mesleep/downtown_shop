/**
 * TASK-010A — 天气读取既有日历季节的只读适配。
 *
 * 权威季节仍由 GameCalendar / balance.calendar 推导（每季 28 日、春夏秋冬 order）。
 * 天气快照不保存季节、年份或季进度；这里只把绝对游戏分钟映射为既有 SeasonId。
 * 统一存档的绝对分钟按 1440 分钟/天计算（与 GameSaveSnapshot/GameBootstrap 一致），
 * 因此第一版要求传入日历的 minutesPerDay 必须是 1440，避免出现第二套日长语义。
 */
import type { CalendarConfig, SeasonId } from "../time/GameCalendar";
import { WEATHER_MINUTES_PER_DAY } from "./WeatherTypes";

export type WeatherSeasonResolver = (absMinute: number) => SeasonId;

export class WeatherSeasonCalendarError extends Error {
  public constructor(
    public readonly code: "WEATHER_CALENDAR_UNSUPPORTED" | "WEATHER_SEASON_MINUTE_INVALID",
    message: string,
  ) {
    super(message);
    this.name = "WeatherSeasonCalendarError";
  }
}

/** 由权威 CalendarConfig 生成纯函数式季节解析器；不持有/缓存可变季节状态。 */
export function createWeatherSeasonResolver(
  calendar: Pick<CalendarConfig, "minutesPerDay" | "daysPerSeason" | "seasonOrder">,
): WeatherSeasonResolver {
  if (calendar.minutesPerDay !== WEATHER_MINUTES_PER_DAY) {
    throw new WeatherSeasonCalendarError(
      "WEATHER_CALENDAR_UNSUPPORTED",
      `Weather requires a 1440-minute day calendar (got minutesPerDay=${String(calendar.minutesPerDay)}); the unified save absolute minute uses 1440 minutes/day.`,
    );
  }
  const daysPerSeason = calendar.daysPerSeason;
  const seasonOrder = calendar.seasonOrder;
  if (!Number.isSafeInteger(daysPerSeason) || daysPerSeason <= 0 || !Array.isArray(seasonOrder) || seasonOrder.length === 0) {
    throw new WeatherSeasonCalendarError("WEATHER_CALENDAR_UNSUPPORTED", "Weather calendar requires a positive integer daysPerSeason and a non-empty seasonOrder.");
  }
  const daysPerYear = daysPerSeason * seasonOrder.length;
  if (!Number.isSafeInteger(daysPerYear) || daysPerYear <= 0) {
    throw new WeatherSeasonCalendarError("WEATHER_CALENDAR_UNSUPPORTED", "Calendar year length is outside the safe integer range.");
  }
  return (absMinute: number): SeasonId => {
    if (!Number.isSafeInteger(absMinute) || absMinute < 0) {
      throw new WeatherSeasonCalendarError("WEATHER_SEASON_MINUTE_INVALID", `Absolute game minute must be a non-negative safe integer; got ${String(absMinute)}.`);
    }
    const dayIndex = Math.floor(absMinute / WEATHER_MINUTES_PER_DAY);
    const dayOfYear = dayIndex % daysPerYear;
    const seasonIndex = Math.floor(dayOfYear / daysPerSeason);
    const seasonId = seasonOrder[seasonIndex];
    if (seasonId === undefined) {
      throw new WeatherSeasonCalendarError("WEATHER_CALENDAR_UNSUPPORTED", `Season index ${seasonIndex} is outside the configured seasonOrder.`);
    }
    return seasonId;
  };
}

import type { GameTime } from "./GameTime";

export type SeasonId = "spring" | "summer" | "autumn" | "winter";

export const SEASON_IDS: readonly SeasonId[] = Object.freeze([
  "spring",
  "summer",
  "autumn",
  "winter",
]);

export interface CalendarConfig {
  readonly minutesPerDay: number;
  readonly daysPerSeason: number;
  readonly seasonsPerYear: number;
  readonly seasonOrder: readonly SeasonId[];
}

export const DEFAULT_CALENDAR_CONFIG: CalendarConfig = Object.freeze({
  minutesPerDay: 1440,
  daysPerSeason: 28,
  seasonsPerYear: 4,
  seasonOrder: SEASON_IDS,
});

export interface CalendarDate {
  readonly year: number;
  readonly seasonId: SeasonId;
  readonly dayOfSeason: number;
  readonly hour: number;
  readonly minute: number;
}

export type CalendarErrorCode =
  | "INVALID_CALENDAR_CONFIG"
  | "INVALID_GAME_TIME";

export class CalendarError extends Error {
  public constructor(
    public readonly code: CalendarErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "CalendarError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isSafeIntegerInRange(value: unknown, minimum: number, maximum: number): value is number {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= minimum &&
    value <= maximum
  );
}

function isSeasonId(value: unknown): value is SeasonId {
  return typeof value === "string" && (SEASON_IDS as readonly string[]).includes(value);
}

/**
 * 解析并复制日历配置。任何字段缺失或越界都会报错，不静默回退到默认值。
 * minutesPerDay 受 GameTime 契约限制为 1..1440；未来若需更长的一天，先扩展契约与测试。
 */
export function parseCalendarConfig(input: unknown): CalendarConfig {
  if (!isRecord(input)) {
    throw new CalendarError("INVALID_CALENDAR_CONFIG", "Calendar config must be an object.");
  }

  const { minutesPerDay, daysPerSeason, seasonsPerYear, seasonOrder } = input;
  if (!isSafeIntegerInRange(minutesPerDay, 1, 1440)) {
    throw new CalendarError(
      "INVALID_CALENDAR_CONFIG",
      "calendar.minutesPerDay must be an integer in 1..1440.",
    );
  }
  if (!isSafeIntegerInRange(daysPerSeason, 1, Number.MAX_SAFE_INTEGER)) {
    throw new CalendarError(
      "INVALID_CALENDAR_CONFIG",
      "calendar.daysPerSeason must be a positive safe integer.",
    );
  }
  if (!isSafeIntegerInRange(seasonsPerYear, 1, SEASON_IDS.length)) {
    throw new CalendarError(
      "INVALID_CALENDAR_CONFIG",
      "calendar.seasonsPerYear must be an integer in 1..4.",
    );
  }
  if (!Array.isArray(seasonOrder) || seasonOrder.length !== seasonsPerYear) {
    throw new CalendarError(
      "INVALID_CALENDAR_CONFIG",
      "calendar.seasonOrder length must equal seasonsPerYear.",
    );
  }

  const parsedOrder: SeasonId[] = [];
  const seen = new Set<SeasonId>();
  for (const item of seasonOrder) {
    if (!isSeasonId(item) || seen.has(item)) {
      throw new CalendarError(
        "INVALID_CALENDAR_CONFIG",
        "calendar.seasonOrder must contain unique known season IDs.",
      );
    }
    seen.add(item);
    parsedOrder.push(item);
  }

  if (!Number.isSafeInteger(daysPerSeason * seasonsPerYear)) {
    throw new CalendarError(
      "INVALID_CALENDAR_CONFIG",
      "calendar days per year exceeds the safe integer range.",
    );
  }

  return Object.freeze({
    minutesPerDay,
    daysPerSeason,
    seasonsPerYear,
    seasonOrder: Object.freeze(parsedOrder),
  });
}

/**
 * 统一日历只保存规则，不缓存季节/年份运行态；所有日期都从 GameTime 推导。
 */
export class GameCalendar {
  private readonly config: CalendarConfig;
  private readonly daysPerYear: number;

  public constructor(config: CalendarConfig = DEFAULT_CALENDAR_CONFIG) {
    this.config = parseCalendarConfig(config);
    this.daysPerYear = this.config.daysPerSeason * this.config.seasonsPerYear;
  }

  public getConfig(): CalendarConfig {
    return {
      minutesPerDay: this.config.minutesPerDay,
      daysPerSeason: this.config.daysPerSeason,
      seasonsPerYear: this.config.seasonsPerYear,
      seasonOrder: [...this.config.seasonOrder],
    };
  }

  public getMinutesPerDay(): number {
    return this.config.minutesPerDay;
  }

  public getDaysPerSeason(): number {
    return this.config.daysPerSeason;
  }

  public getDaysPerYear(): number {
    return this.daysPerYear;
  }

  public assertValidTime(time: GameTime): void {
    if (!isRecord(time)) {
      throw new CalendarError("INVALID_GAME_TIME", "GameTime must be an object.");
    }
    if (!isSafeIntegerInRange(time.dayIndex, 0, Number.MAX_SAFE_INTEGER)) {
      throw new CalendarError("INVALID_GAME_TIME", "dayIndex must be a non-negative safe integer.");
    }
    if (!isSafeIntegerInRange(time.minuteOfDay, 0, this.config.minutesPerDay - 1)) {
      throw new CalendarError(
        "INVALID_GAME_TIME",
        `minuteOfDay must be an integer in 0..${this.config.minutesPerDay - 1}.`,
      );
    }
  }

  public getDate(time: GameTime): CalendarDate {
    this.assertValidTime(time);

    const yearIndex = Math.floor(time.dayIndex / this.daysPerYear);
    const dayOfYear = time.dayIndex % this.daysPerYear;
    const seasonIndex = Math.floor(dayOfYear / this.config.daysPerSeason);
    const dayOfSeason = (dayOfYear % this.config.daysPerSeason) + 1;
    const seasonId = this.config.seasonOrder[seasonIndex];
    if (seasonId === undefined) {
      throw new CalendarError("INVALID_CALENDAR_CONFIG", "Calendar season index is out of range.");
    }

    return {
      year: yearIndex + 1,
      seasonId,
      dayOfSeason,
      hour: Math.floor(time.minuteOfDay / 60),
      minute: time.minuteOfDay % 60,
    };
  }
}

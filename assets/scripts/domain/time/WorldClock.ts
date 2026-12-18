import { GameCalendar } from "./GameCalendar";
import { copyGameTime } from "./GameTime";
import type { GameTime } from "./GameTime";
import { PauseTokens } from "./PauseTokens";

export interface TimeSpeedConfig {
  readonly realMillisecondsPerGameMinute: number;
}

export const DEFAULT_TIME_SPEED: TimeSpeedConfig = Object.freeze({
  realMillisecondsPerGameMinute: 625,
});

export interface ClockAdvanceResult {
  readonly from: GameTime;
  readonly to: GameTime;
  readonly elapsedGameMinutes: number;
  readonly crossedDays: number;
  readonly crossedSeasons: number;
}

export type ClockErrorCode =
  | "INVALID_TIME_SPEED"
  | "INVALID_INITIAL_ACCUMULATED_MILLISECONDS"
  | "INVALID_ELAPSED_MILLISECONDS"
  | "INVALID_GAME_MINUTES"
  | "CLOCK_PAUSED"
  | "TIME_OVERFLOW";

export class ClockError extends Error {
  public constructor(
    public readonly code: ClockErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "ClockError";
  }
}

export interface WorldClockOptions {
  readonly calendar?: GameCalendar;
  readonly timeSpeed?: TimeSpeedConfig;
  readonly initialTime?: GameTime;
  readonly initialAccumulatedMilliseconds?: number;
  readonly pauseTokens?: PauseTokens;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parseTimeSpeed(input: unknown): TimeSpeedConfig {
  if (!isRecord(input)) {
    throw new ClockError("INVALID_TIME_SPEED", "Time speed config must be an object.");
  }
  const value = input.realMillisecondsPerGameMinute;
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value <= 0) {
    throw new ClockError(
      "INVALID_TIME_SPEED",
      "realMillisecondsPerGameMinute must be a positive safe integer.",
    );
  }
  return Object.freeze({ realMillisecondsPerGameMinute: value });
}

function isNonNegativeSafeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

const DEFAULT_INITIAL_TIME: GameTime = Object.freeze({ dayIndex: 0, minuteOfDay: 480 });

/**
 * 统一游戏时钟。现实时间只作为调用方提供的“经过毫秒”输入，绝不读取系统时间。
 * 不足一个游戏分钟的毫秒余量保存在整数中；跨日/跨季由绝对游戏分钟一次计算，不丢边界。
 */
export class WorldClock {
  private readonly calendar: GameCalendar;
  private readonly millisecondsPerGameMinute: number;
  private readonly pauseTokens: PauseTokens;
  private time: GameTime;
  private accumulatedMilliseconds: number;

  public constructor(options: WorldClockOptions = {}) {
    this.calendar = options.calendar ?? new GameCalendar();
    const timeSpeed = parseTimeSpeed(options.timeSpeed ?? DEFAULT_TIME_SPEED);
    this.millisecondsPerGameMinute = timeSpeed.realMillisecondsPerGameMinute;
    this.pauseTokens = options.pauseTokens ?? new PauseTokens();

    const initialTime = options.initialTime ?? DEFAULT_INITIAL_TIME;
    this.calendar.assertValidTime(initialTime);
    this.time = copyGameTime(initialTime);

    const remainder = options.initialAccumulatedMilliseconds ?? 0;
    if (
      typeof remainder !== "number" ||
      !Number.isSafeInteger(remainder) ||
      remainder < 0 ||
      remainder >= this.millisecondsPerGameMinute
    ) {
      throw new ClockError(
        "INVALID_INITIAL_ACCUMULATED_MILLISECONDS",
        "Initial accumulated milliseconds must be an integer in 0..millisecondsPerGameMinute-1.",
      );
    }
    this.accumulatedMilliseconds = remainder;
  }

  public getTime(): GameTime {
    return copyGameTime(this.time);
  }

  public getAccumulatedMilliseconds(): number {
    return this.accumulatedMilliseconds;
  }

  public getTimeSpeed(): TimeSpeedConfig {
    return { realMillisecondsPerGameMinute: this.millisecondsPerGameMinute };
  }

  public acquirePause(reason: string): string {
    return this.pauseTokens.acquirePause(reason);
  }

  public releasePause(token: string): void {
    this.pauseTokens.releasePause(token);
  }

  public isPaused(): boolean {
    return this.pauseTokens.isPaused();
  }

  public getPauseCount(): number {
    return this.pauseTokens.getActiveCount();
  }

  public advanceRealTime(elapsedMilliseconds: number): ClockAdvanceResult {
    if (!isNonNegativeSafeInteger(elapsedMilliseconds)) {
      throw new ClockError(
        "INVALID_ELAPSED_MILLISECONDS",
        "elapsedMilliseconds must be a non-negative safe integer.",
      );
    }

    const from = copyGameTime(this.time);
    if (this.isPaused() || elapsedMilliseconds === 0) {
      return this.noChange(from);
    }

    const accumulated = this.accumulatedMilliseconds + elapsedMilliseconds;
    if (!Number.isSafeInteger(accumulated)) {
      throw new ClockError("TIME_OVERFLOW", "Elapsed milliseconds would overflow the safe integer range.");
    }
    const elapsedGameMinutes = Math.floor(accumulated / this.millisecondsPerGameMinute);
    const remainder = accumulated % this.millisecondsPerGameMinute;
    if (elapsedGameMinutes === 0) {
      this.accumulatedMilliseconds = remainder;
      return this.noChange(from);
    }

    const advance = this.computeAdvance(elapsedGameMinutes);
    this.time = advance.to;
    this.accumulatedMilliseconds = remainder;
    return {
      from,
      to: copyGameTime(this.time),
      elapsedGameMinutes,
      crossedDays: advance.crossedDays,
      crossedSeasons: advance.crossedSeasons,
    };
  }

  public advanceGameMinutes(minutes: number): ClockAdvanceResult {
    if (!isNonNegativeSafeInteger(minutes)) {
      throw new ClockError("INVALID_GAME_MINUTES", "minutes must be a non-negative safe integer.");
    }
    if (this.isPaused()) {
      throw new ClockError("CLOCK_PAUSED", "Cannot advance game minutes while the clock is paused.");
    }

    const from = copyGameTime(this.time);
    if (minutes === 0) {
      return this.noChange(from);
    }

    const advance = this.computeAdvance(minutes);
    this.time = advance.to;
    return {
      from,
      to: copyGameTime(this.time),
      elapsedGameMinutes: minutes,
      crossedDays: advance.crossedDays,
      crossedSeasons: advance.crossedSeasons,
    };
  }

  private computeAdvance(elapsedGameMinutes: number): {
    to: GameTime;
    crossedDays: number;
    crossedSeasons: number;
  } {
    const minutesPerDay = this.calendar.getMinutesPerDay();
    const absoluteMinute = this.time.dayIndex * minutesPerDay + this.time.minuteOfDay;
    if (!Number.isSafeInteger(absoluteMinute)) {
      throw new ClockError("TIME_OVERFLOW", "Current game time is outside the safe integer range.");
    }

    const targetMinute = absoluteMinute + elapsedGameMinutes;
    if (!Number.isSafeInteger(targetMinute)) {
      throw new ClockError("TIME_OVERFLOW", "Advancing time would overflow the safe integer range.");
    }

    const targetDayIndex = Math.floor(targetMinute / minutesPerDay);
    const targetMinuteOfDay = targetMinute - targetDayIndex * minutesPerDay;
    if (!Number.isSafeInteger(targetDayIndex)) {
      throw new ClockError("TIME_OVERFLOW", "Target day index is outside the safe integer range.");
    }

    const daysPerSeason = this.calendar.getDaysPerSeason();
    const crossedDays = targetDayIndex - this.time.dayIndex;
    const crossedSeasons =
      Math.floor(targetDayIndex / daysPerSeason) - Math.floor(this.time.dayIndex / daysPerSeason);

    return {
      to: { dayIndex: targetDayIndex, minuteOfDay: targetMinuteOfDay },
      crossedDays,
      crossedSeasons,
    };
  }

  private noChange(from: GameTime): ClockAdvanceResult {
    return {
      from,
      to: copyGameTime(this.time),
      elapsedGameMinutes: 0,
      crossedDays: 0,
      crossedSeasons: 0,
    };
  }
}

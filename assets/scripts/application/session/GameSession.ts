import {
  XorShift32Random,
  type RandomAlgorithm,
} from "../../domain/random/DeterministicRandom";
import {
  GameCalendar,
  parseCalendarConfig,
  type CalendarConfig,
  type CalendarDate,
} from "../../domain/time/GameCalendar";
import type { GameTime } from "../../domain/time/GameTime";
import {
  WorldClock,
  parseTimeSpeed,
  type ClockAdvanceResult,
  type TimeSpeedConfig,
} from "../../domain/time/WorldClock";
import {
  SESSION_FORMAT_VERSION,
  type SessionConfig,
  type SessionSnapshot,
} from "./SessionSnapshot";

export interface NewSessionOptions {
  readonly calendarConfig: CalendarConfig;
  readonly timeSpeed: TimeSpeedConfig;
  readonly initialTime: GameTime;
  readonly randomSeed: number;
}

export type SessionErrorCode =
  | "INVALID_SESSION_SNAPSHOT"
  | "UNSUPPORTED_SESSION_FORMAT_VERSION";

export class SessionError extends Error {
  public constructor(
    public readonly code: SessionErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "SessionError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function invalidSnapshot(message: string): never {
  throw new SessionError("INVALID_SESSION_SNAPSHOT", message);
}

function readRecord(value: unknown, field: string): Record<string, unknown> {
  if (!isRecord(value)) {
    invalidSnapshot(`${field} must be an object.`);
  }
  return value;
}

/**
 * 所有核心运行态的协调入口。当前只管理时钟、日历查询、RNG、暂停和基础快照。
 * 唯一的每帧驱动器是 Cocos 层的 GameBootstrap；这里不依赖引擎，也不读取现实时间。
 */
export class GameSession {
  private readonly calendar: GameCalendar;
  private readonly clock: WorldClock;
  private readonly random: XorShift32Random;

  private constructor(calendar: GameCalendar, clock: WorldClock, random: XorShift32Random) {
    this.calendar = calendar;
    this.clock = clock;
    this.random = random;
  }

  public static createNew(options: NewSessionOptions): GameSession {
    // 新游戏的日历/时间速度/初始时间/种子必须由经过校验的配置显式提供，本类不再保留独立默认值。
    const calendar = new GameCalendar(options.calendarConfig);
    const timeSpeed = parseTimeSpeed(options.timeSpeed);
    const clock = new WorldClock({ calendar, timeSpeed, initialTime: options.initialTime });
    const random = XorShift32Random.fromSeed(options.randomSeed);
    return new GameSession(calendar, clock, random);
  }

  public static restore(snapshot: unknown): GameSession {
    if (!isRecord(snapshot)) {
      invalidSnapshot("Session snapshot must be an object.");
    }
    if (snapshot.sessionFormatVersion !== SESSION_FORMAT_VERSION) {
      throw new SessionError(
        "UNSUPPORTED_SESSION_FORMAT_VERSION",
        `Unsupported session snapshot version: ${String(snapshot.sessionFormatVersion)}.`,
      );
    }

    try {
      const configRecord = readRecord(snapshot.config, "config");
      const calendar = new GameCalendar(parseCalendarConfig(configRecord.calendar));
      const timeSpeed = parseTimeSpeed(configRecord.timeSpeed);
      const clockRecord = readRecord(snapshot.clock, "clock");
      const timeRecord = readRecord(clockRecord.time, "clock.time");
      if (
        typeof timeRecord.dayIndex !== "number" ||
        typeof timeRecord.minuteOfDay !== "number" ||
        typeof clockRecord.accumulatedMilliseconds !== "number"
      ) {
        invalidSnapshot("clock.time and clock.accumulatedMilliseconds must contain numeric fields.");
      }

      const clock = new WorldClock({
        calendar,
        timeSpeed,
        initialTime: {
          dayIndex: timeRecord.dayIndex,
          minuteOfDay: timeRecord.minuteOfDay,
        },
        initialAccumulatedMilliseconds: clockRecord.accumulatedMilliseconds,
      });
      const random = XorShift32Random.fromSnapshot(snapshot.random);
      return new GameSession(calendar, clock, random);
    } catch (error: unknown) {
      if (error instanceof SessionError) {
        throw error;
      }
      const detail = error instanceof Error ? error.message : String(error);
      throw new SessionError("INVALID_SESSION_SNAPSHOT", `Invalid session snapshot: ${detail}`);
    }
  }

  public getTime(): GameTime {
    return this.clock.getTime();
  }

  /**
   * TASK-009L — read-only clock remainder in [0, realMillisecondsPerGameMinute), used by the
   * presentation clock for continuous checkout progress. Not saved separately (already part of
   * the existing clock snapshot); does not change session behavior.
   */
  public getAccumulatedMilliseconds(): number {
    return this.clock.getAccumulatedMilliseconds();
  }

  public getDate(): CalendarDate {
    return this.calendar.getDate(this.clock.getTime());
  }

  public getConfig(): SessionConfig {
    return {
      calendar: this.calendar.getConfig(),
      timeSpeed: this.clock.getTimeSpeed(),
    };
  }

  public getSnapshot(): SessionSnapshot {
    return {
      sessionFormatVersion: SESSION_FORMAT_VERSION,
      config: this.getConfig(),
      clock: {
        time: this.clock.getTime(),
        accumulatedMilliseconds: this.clock.getAccumulatedMilliseconds(),
      },
      random: this.random.snapshot(),
    };
  }

  public advanceRealTime(elapsedMilliseconds: number): ClockAdvanceResult {
    return this.clock.advanceRealTime(elapsedMilliseconds);
  }

  public advanceGameMinutes(minutes: number): ClockAdvanceResult {
    return this.clock.advanceGameMinutes(minutes);
  }

  public acquirePause(reason: string): string {
    return this.clock.acquirePause(reason);
  }

  public releasePause(token: string): void {
    this.clock.releasePause(token);
  }

  public isPaused(): boolean {
    return this.clock.isPaused();
  }

  public getPauseCount(): number {
    return this.clock.getPauseCount();
  }

  public nextRandomUint32(): number {
    return this.random.nextUint32();
  }

  public nextRandomFloat(): number {
    return this.random.nextFloat();
  }

  public getRandomAlgorithm(): RandomAlgorithm {
    return this.random.snapshot().algorithm;
  }
}

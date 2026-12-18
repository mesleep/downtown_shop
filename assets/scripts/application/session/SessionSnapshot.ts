import type { RandomState } from "../../domain/random/DeterministicRandom";
import type { CalendarConfig } from "../../domain/time/GameCalendar";
import type { GameTime } from "../../domain/time/GameTime";
import type { TimeSpeedConfig } from "../../domain/time/WorldClock";

export const SESSION_FORMAT_VERSION = 1 as const;

export interface SessionConfig {
  readonly calendar: CalendarConfig;
  readonly timeSpeed: TimeSpeedConfig;
}

/**
 * 会话级基础快照（不是完整游戏存档）。
 * v1 自描述时间速度与日历配置；暂停令牌和 Cocos 对象绝不进入快照。
 */
export interface SessionSnapshot {
  readonly sessionFormatVersion: typeof SESSION_FORMAT_VERSION;
  readonly config: SessionConfig;
  readonly clock: {
    readonly time: GameTime;
    readonly accumulatedMilliseconds: number;
  };
  readonly random: RandomState;
}

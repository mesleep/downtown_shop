/**
 * 统一游戏时间：dayIndex 从 0 开始，minuteOfDay 的范围由 GameCalendar 配置决定。
 * 该模块只包含值类型与复制操作，不依赖引擎或现实日期。
 */
export interface GameTime {
  readonly dayIndex: number;
  readonly minuteOfDay: number;
}

export function copyGameTime(time: GameTime): GameTime {
  return { dayIndex: time.dayIndex, minuteOfDay: time.minuteOfDay };
}

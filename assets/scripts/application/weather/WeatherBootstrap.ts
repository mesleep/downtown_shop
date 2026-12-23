/**
 * TASK-010A — 天气组合根辅助：把已校验配置/规则/既有日历装配为 WeatherRuntime。
 *
 * 与事件包相同：资源规则优先（GameBootstrap 注入 raw），未提供时使用内置默认镜像。
 * 新游戏种子由 (rules.rng.defaultSeed, balance.initialRandomSeed, startMinute) 经领域隔离
 * 混合得到；只读取初始种子，不消费 GameSession 的随机流。v2→v3 迁移的种子在 GameSaveMigrations
 * 中按 (defaultSeed, savedMinute, savedSessionRngState) 确定性派生，不重放过去。
 */
import type { GameConfigRegistry } from "../../domain/config/ConfigRegistry";
import { createWeatherSeasonResolver, type WeatherSeasonResolver } from "../../domain/weather/WeatherSeason";
import { deriveWeatherSeed } from "../../domain/weather/WeatherRandom";
import { resolveWeatherRules } from "./DefaultWeatherRules";
import { WeatherRuntime } from "./WeatherRuntime";

export function weatherSeasonResolverFromConfig(config: GameConfigRegistry): WeatherSeasonResolver {
  return createWeatherSeasonResolver(config.getBalance().calendar);
}

/** 新游戏：startMinute 处生成第一个自然窗口并抽取 kind/duration；独立天气 RNG 自此开始。 */
export function createNewWeatherRuntime(
  config: GameConfigRegistry,
  startMinute: number,
  weatherRulesRaw?: unknown,
): WeatherRuntime {
  const rules = resolveWeatherRules(weatherRulesRaw);
  const seasonAt = weatherSeasonResolverFromConfig(config);
  const initialSeed = deriveWeatherSeed(rules.rng.defaultSeed, config.getBalance().initialRandomSeed, startMinute);
  return WeatherRuntime.createNew({ rules, seasonAt, startMinute, initialSeed });
}

/** 读档：严格恢复 weather section；不重抽/不重放，forecast/influences/rng 按快照还原。 */
export function restoreWeatherRuntime(
  config: GameConfigRegistry,
  snapshot: unknown,
  weatherRulesRaw?: unknown,
): WeatherRuntime {
  const rules = resolveWeatherRules(weatherRulesRaw);
  const seasonAt = weatherSeasonResolverFromConfig(config);
  return WeatherRuntime.restoreFromSnapshot(snapshot, { rules, seasonAt });
}

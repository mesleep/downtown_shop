/**
 * TASK-010A — 世界天气领域契约（纯数据，JSON-only）。
 *
 * 天气是环境状态的唯一权威：季节只读取既有 GameCalendar（不在此另存季节状态），
 * 天气类型/季节权重/时长/预报参数来自经过 WeatherRulesValidator 校验的天气规则包，
 * 随机来自独立于 Session 的 xorshift32-v1 流并随统一存档持久化。
 *
 * 第一版天气类型固定为 6 种；名称（label）由规则包提供，运行时不按中文名做任何分支。
 */
import type { RandomState } from "../random/DeterministicRandom";
import type { SeasonId } from "../time/GameCalendar";

export const WEATHER_KINDS = ["sunny", "cloudy", "light_rain", "heavy_rain", "high_heat", "snow"] as const;
export type WeatherKind = (typeof WEATHER_KINDS)[number];

export const WEATHER_RULES_SCHEMA_VERSION = 1 as const;
export const WEATHER_RUNTIME_SNAPSHOT_SCHEMA_VERSION = 1 as const;
export const WEATHER_RNG_ALGORITHM = "xorshift32-v1" as const;
export const WEATHER_FORECAST_ACCURACY = "exact" as const;

/** 所有统一存档/天气分钟均为 1440 分钟一天（与 GameSaveSnapshot 的绝对分钟一致）。 */
export const WEATHER_MINUTES_PER_DAY = 1440;

/** 硬上限：规则校验与快照校验共用，避免损坏数据造成无限时长/数组。 */
export const WEATHER_MAX_DURATION_MINUTES = 10_080; // 7 天
export const WEATHER_INFLUENCE_MAX_DURATION_MINUTES = 43_200; // 30 天
export const WEATHER_MAX_INFLUENCES = 64;
export const WEATHER_INFLUENCE_MAX_PRIORITY = 1_000_000;
export const WEATHER_FORECAST_MIN_HORIZON_MINUTES = 60;
export const WEATHER_FORECAST_MAX_HORIZON_MINUTES = 10_080;
export const WEATHER_FORECAST_MAX_ENTRIES_LIMIT = 200;
export const WEATHER_SEED_INPUT_MAX = 0xffffffff;

/** 规则包与影响项的 ID 形状（小写稳定键，避免空白/路径/脚本字符）。 */
export const WEATHER_RULES_VERSION_PATTERN = /^\d+\.\d+\.\d+$/;
export const WEATHER_INFLUENCE_ID_PATTERN = /^[a-z][a-z0-9_.:-]{2,79}$/;
export const WEATHER_INFLUENCE_SOURCE_ID_PATTERN = /^[a-z][a-z0-9_.-]{2,63}$/;

export interface WeatherKindRules {
  /** 展示名（如 晴/多云/小雨…）；只用于展示，不参与规则分支。 */
  readonly label: string;
  readonly minDurationMinutes: number;
  readonly maxDurationMinutes: number;
}

export interface WeatherSeasonRules {
  /** 六种天气的整数权重（0=本季不会出现）；按 WEATHER_KINDS 顺序消费抽样区间。 */
  readonly weights: Readonly<Record<WeatherKind, number>>;
}

export interface WeatherForecastRules {
  /** 从当前分钟起的前瞻分钟数；仅纳入 startMinute <= now+horizon 的未来窗口。 */
  readonly horizonMinutes: number;
  /** 预报条目安全上限（影响边界可能切出很多短窗口）；达到上限即截断。 */
  readonly maxEntries: number;
}

export interface WeatherRngRules {
  readonly algorithm: typeof WEATHER_RNG_ALGORITHM;
  readonly defaultSeed: number;
}

/** 天气规则包（assets/resources/weather/weather_rules.json 与内置镜像同形）。 */
export interface WeatherRules {
  readonly schemaVersion: typeof WEATHER_RULES_SCHEMA_VERSION;
  readonly rulesVersion: string;
  readonly rng: WeatherRngRules;
  readonly forecast: WeatherForecastRules;
  readonly kinds: Readonly<Record<WeatherKind, WeatherKindRules>>;
  readonly seasons: Readonly<Record<SeasonId, WeatherSeasonRules>>;
}

/** 一段天气窗口：[startsAtMinute, endsAtMinute)。 */
export interface WeatherWindow {
  readonly kind: WeatherKind;
  readonly startsAtMinute: number;
  readonly endsAtMinute: number;
}

/**
 * 自然窗口：完全由天气 RNG + 规则滚出、不受事件影响的基线窗口。
 * 即使当前被影响覆盖，自然窗口仍持续推进并在影响结束后恢复。
 */
export type WeatherNaturalWindow = WeatherWindow;

/** 当前生效窗口：自然窗口被活动影响按明确规则覆盖后、包含 lastProcessedMinute 的那一段。 */
export type WeatherCurrentSnapshot = WeatherWindow;

/** 预报条目：从此前窗口结束时刻无缝衔接的未来生效窗口。 */
export type WeatherForecastEntry = WeatherWindow;

/**
 * 合法天气影响（TASK-010C 事件适配器的唯一入口，持久化在 weather.influences 中）。
 *
 * 语义：
 * - 仅在 [startsAtMinute, endsAtMinute) 内生效；到期后由 runtime 在推进时移除。
 * - 同一分钟存在多个影响时：priority 大者胜；同 priority 时 influenceId 字典序小者胜。
 * - 没有任何活动影响时使用自然窗口的 kind（自然窗口用于兜底，不参与 priority 比较）。
 * - 生效的 kind 可以与季节权重无关（合法影响可强制任何已知天气类型）。
 * - influenceId 全局唯一；相同 ID 重复 apply 且字段完全一致时幂等返回 unchanged。
 */
export interface WeatherInfluence {
  readonly influenceId: string;
  readonly sourceId: string;
  readonly kind: WeatherKind;
  readonly startsAtMinute: number;
  readonly endsAtMinute: number;
  readonly priority: number;
}

/**
 * 统一存档 schema v3 的 `weather` section（也是 WeatherRuntime.exportSnapshot() 的返回）。
 *
 * - `current` 为 lastProcessedMinute 的生效天气段；`naturalWindow` 为其下方的自然基线窗口。
 * - `rng` 是独立天气随机流的状态（当前自然窗口已抽取完毕后的状态，下一次抽取只用于下一个自然窗口）。
 * - `windowSequence` 是已生成的自然窗口数（从 1 开始）；用于诊断/测试，不参与随机。
 * - `influences` 按 influenceId 升序保存，全部满足 endsAtMinute > lastProcessedMinute（已过期的会被推进清除）。
 * - `forecast` 由 (naturalWindow, rng, influences, rules, calendar) 确定性推导，保存以便严格校验与恢复后稳定展示。
 */
export interface WeatherRuntimeSnapshot {
  readonly schemaVersion: typeof WEATHER_RUNTIME_SNAPSHOT_SCHEMA_VERSION;
  readonly lastProcessedMinute: number;
  readonly windowSequence: number;
  readonly current: WeatherCurrentSnapshot;
  readonly naturalWindow: WeatherNaturalWindow;
  readonly rng: RandomState;
  readonly influences: readonly WeatherInfluence[];
  readonly forecast: readonly WeatherForecastEntry[];
}

/** 只读查询视图（不进入存档）——010B/010C 用。 */
export interface CurrentWeatherView {
  readonly atMinute: number;
  readonly kind: WeatherKind;
  readonly label: string;
  readonly startsAtMinute: number;
  readonly endsAtMinute: number;
  /** endsAtMinute - atMinute（总是 > 0）。 */
  readonly remainingMinutes: number;
  readonly naturalKind: WeatherKind;
  readonly source: "natural" | "influence";
  /** 当前生效的 winning influence；source=natural 时为 null。 */
  readonly influenceId: string | null;
}

export interface WeatherForecastViewEntry extends WeatherForecastEntry {
  readonly label: string;
}

export interface WeatherForecastView {
  readonly generatedAtMinute: number;
  readonly horizonMinutes: number;
  readonly horizonEndsAtMinute: number;
  /** TASK-010A 的预报为精确计划（在未新增影响的前提下与未来自然窗口完全一致）。 */
  readonly accuracy: typeof WEATHER_FORECAST_ACCURACY;
  readonly entries: readonly WeatherForecastViewEntry[];
}

export function isWeatherKind(value: unknown): value is WeatherKind {
  return typeof value === "string" && (WEATHER_KINDS as readonly string[]).includes(value);
}

/**
 * TASK-010A — 独立天气随机流：种子派生与自然窗口抽样。
 *
 * 天气永远使用自己的 XorShift32Random 实例（状态持久化在 weather.rng），
 * 不读取、不消费、不改变 GameSession 的顾客/事件随机流。
 * 抽样规则是持久化语义的一部分，修改前必须升级算法/规则版本并保留旧向量测试：
 * - 每个自然窗口固定消耗两次 nextUint32：先抽 kind（按 WEATHER_KINDS 顺序累计权重），再抽时长。
 * - kind：roll = nextUint32() % totalWeight；按 sunny…snow 顺序找到首个累计权重 > roll 的类型。
 * - duration：minDurationMinutes + nextUint32() % (max - min + 1)。
 * - 季节取窗口开始分钟（startMinute）所在的既有日历季节；跨季窗口保持其已抽出的时长。
 */
import type { DeterministicRandom } from "../random/DeterministicRandom";
import type { WeatherSeasonResolver } from "./WeatherSeason";
import {
  WEATHER_KINDS,
  type WeatherKind,
  type WeatherNaturalWindow,
  type WeatherRules,
} from "./WeatherTypes";

export type WeatherRandomErrorCode =
  | "WEATHER_SEED_INPUT_INVALID"
  | "WEATHER_WEIGHTS_INVALID"
  | "WEATHER_DURATION_INVALID"
  | "WEATHER_WINDOW_OVERFLOW";

export class WeatherRandomError extends Error {
  public constructor(
    public readonly code: WeatherRandomErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "WeatherRandomError";
  }
}

const FNV_OFFSET = 0x811c9dc5;
const FNV_PRIME = 0x01000193;
const FALLBACK_NONZERO_SEED = 0x9e3779b9;

/**
 * 领域隔离的 32 位种子派生（FNV-1a 折叠每个输入的安全整数 + murmur3 finalizer），结果永不为 0。
 * 调用方用于：新游戏 (rules.defaultSeed, balance.initialRandomSeed, startMinute)；
 * v2→v3 迁移 (rules.defaultSeed, savedMinute, savedSessionRngState)。读取 Session 状态只是
 * 作为混合输入，不会消费/改写它；派生后天气使用完全独立的 xorshift32-v1 实例。
 */
export function deriveWeatherSeed(...inputs: readonly number[]): number {
  let hash = FNV_OFFSET;
  for (const input of inputs) {
    if (!Number.isSafeInteger(input) || input < 0) {
      throw new WeatherRandomError("WEATHER_SEED_INPUT_INVALID", `Weather seed inputs must be non-negative safe integers; got ${String(input)}.`);
    }
    let value = input;
    do {
      hash ^= value % 256;
      hash = Math.imul(hash, FNV_PRIME) >>> 0;
      value = Math.floor(value / 256);
    } while (value > 0);
    // 输入分隔符，避免 [1, 2] 与 [12] 折叠成同一字节串。
    hash ^= 0xff;
    hash = Math.imul(hash, FNV_PRIME) >>> 0;
  }
  hash ^= hash >>> 16;
  hash = Math.imul(hash, 0x85ebca6b) >>> 0;
  hash ^= hash >>> 13;
  hash = Math.imul(hash, 0xc2b2ae35) >>> 0;
  hash ^= hash >>> 16;
  hash >>>= 0;
  return hash === 0 ? FALLBACK_NONZERO_SEED : hash;
}

/** 按已校验的当季权重抽一个天气类型（固定顺序、整数取模，无浮点）。 */
export function rollWeatherKind(random: Pick<DeterministicRandom, "nextUint32">, weights: Readonly<Record<WeatherKind, number>>): WeatherKind {
  let total = 0;
  for (const kind of WEATHER_KINDS) {
    const weight = weights[kind];
    if (!Number.isSafeInteger(weight) || weight < 0) {
      throw new WeatherRandomError("WEATHER_WEIGHTS_INVALID", `Weather weight for "${kind}" must be a non-negative safe integer.`);
    }
    total += weight;
  }
  if (!Number.isSafeInteger(total) || total <= 0) {
    throw new WeatherRandomError("WEATHER_WEIGHTS_INVALID", "Sum of seasonal weather weights must be a positive safe integer.");
  }
  let roll = random.nextUint32() % total;
  for (const kind of WEATHER_KINDS) {
    const weight = weights[kind];
    if (roll < weight) return kind;
    roll -= weight;
  }
  // 数学上不可达；保留显式失败而不是静默回退到某个天气。
  throw new WeatherRandomError("WEATHER_WEIGHTS_INVALID", "Seasonal weather weights could not resolve a weather kind.");
}

/** 在 [min, max] 闭区间内按 nextUint32 取模抽时长（固定消耗一次随机数）。 */
export function rollWeatherDuration(random: Pick<DeterministicRandom, "nextUint32">, minDurationMinutes: number, maxDurationMinutes: number): number {
  if (
    !Number.isSafeInteger(minDurationMinutes) || !Number.isSafeInteger(maxDurationMinutes)
    || minDurationMinutes < 1 || maxDurationMinutes < minDurationMinutes
  ) {
    throw new WeatherRandomError("WEATHER_DURATION_INVALID", `Weather duration range must be positive integers with min <= max; got ${minDurationMinutes}..${maxDurationMinutes}.`);
  }
  const span = maxDurationMinutes - minDurationMinutes + 1;
  return minDurationMinutes + (random.nextUint32() % span);
}

/**
 * 抽一个自然窗口（先 kind 后 duration，固定两次随机消耗）。
 * startMinute 决定使用的季节权重；结束分钟可跨季，窗口内不重新抽。
 */
export function rollWeatherNaturalWindow(
  random: Pick<DeterministicRandom, "nextUint32">,
  startMinute: number,
  rules: WeatherRules,
  seasonAt: WeatherSeasonResolver,
): WeatherNaturalWindow {
  if (!Number.isSafeInteger(startMinute) || startMinute < 0) {
    throw new WeatherRandomError("WEATHER_DURATION_INVALID", `Weather span start minute must be a non-negative safe integer; got ${String(startMinute)}.`);
  }
  const season = seasonAt(startMinute);
  const seasonRules = rules.seasons[season];
  if (seasonRules === undefined) {
    throw new WeatherRandomError("WEATHER_WEIGHTS_INVALID", `Weather rules define no weights for season "${season}".`);
  }
  const kind = rollWeatherKind(random, seasonRules.weights);
  const kindRules = rules.kinds[kind];
  if (kindRules === undefined) {
    throw new WeatherRandomError("WEATHER_DURATION_INVALID", `Weather rules define no duration for kind "${kind}".`);
  }
  const duration = rollWeatherDuration(random, kindRules.minDurationMinutes, kindRules.maxDurationMinutes);
  const endsAtMinute = startMinute + duration;
  if (!Number.isSafeInteger(endsAtMinute) || endsAtMinute <= startMinute) {
    throw new WeatherRandomError("WEATHER_WINDOW_OVERFLOW", `Weather span end minute is outside the safe integer range for start ${startMinute} + ${duration}.`);
  }
  return { kind, startsAtMinute: startMinute, endsAtMinute };
}

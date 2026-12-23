/**
 * TASK-010A — 合法天气影响（WeatherInfluence）的形状/范围校验与确定性排序。
 *
 * 事件/任务只能通过 WeatherRuntime.applyInfluence（或 TASK-010C 的适配器）影响天气；
 * 不允许在别处另建天气状态。影响项持久化在 weather.influences 中并按 influenceId 升序规范化。
 */
import {
  WEATHER_INFLUENCE_ID_PATTERN,
  WEATHER_INFLUENCE_MAX_DURATION_MINUTES,
  WEATHER_INFLUENCE_MAX_PRIORITY,
  WEATHER_INFLUENCE_SOURCE_ID_PATTERN,
  isWeatherKind,
  type WeatherInfluence,
} from "./WeatherTypes";

export type WeatherInfluenceErrorCode =
  | "WEATHER_INFLUENCE_INVALID"
  | "WEATHER_INFLUENCE_EXPIRED";

export class WeatherInfluenceValidationError extends Error {
  public constructor(
    public readonly code: WeatherInfluenceErrorCode,
    public readonly path: string,
    public readonly detail: string,
  ) {
    super(`${code} at ${path}: ${detail}`);
    this.name = "WeatherInfluenceValidationError";
  }
}

export interface WeatherInfluenceValidationOptions {
  /** 传入 lastProcessedMinute 时要求 endsAtMinute > 该分钟（已过期影响不再合法）。 */
  readonly requireActiveAtMinute?: number;
  readonly path?: string;
}

const INFLUENCE_KEYS = ["influenceId", "sourceId", "kind", "startsAtMinute", "endsAtMinute", "priority"] as const;
const MAX_SAFE = Number.MAX_SAFE_INTEGER;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function fail(path: string, detail: string, code: WeatherInfluenceErrorCode = "WEATHER_INFLUENCE_INVALID"): never {
  throw new WeatherInfluenceValidationError(code, path, detail);
}

function readInt(record: Record<string, unknown>, key: string, min: number, max: number, path: string): number {
  const value = record[key];
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < min || value > max) {
    fail(`${path}.${key}`, `${key} must be an integer in ${min}..${max}; got ${String(value)}.`);
  }
  return value;
}

/**
 * 严格校验并复制一个 WeatherInfluence（未知字段/缺失字段/非法 ID/时长/优先级全部拒绝）。
 * 排序/去重由调用方负责；这里只做单条形状与范围校验。
 */
export function validateWeatherInfluence(raw: unknown, options: WeatherInfluenceValidationOptions = {}): WeatherInfluence {
  const path = options.path ?? "$";
  if (!isRecord(raw)) fail(path, "Weather influence must be an object.");
  for (const key of INFLUENCE_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(raw, key)) fail(`${path}.${key}`, `Required field "${key}" is missing.`);
  }
  for (const key of Object.keys(raw)) {
    if (!(INFLUENCE_KEYS as readonly string[]).includes(key)) {
      fail(`${path}.${key}`, `Unknown field "${key}"; refusing to silently drop it.`);
    }
  }
  const influenceId = raw.influenceId;
  if (typeof influenceId !== "string" || !WEATHER_INFLUENCE_ID_PATTERN.test(influenceId)) {
    fail(`${path}.influenceId`, "influenceId must match ^[a-z][a-z0-9_.:-]{2,79}$ (3..80 chars, lowercase stable key).");
  }
  const sourceId = raw.sourceId;
  if (typeof sourceId !== "string" || !WEATHER_INFLUENCE_SOURCE_ID_PATTERN.test(sourceId)) {
    fail(`${path}.sourceId`, "sourceId must match ^[a-z][a-z0-9_.-]{2,63}$ (3..64 chars, lowercase stable key).");
  }
  const kind = raw.kind;
  if (!isWeatherKind(kind)) fail(`${path}.kind`, `Unknown weather kind ${JSON.stringify(kind)}.`);
  const startsAtMinute = readInt(raw, "startsAtMinute", 0, MAX_SAFE, path);
  const endsAtMinute = readInt(raw, "endsAtMinute", 1, MAX_SAFE, path);
  if (startsAtMinute >= endsAtMinute) {
    fail(`${path}.endsAtMinute`, `endsAtMinute (${endsAtMinute}) must be greater than startsAtMinute (${startsAtMinute}).`);
  }
  if (endsAtMinute - startsAtMinute > WEATHER_INFLUENCE_MAX_DURATION_MINUTES) {
    fail(`${path}.endsAtMinute`, `Influence duration must not exceed ${WEATHER_INFLUENCE_MAX_DURATION_MINUTES} minutes.`);
  }
  const priority = readInt(raw, "priority", 0, WEATHER_INFLUENCE_MAX_PRIORITY, path);
  if (options.requireActiveAtMinute !== undefined && endsAtMinute <= options.requireActiveAtMinute) {
    fail(`${path}.endsAtMinute`, `Influence ended at minute ${endsAtMinute}, already at or before minute ${options.requireActiveAtMinute}; expired influences must be removed rather than persisted.`, "WEATHER_INFLUENCE_EXPIRED");
  }
  return { influenceId, sourceId, kind, startsAtMinute, endsAtMinute, priority };
}

/** 字段级相等（用于 applyInfluence 幂等判定与适配器冲突判定）。 */
export function weatherInfluencesEqual(left: WeatherInfluence, right: WeatherInfluence): boolean {
  return left.influenceId === right.influenceId
    && left.sourceId === right.sourceId
    && left.kind === right.kind
    && left.startsAtMinute === right.startsAtMinute
    && left.endsAtMinute === right.endsAtMinute
    && left.priority === right.priority;
}

/** 规范排序：influenceId 升序（代码单元比较）；与 eventId 排序风格一致，不依赖插入顺序。 */
export function compareWeatherInfluenceIds(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

/** 返回按 influenceId 升序的新数组（不修改入参）。 */
export function sortWeatherInfluences(influences: readonly WeatherInfluence[]): WeatherInfluence[] {
  return influences.slice().sort((left, right) => compareWeatherInfluenceIds(left.influenceId, right.influenceId));
}

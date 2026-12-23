/**
 * TASK-010A — `weather` 存档 section 的严格校验（纯 TS）。
 *
 * 在形状/范围之外还做语义一致性校验：
 * - 自然窗口长度必须在规则时长范围内，kind 在该窗口开始季节的权重必须 > 0；
 * - current 必须等于按自然窗口+影响重算的当前生效段；
 * - forecast 必须等于从 (naturalWindow, rng, influences, rules, calendar) 确定性重算的结果；
 * - influences 必须按 influenceId 升序、ID 唯一、未过期、字段/范围合法；
 * - rng 必须是合法的 xorshift32-v1 状态（algorithm + 1..4294967295）。
 * 任一不一致都会抛 WeatherSnapshotValidationError；统一存档层将其报告为 INVALID_SAVE_SECTION。
 */
import type { RandomState } from "../random/DeterministicRandom";
import { validateWeatherInfluence, WeatherInfluenceValidationError } from "./WeatherInfluence";
import type { WeatherSeasonResolver } from "./WeatherSeason";
import { computeCurrentWeatherWindow, computeWeatherForecast } from "./WeatherTimeline";
import {
  WEATHER_FORECAST_MAX_ENTRIES_LIMIT,
  WEATHER_KINDS,
  WEATHER_MAX_INFLUENCES,
  WEATHER_RNG_ALGORITHM,
  WEATHER_RUNTIME_SNAPSHOT_SCHEMA_VERSION,
  isWeatherKind,
  type WeatherCurrentSnapshot,
  type WeatherForecastEntry,
  type WeatherInfluence,
  type WeatherKind,
  type WeatherNaturalWindow,
  type WeatherRules,
  type WeatherRuntimeSnapshot,
} from "./WeatherTypes";

export type WeatherSnapshotValidationErrorCode =
  | "WEATHER_SNAPSHOT_ROOT_INVALID"
  | "WEATHER_SNAPSHOT_VERSION_UNSUPPORTED"
  | "WEATHER_SNAPSHOT_FIELD_INVALID"
  | "WEATHER_SNAPSHOT_UNKNOWN_FIELD"
  | "WEATHER_SNAPSHOT_INCONSISTENT";

export class WeatherSnapshotValidationError extends Error {
  public constructor(
    public readonly code: WeatherSnapshotValidationErrorCode,
    public readonly path: string,
    public readonly detail: string,
  ) {
    super(`${code} at ${path}: ${detail}`);
    this.name = "WeatherSnapshotValidationError";
  }
}

export interface WeatherValidationContext {
  readonly rules: WeatherRules;
  readonly seasonAt: WeatherSeasonResolver;
}

const SNAPSHOT_KEYS = ["schemaVersion", "lastProcessedMinute", "windowSequence", "current", "naturalWindow", "rng", "influences", "forecast"] as const;
const WINDOW_KEYS = ["kind", "startsAtMinute", "endsAtMinute"] as const;
const RNG_KEYS = ["algorithm", "state"] as const;
const MAX_SAFE = Number.MAX_SAFE_INTEGER;
const UINT32_MAX = 0xffffffff;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function fail(code: WeatherSnapshotValidationErrorCode, path: string, detail: string): never {
  throw new WeatherSnapshotValidationError(code, path, detail);
}

function assertExactKeys(record: Record<string, unknown>, expected: readonly string[], path: string): void {
  for (const key of expected) {
    if (!Object.prototype.hasOwnProperty.call(record, key)) {
      fail("WEATHER_SNAPSHOT_FIELD_INVALID", `${path}.${key}`, `Required field "${key}" is missing.`);
    }
  }
  for (const key of Object.keys(record)) {
    if (!(expected as readonly string[]).includes(key)) {
      fail("WEATHER_SNAPSHOT_UNKNOWN_FIELD", `${path}.${key}`, `Unknown field "${key}"; refusing to silently drop it.`);
    }
  }
}

function readInt(record: Record<string, unknown>, key: string, min: number, max: number, path: string): number {
  const value = record[key];
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < min || value > max) {
    fail("WEATHER_SNAPSHOT_FIELD_INVALID", `${path}.${key}`, `${key} must be an integer in ${min}..${max}; got ${JSON.stringify(value)}.`);
  }
  return value;
}

function readWindow(raw: unknown, path: string, requireKind: boolean): { kind: unknown; startsAtMinute: number; endsAtMinute: number } {
  if (!isRecord(raw)) fail("WEATHER_SNAPSHOT_FIELD_INVALID", path, "Weather span must be an object.");
  assertExactKeys(raw, WINDOW_KEYS, path);
  const kind = raw.kind;
  if (requireKind && !isWeatherKind(kind)) {
    fail("WEATHER_SNAPSHOT_FIELD_INVALID", `${path}.kind`, `Unknown weather kind ${JSON.stringify(kind)}; expected one of ${WEATHER_KINDS.join(", ")}.`);
  }
  const startsAtMinute = readInt(raw, "startsAtMinute", 0, MAX_SAFE, path);
  const endsAtMinute = readInt(raw, "endsAtMinute", 1, MAX_SAFE, path);
  if (endsAtMinute <= startsAtMinute) {
    fail("WEATHER_SNAPSHOT_FIELD_INVALID", `${path}.endsAtMinute`, `endsAtMinute (${endsAtMinute}) must be greater than startsAtMinute (${startsAtMinute}).`);
  }
  return { kind, startsAtMinute, endsAtMinute };
}

function windowEquals(left: WeatherCurrentSnapshot, right: WeatherCurrentSnapshot): boolean {
  return left.kind === right.kind && left.startsAtMinute === right.startsAtMinute && left.endsAtMinute === right.endsAtMinute;
}

function forecastEquals(left: readonly WeatherForecastEntry[], right: readonly WeatherForecastEntry[]): boolean {
  if (left.length !== right.length) return false;
  for (let index = 0; index < left.length; index += 1) {
    const a = left[index]!;
    const b = right[index]!;
    if (a.kind !== b.kind || a.startsAtMinute !== b.startsAtMinute || a.endsAtMinute !== b.endsAtMinute) return false;
  }
  return true;
}

function describeForecast(entries: readonly WeatherForecastEntry[]): string {
  const shown = entries.slice(0, 4).map((entry) => `${entry.kind}@${entry.startsAtMinute}..${entry.endsAtMinute}`).join(", ");
  return `${entries.length} entr${entries.length === 1 ? "y" : "ies"}${shown === "" ? "" : ` (${shown}${entries.length > 4 ? ", …" : ""})`}`;
}

/**
 * 严格校验天气运行态快照并返回深拷贝。context 必须提供已校验规则与既有日历的只读季节解析器。
 */
export function validateWeatherRuntimeSnapshot(raw: unknown, context: WeatherValidationContext): WeatherRuntimeSnapshot {
  const { rules, seasonAt } = context;
  if (!isRecord(raw)) fail("WEATHER_SNAPSHOT_ROOT_INVALID", "$", "Weather snapshot must be a JSON object.");
  assertExactKeys(raw, SNAPSHOT_KEYS, "$");
  if (raw.schemaVersion !== WEATHER_RUNTIME_SNAPSHOT_SCHEMA_VERSION) {
    fail("WEATHER_SNAPSHOT_VERSION_UNSUPPORTED", "$.schemaVersion", `Unsupported weather snapshot schemaVersion ${JSON.stringify(raw.schemaVersion)}; expected ${WEATHER_RUNTIME_SNAPSHOT_SCHEMA_VERSION}.`);
  }
  const lastProcessedMinute = readInt(raw, "lastProcessedMinute", 0, MAX_SAFE, "$");
  const windowSequence = readInt(raw, "windowSequence", 1, MAX_SAFE, "$");

  // ---- natural window (baseline) -----------------------------------------------------------
  const naturalRaw = readWindow(raw.naturalWindow, "$.naturalWindow", true);
  const naturalWindow: WeatherNaturalWindow = {
    kind: naturalRaw.kind as WeatherKind,
    startsAtMinute: naturalRaw.startsAtMinute,
    endsAtMinute: naturalRaw.endsAtMinute,
  };
  if (!(naturalWindow.startsAtMinute <= lastProcessedMinute && lastProcessedMinute < naturalWindow.endsAtMinute)) {
    fail("WEATHER_SNAPSHOT_FIELD_INVALID", "$.naturalWindow", `lastProcessedMinute ${lastProcessedMinute} must lie inside natural span [${naturalWindow.startsAtMinute}, ${naturalWindow.endsAtMinute}).`);
  }
  const naturalDuration = naturalWindow.endsAtMinute - naturalWindow.startsAtMinute;
  const kindRules = rules.kinds[naturalWindow.kind];
  if (naturalDuration < kindRules.minDurationMinutes || naturalDuration > kindRules.maxDurationMinutes) {
    fail("WEATHER_SNAPSHOT_FIELD_INVALID", "$.naturalWindow", `Natural span duration ${naturalDuration} for "${naturalWindow.kind}" is outside rule range ${kindRules.minDurationMinutes}..${kindRules.maxDurationMinutes}.`);
  }
  let naturalSeason;
  try {
    naturalSeason = seasonAt(naturalWindow.startsAtMinute);
  } catch (error: unknown) {
    fail("WEATHER_SNAPSHOT_FIELD_INVALID", "$.naturalWindow.startsAtMinute", `Could not resolve the calendar season for minute ${naturalWindow.startsAtMinute}: ${error instanceof Error ? error.message : String(error)}.`);
  }
  const naturalSeasonWeights = rules.seasons[naturalSeason]?.weights;
  if (naturalSeasonWeights === undefined || naturalSeasonWeights[naturalWindow.kind] <= 0) {
    fail("WEATHER_SNAPSHOT_FIELD_INVALID", "$.naturalWindow.kind", `Weather kind "${naturalWindow.kind}" has zero weight in the season (${naturalSeason}) of its start minute ${naturalWindow.startsAtMinute}; this natural span could not have been rolled.`);
  }

  // ---- current (effective) window ----------------------------------------------------------
  const currentRaw = readWindow(raw.current, "$.current", true);
  const current: WeatherCurrentSnapshot = {
    kind: currentRaw.kind as WeatherKind,
    startsAtMinute: currentRaw.startsAtMinute,
    endsAtMinute: currentRaw.endsAtMinute,
  };
  if (!(current.startsAtMinute <= lastProcessedMinute && lastProcessedMinute < current.endsAtMinute)) {
    fail("WEATHER_SNAPSHOT_FIELD_INVALID", "$.current", `lastProcessedMinute ${lastProcessedMinute} must lie inside current span [${current.startsAtMinute}, ${current.endsAtMinute}).`);
  }
  if (current.startsAtMinute < naturalWindow.startsAtMinute || current.endsAtMinute > naturalWindow.endsAtMinute) {
    fail("WEATHER_SNAPSHOT_FIELD_INVALID", "$.current", "Current effective span must lie inside the current natural span.");
  }

  // ---- independent weather RNG state -------------------------------------------------------
  const rngRaw = raw.rng;
  if (!isRecord(rngRaw)) fail("WEATHER_SNAPSHOT_FIELD_INVALID", "$.rng", "rng must be an object with algorithm and state.");
  assertExactKeys(rngRaw, RNG_KEYS, "$.rng");
  if (rngRaw.algorithm !== WEATHER_RNG_ALGORITHM) {
    fail("WEATHER_SNAPSHOT_FIELD_INVALID", "$.rng.algorithm", `rng.algorithm must be "${WEATHER_RNG_ALGORITHM}"; got ${JSON.stringify(rngRaw.algorithm)}.`);
  }
  const rngState = readInt(rngRaw, "state", 1, UINT32_MAX, "$.rng");
  const rng: RandomState = { algorithm: WEATHER_RNG_ALGORITHM, state: rngState };

  // ---- influences --------------------------------------------------------------------------
  if (!Array.isArray(raw.influences)) fail("WEATHER_SNAPSHOT_FIELD_INVALID", "$.influences", "influences must be an array.");
  if (raw.influences.length > WEATHER_MAX_INFLUENCES) {
    fail("WEATHER_SNAPSHOT_FIELD_INVALID", "$.influences", `At most ${WEATHER_MAX_INFLUENCES} influences may be persisted; got ${raw.influences.length}.`);
  }
  const influences: WeatherInfluence[] = [];
  for (let index = 0; index < raw.influences.length; index += 1) {
    const path = `$.influences[${index}]`;
    let influence: WeatherInfluence;
    try {
      influence = validateWeatherInfluence(raw.influences[index], { requireActiveAtMinute: lastProcessedMinute, path });
    } catch (error: unknown) {
      if (error instanceof WeatherInfluenceValidationError) fail("WEATHER_SNAPSHOT_FIELD_INVALID", error.path, error.detail);
      throw error;
    }
    const previous = influences[influences.length - 1];
    if (previous !== undefined && previous.influenceId >= influence.influenceId) {
      fail(
        "WEATHER_SNAPSHOT_FIELD_INVALID",
        `${path}.influenceId`,
        `influences must be sorted by influenceId ascending and unique; "${influence.influenceId}" is not after "${previous.influenceId}".`,
      );
    }
    influences.push(influence);
  }

  // ---- forecast (shape first; semantic equality checked by recomputation below) -------------
  if (!Array.isArray(raw.forecast)) fail("WEATHER_SNAPSHOT_FIELD_INVALID", "$.forecast", "forecast must be an array.");
  if (raw.forecast.length > WEATHER_FORECAST_MAX_ENTRIES_LIMIT || raw.forecast.length > rules.forecast.maxEntries) {
    fail("WEATHER_SNAPSHOT_FIELD_INVALID", "$.forecast", `forecast has ${raw.forecast.length} entries; rules allow at most ${rules.forecast.maxEntries} (hard limit ${WEATHER_FORECAST_MAX_ENTRIES_LIMIT}).`);
  }
  const forecast: WeatherForecastEntry[] = [];
  for (let index = 0; index < raw.forecast.length; index += 1) {
    const path = `$.forecast[${index}]`;
    const entry = readWindow(raw.forecast[index], path, true);
    forecast.push({ kind: entry.kind as WeatherKind, startsAtMinute: entry.startsAtMinute, endsAtMinute: entry.endsAtMinute });
  }
  if (forecast.length > 0) {
    if (forecast[0]!.startsAtMinute !== current.endsAtMinute) {
      fail("WEATHER_SNAPSHOT_FIELD_INVALID", "$.forecast[0].startsAtMinute", `First forecast entry must start exactly at current.endsAtMinute (${current.endsAtMinute}); got ${forecast[0]!.startsAtMinute}.`);
    }
    for (let index = 1; index < forecast.length; index += 1) {
      if (forecast[index]!.startsAtMinute !== forecast[index - 1]!.endsAtMinute) {
        fail("WEATHER_SNAPSHOT_FIELD_INVALID", `$.forecast[${index}].startsAtMinute`, "Forecast entries must be contiguous and sorted by start minute.");
      }
    }
  }

  // ---- semantic recomputation: current + forecast must match the deterministic timeline ----
  const recomputedCurrent = computeCurrentWeatherWindow(naturalWindow, influences, lastProcessedMinute);
  if (!windowEquals(recomputedCurrent, current)) {
    fail(
      "WEATHER_SNAPSHOT_INCONSISTENT",
      "$.current",
      `current (${current.kind}@${current.startsAtMinute}..${current.endsAtMinute}) does not match the effective weather derived from naturalWindow + influences (${recomputedCurrent.kind}@${recomputedCurrent.startsAtMinute}..${recomputedCurrent.endsAtMinute}); stale or tampered weather state is rejected.`,
    );
  }
  const recomputedForecast = computeWeatherForecast({ naturalWindow, rng, influences, lastProcessedMinute, rules, seasonAt });
  if (!forecastEquals(recomputedForecast, forecast)) {
    fail(
      "WEATHER_SNAPSHOT_INCONSISTENT",
      "$.forecast",
      `forecast (${describeForecast(forecast)}) does not match the deterministic plan from the persisted RNG state (${describeForecast(recomputedForecast)}); refusing a stale or tampered forecast.`,
    );
  }

  return {
    schemaVersion: WEATHER_RUNTIME_SNAPSHOT_SCHEMA_VERSION,
    lastProcessedMinute,
    windowSequence,
    current: { ...current },
    naturalWindow: { ...naturalWindow },
    rng,
    influences: influences.map((entry) => ({ ...entry })),
    forecast: forecast.map((entry) => ({ ...entry })),
  };
}

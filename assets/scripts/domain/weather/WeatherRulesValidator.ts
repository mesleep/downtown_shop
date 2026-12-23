/**
 * TASK-010A — 天气规则包严格校验。
 *
 * 规则来自 assets/resources/weather/weather_rules.json（经 Cocos JSON 资源加载）或内置镜像；
 * 未知字段、缺失字段、越界数值、未知天气类型/季节、空权重和“永远不可能出现”的天气类型都会被拒绝。
 * 校验通过后返回深拷贝的规范化对象；不修改入参、不读取现实时间/随机/平台 API。
 */
import { SEASON_IDS, type SeasonId } from "../time/GameCalendar";
import {
  WEATHER_FORECAST_MAX_ENTRIES_LIMIT,
  WEATHER_FORECAST_MAX_HORIZON_MINUTES,
  WEATHER_FORECAST_MIN_HORIZON_MINUTES,
  WEATHER_KINDS,
  WEATHER_MAX_DURATION_MINUTES,
  WEATHER_RNG_ALGORITHM,
  WEATHER_RULES_SCHEMA_VERSION,
  WEATHER_RULES_VERSION_PATTERN,
  type WeatherKind,
  type WeatherKindRules,
  type WeatherRules,
  type WeatherSeasonRules,
} from "./WeatherTypes";

export type WeatherRulesValidationErrorCode =
  | "WEATHER_RULES_ROOT_INVALID"
  | "WEATHER_RULES_FIELD_INVALID"
  | "WEATHER_RULES_VERSION_UNSUPPORTED"
  | "WEATHER_RULES_UNKNOWN_FIELD"
  | "WEATHER_RULES_KIND_INVALID"
  | "WEATHER_RULES_SEASON_INVALID"
  | "WEATHER_RULES_WEIGHTS_INVALID";

export class WeatherRulesValidationError extends Error {
  public constructor(
    public readonly code: WeatherRulesValidationErrorCode,
    public readonly path: string,
    public readonly detail: string,
  ) {
    super(`${code} at ${path}: ${detail}`);
    this.name = "WeatherRulesValidationError";
  }
}

const ROOT_KEYS = ["schemaVersion", "rulesVersion", "rng", "forecast", "kinds", "seasons"] as const;
const RNG_KEYS = ["algorithm", "defaultSeed"] as const;
const FORECAST_KEYS = ["horizonMinutes", "maxEntries"] as const;
const KIND_KEYS = ["label", "minDurationMinutes", "maxDurationMinutes"] as const;
const SEASON_KEYS = ["weights"] as const;
const UINT32_MAX = 0xffffffff;
const MAX_WEIGHT = 1_000_000;
const MAX_LABEL_LENGTH = 8;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function fail(code: WeatherRulesValidationErrorCode, path: string, detail: string): never {
  throw new WeatherRulesValidationError(code, path, detail);
}

function isSafeIntegerInRange(value: unknown, minimum: number, maximum: number): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= minimum && value <= maximum;
}

/** 精确键集合：缺失/未知字段都拒绝（不静默丢弃无法解释的内容）。 */
function assertExactKeys(
  record: Record<string, unknown>,
  expected: readonly string[],
  path: string,
  unknownCode: WeatherRulesValidationErrorCode,
  missingCode: WeatherRulesValidationErrorCode = "WEATHER_RULES_FIELD_INVALID",
): void {
  const allowed = new Set(expected);
  for (const key of expected) {
    if (!Object.prototype.hasOwnProperty.call(record, key)) {
      fail(missingCode, `${path}.${key}`, `Required field "${key}" is missing.`);
    }
  }
  for (const key of Object.keys(record)) {
    if (!allowed.has(key)) {
      fail(unknownCode, `${path}.${key}`, `Unknown field "${key}"; refusing to silently drop it.`);
    }
  }
}

function readInt(record: Record<string, unknown>, key: string, minimum: number, maximum: number, path: string): number {
  const value = record[key];
  if (!isSafeIntegerInRange(value, minimum, maximum)) {
    fail("WEATHER_RULES_FIELD_INVALID", `${path}.${key}`, `${key} must be an integer in ${minimum}..${maximum}; got ${String(value)}.`);
  }
  return value;
}

function validateKindRules(raw: unknown, kind: WeatherKind, path: string): WeatherKindRules {
  if (!isRecord(raw)) fail("WEATHER_RULES_KIND_INVALID", path, `Weather kind "${kind}" must be an object.`);
  assertExactKeys(raw, KIND_KEYS, path, "WEATHER_RULES_KIND_INVALID", "WEATHER_RULES_KIND_INVALID");
  const label = raw.label;
  if (typeof label !== "string" || label.trim() === "" || Array.from(label).length > MAX_LABEL_LENGTH) {
    fail("WEATHER_RULES_KIND_INVALID", `${path}.label`, `label must be a non-empty string of at most ${MAX_LABEL_LENGTH} characters.`);
  }
  const minDurationMinutes = readInt(raw, "minDurationMinutes", 1, WEATHER_MAX_DURATION_MINUTES, path);
  const maxDurationMinutes = readInt(raw, "maxDurationMinutes", 1, WEATHER_MAX_DURATION_MINUTES, path);
  if (minDurationMinutes > maxDurationMinutes) {
    fail("WEATHER_RULES_KIND_INVALID", path, `minDurationMinutes (${minDurationMinutes}) must not exceed maxDurationMinutes (${maxDurationMinutes}) for "${kind}".`);
  }
  return { label, minDurationMinutes, maxDurationMinutes };
}

function validateSeasonRules(raw: unknown, seasonId: SeasonId, path: string): WeatherSeasonRules {
  if (!isRecord(raw)) fail("WEATHER_RULES_SEASON_INVALID", path, `Season "${seasonId}" must be an object.`);
  assertExactKeys(raw, SEASON_KEYS, path, "WEATHER_RULES_SEASON_INVALID", "WEATHER_RULES_SEASON_INVALID");
  const weightsRaw = raw.weights;
  if (!isRecord(weightsRaw)) fail("WEATHER_RULES_SEASON_INVALID", `${path}.weights`, "weights must be an object mapping every weather kind to a non-negative integer.");
  assertExactKeys(weightsRaw, WEATHER_KINDS, `${path}.weights`, "WEATHER_RULES_SEASON_INVALID", "WEATHER_RULES_SEASON_INVALID");
  const weights = {} as Record<WeatherKind, number>;
  let total = 0;
  for (const kind of WEATHER_KINDS) {
    const weight = weightsRaw[kind];
    if (!isSafeIntegerInRange(weight, 0, MAX_WEIGHT)) {
      fail("WEATHER_RULES_WEIGHTS_INVALID", `${path}.weights.${kind}`, `Weight for "${kind}" must be an integer in 0..${MAX_WEIGHT}; got ${String(weight)}.`);
    }
    weights[kind] = weight;
    total += weight;
  }
  if (total <= 0) {
    fail("WEATHER_RULES_WEIGHTS_INVALID", `${path}.weights`, `Season "${seasonId}" must have at least one positive weight.`);
  }
  return { weights };
}

/**
 * 严格校验并复制天气规则包。抛 WeatherRulesValidationError（含 code/path/detail）。
 * 规则版本只接受 schemaVersion=1；规则内容版本 rulesVersion 仅用于追溯，不进存档。
 */
export function validateWeatherRules(raw: unknown): WeatherRules {
  if (!isRecord(raw)) fail("WEATHER_RULES_ROOT_INVALID", "$", "Weather rules must be a JSON object.");
  assertExactKeys(raw, ROOT_KEYS, "$", "WEATHER_RULES_UNKNOWN_FIELD");
  if (raw.schemaVersion !== WEATHER_RULES_SCHEMA_VERSION) {
    fail("WEATHER_RULES_VERSION_UNSUPPORTED", "$.schemaVersion", `Unsupported weather rules schemaVersion ${String(raw.schemaVersion)}; expected ${WEATHER_RULES_SCHEMA_VERSION}.`);
  }
  const rulesVersion = raw.rulesVersion;
  if (typeof rulesVersion !== "string" || !WEATHER_RULES_VERSION_PATTERN.test(rulesVersion)) {
    fail("WEATHER_RULES_FIELD_INVALID", "$.rulesVersion", "rulesVersion must be a semantic version string like 1.0.0.");
  }

  const rngRaw = raw.rng;
  if (!isRecord(rngRaw)) fail("WEATHER_RULES_FIELD_INVALID", "$.rng", "rng must be an object.");
  assertExactKeys(rngRaw, RNG_KEYS, "$.rng", "WEATHER_RULES_UNKNOWN_FIELD");
  if (rngRaw.algorithm !== WEATHER_RNG_ALGORITHM) {
    fail("WEATHER_RULES_FIELD_INVALID", "$.rng.algorithm", `rng.algorithm must be "${WEATHER_RNG_ALGORITHM}" (weather stream uses its own persisted state).`);
  }
  const defaultSeed = rngRaw.defaultSeed;
  if (!isSafeIntegerInRange(defaultSeed, 1, UINT32_MAX)) {
    fail("WEATHER_RULES_FIELD_INVALID", "$.rng.defaultSeed", `rng.defaultSeed must be an unsigned 32-bit integer in 1..${UINT32_MAX}.`);
  }

  const forecastRaw = raw.forecast;
  if (!isRecord(forecastRaw)) fail("WEATHER_RULES_FIELD_INVALID", "$.forecast", "forecast must be an object.");
  assertExactKeys(forecastRaw, FORECAST_KEYS, "$.forecast", "WEATHER_RULES_UNKNOWN_FIELD");
  const horizonMinutes = readInt(forecastRaw, "horizonMinutes", WEATHER_FORECAST_MIN_HORIZON_MINUTES, WEATHER_FORECAST_MAX_HORIZON_MINUTES, "$.forecast");
  const maxEntries = readInt(forecastRaw, "maxEntries", 1, WEATHER_FORECAST_MAX_ENTRIES_LIMIT, "$.forecast");

  const kindsRaw = raw.kinds;
  if (!isRecord(kindsRaw)) fail("WEATHER_RULES_KIND_INVALID", "$.kinds", "kinds must be an object covering every weather kind.");
  assertExactKeys(kindsRaw, WEATHER_KINDS, "$.kinds", "WEATHER_RULES_KIND_INVALID", "WEATHER_RULES_KIND_INVALID");
  const kinds = {} as Record<WeatherKind, WeatherKindRules>;
  for (const kind of WEATHER_KINDS) {
    kinds[kind] = validateKindRules(kindsRaw[kind], kind, `$.kinds.${kind}`);
  }

  const seasonsRaw = raw.seasons;
  if (!isRecord(seasonsRaw)) fail("WEATHER_RULES_SEASON_INVALID", "$.seasons", "seasons must be an object covering every season.");
  assertExactKeys(seasonsRaw, SEASON_IDS, "$.seasons", "WEATHER_RULES_SEASON_INVALID", "WEATHER_RULES_SEASON_INVALID");
  const seasons = {} as Record<SeasonId, WeatherSeasonRules>;
  for (const seasonId of SEASON_IDS) {
    seasons[seasonId] = validateSeasonRules(seasonsRaw[seasonId], seasonId, `$.seasons.${seasonId}`);
  }

  // 每种天气必须在至少一个季节里可被抽到；否则是永远不会出现的死内容，按配置错误拒绝。
  for (const kind of WEATHER_KINDS) {
    const reachable = SEASON_IDS.some((seasonId) => seasons[seasonId].weights[kind] > 0);
    if (!reachable) {
      fail("WEATHER_RULES_WEIGHTS_INVALID", "$.seasons", `Weather kind "${kind}" has zero weight in every season and could never occur.`);
    }
  }

  return {
    schemaVersion: WEATHER_RULES_SCHEMA_VERSION,
    rulesVersion,
    rng: { algorithm: WEATHER_RNG_ALGORITHM, defaultSeed },
    forecast: { horizonMinutes, maxEntries },
    kinds,
    seasons,
  };
}

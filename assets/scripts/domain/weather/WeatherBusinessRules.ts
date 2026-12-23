/**
 * TASK-010C — 天气/季节经营联动规则（TUNING，独立内容包，不进存档/指纹）。
 *
 * 这是“天气/季节如何影响经营”的唯一数据源：只包含六种天气、四季、已注册类别与白名单字段。
 * 运行时通过 WeatherSeasonCustomerDemandPolicy 读取；顾客/商品/收银代码不硬编码这些倍率。
 * 规则包不进统一存档、不进 configFingerprint：调 TUNING 不会让旧 v3 档失效。
 *
 * 字段（全部 bps = 万分之一；10000 = 1.0x）：
 *   weather.<kind>.spawnProbabilityMultiplierBps  顾客生成概率倍率（作用于 spawnProbabilityBps）
 *   weather.<kind>.categoryDemandMultiplierBps    类别需求倍率（作用于顾客类别选择权重）
 *   seasons.<season>.categoryDemandMultiplierBps  季节类别需求倍率（同样作用于类别选择权重）
 * 未列出的类别视为中性 10000。倍率范围 100..50000（0.01x..5x），整数；未知天气/季节/类别/字段拒绝。
 */
import { SEASON_IDS, type SeasonId } from "../time/GameCalendar";
import { WEATHER_KINDS, type WeatherKind } from "./WeatherTypes";

export const WEATHER_BUSINESS_RULES_SCHEMA_VERSION = 1 as const;
export const WEATHER_BUSINESS_BPS_BASE = 10_000;
export const WEATHER_BUSINESS_BPS_MIN = 100;
export const WEATHER_BUSINESS_BPS_MAX = 50_000;
/** 与事件倍率相同的合成上限（×10000），防止多个来源相乘后溢出/失控。 */
export const WEATHER_BUSINESS_COMBINED_MAX_BPS = 100_000_000;
export const WEATHER_BUSINESS_RULES_VERSION_PATTERN = /^\d+\.\d+\.\d+$/;
export const WEATHER_BUSINESS_CATEGORY_ID_PATTERN = /^[a-z][a-z0-9_]{1,63}$/;

export interface WeatherBusinessRule {
  readonly spawnProbabilityMultiplierBps: number;
  readonly categoryDemandMultiplierBps: Readonly<Record<string, number>>;
}

export interface SeasonBusinessRule {
  readonly categoryDemandMultiplierBps: Readonly<Record<string, number>>;
}

/** assets/resources/weather/weather_business_rules.json 与内置镜像同形。 */
export interface WeatherBusinessRules {
  readonly schemaVersion: typeof WEATHER_BUSINESS_RULES_SCHEMA_VERSION;
  readonly rulesVersion: string;
  readonly weather: Readonly<Record<WeatherKind, WeatherBusinessRule>>;
  readonly seasons: Readonly<Record<SeasonId, SeasonBusinessRule>>;
}

/** 允许的类别来自既有配置注册表（config.getCategories()），不在这里硬编码商品/类别名。 */
export interface WeatherBusinessRulesContext {
  readonly categoryIds: readonly string[];
}

export type WeatherBusinessRulesValidationErrorCode =
  | "WEATHER_BUSINESS_ROOT_INVALID"
  | "WEATHER_BUSINESS_FIELD_INVALID"
  | "WEATHER_BUSINESS_UNKNOWN_FIELD"
  | "WEATHER_BUSINESS_VERSION_UNSUPPORTED"
  | "WEATHER_BUSINESS_KIND_INVALID"
  | "WEATHER_BUSINESS_SEASON_INVALID"
  | "WEATHER_BUSINESS_CATEGORY_UNKNOWN"
  | "WEATHER_BUSINESS_BPS_INVALID";

export class WeatherBusinessRulesValidationError extends Error {
  public constructor(
    public readonly code: WeatherBusinessRulesValidationErrorCode,
    public readonly path: string,
    public readonly detail: string,
  ) {
    super(`${code} at ${path}: ${detail}`);
    this.name = "WeatherBusinessRulesValidationError";
  }
}

const ROOT_KEYS = ["schemaVersion", "rulesVersion", "weather", "seasons"] as const;
const WEATHER_RULE_KEYS = ["spawnProbabilityMultiplierBps", "categoryDemandMultiplierBps"] as const;
const SEASON_RULE_KEYS = ["categoryDemandMultiplierBps"] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function fail(code: WeatherBusinessRulesValidationErrorCode, path: string, detail: string): never {
  throw new WeatherBusinessRulesValidationError(code, path, detail);
}

function isSafeIntegerInRange(value: unknown, min: number, max: number): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= min && value <= max;
}

function assertExactKeys(
  record: Record<string, unknown>,
  expected: readonly string[],
  path: string,
  unknownCode: WeatherBusinessRulesValidationErrorCode,
  missingCode: WeatherBusinessRulesValidationErrorCode,
): void {
  const allowed = new Set(expected);
  for (const key of expected) {
    if (!Object.prototype.hasOwnProperty.call(record, key)) fail(missingCode, `${path}.${key}`, `Required field "${key}" is missing.`);
  }
  for (const key of Object.keys(record)) {
    if (!allowed.has(key)) fail(unknownCode, `${path}.${key}`, `Unknown field "${key}"; refusing to silently drop it.`);
  }
}

function validateBps(value: unknown, path: string): number {
  if (!isSafeIntegerInRange(value, WEATHER_BUSINESS_BPS_MIN, WEATHER_BUSINESS_BPS_MAX)) {
    fail(
      "WEATHER_BUSINESS_BPS_INVALID",
      path,
      `Multiplier must be an integer bps value in ${WEATHER_BUSINESS_BPS_MIN}..${WEATHER_BUSINESS_BPS_MAX} (10000 = 1.0x); got ${String(value)}.`,
    );
  }
  return value;
}

function validateCategoryMultipliers(
  raw: unknown,
  path: string,
  allowedCategories: ReadonlySet<string>,
): Record<string, number> {
  if (!isRecord(raw)) fail("WEATHER_BUSINESS_FIELD_INVALID", path, "categoryDemandMultiplierBps must be an object mapping registered category IDs to bps integers.");
  const multipliers: Record<string, number> = {};
  for (const [categoryId, value] of Object.entries(raw)) {
    if (!WEATHER_BUSINESS_CATEGORY_ID_PATTERN.test(categoryId)) {
      fail("WEATHER_BUSINESS_FIELD_INVALID", `${path}.${categoryId}`, `Invalid category ID "${categoryId}".`);
    }
    if (!allowedCategories.has(categoryId)) {
      fail("WEATHER_BUSINESS_CATEGORY_UNKNOWN", `${path}.${categoryId}`, `Unknown category "${categoryId}"; allowed categories come from the current config registry (${Array.from(allowedCategories).join(", ")}).`);
    }
    multipliers[categoryId] = validateBps(value, `${path}.${categoryId}`);
  }
  return multipliers;
}

/**
 * 严格校验并复制天气经营规则包；categoryIds 来自当前配置（config.getCategories()）。
 * 未知键/未知天气/未知季节/未知类别/越界 bps 全部拒绝；入参不变。
 */
export function validateWeatherBusinessRules(raw: unknown, context: WeatherBusinessRulesContext): WeatherBusinessRules {
  if (!isRecord(raw)) fail("WEATHER_BUSINESS_ROOT_INVALID", "$", "Weather business rules must be a JSON object.");
  if (context === null || typeof context !== "object" || !Array.isArray(context.categoryIds) || context.categoryIds.some((id) => typeof id !== "string")) {
    fail("WEATHER_BUSINESS_ROOT_INVALID", "$context.categoryIds", "Validation context must provide categoryIds from the config registry.");
  }
  const allowedCategories = new Set(context.categoryIds);
  assertExactKeys(raw, ROOT_KEYS, "$", "WEATHER_BUSINESS_UNKNOWN_FIELD", "WEATHER_BUSINESS_FIELD_INVALID");
  if (raw.schemaVersion !== WEATHER_BUSINESS_RULES_SCHEMA_VERSION) {
    fail("WEATHER_BUSINESS_VERSION_UNSUPPORTED", "$.schemaVersion", `Unsupported weather business rules schemaVersion ${String(raw.schemaVersion)}; expected ${WEATHER_BUSINESS_RULES_SCHEMA_VERSION}.`);
  }
  const rulesVersion = raw.rulesVersion;
  if (typeof rulesVersion !== "string" || !WEATHER_BUSINESS_RULES_VERSION_PATTERN.test(rulesVersion)) {
    fail("WEATHER_BUSINESS_FIELD_INVALID", "$.rulesVersion", "rulesVersion must be a semantic version string like 1.0.0.");
  }

  const weatherRaw = raw.weather;
  if (!isRecord(weatherRaw)) fail("WEATHER_BUSINESS_KIND_INVALID", "$.weather", "weather must be an object covering all six weather kinds.");
  assertExactKeys(weatherRaw, WEATHER_KINDS, "$.weather", "WEATHER_BUSINESS_KIND_INVALID", "WEATHER_BUSINESS_KIND_INVALID");
  const weather = {} as Record<WeatherKind, WeatherBusinessRule>;
  for (const kind of WEATHER_KINDS) {
    const path = `$.weather.${kind}`;
    const ruleRaw = weatherRaw[kind];
    if (!isRecord(ruleRaw)) fail("WEATHER_BUSINESS_KIND_INVALID", path, `Weather rule "${kind}" must be an object.`);
    assertExactKeys(ruleRaw, WEATHER_RULE_KEYS, path, "WEATHER_BUSINESS_KIND_INVALID", "WEATHER_BUSINESS_KIND_INVALID");
    weather[kind] = {
      spawnProbabilityMultiplierBps: validateBps(ruleRaw.spawnProbabilityMultiplierBps, `${path}.spawnProbabilityMultiplierBps`),
      categoryDemandMultiplierBps: validateCategoryMultipliers(ruleRaw.categoryDemandMultiplierBps, `${path}.categoryDemandMultiplierBps`, allowedCategories),
    };
  }

  const seasonsRaw = raw.seasons;
  if (!isRecord(seasonsRaw)) fail("WEATHER_BUSINESS_SEASON_INVALID", "$.seasons", "seasons must be an object covering all four seasons.");
  assertExactKeys(seasonsRaw, SEASON_IDS, "$.seasons", "WEATHER_BUSINESS_SEASON_INVALID", "WEATHER_BUSINESS_SEASON_INVALID");
  const seasons = {} as Record<SeasonId, SeasonBusinessRule>;
  for (const seasonId of SEASON_IDS) {
    const path = `$.seasons.${seasonId}`;
    const ruleRaw = seasonsRaw[seasonId];
    if (!isRecord(ruleRaw)) fail("WEATHER_BUSINESS_SEASON_INVALID", path, `Season rule "${seasonId}" must be an object.`);
    assertExactKeys(ruleRaw, SEASON_RULE_KEYS, path, "WEATHER_BUSINESS_SEASON_INVALID", "WEATHER_BUSINESS_SEASON_INVALID");
    seasons[seasonId] = {
      categoryDemandMultiplierBps: validateCategoryMultipliers(ruleRaw.categoryDemandMultiplierBps, `${path}.categoryDemandMultiplierBps`, allowedCategories),
    };
  }

  return {
    schemaVersion: WEATHER_BUSINESS_RULES_SCHEMA_VERSION,
    rulesVersion,
    weather,
    seasons,
  };
}

/** 未配置的类别视为中性 10000（不因缺省而报错；只有未知类别在规则校验期拒绝）。 */
export function getWeatherCategoryDemandBps(rules: WeatherBusinessRules, kind: WeatherKind, categoryId: string): number {
  return rules.weather[kind].categoryDemandMultiplierBps[categoryId] ?? WEATHER_BUSINESS_BPS_BASE;
}

export function getWeatherSpawnProbabilityBps(rules: WeatherBusinessRules, kind: WeatherKind): number {
  return rules.weather[kind].spawnProbabilityMultiplierBps;
}

export function getSeasonCategoryDemandBps(rules: WeatherBusinessRules, seasonId: SeasonId, categoryId: string): number {
  return rules.seasons[seasonId].categoryDemandMultiplierBps[categoryId] ?? WEATHER_BUSINESS_BPS_BASE;
}

/**
 * 按固定顺序把 bps 倍率逐个相乘（每步四舍五入到整数，再夹到 0..100_000_000）。
 * 调用方顺序固定为：活动事件 → 当前天气 → 当前季节（类别）；活动事件 → 当前天气（客流）。
 * 每个来源只进入一次；任何非正/非有限值使结果为 0；超过上限饱和到 100_000_000。
 */
export function combineWeatherBusinessBps(...multipliersBps: readonly number[]): number {
  let result = WEATHER_BUSINESS_BPS_BASE;
  for (const multiplier of multipliersBps) {
    if (!Number.isFinite(multiplier) || multiplier <= 0) return 0;
    result = Math.round((result * multiplier) / WEATHER_BUSINESS_BPS_BASE);
    if (result >= WEATHER_BUSINESS_COMBINED_MAX_BPS) return WEATHER_BUSINESS_COMBINED_MAX_BPS;
  }
  return Math.max(0, Math.min(WEATHER_BUSINESS_COMBINED_MAX_BPS, result));
}

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  cloneDefaultWeatherRules,
  DEFAULT_WEATHER_RULES,
  resolveWeatherRules,
} from "../../../assets/scripts/application/weather/DefaultWeatherRules";
import {
  validateWeatherRules,
  WeatherRulesValidationError,
} from "../../../assets/scripts/domain/weather/WeatherRulesValidator";
import {
  WEATHER_KINDS,
  WEATHER_RULES_SCHEMA_VERSION,
} from "../../../assets/scripts/domain/weather/WeatherTypes";

const RULES_PATH = resolve(__dirname, "../../../assets/resources/weather/weather_rules.json");

function rawRules(): Record<string, any> {
  return JSON.parse(readFileSync(RULES_PATH, "utf8")) as Record<string, any>;
}

function expectRulesError(action: () => unknown, code: string, pathPattern?: RegExp): void {
  let thrown: unknown;
  try {
    action();
  } catch (error: unknown) {
    thrown = error;
  }
  expect(thrown, `expected ${code}`).toBeInstanceOf(WeatherRulesValidationError);
  const error = thrown as WeatherRulesValidationError;
  expect(error.code).toBe(code);
  if (pathPattern !== undefined) expect(error.path).toMatch(pathPattern);
}

describe("TASK-010A 天气规则包严格校验", () => {
  it("真实资源 weather_rules.json 与内置默认镜像逐字段一致，并通过严格校验", () => {
    const resource = rawRules();
    const validatedResource = validateWeatherRules(resource);
    const builtin = cloneDefaultWeatherRules();
    expect(validatedResource).toEqual(builtin);
    expect(builtin).toEqual(DEFAULT_WEATHER_RULES);
    // 资源与镜像不是同一引用的可变态
    expect(validatedResource).not.toBe(builtin);
    expect(builtin).not.toBe(DEFAULT_WEATHER_RULES);
    expect(Object.isFrozen(DEFAULT_WEATHER_RULES)).toBe(true);
    expect(validateWeatherRules(builtin)).toEqual(builtin);
    // 默认解析路径：未注入 raw 时用内置镜像，同样严格校验。
    expect(resolveWeatherRules()).toEqual(builtin);
    expect(resolveWeatherRules(resource)).toEqual(builtin);
  });

  it("第一版天气类型严格为六种，中文展示名来自规则包且权重合计为 100（TUNING）", () => {
    const rules = resolveWeatherRules();
    expect(Object.keys(rules.kinds)).toEqual([...WEATHER_KINDS]);
    expect(WEATHER_KINDS).toEqual(["sunny", "cloudy", "light_rain", "heavy_rain", "high_heat", "snow"]);
    expect(WEATHER_KINDS.map((kind) => rules.kinds[kind].label)).toEqual(["晴", "多云", "小雨", "暴雨", "高温", "降雪"]);
    expect(rules.schemaVersion).toBe(WEATHER_RULES_SCHEMA_VERSION);
    expect(rules.rulesVersion).toBe("1.0.0");
    expect(rules.rng).toEqual({ algorithm: "xorshift32-v1", defaultSeed: 20261224 });
    expect(rules.forecast).toEqual({ horizonMinutes: 2880, maxEntries: 64 });
    expect(rules.seasons.spring.weights).toEqual({ sunny: 40, cloudy: 28, light_rain: 22, heavy_rain: 10, high_heat: 0, snow: 0 });
    expect(rules.seasons.summer.weights).toEqual({ sunny: 30, cloudy: 16, light_rain: 20, heavy_rain: 16, high_heat: 18, snow: 0 });
    expect(rules.seasons.autumn.weights).toEqual({ sunny: 38, cloudy: 26, light_rain: 18, heavy_rain: 10, high_heat: 8, snow: 0 });
    expect(rules.seasons.winter.weights).toEqual({ sunny: 28, cloudy: 30, light_rain: 8, heavy_rain: 4, high_heat: 0, snow: 30 });
    for (const season of ["spring", "summer", "autumn", "winter"] as const) {
      const total = Object.values(rules.seasons[season].weights).reduce((sum, weight) => sum + weight, 0);
      expect(total).toBe(100);
    }
    for (const kind of WEATHER_KINDS) {
      const range = rules.kinds[kind];
      expect(range.minDurationMinutes).toBeGreaterThan(0);
      expect(range.minDurationMinutes).toBeLessThanOrEqual(range.maxDurationMinutes);
    }
    // 季节专属：春无高温/雪；夏无雪；冬无高温；雪只在冬季。
    expect(rules.seasons.spring.weights.snow).toBe(0);
    expect(rules.seasons.spring.weights.high_heat).toBe(0);
    expect(rules.seasons.summer.weights.snow).toBe(0);
    expect(rules.seasons.winter.weights.high_heat).toBe(0);
    expect(rules.seasons.winter.weights.snow).toBeGreaterThan(0);
  });

  it("校验结果是深拷贝：修改输入/输出不会互相影响；入参保持不变", () => {
    const input = rawRules();
    const before = JSON.stringify(input);
    const validated = validateWeatherRules(input);
    expect(JSON.stringify(input)).toBe(before);
    (input.kinds.sunny as Record<string, unknown>).label = "被改坏";
    expect(validated.kinds.sunny.label).toBe("晴");
    (validated.kinds.sunny as { label: string }).label = "改输出";
    expect(validateWeatherRules(rawRules()).kinds.sunny.label).toBe("晴");
  });

  it("拒绝根/版本/未知字段/缺失字段", () => {
    expectRulesError(() => validateWeatherRules(null), "WEATHER_RULES_ROOT_INVALID", /^\$$/);
    expectRulesError(() => validateWeatherRules([]), "WEATHER_RULES_ROOT_INVALID");
    expectRulesError(() => validateWeatherRules("rules"), "WEATHER_RULES_ROOT_INVALID");
    const unknown = rawRules();
    unknown.extra = true;
    expectRulesError(() => validateWeatherRules(unknown), "WEATHER_RULES_UNKNOWN_FIELD", /\$\.extra/);
    const missing = rawRules();
    delete missing.forecast;
    expectRulesError(() => validateWeatherRules(missing), "WEATHER_RULES_FIELD_INVALID", /\$\.forecast/);
    expectRulesError(() => validateWeatherRules({ ...rawRules(), schemaVersion: 2 }), "WEATHER_RULES_VERSION_UNSUPPORTED", /\$\.schemaVersion/);
    expectRulesError(() => validateWeatherRules({ ...rawRules(), rulesVersion: "v1" }), "WEATHER_RULES_FIELD_INVALID", /\$\.rulesVersion/);
    expectRulesError(() => validateWeatherRules({ ...rawRules(), rulesVersion: "1.0" }), "WEATHER_RULES_FIELD_INVALID");
  });

  it("拒绝非法 rng / forecast 配置", () => {
    const badAlgorithm = rawRules();
    badAlgorithm.rng.algorithm = "math-random";
    expectRulesError(() => validateWeatherRules(badAlgorithm), "WEATHER_RULES_FIELD_INVALID", /\$\.rng\.algorithm/);
    for (const badSeed of [0, -1, 1.5, 0x100000000, "20261224", null]) {
      const seed = rawRules();
      seed.rng.defaultSeed = badSeed;
      expectRulesError(() => validateWeatherRules(seed), "WEATHER_RULES_FIELD_INVALID", /\$\.rng\.defaultSeed/);
    }
    const extraRng = rawRules();
    extraRng.rng.salt = 1;
    expectRulesError(() => validateWeatherRules(extraRng), "WEATHER_RULES_UNKNOWN_FIELD", /\$\.rng\.salt/);

    for (const badHorizon of [0, 59, 10081, -60, 1.5]) {
      const rules = rawRules();
      rules.forecast.horizonMinutes = badHorizon;
      expectRulesError(() => validateWeatherRules(rules), "WEATHER_RULES_FIELD_INVALID", /\$\.forecast\.horizonMinutes/);
    }
    for (const badEntries of [0, 201, -1, 2.5]) {
      const rules = rawRules();
      rules.forecast.maxEntries = badEntries;
      expectRulesError(() => validateWeatherRules(rules), "WEATHER_RULES_FIELD_INVALID", /\$\.forecast\.maxEntries/);
    }
    const extraForecast = rawRules();
    extraForecast.forecast.accuracy = "fuzzy";
    expectRulesError(() => validateWeatherRules(extraForecast), "WEATHER_RULES_UNKNOWN_FIELD", /\$\.forecast\.accuracy/);
  });

  it("拒绝非法天气类型配置：缺失/未知类型、空 label、过长 label、越界或倒置时长", () => {
    const missingKind = rawRules();
    delete missingKind.kinds.snow;
    expectRulesError(() => validateWeatherRules(missingKind), "WEATHER_RULES_KIND_INVALID", /\$\.kinds\.snow/);
    const unknownKind = rawRules();
    unknownKind.kinds.tornado = { label: "龙卷风", minDurationMinutes: 1, maxDurationMinutes: 2 };
    expectRulesError(() => validateWeatherRules(unknownKind), "WEATHER_RULES_KIND_INVALID", /\$\.kinds\.tornado/);
    const blankLabel = rawRules();
    blankLabel.kinds.sunny.label = "   ";
    expectRulesError(() => validateWeatherRules(blankLabel), "WEATHER_RULES_KIND_INVALID", /\$\.kinds\.sunny\.label/);
    const longLabel = rawRules();
    longLabel.kinds.sunny.label = "非常非常非常非常长的天气名称";
    expectRulesError(() => validateWeatherRules(longLabel), "WEATHER_RULES_KIND_INVALID", /\$\.kinds\.sunny\.label/);
    const badRange = rawRules();
    badRange.kinds.sunny.minDurationMinutes = 600;
    badRange.kinds.sunny.maxDurationMinutes = 500;
    expectRulesError(() => validateWeatherRules(badRange), "WEATHER_RULES_KIND_INVALID", /\$\.kinds\.sunny/);
    const zeroDuration = rawRules();
    zeroDuration.kinds.sunny.minDurationMinutes = 0;
    expectRulesError(() => validateWeatherRules(zeroDuration), "WEATHER_RULES_FIELD_INVALID", /\$\.kinds\.sunny\.minDurationMinutes/);
    const tooLong = rawRules();
    tooLong.kinds.sunny.maxDurationMinutes = 10081;
    expectRulesError(() => validateWeatherRules(tooLong), "WEATHER_RULES_FIELD_INVALID", /\$\.kinds\.sunny\.maxDurationMinutes/);
    const extraKindField = rawRules();
    extraKindField.kinds.sunny.icon = "sun";
    expectRulesError(() => validateWeatherRules(extraKindField), "WEATHER_RULES_KIND_INVALID", /\$\.kinds\.sunny\.icon/);
  });

  it("拒绝非法季节权重：缺季/未知季、缺类型、未知类型、负数/非整数、全零权重", () => {
    const missingSeason = rawRules();
    delete missingSeason.seasons.winter;
    expectRulesError(() => validateWeatherRules(missingSeason), "WEATHER_RULES_SEASON_INVALID", /\$\.seasons\.winter/);
    const unknownSeason = rawRules();
    unknownSeason.seasons.monsoon = { weights: unknownSeason.seasons.spring.weights };
    expectRulesError(() => validateWeatherRules(unknownSeason), "WEATHER_RULES_SEASON_INVALID", /\$\.seasons\.monsoon/);
    const missingWeight = rawRules();
    delete missingWeight.seasons.spring.weights.snow;
    expectRulesError(() => validateWeatherRules(missingWeight), "WEATHER_RULES_SEASON_INVALID", /\$\.seasons\.spring\.weights\.snow/);
    const unknownWeight = rawRules();
    unknownWeight.seasons.spring.weights.tornado = 1;
    expectRulesError(() => validateWeatherRules(unknownWeight), "WEATHER_RULES_SEASON_INVALID", /\$\.seasons\.spring\.weights\.tornado/);
    const negative = rawRules();
    negative.seasons.spring.weights.sunny = -1;
    expectRulesError(() => validateWeatherRules(negative), "WEATHER_RULES_WEIGHTS_INVALID", /\$\.seasons\.spring\.weights\.sunny/);
    const fractional = rawRules();
    fractional.seasons.spring.weights.sunny = 1.5;
    expectRulesError(() => validateWeatherRules(fractional), "WEATHER_RULES_WEIGHTS_INVALID", /\$\.seasons\.spring\.weights\.sunny/);
    const allZero = rawRules();
    for (const kind of WEATHER_KINDS) allZero.seasons.spring.weights[kind] = 0;
    expectRulesError(() => validateWeatherRules(allZero), "WEATHER_RULES_WEIGHTS_INVALID", /\$\.seasons\.spring\.weights/);
    const extraSeasonField = rawRules();
    extraSeasonField.seasons.spring.label = "春";
    expectRulesError(() => validateWeatherRules(extraSeasonField), "WEATHER_RULES_SEASON_INVALID", /\$\.seasons\.spring\.label/);
  });

  it("拒绝永远不会出现的天气类型（所有季节权重都为 0），并接受在秋季可达的秋老虎高温", () => {
    const noSnow = rawRules();
    noSnow.seasons.winter.weights.snow = 0;
    noSnow.seasons.winter.weights.sunny = 58;
    expectRulesError(() => validateWeatherRules(noSnow), "WEATHER_RULES_WEIGHTS_INVALID", /\$\.seasons/);
    // 秋季 8 点高温权重是默认配置的一部分：即使把其他季节高温清零，仍应合法。
    const autumnOnlyHeat = rawRules();
    autumnOnlyHeat.seasons.summer.weights.high_heat = 0;
    expect(validateWeatherRules(autumnOnlyHeat).seasons.autumn.weights.high_heat).toBe(8);
  });

  it("错误对象带稳定 code/path/detail，可直接定位配置问题", () => {
    try {
      validateWeatherRules({ ...rawRules(), schemaVersion: 99 });
      expect.unreachable("should throw");
    } catch (error: unknown) {
      expect(error).toBeInstanceOf(WeatherRulesValidationError);
      const rulesError = error as WeatherRulesValidationError;
      expect(rulesError.code).toBe("WEATHER_RULES_VERSION_UNSUPPORTED");
      expect(rulesError.path).toBe("$.schemaVersion");
      expect(rulesError.detail).toContain("99");
      expect(rulesError.message).toContain("WEATHER_RULES_VERSION_UNSUPPORTED");
    }
  });
});

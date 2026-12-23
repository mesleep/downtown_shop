import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  cloneDefaultWeatherBusinessRules,
  DEFAULT_WEATHER_BUSINESS_RULES,
  resolveWeatherBusinessRules,
} from "../../../assets/scripts/application/weather/DefaultWeatherBusinessRules";
import {
  combineWeatherBusinessBps,
  getSeasonCategoryDemandBps,
  getWeatherCategoryDemandBps,
  getWeatherSpawnProbabilityBps,
  validateWeatherBusinessRules,
  WeatherBusinessRulesValidationError,
} from "../../../assets/scripts/domain/weather/WeatherBusinessRules";
import { WEATHER_KINDS } from "../../../assets/scripts/domain/weather/WeatherTypes";
import { PRODUCTION_GAME_CONFIG } from "../../fixtures/config/ProductionConfigFixture";

const BUSINESS_PATH = resolve(__dirname, "../../../assets/resources/weather/weather_business_rules.json");
const CATEGORY_IDS = PRODUCTION_GAME_CONFIG.getCategories().map((category) => category.id);
const context = { categoryIds: CATEGORY_IDS };

function rawRules(): Record<string, any> {
  return JSON.parse(readFileSync(BUSINESS_PATH, "utf8")) as Record<string, any>;
}

function expectBusinessError(action: () => unknown, code: string, pathPattern?: RegExp): void {
  let thrown: unknown;
  try {
    action();
  } catch (error: unknown) {
    thrown = error;
  }
  expect(thrown, `expected ${code}`).toBeInstanceOf(WeatherBusinessRulesValidationError);
  const error = thrown as WeatherBusinessRulesValidationError;
  expect(error.code).toBe(code);
  if (pathPattern !== undefined) expect(error.path).toMatch(pathPattern);
}

describe("TASK-010C 天气/季节经营 TUNING 规则包", () => {
  it("真实资源 weather_business_rules.json 与内置镜像逐字段一致并通过严格校验", () => {
    const resource = rawRules();
    const validated = validateWeatherBusinessRules(resource, context);
    const builtin = cloneDefaultWeatherBusinessRules();
    expect(validated).toEqual(builtin);
    expect(builtin).toEqual(DEFAULT_WEATHER_BUSINESS_RULES);
    expect(validated).not.toBe(builtin);
    expect(Object.isFrozen(DEFAULT_WEATHER_BUSINESS_RULES)).toBe(true);
    expect(resolveWeatherBusinessRules(undefined, context)).toEqual(builtin);
    expect(resolveWeatherBusinessRules(resource, context)).toEqual(builtin);
  });

  it("TUNING 映射符合规格：高温→冷饮↑；小雨→客流轻降；暴雨→更强下降；降雪→客流↓+热食↑+冷饮↓；夏冷饮↑/冬热食↑", () => {
    const rules = resolveWeatherBusinessRules(undefined, context);
    // 六种天气全部存在，季节全部存在
    expect(Object.keys(rules.weather)).toEqual([...WEATHER_KINDS]);
    expect(Object.keys(rules.seasons)).toEqual(["spring", "summer", "autumn", "winter"]);
    // 高温 → 饮料类需求↑
    expect(getWeatherCategoryDemandBps(rules, "high_heat", "category_drinks")).toBe(12500);
    expect(getWeatherCategoryDemandBps(rules, "high_heat", "category_drinks")).toBeGreaterThan(10000);
    // 小雨 → 到店/客流轻微↓；暴雨 → 明显↓ 且比小雨更强
    const lightSpawn = getWeatherSpawnProbabilityBps(rules, "light_rain");
    const heavySpawn = getWeatherSpawnProbabilityBps(rules, "heavy_rain");
    expect(lightSpawn).toBe(9300);
    expect(heavySpawn).toBe(7500);
    expect(lightSpawn).toBeLessThan(10000);
    expect(heavySpawn).toBeLessThan(lightSpawn);
    // 降雪 → 客流↓，热食↑、饮料↓
    const snowSpawn = getWeatherSpawnProbabilityBps(rules, "snow");
    expect(snowSpawn).toBe(8000);
    expect(snowSpawn).toBeLessThan(10000);
    expect(getWeatherCategoryDemandBps(rules, "snow", "category_food")).toBe(12000);
    expect(getWeatherCategoryDemandBps(rules, "snow", "category_food")).toBeGreaterThan(10000);
    expect(getWeatherCategoryDemandBps(rules, "snow", "category_drinks")).toBe(9000);
    expect(getWeatherCategoryDemandBps(rules, "snow", "category_drinks")).toBeLessThan(10000);
    // 夏季 → 冷饮↑；冬季 → 热食↑
    expect(getSeasonCategoryDemandBps(rules, "summer", "category_drinks")).toBe(11000);
    expect(getSeasonCategoryDemandBps(rules, "winter", "category_food")).toBe(11200);
    // 春/秋及未配置类别/天气保持中性
    expect(getSeasonCategoryDemandBps(rules, "spring", "category_drinks")).toBe(10000);
    expect(getSeasonCategoryDemandBps(rules, "autumn", "category_drinks")).toBe(10000);
    expect(getWeatherCategoryDemandBps(rules, "cloudy", "category_drinks")).toBe(10000);
    expect(getWeatherCategoryDemandBps(rules, "sunny", "category_snacks")).toBe(10000);
    // 晴/多云/秋的 TUNING：晴客流略升、多云略降、秋零食略升
    expect(getWeatherSpawnProbabilityBps(rules, "sunny")).toBe(10400);
    expect(getWeatherSpawnProbabilityBps(rules, "cloudy")).toBe(9900);
    expect(getSeasonCategoryDemandBps(rules, "autumn", "category_snacks")).toBe(10300);
  });

  it("倍率合成：固定顺序（事件→天气→季节）逐次四舍五入，夹到 0..100_000_000", () => {
    expect(combineWeatherBusinessBps(10000, 10000, 10000)).toBe(10000);
    expect(combineWeatherBusinessBps(13000, 12500, 11000)).toBe(17875); // 13000*1.25=16250; *1.10=17875
    expect(combineWeatherBusinessBps(15000, 7500)).toBe(11250); // 事件1.5x × 暴雨0.75x
    expect(combineWeatherBusinessBps(10400, 10400)).toBe(10816);
    // 逐步 Math.round；不是先精确相乘后一次舍入。
    expect(combineWeatherBusinessBps(10001, 10001)).toBe(10002); // 10002.0001 → 10002
    expect(combineWeatherBusinessBps(9999, 9999)).toBe(9998); // 9998.0001 → 9998
    expect(combineWeatherBusinessBps(9999, 9999, 9999)).toBe(9997); // 9999 → 9998 → 9997.0002 → 9997
    // 饱和/非法值
    expect(combineWeatherBusinessBps(100_000_000, 50000)).toBe(100_000_000);
    expect(combineWeatherBusinessBps(15000, 0)).toBe(0);
    expect(combineWeatherBusinessBps(15000, -1)).toBe(0);
    expect(combineWeatherBusinessBps(15000, Number.NaN)).toBe(0);
    expect(combineWeatherBusinessBps(10000)).toBe(10000);
    expect(combineWeatherBusinessBps()).toBe(10000);
  });

  it("校验结果是深拷贝；修改入参/输出互不影响", () => {
    const input = rawRules();
    const before = JSON.stringify(input);
    const validated = validateWeatherBusinessRules(input, context);
    expect(JSON.stringify(input)).toBe(before);
    (input.weather.high_heat.categoryDemandMultiplierBps as Record<string, number>).category_drinks = 99999;
    expect(validated.weather.high_heat.categoryDemandMultiplierBps["category_drinks"]).toBe(12500);
  });

  it("拒绝根/版本/未知字段/未知天气/未知季节", () => {
    expectBusinessError(() => validateWeatherBusinessRules(null, context), "WEATHER_BUSINESS_ROOT_INVALID", /^\$$/);
    expectBusinessError(() => validateWeatherBusinessRules([], context), "WEATHER_BUSINESS_ROOT_INVALID");
    const extra = rawRules();
    extra.extra = 1;
    expectBusinessError(() => validateWeatherBusinessRules(extra, context), "WEATHER_BUSINESS_UNKNOWN_FIELD", /\$\.extra/);
    const missing = rawRules();
    delete missing.seasons;
    expectBusinessError(() => validateWeatherBusinessRules(missing, context), "WEATHER_BUSINESS_FIELD_INVALID", /\$\.seasons/);
    expectBusinessError(() => validateWeatherBusinessRules({ ...rawRules(), schemaVersion: 2 }, context), "WEATHER_BUSINESS_VERSION_UNSUPPORTED", /\$\.schemaVersion/);
    expectBusinessError(() => validateWeatherBusinessRules({ ...rawRules(), rulesVersion: "v1" }, context), "WEATHER_BUSINESS_FIELD_INVALID", /\$\.rulesVersion/);

    const missingKind = rawRules();
    delete missingKind.weather.snow;
    expectBusinessError(() => validateWeatherBusinessRules(missingKind, context), "WEATHER_BUSINESS_KIND_INVALID", /\$\.weather\.snow/);
    const extraKind = rawRules();
    extraKind.weather.tornado = { spawnProbabilityMultiplierBps: 10000, categoryDemandMultiplierBps: {} };
    expectBusinessError(() => validateWeatherBusinessRules(extraKind, context), "WEATHER_BUSINESS_KIND_INVALID", /\$\.weather\.tornado/);
    const missingSeason = rawRules();
    delete missingSeason.seasons.winter;
    expectBusinessError(() => validateWeatherBusinessRules(missingSeason, context), "WEATHER_BUSINESS_SEASON_INVALID", /\$\.seasons\.winter/);
    const extraSeason = rawRules();
    extraSeason.seasons.monsoon = { categoryDemandMultiplierBps: {} };
    expectBusinessError(() => validateWeatherBusinessRules(extraSeason, context), "WEATHER_BUSINESS_SEASON_INVALID", /\$\.seasons\.monsoon/);
  });

  it("只允许白名单字段与已注册类别：未知字段/未知类别/额外季节字段/权重字段都拒绝", () => {
    const unknownCategory = rawRules();
    unknownCategory.weather.high_heat.categoryDemandMultiplierBps.category_unknown = 12000;
    expectBusinessError(() => validateWeatherBusinessRules(unknownCategory, context), "WEATHER_BUSINESS_CATEGORY_UNKNOWN", /category_unknown/);
    const unknownSeasonCategory = rawRules();
    unknownSeasonCategory.seasons.summer.categoryDemandMultiplierBps.item_bottled_water = 11000;
    expectBusinessError(() => validateWeatherBusinessRules(unknownSeasonCategory, context), "WEATHER_BUSINESS_CATEGORY_UNKNOWN", /item_bottled_water/);
    const badCategoryKey = rawRules();
    badCategoryKey.weather.sunny.categoryDemandMultiplierBps["Bad Category"] = 10400;
    expectBusinessError(() => validateWeatherBusinessRules(badCategoryKey, context), "WEATHER_BUSINESS_FIELD_INVALID", /Bad Category/);

    const extraKindField = rawRules();
    extraKindField.weather.sunny.label = "晴";
    expectBusinessError(() => validateWeatherBusinessRules(extraKindField, context), "WEATHER_BUSINESS_KIND_INVALID", /\$\.weather\.sunny\.label/);
    const missingSpawn = rawRules();
    delete missingSpawn.weather.sunny.spawnProbabilityMultiplierBps;
    expectBusinessError(() => validateWeatherBusinessRules(missingSpawn, context), "WEATHER_BUSINESS_KIND_INVALID", /spawnProbabilityMultiplierBps/);
    const extraSeasonField = rawRules();
    extraSeasonField.seasons.summer.spawnProbabilityMultiplierBps = 10000;
    expectBusinessError(() => validateWeatherBusinessRules(extraSeasonField, context), "WEATHER_BUSINESS_SEASON_INVALID", /spawnProbabilityMultiplierBps/);
    const weightsField = rawRules();
    weightsField.seasons.summer.weights = { sunny: 1 };
    expectBusinessError(() => validateWeatherBusinessRules(weightsField, context), "WEATHER_BUSINESS_SEASON_INVALID", /weights/);
    const notObjectMap = rawRules();
    notObjectMap.weather.sunny.categoryDemandMultiplierBps = [];
    expectBusinessError(() => validateWeatherBusinessRules(notObjectMap, context), "WEATHER_BUSINESS_FIELD_INVALID", /categoryDemandMultiplierBps/);
  });

  it("bps 必须是 100..50000 的整数（拒绝 0/负数/越界/小数/字符串/NaN）", () => {
    for (const bad of [0, 99, 50001, 10000.5, -100, "10000", null, Number.NaN]) {
      const weather = rawRules();
      weather.weather.sunny.spawnProbabilityMultiplierBps = bad;
      expectBusinessError(() => validateWeatherBusinessRules(weather, context), "WEATHER_BUSINESS_BPS_INVALID", /spawnProbabilityMultiplierBps/);
      const season = rawRules();
      season.seasons.summer.categoryDemandMultiplierBps.category_drinks = bad;
      expectBusinessError(() => validateWeatherBusinessRules(season, context), "WEATHER_BUSINESS_BPS_INVALID", /category_drinks/);
    }
    // 边界 100 / 50000 合法
    const edges = rawRules();
    edges.weather.sunny.spawnProbabilityMultiplierBps = 100;
    edges.weather.sunny.categoryDemandMultiplierBps.category_drinks = 50000;
    expect(validateWeatherBusinessRules(edges, context).weather.sunny.spawnProbabilityMultiplierBps).toBe(100);
  });

  it("类别白名单来自当前配置：缺少配置类别时内置默认规则会明确 fail-fast（不静默跳过该类别）", () => {
    expect(() => resolveWeatherBusinessRules(undefined, { categoryIds: CATEGORY_IDS.filter((id) => id !== "category_drinks") })).toThrow(WeatherBusinessRulesValidationError);
    expect(() => validateWeatherBusinessRules(rawRules(), { categoryIds: [] })).toThrow(/WEATHER_BUSINESS_CATEGORY_UNKNOWN/);
    // 生产配置类别全部存在时通过
    expect(CATEGORY_IDS).toEqual(expect.arrayContaining(["category_drinks", "category_food", "category_snacks"]));
  });

  it("错误对象带稳定 code/path/detail；规则版本仅用于追溯", () => {
    try {
      validateWeatherBusinessRules({ ...rawRules(), schemaVersion: 9 }, context);
      expect.unreachable("should throw");
    } catch (error: unknown) {
      expect(error).toBeInstanceOf(WeatherBusinessRulesValidationError);
      const rulesError = error as WeatherBusinessRulesValidationError;
      expect(rulesError.code).toBe("WEATHER_BUSINESS_VERSION_UNSUPPORTED");
      expect(rulesError.path).toBe("$.schemaVersion");
      expect(rulesError.message).toContain("WEATHER_BUSINESS_VERSION_UNSUPPORTED");
    }
    expect(validateWeatherBusinessRules({ ...rawRules(), rulesVersion: "1.2.3" }, context).rulesVersion).toBe("1.2.3");
  });
});

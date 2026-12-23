/**
 * TASK-010C — 内置默认天气/季节经营规则（与 assets/resources/weather/weather_business_rules.json 逐字段一致）。
 *
 * 资源优先 + 内置镜像回退（同 weather_rules / 事件包）。所有数值是 TUNING（非平衡承诺）：
 * - 高温 → 冷饮需求 ↑（weather.high_heat.categoryDemandMultiplierBps.category_drinks）
 * - 小雨 → 客流轻微 ↓；暴雨 → 客流明显 ↓（且比小雨更强）
 * - 降雪 → 客流 ↓，热食 ↑、冷饮 ↓
 * - 夏季 → 冷饮 ↑；冬季 → 热食 ↑
 * 未列出的类别/来源为中性 10000；活动事件倍率由 EventAwareCustomerDemandPolicy 另行提供，两者合成规则见
 * WeatherSeasonCustomerDemandPolicy（事件→天气→季节各乘一次，不重复）。
 */
import {
  validateWeatherBusinessRules,
  type WeatherBusinessRules,
  type WeatherBusinessRulesContext,
} from "../../domain/weather/WeatherBusinessRules";

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === "object") {
    for (const key of Object.keys(value as Record<string, unknown>)) {
      deepFreeze((value as Record<string, unknown>)[key]);
    }
    Object.freeze(value);
  }
  return value;
}

export const DEFAULT_WEATHER_BUSINESS_RULES: WeatherBusinessRules = deepFreeze<WeatherBusinessRules>({
  schemaVersion: 1,
  rulesVersion: "1.0.0",
  weather: {
    // 晴：外出略多，冷饮略强。
    sunny: { spawnProbabilityMultiplierBps: 10400, categoryDemandMultiplierBps: { category_drinks: 10400 } },
    // 多云：客流略降，类别中性。
    cloudy: { spawnProbabilityMultiplierBps: 9900, categoryDemandMultiplierBps: {} },
    // 小雨：客流轻微下降（约 -7%），类别中性。
    light_rain: { spawnProbabilityMultiplierBps: 9300, categoryDemandMultiplierBps: {} },
    // 暴雨：客流明显下降（约 -25%，强于小雨），热食略升。
    heavy_rain: { spawnProbabilityMultiplierBps: 7500, categoryDemandMultiplierBps: { category_food: 10300 } },
    // 高温：客流略降，冷饮需求明显上升。
    high_heat: { spawnProbabilityMultiplierBps: 9700, categoryDemandMultiplierBps: { category_drinks: 12500 } },
    // 降雪：客流下降，热食上升、冷饮下降。
    snow: { spawnProbabilityMultiplierBps: 8000, categoryDemandMultiplierBps: { category_food: 12000, category_drinks: 9000 } },
  },
  seasons: {
    spring: { categoryDemandMultiplierBps: {} },
    summer: { categoryDemandMultiplierBps: { category_drinks: 11000 } },
    autumn: { categoryDemandMultiplierBps: { category_snacks: 10300 } },
    winter: { categoryDemandMultiplierBps: { category_food: 11200 } },
  },
});

export function cloneDefaultWeatherBusinessRules(): WeatherBusinessRules {
  return JSON.parse(JSON.stringify(DEFAULT_WEATHER_BUSINESS_RULES)) as WeatherBusinessRules;
}

/**
 * 解析生效天气经营规则：显式提供 raw 时严格校验（非法直接抛错）；未提供（资源加载失败/未注入）
 * 时用内置默认镜像，并同样经 validateWeatherBusinessRules 严格校验（类别必须存在于当前配置）。
 */
export function resolveWeatherBusinessRules(raw: unknown | undefined, context: WeatherBusinessRulesContext): WeatherBusinessRules {
  return validateWeatherBusinessRules(raw === undefined ? cloneDefaultWeatherBusinessRules() : raw, context);
}

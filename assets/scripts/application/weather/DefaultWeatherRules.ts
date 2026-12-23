/**
 * TASK-010A — 内置默认天气规则（与 assets/resources/weather/weather_rules.json 逐字段一致）。
 *
 * 启动时 GameBootstrap 优先读取资源 JSON；资源缺失/加载失败时回退到本镜像，与事件包
 * 的“资源优先 + 内置默认”模式一致。测试读取真实资源并与本对象比较，防止两处漂移。
 * 这些数值是 TUNING（非平衡承诺）：各季权重合计 100（仅便于阅读，校验只要求正整数权重和 > 0）。
 */
import { validateWeatherRules } from "../../domain/weather/WeatherRulesValidator";
import type { WeatherRules } from "../../domain/weather/WeatherTypes";

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === "object") {
    for (const key of Object.keys(value as Record<string, unknown>)) {
      deepFreeze((value as Record<string, unknown>)[key]);
    }
    Object.freeze(value);
  }
  return value;
}

export const DEFAULT_WEATHER_RULES: WeatherRules = deepFreeze<WeatherRules>({
  schemaVersion: 1,
  rulesVersion: "1.0.0",
  rng: {
    algorithm: "xorshift32-v1",
    defaultSeed: 20261224,
  },
  forecast: {
    horizonMinutes: 2880,
    maxEntries: 64,
  },
  kinds: {
    sunny: { label: "晴", minDurationMinutes: 240, maxDurationMinutes: 540 },
    cloudy: { label: "多云", minDurationMinutes: 180, maxDurationMinutes: 480 },
    light_rain: { label: "小雨", minDurationMinutes: 120, maxDurationMinutes: 300 },
    heavy_rain: { label: "暴雨", minDurationMinutes: 60, maxDurationMinutes: 180 },
    high_heat: { label: "高温", minDurationMinutes: 300, maxDurationMinutes: 600 },
    snow: { label: "降雪", minDurationMinutes: 180, maxDurationMinutes: 480 },
  },
  seasons: {
    // 春：温和多晴、有雨、无高温/雪（两季过渡）。
    spring: { weights: { sunny: 40, cloudy: 28, light_rain: 22, heavy_rain: 10, high_heat: 0, snow: 0 } },
    // 夏：晴热为主，暴雨与高温概率最高。
    summer: { weights: { sunny: 30, cloudy: 16, light_rain: 20, heavy_rain: 16, high_heat: 18, snow: 0 } },
    // 秋：晴朗干燥，偶有“秋老虎”高温与秋雨。
    autumn: { weights: { sunny: 38, cloudy: 26, light_rain: 18, heavy_rain: 10, high_heat: 8, snow: 0 } },
    // 冬：多云与降雪为主，降雪只在冬季出现。
    winter: { weights: { sunny: 28, cloudy: 30, light_rain: 8, heavy_rain: 4, high_heat: 0, snow: 30 } },
  },
});

/** 每次返回全新的内置默认规则副本（不暴露冻结对象给调用方修改）。 */
export function cloneDefaultWeatherRules(): WeatherRules {
  return JSON.parse(JSON.stringify(DEFAULT_WEATHER_RULES)) as WeatherRules;
}

/**
 * 解析生效天气规则：显式提供 raw 时严格校验（非法直接抛错，不回退）；
 * 未提供（资源加载失败/未注入）时使用内置默认镜像并再次通过同一严格校验。
 */
export function resolveWeatherRules(raw?: unknown): WeatherRules {
  return validateWeatherRules(raw === undefined ? cloneDefaultWeatherRules() : raw);
}

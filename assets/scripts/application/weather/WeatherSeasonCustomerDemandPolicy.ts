/**
 * TASK-010C — 天气/季节经营联动的唯一策略组合（纯 TS，不读墙钟/不写状态）。
 *
 * 包装既有的 EventAwareCustomerDemandPolicy（活动事件倍率），把当前天气与季节的 TUNING
 * 通过 CustomerDemandPolicy 的既有钩子接入真实 CustomerStoreSimulation。天气/季节效果
 * 只在这里与 weather_business_rules.json 中实现；顾客/商品/收银/天气代码不重复硬编码。
 *
 * 合成公式（bps；10000 = 1.0x；每步 Math.round 后夹到 0..100_000_000）：
 *   categoryDemandMultiplierBps(shopId, cat)
 *     = eventCatBps(shopId, cat) × weatherCatBps(currentWeather.kind, cat) × seasonCatBps(currentSeason, cat)
 *   spawnProbabilityMultiplierBps(shopId)
 *     = eventSpawnBps(shopId) × weatherSpawnBps(currentWeather.kind)
 *   archetypeSpawnWeightMultiplierBps(shopId, archetype)
 *     = eventArchetypeBps(shopId, archetype)            （本版天气/季节不影响原型权重）
 *   assess(shopId, offer).demandMultiplierBps
 *     = eventItemDemandBps(offer.itemId)                  （天气/季节不重复叠加类别倍率）
 *   assess(shopId, offer).priceAcceptanceMultiplierBps
 *     = eventCategoryPriceAcceptanceBps(offer.categoryId) （天气/季节不改变价格接受度）
 * 每个来源只进入一次；活动事件默认中性 10000，天气/季节对未配置类别默认 10000。
 * 当前天气 = WeatherRuntime.getCurrentWeather().kind（包含合法 weather_override 影响，唯一权威）；
 * 当前季节 = 既有 GameCalendar 的 28 日/季解析（由 session 当前绝对分钟推导，不另存季节）。
 */
import type {
  CustomerDemandAssessment,
  CustomerDemandPolicy,
  ShelfOffer,
} from "../../domain/customer/CustomerSimulation";
import {
  combineWeatherBusinessBps,
  getSeasonCategoryDemandBps,
  getWeatherCategoryDemandBps,
  getWeatherSpawnProbabilityBps,
  WEATHER_BUSINESS_BPS_BASE,
  type WeatherBusinessRules,
} from "../../domain/weather/WeatherBusinessRules";
import type { WeatherSeasonResolver } from "../../domain/weather/WeatherSeason";
import type { WeatherRuntime } from "./WeatherRuntime";

export interface WeatherSeasonCustomerDemandPolicyOptions {
  /** 既有事件适配器（生产注入 EventAwareCustomerDemandPolicy）；缺省钩子按中性 10000 处理。 */
  readonly events: CustomerDemandPolicy;
  /** 唯一天气权威查询（生产注入 WeatherRuntime；只调用 getCurrentWeather）。 */
  readonly weather: Pick<WeatherRuntime, "getCurrentWeather">;
  /** 既有 GameCalendar 的只读季节解析器（由 config.balance.calendar 生成）。 */
  readonly seasonAt: WeatherSeasonResolver;
  /** 当前绝对游戏分钟（来自统一 GameSession 时钟；与 weather.lastProcessedMinute 同步推进时一致）。 */
  readonly getAbsMinute: () => number;
  readonly rules: WeatherBusinessRules;
}

export class WeatherSeasonCustomerDemandPolicy implements CustomerDemandPolicy {
  private readonly events: CustomerDemandPolicy;
  private readonly weather: Pick<WeatherRuntime, "getCurrentWeather">;
  private readonly seasonAt: WeatherSeasonResolver;
  private readonly getAbsMinute: () => number;
  private readonly rules: WeatherBusinessRules;

  public constructor(options: WeatherSeasonCustomerDemandPolicyOptions) {
    this.events = options.events;
    this.weather = options.weather;
    this.seasonAt = options.seasonAt;
    this.getAbsMinute = options.getAbsMinute;
    this.rules = options.rules;
  }

  public getRules(): WeatherBusinessRules {
    return this.rules;
  }

  /** 仅事件层：天气/季节的类别倍率只走 categoryDemandMultiplierBps，绝不在 assess 里重复乘一次。 */
  public assess(shopId: string, offer: ShelfOffer): CustomerDemandAssessment {
    return this.events.assess(shopId, offer);
  }

  public categoryDemandMultiplierBps(shopId: string, categoryId: string): number {
    const eventBps = this.events.categoryDemandMultiplierBps?.(shopId, categoryId) ?? WEATHER_BUSINESS_BPS_BASE;
    const kind = this.weather.getCurrentWeather().kind;
    const seasonId = this.seasonAt(this.getAbsMinute());
    return combineWeatherBusinessBps(
      eventBps,
      getWeatherCategoryDemandBps(this.rules, kind, categoryId),
      getSeasonCategoryDemandBps(this.rules, seasonId, categoryId),
    );
  }

  public spawnProbabilityMultiplierBps(shopId: string): number {
    const eventBps = this.events.spawnProbabilityMultiplierBps?.(shopId) ?? WEATHER_BUSINESS_BPS_BASE;
    const kind = this.weather.getCurrentWeather().kind;
    return combineWeatherBusinessBps(eventBps, getWeatherSpawnProbabilityBps(this.rules, kind));
  }

  public archetypeSpawnWeightMultiplierBps(shopId: string, archetypeId: string): number {
    return this.events.archetypeSpawnWeightMultiplierBps?.(shopId, archetypeId) ?? WEATHER_BUSINESS_BPS_BASE;
  }
}

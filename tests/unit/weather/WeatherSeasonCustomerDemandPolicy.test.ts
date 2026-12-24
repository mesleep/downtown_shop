import { describe, expect, it } from "vitest";
import { cloneDefaultWeatherBusinessRules } from "../../../assets/scripts/application/weather/DefaultWeatherBusinessRules";
import { cloneDefaultWeatherRules } from "../../../assets/scripts/application/weather/DefaultWeatherRules";
import { WeatherRuntime } from "../../../assets/scripts/application/weather/WeatherRuntime";
import { WeatherSeasonCustomerDemandPolicy } from "../../../assets/scripts/application/weather/WeatherSeasonCustomerDemandPolicy";
import { StoreLayoutDemandPolicy } from "../../../assets/scripts/application/layout/StoreLayoutDemandPolicy";
import { ShopEconomyCustomerGateway } from "../../../assets/scripts/application/customer/ShopEconomyCustomerGateway";
import { GameRuntime } from "../../../assets/scripts/bootstrap/GameRuntime";
import { CustomerStoreSimulation } from "../../../assets/scripts/domain/customer/CustomerStoreSimulation";
import type {
  CustomerDemandAssessment,
  CustomerDemandPolicy,
} from "../../../assets/scripts/domain/customer/CustomerSimulation";
import { XorShift32Random } from "../../../assets/scripts/domain/random/DeterministicRandom";
import { DEFAULT_CALENDAR_CONFIG } from "../../../assets/scripts/domain/time/GameCalendar";
import {
  combineWeatherBusinessBps,
  getSeasonCategoryDemandBps,
  getWeatherCategoryDemandBps,
  getWeatherSpawnProbabilityBps,
  type WeatherBusinessRules,
} from "../../../assets/scripts/domain/weather/WeatherBusinessRules";
import { createWeatherSeasonResolver } from "../../../assets/scripts/domain/weather/WeatherSeason";
import type { WeatherKind } from "../../../assets/scripts/domain/weather/WeatherTypes";
import { PRODUCTION_GAME_CONFIG } from "../../fixtures/config/ProductionConfigFixture";
import { createEconomy } from "../../fixtures/economy/EconomyFixture";

const businessRules = cloneDefaultWeatherBusinessRules();
const weatherRules = cloneDefaultWeatherRules();
const seasonAt = createWeatherSeasonResolver(DEFAULT_CALENDAR_CONFIG);
const START = 480;

function neutralEvents(): CustomerDemandPolicy {
  return { assess: (): CustomerDemandAssessment => ({ demandMultiplierBps: 10000, priceAcceptanceMultiplierBps: 10000 }) };
}

/** Real WeatherRuntime whose effective kind is forced to `kind` on [startMinute, startMinute+100). */
function weatherForKind(kind: WeatherKind, startMinute = START): WeatherRuntime {
  const runtime = WeatherRuntime.createNew({ rules: weatherRules, seasonAt, startMinute, initialSeed: 12345 });
  runtime.applyInfluence({
    influenceId: "manual_policy_test_001",
    sourceId: "manual_policy",
    kind,
    startsAtMinute: startMinute,
    endsAtMinute: startMinute + 100,
    priority: 10,
  });
  return runtime;
}

function makePolicy(kind: WeatherKind, minute = START, events: CustomerDemandPolicy = neutralEvents(), rules: WeatherBusinessRules = businessRules): WeatherSeasonCustomerDemandPolicy {
  return new WeatherSeasonCustomerDemandPolicy({
    events,
    weather: weatherForKind(kind, minute),
    seasonAt,
    getAbsMinute: (): number => minute,
    rules,
  });
}

describe("TASK-010C WeatherSeasonCustomerDemandPolicy：天气/季节经营倍率", () => {
  it("六种天气在春季（中性事件）下的精确 bps：高温冷饮↑、小雨/暴雨/降雪客流↓、降雪热食↑冷饮↓", () => {
    const expected: Readonly<Record<WeatherKind, { spawn: number; drinks: number; food: number }>> = {
      sunny: { spawn: 10400, drinks: 10400, food: 10000 },
      cloudy: { spawn: 9900, drinks: 10000, food: 10000 },
      light_rain: { spawn: 9300, drinks: 10000, food: 10000 },
      heavy_rain: { spawn: 7500, drinks: 10000, food: 10300 },
      high_heat: { spawn: 9700, drinks: 12500, food: 10000 },
      snow: { spawn: 8000, drinks: 9000, food: 12000 },
    };
    for (const kind of Object.keys(expected) as WeatherKind[]) {
      const policy = makePolicy(kind);
      expect(policy.spawnProbabilityMultiplierBps("shop_main"), `${kind} spawn`).toBe(expected[kind].spawn);
      expect(policy.categoryDemandMultiplierBps("shop_main", "category_drinks"), `${kind} drinks`).toBe(expected[kind].drinks);
      expect(policy.categoryDemandMultiplierBps("shop_main", "category_food"), `${kind} food`).toBe(expected[kind].food);
      expect(policy.categoryDemandMultiplierBps("shop_main", "category_stationery"), `${kind} stationery`).toBe(10000);
    }
    // 客流顺序：暴雨 < 降雪 < 小雨 < 多云 < 高温 < 晴（暴雨明显强于小雨）。
    const spawn = (kind: WeatherKind): number => makePolicy(kind).spawnProbabilityMultiplierBps("shop_main");
    expect(spawn("heavy_rain")).toBeLessThan(spawn("light_rain"));
    expect(spawn("light_rain")).toBeLessThan(10000);
    expect(spawn("snow")).toBeLessThan(10000);
    expect(spawn("heavy_rain")).toBeLessThan(spawn("snow"));
  });

  it("季节倍率按既有 28 日/季日历：夏冷饮↑、冬热食↑、秋零食略↑、春中性", () => {
    const summerStart = 28 * 1440;
    const autumnStart = 56 * 1440;
    const winterStart = 84 * 1440;
    const spring = makePolicy("cloudy", START);
    expect(spring.categoryDemandMultiplierBps("shop_main", "category_drinks")).toBe(10000);
    expect(spring.categoryDemandMultiplierBps("shop_main", "category_food")).toBe(10000);
    const summer = makePolicy("cloudy", summerStart);
    expect(summer.categoryDemandMultiplierBps("shop_main", "category_drinks")).toBe(11000);
    expect(summer.categoryDemandMultiplierBps("shop_main", "category_food")).toBe(10000);
    const autumn = makePolicy("cloudy", autumnStart);
    expect(autumn.categoryDemandMultiplierBps("shop_main", "category_snacks")).toBe(10300);
    expect(autumn.categoryDemandMultiplierBps("shop_main", "category_drinks")).toBe(10000);
    const winter = makePolicy("cloudy", winterStart);
    expect(winter.categoryDemandMultiplierBps("shop_main", "category_food")).toBe(11200);
    expect(winter.categoryDemandMultiplierBps("shop_main", "category_drinks")).toBe(10000);
  });

  it("与活动事件复合：事件→天气→季节各一次相乘；assess/价格接受/原型权重不重复叠加类别倍率", () => {
    const events: CustomerDemandPolicy = {
      assess: (): CustomerDemandAssessment => ({ demandMultiplierBps: 12500, priceAcceptanceMultiplierBps: 11000 }),
      categoryDemandMultiplierBps: (_shopId, categoryId): number => categoryId === "category_drinks" ? 13000 : 10000,
      spawnProbabilityMultiplierBps: (): number => 15000,
      archetypeSpawnWeightMultiplierBps: (_shopId, archetypeId): number => archetypeId === "customer_student" ? 12000 : 10000,
    };
    // 夏季开始 + 高温：冷饮 = 事件13000 × 高温12500 × 夏季11000 = 17875
    const policy = makePolicy("high_heat", 28 * 1440, events);
    expect(policy.categoryDemandMultiplierBps("shop_main", "category_drinks")).toBe(17875);
    expect(policy.categoryDemandMultiplierBps("shop_main", "category_drinks")).toBe(combineWeatherBusinessBps(13000, 12500, 11000));
    // 热食：事件中性 × 高温中性 × 夏季中性 = 10000
    expect(policy.categoryDemandMultiplierBps("shop_main", "category_food")).toBe(10000);
    // 客流 = 事件15000 × 高温9700 = 14550
    expect(policy.spawnProbabilityMultiplierBps("shop_main")).toBe(14550);
    expect(policy.spawnProbabilityMultiplierBps("shop_main")).toBe(combineWeatherBusinessBps(15000, 9700));
    // 原型权重仅事件层
    expect(policy.archetypeSpawnWeightMultiplierBps("shop_main", "customer_student")).toBe(12000);
    expect(policy.archetypeSpawnWeightMultiplierBps("shop_main", "customer_resident")).toBe(10000);
    // assess 只返回事件层结果：类别倍率 17875 不会被再次乘进 item demand / price acceptance。
    const offer = { itemId: "item_bottled_water", categoryId: "category_drinks" } as never;
    const assessment = policy.assess("shop_main", offer);
    expect(assessment).toEqual({ demandMultiplierBps: 12500, priceAcceptanceMultiplierBps: 11000 });
    expect(assessment.demandMultiplierBps).not.toBe(17875);
  });

  it("未配置事件钩子/类别时保持中性：assess、原型、类别均为 10000", () => {
    const policy = makePolicy("cloudy");
    expect(policy.assess("shop_main", { itemId: "item_bottled_water", categoryId: "category_drinks" } as never)).toEqual({ demandMultiplierBps: 10000, priceAcceptanceMultiplierBps: 10000 });
    expect(policy.archetypeSpawnWeightMultiplierBps("shop_main", "customer_student")).toBe(10000);
    expect(policy.categoryDemandMultiplierBps("shop_main", "category_drinks")).toBe(10000);
    expect(policy.spawnProbabilityMultiplierBps("shop_main")).toBe(9900);
    expect(policy.getRules()).toBe(businessRules);
  });

  it("动态读取唯一权威天气：影响到期后按自然天气变化，不缓存旧 kind", () => {
    const weather = WeatherRuntime.createNew({ rules: weatherRules, seasonAt, startMinute: START, initialSeed: 12345 });
    let minute = START;
    const policy = new WeatherSeasonCustomerDemandPolicy({
      events: neutralEvents(), weather, seasonAt, getAbsMinute: (): number => minute, rules: businessRules,
    });
    weather.applyInfluence({
      influenceId: "manual_policy_dynamic_001", sourceId: "manual_policy", kind: "high_heat",
      startsAtMinute: START, endsAtMinute: START + 20, priority: 50,
    });
    expect(policy.categoryDemandMultiplierBps("shop_main", "category_drinks")).toBe(12500);
    expect(policy.spawnProbabilityMultiplierBps("shop_main")).toBe(9700);
    // 到期：weather.advanceTo 移除影响并恢复自然 kind；策略即时读取新 kind。
    weather.advanceTo(START + 20);
    minute = START + 20;
    const naturalKind = weather.getCurrentWeather().kind;
    expect(naturalKind).not.toBe("high_heat");
    expect(policy.categoryDemandMultiplierBps("shop_main", "category_drinks")).toBe(getWeatherCategoryDemandBps(businessRules, naturalKind, "category_drinks"));
    expect(policy.spawnProbabilityMultiplierBps("shop_main")).toBe(getWeatherSpawnProbabilityBps(businessRules, naturalKind));
  });

  it("当前季节随统一时钟/既有日历变化（跨春→夏→秋→冬），不另存季节状态", () => {
    let now = START;
    const weather = weatherForKind("cloudy", START); // 天气固定多云，仅观察季节项
    const policy = new WeatherSeasonCustomerDemandPolicy({
      events: neutralEvents(), weather, seasonAt, getAbsMinute: (): number => now, rules: businessRules,
    });
    expect(policy.categoryDemandMultiplierBps("shop_main", "category_drinks")).toBe(10000); // 春
    now = 28 * 1440;
    expect(policy.categoryDemandMultiplierBps("shop_main", "category_drinks")).toBe(11000); // 夏
    expect(policy.categoryDemandMultiplierBps("shop_main", "category_food")).toBe(10000);
    now = 56 * 1440;
    expect(policy.categoryDemandMultiplierBps("shop_main", "category_snacks")).toBe(10300); // 秋
    now = 84 * 1440;
    expect(policy.categoryDemandMultiplierBps("shop_main", "category_food")).toBe(11200); // 冬
    expect(policy.categoryDemandMultiplierBps("shop_main", "category_drinks")).toBe(10000);
    now = 112 * 1440;
    expect(policy.categoryDemandMultiplierBps("shop_main", "category_drinks")).toBe(10000); // 次年春
    // 直接与 helper 对齐
    expect(policy.categoryDemandMultiplierBps("shop_main", "category_drinks")).toBe(
      combineWeatherBusinessBps(10000, getWeatherCategoryDemandBps(businessRules, "cloudy", "category_drinks"), getSeasonCategoryDemandBps(businessRules, "spring", "category_drinks")),
    );
  });
});

describe("TASK-010C 真实 CustomerStoreSimulation 路径：天气倍率影响顾客生成", () => {
  function simulateArrivals(kind: WeatherKind, seed: number, minutes = 900): number {
    const config = PRODUCTION_GAME_CONFIG;
    const shop = config.getPrimaryShop();
    const economy = createEconomy(config);
    let currentMinute = START;
    const policy = new WeatherSeasonCustomerDemandPolicy({
      events: neutralEvents(),
      weather: weatherForKind(kind, START),
      seasonAt,
      getAbsMinute: (): number => currentMinute,
      rules: businessRules,
    });
    const sim = new CustomerStoreSimulation({
      shopId: shop.id,
      archetypes: config.getCustomerArchetypes().slice(0, 3),
      route: config.getCustomerRoute(shop.id),
      checkoutCapacity: 3,
      // 2000 bps ≈ 20%/分钟：未打满活跃上限，生成概率倍率差异可被真实路径观察到。
      spawnRules: { checkIntervalMinutes: 1, spawnProbabilityBps: 2000, maxActiveCustomers: 6, visitStartMinuteOfDay: 0, visitEndMinuteOfDay: 1439, maxSpawnPerCheck: 1 },
      knownCategoryIds: config.getCategories().map((category) => category.id),
      knownItemIds: config.getItems().map((item) => item.id),
      knownContainerIds: shop.shelfContainerIds,
    }, XorShift32Random.fromSeed(seed), { getShelfOffers: () => [] }, new ShopEconomyCustomerGateway(economy), START, policy);
    for (let minute = START + 1; minute <= START + minutes; minute += 1) {
      currentMinute = minute;
      sim.advanceTo(minute);
    }
    return sim.getOperatingStatistics().arrivals;
  }

  it("暴雨/小雨/晴的真实生成次数按 TUNING 排序（固定种子，确定性）；暴雨明显少于晴", () => {
    for (const seed of [7, 19, 20261224]) {
      const sunny = simulateArrivals("sunny", seed);
      const light = simulateArrivals("light_rain", seed);
      const heavy = simulateArrivals("heavy_rain", seed);
      expect(sunny, `seed ${seed}`).toBeGreaterThan(light);
      expect(light, `seed ${seed}`).toBeGreaterThan(heavy);
      expect(heavy, `seed ${seed}`).toBeLessThan(sunny * 0.9);
      expect(heavy).toBeGreaterThan(0);
    }
    // 确定性：同种子重复模拟结果相同。
    expect(simulateArrivals("heavy_rain", 7)).toBe(simulateArrivals("heavy_rain", 7));
  });
});

describe("TASK-010C GameRuntime 真实接线：唯一天气/季节策略组合", () => {
  it("GameRuntime 的 CustomerStoreSimulation 注入 WeatherSeasonCustomerDemandPolicy，读取真实天气与季节", () => {
    const runtime = GameRuntime.createNewFromConfig(PRODUCTION_GAME_CONFIG);
    // TASK-011D/012E：GameRuntime 在天气/季节策略外层组合 StoreLayoutDemandPolicy（店内购买权重/店外吸引力）。
    const wired = runtime.customerSimulation as unknown as { policy: StoreLayoutDemandPolicy };
    expect(wired.policy).toBeInstanceOf(StoreLayoutDemandPolicy);
    const weatherPolicy = wired.policy.getBasePolicy();
    expect(weatherPolicy).toBeInstanceOf(WeatherSeasonCustomerDemandPolicy);
    expect((weatherPolicy as WeatherSeasonCustomerDemandPolicy).getRules()).toEqual(runtime.weatherBusinessRules);
    expect(runtime.weatherBusinessRules).toEqual(businessRules);
    // 默认外部布局吸引力 +13%（1300 bps）：spawn = 天气/季节/事件基础 ×(10000+1300)/10000。
    expect(runtime.storeLayoutEffects.resolveExterior().attractionBonusBps).toBe(1300);
    const withLayoutAttraction = (baseBps: number): number => Math.round((baseBps * (10000 + runtime.storeLayoutEffects.resolveExterior().attractionBonusBps)) / 10000);

    const kind = runtime.getCurrentWeather().kind;
    const weatherBps = getWeatherCategoryDemandBps(businessRules, kind, "category_drinks");
    // 480 分钟是春季：季节冷饮中性；店内暂未摆装饰 → 类别需求/购买权重不变。
    expect(wired.policy.categoryDemandMultiplierBps("shop_main", "category_drinks")).toBe(combineWeatherBusinessBps(10000, weatherBps, 10000));
    expect((weatherPolicy as WeatherSeasonCustomerDemandPolicy).spawnProbabilityMultiplierBps("shop_main")).toBe(getWeatherSpawnProbabilityBps(businessRules, kind));
    expect(wired.policy.spawnProbabilityMultiplierBps("shop_main")).toBe(withLayoutAttraction(getWeatherSpawnProbabilityBps(businessRules, kind)));

    // 注入合法天气影响后（事件天气同样走这条权威路径），策略即时反映新天气。
    runtime.weather.applyInfluence({
      influenceId: "manual_runtime_policy_001", sourceId: "manual_policy", kind: "heavy_rain",
      startsAtMinute: 480, endsAtMinute: 500, priority: 10,
    });
    expect(wired.policy.spawnProbabilityMultiplierBps("shop_main")).toBe(withLayoutAttraction(7500));
    expect(wired.policy.categoryDemandMultiplierBps("shop_main", "category_food")).toBe(10300);
    expect(wired.policy.categoryDemandMultiplierBps("shop_main", "category_drinks")).toBe(10000);
    expect(runtime.getCurrentWeather().kind).toBe("heavy_rain");
  });
});

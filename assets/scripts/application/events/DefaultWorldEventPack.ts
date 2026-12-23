import type { GameConfigRegistry } from "../../domain/config/ConfigRegistry";
import type { WorldEventPack } from "../../domain/events/WorldEventTypes";
import { createWorldEventValidationContext, type WorldEventValidationContext } from "../../domain/events/WorldEventValidator";

/**
 * TASK-009B/C 内置示例内容包（与 assets/resources/events/world_events.json 及 Event Studio 示例保持一致）。
 *
 * 三个例子覆盖：类别需求、商店客流、按顾客原型的生成权重 + 多效果同时恢复。
 * 触发日特意避开春季第 1-2 日，避免改变 V0.2 存档/经济基线回归的既有首日流程；
 * 隔离测试/演示会推进到春季第 5 日、第 8 日与夏季第 1 日验证。
 */
export const DEFAULT_WORLD_EVENT_PACK: WorldEventPack = {
  schemaVersion: 1,
  packVersion: "1.0.0",
  events: [
    {
      schemaVersion: 1,
      eventId: "event_summer_heat_001",
      name: "持续高温",
      category: "weather",
      description: "连续高温让镇上居民更想喝冷饮，饮料类需求上升；三天后天气恢复。",
      priority: 60,
      durationMinutes: 4320,
      trigger: {
        type: "scheduled",
        season: "summer",
        dayRange: [1, 3],
        startMinuteOfDay: 480,
        conditions: [],
      },
      effects: [
        { type: "category_demand_multiplier", targetId: "category_drinks", value: 1.3 },
      ],
      tags: ["summer", "weather", "market"],
      cooldownDays: 7,
      visuals: { icon: "icon_event_heat", background: "event_summer_heat" },
    },
    {
      schemaVersion: 1,
      eventId: "event_spring_rain_001",
      name: "连续阴雨",
      category: "weather",
      description: "连着两天阴雨，街上行人变少，来店客流下降；雨停后客流恢复。",
      priority: 40,
      durationMinutes: 2880,
      trigger: {
        type: "scheduled",
        season: "spring",
        dayRange: [8, 10],
        startMinuteOfDay: 480,
        conditions: [],
      },
      effects: [
        { type: "shop_footfall_multiplier", targetId: "shop_main", value: 0.65 },
      ],
      tags: ["spring", "rain", "footfall"],
      cooldownDays: 3,
      visuals: { icon: "icon_event_rain", background: "event_spring_rain" },
    },
    {
      schemaVersion: 1,
      eventId: "event_school_sports_001",
      name: "学校运动会",
      category: "town",
      description: "学校开运动会，来店里逛的学生变多，饮料和零食都更受欢迎；运动会结束后恢复。",
      priority: 55,
      durationMinutes: 720,
      trigger: {
        type: "scheduled",
        season: "spring",
        dayRange: [5, 5],
        startMinuteOfDay: 480,
        conditions: [],
      },
      effects: [
        { type: "customer_spawn_multiplier", targetId: "shop_main", value: 1.5, archetypeId: "customer_student" },
        { type: "category_demand_multiplier", targetId: "category_drinks", value: 1.25 },
        { type: "category_demand_multiplier", targetId: "category_snacks", value: 1.15 },
      ],
      tags: ["spring", "school", "sports"],
      cooldownDays: 5,
      visuals: { icon: "icon_event_sports", background: "event_school_sports" },
    },
  ],
};

export function cloneDefaultWorldEventPack(): WorldEventPack {
  return JSON.parse(JSON.stringify(DEFAULT_WORLD_EVENT_PACK)) as WorldEventPack;
}

export function worldEventValidationContextFromConfig(config: GameConfigRegistry): WorldEventValidationContext {
  return createWorldEventValidationContext({
    categoryIds: config.getCategories().map((category) => category.id),
    itemIds: config.getItems().map((item) => item.id),
    shopIds: config.getShops().map((shop) => shop.id),
    supplierIds: config.getSuppliers().map((supplier) => supplier.id),
    archetypeIds: config.getCustomerArchetypes().map((archetype) => archetype.id),
    daysPerSeason: config.getBalance().calendar.daysPerSeason,
  });
}

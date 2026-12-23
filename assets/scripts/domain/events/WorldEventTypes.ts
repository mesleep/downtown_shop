/**
 * TASK-009A/B/C：世界事件内容契约（纯数据，JSON-only）。
 *
 * 事件内容包由独立 Event Studio 创建/导出，正式游戏只读取经过校验的 JSON；
 * 其中没有任何函数、脚本、eval、动态模块路径。效果类型是封闭白名单，由
 * WorldEventRuntime + 顾客/采购系统读取并执行。
 */
import type { WeatherKind } from "../weather/WeatherTypes";

export const WORLD_EVENT_SCHEMA_VERSION = 1 as const;
export const WORLD_EVENT_RUNTIME_SNAPSHOT_SCHEMA_VERSION = 1 as const;

export const WORLD_EVENT_CATEGORIES = [
  "market",
  "festival",
  "weather",
  "town",
  "npc",
  "shop",
  "random",
] as const;
export type WorldEventCategory = (typeof WORLD_EVENT_CATEGORIES)[number];

export const WORLD_EVENT_SEASONS = ["spring", "summer", "autumn", "winter"] as const;
export type WorldEventSeason = (typeof WORLD_EVENT_SEASONS)[number];

export const WORLD_EVENT_CONDITION_TYPES = [
  "min_completed_orders",
  "min_shop_level",
  "min_wallet_cents",
  "max_wallet_cents",
] as const;
export type WorldEventConditionType = (typeof WORLD_EVENT_CONDITION_TYPES)[number];

export interface WorldEventCondition {
  readonly type: WorldEventConditionType;
  readonly value: number;
}

export interface ScheduledWorldEventTrigger {
  readonly type: "scheduled";
  readonly season: WorldEventSeason;
  /** 季内第几天范围（1-based，闭区间）；事件在首日 startMinuteOfDay 触发。 */
  readonly dayRange: readonly [number, number];
  readonly startMinuteOfDay: number;
  readonly conditions: readonly WorldEventCondition[];
}

export interface RandomWorldEventTrigger {
  readonly type: "random";
  /** 每次检查触发概率（基点，1..10000）。使用统一 Session 确定性随机流。 */
  readonly chanceBps: number;
  readonly checkIntervalMinutes: number;
  readonly conditions: readonly WorldEventCondition[];
}

export type WorldEventTrigger = ScheduledWorldEventTrigger | RandomWorldEventTrigger;

export const WORLD_EVENT_EFFECT_TYPES = [
  "category_demand_multiplier",
  "item_demand_multiplier",
  "category_price_acceptance_multiplier",
  "customer_spawn_multiplier",
  "shop_footfall_multiplier",
  "supplier_availability",
  // TASK-010C：合法影响天气（唯一路径：投影为 WeatherInfluence → WeatherRuntime）。
  "weather_override",
] as const;
export type WorldEventEffectType = (typeof WORLD_EVENT_EFFECT_TYPES)[number];

export interface WorldEventEffect {
  readonly type: WorldEventEffectType;
  /** 分类/商品/门店/供应商 ID；语义由 type 决定。 */
  readonly targetId: string;
  /**
   * 倍率效果为 0.01..5 的小数；supplier_availability 为 0/1；
   * weather_override 为整数优先级 0..1_000_000（targetId = 天气 kind，无 archetypeId）。
   */
  readonly value: number;
  /** 仅 customer_spawn_multiplier 允许：只调整某顾客原型生成权重；缺省调整整体生成概率。 */
  readonly archetypeId?: string;
}

/**
 * TASK-010C：活动事件天气效果的只读投影（WorldEventRuntime.getActiveWeatherEffects）。
 * 字段与 EventWeatherInfluenceAdapter 的 EventWeatherEffect 结构一致；由适配器转成
 * WeatherInfluence（influenceId = weather_event:<eventInstanceId>:<effectIndex>）交给天气唯一权威。
 */
export interface WorldEventWeatherEffectProjection {
  readonly eventInstanceId: string;
  readonly effectIndex: number;
  readonly kind: WeatherKind;
  readonly startsAtMinute: number;
  readonly endsAtMinute: number;
  readonly priority: number;
}

export interface WorldEventVisuals {
  readonly icon?: string;
  readonly background?: string;
}

export interface WorldEventDefinition {
  readonly schemaVersion: typeof WORLD_EVENT_SCHEMA_VERSION;
  readonly eventId: string;
  readonly name: string;
  readonly category: WorldEventCategory;
  readonly description: string;
  readonly priority: number;
  readonly durationMinutes: number;
  readonly trigger: WorldEventTrigger;
  readonly effects: readonly WorldEventEffect[];
  readonly tags: readonly string[];
  readonly cooldownDays: number;
  readonly visuals?: WorldEventVisuals;
}

/** 独立内容包文件（assets/resources/events/world_events.json）也是这个形状。 */
export interface WorldEventPack {
  readonly schemaVersion: typeof WORLD_EVENT_SCHEMA_VERSION;
  readonly packVersion: string;
  readonly events: readonly WorldEventDefinition[];
}

/** 事件运行时的存档 section（嵌入统一 GameSaveSnapshot；不另存 RNG，统一 Session.random 是唯一随机源）。 */
export interface ActiveWorldEventSnapshot {
  readonly instanceId: string;
  readonly eventId: string;
  readonly startedAtMinute: number;
  readonly endsAtMinute: number;
  readonly triggerKey: string;
}

export interface WorldEventHistorySnapshot {
  readonly instanceId: string;
  readonly eventId: string;
  readonly startedAtMinute: number;
  readonly endsAtMinute: number;
  readonly endedAtMinute: number;
  readonly triggerKey: string;
  readonly outcome: "completed" | "expired";
}

export interface WorldEventCooldownSnapshot {
  readonly eventId: string;
  readonly untilMinute: number;
}

export interface WorldEventRuntimeSnapshot {
  readonly schemaVersion: typeof WORLD_EVENT_RUNTIME_SNAPSHOT_SCHEMA_VERSION;
  readonly lastProcessedMinute: number;
  /** 已开始事件实例的累计序号；instanceId = world_event_<pad(sequence)>。 */
  readonly eventSequence: number;
  readonly activeEvents: readonly ActiveWorldEventSnapshot[];
  /** 已触发过的 occurrence key（eventId::...），用于防止同一排期/随机检查重复触发。 */
  readonly firedOccurrences: readonly string[];
  readonly cooldowns: readonly WorldEventCooldownSnapshot[];
  /** 最近结束的历史，最多保留 100 条（旧→新）。 */
  readonly history: readonly WorldEventHistorySnapshot[];
}

export const WORLD_EVENT_MAX_HISTORY = 100;
export const WORLD_EVENT_MAX_FIRED_OCCURRENCES = 400;

export function createEmptyWorldEventRuntimeSnapshot(absMinute: number): WorldEventRuntimeSnapshot {
  return {
    schemaVersion: WORLD_EVENT_RUNTIME_SNAPSHOT_SCHEMA_VERSION,
    lastProcessedMinute: absMinute,
    eventSequence: 0,
    activeEvents: [],
    firedOccurrences: [],
    cooldowns: [],
    history: [],
  };
}

export const WORLD_EVENT_LABELS: Readonly<Record<WorldEventCategory, string>> = {
  market: "市场事件",
  festival: "节日事件",
  weather: "天气事件",
  town: "小镇事件",
  npc: "人物事件",
  shop: "商店事件",
  random: "随机事件",
};

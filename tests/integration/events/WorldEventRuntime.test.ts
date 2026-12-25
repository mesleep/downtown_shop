import { describe, expect, it } from "vitest";
import { GameRuntime } from "../../../assets/scripts/bootstrap/GameRuntime";
import { EventAwareCustomerDemandPolicy } from "../../../assets/scripts/application/events/EventAwareCustomerDemandPolicy";
import { DEFAULT_WORLD_EVENT_PACK, worldEventValidationContextFromConfig } from "../../../assets/scripts/application/events/DefaultWorldEventPack";
import { WorldEventRuntime, type WorldEventConditionState, type WorldEventSchedulerHooks } from "../../../assets/scripts/application/events/WorldEventRuntime";
import { validateGameSaveSnapshot } from "../../../assets/scripts/application/save/GameSaveSnapshotValidator";
import type { WorldEventDefinition, WorldEventPack } from "../../../assets/scripts/domain/events/WorldEventTypes";
import { PRODUCTION_GAME_CONFIG } from "../../fixtures/config/ProductionConfigFixture";
import { advanceSaveRuntimeBy, currentAbsMinute, SAVE_UI_SEQUENCES, stockShopForSales } from "../../fixtures/save/SaveRuntimeFixture";

const context = worldEventValidationContextFromConfig(PRODUCTION_GAME_CONFIG);
const calendar = PRODUCTION_GAME_CONFIG.getBalance().calendar;
const neutralConditions: WorldEventConditionState = { getCompletedOrders: () => 0, getShopLevel: () => 1, getWalletCents: () => 0 };
function hooks(random: () => number = () => 0): WorldEventSchedulerHooks {
  return { calendar, conditions: neutralConditions, random: { nextUint32: random } };
}
function event(partial: Partial<WorldEventDefinition> & Pick<WorldEventDefinition, "eventId" | "name" | "effects">): WorldEventDefinition {
  return {
    schemaVersion: 1,
    category: "town",
    description: "测试事件。",
    priority: 50,
    durationMinutes: 120,
    trigger: { type: "scheduled", season: "spring", dayRange: [1, 1], startMinuteOfDay: 480, conditions: [] },
    tags: [],
    cooldownDays: 0,
    ...partial,
  };
}

describe("TASK-009C 世界事件调度/效果/恢复", () => {
  it("内置三示例按真实配置时间触发、叠加生效、到期恢复并记录历史与冷却", () => {
    let randomCalls = 0;
    const runtime = WorldEventRuntime.createNew(DEFAULT_WORLD_EVENT_PACK, context, hooks(() => { randomCalls += 1; return 0; }), 6239);
    expect(runtime.getActiveEventViews()).toEqual([]);
    runtime.advanceTo(6240); // 春季第5日 08:00 → 学校运动会
    expect(runtime.getActiveEventViews().map((view) => [view.eventId, view.remainingMinutes])).toEqual([["event_school_sports_001", 720]]);
    expect(runtime.getCategoryDemandMultiplierBps("category_drinks")).toBe(12500);
    expect(runtime.getCategoryDemandMultiplierBps("category_snacks")).toBe(11500);
    expect(runtime.getArchetypeSpawnWeightMultiplierBps("shop_main", "customer_student")).toBe(15000);
    expect(runtime.getSpawnProbabilityMultiplierBps("shop_main")).toBe(10000);
    expect(runtime.getHistory()).toEqual([]);
    runtime.advanceTo(6960); // 结束：仅恢复，不残留倍率
    expect(runtime.getActiveEventViews()).toEqual([]);
    expect(runtime.getCategoryDemandMultiplierBps("category_drinks")).toBe(10000);
    expect(runtime.getCategoryDemandMultiplierBps("category_snacks")).toBe(10000);
    expect(runtime.getArchetypeSpawnWeightMultiplierBps("shop_main", "customer_student")).toBe(10000);
    expect(runtime.getHistory()).toMatchObject([{ eventId: "event_school_sports_001", startedAtMinute: 6240, endedAtMinute: 6960, outcome: "completed" }]);
    expect(runtime.getCooldowns()).toEqual([{ eventId: "event_school_sports_001", untilMinute: 6960 + 5 * 1440 }]);
    runtime.advanceTo(10560); // 春季第8日 08:00 → 连续阴雨
    expect(runtime.getActiveEventViews().map((view) => view.eventId)).toEqual(["event_spring_rain_001"]);
    expect(runtime.getSpawnProbabilityMultiplierBps("shop_main")).toBe(6500);
    runtime.advanceTo(13440); // 48h 后恢复
    expect(runtime.getSpawnProbabilityMultiplierBps("shop_main")).toBe(10000);
    expect(runtime.getHistory().at(-1)).toMatchObject({ eventId: "event_spring_rain_001", endedAtMinute: 13440, outcome: "completed" });
    runtime.advanceTo(40800); // 夏季第1日 08:00 → 持续高温
    expect(runtime.getActiveEventViews().map((view) => view.eventId)).toEqual(["event_summer_heat_001"]);
    expect(runtime.getCategoryDemandMultiplierBps("category_drinks")).toBe(13000);
    runtime.advanceTo(45120); // 72h 后恢复
    expect(runtime.getActiveEventViews()).toEqual([]);
    expect(runtime.getCategoryDemandMultiplierBps("category_drinks")).toBe(10000);
    expect(runtime.getHistory().map((entry) => entry.eventId)).toEqual(["event_school_sports_001", "event_spring_rain_001", "event_summer_heat_001"]);
    expect(randomCalls).toBe(0); // 纯排期事件不应消费随机数
  });

  it("六种效果真实读取：多事件乘法叠加、按原型加权、供应商最严格优先，到期全部还原", () => {
    const pack: WorldEventPack = { schemaVersion: 1, packVersion: "1.0.0", events: [
      event({
        eventId: "event_all_a_001", name: "综合活动A", priority: 70,
        effects: [
          { type: "category_demand_multiplier", targetId: "category_drinks", value: 1.3 },
          { type: "item_demand_multiplier", targetId: "item_bottled_water", value: 1.2 },
          { type: "category_price_acceptance_multiplier", targetId: "category_drinks", value: 0.8 },
          { type: "customer_spawn_multiplier", targetId: "shop_main", value: 1.5 },
          { type: "shop_footfall_multiplier", targetId: "shop_main", value: 0.8 },
          { type: "supplier_availability", targetId: "supplier_market", value: 0 },
        ],
      }),
      event({
        eventId: "event_all_b_001", name: "综合活动B", priority: 40,
        effects: [
          { type: "category_demand_multiplier", targetId: "category_drinks", value: 1.1 },
          { type: "customer_spawn_multiplier", targetId: "shop_main", value: 2, archetypeId: "customer_student" },
          { type: "supplier_availability", targetId: "supplier_market", value: 1 },
        ],
      }),
    ] };
    const runtime = WorldEventRuntime.createNew(pack, context, hooks(), 480);
    expect(runtime.getActiveEventViews().map((view) => view.eventId)).toEqual(["event_all_a_001", "event_all_b_001"]); // priority desc
    expect(runtime.getCategoryDemandMultiplierBps("category_drinks")).toBe(14300);
    expect(runtime.getItemDemandMultiplierBps("item_bottled_water")).toBe(12000);
    expect(runtime.getItemDemandMultiplierBps("item_boxed_milk")).toBe(10000);
    expect(runtime.getCategoryPriceAcceptanceMultiplierBps("category_drinks")).toBe(8000);
    expect(runtime.getCategoryPriceAcceptanceMultiplierBps("category_snacks")).toBe(10000);
    expect(runtime.getSpawnProbabilityMultiplierBps("shop_main")).toBe(12000); // 0.8*1.5
    expect(runtime.getArchetypeSpawnWeightMultiplierBps("shop_main", "customer_student")).toBe(20000);
    expect(runtime.getArchetypeSpawnWeightMultiplierBps("shop_main", "customer_resident")).toBe(10000);
    expect(runtime.isSupplierAvailable("supplier_market")).toBe(false); // 0 胜过 1
    const policy = new EventAwareCustomerDemandPolicy(runtime);
    expect(policy.assess("shop_main", { itemId: "item_bottled_water", categoryId: "category_drinks", referencePriceCents: 150, actualPriceCents: 150, availableQuantity: 9, containerId: "shelf_1" }))
      .toEqual({ demandMultiplierBps: 12000, priceAcceptanceMultiplierBps: 8000 });
    expect(policy.categoryDemandMultiplierBps("shop_main", "category_drinks")).toBe(14300);
    expect(policy.spawnProbabilityMultiplierBps("shop_main")).toBe(12000);
    expect(policy.archetypeSpawnWeightMultiplierBps("shop_main", "customer_student")).toBe(20000);
    expect(runtime.getEventSequence()).toBe(2);
    runtime.advanceTo(600);
    expect(runtime.getActiveEventViews()).toEqual([]);
    expect(runtime.getCategoryDemandMultiplierBps("category_drinks")).toBe(10000);
    expect(runtime.getItemDemandMultiplierBps("item_bottled_water")).toBe(10000);
    expect(runtime.getCategoryPriceAcceptanceMultiplierBps("category_drinks")).toBe(10000);
    expect(runtime.getSpawnProbabilityMultiplierBps("shop_main")).toBe(10000);
    expect(runtime.getArchetypeSpawnWeightMultiplierBps("shop_main", "customer_student")).toBe(10000);
    expect(runtime.isSupplierAvailable("supplier_market")).toBe(true);
    expect(runtime.getHistory().map((entry) => entry.eventId)).toEqual(["event_all_a_001", "event_all_b_001"]);
    expect(runtime.getCooldowns()).toEqual([]);
  });

  it("随机事件只用注入的确定性随机源，恢复不重抽/不重触发；条件不满足不消耗随机", () => {
    const eventDef = event({
      eventId: "event_random_test_001", name: "随机测试", category: "random", durationMinutes: 90,
      trigger: { type: "random", chanceBps: 10000, checkIntervalMinutes: 60, conditions: [] },
      effects: [{ type: "category_demand_multiplier", targetId: "category_drinks", value: 2 }],
    });
    const pack: WorldEventPack = { schemaVersion: 1, packVersion: "1.0.0", events: [eventDef] };
    let calls = 0;
    const runtime = WorldEventRuntime.createNew(pack, context, hooks(() => { calls += 1; return 0; }), 1);
    runtime.advanceTo(60);
    expect(calls).toBe(1);
    expect(runtime.getActiveEventViews().map((view) => [view.eventId, view.startedAtMinute, view.endsAtMinute])).toEqual([["event_random_test_001", 60, 150]]);
    expect(runtime.getCategoryDemandMultiplierBps("category_drinks")).toBe(20000);
    runtime.advanceTo(61);
    const snapshot = runtime.exportSnapshot();
    let restoreCalls = 0;
    const restored = WorldEventRuntime.restoreFromSnapshot(pack, context, hooks(() => { restoreCalls += 1; return 0; }), snapshot);
    expect(restoreCalls).toBe(0); // 恢复绝不抽随机
    expect(restored.getActiveEventViews().map((view) => view.eventId)).toEqual(["event_random_test_001"]);
    expect(restored.getCategoryDemandMultiplierBps("category_drinks")).toBe(20000);
    restored.advanceTo(150); // 120 分钟检查时活动占用跳过；150 到期后未到检查点
    expect(restoreCalls).toBe(0);
    expect(restored.getActiveEventViews()).toEqual([]);
    expect(restored.getHistory()).toMatchObject([{ eventId: "event_random_test_001", startedAtMinute: 60, endedAtMinute: 150 }]);
    restored.advanceTo(180);
    expect(restoreCalls).toBe(1);
    expect(restored.getActiveEventViews().map((view) => [view.startedAtMinute, view.endsAtMinute])).toEqual([[180, 270]]);
    expect(restored.getEventSequence()).toBe(2);
    // 条件不满足时不消耗随机、不触发。
    let blockedCalls = 0;
    const gated = WorldEventRuntime.createNew(pack, context, {
      calendar, conditions: { getCompletedOrders: () => 0, getShopLevel: () => 1, getWalletCents: () => 0 },
      random: { nextUint32: () => { blockedCalls += 1; return 0; } },
    }, 1);
    const gatedEvent = event({ ...eventDef, eventId: "event_random_gated_001", trigger: { type: "random", chanceBps: 10000, checkIntervalMinutes: 60, conditions: [{ type: "min_completed_orders", value: 5 }] } });
    const gatedRuntime = WorldEventRuntime.createNew({ schemaVersion: 1, packVersion: "1.0.0", events: [gatedEvent] }, context, {
      calendar, conditions: { getCompletedOrders: () => 0, getShopLevel: () => 1, getWalletCents: () => 0 },
      random: { nextUint32: () => { blockedCalls += 1; return 0; } },
    }, 1);
    gatedRuntime.advanceTo(120);
    expect(blockedCalls).toBe(0);
    expect(gatedRuntime.getActiveEventViews()).toEqual([]);
    expect(gated.getEventSequence()).toBe(0);
  });

  it("统一存档 v3：活动事件/冷却/历史/剩余时间完整恢复，继续只结束一次且不重置或重复触发", () => {
    const openingPack: WorldEventPack = { schemaVersion: 1, packVersion: "1.0.0", events: [
      event({ eventId: "event_opening_test_001", name: "开业活动", durationMinutes: 720, priority: 80,
        effects: [{ type: "category_demand_multiplier", targetId: "category_drinks", value: 1.3 }] }),
    ] };
    const runtime = GameRuntime.createNewFromConfig(PRODUCTION_GAME_CONFIG, openingPack);
    stockShopForSales(runtime, 10);
    expect(runtime.worldEvents.getActiveEventViews().map((view) => view.eventId)).toEqual(["event_opening_test_001"]);
    // GameRuntime 的顾客模拟确实拿的是事件感知策略（不是仅 HUD 显示）。
    const wired = runtime.customerSimulation as unknown as { policy: { categoryDemandMultiplierBps?: (shopId: string, categoryId: string) => number } };
    // TASK-010C：真实策略 = 事件倍率 × 天气倍率 × 季节倍率（各一次）；事件本身仍只报 13000。
    expect(runtime.worldEvents.getCategoryDemandMultiplierBps("category_drinks")).toBe(13000);
    const weatherDrinksBps = runtime.weatherBusinessRules.weather[runtime.getCurrentWeather().kind].categoryDemandMultiplierBps["category_drinks"] ?? 10000;
    expect(wired.policy.categoryDemandMultiplierBps?.("shop_main", "category_drinks")).toBe(Math.round(13000 * weatherDrinksBps / 10000));
    advanceSaveRuntimeBy(runtime, 3);
    const before = runtime.exportSaveSnapshot({ savedAt: "2026-12-23T12:00:00.000Z", saveId: "event-save-roundtrip-001", uiSequences: SAVE_UI_SEQUENCES });
    expect(before.schemaVersion).toBe(6);
    expect(before.worldEvents.activeEvents).toHaveLength(1);
    expect(before.worldEvents.lastProcessedMinute).toBe(currentAbsMinute(runtime));
    const validated = validateGameSaveSnapshot(JSON.parse(JSON.stringify(before)), PRODUCTION_GAME_CONFIG);
    expect(validated).toEqual(before);
    const restored = GameRuntime.restoreFromSave(JSON.parse(JSON.stringify(before)), PRODUCTION_GAME_CONFIG, openingPack);
    expect(restored.worldEvents.getActiveEventViews().map((view) => [view.eventId, view.endsAtMinute, view.remainingMinutes])).toEqual([["event_opening_test_001", 1200, 717]]);
    expect(restored.worldEvents.getCategoryDemandMultiplierBps("category_drinks")).toBe(13000);
    expect(restored.session.getSnapshot().random).toEqual(runtime.session.getSnapshot().random);
    const afterRestore = restored.exportSaveSnapshot({ savedAt: "2026-12-23T12:01:00.000Z", saveId: "event-save-roundtrip-002", uiSequences: SAVE_UI_SEQUENCES });
    expect(afterRestore.worldEvents).toEqual(before.worldEvents);
    advanceSaveRuntimeBy(restored, 1200 - currentAbsMinute(restored));
    expect(restored.worldEvents.getActiveEventViews()).toEqual([]);
    expect(restored.worldEvents.getCategoryDemandMultiplierBps("category_drinks")).toBe(10000);
    expect(restored.worldEvents.getHistory()).toEqual([expect.objectContaining({ eventId: "event_opening_test_001", startedAtMinute: 480, endedAtMinute: 1200, outcome: "completed" })]);
    const finalSnapshot = restored.exportSaveSnapshot({ savedAt: "2026-12-23T12:02:00.000Z", saveId: "event-save-roundtrip-003", uiSequences: SAVE_UI_SEQUENCES });
    expect(finalSnapshot.worldEvents.lastProcessedMinute).toBe(1200);
    const restoredAgain = GameRuntime.restoreFromSave(JSON.parse(JSON.stringify(finalSnapshot)), PRODUCTION_GAME_CONFIG, openingPack);
    expect(restoredAgain.worldEvents.getActiveEventViews()).toEqual([]);
    expect(restoredAgain.worldEvents.getHistory()).toHaveLength(1);
    expect(restoredAgain.worldEvents.getCategoryDemandMultiplierBps("category_drinks")).toBe(10000);
    advanceSaveRuntimeBy(restoredAgain, 5);
    expect(restoredAgain.worldEvents.getHistory()).toHaveLength(1);
  });
  it("重叠事件在不同时刻到期：只撤销到期事件，另一活动效果保持", () => {
    const pack: WorldEventPack = { schemaVersion: 1, packVersion: "1.0.0", events: [
      event({ eventId: "event_overlap_short_001", name: "短活动", durationMinutes: 60, effects: [{ type: "category_demand_multiplier", targetId: "category_drinks", value: 1.3 }] }),
      event({ eventId: "event_overlap_long_001", name: "长活动", durationMinutes: 120, effects: [{ type: "category_demand_multiplier", targetId: "category_drinks", value: 1.1 }] }),
    ] };
    const runtime = WorldEventRuntime.createNew(pack, context, hooks(), 480);
    expect(runtime.getCategoryDemandMultiplierBps("category_drinks")).toBe(14300); // 同时生效：相乘
    runtime.advanceTo(540);
    expect(runtime.getActiveEventViews().map((view) => view.eventId)).toEqual(["event_overlap_long_001"]);
    expect(runtime.getCategoryDemandMultiplierBps("category_drinks")).toBe(11000); // 短活动到期不影响长活动
    runtime.advanceTo(600);
    expect(runtime.getCategoryDemandMultiplierBps("category_drinks")).toBe(10000);
    expect(runtime.getHistory().map((entry) => entry.eventId)).toEqual(["event_overlap_short_001", "event_overlap_long_001"]);
  });
});

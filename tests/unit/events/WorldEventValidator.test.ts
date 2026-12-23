import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_WORLD_EVENT_PACK,
  worldEventValidationContextFromConfig,
} from "../../../assets/scripts/application/events/DefaultWorldEventPack";
import {
  validateWorldEventDefinition,
  validateWorldEventPack,
  WorldEventValidationError,
} from "../../../assets/scripts/domain/events/WorldEventValidator";
import { PRODUCTION_GAME_CONFIG } from "../../fixtures/config/ProductionConfigFixture";

const context = worldEventValidationContextFromConfig(PRODUCTION_GAME_CONFIG);
function validEvent(): Record<string, unknown> {
  return JSON.parse(JSON.stringify(DEFAULT_WORLD_EVENT_PACK.events[0])) as Record<string, unknown>;
}
function expectError(fn: () => unknown, code: string, pattern?: RegExp): void {
  let thrown: unknown = null;
  try { fn(); } catch (error) { thrown = error; }
  expect(thrown).toBeInstanceOf(WorldEventValidationError);
  expect((thrown as WorldEventValidationError).code).toBe(code);
  if (pattern !== undefined) expect((thrown as WorldEventValidationError).message).toMatch(pattern);
}

describe("TASK-009B 世界事件内容契约校验", () => {
  it("resources/events/world_events.json 与内置三示例包一致且通过严格校验", () => {
    const raw = JSON.parse(readFileSync(resolve(__dirname, "../../../assets/resources/events/world_events.json"), "utf8")) as unknown;
    expect(raw).toEqual(JSON.parse(JSON.stringify(DEFAULT_WORLD_EVENT_PACK)));
    const pack = validateWorldEventPack(raw, context);
    expect(pack.packVersion).toBe("1.0.0");
    expect(pack.events.map((event) => event.eventId)).toEqual([
      "event_summer_heat_001", "event_spring_rain_001", "event_school_sports_001",
    ]);
    expect(pack.events[0]?.effects).toEqual([{ type: "category_demand_multiplier", targetId: "category_drinks", value: 1.3 }]);
    expect(pack.events[2]?.effects[0]).toEqual({ type: "customer_spawn_multiplier", targetId: "shop_main", value: 1.5, archetypeId: "customer_student" });
  });

  it("支持六种白名单效果并拒绝任意脚本/额外字段", () => {
    const event = validEvent();
    event.eventId = "event_all_effects_001";
    event.effects = [
      { type: "category_demand_multiplier", targetId: "category_drinks", value: 1.3 },
      { type: "item_demand_multiplier", targetId: "item_bottled_water", value: 1.25 },
      { type: "category_price_acceptance_multiplier", targetId: "category_drinks", value: 1.2 },
      { type: "customer_spawn_multiplier", targetId: "shop_main", value: 1.5, archetypeId: "customer_student" },
      { type: "shop_footfall_multiplier", targetId: "shop_main", value: 0.65 },
      { type: "supplier_availability", targetId: "supplier_market", value: 0 },
    ];
    expect(validateWorldEventDefinition(event, context).effects).toHaveLength(6);
    event.script = "alert(1)";
    expectError(() => validateWorldEventDefinition(event, context), "EVENT_FIELD_INVALID", /Unknown field "script"/);
    const codeEvent = validEvent(); codeEvent.description = "run eval('x')";
    expectError(() => validateWorldEventDefinition(codeEvent, context), "EVENT_SCRIPT_FORBIDDEN");
  });

  it("校验目标 ID、倍率范围、触发器日期、条件与重复 ID", () => {
    const badTarget = validEvent(); (badTarget.effects as Record<string, unknown>[])[0]!.targetId = "category_unknown";
    expectError(() => validateWorldEventDefinition(badTarget, context), "EVENT_EFFECT_TARGET_UNKNOWN", /category_unknown/);
    const badValue = validEvent(); (badValue.effects as Record<string, unknown>[])[0]!.value = 6;
    expectError(() => validateWorldEventDefinition(badValue, context), "EVENT_FIELD_INVALID", /value/);
    const tooManyDecimals = validEvent(); (tooManyDecimals.effects as Record<string, unknown>[])[0]!.value = 1.23456;
    expectError(() => validateWorldEventDefinition(tooManyDecimals, context), "EVENT_FIELD_INVALID", /4 decimal/);
    const badSupplier = validEvent(); badSupplier.effects = [{ type: "supplier_availability", targetId: "supplier_market", value: 2 }];
    expectError(() => validateWorldEventDefinition(badSupplier, context), "EVENT_FIELD_INVALID", /supplier_availability/);
    const badArchetype = validEvent(); badArchetype.effects = [{ type: "shop_footfall_multiplier", targetId: "shop_main", value: 0.9, archetypeId: "customer_student" }];
    expectError(() => validateWorldEventDefinition(badArchetype, context), "EVENT_FIELD_INVALID", /archetypeId/);
    const badRange = validEvent(); badRange.trigger = { type: "scheduled", season: "spring", dayRange: [5, 4], startMinuteOfDay: 480, conditions: [] };
    expectError(() => validateWorldEventDefinition(badRange, context), "EVENT_FIELD_INVALID", /dayRange/);
    const badCondition = validEvent(); badCondition.trigger = { type: "scheduled", season: "spring", dayRange: [1, 1], startMinuteOfDay: 480, conditions: [{ type: "min_shop_level", value: 0 }] };
    expectError(() => validateWorldEventDefinition(badCondition, context), "EVENT_FIELD_INVALID", /value must be in 1\.\.999/);
    const pack = { schemaVersion: 1, packVersion: "1.0.0", events: [validEvent(), validEvent()] };
    expectError(() => validateWorldEventPack(pack, context), "EVENT_ID_DUPLICATE");
    expectError(() => validateWorldEventPack({ ...pack, packVersion: "v1" }, context), "EVENT_FIELD_INVALID", /packVersion/);
  });
});

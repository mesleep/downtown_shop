import { it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { GameRuntime } from "../../../assets/scripts/bootstrap/GameRuntime";
import { PRODUCTION_GAME_CONFIG } from "../../fixtures/config/ProductionConfigFixture";
import { advanceSaveRuntimeTo, stockShopForSales } from "../../fixtures/save/SaveRuntimeFixture";

it("TASK-021 工坊导出 → 新档逐分钟需求和销售，重复 ID 拒绝，结束恢复", () => {
  const pack = JSON.parse(readFileSync(resolve(__dirname, "../../fixtures/config/heat021.json"), "utf8"));
  const heat = pack.events[0];
  const run = (factor: number) => {
    const events = [{ ...heat, effects: [{ ...heat.effects[0], value: factor }] }];
    const game = GameRuntime.createNewFromConfig(PRODUCTION_GAME_CONFIG, { ...pack, events });
    stockShopForSales(game, 10);
    const demand = () => game.worldEvents.getCategoryDemandMultiplierBps("category_drinks");
    advanceSaveRuntimeTo(game,489);
    expect(demand()).toBe(10000);
    advanceSaveRuntimeTo(game,490);
    expect(demand()).toBe(factor * 10000);
    expect(game.worldEvents.getActiveWeatherEffects()).toHaveLength(0);
    const weather = game.weather.getCurrentWeather().kind;
    advanceSaveRuntimeTo(game,1929);
    expect(demand()).toBe(factor * 10000);
    const completed = game.economy.getOrders().filter(order => order.status === "completed");
    const drinks = completed.flatMap(order => order.lines)
      .filter(line => game.config.getItem(line.itemId).categoryId === "category_drinks")
      .reduce((count, line) => count + line.quantity, 0);
    advanceSaveRuntimeTo(game,1930);
    expect(demand()).toBe(10000);
    console.log(JSON.stringify({factor,weather,drinks,sales:completed.length,day0:game.economy.getDailySummary(0).salesRevenueCents}));
    expect(completed.length).toBeGreaterThan(0);
  };
  run(1); run(1.5);
  expect(() => GameRuntime.createNewFromConfig(PRODUCTION_GAME_CONFIG, {...pack,events:[heat,heat]})).toThrow();
});

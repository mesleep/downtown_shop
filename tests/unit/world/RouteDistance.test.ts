import { describe, expect, it } from "vitest";
import { WorldNavigation } from "../../../assets/scripts/application/world/WorldNavigation";
import { createTestSession, PRODUCTION_GAME_CONFIG } from "../../fixtures/config/ProductionConfigFixture";

describe("TASK-006B B07/B08 缩短老城街采购路线", () => {
  it("三地图/建筑与交互保留，街道出生点合法且在对应出口半径内", () => {
    const street = PRODUCTION_GAME_CONFIG.getRegion("scene_old_street");
    expect(PRODUCTION_GAME_CONFIG.getRegions().map((r) => r.id)).toEqual(["scene_shop", "scene_old_street", "scene_market"]);
    expect(street.obstacles).toHaveLength(8);
    expect(street.interactions.map((i) => i.id)).toEqual(["street_notice"]);
    for (const pair of [["street_from_shop", "street_to_shop"], ["street_from_market", "street_to_market"]]) {
      const spawn = street.spawns.find((s) => s.id === pair[0]); const exit = street.exits.find((e) => e.id === pair[1]);
      expect(spawn).toBeDefined(); expect(exit).toBeDefined();
      expect(Math.hypot(spawn!.position.x - exit!.position.x, spawn!.position.y - exit!.position.y)).toBeLessThan(exit!.interactionRadius);
    }
  });
  it("正常可行走路线由1798缩短为1044单位，全程含两端距离约占原68.3%，不靠改速度/时间", () => {
    const shop = PRODUCTION_GAME_CONFIG.getRegion("scene_shop"); const market = PRODUCTION_GAME_CONFIG.getRegion("scene_market");
    const street = PRODUCTION_GAME_CONFIG.getRegion("scene_old_street");
    const s = street.spawns.find((x) => x.id === "street_from_shop")!.position; const e = street.exits.find((x) => x.id === "street_to_market")!.position;
    const shopWalk = Math.hypot(shop.spawns.find((x) => x.id === "shop_start")!.position.x - shop.exits[0]!.position.x, 150 - 32);
    const marketWalk = Math.hypot(market.spawns[0]!.position.x - market.interactions[0]!.position.x, market.spawns[0]!.position.y - market.interactions[0]!.position.y);
    const oldStreet = 1968 - 170; const oldTotal = oldStreet + shopWalk + marketWalk;
    const newStreet = e.x - s.x; const newTotal = newStreet + shopWalk + marketWalk;
    expect(oldStreet).toBe(1798);
    expect(newStreet).toBe(1044);
    expect(newStreet / oldStreet).toBeCloseTo(0.5806, 3);
    expect(newTotal / oldTotal).toBeGreaterThan(0.65);
    expect(newTotal / oldTotal).toBeLessThan(0.75);
    expect(PRODUCTION_GAME_CONFIG.getBalance()).toMatchObject({ moveSpeedUnitsPerSecond: 192, realMillisecondsPerGameMinute: 625, initialFundsCents: 100000 });
  });
  it("B07/B08 实际沿主路直行可无阻挡到达另一端附近，192速度/暂停保持", () => {
    // 使用游戏会话与导航验证真实扫掠：起点→东出口，1044/192秒。
    const s = createTestSession();
    const nav = new WorldNavigation(s, PRODUCTION_GAME_CONFIG.getRegionRegistry(), { moveSpeedUnitsPerSecond: 192, initialLocation: { regionId: "scene_old_street", position: { x: 370, y: 520 }, facing: "right" } });
    const result = nav.movePlayer({ x: 1, y: 0 }, 1044 / 192);
    expect(result.blocked).toBe(false);
    expect(result.position.x).toBeCloseTo(1414, 6);
    expect(result.movedDistance).toBeCloseTo(1044, 6);
  });
});

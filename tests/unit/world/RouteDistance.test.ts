import { describe, expect, it } from "vitest";
import { WorldNavigation } from "../../../assets/scripts/application/world/WorldNavigation";
import { createTestSession, PRODUCTION_GAME_CONFIG } from "../../fixtures/config/ProductionConfigFixture";
import { drivePlayer } from "../../fixtures/motion/PlayerMotionTestHelper";

describe("TASK-012A 老城街区采购路线：从直线走廊改为可绕行街区", () => {
  it("三地图/街区实体保留：街道 9 固定建筑 + 公告栏 + 2 店面 = 12 个障碍；出生点均在各自门前半径内", () => {
    const street = PRODUCTION_GAME_CONFIG.getRegion("scene_old_street");
    expect(PRODUCTION_GAME_CONFIG.getRegions().map((r) => r.id)).toEqual(["scene_shop", "scene_old_street", "scene_market"]);
    expect(street.obstacles).toHaveLength(12);
    expect(street.interactions.map((i) => i.id)).toEqual(["street_notice"]);
    const pairs = [["street_from_shop", "street_to_shop"], ["street_from_market", "street_to_market"]] as const;
    for (const [spawnId, doorId] of pairs) {
      const spawn = street.spawns.find((s) => s.id === spawnId);
      const door = street.doors.find((d) => d.id === doorId);
      expect(spawn).toBeDefined();
      expect(door).toBeDefined();
      expect(Math.hypot(spawn!.position.x - door!.x, spawn!.position.y - door!.y)).toBeLessThan(door!.interactionRadius);
    }
    // 自店/批发部店面实体与门前站位（世界 y-up）：主街北侧自店、南侧横街北侧批发部。
    expect(street.obstacles.find((o) => o.id === "shop_building")).toMatchObject({ x: 544, y: 896, width: 320, height: 192 });
    expect(street.obstacles.find((o) => o.id === "wholesale_building")).toMatchObject({ x: 1184, y: 416, width: 384, height: 224 });
    expect(street.doors.find((d) => d.id === "street_to_shop")).toMatchObject({ x: 704, y: 880 });
    expect(street.doors.find((d) => d.id === "street_to_market")).toMatchObject({ x: 1344, y: 400 });
  });

  it("采购路线必须绕行：道路中心线最短 1344，门锚点直线 800 被批发部阻挡，旧 1044 笔直走廊不复存在", () => {
    const street = PRODUCTION_GAME_CONFIG.getRegion("scene_old_street");
    const shopDoor = street.doors.find((d) => d.id === "street_to_shop")!;
    const wholesaleDoor = street.doors.find((d) => d.id === "street_to_market")!;
    const straight = Math.hypot(wholesaleDoor.x - shopDoor.x, wholesaleDoor.y - shopDoor.y);
    expect(straight).toBe(800); // 门锚点 dx=640, dy=480
    // 沿道路中心线（y=704 主街、x=1024 南北主街、y=288 南侧横街）：
    // 自店门前->主街->南北主街->南侧横街->批发部门前 = 176+320+416+320+112。
    const viaMainNs = (880 - 704) + (1024 - 704) + (704 - 288) + (1344 - 1024) + (400 - 288);
    // 另一条经西侧支路（x=416）：只用于对比绕行距离更长，实际可走性由 TownDistrictMap BFS 证明。
    const viaWestLane = (880 - 704) + (704 - 416) + (704 - 288) + (1344 - 416) + (400 - 288);
    expect(viaMainNs).toBe(1344);
    expect(viaWestLane).toBe(1920);
    // 直线段 (704,880)->(1344,400) 在 x=1184 处 y=520，落入批发部 x1184..1568,y416..640，不能直线穿越。
    const t = (1184 - shopDoor.x) / (wholesaleDoor.x - shopDoor.x);
    const yAtWholesale = shopDoor.y + (wholesaleDoor.y - shopDoor.y) * t;
    expect(yAtWholesale).toBeGreaterThan(416);
    expect(yAtWholesale).toBeLessThan(640);
    expect(viaMainNs / straight).toBeGreaterThan(1.65);
    expect(PRODUCTION_GAME_CONFIG.getBalance()).toMatchObject({
      moveSpeedUnitsPerSecond: 150, // TASK-015F-7 用户频率/速度再调 E 150px/s/8fps/8帧整周期
      realMillisecondsPerGameMinute: 625,
      initialFundsCents: 100000,
    });
  });

  it("B07/B08 实际沿主路逐段扫掠：门前→主街→南北主街→南侧横街→批发部门前，192 速度全程无阻挡", () => {
    const session = createTestSession();
    const navigation = new WorldNavigation(session, PRODUCTION_GAME_CONFIG.getRegionRegistry(), {
      moveSpeedUnitsPerSecond: 192,
      initialLocation: { regionId: "scene_old_street", position: { x: 704, y: 880 }, facing: "up" },
      // TASK-015A：本用例验证碰撞/绕行路线；用极大加速度保持旧的“稳态逐段位移”断言，手感参数另测。
      motionTuning: { accelerationPxPerSecond2: 1_000_000, decelerationPxPerSecond2: 1_000_000, turnAccelerationPxPerSecond2: 1_000_000 },
    });
    // 五段：下到主街中心线 / 东行到南北主街中心线 / 南下到南侧横街中心线 / 东行到批发部 x / 北上到门前锚点。
    const legs: ReadonlyArray<readonly [{ readonly x: number; readonly y: number }, { readonly x: number; readonly y: number }, number]> = [
      [{ x: 0, y: -1 }, { x: 704, y: 704 }, 176],
      [{ x: 1, y: 0 }, { x: 1024, y: 704 }, 320],
      [{ x: 0, y: -1 }, { x: 1024, y: 288 }, 416],
      [{ x: 1, y: 0 }, { x: 1344, y: 288 }, 320],
      [{ x: 0, y: 1 }, { x: 1344, y: 400 }, 112],
    ];
    let total = 0;
    for (const [intent, expected, distance] of legs) {
      // 逐帧真实推进（60Hz 固定子步）；每段结束立刻换向，不要求减速刹停。
      drivePlayer(navigation, intent, distance / 192, 1 / 60);
      const result = navigation.getLocationSnapshot();
      expect(result.position.x, `leg to ${JSON.stringify(expected)}`).toBeCloseTo(expected.x, 5);
      expect(result.position.y, `leg to ${JSON.stringify(expected)}`).toBeCloseTo(expected.y, 5);
      total += distance;
    }
    expect(navigation.getPlayerMotionState().blocked).toBe(false);
    expect(total).toBe(1344);
    const end = navigation.getLocationSnapshot();
    expect(end.regionId).toBe("scene_old_street");
    expect(end.position.x).toBeCloseTo(1344, 6);
    expect(end.position.y).toBeCloseTo(400, 6);
    expect(session.getPauseCount()).toBe(0);
  });
});

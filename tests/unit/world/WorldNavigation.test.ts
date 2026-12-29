import { describe, expect, it } from "vitest";
import type { GameSession } from "../../../assets/scripts/application/session/GameSession";
import {
  findNearestInteractionTarget,
  getInteractionPlaceholderMessage,
  getInteractionPrompt,
} from "../../../assets/scripts/application/world/InteractionTarget";
import { PlayerLocationState } from "../../../assets/scripts/application/world/PlayerLocationState";
import {
  computeCameraCenter,
  WorldNavigation,
  WorldNavigationError,
  type SceneLoader,
} from "../../../assets/scripts/application/world/WorldNavigation";
import type { RegionDefinition } from "../../../assets/scripts/domain/world/RegionDefinition";
import type { WorldPosition } from "../../../assets/scripts/domain/world/WorldPosition";
import {
  createTestNavigation,
  createTestSession,
  defaultTestLocation,
  TEST_GAME_CONFIG,
} from "../../fixtures/config/ProductionConfigFixture";
import { drivePlayer, driveUntilBlocked } from "../../fixtures/motion/PlayerMotionTestHelper";

const TEST_REGIONS = TEST_GAME_CONFIG.getRegions();
const TEST_REGION_REGISTRY = TEST_GAME_CONFIG.getRegionRegistry();

function createNavigation(options?: {
  timeSpeed?: { realMillisecondsPerGameMinute: number };
  initialLocation?: { regionId: string; position: WorldPosition; facing: "up" | "down" | "left" | "right" };
}): { session: GameSession; navigation: WorldNavigation } {
  const session = createTestSession({
    randomSeed: 0x12345678,
    ...(options?.timeSpeed === undefined ? {} : { timeSpeed: options.timeSpeed }),
  });
  const navigation = createTestNavigation(session, {
    initialLocation: options?.initialLocation ?? defaultTestLocation(),
  });
  return { session, navigation };
}

const recordingLoader: SceneLoader & { scenes: string[] } = {
  scenes: [],
  async loadScene(sceneName: string): Promise<void> {
    this.scenes.push(sceneName);
  },
};

describe("TASK-003 移动、碰撞、镜头、交互与场景切换", () => {
  it("M04 不同帧时间推进相同总时长得到相同位移，且速度不依赖游戏时间倍率（TASK-015A 60Hz 子步）", () => {
    const oneFrame = createNavigation();
    const twoFrames = createNavigation();
    const slowerGameClock = createNavigation({ timeSpeed: { realMillisecondsPerGameMinute: 1250 } });

    const a = oneFrame.navigation.movePlayer({ x: 1, y: 0 }, 0.1);
    twoFrames.navigation.movePlayer({ x: 1, y: 0 }, 0.05);
    twoFrames.navigation.movePlayer({ x: 1, y: 0 }, 0.05);
    const c = slowerGameClock.navigation.movePlayer({ x: 1, y: 0 }, 0.1);

    // 128px/s 起步：1600px/s²；0.1s = 6 个 60Hz 子步，26.667+53.333+80+106.667+128+128 → 8.711111px。
    expect(a.movedDistance).toBeCloseTo(8.711111111111111, 8);
    expect(a.position.x).toBeCloseTo(488.7111111111111, 8);
    expect(a.position.y).toBe(150);
    const twoFramePosition = twoFrames.navigation.getLocationSnapshot().position;
    expect(twoFramePosition.x).toBeCloseTo(a.position.x, 9);
    expect(twoFramePosition.y).toBe(a.position.y);
    expect(c.position.x).toBeCloseTo(a.position.x, 9);
    expect(a.facing).toBe("right");
    expect(oneFrame.navigation.getMoveSpeed()).toBe(128);
    expect(a.velocity.x).toBeCloseTo(128, 6);
    expect(a.substeps).toBe(6);
  });

  it("M05 正面撞墙/障碍、地图边界与墙角移动均受约束（逐帧加速到接触）", () => {
    const storage = createNavigation();
    // 需先加速并逐帧移动（旧“10 秒一帧”被 TASK-015A 的 100ms/6 子步上限禁止，不再一次扫 166px）。
    const hit = driveUntilBlocked(storage.navigation, { x: -1, y: 0 }, 8, 1 / 30);
    expect(hit.last.blocked).toBe(true);
    expect(hit.last.position.x).toBeCloseTo(314, 5);
    expect(hit.last.position.y).toBe(150);
    expect(hit.last.facing).toBe("left");

    const boundary = createNavigation();
    const atBottom = driveUntilBlocked(boundary.navigation, { x: 0, y: -1 }, 8, 1 / 30);
    expect(atBottom.last.position.x).toBe(480);
    expect(atBottom.last.position.y).toBeCloseTo(10, 5);
    expect(atBottom.last.blocked).toBe(true);

    const corner = createNavigation({
      initialLocation: { regionId: "scene_shop", position: { x: 460, y: 410 }, facing: "down" },
    });
    const slideAlongShelfFront = drivePlayer(corner.navigation, { x: 1, y: 0 }, 0.5);
    expect(slideAlongShelfFront.position.y).toBe(410);
    expect(slideAlongShelfFront.position.x).toBeGreaterThan(510);
    expect(slideAlongShelfFront.position.x).toBeLessThan(530);
    expect(slideAlongShelfFront.blocked).toBe(false);
    expect(slideAlongShelfFront.facing).toBe("right");
    const atCorner = slideAlongShelfFront.position.x;
    const blockedUp = driveUntilBlocked(corner.navigation, { x: 0, y: 1 }, 2, 1 / 30);
    expect(blockedUp.last.position.x).toBeCloseTo(atCorner, 5);
    expect(blockedUp.last.position.y).toBeCloseTo(410, 5);
    expect(blockedUp.last.blocked).toBe(true);
    expect(blockedUp.last.facing).toBe("right");
    const leaveCorner = drivePlayer(corner.navigation, { x: 0, y: -1 }, 0.25);
    expect(leaveCorner.position.x).toBeCloseTo(atCorner, 5);
    expect(leaveCorner.position.y).toBeLessThan(402);
    expect(leaveCorner.position.y).toBeGreaterThan(378);
    expect(leaveCorner.facing).toBe("down");
  });

  it("M06 较大帧时间不会穿越货架、收银台或地图边界（单帧钳制 100ms/6 子步）", () => {
    const upward = createNavigation();
    // 20s 单帧只推进最多 6 个 60Hz 子步（约 9px），不补算整段；继续逐帧后停在货架前。
    const clamped = upward.navigation.movePlayer({ x: 0, y: 1 }, 20);
    expect(clamped.substeps).toBe(6);
    expect(clamped.position.y).toBeGreaterThan(150);
    expect(clamped.position.y).toBeLessThan(160);
    expect(clamped.position.y).toBeLessThan(410);
    const hitShelf = driveUntilBlocked(upward.navigation, { x: 0, y: 1 }, 6, 0.1);
    expect(hitShelf.last.position.x).toBe(480);
    expect(hitShelf.last.position.y).toBeCloseTo(410, 5);
    expect(hitShelf.last.blocked).toBe(true);

    const rightward = createNavigation();
    const clampedRight = rightward.navigation.movePlayer({ x: 1, y: 0 }, 100);
    expect(clampedRight.substeps).toBe(6);
    expect(clampedRight.position.x).toBeLessThan(500);
    const hitCounter = driveUntilBlocked(rightward.navigation, { x: 1, y: 0 }, 8, 0.1);
    expect(hitCounter.last.position.y).toBe(150);
    expect(hitCounter.last.position.x).toBeCloseTo(626, 5);
    expect(hitCounter.last.blocked).toBe(true);
    expect(hitCounter.last.position.x).toBeLessThan(640);
  });

  it("固定柜体贴边可交互，摊位不触发统一采购", () => {
    const market = TEST_REGION_REGISTRY.get("scene_market");
    for (const position of [{ x: 560, y: 416 }, { x: 670, y: 460 }, { x: 780, y: 405 }, { x: 670, y: 345 }]) {
      expect(findNearestInteractionTarget(market, position)?.target.id).toBe("supplier_market");
    }
    expect(findNearestInteractionTarget(market, { x: 580, y: 516 })).toBeNull();
    const shop = TEST_REGION_REGISTRY.get("scene_shop");
    expect(findNearestInteractionTarget(shop, { x: 330, y: 190 })?.target.id).toBe("shop_storage");
  });

  it("M09 交互距离以半径闭区间判断，离开范围后不显示目标", () => {
    const shop = TEST_REGION_REGISTRY.get("scene_shop");
    const checkout = shop.interactions.find((target) => target.id === "shop_checkout");
    expect(checkout).toBeDefined();
    const position = checkout?.position ?? { x: 0, y: 0 };
    const radius = checkout?.interactionRadius ?? 0;

    const atEdge = findNearestInteractionTarget(shop, { x: position.x, y: position.y + radius });
    expect(atEdge?.target.id).toBe("shop_checkout");
    expect(atEdge?.distance).toBeCloseTo(radius, 8);
    expect(findNearestInteractionTarget(shop, { x: position.x, y: position.y + radius + 0.01 })).toBeNull();
    expect(findNearestInteractionTarget(shop, position)?.target.id).toBe("shop_checkout");
  });

  it("M10 多目标在范围内时选最近；距离相同按稳定 ID 字典序", () => {
    const base = TEST_REGIONS[0]!;
    const region: RegionDefinition = {
      ...base,
      id: "scene_test",
      sceneName: "Test",
      exits: [],
      obstacles: [],
      interactions: [
        { id: "target_z", type: "shelf", displayName: "Z", position: { x: 103, y: 100 }, interactionRadius: 20 },
        { id: "target_a", type: "shelf", displayName: "A", position: { x: 97, y: 100 }, interactionRadius: 20 },
        { id: "target_closer", type: "storage", displayName: "Closer", position: { x: 100, y: 101 }, interactionRadius: 20 },
      ],
    };
    expect(findNearestInteractionTarget(region, { x: 100, y: 100 })?.target.id).toBe("target_closer");
    const tieRegion: RegionDefinition = { ...region, interactions: region.interactions.slice(0, 2) };
    expect(findNearestInteractionTarget(tieRegion, { x: 100, y: 100 })?.target.id).toBe("target_a");
    expect(findNearestInteractionTarget(tieRegion, { x: 0, y: 0 })).toBeNull();

    const target = { id: "shelf_x", regionId: "scene_shop", type: "shelf", displayName: "日用品货架", interactionRadius: 70, position: { x: 1, y: 1 } };
    expect(getInteractionPrompt(target)).toBe("查看货架");
    expect(getInteractionPlaceholderMessage(target)).toContain("日用品货架");
    expect(getInteractionPrompt({ ...target, type: "scene_exit", displayName: "老城街道" })).toBe("前往：老城街道");
    // TASK-012B：有门提示语时直接返回门上的短句（表现层统一补 “[E] ”）；无 prompt 的旧出口保留兼容文案。
    expect(getInteractionPrompt({ ...target, type: "scene_exit", displayName: "老城街道", prompt: "进入小城杂货店" })).toBe("进入小城杂货店");
    expect(getInteractionPrompt({ ...target, type: "scene_exit", displayName: "老城街道", prompt: "回到老街" })).toBe("回到老街");
    expect(getInteractionPrompt({ ...target, type: "supplier", displayName: "批发采购柜台" })).toBe("在批发柜台采购");
  });

  it("M11 未知出口被拒绝，位置/暂停令牌/会话均不改变", async () => {
    const { session, navigation } = createNavigation();
    const before = navigation.getLocationSnapshot();
    const pauseCount = session.getPauseCount();
    expect(() => navigation.planTransition("missing_exit")).toThrowError(WorldNavigationError);
    try {
      navigation.planTransition("missing_exit");
    } catch (error: unknown) {
      expect((error as WorldNavigationError).code).toBe("UNKNOWN_EXIT");
    }
    await expect(navigation.transitionToExit("missing_exit", recordingLoader)).rejects.toMatchObject({
      code: "UNKNOWN_EXIT",
    });
    expect(navigation.getLocationSnapshot()).toEqual(before);
    expect(session.getPauseCount()).toBe(pauseCount);
    expect(session.isPaused()).toBe(false);
  });

  it("M12 完整路线保持同一个 GameSession、时钟余量与 RNG 状态，切换场景不重置", async () => {
    const { session, navigation } = createNavigation();
    session.advanceRealTime(1000);
    session.nextRandomUint32();
    const before = session.getSnapshot();
    const loader = { scenes: [] as string[], async loadScene(name: string) { this.scenes.push(name); } };

    expect(navigation.getCurrentRegion().id).toBe("scene_shop");
    await navigation.transitionToExit("shop_to_street", loader);
    expect(navigation.getLocationSnapshot()).toMatchObject({ regionId: "scene_old_street", position: { x: 704, y: 856 } });
    await navigation.transitionToExit("street_to_market", loader);
    expect(navigation.getLocationSnapshot()).toMatchObject({ regionId: "scene_market", position: { x: 136, y: 416 } });
    await navigation.transitionToExit("market_to_street", loader);
    await navigation.transitionToExit("street_to_shop", loader);

    expect(loader.scenes).toEqual(["OldStreet", "Market", "OldStreet", "scene"]);
    expect(navigation.getLocationSnapshot()).toMatchObject({ regionId: "scene_shop", position: { x: 480, y: 128 } });
    expect(navigation.getSession()).toBe(session);
    expect(session.getSnapshot()).toEqual(before);
    expect(session.getPauseCount()).toBe(0);
    expect(session.getTime()).toEqual({ dayIndex: 0, minuteOfDay: 481 });
    expect(session.getSnapshot().clock.accumulatedMilliseconds).toBe(375);
  });

  it("M13 场景加载失败回滚位置并释放切换令牌，其他暂停令牌保留", async () => {
    const { session, navigation } = createNavigation();
    const before = navigation.getLocationSnapshot();
    const otherPause = session.acquirePause("dialogue");
    const failingLoader: SceneLoader = { async loadScene() { throw new Error("network/asset failure"); } };

    await expect(navigation.transitionToExit("shop_to_street", failingLoader)).rejects.toMatchObject({
      code: "SCENE_LOAD_FAILED",
    });
    expect(navigation.getLocationSnapshot()).toEqual(before);
    expect(session.getPauseCount()).toBe(1);
    expect(session.isPaused()).toBe(true);
    session.releasePause(otherPause);
    expect(session.getPauseCount()).toBe(0);
    expect(session.isPaused()).toBe(false);

    await expect(navigation.transitionToExit("shop_to_street", failingLoader)).rejects.toBeInstanceOf(WorldNavigationError);
    expect(session.isPaused()).toBe(false);
    expect(session.getPauseCount()).toBe(0);
    expect(navigation.getLocationSnapshot()).toEqual(before);
  });

  it("M14 暂停期间停止角色移动并清速度，恢复后从静止重新起步", () => {
    const { session, navigation } = createNavigation();
    const token = session.acquirePause("manual");
    const pausedMove = navigation.movePlayer({ x: 1, y: 0 }, 1);
    expect(pausedMove.movedDistance).toBe(0);
    expect(pausedMove.position).toEqual({ x: 480, y: 150 });
    expect(pausedMove.facing).toBe("down");
    expect(navigation.getPlayerMotionState().velocity).toEqual({ x: 0, y: 0 });
    session.releasePause(token);
    const resumed = drivePlayer(navigation, { x: 1, y: 0 }, 0.5);
    expect(resumed.position.x).toBeCloseTo(480 + 59.9111111111111, 6);
    expect(resumed.position.y).toBe(150);
    expect(resumed.facing).toBe("right");
    expect(resumed.movedDistance).toBeGreaterThan(0);
  });

  it("M15 玩家位置是可序列化逻辑状态，JSON 往返不丢区域/位置/朝向", () => {
    const { navigation } = createNavigation();
    const moved = drivePlayer(navigation, { x: 0, y: -1 }, 0.5);
    expect(moved.position.y).toBeCloseTo(150 - 59.9111111111111, 6);
    const snapshot = navigation.getLocationSnapshot();
    const json = JSON.stringify(snapshot);
    const restored = PlayerLocationState.fromSnapshot(JSON.parse(json) as unknown);
    expect(restored.toSnapshot()).toEqual(snapshot);
    expect(snapshot.regionId).toBe("scene_shop");
    expect(snapshot.facing).toBe("down");
    expect(snapshot.position.x).toBe(480);
    expect(snapshot.position.y).toBeCloseTo(150 - 59.9111111111111, 6);
    (snapshot.position as { x: number }).x = 0;
    expect(restored.getPosition().x).toBe(480);
    expect(restored.getPosition().y).toBeCloseTo(150 - 59.9111111111111, 6);
  });

  it("镜头：大地图跟随并夹边，小地图居中，切图后镜头直接按新出生点计算", async () => {
    const shop = TEST_REGION_REGISTRY.get("scene_shop");
    const street = TEST_REGION_REGISTRY.get("scene_old_street");
    const market = TEST_REGION_REGISTRY.get("scene_market");
    expect(computeCameraCenter(shop, { x: 10, y: 10 })).toEqual({ x: 480, y: 352 });
    expect(computeCameraCenter(street, { x: 170, y: 520 })).toEqual({ x: 640, y: 520 });
    expect(computeCameraCenter(street, { x: 1000, y: 500 })).toEqual({ x: 1000, y: 500 });
    // TASK-012A：老街世界高 1536（64×48）；纵向可滚动到 1536-360=1176，不再在 664 处提前夹边。
    expect(computeCameraCenter(street, { x: 1880, y: 1000 })).toEqual({ x: 1408, y: 1000 });
    expect(computeCameraCenter(market, { x: 145, y: 416 })).toEqual({ x: 640, y: 416 });
    expect(computeCameraCenter(market, { x: 1200, y: 800 })).toEqual({ x: 704, y: 472 });
    // FIXED_WIDTH 长屏横屏手机可见高度更矮：镜头纵向夹边必须按真实视口计算。
    expect(computeCameraCenter(shop, { x: 480, y: 150 }, { width: 1280, height: 592 })).toEqual({
      x: 480,
      y: 296,
    });
    expect(computeCameraCenter(shop, { x: 480, y: 600 }, { width: 1280, height: 592 })).toEqual({
      x: 480,
      y: 408,
    });

    const { session, navigation } = createNavigation();
    const loader = { async loadScene() {} };
    await navigation.transitionToExit("shop_to_street", loader);
    expect(computeCameraCenter(navigation.getCurrentRegion(), navigation.getLocationSnapshot().position)).toEqual({
      x: 704,
      y: 856,
    });
    expect(session.getPauseCount()).toBe(0);
  });
});

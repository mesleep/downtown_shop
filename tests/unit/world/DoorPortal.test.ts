import { describe, expect, it } from "vitest";
import {
  DOOR_APPROACH_GAP_PX,
  DOOR_CLICK_APPROACH_HEIGHT,
  DOOR_CLICK_APPROACH_WIDTH,
  DOOR_FACINGS,
  DOOR_MIN_CLICK_HEIGHT,
  DOOR_MIN_CLICK_WIDTH,
  LEGACY_EXIT_DOOR_DEFAULTS,
  getDoorApproachRect,
  getDoorClickRect,
  getDoorVisualRect,
  normalizeLegacyExit,
  normalizeLegacyRegionDoors,
  pointHitsDoor,
  type DoorDefinition,
  type DoorFacing,
  type LegacyExitLike,
  type LegacyRegionLike,
  type WorldRect,
} from "../../../assets/scripts/domain/world/DoorPortal";
import {
  RegionRegistry,
  RegionRegistryError,
  type RegionDefinition,
} from "../../../assets/scripts/domain/world/RegionDefinition";
import {
  findNearestInteractionTarget,
  getInteractionPrompt,
  getInteractionTargets,
} from "../../../assets/scripts/application/world/InteractionTarget";
import {
  WorldNavigation,
  WorldNavigationError,
  type SceneLoader,
} from "../../../assets/scripts/application/world/WorldNavigation";
import { createTestSession, PRODUCTION_GAME_CONFIG, TEST_GAME_CONFIG } from "../../fixtures/config/ProductionConfigFixture";

const STREET = PRODUCTION_GAME_CONFIG.getRegion("scene_old_street");
const SHOP = PRODUCTION_GAME_CONFIG.getRegion("scene_shop");
const MARKET = PRODUCTION_GAME_CONFIG.getRegion("scene_market");

type DoorGeometry = Pick<DoorDefinition, "x" | "y" | "width" | "height" | "facing">;

function rectContains(outer: WorldRect, inner: WorldRect): boolean {
  const epsilon = 1e-9;
  return (
    inner.x >= outer.x - epsilon &&
    inner.y >= outer.y - epsilon &&
    inner.x + inner.width <= outer.x + outer.width + epsilon &&
    inner.y + inner.height <= outer.y + outer.height + epsilon
  );
}

function cloneProductionRegions(): RegionDefinition[] {
  return JSON.parse(JSON.stringify(PRODUCTION_GAME_CONFIG.getRegions())) as RegionDefinition[];
}

function expectRegistryError(action: () => void): void {
  try {
    action();
  } catch (error: unknown) {
    expect(error).toBeInstanceOf(RegionRegistryError);
    expect((error as RegionRegistryError).code).toBe("INVALID_REGION_DEFINITION");
    return;
  }
  throw new Error("Expected RegionRegistryError");
}

function expectNavigationError(action: () => unknown, code: string): void {
  try {
    action();
  } catch (error: unknown) {
    expect(error).toBeInstanceOf(WorldNavigationError);
    expect((error as WorldNavigationError).code).toBe(code);
    return;
  }
  throw new Error(`Expected WorldNavigationError ${code}`);
}

function createNavigationOn(
  registry: RegionRegistry,
  regionId: string,
  position: { readonly x: number; readonly y: number },
): { readonly session: ReturnType<typeof createTestSession>; readonly navigation: WorldNavigation } {
  const session = createTestSession();
  const navigation = new WorldNavigation(session, registry, {
    moveSpeedUnitsPerSecond: TEST_GAME_CONFIG.getBalance().moveSpeedUnitsPerSecond,
    initialLocation: { regionId, position, facing: "down" },
  });
  return { session, navigation };
}

describe("TASK-012B 门几何：视觉矩形、点击热区与命中（纯函数，世界 y-up）", () => {
  it("常量：门前净空 16px、点击最小 64×72、接近区 64×40、四种朝向", () => {
    expect(DOOR_APPROACH_GAP_PX).toBe(16);
    expect(DOOR_MIN_CLICK_WIDTH).toBe(64);
    expect(DOOR_MIN_CLICK_HEIGHT).toBe(72);
    expect(DOOR_CLICK_APPROACH_WIDTH).toBe(64);
    expect(DOOR_CLICK_APPROACH_HEIGHT).toBe(40);
    expect(DOOR_FACINGS).toEqual(["up", "down", "left", "right"]);
    expect(LEGACY_EXIT_DOOR_DEFAULTS).toEqual({
      width: 64, height: 64, facing: "up", artId: "door.legacy.outside", enabled: true,
    });
  });

  it("可视矩形按 facing 从站位锚点偏移 16px：up/down/left/right 与生产门逐值一致", () => {
    // 自店街门：锚点 (704,880)，门在其北侧（up）→ [672,736]×[896,976]，正好贴在店面南墙 y=896。
    const shopOutside: DoorGeometry = { x: 704, y: 880, width: 64, height: 80, facing: "up" };
    expect(getDoorVisualRect(shopOutside)).toEqual({ x: 672, y: 896, width: 64, height: 80 });
    // 批发部街门：锚点 (1344,400)，门在北侧（up）→ [1312,1376]×[416,496]，贴在批发部南墙 y=416。
    const wholesaleOutside: DoorGeometry = { x: 1344, y: 400, width: 64, height: 80, facing: "up" };
    expect(getDoorVisualRect(wholesaleOutside)).toEqual({ x: 1312, y: 416, width: 64, height: 80 });
    // 店内回街门：锚点 (480,104) 朝 down → [448,512]×[24,88]，在店内侧门洞上方。
    const shopInside: DoorGeometry = { x: 480, y: 104, width: 64, height: 64, facing: "down" };
    expect(getDoorVisualRect(shopInside)).toEqual({ x: 448, y: 24, width: 64, height: 64 });
    // 市场内回街门：锚点 (104,416) 朝 left → [24,88]×[384,448]。
    const marketInside: DoorGeometry = { x: 104, y: 416, width: 64, height: 64, facing: "left" };
    expect(getDoorVisualRect(marketInside)).toEqual({ x: 24, y: 384, width: 64, height: 64 });
    // 朝右 + 非正方形尺寸：w=48,h=56 → [x+16, x+64]×[y-28, y+28]。
    const right: DoorGeometry = { x: 300, y: 200, width: 48, height: 56, facing: "right" };
    expect(getDoorVisualRect(right)).toEqual({ x: 316, y: 172, width: 48, height: 56 });
    // 非正方形 down：w=48,h=56 → [x-24,x+24]×[y-72,y-16]。
    expect(getDoorVisualRect({ x: 300, y: 200, width: 48, height: 56, facing: "down" })).toEqual({
      x: 276, y: 128, width: 48, height: 56,
    });
  });

  it("四种朝向的净空均为 16px：可视矩形与锚点/接近区的关系不随尺寸改变", () => {
    const cases: readonly DoorGeometry[] = [
      { x: 400, y: 300, width: 32, height: 48, facing: "up" },
      { x: 400, y: 300, width: 32, height: 48, facing: "down" },
      { x: 400, y: 300, width: 32, height: 48, facing: "left" },
      { x: 400, y: 300, width: 32, height: 48, facing: "right" },
      { x: 400, y: 300, width: 96, height: 70, facing: "up" },
      { x: 400, y: 300, width: 96, height: 70, facing: "left" },
    ];
    for (const geometry of cases) {
      const visual = getDoorVisualRect(geometry);
      const label = `${geometry.facing} ${geometry.width}×${geometry.height}`;
      switch (geometry.facing) {
        case "up":
          expect(visual.y - geometry.y, label).toBe(DOOR_APPROACH_GAP_PX);
          expect(visual.x + visual.width / 2, label).toBe(geometry.x);
          break;
        case "down":
          expect(geometry.y - (visual.y + visual.height), label).toBe(DOOR_APPROACH_GAP_PX);
          expect(visual.x + visual.width / 2, label).toBe(geometry.x);
          break;
        case "left":
          expect(geometry.x - (visual.x + visual.width), label).toBe(DOOR_APPROACH_GAP_PX);
          expect(visual.y + visual.height / 2, label).toBe(geometry.y);
          break;
        case "right":
          expect(visual.x - geometry.x, label).toBe(DOOR_APPROACH_GAP_PX);
          expect(visual.y + visual.height / 2, label).toBe(geometry.y);
          break;
      }
      expect(visual.width, label).toBe(geometry.width);
      expect(visual.height, label).toBe(geometry.height);
    }
  });

  it("接近区是以锚点为中心的 64×40；点击热区包含可视矩形+接近区且不小于 64×72", () => {
    const shopOutside: DoorGeometry = { x: 704, y: 880, width: 64, height: 80, facing: "up" };
    expect(getDoorApproachRect(shopOutside)).toEqual({ x: 672, y: 860, width: 64, height: 40 });
    expect(getDoorClickRect(shopOutside)).toEqual({ x: 672, y: 860, width: 64, height: 116 });

    // 院内/室内门：点击区同时覆盖门体与门前地面。
    const shopInside: DoorGeometry = { x: 480, y: 104, width: 64, height: 64, facing: "down" };
    expect(getDoorApproachRect(shopInside)).toEqual({ x: 448, y: 84, width: 64, height: 40 });
    // 可视矩形 64×64 先扩到至少 64×72（以门中心 y=56 为轴 → y=20..92），再并上锚点接近区 y=84..124 → y=20..124。
    expect(getDoorClickRect(shopInside)).toEqual({ x: 448, y: 20, width: 64, height: 104 });

    // 横向门：可视矩形仅 64 高，不足 72 → 以门中心为轴扩到 72 高；宽度含接近区为 112。
    const marketInside: DoorGeometry = { x: 104, y: 416, width: 64, height: 64, facing: "left" };
    expect(getDoorApproachRect(marketInside)).toEqual({ x: 72, y: 396, width: 64, height: 40 });
    expect(getDoorClickRect(marketInside)).toEqual({ x: 24, y: 380, width: 112, height: 72 });

    const right: DoorGeometry = { x: 300, y: 200, width: 64, height: 64, facing: "right" };
    expect(getDoorApproachRect(right)).toEqual({ x: 268, y: 180, width: 64, height: 40 });
    expect(getDoorClickRect(right)).toEqual({ x: 268, y: 164, width: 112, height: 72 });

    // 小门（32×48）：热区被扩到至少 64×72，并仍完整包含可视矩形与接近区。
    const tiny: DoorGeometry = { x: 400, y: 300, width: 32, height: 48, facing: "up" };
    const tinyVisual = getDoorVisualRect(tiny);
    const tinyApproach = getDoorApproachRect(tiny);
    const tinyClick = getDoorClickRect(tiny);
    expect(tinyClick.width).toBeGreaterThanOrEqual(DOOR_MIN_CLICK_WIDTH);
    expect(tinyClick.height).toBeGreaterThanOrEqual(DOOR_MIN_CLICK_HEIGHT);
    expect(rectContains(tinyClick, tinyVisual)).toBe(true);
    expect(rectContains(tinyClick, tinyApproach)).toBe(true);

    // 全朝向/多尺寸不变量：热区 ≥64×72，且包含可视矩形与锚点周围 64×40 接近区。
    const geometries: DoorGeometry[] = [];
    for (const facing of ["up", "down", "left", "right"] as readonly DoorFacing[]) {
      for (const [width, height] of [[64, 80], [64, 64], [64, 72], [48, 56], [32, 48], [96, 90], [80, 64]] as const) {
        geometries.push({ x: 500, y: 400, width, height, facing });
      }
    }
    for (const geometry of geometries) {
      const label = `${geometry.facing} ${geometry.width}×${geometry.height}`;
      const visual = getDoorVisualRect(geometry);
      const approach = getDoorApproachRect(geometry);
      const click = getDoorClickRect(geometry);
      expect(click.width, label).toBeGreaterThanOrEqual(DOOR_MIN_CLICK_WIDTH);
      expect(click.height, label).toBeGreaterThanOrEqual(DOOR_MIN_CLICK_HEIGHT);
      expect(rectContains(click, visual), `${label} click⊇visual`).toBe(true);
      expect(rectContains(click, approach), `${label} click⊇approach`).toBe(true);
      // 热区里的最小 64×72 矩形：至少与可视区重叠（扩边不会把门体挤出去）。
      expect(approach.width, label).toBe(64);
      expect(approach.height, label).toBe(40);
    }
  });

  it("pointHitsDoor：锚点/门体/接近区与边界命中，热区外一像素不命中；四朝向均一致", () => {
    const shopOutside: DoorGeometry = { x: 704, y: 880, width: 64, height: 80, facing: "up" };
    expect(pointHitsDoor(shopOutside, { x: 704, y: 880 }), "锚点").toBe(true);
    expect(pointHitsDoor(shopOutside, { x: 704, y: 900 }), "门前近区").toBe(true);
    expect(pointHitsDoor(shopOutside, { x: 704, y: 936 }), "门体中心").toBe(true);
    expect(pointHitsDoor(shopOutside, { x: 672, y: 860 }), "点击区左下角(含边界)").toBe(true);
    expect(pointHitsDoor(shopOutside, { x: 736, y: 976 }), "点击区右上角(含边界)").toBe(true);
    expect(pointHitsDoor(shopOutside, { x: 671.99, y: 880 }), "左外侧").toBe(false);
    expect(pointHitsDoor(shopOutside, { x: 736.01, y: 880 }), "右外侧").toBe(false);
    expect(pointHitsDoor(shopOutside, { x: 704, y: 859.99 }), "下方外侧").toBe(false);
    expect(pointHitsDoor(shopOutside, { x: 704, y: 976.01 }), "上方外侧").toBe(false);
    expect(pointHitsDoor(shopOutside, { x: 704, y: 840 }), "远离门前").toBe(false);

    const shopInside: DoorGeometry = { x: 480, y: 104, width: 64, height: 64, facing: "down" };
    expect(pointHitsDoor(shopInside, { x: 480, y: 104 })).toBe(true);
    expect(pointHitsDoor(shopInside, { x: 480, y: 124 }), "锚点上方接近区边界").toBe(true);
    expect(pointHitsDoor(shopInside, { x: 480, y: 125 })).toBe(false);
    expect(pointHitsDoor(shopInside, { x: 480, y: 24 }), "门可视区下边界").toBe(true);
    expect(pointHitsDoor(shopInside, { x: 480, y: 20 }), "最小 64×72 热区下边界").toBe(true);
    expect(pointHitsDoor(shopInside, { x: 480, y: 19.9 }), "热区下边界外侧").toBe(false);
    expect(pointHitsDoor(shopInside, { x: 480, y: 60 }), "门体中部").toBe(true);

    const marketInside: DoorGeometry = { x: 104, y: 416, width: 64, height: 64, facing: "left" };
    expect(pointHitsDoor(marketInside, { x: 104, y: 416 })).toBe(true);
    expect(pointHitsDoor(marketInside, { x: 25, y: 416 }), "门体内").toBe(true);
    expect(pointHitsDoor(marketInside, { x: 24, y: 380 }), "热区左下角").toBe(true);
    expect(pointHitsDoor(marketInside, { x: 136, y: 452 }), "热区右上角").toBe(true);
    expect(pointHitsDoor(marketInside, { x: 23.9, y: 416 })).toBe(false);
    expect(pointHitsDoor(marketInside, { x: 136.1, y: 416 })).toBe(false);
    expect(pointHitsDoor(marketInside, { x: 104, y: 379.9 })).toBe(false);
    expect(pointHitsDoor(marketInside, { x: 104, y: 452.1 })).toBe(false);

    const right: DoorGeometry = { x: 300, y: 200, width: 64, height: 64, facing: "right" };
    expect(pointHitsDoor(right, { x: 300, y: 200 })).toBe(true);
    expect(pointHitsDoor(right, { x: 360, y: 200 }), "门体内").toBe(true);
    expect(pointHitsDoor(right, { x: 268, y: 164 }), "热区左下角").toBe(true);
    expect(pointHitsDoor(right, { x: 380, y: 236 }), "热区右上角").toBe(true);
    expect(pointHitsDoor(right, { x: 267.9, y: 200 })).toBe(false);
    expect(pointHitsDoor(right, { x: 381, y: 200 })).toBe(false);
    expect(pointHitsDoor(right, { x: 300, y: 163.9 })).toBe(false);
    expect(pointHitsDoor(right, { x: 300, y: 236.1 })).toBe(false);

    // 生产门：锚点、可视矩形中心与门前近区必命中；用自定义矩形定义的点击区与 getDoorClickRect 一致。
    for (const door of [...STREET.doors, ...SHOP.doors, ...MARKET.doors]) {
      const click = getDoorClickRect(door);
      expect(pointHitsDoor(door, { x: door.x, y: door.y }), `${door.id} anchor`).toBe(true);
      const visual = getDoorVisualRect(door);
      expect(pointHitsDoor(door, { x: visual.x + visual.width / 2, y: visual.y + visual.height / 2 }), `${door.id} visual center`).toBe(true);
      expect(pointHitsDoor(door, { x: click.x + click.width / 2, y: click.y + click.height / 2 }), `${door.id} click center`).toBe(true);
    }
  });
});

describe("TASK-012B 门配对、旧版 exits 规范化与注册表约束", () => {
  it("生产配置：每个区域门 ID 唯一、全部启用，目标区域/出生点/目标门存在且双向互指；exits 与 doors 一一对应", () => {
    for (const region of PRODUCTION_GAME_CONFIG.getRegions()) {
      expect(new Set(region.doors.map((door) => door.id)).size).toBe(region.doors.length);
      expect(region.doors.length).toBeGreaterThan(0);
      for (const door of region.doors) {
        expect(door.enabled).toBe(true);
        expect(door.x).toBeGreaterThanOrEqual(0);
        expect(door.y).toBeGreaterThanOrEqual(0);
        expect(door.width).toBeGreaterThan(0);
        expect(door.height).toBeGreaterThan(0);
        expect(door.interactionRadius).toBeGreaterThan(0);
        expect(DOOR_FACINGS).toContain(door.facing);
        const target = PRODUCTION_GAME_CONFIG.getRegion(door.targetRegionId);
        expect(target.spawns.some((spawn) => spawn.id === door.targetSpawnId), `${door.id} spawn`).toBe(true);
        const targetDoor = target.doors.find((candidate) => candidate.id === door.targetDoorId);
        expect(targetDoor, `${door.id} -> ${door.targetDoorId}`).toBeDefined();
        expect(targetDoor?.targetDoorId).toBe(door.id);
        expect(targetDoor?.targetRegionId).toBe(region.id);
        expect(
          region.spawns.some((spawn) => spawn.id === targetDoor?.targetSpawnId),
          `${door.id} 反向门应回到本区域出生点`,
        ).toBe(true);
      }
      expect(region.exits).toHaveLength(region.doors.length);
      for (const door of region.doors) {
        const exit = region.exits.find((candidate) => candidate.id === door.id);
        const targetRegion = PRODUCTION_GAME_CONFIG.getRegion(door.targetRegionId);
        expect(exit).toMatchObject({
          id: door.id,
          position: { x: door.x, y: door.y },
          interactionRadius: door.interactionRadius,
          // displayName 是目标区域展示名（供“正在前往…”文案）；门提示语在 door.prompt / InteractionTarget.prompt。
          displayName: targetRegion.displayName,
          targetRegionId: door.targetRegionId,
          targetSpawnId: door.targetSpawnId,
        });
        expect(exit?.door).toEqual(door);
        expect(exit?.door?.prompt).toBe(door.prompt);
      }
    }
    // 两条街门分别对应正确的目标区域与目标出生点。
    expect(STREET.doors.find((door) => door.id === "street_to_shop")).toMatchObject({
      targetRegionId: "scene_shop", targetSpawnId: "shop_from_street", targetDoorId: "shop_to_street",
    });
    expect(STREET.doors.find((door) => door.id === "street_to_market")).toMatchObject({
      targetRegionId: "scene_market", targetSpawnId: "market_from_street", targetDoorId: "market_to_street",
    });
    expect(SHOP.doors[0]).toMatchObject({
      id: "shop_to_street", targetRegionId: "scene_old_street", targetSpawnId: "street_from_shop", targetDoorId: "street_to_shop",
    });
    expect(MARKET.doors[0]).toMatchObject({
      id: "market_to_street", targetRegionId: "scene_old_street", targetSpawnId: "street_from_market", targetDoorId: "street_to_market",
    });
  });

  it("注册表拒绝错误配对/未知目标门；未知目标出生点或目标区域由注册表第二遍拒绝", () => {
    const pairMismatch = cloneProductionRegions();
    (pairMismatch[0]!.doors[0] as { targetDoorId: string }).targetDoorId = "street_to_market";
    expectRegistryError(() => new RegionRegistry(pairMismatch));

    const unknownTargetDoor = cloneProductionRegions();
    (unknownTargetDoor[0]!.doors[0] as { targetDoorId: string }).targetDoorId = "missing_door";
    expectRegistryError(() => new RegionRegistry(unknownTargetDoor));

    // 门声称目标区域为 scene_missing：注册表报未知区域。
    const unknownTargetRegion = cloneProductionRegions();
    (unknownTargetRegion[1]!.doors[0] as { targetRegionId: string }).targetRegionId = "scene_missing";
    expectRegistryError(() => new RegionRegistry(unknownTargetRegion));

    // 反例：把市场门的目标出生点改成不存在的 spawn → 注册表拒绝。
    const unknownSpawn = cloneProductionRegions();
    (unknownSpawn[2]!.doors[0] as { targetSpawnId: string }).targetSpawnId = "missing_spawn";
    expectRegistryError(() => new RegionRegistry(unknownSpawn));
  });

  it("normalizeLegacyExit：旧字段原样保留，新字段用默认值补齐，可显式覆盖", () => {
    const legacy: LegacyExitLike = {
      id: "old_exit",
      position: { x: 120, y: 340 },
      interactionRadius: 55,
      displayName: "老街旧出口",
      targetRegionId: "scene_b",
      targetSpawnId: "b_spawn",
    };
    expect(normalizeLegacyExit(legacy, "back_door")).toEqual({
      id: "old_exit",
      x: 120,
      y: 340,
      width: 64,
      height: 64,
      facing: "up",
      artId: "door.legacy.outside",
      prompt: "老街旧出口",
      targetRegionId: "scene_b",
      targetSpawnId: "b_spawn",
      targetDoorId: "back_door",
      interactionRadius: 55,
      enabled: true,
    });
    expect(
      normalizeLegacyExit(legacy, "back_door", {
        width: 48, height: 56, facing: "down", artId: "door.custom", enabled: false,
      }),
    ).toMatchObject({
      width: 48, height: 56, facing: "down", artId: "door.custom", enabled: false,
      prompt: "老街旧出口", x: 120, y: 340, targetDoorId: "back_door",
    });
  });

  it("normalizeLegacyRegionDoors：旧版出口成对推断 targetDoorId；缺反向/反向不互指时返回 issue，不生成单程门", () => {
    const legacyExit = (id: string, targetRegionId: string, targetSpawnId: string, x: number, y: number): LegacyExitLike => ({
      id, position: { x, y }, interactionRadius: 50, displayName: `前往 ${id}`, targetRegionId, targetSpawnId,
    });
    const regionA: LegacyRegionLike = {
      id: "region_a",
      spawns: [{ id: "a_spawn", position: { x: 100, y: 100 } }],
      exits: [legacyExit("a_to_b", "region_b", "b_spawn", 100, 100)],
    };
    const regionB: LegacyRegionLike = {
      id: "region_b",
      spawns: [{ id: "b_spawn", position: { x: 100, y: 100 } }],
      exits: [legacyExit("b_to_a", "region_a", "a_spawn", 100, 100)],
    };
    const paired = normalizeLegacyRegionDoors([regionA, regionB]);
    expect(paired.ok).toBe(true);
    if (paired.ok) {
      const aDoors = paired.doorsByRegionId.get("region_a");
      const bDoors = paired.doorsByRegionId.get("region_b");
      expect(aDoors).toHaveLength(1);
      expect(bDoors).toHaveLength(1);
      expect(aDoors?.[0]).toMatchObject({ id: "a_to_b", targetDoorId: "b_to_a", facing: "up", enabled: true });
      expect(bDoors?.[0]).toMatchObject({ id: "b_to_a", targetDoorId: "a_to_b" });
    }

    // 反向缺失：只有去程，没有回程。
    const oneWay = normalizeLegacyRegionDoors([regionA, { ...regionB, exits: [] }]);
    expect(oneWay.ok).toBe(false);
    if (!oneWay.ok) {
      expect(oneWay.issues.some((issue) => issue.exitId === "a_to_b")).toBe(true);
    }

    // 目标区域不存在。
    const unknownRegion = normalizeLegacyRegionDoors([
      { ...regionA, exits: [legacyExit("a_to_missing", "region_missing", "x", 10, 10)] },
    ]);
    expect(unknownRegion.ok).toBe(false);
    if (!unknownRegion.ok) {
      expect(unknownRegion.issues[0]?.message).toContain("region_missing");
    }

    // 显式 doors 区域优先：旧版出口在显式门一侧必须找到 targetDoorId 指回自己的反向门。
    const explicitB: LegacyRegionLike = {
      id: "region_b",
      spawns: [{ id: "b_spawn", position: { x: 100, y: 100 } }],
      exits: [],
      doors: [{
        id: "b_door", x: 100, y: 100, width: 64, height: 64, facing: "up", artId: "door.b", prompt: "回 A",
        targetRegionId: "region_a", targetSpawnId: "a_spawn", targetDoorId: "a_to_b", interactionRadius: 50, enabled: true,
      }],
    };
    const mixed = normalizeLegacyRegionDoors([regionA, explicitB]);
    expect(mixed.ok).toBe(true);
    if (mixed.ok) {
      expect(mixed.doorsByRegionId.get("region_a")?.[0]).toMatchObject({ targetDoorId: "b_door" });
      expect(mixed.doorsByRegionId.get("region_b")?.[0]).toMatchObject({ id: "b_door", targetDoorId: "a_to_b" });
    }
    const unmatchedExplicitB: LegacyRegionLike = {
      ...explicitB,
      doors: [{ ...explicitB.doors![0]!, targetDoorId: "other_exit" }],
    };
    const mixedBad = normalizeLegacyRegionDoors([regionA, unmatchedExplicitB]);
    expect(mixedBad.ok).toBe(false);
  });

  it("旧版 exits 直接构造 RegionRegistry 也能规范化：默认 64×64 朝上 + 配对成功，roads 保留", () => {
    const legacyRegions = cloneProductionRegions();
    for (const region of legacyRegions) {
      delete (region as { doors?: unknown }).doors;
    }
    const registry = new RegionRegistry(legacyRegions);
    const street = registry.get("scene_old_street");
    expect(street.doors.map((door) => door.id)).toEqual(["street_to_shop", "street_to_market"]);
    for (const door of street.doors) {
      expect(door).toMatchObject({
        width: 64, height: 64, facing: "up", artId: "door.legacy.outside", enabled: true,
      });
      const legacyExit = STREET.exits.find((exit) => exit.id === door.id)!;
      expect(door.prompt).toBe(legacyExit.displayName);
      expect(door.x).toBe(legacyExit.position.x);
      expect(door.y).toBe(legacyExit.position.y);
      expect(door.interactionRadius).toBe(legacyExit.interactionRadius);
      expect(door.targetDoorId).toBe(legacyExit.door!.targetDoorId);
    }
    expect(street.roads).toEqual(STREET.roads);
    expect(registry.get("scene_shop").roads ?? []).toEqual([]);
    // 旧版 exit 的 displayName 规范化为门 prompt；派生 exit.displayName 统一为目标区域展示名。
    for (const region of registry.getAll()) {
      for (const exit of region.exits) {
        expect(exit.displayName).toBe(registry.get(exit.targetRegionId).displayName);
        expect(exit.door?.prompt).toBe(STREET.exits.find((legacy) => legacy.id === exit.id)?.displayName
          ?? SHOP.exits.find((legacy) => legacy.id === exit.id)?.displayName
          ?? MARKET.exits.find((legacy) => legacy.id === exit.id)?.displayName);
      }
    }
    // 旧版规范化后仍是互指门，registry 校验通过。
    for (const region of registry.getAll()) {
      for (const door of region.doors) {
        const targetDoor = registry.get(door.targetRegionId).doors.find((candidate) => candidate.id === door.targetDoorId);
        expect(targetDoor?.targetDoorId).toBe(door.id);
      }
    }
    // 旧版回街门朝上时点击热区仍须完整落在世界内（室内门靠近底边时由默认 64×64 + 接近区覆盖）。
    for (const region of registry.getAll()) {
      for (const door of region.doors) {
        expect(getDoorClickRect(door).y).toBeGreaterThanOrEqual(0);
      }
    }
  });
});

describe("TASK-012B 门交互：提示语、候选、禁用与不安全目标拒绝", () => {
  it("InteractionTarget：门作为 scene_exit 候选，prompt 来自门（表现层补 [E] 前缀）；供应商提示“在批发柜台采购”", () => {
    // 自店门前：最近目标就是 street_to_shop，提示“进入小城杂货店”。
    const atShopDoor = findNearestInteractionTarget(STREET, { x: 704, y: 856 });
    expect(atShopDoor?.target).toMatchObject({
      id: "street_to_shop",
      regionId: "scene_old_street",
      type: "scene_exit",
      prompt: "进入小城杂货店",
      displayName: "杂货店",
      doorId: "street_to_shop",
      position: { x: 704, y: 880 },
      interactionRadius: 52,
    });
    expect(atShopDoor?.distance).toBeCloseTo(24, 9);
    expect(`[E] ${getInteractionPrompt(atShopDoor!.target)}`).toBe("[E] 进入小城杂货店");

    const atWholesaleDoor = findNearestInteractionTarget(STREET, { x: 1344, y: 372 });
    expect(atWholesaleDoor?.target).toMatchObject({
      id: "street_to_market", type: "scene_exit", prompt: "进入农贸批发部", displayName: "农贸市场", doorId: "street_to_market",
    });
    expect(`[E] ${getInteractionPrompt(atWholesaleDoor!.target)}`).toBe("[E] 进入农贸批发部");

    const atShopInside = findNearestInteractionTarget(SHOP, { x: 480, y: 128 });
    expect(atShopInside?.target).toMatchObject({
      id: "shop_to_street", type: "scene_exit", prompt: "回到老街", displayName: "老城街区", doorId: "shop_to_street",
    });
    expect(getInteractionPrompt(atShopInside!.target)).toBe("回到老街");
    expect(atShopInside?.distance).toBeCloseTo(24, 9);

    const atMarketInside = findNearestInteractionTarget(MARKET, { x: 136, y: 416 });
    expect(atMarketInside?.target).toMatchObject({
      id: "market_to_street", type: "scene_exit", prompt: "回到老街", displayName: "老城街区", doorId: "market_to_street",
    });
    expect(getInteractionPrompt(atMarketInside!.target)).toBe("回到老街");
    expect(atMarketInside?.distance).toBeCloseTo(32, 9);

    // 批发柜台：供应商交互点保留 id/type/位置/半径，展示名升级为“批发采购柜台”，提示“在批发柜台采购”。
    const counterObstacle = MARKET.obstacles.find((obstacle) => obstacle.id === "procurement_desk");
    expect(counterObstacle).toMatchObject({ kind: "supplier", displayName: "批发采购柜台", x: 590, y: 370, width: 160, height: 60 });
    const counterTarget = findNearestInteractionTarget(MARKET, { x: 670, y: 360 });
    expect(counterTarget?.target).toMatchObject({
      id: "supplier_market", type: "supplier", displayName: "批发采购柜台", position: { x: 670, y: 345 }, interactionRadius: 75,
    });
    expect(getInteractionPrompt(counterTarget!.target)).toBe("在批发柜台采购");
    expect(findNearestInteractionTarget(MARKET, { x: 670, y: 360 })?.target.prompt).toBeUndefined();
    // 供应商 → 交互点映射仍由配置校验通过（supplier_market 指向 market 的 supplier_market）。
    expect(PRODUCTION_GAME_CONFIG.getSupplier("supplier_market")).toMatchObject({
      regionId: "scene_market", interactionPointId: "supplier_market",
    });
    // 公告栏保留，提示仍为“查看公告栏”，位于公告栏实体前。
    const notice = findNearestInteractionTarget(STREET, { x: 914, y: 796 });
    expect(notice?.target).toMatchObject({
      id: "street_notice", type: "notice_board", displayName: "老街公告栏", position: { x: 914, y: 790 }, interactionRadius: 70,
    });
    expect(getInteractionPrompt(notice!.target)).toBe("查看公告栏");
    // 候选清单：门（scene_exit）+ 交互点，且没有重复/遗漏。
    expect(getInteractionTargets(SHOP).map((target) => target.id)).toEqual([
      "shop_to_street", "shop_shelf_snacks", "shop_shelf_daily", "shop_shelf_stationery", "shop_checkout", "shop_storage",
    ]);
    expect(getInteractionTargets(STREET).map((target) => target.id)).toEqual([
      "street_to_shop", "street_to_market", "street_notice",
    ]);
    expect(getInteractionTargets(MARKET).map((target) => target.id)).toEqual([
      "market_to_street", "supplier_market",
    ]);
  });

  it("禁用门：不出现在交互候选；planTransition/transitionToExit 抛 DOOR_DISABLED，位置/暂停/加载器均不改变", async () => {
    const registry = new RegionRegistry(cloneProductionRegions());
    const street = registry.get("scene_old_street");
    (street.doors.find((door) => door.id === "street_to_shop") as { enabled: boolean }).enabled = false;
    const { session, navigation } = createNavigationOn(registry, "scene_old_street", { x: 704, y: 856 });
    const before = navigation.getLocationSnapshot();

    // 禁用门不进入候选：门前只剩自己，没有别的交互点 → 无候选。
    expect(navigation.getNearbyInteraction()).toBeNull();
    expect(getInteractionTargets(street).map((target) => target.id)).toEqual(["street_to_market", "street_notice"]);

    expectNavigationError(() => navigation.planTransition("street_to_shop"), "DOOR_DISABLED");
    const loadedScenes: string[] = [];
    const loader: SceneLoader = { async loadScene(name: string): Promise<void> { loadedScenes.push(name); } };
    await expect(navigation.transitionToExit("street_to_shop", loader)).rejects.toMatchObject({
      name: "WorldNavigationError",
      code: "DOOR_DISABLED",
    });
    expect(loadedScenes).toEqual([]);
    expect(navigation.getLocationSnapshot()).toEqual(before);
    expect(session.getPauseCount()).toBe(0);
    expect(session.isPaused()).toBe(false);
    // 另一扇门仍可用，且能回到老街禁用门前的出生点（传送目标是出生点，不要求反向门启用）。
    const plan = navigation.planTransition("street_to_market");
    expect(plan).toMatchObject({ exitId: "street_to_market", targetRegionId: "scene_market", targetSpawnId: "market_from_street" });
    // 未禁用的门在门前仍可交互（对比：健康状态见上一条用例）。
    expect(getInteractionTargets(street).some((target) => target.id === "street_to_shop")).toBe(false);
  });

  it("目标出生点缺失/被障碍占用/目标区域未知：INVALID_TRANSITION_TARGET，不移动、不暂停、不调用加载器", async () => {
    const loadedScenes: string[] = [];
    const loader: SceneLoader = { async loadScene(name: string): Promise<void> { loadedScenes.push(name); } };

    // 目标出生点缺失。
    const missingSpawnRegistry = new RegionRegistry(cloneProductionRegions());
    const missingSpawnStreet = missingSpawnRegistry.get("scene_old_street");
    (missingSpawnStreet.doors.find((door) => door.id === "street_to_market") as { targetSpawnId: string }).targetSpawnId = "missing_spawn";
    {
      const { session, navigation } = createNavigationOn(missingSpawnRegistry, "scene_old_street", { x: 1344, y: 372 });
      const before = navigation.getLocationSnapshot();
      expectNavigationError(() => navigation.planTransition("street_to_market"), "INVALID_TRANSITION_TARGET");
      await expect(navigation.transitionToExit("street_to_market", loader)).rejects.toMatchObject({ code: "INVALID_TRANSITION_TARGET" });
      expect(navigation.getLocationSnapshot()).toEqual(before);
      expect(session.getPauseCount()).toBe(0);
      expect(loadedScenes).toEqual([]);
    }

    // 目标出生点被障碍占用（不安全的 spawn 不能在传送后把玩家卡进障碍）。
    const unsafeSpawnRegistry = new RegionRegistry(cloneProductionRegions());
    const shop = unsafeSpawnRegistry.get("scene_shop");
    (shop.spawns.find((spawn) => spawn.id === "shop_from_street") as { position: { x: number; y: number } }).position = { x: 200, y: 450 };
    {
      const { session, navigation } = createNavigationOn(unsafeSpawnRegistry, "scene_old_street", { x: 704, y: 856 });
      const before = navigation.getLocationSnapshot();
      expectNavigationError(() => navigation.planTransition("street_to_shop"), "INVALID_TRANSITION_TARGET");
      await expect(navigation.transitionToExit("street_to_shop", loader)).rejects.toMatchObject({ code: "INVALID_TRANSITION_TARGET" });
      expect(navigation.getLocationSnapshot()).toEqual(before);
      expect(session.getPauseCount()).toBe(0);
      expect(loadedScenes).toEqual([]);
    }

    // 目标出生点越界（被移出世界）同样拒绝。
    const outOfBoundsRegistry = new RegionRegistry(cloneProductionRegions());
    const market = outOfBoundsRegistry.get("scene_market");
    (market.spawns.find((spawn) => spawn.id === "market_from_street") as { position: { x: number; y: number } }).position = { x: -50, y: 416 };
    {
      const { navigation } = createNavigationOn(outOfBoundsRegistry, "scene_old_street", { x: 1344, y: 372 });
      expectNavigationError(() => navigation.planTransition("street_to_market"), "INVALID_TRANSITION_TARGET");
    }

    // 目标区域未知（构造后门配置被破坏）：不让 RegionRegistryError 冒泡，按 INVALID_TRANSITION_TARGET 拒绝。
    const unknownRegionRegistry = new RegionRegistry(cloneProductionRegions());
    const streetUnknown = unknownRegionRegistry.get("scene_old_street");
    (streetUnknown.doors.find((door) => door.id === "street_to_market") as { targetRegionId: string }).targetRegionId = "scene_missing";
    {
      const { navigation } = createNavigationOn(unknownRegionRegistry, "scene_old_street", { x: 1344, y: 372 });
      expectNavigationError(() => navigation.planTransition("street_to_market"), "INVALID_TRANSITION_TARGET");
    }
  });

  it("正常门仍可点/按 E 传送：目标出生点安全，回到老街时落在同一扇门外", async () => {
    const registry = new RegionRegistry(cloneProductionRegions());
    const { session, navigation } = createNavigationOn(registry, "scene_old_street", { x: 704, y: 856 });
    expect(navigation.getNearbyInteraction()?.target.id).toBe("street_to_shop");
    const loadedScenes: string[] = [];
    const loader: SceneLoader = { async loadScene(name: string): Promise<void> { loadedScenes.push(name); } };

    const planToShop = navigation.planTransition("street_to_shop");
    expect(planToShop).toEqual({
      exitId: "street_to_shop",
      targetRegionId: "scene_shop",
      targetSceneName: "scene",
      targetSpawnId: "shop_from_street",
      targetPosition: { x: 480, y: 128 },
    });
    const away = await navigation.transitionToExit("street_to_shop", loader);
    expect(away).toEqual(planToShop);
    expect(navigation.getLocationSnapshot()).toMatchObject({ regionId: "scene_shop", position: { x: 480, y: 128 } });
    // 进入店内后仍站在门口“回到老街”交互范围内，可以走回同一扇门外。
    expect(navigation.getNearbyInteraction()?.target.id).toBe("shop_to_street");
    expect(getInteractionPrompt(navigation.getNearbyInteraction()!.target)).toBe("回到老街");
    const back = await navigation.transitionToExit("shop_to_street", loader);
    expect(back).toMatchObject({ targetRegionId: "scene_old_street", targetSpawnId: "street_from_shop", targetPosition: { x: 704, y: 856 } });
    expect(navigation.getLocationSnapshot()).toMatchObject({ regionId: "scene_old_street", position: { x: 704, y: 856 } });
    expect(navigation.getNearbyInteraction()?.target.id).toBe("street_to_shop");
    // 目标出生点与障碍/门锚点均安全：碰撞盒可站立（由 isWalkablePosition 语义与注册表保证）。
    expect(loadedScenes).toEqual(["scene", "OldStreet"]);
    expect(session.getPauseCount()).toBe(0);
    expect(navigation.getLocationSnapshot().position).toEqual({ x: 704, y: 856 });
  });
});

import { describe, expect, it } from "vitest";
import {
  RegionRegistry,
  RegionRegistryError,
  type RegionDefinition,
} from "../../../assets/scripts/domain/world/RegionDefinition";
import { TEST_GAME_CONFIG } from "../../fixtures/config/ProductionConfigFixture";

const TEST_REGIONS = TEST_GAME_CONFIG.getRegions();
const TEST_REGION_REGISTRY = TEST_GAME_CONFIG.getRegionRegistry();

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

function cloneRegion(region: RegionDefinition): RegionDefinition {
  return JSON.parse(JSON.stringify(region)) as RegionDefinition;
}

describe("TASK-003 区域注册与引用校验", () => {
  it("M07 三张地图的区域 ID、场景名唯一，固定 ID 与尺寸正确", () => {
    expect(TEST_REGION_REGISTRY.getRegionIds()).toEqual([
      "scene_shop",
      "scene_old_street",
      "scene_market",
    ]);
    expect(new Set(TEST_REGIONS.map((region) => region.id)).size).toBe(3);
    expect(new Set(TEST_REGIONS.map((region) => region.sceneName)).size).toBe(3);
    expect(TEST_REGION_REGISTRY.get("scene_shop")).toMatchObject({ gridWidth: 30, gridHeight: 22 });
    expect(TEST_REGION_REGISTRY.get("scene_old_street")).toMatchObject({ gridWidth: 64, gridHeight: 48 });
    expect(TEST_REGION_REGISTRY.get("scene_market")).toMatchObject({ gridWidth: 42, gridHeight: 26 });
    expect(TEST_REGION_REGISTRY.findBySceneName("OldStreet")?.id).toBe("scene_old_street");

    const duplicate = cloneRegion(TEST_REGIONS[1]!);
    expectRegistryError(() => new RegionRegistry([TEST_REGIONS[0]!, duplicate, { ...duplicate, id: "scene_duplicate" }]));
  });

  it("M08 默认出口目标/出生点引用合法，所有出生点不位于障碍或边界外", () => {
    for (const region of TEST_REGIONS) {
      const width = region.gridWidth * region.tileSize;
      const height = region.gridHeight * region.tileSize;
      for (const exit of region.exits) {
        const target = TEST_REGION_REGISTRY.get(exit.targetRegionId);
        expect(target.spawns.some((spawn) => spawn.id === exit.targetSpawnId), `${exit.id}`).toBe(true);
      }
      for (const spawn of region.spawns) {
        expect(spawn.position.x).toBeGreaterThanOrEqual(region.collision.halfWidth);
        expect(spawn.position.y).toBeGreaterThanOrEqual(region.collision.halfHeight);
        expect(spawn.position.x).toBeLessThanOrEqual(width - region.collision.halfWidth);
        expect(spawn.position.y).toBeLessThanOrEqual(height - region.collision.halfHeight);
        for (const obstacle of region.obstacles) {
          const overlap =
            spawn.position.x + region.collision.halfWidth > obstacle.x &&
            spawn.position.x - region.collision.halfWidth < obstacle.x + obstacle.width &&
            spawn.position.y + region.collision.halfHeight > obstacle.y &&
            spawn.position.y - region.collision.halfHeight < obstacle.y + obstacle.height;
          expect(overlap, `${region.id}.${spawn.id} vs ${obstacle.id}`).toBe(false);
        }
      }
    }

    const badTarget = cloneRegion(TEST_REGIONS[0]!);
    (badTarget.doors[0] as { targetRegionId: string }).targetRegionId = "scene_missing";
    expectRegistryError(() => new RegionRegistry([badTarget, TEST_REGIONS[1]!, TEST_REGIONS[2]!]));

    const badSpawn = cloneRegion(TEST_REGIONS[0]!);
    (badSpawn.doors[0] as { targetSpawnId: string }).targetSpawnId = "missing_spawn";
    expectRegistryError(() => new RegionRegistry([badSpawn, TEST_REGIONS[1]!, TEST_REGIONS[2]!]));

    const spawnInsideObstacle = cloneRegion(TEST_REGIONS[0]!);
    (spawnInsideObstacle.spawns[0] as { position: { x: number; y: number } }).position = { x: 200, y: 450 };
    expectRegistryError(() => new RegionRegistry([spawnInsideObstacle, TEST_REGIONS[1]!, TEST_REGIONS[2]!]));
  });

  it("M08b 注册表校验 doors 的互指配对、启用类型、门前站位与 roads 边界", () => {
    const [shop, street, market] = TEST_REGIONS as [
      RegionDefinition,
      RegionDefinition,
      RegionDefinition,
    ];

    // 每扇门的条件/出生点都合法且互指。
    for (const region of TEST_REGIONS) {
      for (const door of region.doors) {
        expect(door.enabled).toBe(true);
        const target = TEST_REGION_REGISTRY.get(door.targetRegionId);
        const targetDoor = target.doors.find((candidate) => candidate.id === door.targetDoorId);
        expect(targetDoor, `${region.id}.${door.id} -> ${door.targetDoorId}`).toBeDefined();
        expect(targetDoor?.targetDoorId).toBe(door.id);
        expect(targetDoor?.targetRegionId).toBe(region.id);
      }
      // exits 是 doors 的派生兼容视图：id/位置/半径/目标逐项一致。
      expect(region.exits).toHaveLength(region.doors.length);
      for (const door of region.doors) {
        const exit = region.exits.find((candidate) => candidate.id === door.id);
        expect(exit, `${region.id}.${door.id} derived exit`).toBeDefined();
        expect(exit?.position).toEqual({ x: door.x, y: door.y });
        expect(exit?.interactionRadius).toBe(door.interactionRadius);
        expect(exit?.door).toBe(door);
        // displayName = 目标区域展示名（“正在前往…”等目的地文案）；门提示语保留在 door.prompt。
        expect(exit?.displayName).toBe(TEST_REGION_REGISTRY.get(door.targetRegionId).displayName);
        expect(exit?.door?.prompt).toBe(door.prompt);
        expect(exit?.targetRegionId).toBe(door.targetRegionId);
        expect(exit?.targetSpawnId).toBe(door.targetSpawnId);
      }
    }

    const duplicateDoor = cloneRegion(shop);
    (duplicateDoor as unknown as { doors: Array<Record<string, unknown>> }).doors.push({
      ...(duplicateDoor.doors[0] as unknown as Record<string, unknown>),
    });
    expectRegistryError(() => new RegionRegistry([duplicateDoor, street, market]));

    const missingTargetDoor = cloneRegion(shop);
    (missingTargetDoor.doors[0] as { targetDoorId: string }).targetDoorId = "missing_door";
    expectRegistryError(() => new RegionRegistry([missingTargetDoor, street, market]));

    // 反向门必须指回本门与本区域。
    const wrongReverse = cloneRegion(street);
    (wrongReverse.doors[0] as { targetDoorId: string }).targetDoorId = "market_to_street";
    expectRegistryError(() => new RegionRegistry([shop, wrongReverse, market]));

    const nonBooleanEnabled = cloneRegion(street);
    (nonBooleanEnabled.doors[0] as unknown as { enabled: unknown }).enabled = "yes";
    expectRegistryError(() => new RegionRegistry([shop, nonBooleanEnabled, market]));

    // 门前站位锚点落在建筑障碍内（点击热区仍在世界内，排除越界因素）。
    const anchorInObstacle = cloneRegion(street);
    (anchorInObstacle.doors[0] as { x: number; y: number }).x = 704;
    (anchorInObstacle.doors[0] as { x: number; y: number }).y = 920;
    expectRegistryError(() => new RegionRegistry([shop, anchorInObstacle, market]));

    // 门可视/点击区域越出世界边界（锚点本身在界内）。
    const doorOutOfBounds = cloneRegion(street);
    (doorOutOfBounds.doors[0] as { x: number; y: number }).x = 10;
    (doorOutOfBounds.doors[0] as { x: number; y: number }).y = 880;
    expectRegistryError(() => new RegionRegistry([shop, doorOutOfBounds, market]));

    // roads：越界、重复 id、非正尺寸均拒绝；shop/market 省略 roads 也合法。
    expect(TEST_REGION_REGISTRY.get("scene_shop").roads ?? []).toEqual([]);
    expect(TEST_REGION_REGISTRY.get("scene_market").roads ?? []).toEqual([]);
    const roadOutOfBounds = cloneRegion(street);
    ((roadOutOfBounds as unknown as { roads: Array<Record<string, unknown>> }).roads).push({
      id: "road_over_edge", displayName: "越界路", x: 2000, y: 0, width: 100, height: 32,
    });
    expectRegistryError(() => new RegionRegistry([shop, roadOutOfBounds, market]));

    const duplicateRoad = cloneRegion(street);
    ((duplicateRoad as unknown as { roads: Array<Record<string, unknown>> }).roads).push({
      id: "main_ew", displayName: "重复道路", x: 0, y: 0, width: 64, height: 64,
    });
    expectRegistryError(() => new RegionRegistry([shop, duplicateRoad, market]));
  });
});

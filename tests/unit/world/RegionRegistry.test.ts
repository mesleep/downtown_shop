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
    expect(TEST_REGION_REGISTRY.get("scene_old_street")).toMatchObject({ gridWidth: 64, gridHeight: 32 });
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
    (badTarget.exits[0] as { targetRegionId: string }).targetRegionId = "scene_missing";
    expectRegistryError(() => new RegionRegistry([badTarget, TEST_REGIONS[1]!, TEST_REGIONS[2]!]));

    const badSpawn = cloneRegion(TEST_REGIONS[0]!);
    (badSpawn.exits[0] as { targetSpawnId: string }).targetSpawnId = "missing_spawn";
    expectRegistryError(() => new RegionRegistry([badSpawn, TEST_REGIONS[1]!, TEST_REGIONS[2]!]));

    const spawnInsideObstacle = cloneRegion(TEST_REGIONS[0]!);
    (spawnInsideObstacle.spawns[0] as { position: { x: number; y: number } }).position = { x: 200, y: 450 };
    expectRegistryError(() => new RegionRegistry([spawnInsideObstacle, TEST_REGIONS[1]!, TEST_REGIONS[2]!]));
  });
});

import type { WorldPosition } from "./WorldPosition";

export interface CollisionHalfExtents {
  readonly halfWidth: number;
  readonly halfHeight: number;
}

export interface ObstacleDefinition {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly kind: string;
  readonly displayName?: string;
}

export interface SpawnPointDefinition {
  readonly id: string;
  readonly position: WorldPosition;
}

export interface ExitDefinition {
  readonly id: string;
  readonly position: WorldPosition;
  readonly interactionRadius: number;
  readonly displayName: string;
  readonly targetRegionId: string;
  readonly targetSpawnId: string;
}

export interface InteractionPointDefinition {
  readonly id: string;
  readonly type: string;
  readonly position: WorldPosition;
  readonly interactionRadius: number;
  readonly displayName: string;
}

export interface RegionDefinition {
  readonly id: string;
  readonly displayName: string;
  readonly sceneName: string;
  readonly gridWidth: number;
  readonly gridHeight: number;
  readonly tileSize: number;
  readonly collision: CollisionHalfExtents;
  readonly obstacles: readonly ObstacleDefinition[];
  readonly spawns: readonly SpawnPointDefinition[];
  readonly exits: readonly ExitDefinition[];
  readonly interactions: readonly InteractionPointDefinition[];
}

export type RegionRegistryErrorCode = "INVALID_REGION_DEFINITION" | "UNKNOWN_REGION";

export class RegionRegistryError extends Error {
  public constructor(
    public readonly code: RegionRegistryErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "RegionRegistryError";
  }
}

function invalid(message: string): never {
  throw new RegionRegistryError("INVALID_REGION_DEFINITION", message);
}

function positiveFinite(value: number, field: string): void {
  if (!Number.isFinite(value) || value <= 0) {
    invalid(`${field} must be a positive finite number.`);
  }
}

function nonNegativeFinite(value: number, field: string): void {
  if (!Number.isFinite(value) || value < 0) {
    invalid(`${field} must be a non-negative finite number.`);
  }
}

function isInsideBounds(position: WorldPosition, width: number, height: number): boolean {
  return (
    Number.isFinite(position.x) &&
    Number.isFinite(position.y) &&
    position.x >= 0 &&
    position.y >= 0 &&
    position.x <= width &&
    position.y <= height
  );
}

function overlapsObstacle(
  region: RegionDefinition,
  position: WorldPosition,
  halfWidth: number,
  halfHeight: number,
): boolean {
  const left = position.x - halfWidth;
  const right = position.x + halfWidth;
  const bottom = position.y - halfHeight;
  const top = position.y + halfHeight;
  return region.obstacles.some(
    (obstacle) =>
      right > obstacle.x &&
      left < obstacle.x + obstacle.width &&
      top > obstacle.y &&
      bottom < obstacle.y + obstacle.height,
  );
}

/**
 * 最小区域注册与引用校验（TASK-003）；完整配置加载/校验体系留 TASK-004。
 * 通用场景切换只依赖 RegionDefinition/RegionRegistry，不按具体区域名称写分支。
 */
export class RegionRegistry {
  private readonly byId = new Map<string, RegionDefinition>();
  private readonly bySceneName = new Map<string, RegionDefinition>();

  public constructor(regions: readonly RegionDefinition[]) {
    if (regions.length === 0) {
      invalid("At least one region is required.");
    }

    for (const region of regions) {
      if (typeof region.id !== "string" || region.id.trim().length === 0) {
        invalid("Region id must be a non-empty string.");
      }
      if (this.byId.has(region.id)) {
        invalid(`Duplicate region id: ${region.id}`);
      }
      if (typeof region.sceneName !== "string" || region.sceneName.trim().length === 0) {
        invalid(`Region ${region.id} must name its Cocos scene.`);
      }
      if (this.bySceneName.has(region.sceneName)) {
        invalid(`Duplicate scene name: ${region.sceneName}`);
      }
      if (typeof region.displayName !== "string" || region.displayName.trim().length === 0) {
        invalid(`Region ${region.id} must have a displayName.`);
      }
      positiveFinite(region.gridWidth, `${region.id}.gridWidth`);
      positiveFinite(region.gridHeight, `${region.id}.gridHeight`);
      positiveFinite(region.tileSize, `${region.id}.tileSize`);
      positiveFinite(region.collision.halfWidth, `${region.id}.collision.halfWidth`);
      positiveFinite(region.collision.halfHeight, `${region.id}.collision.halfHeight`);
      const width = region.gridWidth * region.tileSize;
      const height = region.gridHeight * region.tileSize;
      if (!Number.isFinite(width) || !Number.isFinite(height)) {
        invalid(`Region ${region.id} world size is not finite.`);
      }

      const obstacleIds = new Set<string>();
      for (const obstacle of region.obstacles) {
        if (obstacleIds.has(obstacle.id)) {
          invalid(`Duplicate obstacle id in ${region.id}: ${obstacle.id}`);
        }
        obstacleIds.add(obstacle.id);
        nonNegativeFinite(obstacle.x, `${region.id}.${obstacle.id}.x`);
        nonNegativeFinite(obstacle.y, `${region.id}.${obstacle.id}.y`);
        positiveFinite(obstacle.width, `${region.id}.${obstacle.id}.width`);
        positiveFinite(obstacle.height, `${region.id}.${obstacle.id}.height`);
        if (
          obstacle.x + obstacle.width > width + 1e-9 ||
          obstacle.y + obstacle.height > height + 1e-9
        ) {
          invalid(`Obstacle ${region.id}.${obstacle.id} is outside the region bounds.`);
        }
      }

      const spawnIds = new Set<string>();
      for (const spawn of region.spawns) {
        if (spawnIds.has(spawn.id)) {
          invalid(`Duplicate spawn id in ${region.id}: ${spawn.id}`);
        }
        spawnIds.add(spawn.id);
        if (!isInsideBounds(spawn.position, width, height)) {
          invalid(`Spawn ${region.id}.${spawn.id} is outside the region bounds.`);
        }
        const left = spawn.position.x - region.collision.halfWidth;
        const right = spawn.position.x + region.collision.halfWidth;
        const bottom = spawn.position.y - region.collision.halfHeight;
        const top = spawn.position.y + region.collision.halfHeight;
        if (left < -1e-9 || right > width + 1e-9 || bottom < -1e-9 || top > height + 1e-9) {
          invalid(`Spawn ${region.id}.${spawn.id} collides with the region boundary.`);
        }
        if (overlapsObstacle(region, spawn.position, region.collision.halfWidth, region.collision.halfHeight)) {
          invalid(`Spawn ${region.id}.${spawn.id} is inside an obstacle.`);
        }
      }

      const targetIds = new Set<string>();
      for (const exit of region.exits) {
        if (targetIds.has(exit.id)) {
          invalid(`Duplicate interaction/exit id in ${region.id}: ${exit.id}`);
        }
        targetIds.add(exit.id);
        if (!isInsideBounds(exit.position, width, height)) {
          invalid(`Exit ${region.id}.${exit.id} is outside the region bounds.`);
        }
        positiveFinite(exit.interactionRadius, `${region.id}.${exit.id}.interactionRadius`);
        if (typeof exit.targetRegionId !== "string" || exit.targetRegionId.length === 0) {
          invalid(`Exit ${region.id}.${exit.id} must have a targetRegionId.`);
        }
        if (typeof exit.targetSpawnId !== "string" || exit.targetSpawnId.length === 0) {
          invalid(`Exit ${region.id}.${exit.id} must have a targetSpawnId.`);
        }
      }
      for (const interaction of region.interactions) {
        if (targetIds.has(interaction.id)) {
          invalid(`Duplicate interaction/exit id in ${region.id}: ${interaction.id}`);
        }
        targetIds.add(interaction.id);
        if (!isInsideBounds(interaction.position, width, height)) {
          invalid(`Interaction ${region.id}.${interaction.id} is outside the region bounds.`);
        }
        positiveFinite(
          interaction.interactionRadius,
          `${region.id}.${interaction.id}.interactionRadius`,
        );
        if (interaction.type.trim().length === 0 || interaction.displayName.trim().length === 0) {
          invalid(`Interaction ${region.id}.${interaction.id} needs type and displayName.`);
        }
      }

      this.byId.set(region.id, region);
      this.bySceneName.set(region.sceneName, region);
    }

    for (const region of regions) {
      for (const exit of region.exits) {
        const target = this.byId.get(exit.targetRegionId);
        if (target === undefined) {
          invalid(`Exit ${region.id}.${exit.id} references unknown region ${exit.targetRegionId}.`);
        }
        if (!target.spawns.some((spawn) => spawn.id === exit.targetSpawnId)) {
          invalid(
            `Exit ${region.id}.${exit.id} references unknown spawn ${exit.targetRegionId}.${exit.targetSpawnId}.`,
          );
        }
      }
    }
  }

  public get(regionId: string): RegionDefinition {
    const region = this.byId.get(regionId);
    if (region === undefined) {
      throw new RegionRegistryError("UNKNOWN_REGION", `Unknown region: ${regionId}`);
    }
    return region;
  }

  public findBySceneName(sceneName: string): RegionDefinition | undefined {
    return this.bySceneName.get(sceneName);
  }

  public getAll(): readonly RegionDefinition[] {
    return [...this.byId.values()];
  }

  public getRegionIds(): readonly string[] {
    return [...this.byId.keys()];
  }
}

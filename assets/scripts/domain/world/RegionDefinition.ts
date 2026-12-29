import type { WorldPosition } from "./WorldPosition";
import {
  getDoorClickRect,
  isDoorFacing,
  normalizeLegacyRegionDoors,
  type DoorDefinition,
  type LegacyExitLike,
  type LegacyRegionLike,
} from "./DoorPortal";

export type { DoorDefinition, DoorFacing } from "./DoorPortal";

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

/** 道路带（世界矩形，y 向上；与建筑/出生点不同，道路不参与碰撞）。 */
export interface RoadDefinition {
  readonly id: string;
  readonly displayName: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface SpawnPointDefinition {
  readonly id: string;
  readonly position: WorldPosition;
}

/**
 * 旧版出口视图（兼容层）：由 doors 派生，id/position/interactionRadius/target* 与旧结构一一对应；
 * position 即门前站位锚点，door 指向来源门（手动构造的旧数据可省略）。
 */
export interface ExitDefinition {
  readonly id: string;
  readonly position: WorldPosition;
  readonly interactionRadius: number;
  readonly displayName: string;
  readonly targetRegionId: string;
  readonly targetSpawnId: string;
  readonly door?: DoorDefinition;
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
  /** TASK-012B：真实门（世界 y-up，锚点为门前站位点）；exits 是它的兼容派生视图。 */
  readonly doors: readonly DoorDefinition[];
  readonly exits: readonly ExitDefinition[];
  /** TASK-012A：可选道路带，仅用于地图拓扑/表现；不参与碰撞。 */
  readonly roads?: readonly RoadDefinition[];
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

const BOUNDS_EPSILON = 1e-9;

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

/** 解析目标区域展示名；解析不到（配置引用了未知区域）时回退到门提示语，由注册表随后报错。 */
export type TargetRegionDisplayNameResolver = (targetRegionId: string) => string | undefined;

/**
 * 由门派生旧版兼容 exit：position=门前站位锚点，interactionRadius/target* 与门一致，并携带 door 引用。
 * displayName = 目标区域展示名（如 杂货店/农贸市场/老城街区），供“正在前往…”等目的地文案使用；
 * 门上的短提示语（进入小城杂货店/回到老街）保留在 door.prompt，由 InteractionTarget.prompt 暴露。
 */
export function deriveExitFromDoor(
  door: DoorDefinition,
  resolveTargetDisplayName?: TargetRegionDisplayNameResolver,
): ExitDefinition {
  const targetDisplayName = resolveTargetDisplayName?.(door.targetRegionId);
  return {
    id: door.id,
    position: { x: door.x, y: door.y },
    interactionRadius: door.interactionRadius,
    displayName: targetDisplayName ?? door.prompt,
    targetRegionId: door.targetRegionId,
    targetSpawnId: door.targetSpawnId,
    door,
  };
}

export function deriveExitsFromDoors(
  doors: readonly DoorDefinition[],
  resolveTargetDisplayName?: TargetRegionDisplayNameResolver,
): ExitDefinition[] {
  return doors.map((door) => deriveExitFromDoor(door, resolveTargetDisplayName));
}

export interface RegionWalkability {
  readonly gridWidth: number;
  readonly gridHeight: number;
  readonly tileSize: number;
  readonly collision: CollisionHalfExtents;
  readonly obstacles: readonly ObstacleDefinition[];
}

export function getRegionWorldSize(
  region: Pick<RegionWalkability, "gridWidth" | "gridHeight" | "tileSize">,
): { readonly width: number; readonly height: number } {
  return { width: region.gridWidth * region.tileSize, height: region.gridHeight * region.tileSize };
}

function overlapsAnyObstacle(
  obstacles: readonly ObstacleDefinition[],
  position: WorldPosition,
  halfWidth: number,
  halfHeight: number,
): boolean {
  const left = position.x - halfWidth;
  const right = position.x + halfWidth;
  const bottom = position.y - halfHeight;
  const top = position.y + halfHeight;
  return obstacles.some(
    (obstacle) =>
      right > obstacle.x &&
      left < obstacle.x + obstacle.width &&
      top > obstacle.y &&
      bottom < obstacle.y + obstacle.height,
  );
}

/**
 * 以玩家碰撞半宽/半高判断某点是否可站立：碰撞盒完全位于地图内且不压入任何障碍（贴边可行走，
 * 与 WorldNavigation 扫掠/出生点校验的开区间语义一致）。供注册表校验、导航传送安全检查与 BFS 测试复用。
 */
export function isWalkablePosition(
  region: RegionWalkability,
  position: WorldPosition,
  halfExtents: CollisionHalfExtents = region.collision,
): boolean {
  if (!Number.isFinite(position.x) || !Number.isFinite(position.y)) {
    return false;
  }
  const { width, height } = getRegionWorldSize(region);
  const { halfWidth, halfHeight } = halfExtents;
  if (!Number.isFinite(halfWidth) || !Number.isFinite(halfHeight) || halfWidth <= 0 || halfHeight <= 0) {
    return false;
  }
  if (
    position.x - halfWidth < -BOUNDS_EPSILON ||
    position.x + halfWidth > width + BOUNDS_EPSILON ||
    position.y - halfHeight < -BOUNDS_EPSILON ||
    position.y + halfHeight > height + BOUNDS_EPSILON
  ) {
    return false;
  }
  return !overlapsAnyObstacle(region.obstacles, position, halfWidth, halfHeight);
}

/**
 * 区域注册与引用校验：直接构造的旧数据（仅 exits、无 doors）会按 DoorPortal 规则规范化为 doors；
 * 已含 doors 的区域以 doors 为准并重新派生 exits。所有引用（目标区域/出生点/互指门）在此闭合校验。
 */
export class RegionRegistry {
  private readonly byId = new Map<string, RegionDefinition>();
  private readonly bySceneName = new Map<string, RegionDefinition>();

  public constructor(regions: readonly RegionDefinition[]) {
    if (regions.length === 0) {
      invalid("At least one region is required.");
    }

    const seenRegionIds = new Set<string>();
    const seenSceneNames = new Set<string>();
    const legacyInputs: LegacyRegionLike[] = [];

    for (const region of regions) {
      if (typeof region.id !== "string" || region.id.trim().length === 0) {
        invalid("Region id must be a non-empty string.");
      }
      if (seenRegionIds.has(region.id)) {
        invalid(`Duplicate region id: ${region.id}`);
      }
      seenRegionIds.add(region.id);
      if (typeof region.sceneName !== "string" || region.sceneName.trim().length === 0) {
        invalid(`Region ${region.id} must name its Cocos scene.`);
      }
      if (seenSceneNames.has(region.sceneName)) {
        invalid(`Duplicate scene name: ${region.sceneName}`);
      }
      seenSceneNames.add(region.sceneName);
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

      const rawDoors = (region as { doors?: unknown }).doors;
      const rawExits = (region as { exits?: unknown }).exits;
      legacyInputs.push({
        id: region.id,
        exits: Array.isArray(rawExits) ? (rawExits as readonly LegacyExitLike[]) : [],
        ...(Array.isArray(rawDoors) ? { doors: rawDoors as readonly DoorDefinition[] } : {}),
        spawns: Array.isArray(region.spawns) ? region.spawns : [],
      });
    }

    const normalized = normalizeLegacyRegionDoors(legacyInputs);
    if (!normalized.ok) {
      invalid(normalized.issues[0]?.message ?? "Legacy exits could not be normalized into doors.");
    }
    const doorsByRegionId = normalized.doorsByRegionId;
    const displayNameByRegionId = new Map<string, string>();
    for (const region of regions) {
      displayNameByRegionId.set(region.id, region.displayName);
    }
    const normalizedRegions: RegionDefinition[] = [];

    for (const region of regions) {
      const width = region.gridWidth * region.tileSize;
      const height = region.gridHeight * region.tileSize;

      const obstacles: ObstacleDefinition[] = [];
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
          obstacle.x + obstacle.width > width + BOUNDS_EPSILON ||
          obstacle.y + obstacle.height > height + BOUNDS_EPSILON
        ) {
          invalid(`Obstacle ${region.id}.${obstacle.id} is outside the region bounds.`);
        }
        obstacles.push({ ...obstacle });
      }
      const walkableRegion: RegionWalkability = {
        gridWidth: region.gridWidth,
        gridHeight: region.gridHeight,
        tileSize: region.tileSize,
        collision: region.collision,
        obstacles,
      };

      const roads: RoadDefinition[] = [];
      const rawRoads = (region as { roads?: unknown }).roads;
      if (rawRoads !== undefined) {
        if (!Array.isArray(rawRoads)) {
          invalid(`Region ${region.id} roads must be an array.`);
        }
        const roadIds = new Set<string>();
        for (const road of rawRoads as readonly RoadDefinition[]) {
          if (typeof road !== "object" || road === null) {
            invalid(`Region ${region.id} has an invalid road definition.`);
          }
          if (typeof road.id !== "string" || road.id.trim().length === 0) {
            invalid(`Road in region ${region.id} must have a non-empty id.`);
          }
          if (roadIds.has(road.id)) {
            invalid(`Duplicate road id in ${region.id}: ${road.id}`);
          }
          roadIds.add(road.id);
          if (typeof road.displayName !== "string" || road.displayName.trim().length === 0) {
            invalid(`Road ${region.id}.${road.id} must have a displayName.`);
          }
          if (
            !Number.isFinite(road.x) ||
            !Number.isFinite(road.y) ||
            road.x < 0 ||
            road.y < 0
          ) {
            invalid(`Road ${region.id}.${road.id} must have non-negative finite x/y.`);
          }
          if (
            !Number.isFinite(road.width) ||
            road.width <= 0 ||
            !Number.isFinite(road.height) ||
            road.height <= 0
          ) {
            invalid(`Road ${region.id}.${road.id} must have positive finite width/height.`);
          }
          if (
            road.x + road.width > width + BOUNDS_EPSILON ||
            road.y + road.height > height + BOUNDS_EPSILON
          ) {
            invalid(`Road ${region.id}.${road.id} is outside the region bounds.`);
          }
          roads.push({
            id: road.id,
            displayName: road.displayName,
            x: road.x,
            y: road.y,
            width: road.width,
            height: road.height,
          });
        }
      }

      const spawnIds = new Set<string>();
      const spawns: SpawnPointDefinition[] = [];
      for (const spawn of region.spawns) {
        if (typeof spawn.id !== "string" || spawn.id.trim().length === 0) {
          invalid(`Spawn in ${region.id} must have a non-empty id.`);
        }
        if (spawnIds.has(spawn.id)) {
          invalid(`Duplicate spawn id in ${region.id}: ${spawn.id}`);
        }
        spawnIds.add(spawn.id);
        if (!isWalkablePosition(walkableRegion, spawn.position)) {
          invalid(
            `Spawn ${region.id}.${spawn.id} is outside the region bounds or collides with an obstacle.`,
          );
        }
        spawns.push({ id: spawn.id, position: { x: spawn.position.x, y: spawn.position.y } });
      }

      const doors: DoorDefinition[] = (doorsByRegionId.get(region.id) ?? []).map((door) => ({ ...door }));
      const targetIds = new Set<string>();
      for (const door of doors) {
        if (typeof door.id !== "string" || door.id.trim().length === 0) {
          invalid(`Door in ${region.id} must have a non-empty id.`);
        }
        if (targetIds.has(door.id)) {
          invalid(`Duplicate interaction/exit/door id in ${region.id}: ${door.id}`);
        }
        targetIds.add(door.id);
        if (
          typeof door.x !== "number" ||
          typeof door.y !== "number" ||
          !Number.isFinite(door.x) ||
          !Number.isFinite(door.y) ||
          door.x < 0 ||
          door.y < 0
        ) {
          invalid(`Door ${region.id}.${door.id} anchor must be non-negative finite coordinates.`);
        }
        positiveFinite(door.width, `${region.id}.${door.id}.width`);
        positiveFinite(door.height, `${region.id}.${door.id}.height`);
        positiveFinite(door.interactionRadius, `${region.id}.${door.id}.interactionRadius`);
        if (!isDoorFacing(door.facing)) {
          invalid(`Door ${region.id}.${door.id} has an invalid facing.`);
        }
        if (typeof door.artId !== "string" || door.artId.trim().length === 0) {
          invalid(`Door ${region.id}.${door.id} must have an artId.`);
        }
        if (typeof door.prompt !== "string" || door.prompt.trim().length === 0) {
          invalid(`Door ${region.id}.${door.id} must have a prompt.`);
        }
        if (typeof door.targetRegionId !== "string" || door.targetRegionId.length === 0) {
          invalid(`Door ${region.id}.${door.id} must have a targetRegionId.`);
        }
        if (typeof door.targetSpawnId !== "string" || door.targetSpawnId.length === 0) {
          invalid(`Door ${region.id}.${door.id} must have a targetSpawnId.`);
        }
        if (typeof door.targetDoorId !== "string" || door.targetDoorId.length === 0) {
          invalid(`Door ${region.id}.${door.id} must have a targetDoorId.`);
        }
        if (typeof door.enabled !== "boolean") {
          invalid(`Door ${region.id}.${door.id}.enabled must be a boolean.`);
        }
        const clickRect = getDoorClickRect(door);
        if (
          clickRect.x < -BOUNDS_EPSILON ||
          clickRect.y < -BOUNDS_EPSILON ||
          clickRect.x + clickRect.width > width + BOUNDS_EPSILON ||
          clickRect.y + clickRect.height > height + BOUNDS_EPSILON
        ) {
          invalid(`Door ${region.id}.${door.id} clickable area is outside the region bounds.`);
        }
        if (!isWalkablePosition(walkableRegion, { x: door.x, y: door.y })) {
          invalid(`Door ${region.id}.${door.id} approach point is inside an obstacle or outside bounds.`);
        }
      }

      const interactions: InteractionPointDefinition[] = [];
      const rawInteractions = (region as { interactions?: unknown }).interactions;
      if (!Array.isArray(rawInteractions)) {
        invalid(`Region ${region.id} interactions must be an array.`);
      }
      for (const interaction of rawInteractions as readonly InteractionPointDefinition[]) {
        if (targetIds.has(interaction.id)) {
          invalid(`Duplicate interaction/exit/door id in ${region.id}: ${interaction.id}`);
        }
        targetIds.add(interaction.id);
        if (!isInsideBounds(interaction.position, width, height)) {
          invalid(`Interaction ${region.id}.${interaction.id} is outside the region bounds.`);
        }
        positiveFinite(
          interaction.interactionRadius,
          `${region.id}.${interaction.id}.interactionRadius`,
        );
        if (
          typeof interaction.type !== "string" ||
          interaction.type.trim().length === 0 ||
          typeof interaction.displayName !== "string" ||
          interaction.displayName.trim().length === 0
        ) {
          invalid(`Interaction ${region.id}.${interaction.id} needs type and displayName.`);
        }
        interactions.push({
          ...interaction,
          position: { x: interaction.position.x, y: interaction.position.y },
        });
      }

      const exits = deriveExitsFromDoors(doors, (targetRegionId) => displayNameByRegionId.get(targetRegionId));
      const normalizedRegion: RegionDefinition = {
        id: region.id,
        displayName: region.displayName,
        sceneName: region.sceneName,
        gridWidth: region.gridWidth,
        gridHeight: region.gridHeight,
        tileSize: region.tileSize,
        collision: {
          halfWidth: region.collision.halfWidth,
          halfHeight: region.collision.halfHeight,
        },
        obstacles,
        spawns,
        doors,
        exits,
        roads,
        interactions,
      };
      normalizedRegions.push(normalizedRegion);
      this.byId.set(region.id, normalizedRegion);
      this.bySceneName.set(region.sceneName, normalizedRegion);
    }

    // 第二遍：跨区域引用与门配对（目标区域、目标出生点、targetDoorId 存在且双向互指）。
    for (const region of normalizedRegions) {
      for (const door of region.doors) {
        const target = this.byId.get(door.targetRegionId);
        if (target === undefined) {
          invalid(`Door ${region.id}.${door.id} references unknown region ${door.targetRegionId}.`);
        }
        if (!target.spawns.some((spawn) => spawn.id === door.targetSpawnId)) {
          invalid(
            `Door ${region.id}.${door.id} references unknown spawn ${target.id}.${door.targetSpawnId}.`,
          );
        }
        const targetDoor = target.doors.find((candidate) => candidate.id === door.targetDoorId);
        if (targetDoor === undefined) {
          invalid(
            `Door ${region.id}.${door.id} references unknown target door ${target.id}.${door.targetDoorId}.`,
          );
        }
        if (targetDoor.targetDoorId !== door.id) {
          invalid(
            `Door ${region.id}.${door.id} is not paired mutually: ${target.id}.${targetDoor.id} targets ${targetDoor.targetDoorId}.`,
          );
        }
        if (targetDoor.targetRegionId !== region.id) {
          invalid(
            `Door ${region.id}.${door.id} pair mismatch: reverse door ${target.id}.${targetDoor.id} targets region ${targetDoor.targetRegionId}, expected ${region.id}.`,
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
    return Array.from(this.byId.values());
  }

  public getRegionIds(): readonly string[] {
    return Array.from(this.byId.keys());
  }
}

import type { GameSession } from "../session/GameSession";
import {
  isWalkablePosition,
  type RegionDefinition,
  type RegionRegistry,
} from "../../domain/world/RegionDefinition";
import {
  copyWorldPosition,
  type Direction,
  type WorldPosition,
} from "../../domain/world/WorldPosition";
import {
  findNearestInteractionTarget,
  type InteractionCandidate,
} from "./InteractionTarget";
import { resolveMoveDirection, type MoveIntent } from "./PlayerInput";
import { PlayerLocationState, type PlayerLocationSnapshot } from "./PlayerLocationState";

export interface WorldNavigationOptions {
  readonly moveSpeedUnitsPerSecond: number;
  readonly initialLocation: PlayerLocationSnapshot;
}

export interface MovePlayerResult {
  readonly movedDistance: number;
  readonly blocked: boolean;
  readonly position: WorldPosition;
  readonly facing: Direction;
}

export interface SceneTransitionPlan {
  readonly exitId: string;
  readonly targetRegionId: string;
  readonly targetSceneName: string;
  readonly targetSpawnId: string;
  readonly targetPosition: WorldPosition;
}

export interface CameraViewport {
  readonly width: number;
  readonly height: number;
}

export const DEFAULT_CAMERA_VIEWPORT: CameraViewport = Object.freeze({ width: 1280, height: 720 });

/**
 * 2D 世界镜头中心：大地图跟随玩家并夹在边缘，小地图始终居中。
 * 只返回镜头中心，不修改玩家位置，也不依赖 Canvas 尺寸。
 */
export function computeCameraCenter(
  region: RegionDefinition,
  playerPosition: WorldPosition,
  viewport: CameraViewport = DEFAULT_CAMERA_VIEWPORT,
): WorldPosition {
  if (!(viewport.width > 0) || !(viewport.height > 0)) {
    throw new Error("Camera viewport must be positive.");
  }
  const mapWidth = region.gridWidth * region.tileSize;
  const mapHeight = region.gridHeight * region.tileSize;
  const clampAxis = (value: number, viewportSize: number, mapSize: number): number => {
    if (mapSize <= viewportSize) {
      return mapSize / 2;
    }
    return Math.min(Math.max(value, viewportSize / 2), mapSize - viewportSize / 2);
  };
  return {
    x: clampAxis(playerPosition.x, viewport.width, mapWidth),
    y: clampAxis(playerPosition.y, viewport.height, mapHeight),
  };
}

/** 场景加载端口：纯逻辑测试可用假实现，Cocos 实现只在 presentation。 */
export interface SceneLoader {
  loadScene(sceneName: string): Promise<void>;
}

export type WorldNavigationErrorCode =
  | "INVALID_DELTA_SECONDS"
  | "UNKNOWN_EXIT"
  | "DOOR_DISABLED"
  | "INVALID_TRANSITION_TARGET"
  | "SCENE_LOAD_FAILED";

export class WorldNavigationError extends Error {
  public constructor(
    public readonly code: WorldNavigationErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "WorldNavigationError";
  }
}

const EPSILON = 1e-9;

function verticallyOverlaps(y: number, halfHeight: number, obstacleY: number, obstacleHeight: number): boolean {
  return y + halfHeight > obstacleY + EPSILON && y - halfHeight < obstacleY + obstacleHeight - EPSILON;
}

function horizontallyOverlaps(x: number, halfWidth: number, obstacleX: number, obstacleWidth: number): boolean {
  return x + halfWidth > obstacleX + EPSILON && x - halfWidth < obstacleX + obstacleWidth - EPSILON;
}

/**
 * 玩家逻辑位置、统一时钟会话与区域注册之间的应用服务。
 * 移动仅消费主轴方向，按轴连续扫掠到最近障碍/边界，不依赖物理引擎，也不读现实日期。
 */
export class WorldNavigation {
  private readonly location: PlayerLocationState;
  private readonly moveSpeedUnitsPerSecond: number;
  /** TASK-011C：场景内动态障碍/交互覆盖（scene_shop 随布局提交更新）；不进入配置/存档。 */
  private readonly regionOverrides = new Map<string, RegionDefinition>();

  public constructor(
    private readonly session: GameSession,
    private readonly registry: RegionRegistry,
    options: WorldNavigationOptions,
  ) {
    const speed = options.moveSpeedUnitsPerSecond;
    if (!Number.isFinite(speed) || speed <= 0) {
      throw new Error("moveSpeedUnitsPerSecond must be positive and finite.");
    }
    this.moveSpeedUnitsPerSecond = speed;
    this.location = PlayerLocationState.fromSnapshot(options.initialLocation);
    // 在构造阶段拒绝未知区域，避免运行期才发现初始位置无效。
    registry.get(this.location.getRegionId());
  }

  public getSession(): GameSession {
    return this.session;
  }

  /** 当前逻辑区域的有效视图：有动态覆盖（如店内布局）时返回覆盖，用于移动碰撞/交互/表现。 */
  public getCurrentRegion(): RegionDefinition {
    const regionId = this.location.getRegionId();
    return this.regionOverrides.get(regionId) ?? this.registry.get(regionId);
  }

  /**
   * TASK-011C：设置/清除某区域的动态有效视图（仅内存；不修改 RegionRegistry、配置或存档）。
   * 只允许覆盖已注册区域；传 null 清除（恢复注册表原视图）。
   */
  public setRegionOverride(regionId: string, override: RegionDefinition | null): void {
    if (override === null) {
      this.regionOverrides.delete(regionId);
      return;
    }
    if (override.id !== regionId) {
      throw new WorldNavigationError("INVALID_TRANSITION_TARGET", `Region override id ${override.id} does not match ${regionId}.`);
    }
    this.registry.get(regionId);
    this.regionOverrides.set(regionId, override);
  }

  public getRegionOverride(regionId: string): RegionDefinition | null {
    return this.regionOverrides.get(regionId) ?? null;
  }

  /**
   * TASK-011C：布局提交后若玩家当前位置被新模块占用，则把玩家移到给定的安全站位
   * （入口/出生点，由可达性校验保证净空）；返回是否发生重定位。不改变暂停/方向/时间。
   */
  public ensurePlayerWalkable(fallbackPosition: WorldPosition): boolean {
    const region = this.getCurrentRegion();
    const current = this.location.getPosition();
    if (isWalkablePosition(region, current)) return false;
    if (!isWalkablePosition(region, fallbackPosition)) {
      // 不静默放进障碍：抛错让调用方回滚/拒绝布局。
      throw new WorldNavigationError("INVALID_TRANSITION_TARGET", "Fallback player position is not walkable in updated region.");
    }
    this.location.setPosition(copyWorldPosition(fallbackPosition));
    return true;
  }

  public getLocationSnapshot(): PlayerLocationSnapshot {
    return this.location.toSnapshot();
  }

  public getMoveSpeed(): number {
    return this.moveSpeedUnitsPerSecond;
  }

  public getNearbyInteraction(): InteractionCandidate | null {
    return findNearestInteractionTarget(this.getCurrentRegion(), this.location.getPosition());
  }

  public movePlayer(intent: MoveIntent, deltaSeconds: number): MovePlayerResult {
    if (!Number.isFinite(deltaSeconds) || deltaSeconds < 0) {
      throw new WorldNavigationError(
        "INVALID_DELTA_SECONDS",
        "deltaSeconds must be a non-negative finite number.",
      );
    }
    const position = this.location.getPosition();
    const facing = this.location.getFacing();
    const direction = resolveMoveDirection(intent);
    if (direction === null || deltaSeconds === 0 || this.session.isPaused()) {
      return { movedDistance: 0, blocked: false, position, facing };
    }

    const region = this.getCurrentRegion();
    const diagonal = direction.includes("_");
    const distance = this.moveSpeedUnitsPerSecond * deltaSeconds / (diagonal ? Math.SQRT2 : 1);
    let sweep: { position: WorldPosition; movedDistance: number; blocked: boolean };
    if (diagonal) {
      const horizontal = direction.includes("right") ? "right" : "left";
      const vertical = direction.includes("up") ? "up" : "down";
      const first = this.sweep(region, position, horizontal, distance);
      const second = this.sweep(region, first.position, vertical, distance);
      const dx = second.position.x - position.x;
      const dy = second.position.y - position.y;
      sweep = { position: second.position, movedDistance: Math.hypot(dx, dy), blocked: first.blocked || second.blocked };
    } else {
      sweep = this.sweep(region, position, direction as "up" | "down" | "left" | "right", distance);
    }
    if (sweep.movedDistance > EPSILON) {
      this.location.setPosition(sweep.position);
      this.location.setFacing(direction);
    }
    return {
      movedDistance: sweep.movedDistance,
      blocked: sweep.blocked,
      position: copyWorldPosition(sweep.position),
      facing: sweep.movedDistance > EPSILON ? direction : facing,
    };
  }

  /**
   * 规划一次门/出口传送：按 door id（兼容旧 exit id）查找；禁用门拒绝；
   * 目标区域/出生点缺失、出生点被障碍/边界占用均在移动前抛 INVALID_TRANSITION_TARGET，
   * 不改变当前位置、不申请暂停令牌。只有目标安全时才返回计划。
   */
  public planTransition(exitId: string): SceneTransitionPlan {
    const region = this.getCurrentRegion();
    const resolvePlan = (
      planExitId: string,
      targetRegionId: string,
      targetSpawnId: string,
      label: string,
    ): SceneTransitionPlan => {
      let targetRegion: RegionDefinition;
      try {
        targetRegion = this.regionOverrides.get(targetRegionId) ?? this.registry.get(targetRegionId);
      } catch {
        throw new WorldNavigationError(
          "INVALID_TRANSITION_TARGET",
          `${label} references unknown region ${targetRegionId}.`,
        );
      }
      const targetSpawn = targetRegion.spawns.find((candidate) => candidate.id === targetSpawnId);
      if (targetSpawn === undefined) {
        throw new WorldNavigationError(
          "INVALID_TRANSITION_TARGET",
          `${label} references unknown spawn ${targetRegionId}.${targetSpawnId}.`,
        );
      }
      if (!isWalkablePosition(targetRegion, targetSpawn.position)) {
        throw new WorldNavigationError(
          "INVALID_TRANSITION_TARGET",
          `${label} target spawn ${targetRegionId}.${targetSpawnId} is not walkable.`,
        );
      }
      return {
        exitId: planExitId,
        targetRegionId: targetRegion.id,
        targetSceneName: targetRegion.sceneName,
        targetSpawnId: targetSpawn.id,
        targetPosition: copyWorldPosition(targetSpawn.position),
      };
    };

    const door = region.doors?.find((candidate) => candidate.id === exitId);
    if (door !== undefined) {
      if (!door.enabled) {
        throw new WorldNavigationError("DOOR_DISABLED", `Door ${exitId} in ${region.id} is disabled.`);
      }
      return resolvePlan(door.id, door.targetRegionId, door.targetSpawnId, `Door ${region.id}.${door.id}`);
    }

    // 兼容手工构造、仅有 exits 的区域（RegionRegistry 正常路径会把旧 exits 规范化为 doors）。
    const exit = region.exits?.find((candidate) => candidate.id === exitId);
    if (exit === undefined) {
      throw new WorldNavigationError("UNKNOWN_EXIT", `Unknown exit ${exitId} in ${region.id}.`);
    }
    if (exit.door !== undefined && !exit.door.enabled) {
      throw new WorldNavigationError("DOOR_DISABLED", `Door ${exitId} in ${region.id} is disabled.`);
    }
    return resolvePlan(exit.id, exit.targetRegionId, exit.targetSpawnId, `Exit ${region.id}.${exit.id}`);
  }

  /**
   * 先校验出口，再获取场景切换暂停令牌并应用目标位置。加载失败回滚位置，
   * finally 只释放本流程自己的令牌，其他有效暂停令牌保持不动。
   */
  public async transitionToExit(exitId: string, loader: SceneLoader): Promise<SceneTransitionPlan> {
    const plan = this.planTransition(exitId);
    const previous = this.location.toSnapshot();
    const token = this.session.acquirePause("scene-transition");
    try {
      this.location.enterRegion(plan.targetRegionId, plan.targetPosition);
      await loader.loadScene(plan.targetSceneName);
      return plan;
    } catch (error: unknown) {
      this.location.restore(previous);
      const detail = error instanceof Error ? error.message : String(error);
      throw new WorldNavigationError(
        "SCENE_LOAD_FAILED",
        `Failed to load scene ${plan.targetSceneName}: ${detail}`,
      );
    } finally {
      this.session.releasePause(token);
    }
  }

  private sweep(
    region: RegionDefinition,
    position: WorldPosition,
    direction: Direction,
    distance: number,
  ): { position: WorldPosition; movedDistance: number; blocked: boolean } {
    const { halfWidth, halfHeight } = region.collision;
    const width = region.gridWidth * region.tileSize;
    const height = region.gridHeight * region.tileSize;
    let x = position.x;
    let y = position.y;

    if (direction === "right") {
      let limit = width - halfWidth;
      for (const obstacle of region.obstacles) {
        if (
          verticallyOverlaps(y, halfHeight, obstacle.y, obstacle.height) &&
          obstacle.x >= x + halfWidth - EPSILON
        ) {
          limit = Math.min(limit, obstacle.x - halfWidth);
        }
      }
      const target = Math.max(x, Math.min(x + distance, limit));
      return { position: { x: target, y }, movedDistance: target - x, blocked: target < x + distance - EPSILON };
    }
    if (direction === "left") {
      let limit = halfWidth;
      for (const obstacle of region.obstacles) {
        if (
          verticallyOverlaps(y, halfHeight, obstacle.y, obstacle.height) &&
          obstacle.x + obstacle.width <= x - halfWidth + EPSILON
        ) {
          limit = Math.max(limit, obstacle.x + obstacle.width + halfWidth);
        }
      }
      const target = Math.min(x, Math.max(x - distance, limit));
      return { position: { x: target, y }, movedDistance: x - target, blocked: target > x - distance + EPSILON };
    }
    if (direction === "up") {
      let limit = height - halfHeight;
      for (const obstacle of region.obstacles) {
        if (
          horizontallyOverlaps(x, halfWidth, obstacle.x, obstacle.width) &&
          obstacle.y >= y + halfHeight - EPSILON
        ) {
          limit = Math.min(limit, obstacle.y - halfHeight);
        }
      }
      const target = Math.max(y, Math.min(y + distance, limit));
      return { position: { x, y: target }, movedDistance: target - y, blocked: target < y + distance - EPSILON };
    }

    let limit = halfHeight;
    for (const obstacle of region.obstacles) {
      if (
        horizontallyOverlaps(x, halfWidth, obstacle.x, obstacle.width) &&
        obstacle.y + obstacle.height <= y - halfHeight + EPSILON
      ) {
        limit = Math.max(limit, obstacle.y + obstacle.height + halfHeight);
      }
    }
    const target = Math.min(y, Math.max(y - distance, limit));
    return { position: { x, y: target }, movedDistance: y - target, blocked: target > y - distance + EPSILON };
  }
}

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
import { type MoveIntent } from "./PlayerInput";
import { PlayerLocationState, type PlayerLocationSnapshot } from "./PlayerLocationState";
import { sweepPlayerMovement } from "./PlayerCollision";
import { controlToGround, groundToControl, controlPathLength, type PlayerControlSpace } from "./PlayerControlSpace";
import { PlayerMotionController, type PlayerLocomotionState } from "./PlayerMotionController";
import {
  resolveFacingFromVector,
  resolvePlayerMotionTuning,
  type PlayerMotionTuning,
} from "./PlayerMotionTuning";

export interface WorldNavigationOptions {
  readonly moveSpeedUnitsPerSecond: number;
  readonly initialLocation: PlayerLocationSnapshot;
  /** TASK-015A：可选手感参数覆盖；默认取 DEFAULT_PLAYER_MOTION_TUNING 并保留 moveSpeed 为最大速度。 */
  readonly motionTuning?: Partial<PlayerMotionTuning>;
}

export interface PlayerRenderSnapshot {
  readonly position: WorldPosition;
  readonly alpha: number;
  readonly locomotion: PlayerLocomotionState;
  readonly stepDistance: number;
  readonly presentationReset: boolean;
}

export interface MovePlayerResult {
  readonly movedDistance: number;
  readonly blocked: boolean;
  readonly position: WorldPosition;
  readonly facing: Direction;
  /** TASK-015A：碰撞后实际速度 / 本帧目标速度 / 输入幅度 / 碰撞法线 / 子步数（表现与诊断用，不存档）。 */
  readonly velocity: WorldPosition;
  readonly targetVelocity: WorldPosition;
  readonly inputMagnitude: number;
  readonly collisionNormal: WorldPosition;
  readonly substeps: number;
  readonly movedX: number;
  readonly movedY: number;
  /** TASK-015H：表现层应使用的插值位置（权威位置仍是 position；碰撞/门/存档仍读 position）。 */
  readonly renderPosition: WorldPosition;
  /** TASK-015H：固定子步插值 alpha（0..1）。 */
  readonly renderAlpha: number;
  /** 仅最后一个固定子步需要插值，与 renderPosition 的两端一致。 */
  readonly lastSubstepDistance: number;
  /** TASK-015H：本帧实际运动子步路径长度之和（步态相位唯一来源）。 */
  readonly stepDistance: number;
  /** TASK-015H：由实际子步/碰撞结果得出的表现用运动状态。 */
  readonly locomotion: PlayerLocomotionState;
  /** TASK-015H：本帧是否显式生命周期重置（暂停/0 时间等）；应把表现同步到权威位置并清步态。 */
  readonly presentationReset: boolean;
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
  | "SCENE_LOAD_FAILED"
  | "PLAYER_WORK_ACTIVE";

export class WorldNavigationError extends Error {
  public constructor(
    public readonly code: WorldNavigationErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "WorldNavigationError";
  }
}

/**
 * 玩家逻辑位置、统一时钟会话与区域注册之间的应用服务。
 * 移动仅消费主轴方向，按轴连续扫掠到最近障碍/边界，不依赖物理引擎，也不读现实日期。
 */
export class WorldNavigation {
  private readonly location: PlayerLocationState;
  /** TASK-011C：场景内动态障碍/交互覆盖（scene_shop 随布局提交更新）；不进入配置/存档。 */
  private readonly regionOverrides = new Map<string, RegionDefinition>();
  /** TASK-015A：速度/加速度/固定子步状态；纯内存、不存档、不消费游戏随机。 */
  private readonly motion: PlayerMotionController;
  private readonly motionTuning: PlayerMotionTuning;
  private pendingMotionReset = false;
  /** TASK-028: metric of the active motion controller vectors, never serialized. */
  private motionSpace: PlayerControlSpace = "ground";
  /** TASK-015H：固定子步渲染插值的前后模拟位置（仅表现用；权威位置仍是 location）。 */
  private renderPreviousPosition: WorldPosition;
  private renderCurrentPosition: WorldPosition;
  private lastRenderAlpha = 0;
  private lastPresentationReset = true;
  private workMovementAllowed?:()=>boolean;
  private workExitAllowed?:()=>boolean;
  public setWorkGuard(move:()=>boolean,exit:()=>boolean):void{this.workMovementAllowed=move;this.workExitAllowed=exit;}

  public constructor(
    private readonly session: GameSession,
    private readonly registry: RegionRegistry,
    options: WorldNavigationOptions,
  ) {
    const speed = options.moveSpeedUnitsPerSecond;
    if (!Number.isFinite(speed) || speed <= 0) {
      throw new Error("moveSpeedUnitsPerSecond must be positive and finite.");
    }
    this.motionTuning = resolvePlayerMotionTuning({
      ...(options.motionTuning ?? {}),
      maxSpeedPxPerSecond: options.motionTuning?.maxSpeedPxPerSecond ?? speed,
    });
    this.motion = new PlayerMotionController(this.motionTuning);
    this.location = PlayerLocationState.fromSnapshot(options.initialLocation);
    this.renderPreviousPosition = copyWorldPosition(this.location.getPosition());
    this.renderCurrentPosition = copyWorldPosition(this.location.getPosition());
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
    this.pendingMotionReset = true;
    this.renderPreviousPosition = copyWorldPosition(fallbackPosition);
    this.renderCurrentPosition = copyWorldPosition(fallbackPosition);
    this.lastRenderAlpha = 0;
    this.lastPresentationReset = true;
    return true;
  }

  public getLocationSnapshot(): PlayerLocationSnapshot {
    return this.location.toSnapshot();
  }

  public getMoveSpeed(): number {
    return this.motionTuning.maxSpeedPxPerSecond;
  }

  /** TASK-015A：只读运动诊断（速度/目标速度/输入幅度/上次子步/碰撞），供 HUD trace 与测试。 */
  public getPlayerMotionState(): ReturnType<PlayerMotionController["getState"]> {
    const state = this.motion.getState();
    const moved = controlToGround(this.motionSpace, { x: state.movedX, y: state.movedY });
    return {
      ...state,
      velocity: controlToGround(this.motionSpace, state.velocity),
      targetVelocity: controlToGround(this.motionSpace, state.targetVelocity),
      movedX: moved.x, movedY: moved.y,
    };
  }

  /** Read-only raw control-space diagnostic: use for relative speed/turn/gait, not physics. */
  public getPlayerControlMotionState(): ReturnType<PlayerMotionController["getState"]> & { readonly space: PlayerControlSpace } {
    return { ...this.motion.getState(), space: this.motionSpace };
  }

  public getPlayerMotionTuning(): PlayerMotionTuning {
    return this.motionTuning;
  }

  /** 清空速度、子步余量与摇杆迟滞；用于失焦/暂停/场景切换/读档/传送，避免残余速度。 */
  public resetPlayerMotion(): void {
    this.motion.reset();
    this.pendingMotionReset = false;
    // TASK-015H：显式重置时把插值前后位置同步到当前权威位置，禁止从旧位置滑过来。
    const position = this.location.getPosition();
    this.renderPreviousPosition = copyWorldPosition(position);
    this.renderCurrentPosition = copyWorldPosition(position);
    this.lastRenderAlpha = 0;
    this.lastPresentationReset = true;
  }

  /** TASK-015H：只读渲染/表现快照（插值位置、alpha、locomotion、本帧步态距离）；不写状态。 */
  public getPlayerRenderSnapshot(): PlayerRenderSnapshot {
    const alpha = this.lastRenderAlpha;
    const prev = this.renderPreviousPosition;
    const curr = this.renderCurrentPosition;
    const motion = this.motion.getState();
    return {
      position: { x: prev.x + (curr.x - prev.x) * alpha, y: prev.y + (curr.y - prev.y) * alpha },
      alpha,
      locomotion: motion.locomotion,
      stepDistance: motion.stepDistance,
      presentationReset: this.lastPresentationReset,
    };
  }

  public getNearbyInteraction(): InteractionCandidate | null {
    return findNearestInteractionTarget(this.getCurrentRegion(), this.location.getPosition());
  }

  public movePlayer(intent: MoveIntent, deltaSeconds: number, controlSpace: PlayerControlSpace = "ground"): MovePlayerResult {
    if (!Number.isFinite(deltaSeconds) || deltaSeconds < 0) {
      throw new WorldNavigationError(
        "INVALID_DELTA_SECONDS",
        "deltaSeconds must be a non-negative finite number.",
      );
    }
    if (controlSpace !== this.motionSpace) {
      this.resetPlayerMotion();
      this.motionSpace = controlSpace;
    }
    const position = this.location.getPosition();
    const facing = this.location.getFacing();
    const zero = (): MovePlayerResult => ({
      movedDistance: 0, blocked: false, position, facing,
      velocity: { x: 0, y: 0 }, targetVelocity: { x: 0, y: 0 }, inputMagnitude: 0,
      collisionNormal: { x: 0, y: 0 }, substeps: 0, movedX: 0, movedY: 0,
      renderPosition: copyWorldPosition(position), renderAlpha: 0, stepDistance: 0, lastSubstepDistance: 0,
      locomotion: "idle", presentationReset: true,
    });
    if (this.session.isPaused() || this.workMovementAllowed?.()===false) {
      // 暂停/失焦：清除速度与固定子步余量；恢复后必须重新输入，不带着惯性继续。
      this.resetPlayerMotion();
      return zero();
    }
    if (deltaSeconds === 0) {
      // 显式 0 时间（初始化/恢复前台丢弃帧）：不推进；清掉残余速度与余量。
      this.resetPlayerMotion();
      return zero();
    }
    if (this.pendingMotionReset) this.resetPlayerMotion();
    const region = this.getCurrentRegion();
    let movedX = 0;
    let movedY = 0;
    let lastSubstepDistance = 0;
    const frame = this.motion.advance(intent, deltaSeconds, ({ velocity, deltaSeconds: stepSeconds }) => {
      const beforeSubstep = this.location.getPosition();
      const groundVelocity = controlToGround(controlSpace, velocity);
      const swept = sweepPlayerMovement(region, beforeSubstep, groundVelocity, stepSeconds, {
        maxSlides: this.motionTuning.maxCollisionSlides,
        epsilonPx: this.motionTuning.collisionEpsilonPx,
        ...(controlSpace === "shop-iso" ? { pathMetric: (dx: number, dy: number) => controlPathLength(controlSpace, dx, dy) } : {}),
      });
      this.location.setPosition(swept.position);
      // TASK-015H：固定子步插值的前后位置 = 该子步执行前后的权威位置。
      this.renderPreviousPosition = copyWorldPosition(beforeSubstep);
      this.renderCurrentPosition = copyWorldPosition(swept.position);
      lastSubstepDistance = swept.pathLength;
      movedX += swept.movedX;
      movedY += swept.movedY;
      if (swept.movedDistance > 1e-9) {
        // TASK-015B：实际位移（碰撞后）决定朝向；八方向扇区 + 迟滞，不因摇杆在边界抖动而反复转列。
        const nextFacing = resolveFacingFromVector(
          swept.movedX, swept.movedY, this.location.getFacing(), this.motionTuning.facingHysteresisDegrees,
        );
        if (nextFacing !== this.location.getFacing()) this.location.setFacing(nextFacing);
      }
      const actual = groundToControl(controlSpace, { x: swept.movedX, y: swept.movedY });
      return {
        actualDx: actual.x, actualDy: actual.y, pathLength: swept.pathLength,
        // MotionController accumulates the collision normal only as ground-axis diagnostics.
        blocked: swept.blocked, collisionNormal: swept.collisionNormal,
        velocityAfter: groundToControl(controlSpace, swept.velocity),
      };
    });
    const finalPosition = this.location.getPosition();
    const finalFacing = this.location.getFacing();
    const renderAlpha = this.motion.getInterpolationAlpha();
    const renderPosition: WorldPosition = {
      x: this.renderPreviousPosition.x + (this.renderCurrentPosition.x - this.renderPreviousPosition.x) * renderAlpha,
      y: this.renderPreviousPosition.y + (this.renderCurrentPosition.y - this.renderPreviousPosition.y) * renderAlpha,
    };
    this.lastRenderAlpha = renderAlpha;
    this.lastPresentationReset = false;
    return {
      movedDistance: Math.hypot(movedX, movedY),
      blocked: frame.blocked,
      position: copyWorldPosition(finalPosition),
      facing: finalFacing,
      velocity: controlToGround(controlSpace, frame.velocity),
      targetVelocity: controlToGround(controlSpace, frame.targetVelocity),
      inputMagnitude: frame.inputMagnitude,
      collisionNormal: frame.collisionNormal,
      substeps: frame.substeps,
      movedX,
      movedY,
      renderPosition,
      renderAlpha,
      stepDistance: frame.stepDistance, lastSubstepDistance,
      locomotion: frame.locomotion,
      presentationReset: false,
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
    if(this.workExitAllowed?.()===false)throw new WorldNavigationError("PLAYER_WORK_ACTIVE","Finish or cancel the current work before leaving.");
    const plan = this.planTransition(exitId);
    const previous = this.location.toSnapshot();
    const token = this.session.acquirePause("scene-transition");
    try {
      this.resetPlayerMotion();
      this.location.enterRegion(plan.targetRegionId, plan.targetPosition);
      this.resetPlayerMotion();
      await loader.loadScene(plan.targetSceneName);
      return plan;
    } catch (error: unknown) {
      this.location.restore(previous);
      this.resetPlayerMotion();
      const detail = error instanceof Error ? error.message : String(error);
      throw new WorldNavigationError(
        "SCENE_LOAD_FAILED",
        `Failed to load scene ${plan.targetSceneName}: ${detail}`,
      );
    } finally {
      this.session.releasePause(token);
    }
  }

}

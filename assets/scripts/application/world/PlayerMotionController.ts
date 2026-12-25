/**
 * TASK-015A — 主角运动控制器（纯 TS）。
 *
 * 输入保留模拟量（键盘八方向 / 摇杆 360° + 幅度）；目标速度经有限加速度、减速度、转向率
 * 以固定 60Hz 子步逼近；碰撞由 WorldNavigation/PlayerCollision 以 swept AABB + 滑动处理，
 * 本控制器只保留速度状态、接收碰撞后的速度并输出可用于诊断的 target/actual velocity。
 * 不读现实时钟；时间由调用方传入的真实帧 delta；不消费游戏随机、不写存档。
 */
import type { MoveIntent } from "./PlayerInput";
import {
  resolveAnalogMagnitude,
  type PlayerMotionTuning,
} from "./PlayerMotionTuning";
import type { WorldPosition } from "../../domain/world/WorldPosition";

export interface PlayerMotionCollisionContext {
  /** 子步开始时、加速后的速度（碰撞前）。 */
  readonly velocity: WorldPosition;
  readonly deltaSeconds: number;
}

export interface PlayerMotionCollisionResult {
  readonly actualDx: number;
  readonly actualDy: number;
  /** TASK-015H：该子步实际路径长度（含沿墙滑动各段）；未提供时回退到净位移长度。 */
  readonly pathLength?: number;
  readonly blocked: boolean;
  readonly collisionNormal: WorldPosition;
  /** 碰撞移除法线后的速度；控制器据此继续下一子步。 */
  readonly velocityAfter: WorldPosition;
}

/** TASK-015H：由实际运动子步/碰撞结果得到的表现用运动状态（不再由单渲染帧位移推断）。 */
export type PlayerLocomotionState = "idle" | "moving" | "braking" | "blocked";

export interface PlayerMotionFrameResult {
  readonly velocity: WorldPosition;
  readonly targetVelocity: WorldPosition;
  readonly inputMagnitude: number;
  readonly substeps: number;
  readonly blocked: boolean;
  readonly collisionNormal: WorldPosition;
  readonly movedX: number;
  readonly movedY: number;
  /** TASK-015H：本帧各运动子步实际路径长度之和（反向/贴墙按路径累计，不按净位移抵消）。 */
  readonly stepDistance: number;
  /** TASK-015H：当前表现用运动状态；零子步帧保留上一有效状态。 */
  readonly locomotion: PlayerLocomotionState;
  /** TASK-015H：固定子步渲染插值系数 accumulator/fixedSubstep（0..1）。 */
  readonly interpolationAlpha: number;
}

/** 子步路径长度 ≤ 此值视为本子步没有实际前进（用于撞墙确认；不吞掉慢速摇杆的真实位移）。 */
const NO_PROGRESS_EPS = 1e-4;
/** 连续无进展子步达到此数才确认完全阻挡/停止，避免反向过零等瞬态被误判。 */
const NO_PROGRESS_CONFIRM_SUBSTEPS = 2;

const EPS = 1e-9;

function length(x: number, y: number): number { return Math.hypot(x, y); }

function moveTowards(currentX: number, currentY: number, targetX: number, targetY: number, maxDelta: number): { x: number; y: number } {
  const deltaX = targetX - currentX;
  const deltaY = targetY - currentY;
  const dist = length(deltaX, deltaY);
  if (dist <= maxDelta || dist <= EPS) return { x: targetX, y: targetY };
  const scale = maxDelta / dist;
  return { x: currentX + deltaX * scale, y: currentY + deltaY * scale };
}

export class PlayerMotionController {
  private vx = 0;
  private vy = 0;
  private accumulatorSeconds = 0;
  private analogActive = false;
  private lastTargetX = 0;
  private lastTargetY = 0;
  private lastInputMagnitude = 0;
  private lastSubsteps = 0;
  private lastBlocked = false;
  private lastCollisionNormal: WorldPosition = { x: 0, y: 0 };
  private lastMovedX = 0;
  private lastMovedY = 0;
  private lastStepDistance = 0;
  private lastLocomotion: PlayerLocomotionState = "idle";
  private noProgressSubsteps = 0;

  public constructor(public readonly tuning: PlayerMotionTuning) {}

  public reset(): void {
    this.vx = 0;
    this.vy = 0;
    this.accumulatorSeconds = 0;
    this.analogActive = false;
    this.lastTargetX = 0;
    this.lastTargetY = 0;
    this.lastInputMagnitude = 0;
    this.lastSubsteps = 0;
    this.lastBlocked = false;
    this.lastCollisionNormal = { x: 0, y: 0 };
    this.lastMovedX = 0;
    this.lastMovedY = 0;
    this.lastStepDistance = 0;
    this.lastLocomotion = "idle";
    this.noProgressSubsteps = 0;
  }

  public getState(): PlayerMotionFrameResult {
    return {
      velocity: { x: this.vx, y: this.vy },
      targetVelocity: { x: this.lastTargetX, y: this.lastTargetY },
      inputMagnitude: this.lastInputMagnitude,
      substeps: this.lastSubsteps,
      blocked: this.lastBlocked,
      collisionNormal: { ...this.lastCollisionNormal },
      movedX: this.lastMovedX,
      movedY: this.lastMovedY,
      stepDistance: this.lastStepDistance,
      locomotion: this.lastLocomotion,
      interpolationAlpha: this.getInterpolationAlpha(),
    };
  }

  public getVelocity(): WorldPosition { return { x: this.vx, y: this.vy }; }

  /** TASK-015H：固定子步渲染插值 alpha = accumulator / fixedStep，夹在 [0,1]。 */
  public getInterpolationAlpha(): number {
    const step = this.tuning.fixedSubstepSeconds;
    if (!Number.isFinite(step) || step <= 0) return 0;
    return Math.max(0, Math.min(1, this.accumulatorSeconds / step));
  }

  /** 把原始向量（键盘/摇杆）映射为目标速度；径向死区 + 启动/退出迟滞 + 响应指数。 */
  private resolveTarget(intent: MoveIntent): { x: number; y: number; magnitude: number } {
    const rawX = Number.isFinite(intent.x) ? intent.x : 0;
    const rawY = Number.isFinite(intent.y) ? intent.y : 0;
    const rawLength = length(rawX, rawY);
    if (!(rawLength > 0)) {
      this.analogActive = false;
      return { x: 0, y: 0, magnitude: 0 };
    }
    // 键盘斜向长度 √2；夹到 maxInputLength 后归一到 1，不超速。
    const clampedLength = Math.min(rawLength, Math.max(1, this.tuning.maxInputLength));
    const normalizedX = rawX / rawLength;
    const normalizedY = rawY / rawLength;
    let magnitude: number;
    if (rawLength >= 1 - 1e-9) {
      // 键盘（≥1）或摇杆推到最大：直接满速，不受模拟死区衰减。
      magnitude = 1;
      this.analogActive = true;
    } else {
      const resolved = resolveAnalogMagnitude(clampedLength, this.analogActive, this.tuning);
      magnitude = resolved.magnitude;
      this.analogActive = resolved.active;
    }
    if (!(magnitude > 0)) return { x: 0, y: 0, magnitude: 0 };
    return {
      x: normalizedX * this.tuning.maxSpeedPxPerSecond * magnitude,
      y: normalizedY * this.tuning.maxSpeedPxPerSecond * magnitude,
      magnitude,
    };
  }

  private advanceVelocityTowards(targetX: number, targetY: number, dt: number): void {
    const speed = length(this.vx, this.vy);
    const targetSpeed = length(targetX, targetY);
    let rate: number;
    if (targetSpeed <= EPS) {
      rate = this.tuning.decelerationPxPerSecond2;
    } else if (speed <= EPS) {
      rate = this.tuning.accelerationPxPerSecond2;
    } else {
      const dot = (this.vx * targetX + this.vy * targetY) / (speed * targetSpeed);
      if (dot < 0.999) rate = this.tuning.turnAccelerationPxPerSecond2;
      else if (targetSpeed < speed) rate = this.tuning.decelerationPxPerSecond2;
      else rate = this.tuning.accelerationPxPerSecond2;
    }
    const next = moveTowards(this.vx, this.vy, targetX, targetY, rate * dt);
    this.vx = next.x;
    this.vy = next.y;
    if (targetSpeed <= EPS && length(this.vx, this.vy) <= this.tuning.stopSpeedPxPerSecond) {
      this.vx = 0;
      this.vy = 0;
    }
  }

  /**
   * 推进一帧：按固定 60Hz 子步至多 maxSubstepsPerFrame；deltaSeconds>maxFrameDelta 被钳制，
   * 不做后台数秒补算。collision 回调负责权威位置与碰撞响应（返回实际位移/碰撞法线/新速度）。
   */
  public advance(
    intent: MoveIntent,
    deltaSeconds: number,
    collision: (context: PlayerMotionCollisionContext) => PlayerMotionCollisionResult,
  ): PlayerMotionFrameResult {
    this.lastSubsteps = 0;
    this.lastBlocked = false;
    this.lastCollisionNormal = { x: 0, y: 0 };
    this.lastMovedX = 0;
    this.lastMovedY = 0;
    this.lastStepDistance = 0;
    if (!Number.isFinite(deltaSeconds) || deltaSeconds <= 0) {
      this.lastTargetX = 0;
      this.lastTargetY = 0;
      this.lastInputMagnitude = 0;
      return this.getState();
    }
    const target = this.resolveTarget(intent);
    this.lastTargetX = target.x;
    this.lastTargetY = target.y;
    this.lastInputMagnitude = target.magnitude;
    const step = this.tuning.fixedSubstepSeconds;
    const maxSteps = Math.max(1, Math.floor(this.tuning.maxSubstepsPerFrame));
    const clampedDt = Math.min(deltaSeconds, this.tuning.maxFrameDeltaSeconds, step * maxSteps);
    this.accumulatorSeconds = Math.min(this.accumulatorSeconds + clampedDt, step * maxSteps);
    let movedX = 0;
    let movedY = 0;
    let blocked = false;
    let normalX = 0;
    let normalY = 0;
    let stepDistance = 0;
    while (this.accumulatorSeconds + 1e-9 >= step && this.lastSubsteps < maxSteps) {
      this.accumulatorSeconds = Math.max(0, this.accumulatorSeconds - step);
      if (this.accumulatorSeconds < 1e-9) this.accumulatorSeconds = 0;
      this.advanceVelocityTowards(target.x, target.y, step);
      const velocityBefore = { x: this.vx, y: this.vy };
      const result = collision({ velocity: velocityBefore, deltaSeconds: step });
      this.vx = result.velocityAfter.x;
      this.vy = result.velocityAfter.y;
      movedX += result.actualDx;
      movedY += result.actualDy;
      const stepPath = typeof result.pathLength === "number" && Number.isFinite(result.pathLength)
        ? Math.max(0, result.pathLength)
        : Math.hypot(result.actualDx, result.actualDy);
      stepDistance += stepPath;
      if (stepPath > NO_PROGRESS_EPS) this.noProgressSubsteps = 0;
      else this.noProgressSubsteps += 1;
      if (result.blocked) {
        blocked = true;
        normalX += result.collisionNormal.x;
        normalY += result.collisionNormal.y;
      }
      this.lastSubsteps += 1;
    }
    this.lastBlocked = blocked;
    this.lastCollisionNormal = { x: Math.sign(normalX), y: Math.sign(normalY) };
    this.lastMovedX = movedX;
    this.lastMovedY = movedY;
    this.lastStepDistance = stepDistance;
    if (this.lastSubsteps > 0) {
      const speedAfter = length(this.vx, this.vy);
      if (stepDistance > NO_PROGRESS_EPS) {
        // 有实际前进：有移动意图为 moving；已松手仍在滑行为 braking（继续步态，不切 idle）。
        this.lastLocomotion = target.magnitude > EPS ? "moving" : "braking";
      } else if (target.magnitude <= EPS && speedAfter <= this.tuning.stopSpeedPxPerSecond) {
        // 真正停止：松开后速度归零、本帧无位移。
        this.lastLocomotion = "idle";
        this.noProgressSubsteps = 0;
      } else if (this.noProgressSubsteps >= NO_PROGRESS_CONFIRM_SUBSTEPS) {
        // 持续零进展：按键仍在 → blocked（停止步态，不原地踏步）；已松手 → idle。
        this.lastLocomotion = target.magnitude > EPS ? "blocked" : "idle";
        if (this.lastLocomotion === "idle") this.noProgressSubsteps = 0;
      }
      // 否则保留上一有效 locomotion（例如刚抵墙的第 1 个有效子步 / 反向过零瞬态）。
    }
    return this.getState();
  }
}

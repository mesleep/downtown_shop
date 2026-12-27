/**
 * TASK-015A — 主角移动手感参数（纯 TS，无 cc/DOM/时钟/随机）。
 *
 * 数值来自架构师 2026-12-25 12:52 修订指令的初始调试基线（允许按试玩有限调整并记录）。
 * 速度单位 px/s、加速度单位 px/s²；时间使用真实渲染帧时间，不依赖经营游戏分钟。
 */
export interface PlayerMotionTuning {
  /** 满速移动；TASK-015F-10 起用户生产默认 160（G 方案 160/C128/10fps/8帧/1.25摆秒/2.5步秒；上一版 F150 及 132/120/84/64/192 均保留为开发回退）。 */
  readonly maxSpeedPxPerSecond: number;
  /** 起步 / 同向提速。160/1600 = 0.1s 到满速（150/1600=0.09375s，132/1600=0.0825s，120/1600=0.075s，84/1600=0.0525s，旧64/1600=0.04s，192/1600≈0.12s）。 */
  readonly accelerationPxPerSecond2: number;
  /** 松手 / 同向降速。160/2400 = 0.0667s 停步，理论滑行约 5.33px（150/2400=0.0625s/4.69px，132/2400=0.055s，120/2400=0.05s，84/2400=0.035s，旧64/2400≈0.027s、192/2400=0.08s）。 */
  readonly decelerationPxPerSecond2: number;
  /** 转向速度变化率：对角/反向时速度向量以该速率收敛到新目标。 */
  readonly turnAccelerationPxPerSecond2: number;
  /** 目标为零且实际速度低于该值时直接归零，避免无限趋近导致长滑行。 */
  readonly stopSpeedPxPerSecond: number;
  /** 固定运动子步（60Hz）；逐帧输入相同的总时长在不同帧率下得到相同位移。 */
  readonly fixedSubstepSeconds: number;
  readonly maxSubstepsPerFrame: number;
  readonly maxFrameDeltaSeconds: number;
  /** 径向死区（不是 x/y 分轴）；轻推慢走、重推快走。 */
  readonly joystickDeadZone: number;
  readonly joystickStartThreshold: number;
  readonly joystickExitThreshold: number;
  readonly joystickInputExponent: number;
  /** 输入向量最大长度；键盘斜向 (1,1) 长度 √2 >1，归一化而不超速。 */
  readonly maxInputLength: number;
  /** 撞墙滑动：每运动子步最多碰撞次数；epsilon 让边界接触稳定。 */
  readonly maxCollisionSlides: number;
  readonly collisionEpsilonPx: number;
  /** 朝向切换迟滞：从上一朝向中心偏转超过 22.5°+hysteresis/2 才切换扇区。 */
  readonly facingHysteresisDegrees: number;
}

export const DEFAULT_PLAYER_MOTION_TUNING: Readonly<PlayerMotionTuning> = Object.freeze({
  maxSpeedPxPerSecond: 160,
  accelerationPxPerSecond2: 1600,
  decelerationPxPerSecond2: 2400,
  turnAccelerationPxPerSecond2: 2400,
  stopSpeedPxPerSecond: 2,
  fixedSubstepSeconds: 1 / 60,
  maxSubstepsPerFrame: 6,
  maxFrameDeltaSeconds: 0.1,
  joystickDeadZone: 0.15,
  joystickStartThreshold: 0.17,
  joystickExitThreshold: 0.13,
  joystickInputExponent: 1.25,
  maxInputLength: 1,
  maxCollisionSlides: 3,
  collisionEpsilonPx: 0.05,
  facingHysteresisDegrees: 8,
});

export function resolvePlayerMotionTuning(overrides: Partial<PlayerMotionTuning> = {}): PlayerMotionTuning {
  return { ...DEFAULT_PLAYER_MOTION_TUNING, ...overrides };
}

/** 摇杆径向响应：r 原始幅度 → 0..1 目标速度比例（带启动/退出迟滞）。 */
export function resolveAnalogMagnitude(
  rawMagnitude: number,
  activeBefore: boolean,
  tuning: PlayerMotionTuning,
): { readonly magnitude: number; readonly active: boolean } {
  if (!Number.isFinite(rawMagnitude) || rawMagnitude <= 0 || rawMagnitude < tuning.joystickExitThreshold) {
    return { magnitude: 0, active: false };
  }
  const active = activeBefore || rawMagnitude >= tuning.joystickStartThreshold;
  if (!active) return { magnitude: 0, active: false };
  const normalized = Math.max(0, Math.min(1, (rawMagnitude - tuning.joystickDeadZone) / (1 - tuning.joystickDeadZone)));
  return { magnitude: Math.pow(normalized, tuning.joystickInputExponent), active };
}

/** 八方向朝向（与 PixelArtLibrary.PIXEL_ART_DIRECTIONS 同一顺序：right→逆时针）。 */
const FACING_TABLE: readonly { readonly direction: "right" | "up_right" | "up" | "up_left" | "left" | "down_left" | "down" | "down_right"; readonly angleDeg: number }[] = [
  { direction: "right", angleDeg: 0 },
  { direction: "up_right", angleDeg: 45 },
  { direction: "up", angleDeg: 90 },
  { direction: "up_left", angleDeg: 135 },
  { direction: "left", angleDeg: 180 },
  { direction: "down_left", angleDeg: -135 },
  { direction: "down", angleDeg: -90 },
  { direction: "down_right", angleDeg: -45 },
];

/** 连续二维实际移动向量 → 八方向朝向；在扇区边界加迟滞，避免边界抖动。 */
export function resolveFacingFromVector(
  dx: number,
  dy: number,
  previousFacing: "up" | "down" | "left" | "right" | "up_left" | "up_right" | "down_left" | "down_right" | null,
  hysteresisDegrees = 8,
): "up" | "down" | "left" | "right" | "up_left" | "up_right" | "down_left" | "down_right" {
  const angle = Math.atan2(dy, dx) * 180 / Math.PI;
  if (previousFacing !== null) {
    const previous = FACING_TABLE.find((item) => item.direction === previousFacing);
    if (previous !== undefined) {
      let diff = angle - previous.angleDeg;
      while (diff > 180) diff -= 360;
      while (diff < -180) diff += 360;
      // 每扇区 45°：中心到边界 22.5°；总迟滞 8° → 须超过 22.5+4=26.5° 才切到新扇区。
      if (Math.abs(diff) <= 22.5 + Math.max(0, hysteresisDegrees) / 2) return previousFacing;
    }
  }
  let best = FACING_TABLE[0]!;
  let bestDiff = 360;
  for (const item of FACING_TABLE) {
    let diff = Math.abs(angle - item.angleDeg);
    if (diff > 180) diff = 360 - diff;
    if (diff < bestDiff) { bestDiff = diff; best = item; }
  }
  return best.direction;
}

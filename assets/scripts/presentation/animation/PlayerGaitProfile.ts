/**
 * TASK-015F-3 v2 — 主角步态/移动生产配置与开发回退。
 *
 * 架构师 2026-12-26 04:14 正式裁定 A 方案为下一轮用户试玩的生产默认：
 *   moveSpeed = 64 px/s, walkCycleDistance = 32 px, stepDistance = 16 px, gaitFPS = 16
 * 原因：当前八向素材围绕“每帧 4px、单步 16px、周期 32px”校准；192/64 的旧默认步频过高，
 * 128/64 虽保持 4 步/秒但每帧 8px，会重新引入滑步。旧 192/C64 参数保留为开发回退配置
 * （仅用于对照/历史测试，不得作为用户试玩默认）。
 */
export interface PlayerGaitProfile {
  readonly id: string;
  readonly label: string;
  readonly moveSpeedPxPerSecond: number;
  readonly walkCycleDistancePx: number;
  readonly stepDistancePx: number;
  readonly gaitFps: number;
}

/** 生产默认：A 方案 64/C32（架构师 04:14 裁定；与八向美术/2D 接触表校准一致）。 */
export const PLAYER_GAIT_PRODUCTION_PROFILE: Readonly<PlayerGaitProfile> = Object.freeze({
  id: "A-64-C32",
  label: "生产默认 A 方案",
  moveSpeedPxPerSecond: 64,
  walkCycleDistancePx: 32,
  stepDistancePx: 16,
  gaitFps: 16,
});

/** 开发回退：旧 192/C64（仅对照/历史测试；与当前 4px/帧素材不匹配，不做生产默认）。 */
export const PLAYER_GAIT_LEGACY_DEV_FALLBACK_PROFILE: Readonly<PlayerGaitProfile> = Object.freeze({
  id: "legacy-192-C64",
  label: "开发回退（旧默认，不用于用户试玩）",
  moveSpeedPxPerSecond: 192,
  walkCycleDistancePx: 64,
  stepDistancePx: 32,
  gaitFps: 24,
});

/** 运行时实际采用的配置；回退演练时仅把这一处指向 legacy profile。 */
export const ACTIVE_PLAYER_GAIT_PROFILE: Readonly<PlayerGaitProfile> = PLAYER_GAIT_PRODUCTION_PROFILE;

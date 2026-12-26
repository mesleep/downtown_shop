/**
 * TASK-015F-3 v2 — 主角步态/移动生产配置与开发回退。
 *
 * 2026-12-26 08:28 用户试玩反馈：“腿摆动得稍快，但实际移动偏慢”，指示优先尝试：
 *   moveSpeed = 84 px/s, gaitFPS = 14, steps/s = 3.5, stepDistance = 24 px → C = 48 px（每帧 6px）
 * 生产默认切到 B 方案 84/C48（TASK-015F-4）；先使用现有八方向素材实测滑步，必要时仅局部调步幅。
 * 已通过架构师最终验收的 64/C32（A 方案）与旧 192/C64 均保留为开发回退配置，不用于当前用户默认。
 */
export interface PlayerGaitProfile {
  readonly id: string;
  readonly label: string;
  readonly moveSpeedPxPerSecond: number;
  readonly walkCycleDistancePx: number;
  readonly stepDistancePx: number;
  readonly gaitFps: number;
}

/** 生产默认（TASK-015F-4 用户试玩新参数）：B 方案 84/C48/14fps/3.5步秒/单步24px。 */
export const PLAYER_GAIT_PRODUCTION_PROFILE: Readonly<PlayerGaitProfile> = Object.freeze({
  id: "B-84-C48-14fps",
  label: "用户试玩新参数 B 方案：84px/s · 14fps · 3.5步/秒 · 单步24px",
  moveSpeedPxPerSecond: 84,
  walkCycleDistancePx: 48,
  stepDistancePx: 24,
  gaitFps: 14,
});

/** 上一轮已通过架构师最终验收的 A 方案 64/C32（保留为开发回退/对照；不用于当前用户默认）。 */
export const PLAYER_GAIT_PREVIOUS_A_DEV_FALLBACK_PROFILE: Readonly<PlayerGaitProfile> = Object.freeze({
  id: "A-64-C32",
  label: "开发回退：架构师通过的 A 方案 64/C32（上一默认）",
  moveSpeedPxPerSecond: 64,
  walkCycleDistancePx: 32,
  stepDistancePx: 16,
  gaitFps: 16,
});

/** 开发回退：旧 192/C64（仅对照/历史测试；与当前 4px/帧素材不匹配，不做用户默认）。 */
export const PLAYER_GAIT_LEGACY_DEV_FALLBACK_PROFILE: Readonly<PlayerGaitProfile> = Object.freeze({
  id: "legacy-192-C64",
  label: "开发回退（旧默认，不用于用户试玩）",
  moveSpeedPxPerSecond: 192,
  walkCycleDistancePx: 64,
  stepDistancePx: 32,
  gaitFps: 24,
});

/** 运行时实际采用的配置；回退演练时仅把这一处指向目标 profile。 */
export const ACTIVE_PLAYER_GAIT_PROFILE: Readonly<PlayerGaitProfile> = PLAYER_GAIT_PRODUCTION_PROFILE;

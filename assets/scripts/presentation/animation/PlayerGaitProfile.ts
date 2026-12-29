/** 主角按碰撞后的路径距离推进动画。调参记录见 TASK-018。 */
export interface PlayerGaitProfile {
  readonly id: string;
  readonly label: string;
  readonly moveSpeedPxPerSecond: number;
  readonly walkCycleDistancePx: number;
  readonly stepDistancePx: number;
  readonly gaitFps: number;
  /** 可选：本配置下每周期实际播放的主角图集行序；缺省沿用8帧 [1..8]。 */
  readonly walkRowIndices?: readonly number[];
}

import type { WalkCycleSpec } from "./WalkCycle";

/** TASK-015F-5：把当前主角 profile 的行序/周期应用到基础 WalkCycleSpec（只影响主角表现，不改变逻辑）。 */
export function applyPlayerGaitProfile(spec: WalkCycleSpec, profile: Readonly<PlayerGaitProfile> = ACTIVE_PLAYER_GAIT_PROFILE): WalkCycleSpec {
  if (!profile.walkRowIndices || profile.walkRowIndices.length === 0) return spec;
  return { ...spec, framesPerSecond: profile.gaitFps, walkCycleDistancePx: profile.walkCycleDistancePx, walkRows: profile.walkRowIndices.slice() };
}

/** 从双腿交错帧开始，短按不会瞬间跳到最大跨步。转向只换列。 */
export const PLAYER_GAIT_PRODUCTION_PROFILE: Readonly<PlayerGaitProfile> = Object.freeze({
  id: "H-160-8f-16fps",
  label: "快步 160px/s · 16fps · 每步40px",
  moveSpeedPxPerSecond: 160,
  walkCycleDistancePx: 80,
  stepDistancePx: 40,
  gaitFps: 16,
  walkRowIndices: [3, 4, 5, 6, 7, 8, 1, 2],
});

/** 上一版 F 150/8f/10fps（TASK-015F-8；保留为开发回退/对照）。 */
export const PLAYER_GAIT_PREVIOUS_F_DEV_FALLBACK_PROFILE: Readonly<PlayerGaitProfile> = Object.freeze({
  id: "F-150-8f-10fps",
  label: "开发回退：150px/s 10fps 8帧（1.25摆/秒，上一版）",
  moveSpeedPxPerSecond: 150,
  walkCycleDistancePx: 120,
  stepDistancePx: 60,
  gaitFps: 10,
  walkRowIndices: [1, 2, 3, 4, 5, 6, 7, 8],
});

/** 上一版 E 150/8f/8fps/1Hz/2步秒（TASK-015F-7；保留为开发回退/对照）。 */
export const PLAYER_GAIT_PREVIOUS_E_DEV_FALLBACK_PROFILE: Readonly<PlayerGaitProfile> = Object.freeze({
  id: "E-150-8f-8fps",
  label: "开发回退：150px/s 8fps 8帧（1Hz/2步秒，上一版）",
  moveSpeedPxPerSecond: 150,
  walkCycleDistancePx: 150,
  stepDistancePx: 75,
  gaitFps: 8,
  walkRowIndices: [1, 2, 3, 4, 5, 6, 7, 8],
});

/** 上一版 D 132/4f/12fps/6步秒（TASK-015F-6；保留为开发回退/对照）。 */
export const PLAYER_GAIT_PREVIOUS_D_DEV_FALLBACK_PROFILE: Readonly<PlayerGaitProfile> = Object.freeze({
  id: "D-132-4f-12fps",
  label: "开发回退：132px/s 12fps 4帧校准（上一版）",
  moveSpeedPxPerSecond: 132,
  walkCycleDistancePx: 44,
  stepDistancePx: 22,
  gaitFps: 12,
  walkRowIndices: [2, 4, 6, 8],
});

/** 上一版 C 120/4f/14fps/7步秒（TASK-015F-5；保留为开发回退/对照）。 */
export const PLAYER_GAIT_PREVIOUS_C_DEV_FALLBACK_PROFILE: Readonly<PlayerGaitProfile> = Object.freeze({
  id: "C-120-4f-14fps",
  label: "开发回退：120px/s 14fps 4帧校准（上一版）",
  moveSpeedPxPerSecond: 120,
  walkCycleDistancePx: (120 * 4) / 14,
  stepDistancePx: 120 / 7,
  gaitFps: 14,
  walkRowIndices: [2, 4, 6, 8],
});

/** 上一轮试装 B 方案 84/C48/14fps/3.5步秒/单步24px（滑步复现，保留为开发回退/对照）。 */
export const PLAYER_GAIT_PREVIOUS_B_DEV_FALLBACK_PROFILE: Readonly<PlayerGaitProfile> = Object.freeze({
  id: "B-84-C48-14fps",
  label: "开发回退：84/C48/14fps 试装 B 方案（滑步复现，未通过）",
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

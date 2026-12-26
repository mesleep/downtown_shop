/**
 * TASK-015F-3 v2 — 主角步态/移动生产配置与开发回退。
 *
 * 2026-12-26 10:42 用户再调：速度再快一点，摆动频率和脚步频率再低一点。
 * 在“现有八向美术不变”下继续走4帧步幅校准：
 *   moveSpeed = 132 px/s（比NPC 102.4快约29%，比上一版120快10%）；
 *   gaitFPS = 12（比14低14.3%，仍是固定帧率不随移速加快）；
 *   cycle C = 132 × 4 / 12 = 44 px；每帧 11px；step = C/2 = 22 px；steps/s = 6（比7低14.3%）。
 *   仍使用现有图集行 [2,4,6,8]（4帧/周期）；对3个 estimated 锚点做≤1px局部步幅校准以适配每帧11px。
 * 上一版 C 120/4f/14fps、B 84/C48、A 64/C32、legacy 192/C64 均保留为开发回退/对照。
 */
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
  return { ...spec, walkRows: profile.walkRowIndices.slice() };
}

/** 生产默认（TASK-015F-6 用户再调）：D 方案 132px/s，12fps，4帧步幅校准 [2,4,6,8]，C=44，step22，6步/秒。 */
export const PLAYER_GAIT_PRODUCTION_PROFILE: Readonly<PlayerGaitProfile> = Object.freeze({
  id: "D-132-4f-12fps",
  label: "用户再调 D 方案：132px/s · 12fps · 4帧步幅校准 [2,4,6,8] · 单步22px · 6步/秒（现有美术不变）",
  moveSpeedPxPerSecond: 132,
  walkCycleDistancePx: (132 * 4) / 12,
  stepDistancePx: 132 / 6,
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

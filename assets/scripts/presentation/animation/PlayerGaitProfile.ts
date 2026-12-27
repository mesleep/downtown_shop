/**
 * TASK-015F-3 v2 — 主角步态/移动生产配置与开发回退。
 *
 * 2026-12-26 11:05 用户再调：频率从1次/秒“再稍微快一点点，1.2~1.3次左右”。
 * 2026-12-26 18:12 GPT 6.2 Sol 极高裁定 TASK-015F-9：TASK-015F-8 给斜向四列硬切 y<34 做整头平移
 *   （原 dx=[0,+1,+2,+1,0,-1,-2,-1]）造成颈肩断层/沿行进轴“前后动”，**不通过，必须完整撤回**；
 *   已恢复 015F-8 之前的 015F-3 v2 斜向原始素材（正/左/右/背四列本就没改）。修复见 TASK-015F-9。
 * 2026-12-27 15:30 用户再调（TASK-015F-10）：“移动速度再稍微在现在的基础上再快一点”。
 *   生产 G 方案 = F 的节奏不变、只把移速从 150 → **160 px/s**（+6.67%，NPC 102.4 的约 1.56 倍）：
 *   gaitFPS = 10，8帧/周期 → **1.25 次完整左右摆/秒**、**2.5 步/秒**（与 F 相同）；
 *   cycle C = 160 × 8 / 10 = **128 px**；每帧 **16 px**；单步 **64 px**。
 * 上一版 F 150/8f/10fps（C120）、E 150/8f/8fps（1Hz）、D 132、C 120、B 84、A 64、legacy 192 均保留为开发回退/对照。
 * 现有美术步幅≈16–17px vs 新单步60px，滑步仍明显（已告知）；本轮只修头身协同，不改参数/逻辑。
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

/** 生产默认（TASK-015F-10 用户再提速）：G 方案 160px/s，10fps，8帧整周期，1.25摆/秒，2.5步/秒，C=128，step64。 */
export const PLAYER_GAIT_PRODUCTION_PROFILE: Readonly<PlayerGaitProfile> = Object.freeze({
  id: "G-160-8f-10fps",
  label: "用户再提速 G 方案：160px/s · 10fps · 8帧自然周期 · 1.25次左右摆/秒 · 2.5步/秒 · 单步64px（现有美术不变）",
  moveSpeedPxPerSecond: 160,
  walkCycleDistancePx: 128,
  stepDistancePx: 64,
  gaitFps: 10,
  walkRowIndices: [1, 2, 3, 4, 5, 6, 7, 8],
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

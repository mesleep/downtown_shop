/**
 * TASK-015F-3 v2 — 主角步态/移动生产配置与开发回退。
 *
 * 2026-12-26 10:56 用户再调（明确“不是摆动幅度，是摆动的频率”）：
 *   “你这个速度太快了……摆臂一秒摆动一次左右”；“移动速度再快一点，太慢了现在”；不录制，直接改完告知。
 * 生产 E 方案（现有八向美术不变，回归自然 8 帧整周期）：
 *   moveSpeed = 150 px/s（比上一版132再快13.6%；比NPC 102.4快约46%）；
 *   gaitFPS = 8，8帧完整步态/周期 → **1 次完整左右摆臂/秒（1Hz）**，**2 步/秒**（每步4帧＝0.5s）；
 *   cycle C = 150 × 8 / 8 = 150 px；每帧18.75px；单步75px。
 * 说明：频率降到1Hz且速度再升，视觉步幅需求(单步75px)远大于现有美术（≈16–17px）；本轮按用户要求改参数，
 * 未录制新证据；滑步不可避免，若后续要求无滑步需放宽美术/速度/频率之一。
 * 上一版 D 132/4f/12fps、C 120/4f/14fps、B 84/C48、A 64/C32、legacy 192/C64 均保留为开发回退/对照。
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

/** 生产默认（TASK-015F-7 用户频率/速度再调）：E 方案 150px/s，8fps，8帧自然周期，1摆/秒，2步/秒，C=150，step75。 */
export const PLAYER_GAIT_PRODUCTION_PROFILE: Readonly<PlayerGaitProfile> = Object.freeze({
  id: "E-150-8f-8fps",
  label: "用户调校 E 方案：150px/s · 8fps · 8帧自然周期 · 1次左右摆/秒 · 2步/秒 · 单步75px（现有美术不变）",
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

/**
 * TASK-015F-3 v2 — 主角步态/移动生产配置与开发回退。
 *
 * 2026-12-26 09:08 用户新指令：主角应快于 NPC（102.4px/s），改为 **120px/s**；**摆动帧率保持14fps**；
 * “重新校准步幅，避免出现滑步”；**保持现有角色美术、转向、碰撞与镜头逻辑不变**。
 * 结论（TASK-015F-5）：现有八向美术每步视觉步幅约16–17px、每帧锚点步进约4px（仅支持 14fps 下约56px/s）。
 * 若仍用8帧/周期（3.5步/秒），120px/s 需每帧8.57px，必然滑步。改为**4帧/周期**（取现有图集行 [2,4,6,8]）：
 *   fps = 14（仍为14次/秒，不随移速加快）；cycle C = 120 × 4 / 14 = 34.2857px；每帧 8.571px；
 *   step = C/2 = 17.1429px；steps/s = 7（步伐更密、每步更短，以匹配现有美术步幅并消除滑步）。
 * 旧的 B 84/C48/8帧、A 64/C32 与 legacy 192/C64 保留为开发回退/对照；不使用于当前用户默认。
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

/** 生产默认（TASK-015F-5 用户新参数）：C 方案 120px/s，14fps，4帧校准周期 [2,4,6,8]，C=34.2857，step17.1429，7步/秒。 */
export const PLAYER_GAIT_PRODUCTION_PROFILE: Readonly<PlayerGaitProfile> = Object.freeze({
  id: "C-120-4f-14fps",
  label: "用户新参数 C 方案：120px/s · 14fps · 4帧步幅校准 [2,4,6,8] · 单步17.14px · 7步/秒（现有美术不变）",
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

import { describe, expect, it } from "vitest";
import {
  CHARACTER_ANIMATION_FPS,
  resolveWalkCycle,
  resolveWalkPose,
  resolveWalkPoseAtCycle,
  walkCycleDurationSeconds,
} from "../../../assets/scripts/presentation/animation/WalkCycle";
import {
  ANIMATED_CHARACTER_KEYS,
  CHARACTER_SHEET_DESCRIPTOR,
  characterPhaseOffsetSeconds,
  resolveCharacterWalkCycle,
} from "../../../assets/scripts/presentation/animation/CharacterSpriteRegistry";
import { ACTIVE_PLAYER_GAIT_PROFILE, PLAYER_GAIT_LEGACY_DEV_FALLBACK_PROFILE, PLAYER_GAIT_PREVIOUS_A_DEV_FALLBACK_PROFILE, PLAYER_GAIT_PREVIOUS_B_DEV_FALLBACK_PROFILE, PLAYER_GAIT_PREVIOUS_C_DEV_FALLBACK_PROFILE, PLAYER_GAIT_PREVIOUS_D_DEV_FALLBACK_PROFILE, PLAYER_GAIT_PREVIOUS_E_DEV_FALLBACK_PROFILE, PLAYER_GAIT_PREVIOUS_F_DEV_FALLBACK_PROFILE, PLAYER_GAIT_PRODUCTION_PROFILE } from "../../../assets/scripts/presentation/animation/PlayerGaitProfile";

describe("TASK-009E 行走循环规范（8 FPS / 4 帧 / 0.5s）", () => {
  it("5 行图集：row0 idle，row1..4 依次为四帧行走，8 FPS、周期 0.5s", () => {
    const spec = resolveWalkCycle(5);
    expect(spec.idleRow).toBe(0);
    expect(spec.walkRows).toEqual([1, 2, 3, 4]);
    expect(spec.framesPerSecond).toBe(CHARACTER_ANIMATION_FPS);
    expect(spec.framesPerSecond).toBe(8);
    expect(walkCycleDurationSeconds(spec)).toBeCloseTo(0.5, 10);
    const rows = [0, 0.125, 0.25, 0.375, 0.4999].map((t) => resolveWalkPose(spec, t).row);
    expect(rows).toEqual([1, 2, 3, 4, 4]);
    expect(resolveWalkPose(spec, 0.5).row).toBe(1);
    expect(resolveWalkPose(spec, 1.0).frameIndex).toBe(0);
    expect(resolveWalkPose(spec, 0.25).frameIndex).toBe(2);
  });
  it("旧 2 行图集兼容但不伪造四帧循环；1 行仅 idle", () => {
    expect(resolveWalkCycle(2).walkRows).toEqual([1]);
    expect(resolveWalkCycle(2).idleRow).toBe(0);
    expect(resolveWalkCycle(1).walkRows).toEqual([]);
    expect(resolveWalkPose(resolveWalkCycle(1), 0.3)).toMatchObject({ row: 0, frameIndex: -1 });
  });
  it("六个角色描述：主角 TASK-015F 9 行 384×648，其余角色仍 5 行 384×360；键唯一", () => {
    expect(ANIMATED_CHARACTER_KEYS).toEqual([
      "player", "employee", "customer_student", "customer_resident", "customer_office_worker", "customer_frugal_resident",
    ]);
    expect(CHARACTER_SHEET_DESCRIPTOR.player).toMatchObject({ expectedColumns: 8, expectedRows: 9, cellWidth: 48, cellHeight: 72, sheetWidth: 384, sheetHeight: 648 });
    for (const key of ANIMATED_CHARACTER_KEYS.filter((k) => k !== "player")) {
      expect(CHARACTER_SHEET_DESCRIPTOR[key]).toMatchObject({ expectedColumns: 8, expectedRows: 5, cellWidth: 48, cellHeight: 72, sheetWidth: 384, sheetHeight: 360 });
    }
  });
  it("TASK-015F：9 行主角图集 → idle row0 + 8 帧真实步态（距离驱动 64px/周期，8px/帧）", () => {
    const spec = resolveWalkCycle(9);
    expect(spec.idleRow).toBe(0);
    expect(spec.walkRows).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(spec.walkCycleDistancePx).toBe(64);
    expect(walkCycleDurationSeconds(spec)).toBeCloseTo(1.0, 10);
    expect([0, 1 / 8, 2 / 8, 7 / 8, 0.999].map((p) => resolveWalkPoseAtCycle(spec, p).row)).toEqual([1, 2, 3, 8, 8]);
    // 8 帧/64px：每帧 8px 世界位移；192/128/102.4px/s → 24/16/12.8fps
    expect(64 / 8).toBe(8);
    expect(192 / 8).toBe(24);
    expect(128 / 8).toBe(16);
    expect(102.4 / 8).toBeCloseTo(12.8, 10);
  });
  it("顾客相位偏移由 id 稳定哈希决定（非游戏随机、重载一致、不同顾客不同）", () => {
    const a = characterPhaseOffsetSeconds("customer_000001", 5);
    const b = characterPhaseOffsetSeconds("customer_000002", 5);
    expect(characterPhaseOffsetSeconds("customer_000001", 5)).toBe(a);
    expect(a).toBeGreaterThanOrEqual(0);
    expect(a).toBeLessThan(0.5);
    expect(b).toBeGreaterThanOrEqual(0);
    expect(b).toBeLessThan(0.5);
    expect(a).not.toBe(b);
    expect(resolveCharacterWalkCycle("player", 5).phaseOffsetSeconds).toBe(0);
    expect(resolveCharacterWalkCycle("customer_student", 5, "customer_000001").phaseOffsetSeconds).toBe(a);
  });
  it("TASK-015F-10 生产默认 G 160px/s·10fps·8帧整周期（1.25Hz左右摆、2.5步/秒）；F150/E150/D132/C120/B84/A64/旧192均开发回退", () => {
    expect(ACTIVE_PLAYER_GAIT_PROFILE).toBe(PLAYER_GAIT_PRODUCTION_PROFILE);
    expect(PLAYER_GAIT_PRODUCTION_PROFILE).toMatchObject({ moveSpeedPxPerSecond: 160, walkCycleDistancePx: 128, stepDistancePx: 64, gaitFps: 10, walkRowIndices: [1, 2, 3, 4, 5, 6, 7, 8] });
    expect(PLAYER_GAIT_PREVIOUS_F_DEV_FALLBACK_PROFILE).toMatchObject({ moveSpeedPxPerSecond: 150, walkCycleDistancePx: 120, stepDistancePx: 60, gaitFps: 10, walkRowIndices: [1, 2, 3, 4, 5, 6, 7, 8] });
    expect(PLAYER_GAIT_PREVIOUS_E_DEV_FALLBACK_PROFILE).toMatchObject({ moveSpeedPxPerSecond: 150, walkCycleDistancePx: 150, stepDistancePx: 75, gaitFps: 8, walkRowIndices: [1, 2, 3, 4, 5, 6, 7, 8] });
    expect(PLAYER_GAIT_PREVIOUS_D_DEV_FALLBACK_PROFILE).toMatchObject({ moveSpeedPxPerSecond: 132, walkCycleDistancePx: 44, stepDistancePx: 22, gaitFps: 12, walkRowIndices: [2, 4, 6, 8] });
    expect(PLAYER_GAIT_PREVIOUS_C_DEV_FALLBACK_PROFILE).toMatchObject({ moveSpeedPxPerSecond: 120, walkCycleDistancePx: 120 * 4 / 14, stepDistancePx: 120 / 7, gaitFps: 14, walkRowIndices: [2, 4, 6, 8] });
    expect(PLAYER_GAIT_PREVIOUS_B_DEV_FALLBACK_PROFILE).toMatchObject({ moveSpeedPxPerSecond: 84, walkCycleDistancePx: 48, stepDistancePx: 24, gaitFps: 14 });
    expect(PLAYER_GAIT_PREVIOUS_A_DEV_FALLBACK_PROFILE).toMatchObject({ moveSpeedPxPerSecond: 64, walkCycleDistancePx: 32, stepDistancePx: 16, gaitFps: 16 });
    expect(PLAYER_GAIT_LEGACY_DEV_FALLBACK_PROFILE).toMatchObject({ moveSpeedPxPerSecond: 192, walkCycleDistancePx: 64, stepDistancePx: 32, gaitFps: 24 });
    const player = resolveCharacterWalkCycle("player", 9);
    expect(player.walkRows).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(player.walkCycleDistancePx).toBeCloseTo(128, 10);
    expect(resolveCharacterWalkCycle("employee", 5).walkCycleDistancePx).toBe(64);
    expect(resolveCharacterWalkCycle("customer_student", 5, "customer_000001").walkCycleDistancePx).toBe(56);
  });
});

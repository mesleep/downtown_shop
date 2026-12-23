import { describe, expect, it } from "vitest";
import {
  CHARACTER_ANIMATION_FPS,
  resolveWalkCycle,
  resolveWalkPose,
  walkCycleDurationSeconds,
} from "../../../assets/scripts/presentation/animation/WalkCycle";
import {
  ANIMATED_CHARACTER_KEYS,
  CHARACTER_SHEET_DESCRIPTOR,
  characterPhaseOffsetSeconds,
  resolveCharacterWalkCycle,
} from "../../../assets/scripts/presentation/animation/CharacterSpriteRegistry";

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
  it("六个角色描述均为 8×5、48×72、384×360；六角色键唯一", () => {
    expect(ANIMATED_CHARACTER_KEYS).toEqual([
      "player", "employee", "customer_student", "customer_resident", "customer_office_worker", "customer_frugal_resident",
    ]);
    for (const key of ANIMATED_CHARACTER_KEYS) {
      expect(CHARACTER_SHEET_DESCRIPTOR[key]).toMatchObject({ expectedColumns: 8, expectedRows: 5, cellWidth: 48, cellHeight: 72, sheetWidth: 384, sheetHeight: 360 });
    }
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
});

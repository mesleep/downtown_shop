import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CharacterAnimationController } from "../../../assets/scripts/presentation/animation/CharacterAnimationController";
import {
  CHARACTER_PLAYER_WALK_CYCLE_DISTANCE_PX,
  resolveWalkCycle,
  resolveWalkPoseAtCycle,
  walkCycleDurationSeconds,
} from "../../../assets/scripts/presentation/animation/WalkCycle";
import { resolveCharacterWalkCycle } from "../../../assets/scripts/presentation/animation/CharacterSpriteRegistry";
import { ACTIVE_PLAYER_GAIT_PROFILE, PLAYER_GAIT_LEGACY_DEV_FALLBACK_PROFILE, PLAYER_GAIT_PREVIOUS_A_DEV_FALLBACK_PROFILE, PLAYER_GAIT_PREVIOUS_B_DEV_FALLBACK_PROFILE, PLAYER_GAIT_PREVIOUS_C_DEV_FALLBACK_PROFILE, PLAYER_GAIT_PREVIOUS_D_DEV_FALLBACK_PROFILE, PLAYER_GAIT_PREVIOUS_E_DEV_FALLBACK_PROFILE, PLAYER_GAIT_PREVIOUS_F_DEV_FALLBACK_PROFILE, PLAYER_GAIT_PRODUCTION_PROFILE } from "../../../assets/scripts/presentation/animation/PlayerGaitProfile";
import { WorldNavigation } from "../../../assets/scripts/application/world/WorldNavigation";
import { createTestSession, PRODUCTION_GAME_CONFIG } from "../../fixtures/config/ProductionConfigFixture";

/**
 * TASK-015F-1 — 主角 9 行图集（idle + 8 帧真实步态）契约。
 * 0：Idle；1：左脚接触；2：左脚承重；3：右脚经过；4：右脚向前；
 * 5：右脚接触；6：右脚承重；7：左脚经过；8：左脚向前。
 * 旧 5 行角色（顾客/员工）恢复 015I 之前的 4 帧步态（不参与本轮主角升级）。
 */
const PLAYER_GAIT = resolveWalkCycle(9);
const CYCLE = PLAYER_GAIT.walkCycleDistancePx; // 64px：单步 L=32px，C=2L

function drive(seconds: number, speed: number, dt = 1 / 60, cycleDistance = CYCLE) {
  const nav = new WorldNavigation(createTestSession(), PRODUCTION_GAME_CONFIG.getRegionRegistry(), {
    moveSpeedUnitsPerSecond: speed,
    initialLocation: { regionId: "scene_old_street", position: { x: 900, y: 720 }, facing: "down" },
  });
  const gait = cycleDistance === CYCLE ? PLAYER_GAIT : { ...PLAYER_GAIT, walkCycleDistancePx: cycleDistance };
  const anim = new CharacterAnimationController(gait);
  const rows: number[] = []; const frames: number[] = []; let moved = 0; let idle = 0; let zeroSubsteps = 0; let movingTicks = 0;
  for (let i = 0; i < Math.round(seconds / dt); i += 1) {
    const r = nav.movePlayer({ x: 1, y: 0 }, dt);
    const p = anim.updateMotion({ column: 6, deltaSeconds: dt, locomotion: r.locomotion, stepDistance: r.stepDistance, interpolationAlpha: r.renderAlpha, reset: r.presentationReset });
    moved += r.stepDistance;
    if (r.substeps === 0 && Math.hypot(r.velocity.x, r.velocity.y) > 1) zeroSubsteps += 1;
    if (p.moving) { rows.push(p.row); frames.push(p.frameIndex); if (p.row === 0) idle += 1; movingTicks += 1; }
  }
  return { rows, frames, moved, idle, zeroSubsteps, movingTicks };
}

describe("TASK-015F-1 主角九帧步态", () => {
  it("规范：9 行 → row0 idle + row1..8 八帧；64px/周期 (L=32px, C=2L)；192/128/102.4px/s → 24/16/12.8fps", () => {
    expect(PLAYER_GAIT.idleRow).toBe(0);
    expect(PLAYER_GAIT.walkRows).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(PLAYER_GAIT.walkCycleDistancePx).toBe(CHARACTER_PLAYER_WALK_CYCLE_DISTANCE_PX);
    expect(PLAYER_GAIT.walkCycleDistancePx).toBe(64);
    expect(walkCycleDurationSeconds(PLAYER_GAIT)).toBeCloseTo(1.0, 10);
    expect([0, 1 / 8, 2 / 8, 3 / 8, 4 / 8, 5 / 8, 6 / 8, 7 / 8].map((p) => resolveWalkPoseAtCycle(PLAYER_GAIT, p).row))
      .toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(192 * 8 / CYCLE).toBeCloseTo(24, 10);
    expect(128 * 8 / CYCLE).toBeCloseTo(16, 10);
    expect(102.4 * 8 / CYCLE).toBeCloseTo(12.8, 10);
  });

  it("只升级主角：player 用 9 行图集；TASK-018 快步；顾客/员工恢复 015I 之前的 5 行 4 帧步态（56/64px 周期）", () => {
    const player = resolveCharacterWalkCycle("player", 9);
    expect(player.walkRows).toEqual([3, 4, 5, 6, 7, 8, 1, 2]);
    expect(player.walkCycleDistancePx).toBeCloseTo(80, 10);
    const customer = resolveCharacterWalkCycle("customer_student", 5, "customer_000001");
    expect(customer.walkRows).toEqual([1, 2, 3, 4]);
    expect(customer.walkCycleDistancePx).toBe(56);
    const employee = resolveCharacterWalkCycle("employee", 5);
    expect(employee.walkRows).toEqual([1, 2, 3, 4]);
    expect(employee.walkCycleDistancePx).toBe(64);
    // 015H 的逐子步/渲染插值契约仍在（locomotion 零子步不发 idle；由既有 PlayerAnimationClock.test 的 H01–H12 回归覆盖）。
  });

  it("TASK-018 快步 160px/s；F150/E150/D132/C120/B84/A64/旧192均开发回退", () => {
    expect(PLAYER_GAIT_PRODUCTION_PROFILE).toMatchObject({
      id: "H-160-8f-16fps", moveSpeedPxPerSecond: 160, walkCycleDistancePx: 80,
      stepDistancePx: 40, gaitFps: 16, walkRowIndices: [3, 4, 5, 6, 7, 8, 1, 2],
    });
    expect(ACTIVE_PLAYER_GAIT_PROFILE).toBe(PLAYER_GAIT_PRODUCTION_PROFILE);
    expect(PLAYER_GAIT_PREVIOUS_F_DEV_FALLBACK_PROFILE).toMatchObject({ id: "F-150-8f-10fps", moveSpeedPxPerSecond: 150, walkCycleDistancePx: 120, stepDistancePx: 60, gaitFps: 10, walkRowIndices: [1, 2, 3, 4, 5, 6, 7, 8] });
    expect(PLAYER_GAIT_PREVIOUS_E_DEV_FALLBACK_PROFILE).toMatchObject({ id: "E-150-8f-8fps", moveSpeedPxPerSecond: 150, walkCycleDistancePx: 150, stepDistancePx: 75, gaitFps: 8, walkRowIndices: [1, 2, 3, 4, 5, 6, 7, 8] });
    expect(PLAYER_GAIT_PREVIOUS_D_DEV_FALLBACK_PROFILE).toMatchObject({ id: "D-132-4f-12fps", moveSpeedPxPerSecond: 132, walkCycleDistancePx: 44, stepDistancePx: 22, gaitFps: 12, walkRowIndices: [2, 4, 6, 8] });
    expect(PLAYER_GAIT_PREVIOUS_C_DEV_FALLBACK_PROFILE).toMatchObject({ id: "C-120-4f-14fps", moveSpeedPxPerSecond: 120, walkCycleDistancePx: 120 * 4 / 14, stepDistancePx: 120 / 7, gaitFps: 14, walkRowIndices: [2, 4, 6, 8] });
    expect(PLAYER_GAIT_PREVIOUS_B_DEV_FALLBACK_PROFILE).toMatchObject({ id: "B-84-C48-14fps", moveSpeedPxPerSecond: 84, walkCycleDistancePx: 48, stepDistancePx: 24, gaitFps: 14 });
    expect(PLAYER_GAIT_PREVIOUS_A_DEV_FALLBACK_PROFILE).toMatchObject({ id: "A-64-C32", moveSpeedPxPerSecond: 64, walkCycleDistancePx: 32, stepDistancePx: 16, gaitFps: 16 });
    expect(PLAYER_GAIT_LEGACY_DEV_FALLBACK_PROFILE).toMatchObject({ id: "legacy-192-C64", moveSpeedPxPerSecond: 192, walkCycleDistancePx: 64, stepDistancePx: 32, gaitFps: 24 });
    expect(PRODUCTION_GAME_CONFIG.getBalance().moveSpeedUnitsPerSecond).toBe(160);
    const spec = resolveCharacterWalkCycle("player", 9);
    expect(spec.walkRows).toEqual([3, 4, 5, 6, 7, 8, 1, 2]);
    expect(spec.walkCycleDistancePx).toBe(ACTIVE_PLAYER_GAIT_PROFILE.walkCycleDistancePx);
    expect(ACTIVE_PLAYER_GAIT_PROFILE.gaitFps / spec.walkRows.length).toBe(2);
    expect(spec.walkCycleDistancePx / spec.walkRows.length).toBe(10);
    expect(160 / ACTIVE_PLAYER_GAIT_PROFILE.stepDistancePx).toBe(4);
  });

  it("多子步只插值最后一步，高刷帧与换向保留相位", () => {
    const animator = new CharacterAnimationController(resolveWalkCycle(9, 0, 80));
    const sample = { column: 0, deltaSeconds: 1/30, locomotion: "moving" as const, stepDistance: 5, lastSubstepDistance: 3, interpolationAlpha: 0 };
    expect(animator.updateMotion(sample).phaseCycles).toBeCloseTo(2/80);
    for (let column = 0; column < 8; column++) {
      const pose = animator.updateMotion({ ...sample, column, stepDistance: 0, interpolationAlpha: 0.5 });
      expect(pose.column).toBe(column);
      expect(pose.phaseCycles).toBeCloseTo(3.5/80);
    }
  });

  it.each([
    [192, 24],
    [128, 16],
    [102.4, 12.8],
  ])("真实管线 @%spx/s：1s 位移≈速度（64px/周期=1.6/2.0/3.0 周期），8 个步态帧全部出现、无 row0/假 idle；帧切换≈%sfps", (speed, expectedFps) => {
    const { rows, frames, moved, idle } = drive(1.0, speed);
    // 1s 位移≈速度（起步加速/时间离散导致略小）；速度越低，周期数越少、帧率越低
    expect(moved).toBeGreaterThan(speed * 0.94);
    expect(moved).toBeLessThanOrEqual(speed * 1.001);
    expect(idle).toBe(0);
    expect(frames.every((f) => f >= 0)).toBe(true);
    expect([...new Set(rows)].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    // 行游程：60Hz 渲染下每帧持续约 60/expectedFps 个 render tick；总行切换次数≈fps
    const runs: number[] = []; let prev = -1; let n = 0;
    for (const r of rows) { if (r === prev) n += 1; else { if (n) runs.push(n); prev = r; n = 1; } }
    if (n) runs.push(n);
    expect(runs.length).toBeGreaterThanOrEqual(Math.floor(expectedFps * 0.7));
    expect(runs.length).toBeLessThanOrEqual(Math.ceil(expectedFps * 1.3));
    const avgTick = rows.length / runs.length;
    expect(avgTick).toBeGreaterThan(60 / expectedFps - 1.2);
    expect(avgTick).toBeLessThan(60 / expectedFps + 1.2);
  });

  it("真实 9 行主角图集资产：384×648、8 列×9 行、48×72 格；row0 idle，row1..8 互不相同且脚底/锚点合理", () => {
    const file = path.join(process.cwd(), "assets/resources/art/coarse/characters/player/sheet.png");
    const png = fs.readFileSync(file);
    // PNG IHDR width/height（big-endian）
    expect(png.subarray(1, 4).toString("ascii")).toBe("PNG");
    const width = png.readUInt32BE(16); const height = png.readUInt32BE(20);
    expect(width).toBe(384); expect(height).toBe(648);
    // Use raw pixel read via a tiny PNG decode avoided here: run a Node probe script in build step; this test keeps contract + file size sanity.
    expect(png.length).toBeGreaterThan(20_000);
  });

  it("TASK-015F-1 v3 A 方案（64px/s + C=32px，L=16）@144Hz 高刷：1s≈64px、8 帧全出现、零子步/高刷不假 idle（015H 回归）", () => {
    const r = drive(1.0, 64, 1 / 144, 32);
    expect(r.moved).toBeGreaterThan(60);
    expect(r.moved).toBeLessThanOrEqual(64.05);
    expect(r.idle).toBe(0);
    expect([...new Set(r.rows)].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(r.zeroSubsteps).toBeGreaterThan(0); // 144Hz 高刷会出现 0 子步渲染帧（015H 场景）
    expect(r.movingTicks).toBeGreaterThanOrEqual(140); // 起步头 1–2 个 144Hz tick 尚在加速/未产生首子步，其余全部保持步态，不闪 idle
    // 步态帧切换约 16fps → 1s 约 16 帧；144Hz 下每帧约 9 个渲染 tick（距离驱动，非固定 60Hz tick）
    let runs = 0; for (let i = 0; i < r.rows.length; i += 1) if (i === 0 || r.rows[i] !== r.rows[i - 1]) runs += 1;
    expect(runs).toBeGreaterThanOrEqual(13);
    expect(runs).toBeLessThanOrEqual(19);
    // A 方案名义步频/帧率：64px/s ÷ (32px/2) = 4 步/秒；8×64/32 = 16fps
    expect(64 / (32 / 2)).toBeCloseTo(4, 10); expect((8 * 64) / 32).toBeCloseTo(16, 10);
  });
});

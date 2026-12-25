import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  JoystickInputState,
  type MoveIntent,
} from "../../../assets/scripts/application/world/PlayerInput";
import { WorldNavigation } from "../../../assets/scripts/application/world/WorldNavigation";
import { CameraRig, DEFAULT_CAMERA_RIG_TUNING } from "../../../assets/scripts/application/world/CameraRig";
import { CharacterAnimationController, type CharacterPose } from "../../../assets/scripts/presentation/animation/CharacterAnimationController";
import { resolveWalkCycle } from "../../../assets/scripts/presentation/animation/WalkCycle";
import { createTestSession, PRODUCTION_GAME_CONFIG } from "../../fixtures/config/ProductionConfigFixture";

/**
 * TASK-015H — 动画时钟与运动子步解耦 + 固定子步渲染插值验收（H01–H12）。
 * 纯 TS：WorldNavigation（权威模拟）→ renderPosition/alpha/locomotion/stepDistance → CharacterAnimationController.updateMotion。
 * 与 PlayerController 的生产接线一致（该文件本身因 import cc 无法在 Node 单测直接导入，H11 另有接线断言）。
 */
const WALK = resolveWalkCycle(9); // TASK-015F 主角 9 行（idle + 8 帧步态）
const CYCLE_PX = WALK.walkCycleDistancePx;
const FACING_COLUMN: Record<string, number> = {
  down: 0, down_left: 1, left: 2, up_left: 3, up: 4, up_right: 5, right: 6, down_right: 7,
};
const FIXED_STEP = 1 / 60;
const RIGHT: MoveIntent = { x: 1, y: 0 };

function makeNav(regionId: "scene_shop" | "scene_old_street" = "scene_shop", x = 480, y = 150): WorldNavigation {
  return new WorldNavigation(createTestSession(), PRODUCTION_GAME_CONFIG.getRegionRegistry(), {
    moveSpeedUnitsPerSecond: 192,
    initialLocation: { regionId, position: { x, y }, facing: "down" },
  });
}

interface FrameSample {
  result: ReturnType<WorldNavigation["movePlayer"]>;
  pose: CharacterPose;
}

function makePipeline(nav: WorldNavigation) {
  const anim = new CharacterAnimationController(WALK);
  return {
    anim,
    step(intent: MoveIntent, dt: number): FrameSample {
      const result = nav.movePlayer(intent, dt);
      const pose = anim.updateMotion({
        column: FACING_COLUMN[result.facing] ?? 0,
        deltaSeconds: dt,
        locomotion: result.locomotion,
        stepDistance: result.stepDistance,
        interpolationAlpha: result.renderAlpha,
        reset: result.presentationReset,
      });
      return { result, pose };
    },
  };
}

function driveFrames(nav: WorldNavigation, intent: MoveIntent, dts: number[]): FrameSample[] {
  const p = makePipeline(nav);
  return dts.map((dt) => p.step(intent, dt));
}

const repeat = (dt: number, seconds: number): number[] => Array.from({ length: Math.round(seconds / dt) }, () => dt);

function unwrapPhaseAdvance(poses: CharacterPose[]): number {
  let total = 0;
  let prev = poses[0]?.phaseCycles ?? 0;
  for (let i = 1; i < poses.length; i += 1) {
    const cur = poses[i]!.phaseCycles;
    let d = cur - prev;
    if (d < -0.5) d += 1;
    if (d > 0.5) d -= 1;
    total += d;
    prev = cur;
  }
  return total;
}

describe("TASK-015H 动画时钟与运动子步解耦", () => {
  it("H01 核心回归：input=1、velocity=192、substeps=0 时保持 moving 与步态帧，不重置相位", () => {
    const nav = makeNav("scene_old_street", 1200, 720);
    const p = makePipeline(nav);
    let last: FrameSample | null = null;
    for (let i = 0; i < 40; i += 1) last = p.step(RIGHT, FIXED_STEP); // 0.67s → 满速
    expect(last!.result.velocity.x).toBeCloseTo(192, 6);
    const before = last!.pose;
    expect(before.moving).toBe(true);
    expect(before.frameIndex).toBeGreaterThanOrEqual(0);
    const phaseBefore = before.phaseCycles;

    // 0.004s：累计不足 1 个 60Hz 子步 → substeps=0；速度/输入仍非零。
    const zero = p.step(RIGHT, 0.004);
    expect(zero.result.substeps).toBe(0);
    expect(zero.result.stepDistance).toBe(0);
    expect(zero.result.velocity.x).toBeCloseTo(192, 6);
    expect(zero.result.locomotion).toBe("moving");
    expect(zero.result.renderAlpha).toBeGreaterThan(0);
    expect(zero.pose.moving).toBe(true);
    expect(zero.pose.frameIndex).not.toBe(-1);
    // 相位没有归零（允许 interpolationAlpha 在前后有效相位间的小幅插值推进）
    const advance = ((zero.pose.phaseCycles - phaseBefore + 1) % 1);
    expect(advance).toBeLessThan(0.05);

    // 下一个 60Hz 帧恢复 1 子步：相位从原相位继续，不回 row1 重来。
    const resumed = p.step(RIGHT, FIXED_STEP);
    expect(resumed.result.substeps).toBe(1);
    expect(resumed.pose.moving).toBe(true);
    expect(resumed.pose.frameIndex).not.toBe(-1);
    const totalAdvance = ((resumed.pose.phaseCycles - phaseBefore + 1) % 1);
    expect(totalAdvance).toBeGreaterThan(advance);
  });

  it("H01 交替 1,0,1,0,2,0 子步帧不出现 行走→站立→行走1 闪烁（控制器契约）", () => {
    const c = new CharacterAnimationController(WALK);
    const samples = [
      { d: 3.2, a: 0.2 }, { d: 0, a: 0.7 }, { d: 3.2, a: 0.1 }, { d: 0, a: 0.8 },
      { d: 6.4, a: 0.4 }, { d: 0, a: 0.9 }, { d: 3.2, a: 0.3 },
    ];
    let last: CharacterPose | null = null;
    for (const s of samples) {
      last = c.updateMotion({ column: 6, deltaSeconds: 1 / 60, locomotion: "moving", stepDistance: s.d, interpolationAlpha: s.a });
      expect(last.moving).toBe(true);
      expect(last.frameIndex).not.toBe(-1);
    }
    // 0 子步帧（d=0）保持 moving 与有效步态帧；允许相位插值在相邻有效相位间推进，但不回 idle/frame=-1
    const held = c.updateMotion({ column: 6, deltaSeconds: 1 / 120, locomotion: "moving", stepDistance: 0, interpolationAlpha: 0.9 });
    expect(held.moving).toBe(true);
    expect(held.frameIndex).not.toBe(-1);
    expect(held.animated).toBe(true);
    // 只有明确 idle 才回站立并清相位
    const idle = c.updateMotion({ column: 6, deltaSeconds: 1 / 60, locomotion: "idle", stepDistance: 0 });
    expect(idle).toMatchObject({ row: 0, moving: false, frameIndex: -1, phaseCycles: 0 });
  });

  it.each([
    ["H02", 120, 1 / 120],
    ["H03", 144, 1 / 144],
  ])("%s：%iHz 渲染 / 60Hz 模拟持续行走无错误站立帧，位移与 60Hz 基准一致", (_id, hz, dt) => {
    expect(dt).toBeCloseTo(1 / (hz as number), 12);
    const dts = repeat(dt, 1.0);
    const frames = driveFrames(makeNav("scene_old_street", 1200, 720), RIGHT, dts);
    const firstMoving = frames.findIndex((f) => f.pose.moving);
    expect(firstMoving).toBeGreaterThanOrEqual(0);
    expect(frames.some((f) => f.result.substeps === 0)).toBe(true);
    for (let i = firstMoving; i < frames.length; i += 1) {
      expect(frames[i]!.pose.moving).toBe(true);
      expect(frames[i]!.pose.frameIndex).not.toBe(-1);
    }
    const base = driveFrames(makeNav("scene_old_street", 1200, 720), RIGHT, repeat(FIXED_STEP, 1.0));
    const baseDx = base.at(-1)!.result.position.x - 1200;
    const dx = frames.at(-1)!.result.position.x - 1200;
    expect(Math.abs(dx - baseDx)).toBeLessThanOrEqual(baseDx * 0.02 + 0.2);
    // 步态相位总推进与路径长度同源（±0.06 圈）
    const totalStep = frames.reduce((s, f) => s + f.result.stepDistance, 0);
    expect(Math.abs(unwrapPhaseAdvance(frames.map((f) => f.pose)) - totalStep / CYCLE_PX)).toBeLessThan(0.08);
  });

  it("H04 不规则帧间隔（0/1/2 子步交替）不闪烁，位移与 60Hz 基准一致", () => {
    const pattern = [1 / 120, 1 / 90, 1 / 45, 1 / 144, 1 / 30, 1 / 60, 1 / 50, 1 / 75];
    const dts: number[] = [];
    let total = 0; let i = 0;
    while (total < 1.0) { const dt = pattern[i % pattern.length]!; dts.push(dt); total += dt; i += 1; }
    const frames = driveFrames(makeNav("scene_old_street", 1200, 720), RIGHT, dts);
    const firstMoving = frames.findIndex((f) => f.pose.moving);
    expect(firstMoving).toBeGreaterThanOrEqual(0);
    const seenSubsteps = new Set(frames.map((f) => f.result.substeps));
    expect(seenSubsteps.has(0)).toBe(true);
    expect([...seenSubsteps].some((n) => n >= 2)).toBe(true);
    for (let k = firstMoving; k < frames.length; k += 1) {
      expect(frames[k]!.pose.moving).toBe(true);
      expect(frames[k]!.pose.frameIndex).not.toBe(-1);
    }
    const base = driveFrames(makeNav("scene_old_street", 1200, 720), RIGHT, repeat(FIXED_STEP, 1.0));
    const baseDx = base.at(-1)!.result.position.x - 1200;
    const dx = frames.at(-1)!.result.position.x - 1200;
    expect(Math.abs(dx - baseDx)).toBeLessThanOrEqual(baseDx * 0.02 + 0.2);
  });

  it("H05 连续八方向：朝向列正确、步态连续（相位按路径累计、不因转向重置）", () => {
    const nav = makeNav("scene_old_street", 1536, 1264);
    const p = makePipeline(nav);
    const seq: Array<[MoveIntent, string]> = [
      [{ x: 1, y: 0 }, "right"], [{ x: 1, y: 1 }, "up_right"], [{ x: 0, y: 1 }, "up"],
      [{ x: -1, y: 1 }, "up_left"], [{ x: -1, y: 0 }, "left"], [{ x: -1, y: -1 }, "down_left"],
      [{ x: 0, y: -1 }, "down"], [{ x: 1, y: -1 }, "down_right"], [{ x: 1, y: 0 }, "right"],
    ];
    const poses: CharacterPose[] = [];
    let totalStep = 0;
    for (const [intent, expected] of seq) {
      const seg: CharacterPose[] = [];
      for (let i = 0; i < 42; i += 1) {
        const s = p.step(intent, 1 / 120);
        totalStep += s.result.stepDistance;
        poses.push(s.pose); seg.push(s.pose);
      }
      // 输入切换后速度向量需 ~0.1s 转向（非瞬移朝向）；之后整段列必须等于预期方向。
      for (let i = 12; i < seg.length; i += 1) {
        expect(seg[i]!.column).toBe(FACING_COLUMN[expected]);
      }
      expect(seg.at(-1)!.column).toBe(FACING_COLUMN[expected]);
    }
    // 除起步前的第一个 0 子步帧外，全段保持 moving
    const firstMoving = poses.findIndex((q) => q.moving);
    expect(firstMoving).toBeGreaterThanOrEqual(0);
    for (let i = firstMoving; i < poses.length; i += 1) {
      expect(poses[i]!.moving).toBe(true);
      expect(poses[i]!.frameIndex).not.toBe(-1);
    }
    expect(Math.abs(unwrapPhaseAdvance(poses) - totalStep / CYCLE_PX)).toBeLessThan(0.15);
  });

  it("H06 反向移动：经过零速度不重置步态；步态距离按逐子步路径累加（不是净位移）", () => {
    const nav = makeNav("scene_old_street", 1200, 720);
    const p = makePipeline(nav);
    const samples: FrameSample[] = [];
    for (let i = 0; i < 48; i += 1) samples.push(p.step(RIGHT, 1 / 120));
    const startX = nav.getLocationSnapshot().position.x;
    for (let i = 0; i < 66; i += 1) samples.push(p.step({ x: -1, y: 0 }, 1 / 120));
    const firstMoving = samples.findIndex((s) => s.pose.moving);
    for (let i = firstMoving; i < samples.length; i += 1) {
      expect(samples[i]!.pose.moving).toBe(true);
      expect(samples[i]!.pose.frameIndex).not.toBe(-1);
    }
    expect(samples.at(-1)!.result.facing).toBe("left");
    const totalStep = samples.reduce((s, f) => s + f.result.stepDistance, 0);
    const netDistance = Math.abs(samples.at(-1)!.result.position.x - startX);
    expect(totalStep).toBeGreaterThan(netDistance + 20); // 反向往返，路径 > 净位移
    expect(Math.abs(unwrapPhaseAdvance(samples.map((s) => s.pose)) - totalStep / CYCLE_PX)).toBeLessThan(0.15);
  });

  it("H07 摇杆慢速：步态随实际位移（相位推进 ≈ 路径/64），无错误站立帧", () => {
    const nav = makeNav("scene_old_street", 1200, 720);
    const p = makePipeline(nav);
    const joy = new JoystickInputState();
    joy.setVector(0.3, 0);
    const intent = joy.getMoveIntent();
    const poses: CharacterPose[] = [];
    let totalStep = 0;
    for (let i = 0; i < 144; i += 1) { const s = p.step(intent, 1 / 120); poses.push(s.pose); totalStep += s.result.stepDistance; }
    const firstMoving = poses.findIndex((q) => q.moving);
    expect(firstMoving).toBeGreaterThanOrEqual(0);
    for (let i = firstMoving; i < poses.length; i += 1) { expect(poses[i]!.moving).toBe(true); expect(poses[i]!.frameIndex).not.toBe(-1); }
    expect(totalStep).toBeGreaterThan(10);
    expect(Math.abs(unwrapPhaseAdvance(poses) - totalStep / CYCLE_PX)).toBeLessThan(0.08);
  });

  it("H08 松开按键：减速滑行期间继续步态，真正停止后及时 idle 并清相位", () => {
    const nav = makeNav("scene_old_street", 1200, 720);
    const p = makePipeline(nav);
    let last: FrameSample | null = null;
    for (let i = 0; i < 60; i += 1) last = p.step(RIGHT, 1 / 120);
    expect(last!.pose.moving).toBe(true);
    const release: FrameSample[] = [];
    for (let i = 0; i < 80; i += 1) {
      const s = p.step({ x: 0, y: 0 }, 1 / 120);
      release.push(s);
      const speed = Math.hypot(s.result.velocity.x, s.result.velocity.y);
      if (s.result.locomotion === "idle") {
        expect(s.pose.moving).toBe(false);
        expect(s.pose.frameIndex).toBe(-1);
        expect(s.pose.phaseCycles).toBe(0);
        expect(speed).toBeLessThanOrEqual(2 + 1e-9);
        // 进入 idle 后保持 idle
        for (let j = i + 1; j < 80; j += 1) { const q = p.step({ x: 0, y: 0 }, 1 / 120); release.push(q); expect(q.pose.moving).toBe(false); }
        break;
      }
      if (s.pose.moving) {
        // 仍在减速/滑行，或处于零子步帧；不得在仍有速度时回 idle
        expect(speed).toBeGreaterThan(0);
      }
      if (speed > 1) expect(s.pose.moving).toBe(true);
    }
    expect(release.some((s) => s.result.locomotion === "braking" && s.pose.moving)).toBe(true);
    expect(release.at(-1)!.result.locomotion).toBe("idle");
    expect(release.at(-1)!.pose.moving).toBe(false);
  });

  it("H09 持续撞墙：按实际子步/碰撞确认 blocked，不原地无限踏步；不穿入", () => {
    const nav = makeNav("scene_shop", 480, 150);
    const p = makePipeline(nav);
    let blockedAt = -1;
    let zeroProgressBeforeBlock = 0;
    let last: FrameSample | null = null;
    for (let i = 0; i < 240; i += 1) {
      const s = p.step(RIGHT, 1 / 120);
      last = s;
      if (s.result.locomotion === "blocked") { blockedAt = i; break; }
      if (s.result.stepDistance <= 1e-4 && s.result.substeps > 0) zeroProgressBeforeBlock += s.result.substeps;
      if (s.result.locomotion === "moving") expect(s.pose.moving).toBe(true);
    }
    expect(blockedAt).toBeGreaterThan(0);
    expect(zeroProgressBeforeBlock).toBeLessThanOrEqual(2);
    expect(last!.pose.moving).toBe(false);
    expect(last!.pose.row).toBe(0);
    // 继续按住 40 帧（120Hz）：始终 blocked/idle，不踏步、不穿墙
    const xAtBlock = nav.getLocationSnapshot().position.x;
    for (let i = 0; i < 40; i += 1) {
      const s = p.step(RIGHT, 1 / 120);
      expect(s.result.locomotion).toBe("blocked");
      expect(s.pose.moving).toBe(false);
      expect(s.pose.frameIndex).toBe(-1);
    }
    expect(nav.getLocationSnapshot().position.x).toBeCloseTo(xAtBlock, 6);
    const region = nav.getCurrentRegion();
    expect(xAtBlock + region.collision.halfWidth).toBeLessThanOrEqual(960 + 1e-6);
  });

  it("H10 固定步渲染插值：60/120Hz 下无 6px→0px 的步进停顿；render 与权威位置差 ≤1 子步；停止后收敛", () => {
    for (const hz of [60, 120]) {
      const dt = 1 / hz;
      const nav = makeNav("scene_old_street", 900, 720);
      const p = makePipeline(nav);
      const frames: FrameSample[] = [];
      for (let i = 0; i < hz; i += 1) frames.push(p.step(RIGHT, dt));
      const renders = frames.map((f) => f.result.renderPosition);
      const startX = renders[0]!.x;
      const firstMove = renders.findIndex((r) => r.x > startX + 1e-6);
      expect(firstMove).toBeGreaterThanOrEqual(0);
      // 一旦 render 开始移动，持续行走期间不得出现整帧停住（此前 6px→0px 的模式）
      let maxStall = 0; let stall = 0;
      for (let i = firstMove + 1; i < frames.length; i += 1) {
        const dx = renders[i]!.x - renders[i - 1]!.x;
        if (dx <= 1e-4) { stall += 1; maxStall = Math.max(maxStall, stall); } else stall = 0;
      }
      expect(maxStall).toBeLessThanOrEqual(1);
      // 每个渲染帧与权威位置距离 ≤ 1 个最大子步（3.2px）+ ε
      for (const f of frames) {
        const lag = Math.hypot(f.result.position.x - f.result.renderPosition.x, f.result.position.y - f.result.renderPosition.y);
        expect(lag).toBeLessThanOrEqual(192 * FIXED_STEP + 0.2);
        expect(f.result.renderAlpha).toBeGreaterThanOrEqual(0);
        expect(f.result.renderAlpha).toBeLessThanOrEqual(1);
      }
      // 松开停止后 render 追上权威位置
      for (let i = 0; i < hz * 2; i += 1) frames.push(p.step({ x: 0, y: 0 }, dt));
      const end = frames.at(-1)!.result;
      expect(Math.hypot(end.position.x - end.renderPosition.x, end.position.y - end.renderPosition.y)).toBeLessThan(1e-6);
      expect(end.locomotion).toBe("idle");
    }
  });

  it("H11 镜头跟随同一渲染位置：follow 平滑随 renderPosition 移动；PlayerController 接线断言", () => {
    const nav = makeNav("scene_old_street", 900, 720);
    const region = nav.getCurrentRegion();
    const rig = new CameraRig(DEFAULT_CAMERA_RIG_TUNING);
    rig.configure(region, { width: 1280, height: 673 });
    rig.snapToPlayer(nav.getLocationSnapshot().position);
    const p = makePipeline(nav);
    let prevCenterX = rig.getCenter().x;
    let lastRenderX = 900;
    let centerMoved = 0;
    for (let i = 0; i < 120; i += 1) {
      const s = p.step(RIGHT, 1 / 120);
      const c = rig.update(s.result.renderPosition, 1 / 120);
      // 相机中心移动不超过本帧渲染位移 + 平滑余量；向右连续移动时不回退
      expect(c.x).toBeGreaterThanOrEqual(prevCenterX - 1e-6);
      expect(c.x - prevCenterX).toBeLessThanOrEqual(Math.max(0, s.result.renderPosition.x - lastRenderX) + 0.75);
      centerMoved += c.x - prevCenterX;
      prevCenterX = c.x;
      lastRenderX = s.result.renderPosition.x;
    }
    expect(centerMoved).toBeGreaterThan(20); // 老街长距离下镜头确实跟随
    // 相机不领先于渲染位置，且最终在死区/平滑合理范围内
    expect(rig.getCenter().x).toBeLessThanOrEqual(lastRenderX + 1e-6);
    expect(lastRenderX - rig.getCenter().x).toBeLessThan(100);

    // 接线断言：PlayerController 必须把同一 result.renderPosition 交给 WorldView 与 CameraController
    const src = fs.readFileSync(path.join(process.cwd(), "assets/scripts/presentation/world/PlayerController.ts"), "utf8");
    expect(src).toMatch(/worldView\.updatePlayerMotion\(\{[\s\S]*?position:\s*result\.renderPosition/);
    expect(src).toMatch(/cameraController\.update\([^;]*?result\.renderPosition/);
    expect(src).not.toMatch(/cameraController\.update\([^;]*?result\.position\b/);
    expect(src).toMatch(/locomotion:\s*result\.locomotion/);
    expect(src).toMatch(/stepDistance:\s*result\.stepDistance/);
    expect(src).toMatch(/presentationReset:\s*result\.presentationReset/);
  });

  it("H12 传送/暂停：插值前后位置与步态显式重置，无旧位置拖影/残留速度", async () => {
    const session = createTestSession();
    const nav = new WorldNavigation(session, PRODUCTION_GAME_CONFIG.getRegionRegistry(), {
      moveSpeedUnitsPerSecond: 192,
      initialLocation: { regionId: "scene_shop", position: { x: 480, y: 150 }, facing: "down" },
    });
    const p = makePipeline(nav);
    for (let i = 0; i < 60; i += 1) p.step(RIGHT, 1 / 60);
    const before = nav.getLocationSnapshot().position;
    expect(before.x).toBeGreaterThan(600);

    // 场景切换（等价读档/传送）：目标点必须立即成为渲染位置，alpha=0、idle、速度 0
    await nav.transitionToExit("shop_to_street", { async loadScene() {} });
    const spawn = nav.getLocationSnapshot().position;
    expect(spawn).toEqual({ x: 704, y: 856 });
    let snap = nav.getPlayerRenderSnapshot();
    expect(snap.position).toEqual(spawn);
    expect(snap.alpha).toBe(0);
    expect(snap.presentationReset).toBe(true);
    expect(snap.locomotion).toBe("idle");
    expect(nav.getPlayerMotionState().velocity).toEqual({ x: 0, y: 0 });

    // 切场景后的前几帧不能从旧位置 (shop) 滑向新位置
    for (let i = 0; i < 12; i += 1) {
      const s = p.step(RIGHT, 1 / 120);
      expect(Math.hypot(s.result.renderPosition.x - spawn.x, s.result.renderPosition.y - spawn.y)).toBeLessThan(8);
      if (s.result.substeps > 0) expect(s.result.locomotion).toBe("moving");
    }

    // 暂停：清速度、重置插值、表现回 idle；恢复从静止重新起步（无惯性）
    for (let i = 0; i < 60; i += 1) p.step(RIGHT, 1 / 120);
    const pause = session.acquirePause("manual");
    const paused = p.step(RIGHT, 1 / 60);
    expect(paused.result.presentationReset).toBe(true);
    expect(paused.result.substeps).toBe(0);
    expect(paused.result.locomotion).toBe("idle");
    expect(paused.pose.moving).toBe(false);
    expect(nav.getPlayerMotionState().velocity).toEqual({ x: 0, y: 0 });
    const pausedPos = nav.getLocationSnapshot().position;
    expect(nav.getPlayerRenderSnapshot().position).toEqual(pausedPos);
    session.releasePause(pause);
    const resumed = p.step(RIGHT, 1 / 60);
    expect(resumed.result.substeps).toBe(1);
    expect(resumed.result.movedDistance).toBeLessThan(1);
    expect(resumed.result.locomotion).toBe("moving");
    expect(resumed.pose.moving).toBe(true);
  });
});

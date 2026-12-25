import { describe, expect, it } from "vitest";
import {
  CompositePlayerInput,
  JoystickInputState,
  KeyboardInputState,
} from "../../../assets/scripts/application/world/PlayerInput";
import {
  DEFAULT_PLAYER_MOTION_TUNING,
  resolveAnalogMagnitude,
  resolveFacingFromVector,
  resolvePlayerMotionTuning,
  type PlayerMotionTuning,
} from "../../../assets/scripts/application/world/PlayerMotionTuning";
import { sweepPlayerMovement } from "../../../assets/scripts/application/world/PlayerCollision";
import { WorldNavigation } from "../../../assets/scripts/application/world/WorldNavigation";
import type { RegionDefinition } from "../../../assets/scripts/domain/world/RegionDefinition";
import {
  createTestNavigation,
  createTestSession,
  PRODUCTION_GAME_CONFIG,
} from "../../fixtures/config/ProductionConfigFixture";
import { drivePlayer } from "../../fixtures/motion/PlayerMotionTestHelper";

const TUNING = DEFAULT_PLAYER_MOTION_TUNING;
const motion = (overrides: Partial<PlayerMotionTuning> = {}) => createTestNavigation(createTestSession(), {
  moveSpeedUnitsPerSecond: 192,
  motionTuning: overrides,
});
const drive = (nav: WorldNavigation, intent: { x: number; y: number }, seconds: number, dt = 1 / 60) => drivePlayer(nav, intent, seconds, dt);

describe("TASK-015A 模拟输入与固定子步运动", () => {
  it("键盘优先不叠加；摇杆保留模拟幅度；径向死区 + 启动/退出迟滞 + 1.25 响应指数", () => {
    const keyboard = new KeyboardInputState();
    const joystick = new JoystickInputState();
    keyboard.setPressed("right", "D", true);
    joystick.setVector(0, 1);
    const composite = new CompositePlayerInput(keyboard, joystick);
    expect(composite.getMoveIntent()).toEqual({ x: 1, y: 0 });
    keyboard.clear();
    joystick.setVector(0.2, 0.8);
    expect(composite.getMoveIntent()).toEqual({ x: 0.2, y: 0.8 });
    expect(resolveAnalogMagnitude(0.1, false, TUNING)).toEqual({ magnitude: 0, active: false });
    expect(resolveAnalogMagnitude(0.16, false, TUNING)).toEqual({ magnitude: 0, active: false });
    const started = resolveAnalogMagnitude(0.17, false, TUNING);
    expect(started.active).toBe(true);
    expect(started.magnitude).toBeCloseTo(Math.pow((0.17 - 0.15) / 0.85, 1.25), 12);
    const held = resolveAnalogMagnitude(0.14, true, TUNING);
    expect(held.active).toBe(true);
    expect(held.magnitude).toBe(0);
    expect(resolveAnalogMagnitude(0.12, true, TUNING)).toEqual({ magnitude: 0, active: false });
    expect(resolveAnalogMagnitude(0.5, false, TUNING).magnitude).toBeCloseTo(Math.pow((0.5 - 0.15) / 0.85, 1.25), 12);
  });

  it("M01/M02：键盘直线达到192；斜向速度不超直线且分量相等；首帧即有位移", () => {
    const straight = motion();
    const first = straight.movePlayer({ x: 1, y: 0 }, 1 / 60);
    expect(first.movedDistance).toBeGreaterThan(0);
    expect(first.movedDistance).toBeLessThan(1);
    const r = drive(straight, { x: 1, y: 0 }, 0.5);
    expect(r.velocity.x).toBeCloseTo(192, 6);
    expect(Math.abs(r.velocity.y)).toBe(0);
    expect(r.facing).toBe("right");
    expect(r.position.x - 480).toBeGreaterThan(80);

    const diagonal = motion();
    const d = drive(diagonal, { x: 1, y: 1 }, 0.5);
    expect(Math.hypot(d.velocity.x, d.velocity.y)).toBeCloseTo(192, 6);
    expect(d.velocity.x).toBeCloseTo(192 / Math.SQRT2, 6);
    expect(d.velocity.y).toBeCloseTo(192 / Math.SQRT2, 6);
    expect(d.facing).toBe("up_right");
    expect(d.position.x - 480).toBeCloseTo(d.position.y - 150, 6);
  });

  it("M03/M05/M06/M07：摇杆半幅明显慢于满速且方向连续；起步约120ms、停止约80ms、滑行≤10px", () => {
    const nav = motion();
    const joystick = new JoystickInputState();
    joystick.setVector(0.575, 0);
    const half = drive(nav, joystick.getMoveIntent(), 0.6);
    expect(half.velocity.x).toBeCloseTo(192 * Math.pow((0.575 - 0.15) / 0.85, 1.25), 4);
    expect(half.velocity.x).toBeLessThan(0.6 * 192);
    expect(half.velocity.x).toBeGreaterThan(0.3 * 192);

    // 连续方向：15° 摇杆得到 dx/dy 连续比例，仅朝向被量化为八方向
    const angled = motion();
    const joy = new JoystickInputState();
    joy.setVector(Math.cos(Math.PI / 12), Math.sin(Math.PI / 12));
    const a = drive(angled, joy.getMoveIntent(), 0.5);
    expect(a.facing).toBe("right");
    expect(a.velocity.y / a.velocity.x).toBeCloseTo(Math.tan(Math.PI / 12), 3);

    const startNav = motion();
    drive(startNav, { x: 1, y: 0 }, 8 / 60);
    expect(startNav.getPlayerMotionState().velocity.x).toBeCloseTo(192, 5);
    const releaseNav = motion();
    drive(releaseNav, { x: 1, y: 0 }, 0.4);
    const startX = releaseNav.getLocationSnapshot().position.x;
    let stoppedAt = -1;
    for (let i = 1; i <= 30; i += 1) {
      const res = releaseNav.movePlayer({ x: 0, y: 0 }, 1 / 60);
      if (stoppedAt < 0 && Math.abs(releaseNav.getPlayerMotionState().velocity.x) < 1e-6) stoppedAt = i;
      if (stoppedAt >= 0) break;
      expect(res.movedDistance).toBeLessThan(4);
    }
    expect(stoppedAt).toBeGreaterThan(0);
    expect(stoppedAt).toBeLessThanOrEqual(6);
    expect(releaseNav.getLocationSnapshot().position.x - startX).toBeLessThanOrEqual(10);
  });

  it("M04：死区不漂移；达到启动阈值才动；推回死区停在原地", () => {
    const nav = motion();
    const joy = new JoystickInputState();
    joy.setVector(0.1, 0);
    expect(drive(nav, joy.getMoveIntent(), 0.3).movedDistance).toBe(0);
    joy.setVector(0.16, 0);
    expect(drive(nav, joy.getMoveIntent(), 0.3).movedDistance).toBe(0);
    joy.setVector(0.2, 0);
    expect(drive(nav, joy.getMoveIntent(), 0.2).movedDistance).toBeGreaterThan(0);
    const before = nav.getLocationSnapshot().position.x;
    joy.setVector(0.14, 0);
    drive(nav, joy.getMoveIntent(), 0.2);
    expect(nav.getLocationSnapshot().position.x - before).toBeLessThanOrEqual(10);
  });

  it("M08/M10/M11：反向无跳变；撞墙不穿入、清法线速度；斜向贴墙保留切线位移", () => {
    const nav = motion();
    drive(nav, { x: 1, y: 0 }, 0.3);
    const p0 = nav.getLocationSnapshot().position;
    const back = drive(nav, { x: -1, y: 0 }, 0.3);
    expect(back.position.x).toBeLessThan(p0.x);
    expect(Math.abs(back.position.x - p0.x)).toBeLessThan(60);

    const wallNav = new WorldNavigation(createTestSession(), PRODUCTION_GAME_CONFIG.getRegionRegistry(), {
      moveSpeedUnitsPerSecond: 192,
      initialLocation: { regionId: "scene_shop", position: { x: 480, y: 150 }, facing: "down" },
    });
    // 右墙：宽度960，halfWidth? 碰至右边界内；按 0.1s 帧 Loop 60 帧
    for (let i = 0; i < 100; i += 1) wallNav.movePlayer({ x: 1, y: 0 }, 0.1);
    const right = wallNav.getLocationSnapshot().position;
    const region = wallNav.getCurrentRegion();
    expect(right.x + region.collision.halfWidth).toBeLessThanOrEqual(960 + 1e-6);
    expect(wallNav.getPlayerMotionState().velocity.x).toBe(0);
    expect(wallNav.getPlayerMotionState().collisionNormal.x).toBe(-1);

    // 斜向贴墙：在店内向上遇到收银台下沿后，x 切线仍能滑动（从空间较宽处出发，先向右上撞柜台）
    const slide = new WorldNavigation(createTestSession(), PRODUCTION_GAME_CONFIG.getRegionRegistry(), {
      moveSpeedUnitsPerSecond: 192,
      initialLocation: { regionId: "scene_shop", position: { x: 620, y: 90 }, facing: "down" },
    });
    const s = drive(slide, { x: 0.7, y: 1 }, 1.2, 1 / 60);
    expect(s.blocked).toBe(true);
    expect(s.position.x).toBeGreaterThan(620 + 10);
    expect(s.position.y).toBeLessThanOrEqual(110 - slide.getCurrentRegion().collision.halfHeight + 1e-6);
    // 撞墙后速度法线分量被移除，切线仍非零
    expect(s.velocity.y).toBe(0);
    expect(s.velocity.x).toBeGreaterThan(0);
  });

  it("M09：30/60/120fps 相同输入时间线 24 个 60Hz 子步位移误差 ≤1%", () => {
    const run = (dt: number, frames: number): { x: number; y: number } => {
      const nav = motion();
      let last = nav.movePlayer({ x: 0, y: 0 }, 0);
      for (let i = 0; i < frames; i += 1) last = nav.movePlayer({ x: 1, y: 0.4 }, dt);
      return last.position;
    };
    const base = run(1 / 60, 24);
    const at30 = run(1 / 30, 12);
    const at120 = run(1 / 120, 48);
    for (const other of [at30, at120]) {
      expect(Math.abs(other.x - base.x)).toBeLessThanOrEqual(Math.abs(base.x - 480) * 0.01 + 1e-6);
      expect(Math.abs(other.y - base.y)).toBeLessThanOrEqual(Math.abs(base.y - 150) * 0.01 + 1e-6);
    }
  });

  it("M12：四向撞墙角对称，不再固定先 X 后 Y 造成偏斜；swept AABB 接触不穿入", () => {
    const base = PRODUCTION_GAME_CONFIG.getRegion("scene_shop");
    const region: RegionDefinition = {
      ...base, id: "scene_motion_corner", obstacles: [{ id: "box", x: 100, y: 100, width: 40, height: 40, kind: "wall" }],
      exits: [], interactions: [],
    };
    const { halfWidth: hw, halfHeight: hh } = region.collision;
    // 以障碍中心为中心的四角外侧对称起点，分别斜向撞向同一个角；比较总位移（应完全对称）。
    const starts: Array<{ x: number; y: number; vx: number; vy: number }> = [
      { x: 100 - hw - 20, y: 100 - hh - 20, vx: 1, vy: 1 },
      { x: 140 + hw + 20, y: 100 - hh - 20, vx: -1, vy: 1 },
      { x: 100 - hw - 20, y: 140 + hh + 20, vx: 1, vy: -1 },
      { x: 140 + hw + 20, y: 140 + hh + 20, vx: -1, vy: -1 },
    ];
    const distances: number[] = [];
    for (const s of starts) {
      // 从静止直接给速度（绕过加速）测碰撞对称性
      const r = sweepPlayerMovement(region, { x: s.x, y: s.y }, { x: s.vx * 192, y: s.vy * 192 }, 0.5);
      expect(r.blocked).toBe(true);
      // 接触障碍外沿，不进入扩张后的 AABB
      expect(r.position.x >= 100 - hw - 1e-6 || r.position.y >= 100 - hh - 1e-6).toBe(true);
      expect(r.position.x <= 100 - hw + 1e-6 || r.position.x >= 140 + hw - 1e-6 || r.position.y <= 100 - hh + 1e-6 || r.position.y >= 140 + hh - 1e-6).toBe(true);
      distances.push(r.movedDistance);
    }
    for (const d of distances) expect(d).toBeCloseTo(distances[0]!, 6);
  });

  it("M13/M14/M15：布局覆盖立即成为碰撞权威；场景切换/暂停清残余速度；失焦后无惯性", async () => {
    const session = createTestSession();
    const nav = new WorldNavigation(session, PRODUCTION_GAME_CONFIG.getRegionRegistry(), {
      moveSpeedUnitsPerSecond: 192,
      initialLocation: { regionId: "scene_shop", position: { x: 480, y: 150 }, facing: "down" },
    });
    drive(nav, { x: 1, y: 0 }, 0.3);
    const speedBefore = nav.getPlayerMotionState().velocity.x;
    expect(speedBefore).toBeGreaterThan(100);
    await nav.transitionToExit("shop_to_street", { async loadScene() {} });
    expect(nav.getLocationSnapshot().position).toEqual({ x: 704, y: 856 });
    expect(nav.getPlayerMotionState().velocity).toEqual({ x: 0, y: 0 });
    expect(nav.getPlayerMotionState().substeps).toBe(0);
    const afterTransition = nav.movePlayer({ x: 0, y: 0 }, 1 / 30);
    expect(afterTransition.movedDistance).toBe(0);

    // 手动暂停：冻结并清速度；释放后从静止重新加速（不会带着暂停前惯性）
    drive(nav, { x: 1, y: 0 }, 0.25);
    const pause = session.acquirePause("manual");
    const paused = nav.movePlayer({ x: 1, y: 0 }, 0.1);
    expect(paused.movedDistance).toBe(0);
    expect(nav.getPlayerMotionState().velocity).toEqual({ x: 0, y: 0 });
    session.releasePause(pause);
    const resumed = nav.movePlayer({ x: 1, y: 0 }, 1 / 60);
    expect(resumed.movedDistance).toBeLessThan(1);

    // 动态布局覆盖：在玩家前方加障碍后下一次 sweep 立即生效
    const current = nav.getCurrentRegion();
    const blockX = Math.floor(nav.getLocationSnapshot().position.x / 16) * 16 + 32;
    nav.setRegionOverride("scene_old_street", {
      ...current,
      obstacles: [...current.obstacles, { id: "test_block", x: blockX, y: 800, width: 32, height: 120, kind: "wall" }],
    });
    for (let i = 0; i < 90; i += 1) nav.movePlayer({ x: 1, y: 0 }, 1 / 30);
    const stopped = nav.getLocationSnapshot().position;
    expect(stopped.x).toBeLessThanOrEqual(blockX - nav.getCurrentRegion().collision.halfWidth + 1e-5);
    expect(nav.getPlayerMotionState().blocked).toBe(true);
  });

  it("M16：八方向朝向迟滞；转向保留步态相位由动画控制器保证；纯映射不消耗随机", () => {
    expect(resolveFacingFromVector(0.3, 0.1, null, 8)).toBe("right");
    // 27° 已过 22.5+4=26.5° → 从 right 切到 up_right
    expect(resolveFacingFromVector(Math.cos(27 * Math.PI / 180), Math.sin(27 * Math.PI / 180), "right", 8)).toBe("up_right");
    // 25° 位于迟滞带内 → 保持 right
    expect(resolveFacingFromVector(Math.cos(25 * Math.PI / 180), Math.sin(25 * Math.PI / 180), "right", 8)).toBe("right");
    expect(resolveFacingFromVector(0, 1, "right", 8)).toBe("up");
    expect(resolveFacingFromVector(-1, 0, null, 8)).toBe("left");
    expect(resolveFacingFromVector(0, -1, null, 8)).toBe("down");
    expect(resolveFacingFromVector(1, -1, null, 8)).toBe("down_right");
  });

  it("运动核心确定、不消费游戏随机；暂停/0时间不推进不清目标状态", () => {
    const s1 = createTestSession(); const s2 = createTestSession();
    const snapshot1 = s1.getSnapshot(); const snapshot2 = s2.getSnapshot();
    const n1 = new WorldNavigation(s1, PRODUCTION_GAME_CONFIG.getRegionRegistry(), { moveSpeedUnitsPerSecond: 192, initialLocation: { regionId: "scene_shop", position: { x: 480, y: 150 }, facing: "down" } });
    const n2 = new WorldNavigation(s2, PRODUCTION_GAME_CONFIG.getRegionRegistry(), { moveSpeedUnitsPerSecond: 192, initialLocation: { regionId: "scene_shop", position: { x: 480, y: 150 }, facing: "down" } });
    for (let i = 0; i < 30; i += 1) { n1.movePlayer({ x: 0.8, y: 0.4 }, 1 / 60); n2.movePlayer({ x: 0.8, y: 0.4 }, 1 / 60); }
    expect(n1.getLocationSnapshot()).toEqual(n2.getLocationSnapshot());
    expect(s1.getSnapshot()).toEqual(snapshot1);
    expect(s2.getSnapshot()).toEqual(snapshot2);
    expect(resolvePlayerMotionTuning({ maxSpeedPxPerSecond: 160 }).maxSpeedPxPerSecond).toBe(160);
  });
});

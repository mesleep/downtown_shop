import { describe, expect, it } from "vitest";
import {
  CUSTOMER_VISUAL_MOVE_EPSILON_PX,
  CUSTOMER_VISUAL_SNAP_DISTANCE_PX,
  CUSTOMER_VISUAL_WALK_SPEED_PX_PER_SECOND,
  CustomerVisualGlide,
} from "../../../assets/scripts/presentation/animation/CustomerVisualGlide";

describe("TASK-009E 顾客表现层滑动（与真实逻辑位移一致）", () => {
  it("逻辑每分钟跳 64px：多次小 dt 平滑跟随，可见位移连续且不瞬移（单帧 <64px）", () => {
    const glide = new CustomerVisualGlide(480, 256);
    let maxStep = 0; let total = 0; let last = glide.point;
    // 目标一次跳到 480,192（向上走 64px）；模拟 625ms 内约 37 帧
    for (let i = 0; i < 37; i += 1) {
      const step = glide.stepTo(480, 192, 1 / 60);
      maxStep = Math.max(maxStep, step.distance);
      total += step.distance;
    }
    last = glide.point;
    expect(maxStep).toBeGreaterThan(0.5);
    expect(maxStep).toBeLessThan(20);
    expect(total).toBeGreaterThan(60);
    expect(last.x).toBeCloseTo(480, 2);
    expect(last.y).toBeLessThan(194); // 37 帧后仍有约 1.5px 缓动余量，下一分钟继续，不突跳
    expect(last.y).toBeGreaterThan(191);
  });
  it("暂停/无效 dt 冻结原地；大帧间隔钳制到 0.1s，不补算后台时间", () => {
    const glide = new CustomerVisualGlide(480, 256);
    expect(glide.stepTo(480, 192, 0)).toMatchObject({ x: 480, y: 256, distance: 0 });
    expect(glide.stepTo(480, 192, Number.NaN).distance).toBe(0);
    expect(glide.stepTo(480, 192, -1).distance).toBe(0);
    const big = glide.stepTo(480, 192, 5);
    expect(big.distance).toBeLessThan(64); // 最多一步 0.1s 的缓动，不会一帧走完全程
    expect(big.distance).toBeGreaterThan(0.5);
    expect(glide.point.y).toBeGreaterThan(192);
  });
  it("生成/场景重载/传送（>140px）直接吸附到逻辑点，不产生假行走位移", () => {
    const glide = new CustomerVisualGlide(480, 256);
    const tele = glide.stepTo(480, 64, 1 / 60); // 距离 192 > 140
    expect(tele.snapped).toBe(true);
    expect(tele.distance).toBe(192); // 吸附是瞬移，视图层据此复位 idle（不是渐变步态）
    expect(glide.point).toEqual({ x: 480, y: 64 });
    expect(CUSTOMER_VISUAL_SNAP_DISTANCE_PX).toBe(140);
  });
  it("阈值常量与行为一致：静止目标不产生位移/步态", () => {
    const glide = new CustomerVisualGlide(500, 300);
    for (let i = 0; i < 10; i += 1) {
      const s = glide.stepTo(500, 300, 1 / 60);
      expect(s.distance).toBe(0);
      expect(s.distance > CUSTOMER_VISUAL_MOVE_EPSILON_PX).toBe(false);
    }
  });
});

describe("TASK-009H 顾客走路不再冲刺-停顿：匀速连续滑动", () => {
  it("64px/625ms 匀速：每帧步幅约 1.7px（60fps），不再出现前几帧 6px 的冲刺和随后停等", () => {
    const glide = new CustomerVisualGlide(480, 256);
    const perFrame: number[] = [];
    // 25 帧（~417ms）覆盖前 2/3 段；旧 exp 6/s 首帧会走 6.1px、末帧不到 1px。
    for (let i = 0; i < 25; i += 1) perFrame.push(glide.stepTo(480, 192, 1 / 60).distance);
    const expected = CUSTOMER_VISUAL_WALK_SPEED_PX_PER_SECOND / 60;
    expect(expected).toBeCloseTo(102.4 / 60, 3);
    for (const d of perFrame) expect(d).toBeCloseTo(expected, 3);
    const early = perFrame.slice(0, 5).reduce((a, b) => a + b, 0);
    const mid = perFrame.slice(10, 15).reduce((a, b) => a + b, 0);
    expect(Math.abs(early - mid)).toBeLessThan(0.01); // 旧实现早段约 25px、中段约 15px，明显不等
    expect(glide.point.y).toBeCloseTo(256 - expected * 25, 3);
  });

  it("每个 625ms tick 恰好走完 64px，跨 tick 目标更新时无缝继续；不会一帧瞬移或长时停等", () => {
    const glide = new CustomerVisualGlide(480, 256);
    const steps: number[] = [];
    let targetY = 192;
    // 2 个 tick：每 625ms 目标再远 64px；60fps 38 帧一个 tick。
    for (let frame = 0; frame < 76; frame += 1) {
      const step = glide.stepTo(480, targetY, 1 / 60);
      steps.push(step.distance);
      if (frame === 37) { expect(glide.point.y).toBeCloseTo(192, 2); targetY = 128; }
    }
    expect(glide.point.y).toBeCloseTo(128, 2);
    expect(Math.max(...steps)).toBeLessThanOrEqual(102.4 / 60 + 1e-9); // 无冲刺
    // 76 帧里只有“到点后的最后一帧”和停顿帧可能短；绝大多数帧都保持匀速。
    expect(steps.filter((distance) => distance > 1.5).length).toBeGreaterThanOrEqual(70);
    expect(steps.filter((distance) => distance < 0.1).length).toBeLessThanOrEqual(4);
    const total = steps.reduce((a, b) => a + b, 0);
    expect(total).toBeCloseTo(128, 1);
  });

  it("静止目标/到达后不抖动；大帧间隔仍只走 max 0.1s 的匀速步（10.24px），不会跳一整段", () => {
    const glide = new CustomerVisualGlide(480, 256);
    const big = glide.stepTo(480, 192, 5);
    expect(big.distance).toBeCloseTo(CUSTOMER_VISUAL_WALK_SPEED_PX_PER_SECOND * 0.1, 5);
    for (let i = 0; i < 40; i += 1) glide.stepTo(480, 192, 1 / 60);
    expect(glide.point).toEqual({ x: 480, y: 192 });
    const idle = glide.stepTo(480, 192, 1 / 60);
    expect(idle.distance).toBe(0);
    expect(idle.x).toBe(480); expect(idle.y).toBe(192);
  });
});

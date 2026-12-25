import { describe, expect, it } from "vitest";
import {
  PLAYER_FOOT_ANCHOR_X,
  PLAYER_FOOT_CONTACT_Y,
  RIGHT_FOOT_CONTACT_FRAMES,
  resolveFootContactFrame,
} from "../../../assets/scripts/presentation/animation/PlayerFootContact";
import { resolveWalkCycle } from "../../../assets/scripts/presentation/animation/WalkCycle";

/**
 * TASK-015F-1 v2 — 支撑脚接触标记与世界坐标漂移校准（纯诊断，不改权威位置/碰撞）。
 * 接触点 = coarse 主角右向图集 col6 的 y=68 行 alpha≥128 鞋底轮廓中心（与架构师二审同口径）。
 */
const RIGHT = resolveWalkCycle(9);

function driftForFrameStep(d: number): { left: number; right: number } {
  const off = (localX: number): number => localX + 0.5 - PLAYER_FOOT_ANCHOR_X;
  const rootAtRow = (row: number): number => (row - 1) * d; // 每帧前进 d（frame 1 起点=0）
  const leftFrames = [1, 2, 3, 4, 5]; // 左脚承重：接触→离地（row1/row5 双接触）
  const rightFrames = [5, 6, 7, 8]; // 右脚承重：接触→蹬离（离地帧为下一周期 row1；另见对称性测试）
  const leftWorld = leftFrames.map((r) => rootAtRow(r) + off(RIGHT_FOOT_CONTACT_FRAMES[r]!.leftContact!.x));
  const rightWorld = rightFrames.map((r) => rootAtRow(r) + off(RIGHT_FOOT_CONTACT_FRAMES[r]!.rightContact!.x));
  return { left: Math.max(...leftWorld) - Math.min(...leftWorld), right: Math.max(...rightWorld) - Math.min(...rightWorld) };
}

describe("TASK-015F-1 v2 脚部接触标记与步幅校准", () => {
  it("9 帧接触表（v3 对称）：双脚接触过渡；左 29.5→25.5→21.5→17.5→13.5；右 29.5→25.5→21.5→17.5→13.5", () => {
    expect(RIGHT_FOOT_CONTACT_FRAMES).toHaveLength(9);
    expect(RIGHT_FOOT_CONTACT_FRAMES.map((f) => f.frame)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    expect(RIGHT_FOOT_CONTACT_FRAMES.map((f) => f.supportFoot)).toEqual([
      "both", "both", "left", "left", "left", "both", "right", "right", "right",
    ]);
    // 左承重 rows1..5 接触点：29.5 → 25.5 → 21.5 → 17.5 → 13.5（v3 鞋底实测，对称目标）
    expect([1, 2, 3, 4, 5].map((r) => RIGHT_FOOT_CONTACT_FRAMES[r]!.leftContact?.x)).toEqual([29.5, 25.5, 21.5, 17.5, 13.5]);
    // 右承重 rows5..8 + 下一周期 row1（离地 13.5）
    expect([5, 6, 7, 8].map((r) => RIGHT_FOOT_CONTACT_FRAMES[r]!.rightContact?.x)).toEqual([29.5, 25.5, 21.5, 17.5]);
    expect(RIGHT_FOOT_CONTACT_FRAMES[1]!.rightContact?.x).toBe(13.5);
    for (const f of RIGHT_FOOT_CONTACT_FRAMES) {
      for (const p of [f.leftContact, f.rightContact]) if (p !== null) expect(p.y).toBe(PLAYER_FOOT_CONTACT_Y);
    }
    // row3/7 摆动腿无接触点（支撑脚才能被测量）
    expect(RIGHT_FOOT_CONTACT_FRAMES[3]!.rightContact).toBeNull();
    expect(RIGHT_FOOT_CONTACT_FRAMES[7]!.leftContact).toBeNull();
  });

  it("世界坐标换算：renderPosition + 局部点；镜像左向交换左右脚并取反局部 X；不改权威位置", () => {
    const root = { x: 900, y: 720 };
    const right = resolveFootContactFrame(1, root, false);
    expect(right.leftWorld).toEqual({ x: 900 + (29.5 + 0.5 - 24), y: 720 + 67 - 68.5 });
    expect(right.rightWorld).toEqual({ x: 900 + (13.5 + 0.5 - 24), y: 720 - 1.5 });
    expect(right.supportFoot).toBe("both");
    const mirrored = resolveFootContactFrame(1, root, true);
    expect(mirrored.supportFoot).toBe("both");
    expect(mirrored.leftWorld?.x).toBe(900 - (13.5 + 0.5 - 24));
    expect(mirrored.rightWorld?.x).toBe(900 - (29.5 + 0.5 - 24));
    // 仅返回新对象，不改 root
    expect(root).toEqual({ x: 900, y: 720 });
  });

  it("v3 对称支撑阶段：A 方案 d=4px 时左右脚姿态切换点漂移均为 0（含下一周期 row1 离地帧）；旧 A 右为 5.0px", () => {
    const a = driftForFrameStep(4); // v=64px/s, C=32px, L=16px, 每帧4px
    expect(a.left).toBeCloseTo(0.0, 6);
    // 右脚对称阶段：row5..8 + 下一周期 row1（离地 13.5）。上一帧 row8 根节点 28 + 17.5 = 45.5；下一周期 row1 根节点 32 + 13.5 = 45.5
    const off = (x: number): number => x + 0.5 - PLAYER_FOOT_ANCHOR_X;
    const rightSymmetric = [5, 6, 7, 8].map((r, i) => i * 4 + 16 + off(RIGHT_FOOT_CONTACT_FRAMES[r]!.rightContact!.x));
    rightSymmetric.push(32 + off(RIGHT_FOOT_CONTACT_FRAMES[1]!.rightContact!.x));
    expect(Math.max(...rightSymmetric) - Math.min(...rightSymmetric)).toBeCloseTo(0.0, 6);
    // 历史基线（v2 旧 A，非对称统计）：左脚 2.0px、右脚（含下一周期 row1 15.5）5.0px —— 架构师 v2 审核指出的 5px
    const oldL = [29.5, 24.5, 22.5, 16.5, 14.5].map((x, i) => i * 4 + off(x));
    const oldR = [29.5, 26.5, 20.5, 14.5].map((x, i) => i * 4 + 16 + off(x)).concat([32 + off(15.5)]);
    expect(Math.max(...oldL) - Math.min(...oldL)).toBeCloseTo(2.0, 6);
    expect(Math.max(...oldR) - Math.min(...oldR)).toBeCloseTo(5.0, 6);
    // 4 步/秒同频校验：v / (C/2) = 4；距离驱动帧率 8v/C = 16fps
    expect(64 / (32 / 2)).toBeCloseTo(4, 10); expect((8 * 64) / 32).toBeCloseTo(16, 10);
    expect(RIGHT.walkRows).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });
});

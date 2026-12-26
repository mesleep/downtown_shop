import { describe, expect, it } from "vitest";
import {
  FOOT_CONTACT_BY_DIRECTION,
  PLAYER_FOOT_ANCHOR_X,
  PLAYER_FOOT_CONTACT_Y,
  RIGHT_FOOT_CONTACT_FRAMES,
  resolveDirectionalFootContactFrame,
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

  it("TASK-015F-2 正面↓ v2 + TASK-015F-6 局部步幅校准：沿移动方向边界漂移≤2px、横向≤0.5px、完整2D≤2.5px", () => {
    const table = FOOT_CONTACT_BY_DIRECTION.down;
    expect(table.map((f) => f.supportFoot)).toEqual(["both", "both", "left", "left", "left", "both", "right", "right", "right"]);
    expect([1, 2, 3, 4, 5].map((r) => table[r]!.leftContact?.y)).toEqual([68.5, 64.5, 61.5, 57.5, 54.5]);
    expect([5, 6, 7, 8, 1].map((r) => table[r]!.rightContact?.y)).toEqual([68.5, 64.5, 61.5, 57.5, 54.5]);
    // 正面移动：世界 y 每帧 -4（向下）；Pfoot=render+local，worldY=render.y+67-localY。
    const contact = (dir: "down", frame: number, root: { x: number; y: number }, side: "left" | "right") => {
      const w = resolveDirectionalFootContactFrame(dir, frame, root, false);
      return (side === "left" ? w.leftWorld : w.rightWorld)!;
    };
    const spans = (pts: Array<{ x: number; y: number }>) => {
      const xs = pts.map((p) => p.x); const ys = pts.map((p) => p.y);
      let maxD = 0; for (let i = 0; i < pts.length; i += 1) for (let j = i + 1; j < pts.length; j += 1) maxD = Math.max(maxD, Math.hypot(pts[i]!.x - pts[j]!.x, pts[i]!.y - pts[j]!.y));
      return { alongY: Math.max(...ys) - Math.min(...ys), perpX: Math.max(...xs) - Math.min(...xs), full2d: maxD };
    };
    // 左：row1..5，root y 从 720 每帧 -4。
    const left = [1, 2, 3, 4, 5].map((r) => contact("down", r, { x: 900, y: 720 - 4 * (r - 1) }, "left"));
    const ls = spans(left);
    expect(ls.alongY).toBeGreaterThanOrEqual(1.5); expect(ls.alongY).toBeLessThanOrEqual(2.1); expect(ls.perpX).toBeLessThanOrEqual(0.51); expect(ls.full2d).toBeLessThanOrEqual(2.5);
    // 右：row5..8 + 下一周期 row1（root y 分别 720-16..720-32）。
    const right = [5, 6, 7, 8, 9].map((f) => contact("down", f === 9 ? 1 : f, { x: 900, y: 720 - 4 * (f - 1) }, "right"));
    const rs = spans(right);
    expect(rs.alongY).toBeGreaterThanOrEqual(1.5); expect(rs.alongY).toBeLessThanOrEqual(2.1); expect(rs.perpX).toBeLessThanOrEqual(0.51); expect(rs.full2d).toBeLessThanOrEqual(2.5);
    // 遮挡/估计点在表中明确标注（row4 左支撑、row1 右离地、row5 左离地）
    expect(table[4]!.leftEstimated).toBe(true);
    expect(table[1]!.rightEstimated).toBe(true);
    expect(table[5]!.leftEstimated).toBe(true);
  });

  it("TASK-015F-2 v2B 背面↑/右下↘：接触点沿支撑靴滚动锚点，沿移动方向边界漂移≈2px、横向≤0.71px", () => {
    const up = FOOT_CONTACT_BY_DIRECTION.up;
    const se = FOOT_CONTACT_BY_DIRECTION.down_right;
    expect(up.map((f) => f.supportFoot)).toEqual(["both", "both", "left", "left", "left", "both", "right", "right", "right"]);
    expect(se.map((f) => f.supportFoot)).toEqual(["both", "both", "left", "left", "left", "both", "right", "right", "right"]);
    const toWorld = (frame: number, root: { x: number; y: number }, side: "left" | "right", dir: "up" | "down_right") => {
      const w = resolveDirectionalFootContactFrame(dir, frame, root, false);
      return (side === "left" ? w.leftWorld : w.rightWorld)!;
    };
    const calc = (pts: Array<{ x: number; y: number }>, m: { x: number; y: number }) => {
      const along = pts.map((p) => p.x * m.x + p.y * m.y); const perp = pts.map((p) => -p.x * m.y + p.y * m.x);
      let md = 0; for (let i = 0; i < pts.length; i += 1) for (let j = i + 1; j < pts.length; j += 1) md = Math.max(md, Math.hypot(pts[i]!.x - pts[j]!.x, pts[i]!.y - pts[j]!.y));
      return { along: Math.max(...along) - Math.min(...along), perp: Math.max(...perp) - Math.min(...perp), full2d: md };
    };
    // 背面移动：世界 y 每帧 +4。
    const upL = [1, 2, 3, 4, 5].map((r) => toWorld(r, { x: 900, y: 720 + 4 * (r - 1) }, "left", "up"));
    const upR = [5, 6, 7, 8, 9].map((f) => toWorld(f === 9 ? 1 : f, { x: 900, y: 720 + 4 * (f - 1) }, "right", "up"));
    for (const r of [calc(upL, { x: 0, y: 1 }), calc(upR, { x: 0, y: 1 })]) {
      expect(r.along).toBeGreaterThanOrEqual(1.9); expect(r.along).toBeLessThanOrEqual(2.1); expect(r.perp).toBeLessThanOrEqual(0.51); expect(r.full2d).toBeLessThanOrEqual(2.1);
    }
    // 右下斜向移动：沿 (1,-1)/√2 每帧 4px，即世界 x+2.828,y-2.828。
    const q = Math.SQRT1_2; const m = { x: q, y: -q };
    const seL = [1, 2, 3, 4, 5].map((r) => toWorld(r, { x: 900 + 4 * q * (r - 1), y: 720 - 4 * q * (r - 1) }, "left", "down_right"));
    const seR = [5, 6, 7, 8, 9].map((f) => toWorld(f === 9 ? 1 : f, { x: 900 + 4 * q * (f - 1), y: 720 - 4 * q * (f - 1) }, "right", "down_right"));
    for (const r of [calc(seL, m), calc(seR, m)]) {
      expect(r.along).toBeGreaterThanOrEqual(1.9); expect(r.along).toBeLessThanOrEqual(2.1); expect(r.perp).toBeLessThanOrEqual(0.71); expect(r.full2d).toBeLessThanOrEqual(2.1);
    }
    // 遮挡/边缘估计：背 row1 左（接触前缘）、背 row5 右；斜 row5 左、row8 右；idle 双脚。
    expect(up[1]!.leftEstimated).toBe(true); expect(up[5]!.rightEstimated).toBe(true);
    expect(se[5]!.leftEstimated).toBe(true); expect(se[8]!.rightEstimated).toBe(true);
  });

  it("TASK-015F-3 左向/左下：镜像后 4 帧相位偏移 + 左右脚交换；接触表仍为左脚 row1、右脚 row5，漂移达标", () => {
    const right = FOOT_CONTACT_BY_DIRECTION.right;
    const se = FOOT_CONTACT_BY_DIRECTION.down_right;
    const left = FOOT_CONTACT_BY_DIRECTION.left;
    const dl = FOOT_CONTACT_BY_DIRECTION.down_left;
    const supportSeq = ["both", "both", "left", "left", "left", "both", "right", "right", "right"];
    expect(left.map((f) => f.supportFoot)).toEqual(supportSeq);
    expect(dl.map((f) => f.supportFoot)).toEqual(supportSeq);
    // 镜像+偏移4+换脚：new row1 = mirror(old row5)，new row5 = mirror(old row1)；左/右接触点源自旧表对侧脚。
    for (const [newRow, oldRow] of [[1, 5], [2, 6], [3, 7], [4, 8], [5, 1], [6, 2], [7, 3], [8, 4]] as const) {
      const oldR = right[oldRow]!; const nL = left[newRow]!;
      expect(nL.leftContact).toEqual(oldR.rightContact === null ? null : { x: 47 - oldR.rightContact.x, y: oldR.rightContact.y });
      expect(nL.rightContact).toEqual(oldR.leftContact === null ? null : { x: 47 - oldR.leftContact.x, y: oldR.leftContact.y });
      const oldS = se[oldRow]!; const nD = dl[newRow]!;
      expect(nD.leftContact).toEqual(oldS.rightContact === null ? null : { x: 47 - oldS.rightContact.x, y: oldS.rightContact.y });
      expect(nD.rightContact).toEqual(oldS.leftContact === null ? null : { x: 47 - oldS.leftContact.x, y: oldS.leftContact.y });
    }
    expect(left[1]!.leftContact).toEqual({ x: 17.5, y: 68.5 });
    expect(left[5]!.rightContact).toEqual({ x: 17.5, y: 68.5 });
    // 左向：沿 x 轴，局部接触点每帧 -4 → 世界接触点恒定（边界沿/横向/2D = 0）。
    const w = (dir: "left" | "down_left", frame: number, root: { x: number; y: number }, side: "left" | "right") => {
      const out = resolveDirectionalFootContactFrame(dir, frame, root, false); return (side === "left" ? out.leftWorld : out.rightWorld)!;
    };
    const spans = (pts: Array<{ x: number; y: number }>, m: { x: number; y: number }) => {
      const al = pts.map((p) => p.x * m.x + p.y * m.y); const pe = pts.map((p) => -p.x * m.y + p.y * m.x);
      let md = 0; for (let i = 0; i < pts.length; i += 1) for (let j = i + 1; j < pts.length; j += 1) md = Math.max(md, Math.hypot(pts[i]!.x - pts[j]!.x, pts[i]!.y - pts[j]!.y));
      return { along: Math.max(...al) - Math.min(...al), perp: Math.max(...pe) - Math.min(...pe), full2d: md };
    };
    const lL = [1, 2, 3, 4, 5].map((r) => w("left", r, { x: 900 - 4 * (r - 1), y: 720 }, "left"));
    const lR = [5, 6, 7, 8, 9].map((f) => w("left", f === 9 ? 1 : f, { x: 900 - 4 * (f - 1), y: 720 }, "right"));
    for (const r of [spans(lL, { x: -1, y: 0 }), spans(lR, { x: -1, y: 0 })]) { expect(r.along).toBeLessThanOrEqual(0.01); expect(r.perp).toBeLessThanOrEqual(0.01); expect(r.full2d).toBeLessThanOrEqual(0.01); }
    // 左下：沿 (-1,-1)/√2 每帧4px，镜像后沿/横向/2D 与右下同量级（沿≈2, 横向≤0.71, 2D≤2.05）。
    const q = Math.SQRT1_2; const m = { x: -q, y: -q };
    const dL = [1, 2, 3, 4, 5].map((r) => w("down_left", r, { x: 900 - 4 * q * (r - 1), y: 720 - 4 * q * (r - 1) }, "left"));
    const dR = [5, 6, 7, 8, 9].map((f) => w("down_left", f === 9 ? 1 : f, { x: 900 - 4 * q * (f - 1), y: 720 - 4 * q * (f - 1) }, "right"));
    for (const r of [spans(dL, m), spans(dR, m)]) {
      expect(r.along).toBeGreaterThanOrEqual(1.9); expect(r.along).toBeLessThanOrEqual(2.1); expect(r.perp).toBeLessThanOrEqual(0.71); expect(r.full2d).toBeLessThanOrEqual(2.05);
    }
    // 估计标记随镜像/换脚落到对应脚（左下 row1 右侧、row4 左侧）。
    expect(dl[1]!.rightEstimated).toBe(true); expect(dl[4]!.leftEstimated).toBe(true);
  });

  it("TASK-015F-3 v2 右上/左上正式表（up-right-redraw-v2）：实际支撑=低位着地靴锚点，漂移达标，左上为右上镜像+偏移4+换脚", () => {
    const upRight = FOOT_CONTACT_BY_DIRECTION.up_right;
    const upLeft = FOOT_CONTACT_BY_DIRECTION.up_left;
    const supportSeq = ["both", "both", "left", "left", "left", "both", "right", "right", "right"];
    expect(upRight.map((f) => f.supportFoot)).toEqual(supportSeq);
    expect(upLeft.map((f) => f.supportFoot)).toEqual(supportSeq);
    expect(upRight).toHaveLength(9); expect(upLeft).toHaveLength(9);
    // 右上：实际支撑脚=低位着地靴。左 rows1..4 低位大靴滚动（row5 离地过渡 estimated）；
    // 右 rows5/6/7 低位大靴滚动（row7 即 064 的左下方右支撑靴）；row8/下一row1 为离地过渡估计。
    expect(upRight.map((f) => f.leftContact)).toEqual([
      { x: 19.5, y: 68.5 }, { x: 26.0, y: 61.0 }, { x: 23.0, y: 63.0 }, { x: 20.0, y: 66.0 },
      { x: 18.0, y: 68.0 }, { x: 13.0, y: 69.0 }, null, null, null,
    ]);
    expect(upRight.map((f) => f.rightContact)).toEqual([
      { x: 27.0, y: 68.5 }, { x: 10.0, y: 69.0 }, null, null, null,
      { x: 23.0, y: 61.0 }, { x: 19.0, y: 63.0 }, { x: 17.0, y: 67.0 }, { x: 14.0, y: 69.0 },
    ]);
    // 估计标记：idle 双脚 + row5 左脚（离地→地面投影）+ row8/下一 row1 右脚（离地→地面投影）；
    // 其余 7 个锚点落在着地低位靴像素上（alpha=255，由 art 测试核对）。
    expect(upRight[5]!.leftEstimated).toBe(true);
    expect(upRight[5]!.leftContact).toEqual({ x: 13.0, y: 69.0 });
    expect(upRight[1]!.rightEstimated).toBe(true);
    expect(upRight[8]!.rightEstimated).toBe(true);
    expect(upRight[0]!.leftEstimated).toBe(true); expect(upRight[0]!.rightEstimated).toBe(true);
    for (const f of upRight.slice(1)) {
      if (f.leftContact !== null) expect(f.leftEstimated).toBe(f.frame === 5 ? true : undefined);
      if (f.rightContact !== null) expect(f.rightEstimated).toBe(f.frame === 1 || f.frame === 8 ? true : undefined);
    }
    // 左上 = 右上 水平镜像 + 偏移4行 + 换脚（与左/左下同一规则）。
    for (const [newRow, oldRow] of [[1, 5], [2, 6], [3, 7], [4, 8], [5, 1], [6, 2], [7, 3], [8, 4]] as const) {
      const oldR = upRight[oldRow]!; const nL = upLeft[newRow]!;
      expect(nL.leftContact).toEqual(oldR.rightContact === null ? null : { x: 47 - oldR.rightContact.x, y: oldR.rightContact.y });
      expect(nL.rightContact).toEqual(oldR.leftContact === null ? null : { x: 47 - oldR.leftContact.x, y: oldR.leftContact.y });
    }
    expect(upLeft[1]!.leftContact).toEqual({ x: 24.0, y: 61.0 });
    expect(upLeft[1]!.rightContact).toEqual({ x: 34.0, y: 69.0 });
    expect(upLeft[1]!.rightEstimated).toBe(true);
    expect(upLeft[3]!.leftContact).toEqual({ x: 30.0, y: 67.0 }); // 镜像 row7 的低位支撑靴
    expect(upLeft[5]!.leftContact).toEqual({ x: 37.0, y: 69.0 });
    expect(upLeft[5]!.rightContact).toEqual({ x: 21.0, y: 61.0 });
    expect(upLeft[5]!.leftEstimated).toBe(true);
    // 2D 漂移：沿 (1,1)/√2 每帧4px；左上沿 (-1,1)/√2。阈值：边界 along≤4、perp≤4、full2d≤6。
    const q = Math.SQRT1_2;
    const w = (dir: "up_right" | "up_left", frame: number, root: { x: number; y: number }, side: "left" | "right") => {
      const out = resolveDirectionalFootContactFrame(dir, frame, root, false); return (side === "left" ? out.leftWorld : out.rightWorld)!;
    };
    const spans = (pts: Array<{ x: number; y: number }>, m: { x: number; y: number }) => {
      const al = pts.map((p) => p.x * m.x + p.y * m.y); const pe = pts.map((p) => -p.x * m.y + p.y * m.x);
      let md = 0; for (let i = 0; i < pts.length; i += 1) for (let j = i + 1; j < pts.length; j += 1) md = Math.max(md, Math.hypot(pts[i]!.x - pts[j]!.x, pts[i]!.y - pts[j]!.y));
      return { along: Math.max(...al) - Math.min(...al), perp: Math.max(...pe) - Math.min(...pe), full2d: md };
    };
    for (const dir of ["up_right", "up_left"] as const) {
      const mx = dir === "up_right" ? q : -q; const m = { x: mx, y: q };
      const leftW = [1, 2, 3, 4, 5].map((r) => w(dir, r, { x: 900 + 4 * mx * (r - 1), y: 720 + 4 * q * (r - 1) }, "left"));
      const rightW = [5, 6, 7, 8, 9].map((f) => w(dir, f === 9 ? 1 : f, { x: 900 + 4 * mx * (f - 1), y: 720 + 4 * q * (f - 1) }, "right"));
      const l = spans(leftW, m); const r = spans(rightW, m);
      for (const s of [l, r]) {
        expect(s.along, `${dir} along`).toBeLessThanOrEqual(4);
        expect(s.perp, `${dir} perp`).toBeLessThanOrEqual(4);
        expect(s.full2d, `${dir} full2d`).toBeLessThanOrEqual(6);
      }
      // 理想步进值（up_right）：左 1.39/3.54/3.72；右 1.64/3.54/3.90。镜像+相位偏移后左右互换、同量级。
      for (const s of [l, r]) { expect(s.perp).toBeGreaterThan(2.5); expect(s.full2d).toBeGreaterThan(3.2); }
    }
    // 实际支撑脚判定（架构师 04:14 复核）：低位着地靴（非 073 的高位摆动靴），row7 用左下方低位靴。
    expect(upRight[1]!.leftContact!.y).toBeGreaterThanOrEqual(61);
    expect(upRight[5]!.rightContact!.y).toBeGreaterThanOrEqual(61);
    expect(upRight[7]!.rightContact).toEqual({ x: 17.0, y: 67.0 });
    expect(upRight[1]!.rightContact).toEqual({ x: 10.0, y: 69.0 });
    expect(upRight[8]!.rightContact).toEqual({ x: 14.0, y: 69.0 });
    expect(upLeft[4]!.leftContact).toEqual({ x: 33.0, y: 69.0 }); // TASK-015F-6 mirror row8 estimated nudge
  });
});

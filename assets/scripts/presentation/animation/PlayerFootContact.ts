/**
 * TASK-015F-1 v2 — 主角原型步态的脚部接触标记与世界坐标换算（纯 TS，无 cc/DOM/时钟/随机）。
 *
 * 局部接触点来自 coarse 主角图集（col6 右向）的实测：单格 y=68 行、alpha≥128 的鞋底轮廓中心
 * （与架构师 015F-1 二审使用同一口径；不是精确脚掌接触点，仅作诊断/步幅校准）。
 * 行序：0 idle；1 左脚接触；2 左脚承重；3 右脚经过；4 右脚向前；5 右脚接触；6 右脚承重；7 左脚经过；8 左脚向前。
 * v3 对称支撑阶段（架构师 015F-1 v3 目标，A 方案每帧前移 4px）：
 *   - 左脚：row1 接触 29.5 → row2 承重 25.5 → row3 经过 21.5 → row4 上升 17.5 → row5 离地 13.5；
 *   - 右脚：row5 接触 29.5 → row6 承重 25.5 → row7 经过 21.5 → row8 上升 17.5 → 下一周期 row1 离地 13.5。
 *   row1 / row5 均为双脚接触过渡（row1：左脚接触 + 右后趾离地；row5：右脚接触 + 左后趾离地）；row2..4 仅左脚接触，row6..8 仅右脚接触；row0 idle both。
 * 世界坐标换算：世界X = renderRoot.x + (localX + 0.5 - 24)（面向右；镜像左向取负并交换左右）；
 * 世界Y = renderRoot.y + 67 - localY（与 WorldView 精灵节点 y=cellH/2-4、anchor0.5 的脚底落点一致）。
 * 仅用于诊断数据；不在本模块改动权威碰撞/位置。
 */
import type { WorldPosition } from "../../domain/world/WorldPosition";

export interface FootContactPoint {
  readonly x: number;
  readonly y: number;
}

/** 架构师 015F-1 v2 指定的脚部接触帧记录结构（局部坐标，单位=精灵格像素）。 */
export interface FootContactFrame {
  readonly frame: number;
  readonly supportFoot: "left" | "right" | "both";
  readonly leftContact: FootContactPoint | null;
  readonly rightContact: FootContactPoint | null;
  /** TASK-015F-2：该点是被遮挡/透视估计（架构师允许并注明），不是鞋底轮廓实测。 */
  readonly leftEstimated?: boolean;
  readonly rightEstimated?: boolean;
}

/** 世界坐标中的接触点（由 renderPosition + 局部脚点换算）。 */
export interface WorldFootContactFrame extends FootContactFrame {
  readonly leftWorld: WorldPosition | null;
  readonly rightWorld: WorldPosition | null;
  readonly leftEstimated: boolean;
  readonly rightEstimated: boolean;
}

export type PlayerFootContactDirection =
  | "right"
  | "down"
  | "up"
  | "down_right"
  | "down_left"
  | "left"
  | "up_left"
  | "up_right";

export const PLAYER_FOOT_CELL_WIDTH = 48;
export const PLAYER_FOOT_CELL_HEIGHT = 72;
export const PLAYER_FOOT_ANCHOR_X = 24;
export const PLAYER_FOOT_CONTACT_Y = 68.5; // y=68 行中心（alpha≥128 鞋底轮廓）

/** 右向主角 9 帧（row0..8）的局部接触点；数值为鞋底 y=68 行 alpha≥128 连通段中心（像素索引中点）。 */
export const RIGHT_FOOT_CONTACT_FRAMES: readonly FootContactFrame[] = Object.freeze([
  { frame: 0, supportFoot: "both", leftContact: { x: 19.5, y: PLAYER_FOOT_CONTACT_Y }, rightContact: { x: 28.5, y: PLAYER_FOOT_CONTACT_Y } },
  { frame: 1, supportFoot: "both", leftContact: { x: 29.5, y: PLAYER_FOOT_CONTACT_Y }, rightContact: { x: 13.5, y: PLAYER_FOOT_CONTACT_Y } },
  { frame: 2, supportFoot: "left", leftContact: { x: 25.5, y: PLAYER_FOOT_CONTACT_Y }, rightContact: null },
  { frame: 3, supportFoot: "left", leftContact: { x: 21.5, y: PLAYER_FOOT_CONTACT_Y }, rightContact: null },
  { frame: 4, supportFoot: "left", leftContact: { x: 17.5, y: PLAYER_FOOT_CONTACT_Y }, rightContact: null },
  { frame: 5, supportFoot: "both", leftContact: { x: 13.5, y: PLAYER_FOOT_CONTACT_Y }, rightContact: { x: 29.5, y: PLAYER_FOOT_CONTACT_Y } },
  { frame: 6, supportFoot: "right", leftContact: null, rightContact: { x: 25.5, y: PLAYER_FOOT_CONTACT_Y } },
  { frame: 7, supportFoot: "right", leftContact: null, rightContact: { x: 21.5, y: PLAYER_FOOT_CONTACT_Y } },
  { frame: 8, supportFoot: "right", leftContact: null, rightContact: { x: 17.5, y: PLAYER_FOOT_CONTACT_Y } },
]);

/**
 * TASK-015F-2：四方向 2D 接触表（局部像素 X 向右 / Y 向下；与右向同一世界换算）。
 * 支撑阶段统一：左脚 row1..5，右脚 row5..8 + 下一周期 row1；row1/row5 为双脚过渡(both)，row2..4 仅左，row6..8 仅右。
 * down（正面↓）为 v2 局部重绘后的约14px轨迹实测（目标 68.5→65.0→61.5→58.0→54.5；鞋底中心；遮挡点估计并标注 estimated）；
 * up / down_right = v2B 生成候选（按架构师网格偏移修正后重切）实测的“脚掌接触点滚动”锚点：同一支撑靴上
 *   由前缘/接触缘向蹬离缘滑动（均在靴像素内；被遮挡/边缘处标 estimated），沿移动方向约14px等效步幅；
 *   仍与放宽12px目标相差≤2px。
 */
const DOWN_FOOT_CONTACT_FRAMES: readonly FootContactFrame[] = Object.freeze([
  { frame: 0, supportFoot: "both", leftContact: { x: 28.0, y: 68.5 }, rightContact: { x: 20.0, y: 68.5 }, leftEstimated: true, rightEstimated: true },
  { frame: 1, supportFoot: "both", leftContact: { x: 28.5, y: 68.5 }, rightContact: { x: 19.5, y: 54.5 }, rightEstimated: true },
  { frame: 2, supportFoot: "left", leftContact: { x: 28.0, y: 64.5 }, rightContact: null },
  { frame: 3, supportFoot: "left", leftContact: { x: 28.0, y: 61.5 }, rightContact: null },
  { frame: 4, supportFoot: "left", leftContact: { x: 28.5, y: 57.5 }, rightContact: null, leftEstimated: true },
  { frame: 5, supportFoot: "both", leftContact: { x: 28.5, y: 54.5 }, rightContact: { x: 19.0, y: 68.5 }, leftEstimated: true },
  { frame: 6, supportFoot: "right", leftContact: null, rightContact: { x: 19.5, y: 64.5 } },
  { frame: 7, supportFoot: "right", leftContact: null, rightContact: { x: 19.5, y: 61.5 } },
  { frame: 8, supportFoot: "right", leftContact: null, rightContact: { x: 19.5, y: 57.5 } },
]);
const UP_FOOT_CONTACT_FRAMES: readonly FootContactFrame[] = Object.freeze([
  { frame: 0, supportFoot: "both", leftContact: { x: 19.5, y: 68.5 }, rightContact: { x: 28.5, y: 68.5 }, leftEstimated: true, rightEstimated: true },
  { frame: 1, supportFoot: "both", leftContact: { x: 19.5, y: 54.5 }, rightContact: { x: 28.5, y: 68.5 }, leftEstimated: true },
  { frame: 2, supportFoot: "left", leftContact: { x: 19.5, y: 58.5 }, rightContact: null },
  { frame: 3, supportFoot: "left", leftContact: { x: 19.5, y: 62.0 }, rightContact: null },
  { frame: 4, supportFoot: "left", leftContact: { x: 19.5, y: 65.5 }, rightContact: null },
  { frame: 5, supportFoot: "both", leftContact: { x: 19.5, y: 68.5 }, rightContact: { x: 28.5, y: 54.5 }, rightEstimated: true },
  { frame: 6, supportFoot: "right", leftContact: null, rightContact: { x: 28.5, y: 58.5 } },
  { frame: 7, supportFoot: "right", leftContact: null, rightContact: { x: 28.5, y: 62.5 } },
  { frame: 8, supportFoot: "right", leftContact: null, rightContact: { x: 28.5, y: 65.5 } },
]);
const DOWN_RIGHT_FOOT_CONTACT_FRAMES: readonly FootContactFrame[] = Object.freeze([
  { frame: 0, supportFoot: "both", leftContact: { x: 30.0, y: 65.5 }, rightContact: { x: 20.0, y: 65.5 }, leftEstimated: true, rightEstimated: true },
  { frame: 1, supportFoot: "both", leftContact: { x: 31.5, y: 63.5 }, rightContact: { x: 16.6, y: 58.6 } },
  { frame: 2, supportFoot: "left", leftContact: { x: 29.03, y: 61.03 }, rightContact: null },
  { frame: 3, supportFoot: "left", leftContact: { x: 26.55, y: 58.55 }, rightContact: null },
  { frame: 4, supportFoot: "left", leftContact: { x: 24.08, y: 56.08 }, rightContact: null },
  { frame: 5, supportFoot: "both", leftContact: { x: 21.6, y: 53.6 }, rightContact: { x: 26.5, y: 68.5 }, leftEstimated: true },
  { frame: 6, supportFoot: "right", leftContact: null, rightContact: { x: 24.03, y: 66.03 } },
  { frame: 7, supportFoot: "right", leftContact: null, rightContact: { x: 21.55, y: 63.55 } },
  { frame: 8, supportFoot: "right", leftContact: null, rightContact: { x: 18.25, y: 61.25 }, rightEstimated: true },
]);
function swapFoot(side: "left" | "right" | "both"): "left" | "right" | "both" {
  if (side === "left") return "right";
  if (side === "right") return "left";
  return "both";
}

/**
 * TASK-015F-3：水平镜像后解剖学左右脚互换，按架构师裁定把 8 帧循环偏移 4 行并交换 L/R：
 *   new row1..8 = mirror(old row5,6,7,8,1,2,3,4)；new row0 = mirror(old row0)。
 * 接触点 x 水平镜像为 47-x（保持像素坐标约定）；estimated 标记随其脚交换。
 * 左向从右向 v3 推导；左下从右下 v2B 推导。用“镜像+偏移4行+换脚”使左向仍为左接触 row1、右接触 row5。
 */
function mirrorPointX(point: FootContactPoint | null): FootContactPoint | null {
  return point === null ? null : { x: PLAYER_FOOT_CELL_WIDTH - 1 - point.x, y: point.y };
}
function mirrorFootContactFrame(base: FootContactFrame, frame: number): FootContactFrame {
  const out: { -readonly [K in keyof FootContactFrame]: FootContactFrame[K] } = {
    frame,
    supportFoot: swapFoot(base.supportFoot),
    leftContact: mirrorPointX(base.rightContact),
    rightContact: mirrorPointX(base.leftContact),
  };
  if (base.rightEstimated === true) out.leftEstimated = true;
  if (base.leftEstimated === true) out.rightEstimated = true;
  return Object.freeze(out);
}
export function mirrorFootContactTableWithPhaseSwap(source: readonly FootContactFrame[]): readonly FootContactFrame[] {
  const rows: FootContactFrame[] = [mirrorFootContactFrame(source[0]!, 0)];
  const order = [5, 6, 7, 8, 1, 2, 3, 4];
  for (let i = 0; i < order.length; i += 1) {
    rows.push(mirrorFootContactFrame(source[order[i]!]!, i + 1));
  }
  return Object.freeze(rows);
}

export const LEFT_FOOT_CONTACT_FRAMES = mirrorFootContactTableWithPhaseSwap(RIGHT_FOOT_CONTACT_FRAMES);
export const DOWN_LEFT_FOOT_CONTACT_FRAMES = mirrorFootContactTableWithPhaseSwap(DOWN_RIGHT_FOOT_CONTACT_FRAMES);
/**
 * TASK-015F-3 v1 → v2：up-right-redraw-v2 **实际支撑脚（低位着地靴）**的 2D 接触表。
 * v1 曾把 row5/6 放在“较高前靴”、row7 放在“较高腿脚 (26,56)”，与 064 标注的 row7 右支撑=左下方
 * 低位靴矛盾（架构师 04:14 最终审核点名）。v2 按实际着地的低位靴重建全部接触锚点：
 * - 左 rows1..5：低位大靴滚动 (26,61)→(23,63)→(20,66)→(18,68)→(13,69 est)。
 *   row1-4 均在着地低位靴脚掌像素上（alpha=255）；row5 左脚已离地（右接触），(13,69) 为蹬离后的
 *   地面投影 estimated=true（不是靴像素，紧邻右接触靴/后脚离地位置；仅此 1 个非 idle 左估计点）。
 * - 右 rows5..8+下一周期row1：低位靴滚动 (23,61)→(19,63)→(17,67)→(15,69 est)→(10,69 est)。
 *   row5/6/7 均在着地低位靴脚掌像素上（alpha=255）；row7 即 064 的“左下方低位支撑靴”。
 *   row8 右腿为 pair0 左接触参考中的后抬脚（左腿向前），row8/下一row1 右脚处于离地过渡，
 *   分别 (15,69)/(10,69) 为地面投影 estimated=true（共 2 个非 idle 右估计点）。
 * - 实际 trace（4px/帧、64px/s、C=32；架构师 04:14 final 复核后重录）：
 *   边界 左 along 2.19 / perp 3.54 / full2d 3.72，右 along 1.49 / perp 3.54 / full2d 3.72；
 *   全渲染 左 along 4.34 / perp 3.54 / full2d 5.60，右 along 4.35 / perp 3.54 / full2d 5.61；均达边界≤4、全渲染≤6。
 * - 注：alpha=255 只证明锚点落在可见靴像素上；本表的“支撑脚”判定还依据连续支撑轨迹与 064/072/073
 *   逐帧支撑脚身份（低位着地靴，非抬起摆动靴）。up_left 由镜像+偏移4+换脚自动派生（row3 对应修正后的 row7）。
 */
export const UP_RIGHT_FOOT_CONTACT_FRAMES: readonly FootContactFrame[] = Object.freeze([
  { frame: 0, supportFoot: "both", leftContact: { x: 19.5, y: 68.5 }, rightContact: { x: 27.0, y: 68.5 }, leftEstimated: true, rightEstimated: true },
  { frame: 1, supportFoot: "both", leftContact: { x: 26.0, y: 61.0 }, rightContact: { x: 10.0, y: 69.0 }, rightEstimated: true },
  { frame: 2, supportFoot: "left", leftContact: { x: 23.0, y: 63.0 }, rightContact: null },
  { frame: 3, supportFoot: "left", leftContact: { x: 20.0, y: 66.0 }, rightContact: null },
  { frame: 4, supportFoot: "left", leftContact: { x: 18.0, y: 68.0 }, rightContact: null },
  { frame: 5, supportFoot: "both", leftContact: { x: 13.0, y: 69.0 }, rightContact: { x: 23.0, y: 61.0 }, leftEstimated: true },
  { frame: 6, supportFoot: "right", leftContact: null, rightContact: { x: 19.0, y: 63.0 } },
  { frame: 7, supportFoot: "right", leftContact: null, rightContact: { x: 17.0, y: 67.0 } },
  { frame: 8, supportFoot: "right", leftContact: null, rightContact: { x: 14.0, y: 69.0 }, rightEstimated: true },
]);
/**
 * 左上↖ = 右上↗ v2 水平镜像 + 8帧循环偏移4行 + 解剖学左右脚互换（架构师 03:38 正式批准该相位修正镜像）。
 * 表由 up_right 表使用同一 mirrorFootContactTableWithPhaseSwap 自动派生，保证美术与接触点镜像一致。
 */
export const UP_LEFT_FOOT_CONTACT_FRAMES = mirrorFootContactTableWithPhaseSwap(UP_RIGHT_FOOT_CONTACT_FRAMES);

export const FOOT_CONTACT_BY_DIRECTION: Record<PlayerFootContactDirection, readonly FootContactFrame[]> = Object.freeze({
  right: RIGHT_FOOT_CONTACT_FRAMES,
  down: DOWN_FOOT_CONTACT_FRAMES,
  up: UP_FOOT_CONTACT_FRAMES,
  down_right: DOWN_RIGHT_FOOT_CONTACT_FRAMES,
  down_left: DOWN_LEFT_FOOT_CONTACT_FRAMES,
  left: LEFT_FOOT_CONTACT_FRAMES,
  up_left: UP_LEFT_FOOT_CONTACT_FRAMES,
  up_right: UP_RIGHT_FOOT_CONTACT_FRAMES,
});

function toWorld(point: FootContactPoint | null, renderPosition: WorldPosition, mirrored: boolean): WorldPosition | null {
  if (point === null) return null;
  const offsetX = point.x + 0.5 - PLAYER_FOOT_ANCHOR_X;
  return {
    x: renderPosition.x + (mirrored ? -offsetX : offsetX),
    y: renderPosition.y + 67 - point.y,
  };
}

/**
 * 解析某帧的局部 + 世界接触点。八方向表均为显式“解剖学左右脚”表；`mirrored=true` 仅保留给右向原型镜像/旧测试。
 * 帧号越界按 0..8 夹取。
 */
export function resolveDirectionalFootContactFrame(
  direction: PlayerFootContactDirection,
  frame: number,
  renderPosition: WorldPosition,
  mirrored = false,
): WorldFootContactFrame {
  const table = FOOT_CONTACT_BY_DIRECTION[direction];
  const clamped = Math.min(table.length - 1, Math.max(0, Math.trunc(Number.isFinite(frame) ? frame : 0)));
  const base = table[clamped]!;
  const left = mirrored ? base.rightContact : base.leftContact;
  const right = mirrored ? base.leftContact : base.rightContact;
  return {
    frame: clamped,
    supportFoot: mirrored ? swapFoot(base.supportFoot) : base.supportFoot,
    leftContact: left,
    rightContact: right,
    leftWorld: toWorld(left, renderPosition, mirrored),
    rightWorld: toWorld(right, renderPosition, mirrored),
    leftEstimated: mirrored ? base.rightEstimated === true : base.leftEstimated === true,
    rightEstimated: mirrored ? base.leftEstimated === true : base.rightEstimated === true,
  };
}

/** 兼容既有右向调用（015F-1 测试）；新方向用 resolveDirectionalFootContactFrame。 */
export function resolveFootContactFrame(
  frame: number,
  renderPosition: WorldPosition,
  mirrored = false,
): WorldFootContactFrame {
  return resolveDirectionalFootContactFrame("right", frame, renderPosition, mirrored);
}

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

export type PlayerFootContactDirection = "right" | "down" | "up" | "down_right";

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
  { frame: 4, supportFoot: "left", leftContact: { x: 28.5, y: 58.0 }, rightContact: null, leftEstimated: true },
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
export const FOOT_CONTACT_BY_DIRECTION: Record<PlayerFootContactDirection, readonly FootContactFrame[]> = Object.freeze({
  right: RIGHT_FOOT_CONTACT_FRAMES,
  down: DOWN_FOOT_CONTACT_FRAMES,
  up: UP_FOOT_CONTACT_FRAMES,
  down_right: DOWN_RIGHT_FOOT_CONTACT_FRAMES,
});

function swapFoot(side: "left" | "right" | "both"): "left" | "right" | "both" {
  if (side === "left") return "right";
  if (side === "right") return "left";
  return "both";
}

function toWorld(point: FootContactPoint | null, renderPosition: WorldPosition, mirrored: boolean): WorldPosition | null {
  if (point === null) return null;
  const offsetX = point.x + 0.5 - PLAYER_FOOT_ANCHOR_X;
  return {
    x: renderPosition.x + (mirrored ? -offsetX : offsetX),
    y: renderPosition.y + 67 - point.y,
  };
}

/**
 * 解析某帧的局部 + 世界接触点。`mirrored=true` 对应 prototype-mirror 的左向（col2），左右脚自动交换。
 * 帧号越界按 0..8 夹取；未知/占位方向（非右向/镜像）不应调用本函数。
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

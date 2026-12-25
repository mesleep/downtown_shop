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
}

/** 世界坐标中的接触点（由 renderPosition + 局部脚点换算）。 */
export interface WorldFootContactFrame extends FootContactFrame {
  readonly leftWorld: WorldPosition | null;
  readonly rightWorld: WorldPosition | null;
}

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
export function resolveFootContactFrame(
  frame: number,
  renderPosition: WorldPosition,
  mirrored = false,
): WorldFootContactFrame {
  const clamped = Math.min(RIGHT_FOOT_CONTACT_FRAMES.length - 1, Math.max(0, Math.trunc(Number.isFinite(frame) ? frame : 0)));
  const base = RIGHT_FOOT_CONTACT_FRAMES[clamped]!;
  const left = mirrored ? base.rightContact : base.leftContact;
  const right = mirrored ? base.leftContact : base.rightContact;
  return {
    frame: clamped,
    supportFoot: mirrored ? swapFoot(base.supportFoot) : base.supportFoot,
    leftContact: left,
    rightContact: right,
    leftWorld: toWorld(left, renderPosition, mirrored),
    rightWorld: toWorld(right, renderPosition, mirrored),
  };
}

import { getIsoBounds, isoDepthOrder } from "./ShopIsoProjection";
/**
 * TASK-009F 世界层绘制顺序（纯 TypeScript；可脱离 cc 单测）。
 *
 * 现状（TASK-009A/D/E 之后）：WorldView.root 的直接子节点顺序曾是
 *   [PixelSceneBackground] → [场景标签…] → [Player] → [Employee] → [Customer_*]
 * 结果是角色会盖住场景标签，顾客/员工固定压在玩家之上，互相之间也没有前后关系。
 *
 * 本模块给出的最小 z-order 契约（从后到前）：
 *   1. background：整张像素场景底图（PixelSceneBackground / 回退 MapGraphics）→ 季节地面装饰层（SeasonDecorationLayer，TASK-010B，保持其插在底图之后、角色之前的相对顺序）；
 *   2. character：玩家、员工与顾客，按“世界 y 越高越靠后先画、y 越低越靠近镜头后画”排序，同 y 保持原顺序；
 *   3. label：所有场景标签 + 角色名牌（“你”/“店员·…”/顾客状态），统一在所有角色之上，保持原相对顺序；
 *   4. other：不认识的节点保持原相对顺序、留在最后，避免误伤未来叠加层。
 *
 * 027A：店内使用真实家具地面矩形与人物脚点统一排序；店外仍维持原先单点 y 排序。
 *
 * 命名契约与 WorldView / CustomerWorldView / EmployeeWorldView 的节点命名一一对应，见下方常量。
 */
export type WorldDepthKind = "background" | "character" | "label" | "other";

export const WORLD_BACKGROUND_NODE_NAMES = ["PixelSceneBackground", "MapGraphics"] as const;
/** TASK-010B seasonal ground patch layer: above the scene background, below characters/labels. */
export const WORLD_DECORATION_NODE_NAMES = ["SeasonDecorationLayer"] as const;
export const WORLD_FIXED_CHARACTER_NODE_NAMES = ["Player", "Employee"] as const;
export const WORLD_CUSTOMER_NODE_PREFIX = "Customer_";
export const WORLD_SCENE_LABEL_SUFFIX = "_label";
export const WORLD_PLAYER_LABEL_NODE_NAME = "PlayerLabel";
export const WORLD_EMPLOYEE_LABEL_NODE_NAME = "EmployeeLabel";
export const WORLD_CUSTOMER_LABEL_PREFIX = "CustomerLabel_";
/** TASK-012C：街区运行时店面/门/外部装饰（base=地面层/立面底座，prop=按 y 与角色互遮挡，upper=门框/雨棚/招牌叠在角色之上）。 */
export const WORLD_TOWN_BASE_NODE_PREFIX = "TownBase_";
export const WORLD_TOWN_PROP_NODE_PREFIX = "TownProp_";
export const WORLD_TOWN_UPPER_NODE_PREFIX = "TownUpper_";

export interface WorldDepthEntry {
  readonly name: string;
  readonly y: number;
  /** 初始兄弟下标；用于同层同 y 的稳定平局裁决。 */
  readonly order: number;
}

export interface WorldDepthDecision extends WorldDepthEntry {
  readonly kind: WorldDepthKind;
}

/** 把节点名归入绘制层；未识别的节点算 other（保持原顺序、置于最后）。 */
export function classifyWorldNodeName(name: string): WorldDepthKind {
  if ((WORLD_BACKGROUND_NODE_NAMES as readonly string[]).includes(name)) return "background";
  if ((WORLD_DECORATION_NODE_NAMES as readonly string[]).includes(name)) return "background";
  if ((WORLD_FIXED_CHARACTER_NODE_NAMES as readonly string[]).includes(name)) return "character";
  if (name.startsWith(WORLD_CUSTOMER_NODE_PREFIX) || name.startsWith("Employee_")) return "character";
  if (name.endsWith(WORLD_SCENE_LABEL_SUFFIX)) return "label";
  if (name === WORLD_PLAYER_LABEL_NODE_NAME || name === WORLD_EMPLOYEE_LABEL_NODE_NAME) return "label";
  if (name.startsWith(WORLD_CUSTOMER_LABEL_PREFIX) || name.startsWith("EmployeeLabel_")) return "label";
  if (name.startsWith(WORLD_TOWN_BASE_NODE_PREFIX)) return "background";
  if (name.startsWith(WORLD_TOWN_PROP_NODE_PREFIX)) return "character";
  return "other";
}

const KIND_RANK: Readonly<Record<WorldDepthKind, number>> = { background: 0, character: 1, label: 2, other: 3 };

export function normalizeWorldDepthY(y: number): number {
  return Number.isFinite(y) ? y : 0;
}

/**
 * 从后到前的比较器：
 * - 层序：background < character < label < other；
 * - character 层内：y 大者在前（先画、位于后方），y 小者后画（靠近镜头）；
 * - 其余层与同 y：按原始顺序稳定排序。
 */
export function compareWorldDepth(a: WorldDepthDecision, b: WorldDepthDecision): number {
  const layerDiff = KIND_RANK[a.kind] - KIND_RANK[b.kind];
  if (layerDiff !== 0) return layerDiff;
  if (a.kind === "character") {
    const ay = normalizeWorldDepthY(a.y);
    const by = normalizeWorldDepthY(b.y);
    if (ay !== by) return by - ay;
  }
  return a.order - b.order;
}

/** 不修改入参；返回带 kind 的新数组，按从后到前排序。 */
export function buildWorldDepthOrder<T extends WorldDepthEntry>(
  entries: readonly T[],
): Array<T & { readonly kind: WorldDepthKind }> {
  return entries
    .map((entry) => ({
      ...entry,
      y: normalizeWorldDepthY(entry.y),
      kind: classifyWorldNodeName(entry.name),
    }))
    .sort(compareWorldDepth);
}

/** 结构最小化的可排序节点接口：Cocos Node 结构性满足，测试可用假节点实现。 */
export interface WorldDepthOrderableNode {
  readonly name: string;
  readonly position: { readonly y: number };
  getSiblingIndex(): number;
  setSiblingIndex(index: number): void;
}

/**
 * 就地把 children 排成 buildWorldDepthOrder 的顺序。只在目标下标与当前下标不同时调用
 * setSiblingIndex（Cocos Node 满足该接口；WorldView/CustomerWorldView/EmployeeWorldView 调用）。
 */
export function applyWorldDepthOrder(children: readonly WorldDepthOrderableNode[]): void {
  if (children.length <= 1) return;
  const entries = children.map((node, order) => ({ node, name: node.name, y: node.position.y, order }));
  let ordered = buildWorldDepthOrder(entries);
  // A store character and every physical fixture share one footprint queue; labels and floor remain separate.
  const iso = ordered.filter(entry => entry.kind === "character" && getIsoBounds(entry.node) !== undefined);
  if (iso.length > 1) {
    const sorted = isoDepthOrder(iso, entry => getIsoBounds(entry.node)!, entry => entry.name).order;
    let n = 0;
    ordered = ordered.map(entry => entry.kind === "character" && getIsoBounds(entry.node) !== undefined ? sorted[n++]! : entry);
  }
  ordered.forEach((entry, index) => {
    if (entry.node.getSiblingIndex() !== index) entry.node.setSiblingIndex(index);
  });
}

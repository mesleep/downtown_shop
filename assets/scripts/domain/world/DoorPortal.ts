import type { WorldPosition } from "./WorldPosition";

/**
 * TASK-012B 真实门/门传送的纯领域规则。
 *
 * 世界坐标统一为 y 向上（原点左下角，世界高 1536）；架构稿里的 screen y-down 坐标已换算。
 * 门锚点 (x,y) 是玩家站立/接近的“门前站位点”，不是门贴图中心：
 * 可视/点击矩形按 facing 从锚点向门所在方向偏移 DOOR_APPROACH_GAP_PX 得到，
 * 点击热区再扩到至少 64×72 并包含锚点周围的接近区（64×40），便于点击与触屏。
 * 本模块不依赖 Cocos / DOM / Node，可被配置校验、注册表、导航与表现层共同复用。
 */

export type DoorFacing = "up" | "down" | "left" | "right";

export const DOOR_FACINGS: readonly DoorFacing[] = Object.freeze(["up", "down", "left", "right"]);

export function isDoorFacing(value: unknown): value is DoorFacing {
  return value === "up" || value === "down" || value === "left" || value === "right";
}

/** 站位锚点与门可视矩形之间的净空。 */
export const DOOR_APPROACH_GAP_PX = 16;
/** 门点击热区的最小宽高。 */
export const DOOR_MIN_CLICK_WIDTH = 64;
export const DOOR_MIN_CLICK_HEIGHT = 72;
/** 围绕门前站位锚点的接近区，保证“点门前地面”也能命中门。 */
export const DOOR_CLICK_APPROACH_WIDTH = 64;
export const DOOR_CLICK_APPROACH_HEIGHT = 40;

/**
 * 配置层的门定义（世界 y-up）。
 * - x,y：门前站位锚点（= 旧 exits.position 的替代；= 交互点 = 传送落点附近）。
 * - width,height：门可视/点击矩形的尺寸。
 * - facing：门相对锚点的方向（up = 门在锚点北侧，玩家从南侧接近）。
 * - enabled=false 的门不进入交互候选，WorldNavigation 也拒绝直接传送。
 */
export interface DoorDefinition {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly facing: DoorFacing;
  readonly artId: string;
  readonly prompt: string;
  readonly targetRegionId: string;
  readonly targetSpawnId: string;
  readonly targetDoorId: string;
  readonly interactionRadius: number;
  readonly enabled: boolean;
}

/** 计算门矩形只需要几何与朝向，便于测试传入最小字段。 */
export type DoorRectSource = Pick<DoorDefinition, "x" | "y" | "width" | "height" | "facing">;
export type DoorAnchorSource = Pick<DoorDefinition, "x" | "y">;

/** 世界矩形：x,y 为左下角，y 向上；与 ObstacleDefinition 的矩形语义一致。 */
export interface WorldRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

const EPSILON = 1e-9;

function unionRects(a: WorldRect, b: WorldRect): WorldRect {
  const left = Math.min(a.x, b.x);
  const bottom = Math.min(a.y, b.y);
  const right = Math.max(a.x + a.width, b.x + b.width);
  const top = Math.max(a.y + a.height, b.y + b.height);
  return { x: left, y: bottom, width: right - left, height: top - bottom };
}

function expandRectToMinimum(rect: WorldRect, minWidth: number, minHeight: number): WorldRect {
  const width = Math.max(rect.width, minWidth);
  const height = Math.max(rect.height, minHeight);
  const centerX = rect.x + rect.width / 2;
  const centerY = rect.y + rect.height / 2;
  return { x: centerX - width / 2, y: centerY - height / 2, width, height };
}

/**
 * 门可视矩形（按 facing 从门前站位锚点偏移 16px）：
 * - up:    [x-w/2, x+w/2] × [y+16, y+16+h]（门在锚点北侧）
 * - down:  [x-w/2, x+w/2] × [y-16-h, y-16]（门在锚点南侧）
 * - left:  [x-16-w, x-16] × [y-h/2, y+h/2]（门在锚点西侧）
 * - right: [x+16, x+16+w] × [y-h/2, y+h/2]（门在锚点东侧）
 */
export function getDoorVisualRect(door: DoorRectSource): WorldRect {
  const halfWidth = door.width / 2;
  const halfHeight = door.height / 2;
  switch (door.facing) {
    case "up":
      return {
        x: door.x - halfWidth,
        y: door.y + DOOR_APPROACH_GAP_PX,
        width: door.width,
        height: door.height,
      };
    case "down":
      return {
        x: door.x - halfWidth,
        y: door.y - DOOR_APPROACH_GAP_PX - door.height,
        width: door.width,
        height: door.height,
      };
    case "left":
      return {
        x: door.x - DOOR_APPROACH_GAP_PX - door.width,
        y: door.y - halfHeight,
        width: door.width,
        height: door.height,
      };
    case "right":
      return {
        x: door.x + DOOR_APPROACH_GAP_PX,
        y: door.y - halfHeight,
        width: door.width,
        height: door.height,
      };
  }
}

/** 门前接近区：以站位锚点为中心的 64×40 矩形，用于点击热区并作为门前净空参考。 */
export function getDoorApproachRect(door: DoorAnchorSource): WorldRect {
  return {
    x: door.x - DOOR_CLICK_APPROACH_WIDTH / 2,
    y: door.y - DOOR_CLICK_APPROACH_HEIGHT / 2,
    width: DOOR_CLICK_APPROACH_WIDTH,
    height: DOOR_CLICK_APPROACH_HEIGHT,
  };
}

/**
 * 门点击热区 = 可视矩形（先扩到至少 64×72）∪ 锚点接近区，再保证整体至少 64×72。
 * 结果始终包含可视矩形与锚点周围 64×40 的接近区，且包含一个不小于 64×72 的矩形。
 */
export function getDoorClickRect(door: DoorRectSource): WorldRect {
  const visual = getDoorVisualRect(door);
  const minVisual = expandRectToMinimum(visual, DOOR_MIN_CLICK_WIDTH, DOOR_MIN_CLICK_HEIGHT);
  const merged = unionRects(minVisual, getDoorApproachRect(door));
  return expandRectToMinimum(merged, DOOR_MIN_CLICK_WIDTH, DOOR_MIN_CLICK_HEIGHT);
}

/** 点是否在矩形内（含边界）；点击热区含边界，与矩形碰撞的开区间语义区分。 */
export function isPointInWorldRect(rect: WorldRect, point: WorldPosition): boolean {
  return (
    point.x >= rect.x - EPSILON &&
    point.x <= rect.x + rect.width + EPSILON &&
    point.y >= rect.y - EPSILON &&
    point.y <= rect.y + rect.height + EPSILON
  );
}

/** 点击/触摸命中门：以点击热区为准（含门前接近区与至少 64×72 的最小热区）。 */
export function pointHitsDoor(door: DoorRectSource, point: WorldPosition): boolean {
  return isPointInWorldRect(getDoorClickRect(door), point);
}

// ---------------------------------------------------------------------------
// 旧版 exits → doors 兼容规范化
// ---------------------------------------------------------------------------

/** 旧版 exits 记录的最小结构（位置即门前站位点）。 */
export interface LegacyExitLike {
  readonly id: string;
  readonly position: { readonly x: number; readonly y: number };
  readonly interactionRadius: number;
  readonly displayName: string;
  readonly targetRegionId: string;
  readonly targetSpawnId: string;
}

export const LEGACY_EXIT_DOOR_DEFAULTS = Object.freeze({
  width: 64,
  height: 64,
  facing: "up" as DoorFacing,
  artId: "door.legacy.outside",
  enabled: true,
});

export interface LegacyExitDoorOverrides {
  readonly width?: number;
  readonly height?: number;
  readonly facing?: DoorFacing;
  readonly artId?: string;
  readonly enabled?: boolean;
}

/**
 * 单条旧版 exit 规范化为 door：位置=门前锚点，displayName=提示语，
 * 旧字段（interactionRadius/targetRegionId/targetSpawnId/id）原样保留；新增字段用可调整默认值。
 */
export function normalizeLegacyExit(
  exit: LegacyExitLike,
  targetDoorId: string,
  overrides: LegacyExitDoorOverrides = {},
): DoorDefinition {
  return {
    id: exit.id,
    x: exit.position.x,
    y: exit.position.y,
    width: overrides.width ?? LEGACY_EXIT_DOOR_DEFAULTS.width,
    height: overrides.height ?? LEGACY_EXIT_DOOR_DEFAULTS.height,
    facing: overrides.facing ?? LEGACY_EXIT_DOOR_DEFAULTS.facing,
    artId: overrides.artId ?? LEGACY_EXIT_DOOR_DEFAULTS.artId,
    prompt: exit.displayName,
    targetRegionId: exit.targetRegionId,
    targetSpawnId: exit.targetSpawnId,
    targetDoorId,
    interactionRadius: exit.interactionRadius,
    enabled: overrides.enabled ?? LEGACY_EXIT_DOOR_DEFAULTS.enabled,
  };
}

/** 区域在“旧版 exits 规范化”阶段需要的最小信息。 */
export interface LegacyRegionLike {
  readonly id: string;
  readonly exits: readonly LegacyExitLike[];
  /** 存在（含空数组）表示该区域已使用新版 doors；缺省表示使用旧版 exits。 */
  readonly doors?: readonly DoorDefinition[];
  readonly spawns: readonly {
    readonly id: string;
    readonly position: { readonly x: number; readonly y: number };
  }[];
}

export interface LegacyDoorNormalizationIssue {
  readonly regionId: string;
  readonly exitId?: string;
  readonly message: string;
}

export type LegacyDoorNormalizationResult =
  | { readonly ok: true; readonly doorsByRegionId: ReadonlyMap<string, readonly DoorDefinition[]> }
  | { readonly ok: false; readonly issues: readonly LegacyDoorNormalizationIssue[] };

function legacyExitKey(regionId: string, exitId: string): string {
  return `${regionId}\u0000${exitId}`;
}

/**
 * 规范化整张地图的 doors：
 * - 已显式声明 doors 的区域原样保留；
 * - 仅声明旧版 exits 的区域：两两配对推断 targetDoorId（对方是显式 door 时按 targetDoorId 反查；
 *   双方都是旧版 exit 时选取“返回落点离本门最近”的对方 exit，再校验互相指向），
 *   然后用 normalizeLegacyExit 的默认值补齐门几何/朝向/美术/启用状态。
 * 任何无法闭合的配对都返回 issue，由调用方转成配置/注册表错误；绝不静默生成单向门。
 */
export function normalizeLegacyRegionDoors(
  regions: readonly LegacyRegionLike[],
): LegacyDoorNormalizationResult {
  const regionById = new Map(regions.map((region) => [region.id, region]));
  const issues: LegacyDoorNormalizationIssue[] = [];
  const doorsByRegionId = new Map<string, readonly DoorDefinition[]>();
  const legacyExitsByRegionId = new Map<string, readonly LegacyExitLike[]>();

  for (const region of regions) {
    if (region.doors !== undefined) {
      doorsByRegionId.set(region.id, [...region.doors]);
    } else {
      legacyExitsByRegionId.set(region.id, [...region.exits]);
    }
  }

  const legacyTargetDoorIds = new Map<string, string>();

  for (const region of regions) {
    const exits = legacyExitsByRegionId.get(region.id);
    if (exits === undefined) continue;
    for (const exit of exits) {
      const target = regionById.get(exit.targetRegionId);
      if (target === undefined) {
        issues.push({
          regionId: region.id,
          exitId: exit.id,
          message: `旧版出口 ${region.id}.${exit.id} 引用了不存在的区域 ${exit.targetRegionId}。`,
        });
        continue;
      }
      if (target.doors !== undefined) {
        // 目标区域已是新版 doors：反向门必须显式指回本旧版出口。
        const reverseDoors = target.doors.filter(
          (door) => door.targetRegionId === region.id && door.targetDoorId === exit.id,
        );
        if (reverseDoors.length === 1) {
          legacyTargetDoorIds.set(legacyExitKey(region.id, exit.id), reverseDoors[0]!.id);
        } else {
          issues.push({
            regionId: region.id,
            exitId: exit.id,
            message:
              reverseDoors.length === 0
                ? `旧版出口 ${region.id}.${exit.id} 在 ${target.id} 中没有指回它的新版门。`
                : `旧版出口 ${region.id}.${exit.id} 在 ${target.id} 中对应多扇新版门，无法唯一配对。`,
          });
        }
        continue;
      }
      // 双方都是旧版 exits：在目标区域里找指回本区域的出口，优先返回落点最靠近本门锚点者。
      const candidates = target.exits.filter((candidate) => candidate.targetRegionId === region.id);
      if (candidates.length === 0) {
        issues.push({
          regionId: region.id,
          exitId: exit.id,
          message: `旧版出口 ${region.id}.${exit.id} 在 ${target.id} 中没有指回 ${region.id} 的反向出口。`,
        });
        continue;
      }
      let best: { readonly id: string; readonly distance: number } | null = null;
      for (const candidate of candidates) {
        const reverseSpawn = region.spawns.find((spawn) => spawn.id === candidate.targetSpawnId);
        const distance =
          reverseSpawn === undefined
            ? Number.POSITIVE_INFINITY
            : Math.hypot(
                reverseSpawn.position.x - exit.position.x,
                reverseSpawn.position.y - exit.position.y,
              );
        if (
          best === null ||
          distance < best.distance ||
          (distance === best.distance && candidate.id < best.id)
        ) {
          best = { id: candidate.id, distance };
        }
      }
      if (best !== null) {
        legacyTargetDoorIds.set(legacyExitKey(region.id, exit.id), best.id);
      }
    }
  }

  for (const region of regions) {
    const exits = legacyExitsByRegionId.get(region.id);
    if (exits === undefined) continue;
    const doors: DoorDefinition[] = [];
    for (const exit of exits) {
      const targetDoorId = legacyTargetDoorIds.get(legacyExitKey(region.id, exit.id));
      if (targetDoorId === undefined) continue;
      doors.push(normalizeLegacyExit(exit, targetDoorId));
    }
    doorsByRegionId.set(region.id, doors);
  }

  // 旧版 ↔ 旧版：双方推断结果必须互指，否则宁可报错也不生成单向/错配门。
  for (const region of regions) {
    const exits = legacyExitsByRegionId.get(region.id);
    if (exits === undefined) continue;
    for (const exit of exits) {
      const targetDoorId = legacyTargetDoorIds.get(legacyExitKey(region.id, exit.id));
      if (targetDoorId === undefined) continue;
      const target = regionById.get(exit.targetRegionId);
      if (target === undefined || target.doors !== undefined) continue;
      const reverseTargetDoorId = legacyTargetDoorIds.get(legacyExitKey(target.id, targetDoorId));
      if (reverseTargetDoorId !== exit.id) {
        issues.push({
          regionId: region.id,
          exitId: exit.id,
          message: `旧版出口 ${region.id}.${exit.id} 指向 ${target.id}.${targetDoorId}，但反向出口没有指回 ${exit.id}。`,
        });
      }
    }
  }

  if (issues.length > 0) {
    return { ok: false, issues };
  }
  return { ok: true, doorsByRegionId };
}

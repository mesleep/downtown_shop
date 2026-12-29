import type { DoorDefinition, RegionDefinition } from "../../domain/world/RegionDefinition";
import {
  copyWorldPosition,
  distanceSquaredBetween,
  type WorldPosition,
} from "../../domain/world/WorldPosition";

export interface InteractionTarget {
  readonly id: string;
  readonly regionId: string;
  readonly type: string;
  readonly displayName: string;
  readonly interactionRadius: number;
  readonly position: WorldPosition;
  /**
   * TASK-012B：真实门/旧版出口的短提示语（如 “进入小城杂货店”“回到老街”）。
   * 表现层统一加 “[E] ” 前缀后显示；旧版无 prompt 的退出目标仍回退到 “前往：displayName”。
   */
  readonly prompt?: string;
  /** 门/出口 id；scene_exit 目标用于点击、传送与门贴图命中回查。 */
  readonly doorId?: string;
}

export interface InteractionCandidate {
  readonly target: InteractionTarget;
  readonly distance: number;
}

/**
 * 交互候选：门（真实门 + 由 doors 派生的旧版 exits）在前，普通交互点在后。
 * 禁用门（enabled=false）不进入候选；旧版 exit 没有 door 引用时仍作为 scene_exit 可用，提示语回退。
 */
export function getInteractionTargets(region: RegionDefinition): InteractionTarget[] {
  const targetList: InteractionTarget[] = [];
  const doors = region.doors ?? [];
  const doorById = new Map<string, DoorDefinition>(doors.map((door) => [door.id, door]));
  const coveredDoorIds = new Set<string>();

  for (const exit of region.exits ?? []) {
    coveredDoorIds.add(exit.id);
    const door = exit.door ?? doorById.get(exit.id);
    if (door !== undefined && !door.enabled) {
      continue;
    }
    const prompt = door?.prompt ?? exit.displayName;
    // 目的地文案用目标区域展示名（杂货店/农贸市场/老城街区）；门上的短提示语放在 prompt。
    targetList.push({
      id: exit.id,
      regionId: region.id,
      type: "scene_exit",
      displayName: exit.displayName,
      interactionRadius: exit.interactionRadius,
      position: copyWorldPosition(exit.position),
      prompt,
      doorId: door?.id ?? exit.id,
    });
  }

  // 手动构造/只填 doors 的区域也能交互；已由 exits 覆盖的门不重复添加。
  for (const door of doors) {
    if (coveredDoorIds.has(door.id) || !door.enabled) {
      continue;
    }
    targetList.push({
      id: door.id,
      regionId: region.id,
      type: "scene_exit",
      // 手动构造、无派生 exits 的区域拿不到目标区域展示名，回退门提示语；注册表规范化区域始终走上面的 exits。
      displayName: door.prompt,
      interactionRadius: door.interactionRadius,
      position: { x: door.x, y: door.y },
      prompt: door.prompt,
      doorId: door.id,
    });
  }

  for (const interaction of region.interactions) {
    targetList.push({
      id: interaction.id,
      regionId: region.id,
      type: interaction.type,
      displayName: interaction.displayName,
      interactionRadius: interaction.interactionRadius,
      position: copyWorldPosition(interaction.position),
    });
  }
  return targetList;
}

/**
 * 距离在交互半径内才可交互；最近者优先，距离相同按稳定 id 字典序。
 */
export function findNearestInteractionTarget(
  region: RegionDefinition,
  playerPosition: WorldPosition,
): InteractionCandidate | null {
  let best: { target: InteractionTarget; distanceSquared: number } | null = null;
  for (const target of getInteractionTargets(region)) {
    let distanceSquared = distanceSquaredBetween(playerPosition, target.position);
    // 保留原正面范围。仅为与交互点相邻的固定柜体补充贴边交互。
    if (target.type === "supplier" || target.type === "storage") {
      for (const rect of region.obstacles) {
        if (rect.kind !== target.type) continue;
        const edgeDistance = (point: WorldPosition): number => distanceSquaredBetween(point, {
          x: Math.max(rect.x, Math.min(point.x, rect.x + rect.width)),
          y: Math.max(rect.y, Math.min(point.y, rect.y + rect.height)),
        });
        if (edgeDistance(target.position) > target.interactionRadius ** 2) continue;
        const edge = edgeDistance(playerPosition);
        if (edge <= 44 ** 2) distanceSquared = Math.min(distanceSquared, edge);
      }
    }
    if (distanceSquared > target.interactionRadius * target.interactionRadius) {
      continue;
    }
    if (
      best === null ||
      distanceSquared < best.distanceSquared ||
      (distanceSquared === best.distanceSquared && target.id < best.target.id)
    ) {
      best = { target, distanceSquared };
    }
  }
  return best === null ? null : { target: best.target, distance: Math.sqrt(best.distanceSquared) };
}

export function getInteractionPrompt(target: InteractionTarget): string {
  switch (target.type) {
    case "scene_exit":
      // 真实门直接使用门上的短提示语（表现层补 “[E] ”），旧版出口保持 “前往：…” 兼容文案。
      return target.prompt ?? `前往：${target.displayName}`;
    case "shelf":
      return "查看货架";
    case "checkout":
      return "查看收银台";
    case "storage":
      return "查看库存区";
    case "supplier":
      return "在批发柜台采购";
    case "notice_board":
      return "查看公告栏";
    default:
      return `交互：${target.displayName}`;
  }
}

export function getInteractionPlaceholderMessage(target: InteractionTarget): string {
  switch (target.type) {
    case "shelf":
      return `「${target.displayName}」货架占位：商品与库存将在 TASK-006 接入。`;
    case "checkout":
      return `「${target.displayName}」占位：收银与交易将在后续经营任务接入。`;
    case "storage":
      return `「${target.displayName}」占位：库存管理将在后续经营任务接入。`;
    case "supplier":
      return `「${target.displayName}」占位：采购与价格将在后续经营任务接入。`;
    case "notice_board":
      return `「${target.displayName}」：老街公告栏占位，暂无内容。`;
    case "scene_exit":
      return target.prompt ?? `前往${target.displayName}`;
    default:
      return `「${target.displayName}」暂为占位交互。`;
  }
}

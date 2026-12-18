import type { RegionDefinition } from "../../domain/world/RegionDefinition";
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
}

export interface InteractionCandidate {
  readonly target: InteractionTarget;
  readonly distance: number;
}

export function getInteractionTargets(region: RegionDefinition): InteractionTarget[] {
  return [
    ...region.exits.map((exit) => ({
      id: exit.id,
      regionId: region.id,
      type: "scene_exit",
      displayName: exit.displayName,
      interactionRadius: exit.interactionRadius,
      position: copyWorldPosition(exit.position),
    })),
    ...region.interactions.map((interaction) => ({
      id: interaction.id,
      regionId: region.id,
      type: interaction.type,
      displayName: interaction.displayName,
      interactionRadius: interaction.interactionRadius,
      position: copyWorldPosition(interaction.position),
    })),
  ];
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
    const distanceSquared = distanceSquaredBetween(playerPosition, target.position);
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
      return `前往：${target.displayName}`;
    case "shelf":
      return "查看货架";
    case "checkout":
      return "查看收银台";
    case "storage":
      return "查看库存区";
    case "supplier":
      return "查看采购点";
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
      return `前往${target.displayName}`;
    default:
      return `「${target.displayName}」暂为占位交互。`;
  }
}

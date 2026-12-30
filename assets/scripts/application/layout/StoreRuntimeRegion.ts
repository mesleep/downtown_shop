import { closedStoreAreas } from "../../domain/layout/StoreLayoutRules";
/**
 * TASK-011C — 室内布局 → 玩家碰撞/交互的运行时区域视图（纯函数，不改区域注册表/配置/存档）。
 *
 * 将 scene_shop 的旧烘焙障碍（locations.json 的固定三货架）替换为当前布局：
 * - 固定区域（墙/收银台/库存区）来自 default-store-layout.json fixedRegions（entrance 为可通行入口，不作障碍）；
 * - 室内模块（3 货架 + 装饰）按当前快照占地矩形成为障碍（玩家由 WorldNavigation 连续扫掠碰撞）；
 * - 货架交互点来自当前布局（随移动/旋转更新），交互 id 保持 shelfContainerId（如 shop_shelf_snacks），
 *   保证 ShopUiController.openShelf / 顾客/玩家交互与既有经济容器一一对应；
 * - 收银台/库存区/门等其它交互与 doors/exits/spawns 原样保留。
 * 店内顾客导航路线由 DynamicCustomerRoute 另行生成并注入 CustomerStoreSimulation。
 */
import type { RegionDefinition, ObstacleDefinition, InteractionPointDefinition } from "../../domain/world/RegionDefinition";
import type { StoreLayoutDefinition, StoreLayoutSnapshot } from "../../domain/layout/StoreLayoutTypes";
import {
  findStoreModuleCatalogEntry,
  getStoreModuleInteractionPoint,
  getStoreModuleRect,
} from "../../domain/layout/StoreLayoutRules";

function fixedObstacleKind(kind: string): string {
  if (kind === "checkout") return "counter";
  if (kind === "storage") return "storage";
  return "wall";
}

export function buildShopRuntimeRegion(
  baseRegion: RegionDefinition,
  snapshot: StoreLayoutSnapshot,
  definition: StoreLayoutDefinition,
): RegionDefinition {
  if (baseRegion.id !== "scene_shop") {
    throw new Error(`STORE_RUNTIME_REGION_UNSUPPORTED:${baseRegion.id}`);
  }
  const fixedObstacles: ObstacleDefinition[] = definition.fixedRegions
    .filter((region) => region.kind !== "entrance")
    .slice()
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .map((region) => ({
      id: region.id,
      x: region.rect.x,
      y: region.rect.y,
      width: region.rect.width,
      height: region.rect.height,
      kind: fixedObstacleKind(region.kind),
      // 墙体只是碰撞边界，不在世界内画「南侧左墙/南侧右墙」等标签；收银台/库存区保留名牌。
      ...(region.kind !== "wall" ? { displayName: region.displayName } : {}),
    }));
  for (const area of closedStoreAreas(snapshot, definition)) {
    fixedObstacles.push({ id: "closed_" + area.id, kind: "wall", ...area.rect });
  }
  const interior = snapshot.instances
    .filter((instance) => instance.spaceId === "shop_floor")
    .slice()
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const moduleObstacles: ObstacleDefinition[] = [];
  const shelfInteractions: InteractionPointDefinition[] = [];
  for (const instance of interior) {
    const entry = findStoreModuleCatalogEntry(definition, instance.catalogId);
    if (entry === undefined) continue;
    const rect = getStoreModuleRect(entry, instance, definition);
    moduleObstacles.push({
      id: instance.id,
      x: rect.x,
      y: rect.y,
      width: rect.width,
      height: rect.height,
      kind: entry.kind === "shelf" ? "shelf" : "decoration",
      ...(entry.kind === "shelf" ? { displayName: entry.displayName } : {}),
    });
    if (entry.kind === "shelf" && entry.shelfContainerId !== null) {
      const point = getStoreModuleInteractionPoint(entry, instance, definition);
      if (point !== null) {
        shelfInteractions.push({
          id: entry.shelfContainerId,
          type: "shelf",
          position: { x: point.x, y: point.y },
          interactionRadius: point.radius,
          displayName: entry.displayName,
        });
      }
    }
  }
  // 保留非货架交互（收银台/库存区/公告栏等），旧烘焙货架交互由动态布局替换。
  const preservedInteractions = baseRegion.interactions.filter((interaction) => interaction.type !== "shelf").map((interaction) => {
    if (definition.interiorPlacementGrid === undefined) return interaction;
    const fixed = definition.fixedRegions.find((region) => region.kind === interaction.type);
    const point = fixed?.accessPoint;
    if ((interaction.type !== "checkout" && interaction.type !== "storage") || point === null || point === undefined) return interaction;
    return { ...interaction, position: { x: point.x, y: point.y }, interactionRadius: point.radius };
  });
  return {
    ...baseRegion,
    obstacles: [...fixedObstacles, ...moduleObstacles],
    interactions: [...preservedInteractions, ...shelfInteractions],
  };
}

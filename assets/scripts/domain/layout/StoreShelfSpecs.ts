/**
 * TASK-025 — 货架规格 → 经营容器的唯一派生入口（纯 TS）。
 *
 * 每个既有货架容器（shop_shelf_snacks / daily / stationery）在任意合法布局中恰好有一个
 * shelf 实例。有效容量 = 该实例目录的 shelfCapacity + 店铺等级加成；品类限制只在
 * shelfEnforceCategories=true 的规格上启用（默认三架保持 024 的宽松权限）。
 */
import { findStoreModuleCatalogEntry } from "./StoreLayoutRules";
import type { StoreLayoutDefinition, StoreLayoutSnapshot } from "./StoreLayoutTypes";

export interface StoreShelfSpec {
  readonly containerId: string;
  readonly instanceId: string;
  readonly catalogId: string;
  /** 不含等级加成的基础容量（正整数）。 */
  readonly baseCapacity: number;
  /** null = 不限制品类（024 默认三架）；否则只允许这些 category id。 */
  readonly allowedCategoryIds: readonly string[] | null;
  readonly enforceCategories: boolean;
  readonly specCostCents: number;
}

/** 目录里声明的全部既有货架容器（稳定顺序 = 目录首次出现顺序，去重）。 */
export function getRequiredShelfContainerIds(definition: StoreLayoutDefinition): readonly string[] {
  const ids: string[] = [];
  for (const entry of definition.modules) {
    if (entry.kind !== "shelf" || entry.shelfContainerId === null) continue;
    if (!ids.includes(entry.shelfContainerId)) ids.push(entry.shelfContainerId);
  }
  return ids;
}

/** 当前布局 → 各货架容器的有效规格。缺失实例的容器不返回（可达性会报 ACCESS_SHELF_MISSING）。 */
export function resolveStoreShelfSpecs(
  snapshot: StoreLayoutSnapshot,
  definition: StoreLayoutDefinition,
): readonly StoreShelfSpec[] {
  const result: StoreShelfSpec[] = [];
  for (const containerId of getRequiredShelfContainerIds(definition)) {
    const instances = snapshot.instances
      .filter((instance) => instance.spaceId === "shop_floor" && instance.kind === "shelf")
      .filter((instance) => {
        const entry = findStoreModuleCatalogEntry(definition, instance.catalogId);
        return entry !== undefined && entry.shelfContainerId === containerId;
      })
      .slice()
      .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    const instance = instances[0];
    if (instance === undefined) continue;
    const entry = findStoreModuleCatalogEntry(definition, instance.catalogId);
    if (entry === undefined || entry.shelfCapacity === null) continue;
    const enforce = entry.shelfEnforceCategories;
    result.push({
      containerId,
      instanceId: instance.id,
      catalogId: entry.id,
      baseCapacity: entry.shelfCapacity,
      allowedCategoryIds: enforce ? [...entry.productCategories] : null,
      enforceCategories: enforce,
      specCostCents: entry.shelfSpecCostCents ?? 0,
    });
  }
  return result;
}

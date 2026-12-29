/**
 * TASK-011E — 室内模块化渲染状态（纯 TS；不依赖 cc/DOM，仅把 layout 快照解析为可视化矩形）。
 * 与 StoreLayoutRules 的占地/交互点公式一致；仅用于表现层，缺图/未知目录安全跳过。
 */
import type { StoreModuleInstance, StoreRect } from "../../domain/layout/StoreLayoutTypes";
import {
  findStoreModuleCatalogEntry,
  getModuleFootprintCells,
  getStoreModuleInteractionPoint,
  getStoreModuleRect,
} from "../../domain/layout/StoreLayoutRules";
import { getBuiltinStoreLayoutDefinition } from "../../domain/layout/DefaultStoreLayout";

export interface ShopInteriorModuleVisual {
  readonly id: string;
  readonly catalogId: string;
  readonly displayName: string;
  readonly kind: "shelf" | "decoration";
  /** rug 等贴地装饰画在角色/其它模块之下；其余模块按脚底 y 与角色一起排序。 */
  readonly layer: "floor" | "prop";
  readonly gridX: number;
  readonly gridY: number;
  readonly rotation: number;
  readonly rect: StoreRect;
  /** 目录美术 key（与 asset 文件名一致）。 */
  readonly artKey: string;
  readonly interactionPoint: { readonly x: number; readonly y: number; readonly radius: number } | null;
}

export interface ShopInteriorRenderState {
  readonly modules: readonly ShopInteriorModuleVisual[];
  readonly signature: string;
}

export function resolveShopInteriorRenderState(layoutSnapshot: unknown): ShopInteriorRenderState {
  const snapshot = layoutSnapshot as { instances?: unknown } | null | undefined;
  const rawInstances: readonly StoreModuleInstance[] = Array.isArray(snapshot?.instances)
    ? (snapshot!.instances as StoreModuleInstance[]).filter(
      (instance) => instance !== null && typeof instance === "object" && instance.spaceId === "shop_floor",
    )
    : [];
  const definition = getBuiltinStoreLayoutDefinition();
  const modules: ShopInteriorModuleVisual[] = [];
  for (const instance of rawInstances.slice().sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))) {
    const entry = findStoreModuleCatalogEntry(definition, instance.catalogId);
    if (entry === undefined) continue;
    const rect = getStoreModuleRect(entry, instance, definition);
    const footprint = getModuleFootprintCells(entry.footprint, instance.rotation);
    const point = entry.kind === "shelf" ? getStoreModuleInteractionPoint(entry, instance, definition) : null;
    modules.push({
      id: instance.id,
      catalogId: instance.catalogId,
      displayName: entry.displayName,
      kind: entry.kind,
      layer: entry.kind === "decoration" && entry.id === "deco_rug" ? "floor" : "prop",
      gridX: instance.gridX,
      gridY: instance.gridY,
      rotation: instance.rotation,
      rect: { x: rect.x, y: rect.y, width: footprint.cellsX * definition.gridSize, height: footprint.cellsY * definition.gridSize },
      artKey: entry.artKey,
      interactionPoint: point === null ? null : { x: point.x, y: point.y, radius: point.radius },
    });
  }
  const signature = modules
    .map((m) => `${m.id}:${m.catalogId}:${m.gridX},${m.gridY},${m.rotation}:${m.layer}`)
    .join("|");
  return { modules, signature };
}

import {isFlexibleBackroom} from "../../domain/layout/FlexibleBackroomProfile";
import {safeRoute} from "../../domain/layout/BackroomGeometryPrototype";
import {buildStoreAccessNavigation,STORE_ACCESS_ROUTE_CLEARANCE_PX} from "../../domain/layout/StoreAccessibility";
import {controlledCustomerDefinition,isControlledBackroom} from "../../domain/layout/BackroomControlledProfile";
/**
 * TASK-011C/011D/012E — 运行时布局派生对象的统一工厂（纯装配，无 cc/DOM/随机）。
 * GameRuntime 新局与 GameSaveService 读档共用，保证两条路径生成完全一致的：
 * - StoreLayoutEffectsService（已提交布局 → 价格/购买权重/耐心/店外吸引力）；
 * - 顾客有效定价映射（基础零售价 → 店内区域装饰 → 零售上下限裁剪）；
 * - 动态顾客路线（由当前室内布局确定性生成）；
 * - 玩家碰撞/交互有效区域（scene_shop 动态障碍 + 货架交互点）。
 */
import type { GameConfigRegistry } from "../../domain/config/ConfigRegistry";
import type { ShopEconomy } from "../../domain/shop/ShopEconomy";
import type { CustomerRouteDefinition } from "../../domain/customer/CustomerRoutes";
import type { RegionDefinition } from "../../domain/world/RegionDefinition";
import type { StoreLayoutSnapshot } from "../../domain/layout/StoreLayoutTypes";
import type { StoreLayoutService } from "./StoreLayoutService";
import { StoreLayoutEffectsService, type StorePriceBounds } from "./StoreEffectsService";
import { buildDynamicCustomerRoute } from "../../domain/layout/DynamicCustomerRoute";
import { buildShopRuntimeRegion } from "./StoreRuntimeRegion";

export type CustomerEffectivePriceResolver = (containerId: string, itemId: string, basePriceCents: number) => number;

export function createStoreEffectsService(
  config: GameConfigRegistry,
  storeLayout: StoreLayoutService,
): StoreLayoutEffectsService {
  const tagsByItem = new Map<string, readonly string[]>();
  for (const item of config.getItems()) tagsByItem.set(item.id, item.tags ?? []);
  return new StoreLayoutEffectsService(
    storeLayout.getDefinition(),
    () => storeLayout.getSnapshot(),
    (itemId) => tagsByItem.get(itemId) ?? [],
  );
}

export function shopPriceBounds(config: GameConfigRegistry, economy: Pick<ShopEconomy, "shopId">): StorePriceBounds {
  const shop = config.getShop(economy.shopId);
  return { minCents: shop.retailPriceMinCents, maxCents: shop.retailPriceMaxCents };
}

export function createCustomerPriceResolver(
  config: GameConfigRegistry,
  economy: Pick<ShopEconomy, "shopId">,
  effects: StoreLayoutEffectsService,
): CustomerEffectivePriceResolver {
  const bounds = shopPriceBounds(config, economy);
  return (containerId, itemId, basePriceCents) => effects.effectivePriceCents(containerId, itemId, basePriceCents, bounds);
}

/** 静态客户路线仅作为入口/出口锚点与队列容量的来源；动态路线的点位由当前布局生成。 */
export function customerRouteAnchors(baseRoute: CustomerRouteDefinition): {
  readonly entrancePoint: { readonly x: number; readonly y: number };
  readonly exitPoint: { readonly x: number; readonly y: number };
  readonly queueCapacity: number;
} {
  const entrance = baseRoute.points.find((point) => point.id === baseRoute.entrancePointId)?.position ?? { x: 480, y: 64 };
  const exit = baseRoute.points.find((point) => point.id === baseRoute.exitPointId)?.position ?? { x: 480, y: 64 };
  return { entrancePoint: { x: entrance.x, y: entrance.y }, exitPoint: { x: exit.x, y: exit.y }, queueCapacity: baseRoute.queuePointIds.length };
}

export function buildStoreDynamicRoute(
  config: GameConfigRegistry,
  storeLayout: StoreLayoutService,
  shopId: string,
): CustomerRouteDefinition {
  const baseRoute = config.getCustomerRoute(shopId);
  const anchors = customerRouteAnchors(baseRoute);
  const snapshot=storeLayout.getSnapshot(),physical=storeLayout.getDefinition(),definition=isFlexibleBackroom(physical)?storeLayout.getBackroomRestSpace()!.customerDefinition:controlledCustomerDefinition(snapshot,physical);
  const route=buildDynamicCustomerRoute(snapshot, definition, {
    crowdMode:storeLayout.getDefinition().customerCrowdMode==="crowd-v1",
    shopId: baseRoute.shopId,
    regionId: baseRoute.regionId,
    entrancePoint: anchors.entrancePoint,
    exitPoint: anchors.exitPoint,
    queueCapacity: anchors.queueCapacity,
  });
  return isControlledBackroom(definition)||isFlexibleBackroom(definition)?safeRoute(route,buildStoreAccessNavigation(snapshot,definition,anchors.entrancePoint).blockers,STORE_ACCESS_ROUTE_CLEARANCE_PX):route;
}

export function buildStoreShopRegion(
  config: GameConfigRegistry,
  storeLayout: StoreLayoutService,
): RegionDefinition {
  const base = config.getRegion("scene_shop");
  const snapshot: StoreLayoutSnapshot = storeLayout.getSnapshot();
  return buildShopRuntimeRegion(base, snapshot, storeLayout.getDefinition());
}

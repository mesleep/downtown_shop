import type { RegionDefinition } from "../world/RegionDefinition";
import type { WorldPosition } from "../world/WorldPosition";

export interface CustomerRoutePoint { readonly id: string; readonly position: WorldPosition; }
export interface CustomerRouteEdge { readonly fromId: string; readonly toId: string; }
export interface CustomerShelfAccess { readonly containerId: string; readonly pointId: string; readonly browsePointId: string; readonly ports?:readonly {pointId:string;side:"north"|"south"|"east"|"west"}[]; }
export interface CustomerRouteDefinition {
  readonly shopId: string;
  readonly regionId: string;
  readonly entrancePointId: string;
  readonly exitPointId: string;
  readonly queuePointIds: readonly string[];
  readonly waitingPointIds: readonly string[];
  readonly shelfAccessPoints: readonly CustomerShelfAccess[];
  readonly points: readonly CustomerRoutePoint[];
  readonly edges: readonly CustomerRouteEdge[];
}
export interface CustomerRoutesConfig { readonly schemaVersion: 1; readonly routes: readonly CustomerRouteDefinition[]; }

const CUSTOMER_ROUTE_CLEARANCE = 8;
const EPS = 1e-7;

function fail(message: string): never { throw new Error(`INVALID_CUSTOMER_ROUTES:${message}`); }
function inside(position: WorldPosition, region: RegionDefinition): boolean {
  return position.x >= 0 && position.y >= 0
    && position.x <= region.gridWidth * region.tileSize && position.y <= region.gridHeight * region.tileSize;
}
function segmentHitsBox(a: WorldPosition, b: WorldPosition, x: number, y: number, width: number, height: number): boolean {
  let t0 = 0; let t1 = 1;
  const dx = b.x - a.x; const dy = b.y - a.y;
  for (const [p, q] of [[-dx, a.x - x], [dx, x + width - a.x], [-dy, a.y - y], [dy, y + height - a.y]] as const) {
    if (Math.abs(p) < EPS) { if (q < 0) return false; continue; }
    const r = q / p;
    if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; }
    else { if (r < t0) return false; if (r < t1) t1 = r; }
  }
  return t0 <= t1;
}

/** 配置与地图交叉校验：点唯一/边界/障碍避让、边避障、货架/队列引用、全图可达。 */
export function parseCustomerRoutesConfig(
  raw: unknown,
  regionFor: (regionId: string) => RegionDefinition,
  knownShopIds: ReadonlySet<string>,
  knownContainerIdsForShop: (shopId: string) => readonly string[],
): CustomerRoutesConfig {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) fail("root");
  const source = raw as { schemaVersion?: unknown; routes?: unknown };
  if (source.schemaVersion !== 1 || !Array.isArray(source.routes)) fail("header");
  const seenShops = new Set<string>();
  const routes: CustomerRouteDefinition[] = [];
  for (const entry of source.routes as unknown[]) {
    if (typeof entry !== "object" || entry === null || Array.isArray(entry)) fail("route");
    const r = entry as Record<string, unknown>;
    const shopId = r.shopId; const regionId = r.regionId;
    if (typeof shopId !== "string" || !knownShopIds.has(shopId) || seenShops.has(shopId) || typeof regionId !== "string") fail("shopOrRegion");
    seenShops.add(shopId);
    let region: RegionDefinition;
    try { region = regionFor(regionId); } catch { return fail("region"); }
    if (!Array.isArray(r.points) || !Array.isArray(r.edges)) fail("arrays");
    const points: CustomerRoutePoint[] = [];
    const pointById = new Map<string, CustomerRoutePoint>();
    for (const rawPoint of r.points as unknown[]) {
      if (typeof rawPoint !== "object" || rawPoint === null) fail("point");
      const p = rawPoint as Record<string, unknown>; const id = p.id;
      const pos = p.position as Record<string, unknown> | null;
      if (typeof id !== "string" || id.trim() === "" || pointById.has(id) || pos === null || typeof pos !== "object"
        || !Number.isFinite(pos.x) || !Number.isFinite(pos.y)) fail("point");
      const position = { x: pos.x as number, y: pos.y as number };
      if (!inside(position, region)) fail(`pointOutside:${id}`);
      for (const o of region.obstacles) {
        if (position.x >= o.x - CUSTOMER_ROUTE_CLEARANCE && position.x <= o.x + o.width + CUSTOMER_ROUTE_CLEARANCE
          && position.y >= o.y - CUSTOMER_ROUTE_CLEARANCE && position.y <= o.y + o.height + CUSTOMER_ROUTE_CLEARANCE) fail(`pointObstacle:${id}`);
      }
      const record = { id, position }; points.push(record); pointById.set(id, record);
    }
    const neighbor = new Map<string, Set<string>>(points.map((p) => [p.id, new Set<string>()]));
    const edgeKeys = new Set<string>(); const edges: CustomerRouteEdge[] = [];
    for (const rawEdge of r.edges as unknown[]) {
      if (typeof rawEdge !== "object" || rawEdge === null) fail("edge");
      const e = rawEdge as Record<string, unknown>; const fromId = e.fromId; const toId = e.toId;
      if (typeof fromId !== "string" || typeof toId !== "string" || fromId === toId) fail("edgeRefs");
      const a = pointById.get(fromId); const b = pointById.get(toId); if (!a || !b) fail("edgeRefs");
      const key = fromId < toId ? `${fromId}|${toId}` : `${toId}|${fromId}`;
      if (edgeKeys.has(key)) fail("duplicateEdge"); edgeKeys.add(key);
      for (const o of region.obstacles) {
        if (segmentHitsBox(a.position, b.position, o.x - CUSTOMER_ROUTE_CLEARANCE, o.y - CUSTOMER_ROUTE_CLEARANCE,
          o.width + CUSTOMER_ROUTE_CLEARANCE * 2, o.height + CUSTOMER_ROUTE_CLEARANCE * 2)) fail(`edgeObstacle:${fromId}:${toId}`);
      }
      edges.push({ fromId, toId }); neighbor.get(fromId)!.add(toId); neighbor.get(toId)!.add(fromId);
    }
    const requirePoint = (value: unknown, label: string): string => {
      if (typeof value !== "string" || !pointById.has(value)) return fail(label); return value;
    };
    const entrancePointId = requirePoint(r.entrancePointId, "entrance");
    const exitPointId = requirePoint(r.exitPointId, "exit");
    if (!Array.isArray(r.queuePointIds) || r.queuePointIds.length === 0) fail("queue");
    const queuePointIds = (r.queuePointIds as unknown[]).map((id) => requirePoint(id, "queuePoint"));
    if (new Set(queuePointIds).size !== queuePointIds.length) fail("duplicateQueue");
    if (entrancePointId === exitPointId) fail("entranceEqualsExit");
    if (!Array.isArray(r.waitingPointIds) || r.waitingPointIds.length === 0) fail("waiting");
    const waitingPointIds = (r.waitingPointIds as unknown[]).map((id) => requirePoint(id, "waitingPoint"));
    if (new Set(waitingPointIds).size !== waitingPointIds.length) fail("duplicateWaiting");
    if (!Array.isArray(r.shelfAccessPoints)) fail("shelfAccess");
    const allowedContainers = new Set(knownContainerIdsForShop(shopId));
    const shelfAccessPoints: CustomerShelfAccess[] = [];
    for (const rawAccess of r.shelfAccessPoints as unknown[]) {
      if (typeof rawAccess !== "object" || rawAccess === null) fail("shelfAccess");
      const a = rawAccess as Record<string, unknown>;
      if (typeof a.containerId !== "string" || !allowedContainers.has(a.containerId)) fail("unknownShelfContainer");
      const pointId = requirePoint(a.pointId, "shelfPoint"); const browsePointId = requirePoint(a.browsePointId, "browsePoint");
      shelfAccessPoints.push({ containerId: a.containerId, pointId, browsePointId });
    }
    if (new Set(shelfAccessPoints.map((x) => x.containerId)).size !== shelfAccessPoints.length
      || new Set(shelfAccessPoints.map((x) => x.pointId)).size !== shelfAccessPoints.length) fail("duplicateShelfAccess");
    // 所有队列/浏览/交互点必须从入口沿合法边可达。
    const reached = new Set<string>([entrancePointId]); const queue = [entrancePointId];
    while (queue.length > 0) { const id = queue.shift()!; for (const next of neighbor.get(id) ?? []) if (!reached.has(next)) { reached.add(next); queue.push(next); } }
    for (const needed of [exitPointId, ...queuePointIds, ...waitingPointIds, ...shelfAccessPoints.flatMap((a) => [a.pointId, a.browsePointId])]) {
      if (!reached.has(needed)) fail(`unreachable:${needed}`);
    }
    routes.push(Object.freeze({ shopId, regionId, entrancePointId, exitPointId,
      queuePointIds: Object.freeze(queuePointIds), waitingPointIds: Object.freeze(waitingPointIds),
      shelfAccessPoints: Object.freeze(shelfAccessPoints.map((a) => Object.freeze(a))),
      points: Object.freeze(points.map((p) => Object.freeze({ id: p.id, position: Object.freeze({ ...p.position }) }))),
      edges: Object.freeze(edges.map((e) => Object.freeze(e))) }));
  }
  return Object.freeze({ schemaVersion: 1, routes: Object.freeze(routes) });
}

/** 稳定最短路径（邻接按ID排序、BFS）；返回含起点终点完整点ID序列；不连通返回null。 */
export function findCustomerRoutePath(route: CustomerRouteDefinition, fromId: string, toId: string): readonly string[] | null {
  const points = new Map(route.points.map((p) => [p.id, p]));
  if (!points.has(fromId) || !points.has(toId)) return null;
  if (fromId === toId) return [fromId];
  const adjacency = new Map<string, string[]>();
  for (const p of route.points) adjacency.set(p.id, []);
  for (const e of route.edges) { adjacency.get(e.fromId)!.push(e.toId); adjacency.get(e.toId)!.push(e.fromId); }
  for (const list of adjacency.values()) list.sort((a, b) => a < b ? -1 : a > b ? 1 : 0);
  const previous = new Map<string, string>(); const seen = new Set<string>([fromId]); const queue = [fromId];
  while (queue.length > 0) {
    const id = queue.shift()!;
    for (const next of adjacency.get(id) ?? []) {
      if (seen.has(next)) continue; seen.add(next); previous.set(next, id);
      if (next === toId) { const path = [toId]; let cur = toId; while (cur !== fromId) { cur = previous.get(cur)!; path.push(cur); } return path.reverse(); }
      queue.push(next);
    }
  }
  return null;
}

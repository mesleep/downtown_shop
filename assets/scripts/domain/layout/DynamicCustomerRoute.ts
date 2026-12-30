/**
 * TASK-011C — 动态顾客路线生成（纯 TS；不 import cc / DOM / Node API，不读时间、不取随机）。
 *
 * 输入：已提交布局快照 + 布局定义（+ 可选 shopId/regionId/入口/出口/队列容量）。
 * 输出：可直接交给既有 CustomerSimulation / findCustomerRoutePath / createCustomerJourney 使用的
 * `CustomerRouteDefinition`。
 *
 * 设计：
 * - 与 StoreAccessibility 共用同一份导航模型（buildStoreAccessNavigation）：同一 64px 通道网格、
 *   同一障碍集合、同一 BFS 连通分量、同一收银候位点选择（selectQueueCells）。
 * - 静态“大点”保留既有 ID：customer_entrance / customer_exit / customer_center / customer_west /
 *   customer_east / customer_queue_01..N / shelf_access_snacks|daily|stationery（及自定义货架的
 *   shelf_access_<containerId 去掉 shop_ 前缀>）。既有存档/行程路径因此可继续解析。
 * - 等候点把旧静态坐标（480/330, 330/330, 620/330）吸附到最近的可达通道格中心；并列取 gy 小、
 *   再 gx 小；若与前一个等候点撞格，则取排序中下一个未占用格（保证三个等候点互不相同）。
 * - 收银队列取 selectQueueCells 的结果（默认布局：728,72 / 760,72 / 792,72；x 升序 → queue_01..）。
 * - 其余可达通道格各生成一个 nav_<gx 两位>_<gy 两位> 点；被等候点/队列点占用的格直接用其规范点 ID，
 *   不再生成重复 nav 点。相邻（4 邻域）可达格之间连边，构成网格路网。
 * - 额外加入静态规范边（入口↔中心、出口↔中心、中心↔西/东、西↔零食、东↔日用品、东↔文具、
 *   入口↔queue_01、queue_i↔queue_{i+1}）；仅当端点存在、边长 > 0、且线段（含端点）离全部障碍 >= 8px。
 * - 入口/出口各自额外连到最近的至多 2 个“线段避障”的可达格（默认连到 nav_29_03 / nav_30_03）；
 *   每个 shelf_access_* 连到最近的至多 2 个“线段避障”的可达格（默认零食：nav_15_23 + nav_14_23；
 *   日用品：nav_36_23 + nav_37_23；文具：nav_51_23 + nav_52_23）。
 * - 所有点按 id 升序、所有边按 (fromId,toId) 升序（每条边内部 fromId < toId 规范化），
 *   重复边去重；不产生零长度/自环边。模块排序、所有候选排序均与 snapshot 实例插入顺序无关。
 * - 最终用既有 findCustomerRoutePath 检查：出口、全部 queue/waiting 点、全部 shelf_access_* 与其
 *   browsePointId 必须从 customer_entrance 可达；否则抛 `DYNAMIC_ROUTE_DISCONNECTED:<pointId>`。
 *
 * 错误契约：
 * - 存在的货架实例交互点不存在/出界/被任一障碍（含自身）占用（<8px），或交互半径内没有任何
 *   可直线到达（>=8px）的可达通道格 → `DYNAMIC_ROUTE_SHELF_UNREACHABLE:<instanceId>`。
 *   这正是可达性校验会给出 ACCESS_SHELF_INTERACTION_BLOCKED / ACCESS_SHELF_UNREACHABLE 的情形；
 *   本函数不做完整 accessibility 校验，调用方应先通过 validateStoreLayoutAccessibility（确认门）。
 * - 缺失的目录货架只生成“存在的货架容器”的 shelfAccessPoints（可达性校验会报 ACCESS_SHELF_MISSING）；
 *   同一目录货架有多个实例时取实例 id 最小者生成唯一一条 shelf access。
 * - 收银候位点不足 queueCapacity（可达性校验会报 ACCESS_QUEUE_BLOCKED）时，queuePointIds 只包含
 *   实际选出的候位点（按 x/y 排序的前 N 个）；无候选则没有 queue 点。调用方不应在这种布局上调用。
 * - 没有任何可达通道格时抛 `DYNAMIC_ROUTE_DISCONNECTED:customer_center`。
 *
 * 绝不修改 snapshot/definition/options；多次调用或改变 snapshot.instances 顺序返回深度相等的结果。
 */

import {
  findCustomerRoutePath,
  type CustomerRouteDefinition,
  type CustomerRouteEdge,
  type CustomerRoutePoint,
  type CustomerShelfAccess,
} from "../customer/CustomerRoutes";
import {
  STORE_ACCESS_DEFAULT_ENTRANCE_POINT,
  STORE_ACCESS_ROUTE_CLEARANCE_PX,
  buildStoreAccessNavigation,
  isPointClearOfRects,
  isPointInsideWorld,
  isSegmentClearOfRects,
  normalizeQueueCapacity,
  selectQueueCells,
  squaredDistance,
  type StoreAccessCell,
  type StoreAccessPoint,
  type StoreAccessibilityQueueCell,
} from "./StoreAccessibility";
import { getStoreModuleInteractionPoint, findStoreModuleCatalogEntry, getStoreModuleRect } from "./StoreLayoutRules";
import type { StoreLayoutDefinition, StoreLayoutSnapshot, StoreModuleInstance } from "./StoreLayoutTypes";

export interface DynamicCustomerRouteOptions {
  readonly crowdMode?:boolean;
  readonly shopId?: string;
  readonly regionId?: string;
  readonly entrancePoint?: { x: number; y: number };
  readonly exitPoint?: { x: number; y: number };
  readonly queueCapacity?: number;
}

const ENTRANCE_POINT_ID = "customer_entrance";
const EXIT_POINT_ID = "customer_exit";
const WAITING_POINT_IDS = ["customer_center", "customer_west", "customer_east"] as const;
/** 静态路线等候点期望坐标：中心、西、东（吸附到最近可达通道格）。 */
const WAITING_DESIRED_POINTS: readonly StoreAccessPoint[] = Object.freeze([
  Object.freeze({ x: 480, y: 330 }),
  Object.freeze({ x: 330, y: 330 }),
  Object.freeze({ x: 620, y: 330 }),
]);
/** 原有静态路线的货架访问点 id（default-store-layout 的三个可售货架）。 */
const CANONICAL_SHELF_ACCESS_POINT_IDS: ReadonlyMap<string, string> = new Map([
  ["shop_shelf_snacks", "shelf_access_snacks"],
  ["shop_shelf_daily", "shelf_access_daily"],
  ["shop_shelf_stationery", "shelf_access_stationery"],
]);
/** 原有静态路线的规范边（按静态配置 customer_routes.json 的语义列出；端点不存在或线段不避障时跳过）。 */
const STATIC_CANONICAL_PAIRS: readonly (readonly [string, string])[] = Object.freeze([
  Object.freeze(["customer_entrance", "customer_center"] as const),
  Object.freeze(["customer_exit", "customer_center"] as const),
  Object.freeze(["customer_center", "customer_west"] as const),
  Object.freeze(["customer_center", "customer_east"] as const),
  Object.freeze(["customer_west", "shelf_access_snacks"] as const),
  Object.freeze(["customer_east", "shelf_access_daily"] as const),
  Object.freeze(["customer_east", "shelf_access_stationery"] as const),
  Object.freeze(["customer_entrance", "customer_queue_01"] as const),
]);

interface ShelfAccessEntry {
  readonly pointId: string;
  readonly connectorCells: readonly StoreAccessCell[];
}

/** 路径/静态边均使用 UTF-16 码元比较，跨平台确定。 */
function compareIds(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function navPointId(cell: StoreAccessCell): string {
  return `nav_${pad2(cell.gx)}_${pad2(cell.gy)}`;
}

/** 从容器 id 推导货架访问点 id：三个默认可售货架用既有规范 id，其余按合同去掉 shop_ 前缀。 */
function shelfAccessPointId(containerId: string): string {
  const canonical = CANONICAL_SHELF_ACCESS_POINT_IDS.get(containerId);
  if (canonical !== undefined) return canonical;
  return `shelf_access_${containerId.replace(/^shop_/, "")}`;
}

/** 可达格按到目标点的距离²、gy、gx 升序（确定性；不修改入参）。 */
function reachableByDistance(cells: readonly StoreAccessCell[], target: StoreAccessPoint): StoreAccessCell[] {
  return cells
    .map((cell) => ({ cell, d2: squaredDistance(cell.x, cell.y, target.x, target.y) }))
    .sort((a, b) => a.d2 - b.d2 || a.cell.gy - b.cell.gy || a.cell.gx - b.cell.gx)
    .map((item) => item.cell);
}

/**
 * 由已提交布局快照确定性地生成动态顾客路线（见文件头契约）。
 * 纯函数；相同输入返回深度相等结果；snapshot.instances 顺序不影响输出。
 */
export function buildDynamicCustomerRoute(
  snapshot: StoreLayoutSnapshot,
  definition: StoreLayoutDefinition,
  options: DynamicCustomerRouteOptions = {},
): CustomerRouteDefinition {
  const shopId = options.shopId ?? "shop_main";
  const regionId = options.regionId ?? "scene_shop";
  const entranceInput: StoreAccessPoint = options.entrancePoint ?? STORE_ACCESS_DEFAULT_ENTRANCE_POINT;
  const entrance: StoreAccessPoint = { x: entranceInput.x, y: entranceInput.y };
  const exitInput: StoreAccessPoint = options.exitPoint ?? entranceInput;
  const exit: StoreAccessPoint = { x: exitInput.x, y: exitInput.y };
  const queueCapacity = normalizeQueueCapacity(options.queueCapacity);

  const navigation = buildStoreAccessNavigation(snapshot, definition, entrance);
  const { world, blockers, reachableCells } = navigation;
  const columns = navigation.columns;
  const routeClearance = STORE_ACCESS_ROUTE_CLEARANCE_PX;

  // ---- 规范大点：入口/出口 -------------------------------------------------------------------
  const pointPositions = new Map<string, StoreAccessPoint>();
  const setPoint = (id: string, position: StoreAccessPoint): void => {
    pointPositions.set(id, { x: position.x, y: position.y });
  };
  setPoint(ENTRANCE_POINT_ID, entrance);
  setPoint(EXIT_POINT_ID, exit);

  // ---- 等候点：吸附到最近可达通道格，互不重复（按 waitingPointIds 顺序依次占格）--------------
  if (reachableCells.length === 0) {
    throw new Error("DYNAMIC_ROUTE_DISCONNECTED:customer_center");
  }
  const waitingPointIds: string[] = [...WAITING_POINT_IDS];
  const waitingCells = new Map<string, StoreAccessCell>();
  const occupiedWaitingKeys = new Set<number>();
  for (let index = 0; index < WAITING_POINT_IDS.length; index += 1) {
    const waitingId = WAITING_POINT_IDS[index];
    const desired = WAITING_DESIRED_POINTS[index];
    if (waitingId === undefined || desired === undefined) continue;
    let chosen: StoreAccessCell | null = null;
    for (const cell of reachableByDistance(reachableCells, desired)) {
      const key = cell.gy * columns + cell.gx;
      if (occupiedWaitingKeys.has(key)) continue;
      chosen = cell;
      break;
    }
    if (chosen === null) {
      // 可达格不足 3 个（极端小世界/通道被压到只剩 1-2 格）：无法生成互异等候点。
      throw new Error(`DYNAMIC_ROUTE_DISCONNECTED:${waitingId}`);
    }
    occupiedWaitingKeys.add(chosen.gy * columns + chosen.gx);
    waitingCells.set(waitingId, chosen);
    setPoint(waitingId, { x: chosen.x, y: chosen.y });
  }

  // ---- 收银候位点：与可达性校验共用 selectQueueCells 规则 -------------------------------------
  const checkoutRegion = definition.fixedRegions.find((region) => region.kind === "checkout");
  const checkoutAccess = checkoutRegion?.accessPoint ?? null;
  let queueCells: StoreAccessibilityQueueCell[] = [];
  if (checkoutAccess !== null) {
    const radius = Number.isFinite(checkoutAccess.radius) ? Math.max(0, checkoutAccess.radius) : 70;
    queueCells = selectQueueCells(reachableCells, { x: checkoutAccess.x, y: checkoutAccess.y, radius }, queueCapacity);
  }
  // 可达性校验保证正常布局有 queueCapacity 个；不合法布局只输出实际选出的前 N 个（N <= queueCapacity）。
  const queuePointIds: string[] = queueCells.map((_, index) => `customer_queue_${pad2(index + 1)}`);
  for (let index = 0; index < queueCells.length; index += 1) {
    const cell = queueCells[index];
    const queueId = queuePointIds[index];
    if (cell === undefined || queueId === undefined) continue;
    setPoint(queueId, { x: cell.x, y: cell.y });
  }

  // ---- 货架访问点：按目录 shelf 顺序（snacks,daily,stationery；自定义按定义顺序）---------------
  const presentInteriorShelves: StoreModuleInstance[] = snapshot.instances
    .filter((instance) => instance.area === "interior" && instance.kind === "shelf")
    .slice()
    .sort((a, b) => compareIds(a.id, b.id));
  const shelfAccessPoints: CustomerShelfAccess[] = [];
  const shelfEntries: ShelfAccessEntry[] = [];
  const usedContainers = new Set<string>();
  const usedShelfPointIds = new Set<string>();
  const waitingPositions = new Map<string, StoreAccessPoint>();
  for (const waitingId of WAITING_POINT_IDS) {
    const position = pointPositions.get(waitingId);
    if (position !== undefined) waitingPositions.set(waitingId, position);
  }
  for (const entry of definition.modules) {
    if (entry.kind !== "shelf") continue;
    const containerId = entry.shelfContainerId;
    if (containerId === null || containerId === "") continue;
    if (usedContainers.has(containerId)) continue;
    // 仅“存在的货架容器”生成访问点；同一目录多实例时取实例 id 最小者。
    const instance = presentInteriorShelves.find((candidate) => candidate.catalogId === entry.id);
    if (instance === undefined) continue;
    const pointId = shelfAccessPointId(containerId);
    if (usedShelfPointIds.has(pointId)) {
      throw new Error(`DYNAMIC_ROUTE_SHELF_UNREACHABLE:${instance.id}`);
    }

    const interaction = getStoreModuleInteractionPoint(entry, instance, definition);
    if (
      interaction === null ||
      !Number.isFinite(interaction.radius) ||
      !isPointInsideWorld(interaction, world) ||
      !isPointClearOfRects(interaction, blockers, routeClearance)
    ) {
      throw new Error(`DYNAMIC_ROUTE_SHELF_UNREACHABLE:${instance.id}`);
    }

    // 与可达性校验一致的“可达”判定：交互半径内存在可达通道格，且格中心→交互点线段避障（含自身）。
    // 同时按 (距离², gy, gx) 收集最近的至多 2 个可直线到达（>=8px、非零长度）的可达格作为接驳点。
    const radiusSquared = interaction.radius > 0 ? interaction.radius * interaction.radius : 0;
    const connectorCells: StoreAccessCell[] = [];
    let reachableInRadius = false;
    for (const cell of reachableByDistance(reachableCells, interaction)) {
      const samePoint = cell.x === interaction.x && cell.y === interaction.y;
      if (!samePoint && !isSegmentClearOfRects(cell, interaction, blockers, routeClearance)) continue;
      const d2 = squaredDistance(cell.x, cell.y, interaction.x, interaction.y);
      if (d2 <= radiusSquared) reachableInRadius = true;
      if (!samePoint && connectorCells.length < 2) connectorCells.push(cell);
    }
    if (!reachableInRadius) {
      throw new Error(`DYNAMIC_ROUTE_SHELF_UNREACHABLE:${instance.id}`);
    }

    // browsePointId：离交互点最近的等候点（距离²最小；并列取 waitingPointIds 顺序，严格小于才替换）。
    let browsePointId: string = WAITING_POINT_IDS[0];
    let bestBrowseDistance = Number.POSITIVE_INFINITY;
    for (const waitingId of WAITING_POINT_IDS) {
      const position = waitingPositions.get(waitingId);
      if (position === undefined) continue;
      const d2 = squaredDistance(position.x, position.y, interaction.x, interaction.y);
      if (d2 < bestBrowseDistance) {
        bestBrowseDistance = d2;
        browsePointId = waitingId;
      }
    }

    const access: CustomerShelfAccess = { containerId, pointId, browsePointId };
    shelfAccessPoints.push(access);
    shelfEntries.push({ pointId, connectorCells });
    usedContainers.add(containerId);
    usedShelfPointIds.add(pointId);
    setPoint(pointId, { x: interaction.x, y: interaction.y });
  }

  // ---- 网格节点：每个可达格恰好一个节点（规范等候/队列点占用其格；其余 nav_<gx>_<gy>）----------
  // 正常一个格只被一个规范点占用；若极端布局下等候点与队列点撞格，两个规范点共享该格（都连到相邻格）。
  const cellNodeIds = new Map<number, string[]>();
  const registerCellNode = (gx: number, gy: number, nodeId: string): void => {
    const key = gy * columns + gx;
    const list = cellNodeIds.get(key);
    if (list === undefined) cellNodeIds.set(key, [nodeId]);
    else list.push(nodeId);
  };
  for (const waitingId of waitingPointIds) {
    const cell = waitingCells.get(waitingId);
    if (cell !== undefined) registerCellNode(cell.gx, cell.gy, waitingId);
  }
  for (let index = 0; index < queuePointIds.length; index += 1) {
    const cell = queueCells[index];
    const queueId = queuePointIds[index];
    if (cell === undefined || queueId === undefined) continue;
    registerCellNode(cell.gx, cell.gy, queueId);
  }
  for (const cell of reachableCells) {
    const key = cell.gy * columns + cell.gx;
    if (cellNodeIds.has(key)) continue;
    const nodeId = navPointId(cell);
    setPoint(nodeId, { x: cell.x, y: cell.y });
    registerCellNode(cell.gx, cell.gy, nodeId);
  }

  // ---- 边收集：内部按无序对去重、fromId < toId 规范化；零长度/自环不加 ---------------------------
  const edgeByKey = new Map<string, CustomerRouteEdge>();
  const addEdge = (aId: string, bId: string): boolean => {
    if (aId === bId) return false;
    const a = pointPositions.get(aId);
    const b = pointPositions.get(bId);
    if (a === undefined || b === undefined) return false;
    if (a.x === b.x && a.y === b.y) return false; // 正长度要求（零长度边不加入）
    const fromId = aId < bId ? aId : bId;
    const toId = aId < bId ? bId : aId;
    const key = `${fromId}\u0000${toId}`;
    if (edgeByKey.has(key)) return false;
    edgeByKey.set(key, { fromId, toId });
    return true;
  };

  // 1) 4 邻域网格边：仅东(+1,0) 与北(0,+1)，避免重复；两端格都在可达分量内。
  for (const cell of reachableCells) {
    const here = cellNodeIds.get(cell.gy * columns + cell.gx);
    if (here === undefined) continue;
    if (cell.gx + 1 < navigation.columns) {
      const east = cellNodeIds.get(cell.gy * columns + cell.gx + 1);
      if (east !== undefined) {
        for (const a of here) for (const b of east) addEdge(a, b);
      }
    }
    if (cell.gy + 1 < navigation.rows) {
      const north = cellNodeIds.get((cell.gy + 1) * columns + cell.gx);
      if (north !== undefined) {
        for (const a of here) for (const b of north) addEdge(a, b);
      }
    }
  }

  // 2) 静态规范边：仅当两端点都存在、位置不同、且整条线段（含端点）离全部障碍 >= 8px。
  const canonicalPairs: [string, string][] = STATIC_CANONICAL_PAIRS.map(([a, b]) => [a, b]);
  for (let index = 1; index < queuePointIds.length; index += 1) {
    const previous = queuePointIds[index - 1];
    const current = queuePointIds[index];
    if (previous !== undefined && current !== undefined) canonicalPairs.push([previous, current]);
  }
  const isCanonicalSegmentClear = (aId: string, bId: string): boolean => {
    const a = pointPositions.get(aId);
    const b = pointPositions.get(bId);
    if (a === undefined || b === undefined) return false;
    if (a.x === b.x && a.y === b.y) return false;
    return isSegmentClearOfRects(a, b, blockers, routeClearance);
  };
  for (const [aId, bId] of canonicalPairs) {
    if (!options.crowdMode && isCanonicalSegmentClear(aId, bId)) addEdge(aId, bId);
  }

  // 3) 入口/出口接驳：各连到最近的至多 2 个“线段避障”的可达格（默认连到 nav_29_03 / nav_30_03）。
  //    即使已有规范边也追加（提升鲁棒性）；同格规范节点都连上；已存在的边由 addEdge 去重。
  const connectEndpointToGrid = (pointId: string, endpoint: StoreAccessPoint): void => {
    let connectedCells = 0;
    for (const cell of reachableByDistance(reachableCells, endpoint)) {
      if (connectedCells >= 2) break;
      if (cell.x === endpoint.x && cell.y === endpoint.y) continue; // 零长度不连
      if (!isSegmentClearOfRects(cell, endpoint, blockers, routeClearance)) continue;
      const nodeIds = cellNodeIds.get(cell.gy * columns + cell.gx);
      if (nodeIds === undefined) continue;
      for (const nodeId of nodeIds) addEdge(pointId, nodeId);
      connectedCells += 1;
    }
  };
  connectEndpointToGrid(ENTRANCE_POINT_ID, entrance);
  connectEndpointToGrid(EXIT_POINT_ID, exit);

  // 4) 货架接驳：每个 shelf_access_* 连到最近的可达格（至多 2 个，格中心→交互点线段避障，跳过同点）。
  for (const shelf of shelfEntries) {
    for (const cell of shelf.connectorCells) {
      const nodeIds = cellNodeIds.get(cell.gy * columns + cell.gx);
      if (nodeIds === undefined) continue;
      for (const nodeId of nodeIds) addEdge(shelf.pointId, nodeId);
    }
  }

  // ---- 排序输出：points 按 id；edges 按 (fromId,toId)；均为确定性 ---------------------------------
  const points: CustomerRoutePoint[] = Array.from(pointPositions.entries())
    .map(([id, position]) => ({ id, position: { x: position.x, y: position.y } }))
    .sort((a, b) => compareIds(a.id, b.id));
  const edges: CustomerRouteEdge[] = Array.from(edgeByKey.values()).sort(
    (a, b) => compareIds(a.fromId, b.fromId) || compareIds(a.toId, b.toId),
  );

  if(options.crowdMode) for(let i=0;i<shelfAccessPoints.length;i++){
    const access=shelfAccessPoints[i]!;
    const instance=presentInteriorShelves.find(o=>findStoreModuleCatalogEntry(definition,o.catalogId)?.shelfContainerId===access.containerId);
    if(!instance)continue;
    const entry=findStoreModuleCatalogEntry(definition,instance.catalogId)!;
    const rect=getStoreModuleRect(entry,instance,definition);
    const front=(["south","west","north","east"] as const)[instance.rotation/90]!;
    const sides:readonly ("north"|"south"|"east"|"west")[]=entry.id.includes("_island")?["north","south","east","west"]:entry.id.includes("_cold_upright")?[front]:rect.width>=rect.height?["north","south"]:["east","west"];
    const ports:{pointId:string;side:"north"|"south"|"east"|"west"}[]=[];
    for(const side of sides){
      const candidates=points.filter(p=>p.id.startsWith("nav_")||waitingPointIds.includes(p.id)).filter(p=>{
        const {x,y}=p.position;
        const span=side==="north"||side==="south"?x>=rect.x&&x<=rect.x+rect.width:y>=rect.y&&y<=rect.y+rect.height;
        const away=side==="north"?y-(rect.y+rect.height):side==="south"?rect.y-y:side==="east"?x-(rect.x+rect.width):rect.x-x;
        return span&&away>=32&&away<=80;
      }).sort((a,b)=>squaredDistance(a.position.x,a.position.y,rect.x+rect.width/2,rect.y+rect.height/2)-squaredDistance(b.position.x,b.position.y,rect.x+rect.width/2,rect.y+rect.height/2)||compareIds(a.id,b.id));
      for(const p of candidates){if(ports.filter(q=>q.side===side).length>=2)break;if(ports.some(q=>{const old=pointPositions.get(q.pointId)!;return squaredDistance(old.x,old.y,p.position.x,p.position.y)<32*32;}))continue;ports.push({pointId:p.id,side});}
    }
    shelfAccessPoints[i]={...access,ports};
  }
  const route: CustomerRouteDefinition = {
    shopId,
    regionId,
    entrancePointId: ENTRANCE_POINT_ID,
    exitPointId: EXIT_POINT_ID,
    queuePointIds,
    waitingPointIds,
    shelfAccessPoints,
    points,
    edges,
  };

  // ---- 连通性：全部必需点必须从 customer_entrance 可达（既有 findCustomerRoutePath，确定性 BFS）----
  // 检查顺序：出口 → 各 queue → 各 waiting → 各 shelf access 交互点/浏览点（去重）；首个不可达者抛错。
  const requiredPointIds: string[] = [EXIT_POINT_ID, ...queuePointIds, ...waitingPointIds];
  for (const access of shelfAccessPoints) {
    requiredPointIds.push(access.pointId, access.browsePointId);
  }
  const checked = new Set<string>();
  for (const pointId of requiredPointIds) {
    if (checked.has(pointId)) continue;
    checked.add(pointId);
    if (findCustomerRoutePath(route, ENTRANCE_POINT_ID, pointId) === null) {
      throw new Error(`DYNAMIC_ROUTE_DISCONNECTED:${pointId}`);
    }
  }

  return route;
}

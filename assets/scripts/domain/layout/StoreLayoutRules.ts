/**
 * TASK-011A / TASK-012D — StoreLayout 纯规则：占地/旋转/交互点几何、放置合法性、快照校验、
 * default-store-layout.json（schemaVersion 2）资源校验。
 *
 * 本模块不 import cc / DOM / Node API，不读时间、不取随机；所有输出只由入参决定。
 *
 * 空间：
 * - shop_floor（area=interior）：沿用 011A 规则（世界 960×704、固定区域、模块重叠、旋转）。
 * - shop_facade（area=exterior）：固定槽位；由 slotId 决定 rect；只能选用槽位 allowedCatalogIds
 *   里的目录模块；gridX/gridY 必须等于槽位 anchor（floor(rect/16)）；rotation 必须为 0；同槽唯一。
 * - shop_frontage（area=exterior）：前坪自由网格（origin=(512,768)，24×8 格）；footprint 可旋转
 *   （90/270 占格互换）；必须在前坪内、不得压门净空（96×128 整列）、不得压 facade 槽位、
 *   不得与其它前坪模块重叠。前坪南侧紧邻主路 y=640..768 → 前坪边界自身保证不进入主路。
 *
 * 011A 的放置合法性覆盖结构/目录引用/旋转/边界/固定区域/模块重叠；TASK-011C 的完整可达性
 * 仍在其上另行实现（固定区域 accessPoint、货架 interactionPoint、shelfContainerId 已提供）。
 * TASK-012D 的 exterior 校验为确定性几何校验，不含随机/时间。
 */

import {
  STORE_DECORATION_EFFECT_KINDS,
  STORE_FIXED_REGION_KINDS,
  STORE_LAYOUT_DEFINITION_SCHEMA_VERSION,
  STORE_LAYOUT_GRID_SIZE,
  STORE_LAYOUT_SCHEMA_VERSION,
  STORE_LAYOUT_SCHEMA_VERSION_COARSE,
  STORE_LAYOUT_SCHEMA_VERSION_V2,
  STORE_LAYOUT_SCHEMA_VERSION_V1,
  STORE_MODULE_AREAS,
  STORE_MODULE_KINDS,
  STORE_MODULE_ROTATIONS,
  STORE_MODULE_SPACE_IDS,
  getStoreModuleAreaForSpace,
  type StoreDecorationEffect,
  type StoreExteriorDefinition,
  type StoreExtensionDefinition,
  type StoreFacadeSlotDefinition,
  type StoreFixedRegion,
  type StoreFootprint,
  type StoreInteractionPoint,
  type StoreLayoutDefinition,
  type StoreLayoutIssue,
  type StoreLayoutIssueCode,
  type StoreLayoutResourceValidationResult,
  type StoreLayoutSnapshot,
  type StoreLayoutSnapshotV1,
  type StoreLayoutValidationResult,
  type StoreModuleArea,
  type StoreModuleCatalogEntry,
  type StoreModuleInstance,
  type StoreModuleKind,
  type StoreModuleRotation,
  type StoreModuleSpaceId,
  type StoreRect,
} from "./StoreLayoutTypes";

const GRID = STORE_LAYOUT_GRID_SIZE;

export const STORE_MODULE_INSTANCE_FIELDS = [
  "id",
  "catalogId",
  "kind",
  "area",
  "spaceId",
  "slotId",
  "gridX",
  "gridY",
  "rotation",
  "level",
] as const;

const INSTANCE_FIELD_SET: ReadonlySet<string> = new Set(STORE_MODULE_INSTANCE_FIELDS);
const LAYOUT_SNAPSHOT_FIELDS: ReadonlySet<string> = new Set(["schemaVersion", "instances", "unlockedRegions", "roomProfile"]);
const LAYOUT_SNAPSHOT_V2_FIELDS: ReadonlySet<string> = new Set(["schemaVersion", "instances"]);
const LAYOUT_RESOURCE_FIELDS: ReadonlySet<string> = new Set([
  "schemaVersion",
  "gridSize",
  "world",
  "fixedRegions",
  "exterior",
  "extensions",
  "modules",
  "defaultLayout",
]);
const EXTERIOR_FIELDS: ReadonlySet<string> = new Set([
  "world",
  "storefront",
  "frontage",
  "doorApproach",
  "doorClearance",
  "facadeSlots",
]);
const FACADE_SLOT_FIELDS: ReadonlySet<string> = new Set([
  "id",
  "displayName",
  "rect",
  "gridX",
  "gridY",
  "defaultCatalogId",
  "allowedCatalogIds",
]);
const FIXED_REGION_FIELDS: ReadonlySet<string> = new Set(["id", "kind", "displayName", "rect", "accessPoint"]);
const EXTENSION_FIELDS: ReadonlySet<string> = new Set(["id", "displayName", "rect", "costCents", "legacyGranted"]);
const MODULE_COMMON_FIELDS = ["id", "kind", "displayName", "footprint", "spriteAssetId", "rotatable", "area", "spaceId"] as const;
const SHELF_MODULE_FIELDS: ReadonlySet<string> = new Set([
  ...MODULE_COMMON_FIELDS,
  "productCategories",
  "shelfContainerId",
  "interactionPoint",
  "shelfCapacity",
  "shelfSpecCostCents",
  "shelfEnforceCategories",
  "artKey",
]);
const DECORATION_MODULE_FIELDS: ReadonlySet<string> = new Set([...MODULE_COMMON_FIELDS, "tags", "effects", "artKey"]);
const FACADE_DECORATION_MODULE_FIELDS: ReadonlySet<string> = new Set([
  ...MODULE_COMMON_FIELDS,
  "tags",
  "effects",
  "slotIds",
  "artKey",
]);
const FOOTPRINT_FIELDS: ReadonlySet<string> = new Set(["cellsX", "cellsY"]);
const RECT_FIELDS: ReadonlySet<string> = new Set(["x", "y", "width", "height"]);
const POINT_FIELDS: ReadonlySet<string> = new Set(["x", "y"]);
const INTERACTION_POINT_FIELDS: ReadonlySet<string> = new Set(["x", "y", "radius"]);
const EFFECT_FIELDS: ReadonlySet<string> = new Set(["kind", "targetTags", "radiusCells", "valueBps", "capBps"]);
const WORLD_FIELDS: ReadonlySet<string> = new Set(["width", "height"]);

/** 模块实例 id 上限（与存档 saveId 类似，防止异常超长字符串进入存档）。 */
const MODULE_ID_MAX_LENGTH = 120;
const DISPLAY_NAME_MAX_LENGTH = 80;
const TAG_MAX_LENGTH = 60;

export interface StoreLayoutResourceReferences {
  /** config categories 的合法 id 集合；提供时校验货架 productCategories 引用。 */
  readonly categoryIds?: ReadonlySet<string>;
  /** config 所有门店 shelfContainerIds 的并集；提供时校验货架 shelfContainerId 引用。 */
  readonly shelfContainerIds?: ReadonlySet<string>;
}

export interface StoreModulePlacementOptions {
  readonly path?: string;
  /** 移动/旋转已存在实例时忽略同 id 项（调用方通常已把它从 others 中剔除）。 */
  readonly ignoreInstanceId?: string;
  /** 已解锁扩建区 id（默认 []：扩建区锁定）；仅室内几何使用。 */
  readonly unlockedRegions?: readonly string[];
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasOwn(record: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(record, key);
}

function isInt(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value);
}

function isNonNegativeInt(value: unknown): value is number {
  return isInt(value) && value >= 0;
}

function isPositiveInt(value: unknown): value is number {
  return isInt(value) && value > 0;
}

export function isStoreModuleRotation(value: unknown): value is StoreModuleRotation {
  return typeof value === "number" && (STORE_MODULE_ROTATIONS as readonly number[]).includes(value);
}

export function isStoreModuleKind(value: unknown): value is StoreModuleKind {
  return typeof value === "string" && (STORE_MODULE_KINDS as readonly string[]).includes(value);
}

function isStoreModuleArea(value: unknown): value is StoreModuleArea {
  return typeof value === "string" && (STORE_MODULE_AREAS as readonly string[]).includes(value);
}

function isStoreModuleSpaceId(value: unknown): value is StoreModuleSpaceId {
  return typeof value === "string" && (STORE_MODULE_SPACE_IDS as readonly string[]).includes(value);
}

function isStringArray(value: unknown, minLength: number, maxLength: number = TAG_MAX_LENGTH): value is readonly string[] {
  return (
    Array.isArray(value) &&
    value.length >= minLength &&
    value.every((item) => typeof item === "string" && item.trim() !== "" && item.length <= maxLength)
  );
}

function issue(code: StoreLayoutIssueCode, path: string, message: string, instanceId?: string): StoreLayoutIssue {
  return instanceId === undefined ? { code, path, message } : { code, path, message, instanceId };
}

// ---------------------------------------------------------------------------------------------
// 几何
// ---------------------------------------------------------------------------------------------

/**
 * 旋转后的占地格数：90/270 时非方形 footprint 的 cellsX/cellsY 互换；0/180 不变。
 * 方形 footprint 旋转后占格不变。gridX/gridY 始终指旋转后外接矩形的左下角。
 */
export function getModuleFootprintCells(footprint: StoreFootprint, rotation: StoreModuleRotation): StoreFootprint {
  if (rotation === 90 || rotation === 270) {
    return { cellsX: footprint.cellsY, cellsY: footprint.cellsX };
  }
  return { cellsX: footprint.cellsX, cellsY: footprint.cellsY };
}

/**
 * 模块旋转后的矩形（px）。
 * - 不传 definition（或 spaceId=shop_floor）：沿用 011A 语义 = `gridX*16, gridY*16`（室内世界坐标）。
 * - 传 definition 且 spaceId=shop_frontage：前坪 origin + grid*16。
 * - 传 definition 且 spaceId=shop_facade：槽位固定 rect（由 slotId 解析）；槽位缺失时退回 grid 计算。
 */
export function getStoreModuleRect(
  entry: StoreModuleCatalogEntry,
  instance: Pick<StoreModuleInstance, "gridX" | "gridY" | "rotation"> & Partial<Pick<StoreModuleInstance, "spaceId" | "slotId">>,
  definition?: StoreLayoutDefinition,
): StoreRect {
  const cells = getModuleFootprintCells(entry.footprint, instance.rotation);
  if (definition !== undefined && instance.spaceId === "shop_facade") {
    const slot = definition.exterior.facadeSlots.find((candidate) => candidate.id === instance.slotId);
    if (slot !== undefined) return { ...slot.rect };
  }
  let originX = instance.gridX * GRID;
  let originY = instance.gridY * GRID;
  if (definition !== undefined && instance.spaceId === "shop_frontage") {
    originX += definition.exterior.frontage.x;
    originY += definition.exterior.frontage.y;
  }
  return {
    x: originX,
    y: originY,
    width: cells.cellsX * GRID,
    height: cells.cellsY * GRID,
  };
}

/** 世界坐标矩形（所有空间统一入口；等价于 getStoreModuleRect(entry, instance, definition)）。 */
export function getStoreModuleWorldRect(
  entry: StoreModuleCatalogEntry,
  instance: Pick<StoreModuleInstance, "gridX" | "gridY" | "rotation"> & Partial<Pick<StoreModuleInstance, "spaceId" | "slotId">>,
  definition: StoreLayoutDefinition,
): StoreRect {
  return getStoreModuleRect(entry, instance, definition);
}

/**
 * 模块交互点的世界坐标（011C 可达性/011B 预览用）。
 * 交互点先相对 rotation=0 的占地左下角定义，再绕占地中心顺时针旋转；90/270 时外接矩形互换。
 * 例：shelf_snacks（13×4 格，交互点 (104,-26)）在 gridX=9, gridY=26 → 世界 (248, 390)。
 * 传入 definition 时，shop_frontage 的基准 origin 加上前坪原点（店外装饰目前无交互点，返回 null）。
 */
export function getStoreModuleInteractionPoint(
  entry: StoreModuleCatalogEntry,
  instance: Pick<StoreModuleInstance, "gridX" | "gridY" | "rotation"> & Partial<Pick<StoreModuleInstance, "spaceId">>,
  definition?: StoreLayoutDefinition,
): StoreInteractionPoint | null {
  const local = entry.interactionPoint;
  if (local === null) return null;
  const baseW = entry.footprint.cellsX * GRID;
  const baseH = entry.footprint.cellsY * GRID;
  const dx = local.x - baseW / 2;
  const dy = local.y - baseH / 2;
  let rx = dx;
  let ry = dy;
  if (instance.rotation === 90) {
    rx = dy;
    ry = -dx;
  } else if (instance.rotation === 180) {
    rx = -dx;
    ry = -dy;
  } else if (instance.rotation === 270) {
    rx = -dy;
    ry = dx;
  }
  const rotated = getModuleFootprintCells(entry.footprint, instance.rotation);
  let originX = instance.gridX * GRID;
  let originY = instance.gridY * GRID;
  if (definition !== undefined && instance.spaceId === "shop_frontage") {
    originX += definition.exterior.frontage.x;
    originY += definition.exterior.frontage.y;
  }
  return {
    x: originX + (rotated.cellsX * GRID) / 2 + rx,
    y: originY + (rotated.cellsY * GRID) / 2 + ry,
    radius: local.radius,
  };
}

/** 矩形严格相交（边贴边不算重叠；与 WorldNavigation 的 touching-is-legal 约定一致）。 */
export function storeRectsOverlap(a: StoreRect, b: StoreRect): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

export function findStoreModuleCatalogEntry(
  definition: StoreLayoutDefinition,
  catalogId: string,
): StoreModuleCatalogEntry | undefined {
  return definition.modules.find((entry) => entry.id === catalogId);
}

export function findStoreFacadeSlotDefinition(
  definition: StoreLayoutDefinition,
  slotId: string,
): StoreFacadeSlotDefinition | undefined {
  return definition.exterior.facadeSlots.find((slot) => slot.id === slotId);
}

/** 前坪模块的规范世界矩形（来自前坪 origin + grid）；不做校验。 */
export function getFrontageModuleWorldRect(
  definition: StoreLayoutDefinition,
  entry: StoreModuleCatalogEntry,
  instance: Pick<StoreModuleInstance, "gridX" | "gridY" | "rotation">,
): StoreRect {
  const cells = getModuleFootprintCells(entry.footprint, instance.rotation);
  return {
    x: definition.exterior.frontage.x + instance.gridX * GRID,
    y: definition.exterior.frontage.y + instance.gridY * GRID,
    width: cells.cellsX * GRID,
    height: cells.cellsY * GRID,
  };
}

/** 点击/落点查询：返回覆盖指定世界点的模块实例（室内 + 店外，按实例 id 排序，确定性）。 */
export function findStoreModulesAtWorldPoint(
  definition: StoreLayoutDefinition,
  snapshot: StoreLayoutSnapshot,
  worldX: number,
  worldY: number,
): StoreModuleInstance[] {
  return snapshot.instances
    .filter((instance) => {
      const entry = findStoreModuleCatalogEntry(definition, instance.catalogId);
      if (entry === undefined) return false;
      const rect = getStoreModuleRect(entry, instance, definition);
      return worldX >= rect.x && worldX < rect.x + rect.width && worldY >= rect.y && worldY < rect.y + rect.height;
    })
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

// ---------------------------------------------------------------------------------------------
// 快照规范化
// ---------------------------------------------------------------------------------------------

/** 深拷贝一个已校验快照（字段顺序固定；不排序）。 */
export function cloneStoreLayoutSnapshot(snapshot: StoreLayoutSnapshot): StoreLayoutSnapshot {
  return {
    schemaVersion: snapshot.schemaVersion,
    ...(snapshot.roomProfile === undefined ? {} : { roomProfile: snapshot.roomProfile }),
    unlockedRegions: [...snapshot.unlockedRegions],
    instances: snapshot.instances.map((instance) => ({
      id: instance.id,
      catalogId: instance.catalogId,
      kind: instance.kind,
      area: instance.area,
      spaceId: instance.spaceId,
      slotId: instance.slotId,
      gridX: instance.gridX,
      gridY: instance.gridY,
      rotation: instance.rotation,
      level: instance.level,
    })),
  };
}

/** 规范化：字段顺序固定 + 按 id UTF-16 码元升序排序（不使用 localeCompare，跨平台确定）。 */
export function canonicalizeStoreLayoutSnapshot(snapshot: StoreLayoutSnapshot): StoreLayoutSnapshot {
  return {
    schemaVersion: snapshot.schemaVersion,
    ...(snapshot.roomProfile === undefined ? {} : { roomProfile: snapshot.roomProfile }),
    unlockedRegions: Array.from(new Set(snapshot.unlockedRegions)).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)),
    instances: snapshot.instances
      .map((instance) => ({
        id: instance.id,
        catalogId: instance.catalogId,
        kind: instance.kind,
        area: instance.area,
        spaceId: instance.spaceId,
        slotId: instance.slotId,
        gridX: instance.gridX,
        gridY: instance.gridY,
        rotation: instance.rotation,
        level: instance.level,
      }))
      .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)),
  };
}

export function storeLayoutSnapshotsEqual(a: StoreLayoutSnapshot, b: StoreLayoutSnapshot): boolean {
  return JSON.stringify(canonicalizeStoreLayoutSnapshot(a)) === JSON.stringify(canonicalizeStoreLayoutSnapshot(b));
}

export function nextStoreModuleRotation(rotation: StoreModuleRotation): StoreModuleRotation {
  return ((rotation + 90) % 360) as StoreModuleRotation;
}

/**
 * v2 → v1 快照投影（仅 interior 实例，剥离 area/spaceId/slotId）：只用于构造 v4 时代迁移的
 * 默认 layout 参数，以及 v4→v5 迁移测试。不用于读档（v5 只接受 v2）。
 */
export function toStoreLayoutSnapshotV1(snapshot: StoreLayoutSnapshot): StoreLayoutSnapshotV1 {
  return {
    schemaVersion: STORE_LAYOUT_SCHEMA_VERSION_V1,
    instances: snapshot.instances
      .filter((instance) => instance.area === "interior")
      .map((instance) => ({
        id: instance.id,
        catalogId: instance.catalogId,
        kind: instance.kind,
        gridX: instance.gridX,
        gridY: instance.gridY,
        rotation: instance.rotation,
        level: instance.level,
      }))
      .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)),
  };
}

/** 默认 exterior 实例（定义里 defaultLayout 的 exterior 部分；用于回退与迁移）。 */
export function getDefaultExteriorInstances(definition: StoreLayoutDefinition): readonly StoreModuleInstance[] {
  return definition.defaultLayout.instances.filter((instance) => instance.area === "exterior");
}

/** 默认 interior 实例。 */
export function getDefaultInteriorInstances(definition: StoreLayoutDefinition): readonly StoreModuleInstance[] {
  return definition.defaultLayout.instances.filter((instance) => instance.area === "interior");
}

// ---------------------------------------------------------------------------------------------
// 单实例字段校验（快照校验、放置校验、草稿 op 共用）
// ---------------------------------------------------------------------------------------------

interface Candidate {
  readonly index: number;
  readonly path: string;
  readonly entry: StoreModuleCatalogEntry;
  readonly instance: StoreModuleInstance;
}

function readInstance(
  raw: unknown,
  definition: StoreLayoutDefinition,
  path: string,
  issues: StoreLayoutIssue[],
  index: number,
): Candidate | null {
  if (!isRecord(raw)) {
    issues.push(issue("LAYOUT_INVALID_INSTANCE", path, "模块实例必须是 JSON 对象。"));
    return null;
  }
  const rawId = typeof raw.id === "string" ? raw.id : null;
  const issueId = rawId === null || rawId.trim() === "" ? undefined : rawId;
  for (const key of Object.keys(raw)) {
    if (!INSTANCE_FIELD_SET.has(key)) {
      issues.push(issue("LAYOUT_UNKNOWN_FIELD", `${path}.${key}`, `模块实例不允许未知字段 "${key}"；拒绝静默丢弃。`, issueId));
    }
  }
  for (const key of STORE_MODULE_INSTANCE_FIELDS) {
    if (!hasOwn(raw, key)) {
      issues.push(issue("LAYOUT_MISSING_FIELD", `${path}.${key}`, `模块实例缺少必填字段 "${key}"。`, issueId));
    }
  }
  if (rawId === null || rawId.trim() === "" || rawId !== rawId.trim() || rawId.length > MODULE_ID_MAX_LENGTH) {
    issues.push(issue("LAYOUT_INVALID_ID", `${path}.id`, `id 必须是 1..${MODULE_ID_MAX_LENGTH} 个字符、无首尾空白的非空字符串。`));
  }
  const catalogId = typeof raw.catalogId === "string" && raw.catalogId.trim() !== "" ? raw.catalogId : null;
  if (catalogId === null) {
    issues.push(issue("LAYOUT_UNKNOWN_CATALOG_ID", `${path}.catalogId`, "catalogId 必须是非空字符串并引用目录中的模块。", issueId));
  }
  const kind = isStoreModuleKind(raw.kind) ? raw.kind : null;
  if (kind === null) {
    issues.push(issue("LAYOUT_KIND_MISMATCH", `${path}.kind`, `kind 必须是 ${STORE_MODULE_KINDS.join(" / ")}。`, issueId));
  }
  const area = isStoreModuleArea(raw.area) ? raw.area : null;
  if (area === null) {
    issues.push(issue("LAYOUT_INVALID_SPACE", `${path}.area`, `area 必须是 ${STORE_MODULE_AREAS.join(" / ")}。`, issueId));
  }
  const spaceId = isStoreModuleSpaceId(raw.spaceId) ? raw.spaceId : null;
  if (spaceId === null) {
    issues.push(issue("LAYOUT_INVALID_SPACE", `${path}.spaceId`, `spaceId 必须是 ${STORE_MODULE_SPACE_IDS.join(" / ")}。`, issueId));
  }
  const rawSlotId = raw.slotId;
  let slotId: string | null = null;
  if (rawSlotId !== null && rawSlotId !== undefined) {
    if (typeof rawSlotId === "string" && rawSlotId.trim() !== "") slotId = rawSlotId;
    else issues.push(issue("LAYOUT_FACADE_SLOT_MISMATCH", `${path}.slotId`, "slotId 必须是 facade 槽位 id 或 null。", issueId));
  }
  const gridX = isNonNegativeInt(raw.gridX) ? raw.gridX : null;
  if (gridX === null) {
    issues.push(issue("LAYOUT_INVALID_GRID_COORDINATE", `${path}.gridX`, `gridX 必须是非负安全整数（${GRID}px 网格，禁止浮点）。`, issueId));
  }
  const gridY = isNonNegativeInt(raw.gridY) ? raw.gridY : null;
  if (gridY === null) {
    issues.push(issue("LAYOUT_INVALID_GRID_COORDINATE", `${path}.gridY`, `gridY 必须是非负安全整数（${GRID}px 网格，禁止浮点）。`, issueId));
  }
  const rotation = isStoreModuleRotation(raw.rotation) ? raw.rotation : null;
  if (rotation === null) {
    issues.push(issue("LAYOUT_INVALID_ROTATION", `${path}.rotation`, `rotation 必须是 ${STORE_MODULE_ROTATIONS.join(" / ")} 之一。`, issueId));
  }
  const level = isPositiveInt(raw.level) ? raw.level : null;
  if (level === null) {
    issues.push(issue("LAYOUT_INVALID_LEVEL", `${path}.level`, "level 必须是从 1 开始的正安全整数。", issueId));
  }
  if (catalogId === null || kind === null || area === null || spaceId === null || gridX === null || gridY === null || rotation === null || level === null) {
    return null;
  }
  if (getStoreModuleAreaForSpace(spaceId) !== area) {
    issues.push(issue("LAYOUT_SPACE_CATALOG_MISMATCH", `${path}.area`, `area "${area}" 与 spaceId "${spaceId}" 不匹配（shop_floor ↔ interior；shop_facade/shop_frontage ↔ exterior）。`, issueId));
    return null;
  }
  const entry = findStoreModuleCatalogEntry(definition, catalogId);
  if (entry === undefined) {
    issues.push(issue("LAYOUT_UNKNOWN_CATALOG_ID", `${path}.catalogId`, `catalogId "${catalogId}" 不在 default-store-layout.json 的模块目录中。`, issueId));
    return null;
  }
  if (entry.kind !== kind) {
    issues.push(issue("LAYOUT_KIND_MISMATCH", `${path}.kind`, `kind "${kind}" 与目录 ${entry.id} 的类型 "${entry.kind}" 不一致。`, issueId));
    return null;
  }
  if (entry.area !== area || entry.spaceId !== spaceId) {
    issues.push(issue(
      "LAYOUT_SPACE_CATALOG_MISMATCH",
      `${path}.catalogId`,
      `目录 ${entry.id} 属于 ${entry.spaceId}/${entry.area}，不能用于 ${spaceId}/${area}；室内外模块不可混放。`,
      issueId,
    ));
    return null;
  }
  if (spaceId === "shop_facade") {
    if (slotId === null) {
      issues.push(issue("LAYOUT_FACADE_SLOT_MISMATCH", `${path}.slotId`, "shop_facade 实例必须带 slotId。", issueId));
      return null;
    }
    const slot = findStoreFacadeSlotDefinition(definition, slotId);
    if (slot === undefined) {
      issues.push(issue("LAYOUT_UNKNOWN_FACADE_SLOT", `${path}.slotId`, `未知的 facade 槽位 "${slotId}"。`, issueId));
      return null;
    }
    if (!slot.allowedCatalogIds.includes(catalogId)) {
      issues.push(issue("LAYOUT_FACADE_CATALOG_NOT_ALLOWED", `${path}.catalogId`, `目录 ${entry.id} 不在槽位 ${slotId} 的候选列表（${slot.allowedCatalogIds.join(" / ")}）中。`, issueId));
      return null;
    }
    if (!entry.slotIds.includes(slotId)) {
      issues.push(issue("LAYOUT_FACADE_SLOT_MISMATCH", `${path}.slotId`, `目录 ${entry.id} 只能用于槽位 ${entry.slotIds.join(" / ")}，不能用于 ${slotId}。`, issueId));
      return null;
    }
    if (gridX !== slot.gridX || gridY !== slot.gridY) {
      issues.push(issue("LAYOUT_FACADE_SLOT_MISMATCH", `${path}.gridX`, `facade 槽位 ${slotId} 的锚点是 (${slot.gridX}, ${slot.gridY})；实例不可自由移动。`, issueId));
      return null;
    }
    if (rotation !== 0) {
      issues.push(issue("LAYOUT_FACADE_SLOT_IMMOVABLE", `${path}.rotation`, `facade 槽位 ${slotId} 不可旋转（rotation 必须为 0）。`, issueId));
      return null;
    }
  } else {
    if (slotId !== null) {
      issues.push(issue("LAYOUT_FACADE_SLOT_MISMATCH", `${path}.slotId`, `只有 shop_facade 实例允许 slotId；${spaceId} 实例的 slotId 必须为 null。`, issueId));
      return null;
    }
    if (rotation !== 0 && !entry.rotatable) {
      issues.push(issue("LAYOUT_NOT_ROTATABLE", `${path}.rotation`, `目录模块 ${entry.id} 不可旋转（仅允许 rotation=0）。`, issueId));
      return null;
    }
  }
  if (rawId === null || rawId.trim() === "" || rawId !== rawId.trim() || rawId.length > MODULE_ID_MAX_LENGTH) {
    return null;
  }
  return {
    index,
    path,
    entry,
    instance: { id: rawId, catalogId, kind, area, spaceId, slotId, gridX, gridY, rotation, level },
  };
}

function appendInteriorGeometry(
  candidate: Candidate,
  definition: StoreLayoutDefinition,
  issues: StoreLayoutIssue[],
  others: readonly StoreModuleInstance[],
  unlockedRegions: readonly string[] = [],
): void {
  const { instance, entry, path } = candidate;
  const rect = getStoreModuleRect(entry, instance, definition);
  const grid = definition.interiorPlacementGrid;
  if (grid !== undefined) {
    if ((rect.x - grid.origin.x) % grid.cellSize !== 0 || (rect.y - grid.origin.y) % grid.cellSize !== 0
      || rect.width % grid.cellSize !== 0 || rect.height % grid.cellSize !== 0) {
      issues.push(issue("LAYOUT_INVALID_GRID_COORDINATE", path,
        `模块 ${instance.id} 必须对齐 ${grid.cellSize}px 室内基础格，且占地为完整格。`, instance.id));
    }
    if (rect.x < grid.origin.x || rect.y < grid.origin.y
      || rect.x + rect.width > grid.origin.x + grid.cols * grid.cellSize
      || rect.y + rect.height > grid.origin.y + grid.maxRows * grid.cellSize) {
      issues.push(issue("LAYOUT_OUT_OF_BOUNDS", path, `模块 ${instance.id} 超出室内放置格范围。`, instance.id));
    }
  }
  if (
    rect.x < 0 ||
    rect.y < 0 ||
    rect.x + rect.width > definition.world.width ||
    rect.y + rect.height > definition.world.height
  ) {
    issues.push(issue(
      "LAYOUT_OUT_OF_BOUNDS",
      path,
      `模块 ${instance.id} 占地 (x=${rect.x}, y=${rect.y}, ${rect.width}×${rect.height}) 超出室内世界 ${definition.world.width}×${definition.world.height}；gridX=${instance.gridX}, gridY=${instance.gridY}。`,
      instance.id,
    ));
  }
  for (const fixed of definition.fixedRegions) {
    if (storeRectsOverlap(rect, fixed.rect)) {
      issues.push(issue(
        "LAYOUT_OVERLAPS_FIXED_REGION",
        path,
        `模块 ${instance.id} 与固定区域 ${fixed.id}（${fixed.displayName}）重叠；固定设施不可移动或占用。`,
        instance.id,
      ));
      break;
    }
  }
  const unlocked = new Set(unlockedRegions);
  for (const extension of definition.extensions) {
    if (unlocked.has(extension.id)) continue;
    if (storeRectsOverlap(rect, extension.rect)) {
      issues.push(issue(
        "LAYOUT_AREA_LOCKED",
        path,
        `模块 ${instance.id} 位于未解锁扩建区「${extension.displayName}」；确认解锁（¥${(extension.costCents / 100).toFixed(2)}）后才可摆放。`,
        instance.id,
      ));
      break;
    }
  }
  for (const other of others) {
    if (other.id === instance.id) continue;
    const otherEntry = findStoreModuleCatalogEntry(definition, other.catalogId);
    if (otherEntry === undefined) continue;
    if (storeRectsOverlap(rect, getStoreModuleRect(otherEntry, other, definition))) {
      issues.push(issue("LAYOUT_OVERLAPS_MODULE", path, `模块 ${instance.id} 与模块 ${other.id} 占地重叠。`, instance.id));
    }
  }
}

function appendFrontageGeometry(
  candidate: Candidate,
  definition: StoreLayoutDefinition,
  issues: StoreLayoutIssue[],
  others: readonly StoreModuleInstance[],
): void {
  const { instance, entry, path } = candidate;
  const exterior = definition.exterior;
  const rect = getFrontageModuleWorldRect(definition, entry, instance);
  const frontage = exterior.frontage;
  if (
    rect.x < frontage.x ||
    rect.y < frontage.y ||
    rect.x + rect.width > frontage.x + frontage.width ||
    rect.y + rect.height > frontage.y + frontage.height
  ) {
    issues.push(issue(
      "LAYOUT_FRONTAGE_OUT_OF_BOUNDS",
      path,
      `模块 ${instance.id} 占地 (x=${rect.x}, y=${rect.y}, ${rect.width}×${rect.height}) 超出前坪 x=${frontage.x}..${frontage.x + frontage.width}, y=${frontage.y}..${frontage.y + frontage.height}；gridX=${instance.gridX}, gridY=${instance.gridY}。`,
      instance.id,
    ));
  }
  if (storeRectsOverlap(rect, exterior.doorClearance)) {
    issues.push(issue(
      "LAYOUT_FRONTAGE_DOOR_CLEARANCE",
      path,
      `模块 ${instance.id} 侵入门前净空 x=${exterior.doorClearance.x}..${exterior.doorClearance.x + exterior.doorClearance.width}, y=${exterior.doorClearance.y}..${exterior.doorClearance.y + exterior.doorClearance.height}（96×128 整列，门锚点 ${exterior.doorApproach.x},${exterior.doorApproach.y}）；禁止堵门。`,
      instance.id,
    ));
  }
  for (const slot of exterior.facadeSlots) {
    if (storeRectsOverlap(rect, slot.rect)) {
      issues.push(issue(
        "LAYOUT_OVERLAPS_FACADE_SLOT",
        path,
        `模块 ${instance.id} 与 facade 槽位 ${slot.id}（${slot.displayName}，${slot.rect.x},${slot.rect.y},${slot.rect.width}×${slot.rect.height}）重叠。`,
        instance.id,
      ));
      break;
    }
  }
  for (const other of others) {
    if (other.id === instance.id) continue;
    const otherEntry = findStoreModuleCatalogEntry(definition, other.catalogId);
    if (otherEntry === undefined) continue;
    if (storeRectsOverlap(rect, getFrontageModuleWorldRect(definition, otherEntry, other))) {
      issues.push(issue("LAYOUT_OVERLAPS_MODULE", path, `模块 ${instance.id} 与模块 ${other.id} 在前坪重叠。`, instance.id));
    }
  }
}

// ---------------------------------------------------------------------------------------------
// 布局快照校验（strict v2：interior + exterior 都要合法；草稿提交前 / 读档规范化后）
// ---------------------------------------------------------------------------------------------

/**
 * 分区校验结果（TASK-012D 读档回退用）：
 * - envelopeIssues：根结构/实例字段/重复 id/未知 space 等整份布局级问题 → 整套默认布局回退；
 * - interiorIssues：室内 011A 规则问题 → 整套默认布局回退；
 * - exteriorIssues：店外问题（可含 LAYOUT_MISSING_EXTERIOR） → 只回退默认 exterior（interior 保留）。
 * strict `validateStoreLayoutSnapshot` 只是把三类问题合并后判断。
 */
export interface StoreLayoutPartitionValidation {
  readonly envelopeIssues: readonly StoreLayoutIssue[];
  readonly interiorIssues: readonly StoreLayoutIssue[];
  readonly exteriorIssues: readonly StoreLayoutIssue[];
  readonly interiorInstances: readonly StoreModuleInstance[];
  readonly exteriorInstances: readonly StoreModuleInstance[];
  /** v3 根字段里通过形状校验的已解锁扩建区（用于回退时保留权限）。 */
  readonly unlockedRegions: readonly string[];
  /** 原始 instances 里 spaceId 为 shop_facade/shop_frontage 的条数（即使解码失败也计入）。 */
  readonly exteriorRawCount: number;
}

/**
 * 按空间分区校验 v2 布局快照，但**不**做回退：返回三类 issues 与分区内的已解码实例。
 * 根/实例字段问题按该实例声明的 spaceId 归类：exterior 空间的问题归 exteriorIssues；
 * 其余（含未知 spaceId/缺字段）归 envelopeIssues。重复 id 归 envelopeIssues。
 */
export function validateStoreLayoutPartitions(
  raw: unknown,
  definition: StoreLayoutDefinition,
): StoreLayoutPartitionValidation {
  const envelopeIssues: StoreLayoutIssue[] = [];
  const interiorIssues: StoreLayoutIssue[] = [];
  const exteriorIssues: StoreLayoutIssue[] = [];
  const empty: StoreLayoutPartitionValidation = {
    envelopeIssues, interiorIssues, exteriorIssues, interiorInstances: [], exteriorInstances: [], unlockedRegions: [], exteriorRawCount: 0,
  };
  if (!isRecord(raw)) {
    envelopeIssues.push(issue("LAYOUT_INVALID_ROOT", "$", "布局快照必须是 JSON 对象。"));
    return empty;
  }
  for (const key of Object.keys(raw)) {
    if (!LAYOUT_SNAPSHOT_FIELDS.has(key)) {
      envelopeIssues.push(issue("LAYOUT_UNKNOWN_FIELD", `$.${key}`, `布局快照不允许未知字段 "${key}"；拒绝静默丢弃。`));
    }
  }
  if (!hasOwn(raw, "schemaVersion")) {
    envelopeIssues.push(issue("LAYOUT_MISSING_FIELD", "$.schemaVersion", "布局快照缺少 schemaVersion。"));
  } else if (definition.interiorPlacementGrid === undefined ? raw.schemaVersion !== STORE_LAYOUT_SCHEMA_VERSION : raw.schemaVersion !== STORE_LAYOUT_SCHEMA_VERSION_COARSE) {
    envelopeIssues.push(issue("LAYOUT_UNSUPPORTED_SCHEMA", "$.schemaVersion", `布局版本与室内 geometry profile 不匹配；got ${JSON.stringify(raw.schemaVersion)}。`));
  }
  if (definition.interiorPlacementGrid === undefined ? hasOwn(raw,"roomProfile") : raw.roomProfile !== definition.interiorPlacementGrid.profile) {
    envelopeIssues.push(issue("LAYOUT_UNSUPPORTED_SCHEMA", "$.roomProfile", "roomProfile 与室内 geometry 不匹配；不得将粗格坐标解释为旧布局。"));
  }
  if (!hasOwn(raw, "instances")) {
    envelopeIssues.push(issue("LAYOUT_MISSING_FIELD", "$.instances", "布局快照缺少 instances 数组。"));
    return empty;
  }
  if (!Array.isArray(raw.instances)) {
    envelopeIssues.push(issue("LAYOUT_INVALID_INSTANCES", "$.instances", "instances 必须是数组。"));
    return empty;
  }
  const unlockedRegions: string[] = [];
  if (!hasOwn(raw, "unlockedRegions")) {
    envelopeIssues.push(issue("LAYOUT_MISSING_FIELD", "$.unlockedRegions", "布局 v3 缺少 unlockedRegions 数组（新局为空；旧 v2 档请先走 v2→v3 迁移）。"));
  } else if (!Array.isArray(raw.unlockedRegions)) {
    envelopeIssues.push(issue("LAYOUT_INVALID_EXTENSIONS", "$.unlockedRegions", "unlockedRegions 必须是扩建区 id 字符串数组。"));
  } else {
    const seenRegions = new Set<string>();
    for (let index = 0; index < raw.unlockedRegions.length; index += 1) {
      const regionId = raw.unlockedRegions[index];
      const regionPath = `$.unlockedRegions[${index}]`;
      if (typeof regionId !== "string" || regionId.trim() === "" || regionId !== regionId.trim() || regionId.length > MODULE_ID_MAX_LENGTH) {
        envelopeIssues.push(issue("LAYOUT_INVALID_EXTENSIONS", regionPath, "unlockedRegions 的每一项必须是非空、无首尾空格的扩建区 id。"));
        continue;
      }
      if (seenRegions.has(regionId)) {
        envelopeIssues.push(issue("LAYOUT_INVALID_EXTENSIONS", regionPath, `扩建区 ${regionId} 在 unlockedRegions 中重复。`));
        continue;
      }
      if (!definition.extensions.some((extension) => extension.id === regionId)) {
        envelopeIssues.push(issue("LAYOUT_UNKNOWN_EXTENSION", regionPath, `未知扩建区 "${regionId}"；只允许 ${definition.extensions.map((item) => item.id).join(" / ")}。`));
        continue;
      }
      seenRegions.add(regionId);
      unlockedRegions.push(regionId);
    }
  }

  const rawInstances: readonly unknown[] = raw.instances;
  const seenIds = new Set<string>();
  for (let index = 0; index < rawInstances.length; index += 1) {
    const record = rawInstances[index];
    if (!isRecord(record) || typeof record.id !== "string" || record.id.trim() === "") continue;
    if (seenIds.has(record.id)) {
      envelopeIssues.push(issue("LAYOUT_DUPLICATE_ID", `$.instances[${index}].id`, `模块实例 id "${record.id}" 重复；id 必须唯一。`, record.id));
    } else {
      seenIds.add(record.id);
    }
  }

  const interior: Candidate[] = [];
  const frontage: Candidate[] = [];
  const facade: Candidate[] = [];
  let exteriorRawCount = 0;
  for (let index = 0; index < rawInstances.length; index += 1) {
    const rawInstance = rawInstances[index];
    const declaredExteriorSpace = isRecord(rawInstance)
      && (rawInstance.spaceId === "shop_facade" || rawInstance.spaceId === "shop_frontage");
    if (declaredExteriorSpace) exteriorRawCount += 1;
    const scratch: StoreLayoutIssue[] = [];
    const candidate = readInstance(rawInstance, definition, `$.instances[${index}]`, scratch, index);
    const bucket = declaredExteriorSpace ? exteriorIssues : envelopeIssues;
    bucket.push(...scratch);
    if (candidate === null) continue;
    if (candidate.instance.spaceId === "shop_floor") interior.push(candidate);
    else if (candidate.instance.spaceId === "shop_frontage") frontage.push(candidate);
    else facade.push(candidate);
  }

  for (const candidate of interior) {
    appendInteriorGeometry(candidate, definition, interiorIssues, interior.map((item) => item.instance), unlockedRegions);
  }
  for (const candidate of frontage) {
    appendFrontageGeometry(candidate, definition, exteriorIssues, frontage.map((item) => item.instance));
  }
  const seenFacadeSlots = new Set<string>();
  for (const candidate of facade) {
    const slotId = candidate.instance.slotId;
    if (slotId === null) continue;
    if (seenFacadeSlots.has(slotId)) {
      exteriorIssues.push(issue("LAYOUT_DUPLICATE_FACADE_SLOT", candidate.path, `facade 槽位 ${slotId} 只能有一个实例；发现重复（${candidate.instance.id}）。`, candidate.instance.id));
    } else {
      seenFacadeSlots.add(slotId);
    }
  }
  if (exteriorRawCount === 0) {
    exteriorIssues.push(issue("LAYOUT_MISSING_EXTERIOR", "$.instances", "布局快照没有任何 exterior 实例（shop_facade / shop_frontage）；首版至少保留一个外立面槽位或前坪模块（全空视为缺 exterior，读档回退默认 exterior）。"));
  }

  return {
    envelopeIssues,
    interiorIssues,
    exteriorIssues,
    interiorInstances: interior.map((candidate) => candidate.instance),
    exteriorInstances: [...facade, ...frontage].map((candidate) => candidate.instance),
    unlockedRegions,
    exteriorRawCount,
  };
}

/**
 * 严格校验 v2 布局快照（interior + exterior 实例同一数组；按 spaceId 分区校验）。
 * - interior：011A 规则（边界/固定区域/重叠/目录/旋转）。
 * - facade：目录须为对应槽位候选、slotId 匹配、anchor 格一致、rotation=0、同槽唯一。
 * - frontage：前坪内、不压门净空、不压 facade 槽位、互不重叠、可旋转占格互换。
 * - 至少存在 1 个 exterior 实例（全空 = LAYOUT_MISSING_EXTERIOR；读档回退默认 exterior，commit 拒绝）。
 * 通过时返回按 id 排序的规范化副本；任何问题 → ok=false。
 */
export function validateStoreLayoutSnapshot(
  raw: unknown,
  definition: StoreLayoutDefinition,
): StoreLayoutValidationResult {
  const partition = validateStoreLayoutPartitions(raw, definition);
  const issues: StoreLayoutIssue[] = [
    ...partition.envelopeIssues,
    ...partition.interiorIssues,
    ...partition.exteriorIssues,
  ];
  if (issues.length > 0) return { ok: false, snapshot: null, issues };
  const instances = [...partition.interiorInstances, ...partition.exteriorInstances];
  const unlockedRaw = isRecord(raw) ? raw.unlockedRegions : undefined;
  const snapshot = canonicalizeStoreLayoutSnapshot({
    schemaVersion: definition.interiorPlacementGrid === undefined ? STORE_LAYOUT_SCHEMA_VERSION : STORE_LAYOUT_SCHEMA_VERSION_COARSE,
    ...(definition.interiorPlacementGrid === undefined ? {} : {roomProfile: definition.interiorPlacementGrid.profile}),
    unlockedRegions: Array.isArray(unlockedRaw) ? (unlockedRaw as readonly string[]).slice() : [],
    instances,
  });
  return { ok: true, snapshot, issues: [] };
}

export type StoreLayoutV2MigrationResult =
  | { readonly ok: true; readonly snapshot: StoreLayoutSnapshot }
  | { readonly ok: false; readonly issues: readonly StoreLayoutIssue[] };

/**
 * 旧 layout v2（无 unlockedRegions）→ v3：旧档原有可摆权不缩水，
 * 无条件授予全部 legacyGranted 扩建区（TASK-025 `north_bay`），不收费、不修改入参。
 * 若旧 v2 自身非法则返回问题让调用方走既有分区回退（绝不静默覆盖）。
 */
export function migrateStoreLayoutSnapshotV2ToV3(
  raw: unknown,
  definition: StoreLayoutDefinition,
): StoreLayoutV2MigrationResult {
  if (!isRecord(raw)) return { ok: false, issues: [issue("LAYOUT_INVALID_ROOT", "$", "布局快照必须是 JSON 对象。")] };
  if (raw.schemaVersion !== STORE_LAYOUT_SCHEMA_VERSION_V2) {
    return { ok: false, issues: [issue("LAYOUT_UNSUPPORTED_SCHEMA", "$.schemaVersion", `v2→v3 迁移只接受 schemaVersion ${STORE_LAYOUT_SCHEMA_VERSION_V2}；got ${JSON.stringify(raw.schemaVersion)}。`)] };
  }
  const issues: StoreLayoutIssue[] = [];
  for (const key of Object.keys(raw)) {
    if (!LAYOUT_SNAPSHOT_V2_FIELDS.has(key)) {
      issues.push(issue("LAYOUT_UNKNOWN_FIELD", `$.${key}`, `布局 v2 快照不允许未知字段 "${key}"；拒绝静默丢弃。`));
    }
  }
  if (hasOwn(raw, "unlockedRegions")) {
    issues.push(issue("LAYOUT_UNKNOWN_FIELD", "$.unlockedRegions", "v2 快照不应包含 unlockedRegions；已拒绝混用新旧版本。"));
  }
  if (!hasOwn(raw, "instances") || !Array.isArray(raw.instances)) {
    issues.push(hasOwn(raw, "instances")
      ? issue("LAYOUT_INVALID_INSTANCES", "$.instances", "instances 必须是数组。")
      : issue("LAYOUT_MISSING_FIELD", "$.instances", "布局快照缺少 instances 数组。"));
  }
  if (issues.length > 0) return { ok: false, issues };
  const legacyUnlocked = definition.extensions.filter((extension) => extension.legacyGranted).map((extension) => extension.id);
  const result = validateStoreLayoutSnapshot({
    schemaVersion: STORE_LAYOUT_SCHEMA_VERSION,
    instances: raw.instances,
    unlockedRegions: legacyUnlocked,
  }, definition);
  if (!result.ok) return { ok: false, issues: result.issues };
  return { ok: true, snapshot: result.snapshot };
}

/**
 * v2 分区回退用：转成 v3 形状做分区校验，原始根字段问题单独返回。
 * 调用方必须保留原来的分区回退策略（exterior 只回退 exterior）。
 */
export function toStoreLayoutV3CandidateForPartition(
  raw: unknown,
  definition: StoreLayoutDefinition,
): { readonly candidate: unknown; readonly rootIssues: readonly StoreLayoutIssue[] } {
  const rootIssues: StoreLayoutIssue[] = [];
  if (!isRecord(raw)) return { candidate: raw, rootIssues };
  if (raw.schemaVersion !== STORE_LAYOUT_SCHEMA_VERSION_V2) {
    rootIssues.push(issue("LAYOUT_UNSUPPORTED_SCHEMA", "$.schemaVersion", `布局快照 schemaVersion 必须是 ${STORE_LAYOUT_SCHEMA_VERSION}；got ${JSON.stringify(raw.schemaVersion)}。`));
    return { candidate: raw, rootIssues };
  }
  for (const key of Object.keys(raw)) {
    if (!LAYOUT_SNAPSHOT_V2_FIELDS.has(key)) {
      rootIssues.push(issue("LAYOUT_UNKNOWN_FIELD", `$.${key}`, `布局 v2 快照不允许未知字段 "${key}"。`));
    }
  }
  const legacyUnlocked = definition.extensions.filter((extension) => extension.legacyGranted).map((extension) => extension.id);
  const candidate: Record<string, unknown> = { ...raw, schemaVersion: STORE_LAYOUT_SCHEMA_VERSION, unlockedRegions: legacyUnlocked };
  return { candidate, rootIssues };
}

/**
 * 校验把一个模块放到（或移动到）当前布局的合法性（草稿操作 / 011B 拖动预览使用）。
 * `otherInstances` 是当前布局里除被移动/旋转实例以外的实例（可传全量；函数按空间过滤）；
 * `options.ignoreInstanceId` 可显式忽略某个 id。返回与这个候选相关的问题。
 */
export function validateStoreModulePlacement(
  instance: StoreModuleInstance,
  definition: StoreLayoutDefinition,
  otherInstances: readonly StoreModuleInstance[],
  options: StoreModulePlacementOptions = {},
): StoreLayoutIssue[] {
  const path = options.path ?? "$";
  const issues: StoreLayoutIssue[] = [];
  const candidate = readInstance(instance, definition, path, issues, 0);
  if (candidate === null) return issues;
  const others = otherInstances.filter(
    (other) => other.id !== candidate.instance.id && (options.ignoreInstanceId === undefined || other.id !== options.ignoreInstanceId),
  );
  if (candidate.instance.spaceId === "shop_floor") {
    appendInteriorGeometry(candidate, definition, issues, others.filter((other) => other.spaceId === "shop_floor"), options.unlockedRegions ?? []);
  } else if (candidate.instance.spaceId === "shop_frontage") {
    appendFrontageGeometry(candidate, definition, issues, others.filter((other) => other.spaceId === "shop_frontage"));
  } else {
    for (const other of others) {
      if (other.spaceId === "shop_facade" && other.slotId === candidate.instance.slotId) {
        issues.push(issue("LAYOUT_DUPLICATE_FACADE_SLOT", path, `facade 槽位 ${String(candidate.instance.slotId)} 已被 ${other.id} 占用；请用 setFacadeSlot 替换。`, candidate.instance.id));
        break;
      }
    }
  }
  return issues;
}

// ---------------------------------------------------------------------------------------------
// default-store-layout.json（schemaVersion 2）资源校验
// ---------------------------------------------------------------------------------------------

function readRect(
  raw: unknown,
  path: string,
  issues: StoreLayoutIssue[],
  code: StoreLayoutIssueCode,
): StoreRect | null {
  if (!isRecord(raw)) {
    issues.push(issue(code, path, "rect 必须是对象 { x, y, width, height }。"));
    return null;
  }
  let ok = true;
  for (const key of Object.keys(raw)) {
    if (!RECT_FIELDS.has(key)) {
      issues.push(issue("LAYOUT_UNKNOWN_FIELD", `${path}.${key}`, `rect 不允许未知字段 "${key}"。`));
    }
  }
  for (const key of RECT_FIELDS) {
    if (!hasOwn(raw, key)) {
      issues.push(issue("LAYOUT_MISSING_FIELD", `${path}.${key}`, `rect 缺少字段 "${key}"。`));
      ok = false;
    }
  }
  if (!ok || !isInt(raw.x) || !isInt(raw.y) || !isPositiveInt(raw.width) || !isPositiveInt(raw.height)) {
    if (ok) issues.push(issue(code, path, "rect 的 x/y 必须是整数，width/height 必须是正整数。"));
    return null;
  }
  return { x: raw.x, y: raw.y, width: raw.width, height: raw.height };
}

function readPoint(raw: unknown, path: string, issues: StoreLayoutIssue[], code: StoreLayoutIssueCode): { x: number; y: number } | null {
  if (!isRecord(raw)) {
    issues.push(issue(code, path, "坐标必须是对象 { x, y }。"));
    return null;
  }
  for (const key of Object.keys(raw)) {
    if (!POINT_FIELDS.has(key)) issues.push(issue("LAYOUT_UNKNOWN_FIELD", `${path}.${key}`, `坐标不允许未知字段 "${key}"。`));
  }
  if (!isInt(raw.x) || !isInt(raw.y)) {
    issues.push(issue(code, path, "坐标需要整数 x/y。"));
    return null;
  }
  return { x: raw.x, y: raw.y };
}

function readInteractionPoint(
  raw: unknown,
  path: string,
  issues: StoreLayoutIssue[],
  code: StoreLayoutIssueCode,
): StoreInteractionPoint | null {
  if (!isRecord(raw)) {
    issues.push(issue(code, path, "interactionPoint 必须是对象。"));
    return null;
  }
  for (const key of Object.keys(raw)) {
    if (!INTERACTION_POINT_FIELDS.has(key)) {
      issues.push(issue("LAYOUT_UNKNOWN_FIELD", `${path}.${key}`, `interactionPoint 不允许未知字段 "${key}"。`));
    }
  }
  if (!isInt(raw.x) || !isInt(raw.y) || !isPositiveInt(raw.radius)) {
    issues.push(issue(code, path, "interactionPoint 需要整数 x/y 与正安全整数 radius。"));
    return null;
  }
  return { x: raw.x, y: raw.y, radius: raw.radius };
}

function readFootprint(raw: unknown, path: string, issues: StoreLayoutIssue[]): StoreFootprint | null {
  if (!isRecord(raw)) {
    issues.push(issue("LAYOUT_DEFINITION_INVALID_FOOTPRINT", path, "footprint 必须是对象 { cellsX, cellsY }。"));
    return null;
  }
  for (const key of Object.keys(raw)) {
    if (!FOOTPRINT_FIELDS.has(key)) {
      issues.push(issue("LAYOUT_UNKNOWN_FIELD", `${path}.${key}`, `footprint 不允许未知字段 "${key}"。`));
    }
  }
  if (!isPositiveInt(raw.cellsX) || !isPositiveInt(raw.cellsY)) {
    issues.push(issue("LAYOUT_DEFINITION_INVALID_FOOTPRINT", path, "footprint.cellsX / cellsY 必须是正安全整数（网格格数）。"));
    return null;
  }
  return { cellsX: raw.cellsX, cellsY: raw.cellsY };
}

function readEffect(raw: unknown, path: string, issues: StoreLayoutIssue[]): StoreDecorationEffect | null {
  if (!isRecord(raw)) {
    issues.push(issue("LAYOUT_DEFINITION_INVALID_EFFECT", path, "装饰增益必须是对象。"));
    return null;
  }
  for (const key of Object.keys(raw)) {
    if (!EFFECT_FIELDS.has(key)) {
      issues.push(issue("LAYOUT_UNKNOWN_FIELD", `${path}.${key}`, `装饰增益不允许未知字段 "${key}"。`));
    }
  }
  let ok = true;
  for (const key of EFFECT_FIELDS) {
    if (!hasOwn(raw, key)) {
      issues.push(issue("LAYOUT_MISSING_FIELD", `${path}.${key}`, `装饰增益缺少字段 "${key}"。`));
      ok = false;
    }
  }
  const kind = raw.kind;
  const targetTags = raw.targetTags;
  const radiusCells = raw.radiusCells;
  const valueBps = raw.valueBps;
  const capBps = raw.capBps;
  if (
    !ok ||
    typeof kind !== "string" ||
    !(STORE_DECORATION_EFFECT_KINDS as readonly string[]).includes(kind) ||
    !isStringArray(targetTags, 0) ||
    !isPositiveInt(radiusCells) ||
    radiusCells > 64 ||
    !isPositiveInt(valueBps) ||
    !isPositiveInt(capBps) ||
    capBps < valueBps
  ) {
    if (ok) {
      issues.push(issue(
        "LAYOUT_DEFINITION_INVALID_EFFECT",
        path,
        `装饰增益需要合法 kind（${STORE_DECORATION_EFFECT_KINDS.join(" / ")}）、targetTags 字符串数组、1..64 的 radiusCells、正 valueBps 且 capBps >= valueBps。`,
      ));
    }
    return null;
  }
  return {
    kind: kind as StoreDecorationEffect["kind"],
    targetTags: [...targetTags],
    radiusCells,
    valueBps,
    capBps,
  };
}

function isWorldSize(raw: unknown, requireMultipleOfGrid: boolean): { width: number; height: number } | null {
  if (!isRecord(raw)) return null;
  if (Object.keys(raw).some((key) => !WORLD_FIELDS.has(key))) return null;
  if (!isPositiveInt(raw.width) || !isPositiveInt(raw.height)) return null;
  if (requireMultipleOfGrid && (raw.width % GRID !== 0 || raw.height % GRID !== 0)) return null;
  return { width: raw.width, height: raw.height };
}

/**
 * 校验并规范化 `exterior` 块。issues 为空时返回可用的 StoreExteriorDefinition。
 * 允许 facade 槽位互相重叠（雨棚/门灯/橱窗是分层美术；槽位固定不与前坪模块重叠校验分开）。
 */
function validateExteriorBlock(
  raw: unknown,
  issues: StoreLayoutIssue[],
): StoreExteriorDefinition | null {
  const before = issues.length;
  if (!isRecord(raw)) {
    issues.push(issue("LAYOUT_DEFINITION_INVALID_EXTERIOR", "$.exterior", "exterior 必须是对象（店外世界/外立面/前坪/门净空/槽位）。"));
    return null;
  }
  for (const key of Object.keys(raw)) {
    if (!EXTERIOR_FIELDS.has(key)) {
      issues.push(issue("LAYOUT_UNKNOWN_FIELD", `$.exterior.${key}`, `exterior 不允许未知字段 "${key}"。`));
    }
  }
  for (const key of EXTERIOR_FIELDS) {
    if (!hasOwn(raw, key)) {
      issues.push(issue("LAYOUT_MISSING_FIELD", `$.exterior.${key}`, `exterior 缺少必填字段 "${key}"。`));
    }
  }
  const world = isWorldSize(raw.world, true);
  if (world === null) {
    issues.push(issue("LAYOUT_DEFINITION_INVALID_EXTERIOR", "$.exterior.world", `exterior.world 必须是 ${GRID} 的正整数倍 { width, height }（2048×1536）。`));
  }
  const storefront = readRect(raw.storefront, "$.exterior.storefront", issues, "LAYOUT_DEFINITION_INVALID_EXTERIOR");
  const frontage = readRect(raw.frontage, "$.exterior.frontage", issues, "LAYOUT_DEFINITION_INVALID_EXTERIOR");
  const doorClearance = readRect(raw.doorClearance, "$.exterior.doorClearance", issues, "LAYOUT_DEFINITION_INVALID_EXTERIOR");
  const doorApproach = readPoint(raw.doorApproach, "$.exterior.doorApproach", issues, "LAYOUT_DEFINITION_INVALID_EXTERIOR");

  if (storefront !== null && world !== null) {
    if (storefront.width % GRID !== 0 || storefront.height % GRID !== 0) {
      issues.push(issue("LAYOUT_DEFINITION_INVALID_EXTERIOR", "$.exterior.storefront", `storefront 的宽高必须为 ${GRID} 的整数倍（320×192）。`));
    }
    if (storefront.x < 0 || storefront.y < 0 || storefront.x + storefront.width > world.width || storefront.y + storefront.height > world.height) {
      issues.push(issue("LAYOUT_DEFINITION_INVALID_EXTERIOR", "$.exterior.storefront", `storefront 超出 exterior.world ${world.width}×${world.height}。`));
    }
  }
  if (frontage !== null && world !== null) {
    if (frontage.width % GRID !== 0 || frontage.height % GRID !== 0) {
      issues.push(issue("LAYOUT_DEFINITION_INVALID_EXTERIOR", "$.exterior.frontage", `frontage 的宽高必须为 ${GRID} 的整数倍（384×128 = 24×8 格）。`));
    }
    if (frontage.x < 0 || frontage.y < 0 || frontage.x + frontage.width > world.width || frontage.y + frontage.height > world.height) {
      issues.push(issue("LAYOUT_DEFINITION_INVALID_EXTERIOR", "$.exterior.frontage", `frontage 超出 exterior.world ${world.width}×${world.height}。`));
    }
  }
  if (frontage !== null && storefront !== null && storefront.y < frontage.y + frontage.height) {
    issues.push(issue("LAYOUT_DEFINITION_INVALID_EXTERIOR", "$.exterior.storefront", "storefront 不得与前坪重叠（storefront.y 必须 >= frontage 上沿；前坪南侧紧邻主路）。"));
  }
  if (doorClearance !== null && frontage !== null) {
    if (doorClearance.width % GRID !== 0 || doorClearance.height % GRID !== 0) {
      issues.push(issue("LAYOUT_DEFINITION_INVALID_EXTERIOR", "$.exterior.doorClearance", `doorClearance 的宽高必须为 ${GRID} 的整数倍（96×128）。`));
    }
    if (
      doorClearance.x < frontage.x ||
      doorClearance.y < frontage.y ||
      doorClearance.x + doorClearance.width > frontage.x + frontage.width ||
      doorClearance.y + doorClearance.height > frontage.y + frontage.height
    ) {
      issues.push(issue("LAYOUT_DEFINITION_INVALID_EXTERIOR", "$.exterior.doorClearance", "doorClearance 必须完全位于 frontage 内。"));
    }
    if (doorClearance.width * doorClearance.height < 96 * 96) {
      issues.push(issue("LAYOUT_DEFINITION_INVALID_EXTERIOR", "$.exterior.doorClearance", "doorClearance 至少 96×96（门净空）。"));
    }
  }
  if (doorApproach !== null && frontage !== null) {
    if (doorApproach.x < frontage.x || doorApproach.x > frontage.x + frontage.width || doorApproach.y < frontage.y || doorApproach.y > frontage.y + frontage.height) {
      issues.push(issue("LAYOUT_DEFINITION_INVALID_EXTERIOR", "$.exterior.doorApproach", "doorApproach 必须位于 frontage 内（门外站位）。"));
    }
  }
  if (doorApproach !== null && doorClearance !== null) {
    if (
      doorApproach.x < doorClearance.x ||
      doorApproach.x > doorClearance.x + doorClearance.width ||
      doorApproach.y < doorClearance.y ||
      doorApproach.y > doorClearance.y + doorClearance.height
    ) {
      issues.push(issue("LAYOUT_DEFINITION_INVALID_EXTERIOR", "$.exterior.doorApproach", "doorApproach（门外站位）必须落在 doorClearance 净空内。"));
    }
  }

  const facadeSlots: StoreFacadeSlotDefinition[] = [];
  if (!Array.isArray(raw.facadeSlots) || raw.facadeSlots.length === 0) {
    issues.push(issue("LAYOUT_DEFINITION_INVALID_FACADE_SLOT", "$.exterior.facadeSlots", "facadeSlots 必须是非空数组（signboard/awning/doorlamp/window_left/window_right/door_mat）。"));
  } else {
    const seenSlotIds = new Set<string>();
    for (let index = 0; index < raw.facadeSlots.length; index += 1) {
      const path = `$.exterior.facadeSlots[${index}]`;
      const record = raw.facadeSlots[index];
      if (!isRecord(record)) {
        issues.push(issue("LAYOUT_DEFINITION_INVALID_FACADE_SLOT", path, "facade 槽位必须是对象。"));
        continue;
      }
      for (const key of Object.keys(record)) {
        if (!FACADE_SLOT_FIELDS.has(key)) issues.push(issue("LAYOUT_UNKNOWN_FIELD", `${path}.${key}`, `facade 槽位不允许未知字段 "${key}"。`));
      }
      for (const key of FACADE_SLOT_FIELDS) {
        if (!hasOwn(record, key)) issues.push(issue("LAYOUT_MISSING_FIELD", `${path}.${key}`, `facade 槽位缺少必填字段 "${key}"。`));
      }
      let ok = true;
      const id = typeof record.id === "string" ? record.id : null;
      if (id === null || id.trim() === "" || id !== id.trim() || id.length > MODULE_ID_MAX_LENGTH) {
        issues.push(issue("LAYOUT_INVALID_ID", `${path}.id`, "facade 槽位 id 必须是非空、无首尾空白的字符串。"));
        ok = false;
      } else if (seenSlotIds.has(id)) {
        issues.push(issue("LAYOUT_DEFINITION_INVALID_FACADE_SLOT", `${path}.id`, `facade 槽位 id "${id}" 重复。`));
        ok = false;
      } else {
        seenSlotIds.add(id);
      }
      if (typeof record.displayName !== "string" || record.displayName.trim() === "" || record.displayName.length > DISPLAY_NAME_MAX_LENGTH) {
        issues.push(issue("LAYOUT_DEFINITION_INVALID_FACADE_SLOT", `${path}.displayName`, "facade 槽位 displayName 必须是非空字符串。"));
        ok = false;
      }
      const rect = readRect(record.rect, `${path}.rect`, issues, "LAYOUT_DEFINITION_INVALID_FACADE_SLOT");
      if (rect === null) ok = false;
      if (rect !== null) {
        if (rect.width % GRID !== 0 || rect.height % GRID !== 0) {
          issues.push(issue("LAYOUT_DEFINITION_INVALID_FACADE_SLOT", `${path}.rect`, "facade 槽位 rect 宽高必须为 16 的整数倍（footprint 由 rect/16 得出）。"));
          ok = false;
        }
        if (world !== null && (rect.x < 0 || rect.y < 0 || rect.x + rect.width > world.width || rect.y + rect.height > world.height)) {
          issues.push(issue("LAYOUT_DEFINITION_INVALID_FACADE_SLOT", `${path}.rect`, `facade 槽位 ${String(record.id)} 超出 exterior.world。`));
          ok = false;
        }
      }
      if (!isNonNegativeInt(record.gridX) || !isNonNegativeInt(record.gridY)) {
        issues.push(issue("LAYOUT_DEFINITION_INVALID_FACADE_SLOT", `${path}.gridX`, "facade 槽位 gridX/gridY 必须是非负整数锚点。"));
        ok = false;
      } else if (rect !== null && (record.gridX !== Math.floor(rect.x / GRID) || record.gridY !== Math.floor(rect.y / GRID))) {
        issues.push(issue("LAYOUT_DEFINITION_INVALID_FACADE_SLOT", `${path}.gridX`, `facade 槽位 ${String(record.id)} 的锚点应为 floor(rect.x/16)=${Math.floor(rect.x / GRID)}, floor(rect.y/16)=${Math.floor(rect.y / GRID)}。`));
        ok = false;
      }
      let allowedCatalogIds: string[] | null = null;
      if (!isStringArray(record.allowedCatalogIds, 1) || new Set(record.allowedCatalogIds).size !== record.allowedCatalogIds.length) {
        issues.push(issue("LAYOUT_DEFINITION_INVALID_FACADE_SLOT", `${path}.allowedCatalogIds`, "allowedCatalogIds 必须是非空、不重复的 catalogId 字符串数组。"));
        ok = false;
      } else {
        allowedCatalogIds = [...record.allowedCatalogIds];
      }
      const defaultCatalogId = record.defaultCatalogId;
      if (defaultCatalogId !== null && (typeof defaultCatalogId !== "string" || defaultCatalogId.trim() === "")) {
        issues.push(issue("LAYOUT_DEFINITION_INVALID_FACADE_SLOT", `${path}.defaultCatalogId`, "defaultCatalogId 必须是 catalogId 或 null。"));
        ok = false;
      } else if (typeof defaultCatalogId === "string" && allowedCatalogIds !== null && !allowedCatalogIds.includes(defaultCatalogId)) {
        issues.push(issue("LAYOUT_DEFINITION_INVALID_FACADE_SLOT", `${path}.defaultCatalogId`, `defaultCatalogId "${defaultCatalogId}" 必须在 allowedCatalogIds 中。`));
        ok = false;
      }
      if (ok && rect !== null && id !== null && allowedCatalogIds !== null) {
        facadeSlots.push({
          id,
          displayName: record.displayName as string,
          rect,
          gridX: record.gridX as number,
          gridY: record.gridY as number,
          defaultCatalogId: (defaultCatalogId as string | null) ?? null,
          allowedCatalogIds,
        });
      }
    }
  }

  if (issues.length > before || world === null || storefront === null || frontage === null || doorClearance === null || doorApproach === null) {
    return null;
  }
  return { world, storefront, frontage, doorApproach, doorClearance, facadeSlots };
}

function validateDefaultLayoutBlock(
  raw: unknown,
  definition: StoreLayoutDefinition,
  issues: StoreLayoutIssue[],
): StoreLayoutSnapshot | null {
  const result = validateStoreLayoutSnapshot(raw, definition);
  if (result.ok) return result.snapshot;
  for (const problem of result.issues) {
    issues.push({
      ...problem,
      code: "LAYOUT_DEFINITION_INVALID_DEFAULT_LAYOUT",
      path: problem.path === "$" ? "$.defaultLayout" : `$.defaultLayout${problem.path.slice(1)}`,
      message: `defaultLayout 非法（${problem.code}）：${problem.message}`,
    });
  }
  return null;
}

/**
 * 解析并校验 default-store-layout.json（schemaVersion 2；或内置镜像）。issues 为空时返回规范化 definition。
 * 引用校验可选：config 层提供 categoryIds / shelfContainerIds 时检查货架目录引用；
 * 未提供（纯领域/内置镜像引导）时跳过引用检查。
 */
export function validateStoreLayoutResource(
  raw: unknown,
  references: StoreLayoutResourceReferences = {},
): StoreLayoutResourceValidationResult {
  const issues: StoreLayoutIssue[] = [];
  if (!isRecord(raw)) {
    issues.push(issue("LAYOUT_DEFINITION_INVALID_ROOT", "$", "default-store-layout.json 必须是 JSON 对象。"));
    return { definition: null, issues };
  }
  for (const key of Object.keys(raw)) {
    if (!LAYOUT_RESOURCE_FIELDS.has(key)) {
      issues.push(issue("LAYOUT_UNKNOWN_FIELD", `$.${key}`, `布局资源不允许未知字段 "${key}"；拒绝静默丢弃。`));
    }
  }
  for (const key of LAYOUT_RESOURCE_FIELDS) {
    if (!hasOwn(raw, key)) {
      issues.push(issue("LAYOUT_MISSING_FIELD", `$.${key}`, `布局资源缺少必填字段 "${key}"。`));
    }
  }
  if (raw.schemaVersion !== STORE_LAYOUT_DEFINITION_SCHEMA_VERSION) {
    issues.push(issue("LAYOUT_DEFINITION_UNSUPPORTED_SCHEMA", "$.schemaVersion", `default-store-layout.json schemaVersion 必须是 ${STORE_LAYOUT_DEFINITION_SCHEMA_VERSION}（v3：exterior + extensions + 货架规格）；got ${JSON.stringify(raw.schemaVersion)}。`));
  }
  if (raw.gridSize !== GRID) {
    issues.push(issue("LAYOUT_DEFINITION_GRID_MISMATCH", "$.gridSize", `布局网格固定为 ${GRID}px；got ${JSON.stringify(raw.gridSize)}。`));
  }

  let world: { width: number; height: number } | null = null;
  if (!isRecord(raw.world) || isWorldSize(raw.world, true) === null) {
    issues.push(issue("LAYOUT_DEFINITION_INVALID_WORLD", "$.world", `world 必须是 ${GRID} 的正整数倍 { width, height }（室内 960×704）。`));
  } else {
    const w = raw.world;
    for (const key of Object.keys(w)) {
      if (!WORLD_FIELDS.has(key)) issues.push(issue("LAYOUT_UNKNOWN_FIELD", `$.world.${key}`, `world 不允许未知字段 "${key}"。`));
    }
    world = { width: w.width as number, height: w.height as number };
  }

  // ---- 固定区域（室内，沿用 011A 校验） ---------------------------------------------------
  const fixedRegions: StoreFixedRegion[] = [];
  if (!Array.isArray(raw.fixedRegions) || raw.fixedRegions.length === 0) {
    issues.push(issue("LAYOUT_DEFINITION_INVALID_FIXED_REGIONS", "$.fixedRegions", "fixedRegions 必须是非空数组（墙、入口、收银台、库存区固定不可移动）。"));
  } else {
    const seenFixedIds = new Set<string>();
    for (let index = 0; index < raw.fixedRegions.length; index += 1) {
      const path = `$.fixedRegions[${index}]`;
      const record = raw.fixedRegions[index];
      if (!isRecord(record)) {
        issues.push(issue("LAYOUT_DEFINITION_INVALID_FIXED_REGION", path, "固定区域必须是对象。"));
        continue;
      }
      for (const key of Object.keys(record)) {
        if (!FIXED_REGION_FIELDS.has(key)) issues.push(issue("LAYOUT_UNKNOWN_FIELD", `${path}.${key}`, `固定区域不允许未知字段 "${key}"。`));
      }
      let ok = true;
      if (typeof record.id !== "string" || record.id.trim() === "" || record.id !== record.id.trim() || record.id.length > MODULE_ID_MAX_LENGTH) {
        issues.push(issue("LAYOUT_INVALID_ID", `${path}.id`, "固定区域 id 必须是非空、无首尾空白的字符串。"));
        ok = false;
      } else if (seenFixedIds.has(record.id)) {
        issues.push(issue("LAYOUT_DEFINITION_DUPLICATE_FIXED_REGION_ID", `${path}.id`, `固定区域 id "${record.id}" 重复。`));
        ok = false;
      } else {
        seenFixedIds.add(record.id);
      }
      if (typeof record.kind !== "string" || !(STORE_FIXED_REGION_KINDS as readonly string[]).includes(record.kind)) {
        issues.push(issue("LAYOUT_DEFINITION_INVALID_FIXED_REGION", `${path}.kind`, `固定区域 kind 必须是 ${STORE_FIXED_REGION_KINDS.join(" / ")}。`));
        ok = false;
      }
      if (typeof record.displayName !== "string" || record.displayName.trim() === "" || record.displayName.length > DISPLAY_NAME_MAX_LENGTH) {
        issues.push(issue("LAYOUT_DEFINITION_INVALID_FIXED_REGION", `${path}.displayName`, "固定区域 displayName 必须是非空字符串。"));
        ok = false;
      }
      const rect = readRect(record.rect, `${path}.rect`, issues, "LAYOUT_DEFINITION_INVALID_FIXED_REGION");
      if (rect === null) ok = false;
      let accessPoint: StoreInteractionPoint | null = null;
      if (hasOwn(record, "accessPoint")) {
        const point = readInteractionPoint(record.accessPoint, `${path}.accessPoint`, issues, "LAYOUT_DEFINITION_INVALID_FIXED_REGION");
        if (point === null) ok = false;
        else accessPoint = point;
      }
      if (rect !== null && world !== null && (rect.x < 0 || rect.y < 0 || rect.x + rect.width > world.width || rect.y + rect.height > world.height)) {
        issues.push(issue("LAYOUT_DEFINITION_INVALID_FIXED_REGION", `${path}.rect`, `固定区域 ${String(record.id)} 超出室内世界 ${world.width}×${world.height}。`));
        ok = false;
      }
      if (accessPoint !== null && world !== null && (accessPoint.x < 0 || accessPoint.y < 0 || accessPoint.x > world.width || accessPoint.y > world.height)) {
        issues.push(issue("LAYOUT_DEFINITION_INVALID_FIXED_REGION", `${path}.accessPoint`, `固定区域 ${String(record.id)} 的 accessPoint 超出世界。`));
        ok = false;
      }
      if (ok && rect !== null) {
        fixedRegions.push({
          id: record.id as string,
          kind: record.kind as StoreFixedRegion["kind"],
          displayName: record.displayName as string,
          rect,
          accessPoint,
        });
      }
    }
  }

  // ---- exterior（TASK-012D） -------------------------------------------------------------
  const exterior = validateExteriorBlock(raw.exterior, issues);
  const facadeSlots = exterior === null ? [] : exterior.facadeSlots;

  // ---- 室内付费扩建区（TASK-025 TUNING） ------------------------------------------------
  const extensions: StoreExtensionDefinition[] = [];
  if (!Array.isArray(raw.extensions)) {
    issues.push(issue("LAYOUT_DEFINITION_INVALID_EXTENSION", "$.extensions", "extensions 必须是数组（可为空）。"));
  } else {
    const seenExtensionIds = new Set<string>();
    for (let index = 0; index < raw.extensions.length; index += 1) {
      const path = `$.extensions[${index}]`;
      const record = raw.extensions[index];
      if (!isRecord(record)) {
        issues.push(issue("LAYOUT_DEFINITION_INVALID_EXTENSION", path, "扩建区必须是对象。"));
        continue;
      }
      let ok = true;
      for (const key of Object.keys(record)) {
        if (!EXTENSION_FIELDS.has(key)) issues.push(issue("LAYOUT_UNKNOWN_FIELD", `${path}.${key}`, `扩建区不允许未知字段 "${key}"。`));
      }
      for (const key of EXTENSION_FIELDS) {
        if (!hasOwn(record, key)) {
          issues.push(issue("LAYOUT_MISSING_FIELD", `${path}.${key}`, `扩建区缺少字段 "${key}"。`));
          ok = false;
        }
      }
      if (typeof record.id !== "string" || record.id.trim() === "" || record.id !== record.id.trim() || record.id.length > MODULE_ID_MAX_LENGTH) {
        issues.push(issue("LAYOUT_INVALID_ID", `${path}.id`, "扩建区 id 必须是非空、无首尾空格且有界的字符串。"));
        ok = false;
      } else if (seenExtensionIds.has(record.id)) {
        issues.push(issue("LAYOUT_DEFINITION_DUPLICATE_EXTENSION_ID", `${path}.id`, `扩建区 id "${record.id}" 重复。`));
        ok = false;
      } else {
        seenExtensionIds.add(record.id);
      }
      if (typeof record.displayName !== "string" || record.displayName.trim() === "" || record.displayName.length > DISPLAY_NAME_MAX_LENGTH) {
        issues.push(issue("LAYOUT_DEFINITION_INVALID_EXTENSION", `${path}.displayName`, "扩建区 displayName 必须是非空字符串。"));
        ok = false;
      }
      const rect = readRect(record.rect, `${path}.rect`, issues, "LAYOUT_DEFINITION_INVALID_EXTENSION");
      if (rect === null) ok = false;
      else if (world !== null && (rect.x < 0 || rect.y < 0 || rect.x + rect.width > world.width || rect.y + rect.height > world.height
        || rect.width <= 0 || rect.height <= 0 || rect.width % GRID !== 0 || rect.height % GRID !== 0
        || rect.x % GRID !== 0 || rect.y % GRID !== 0)) {
        issues.push(issue("LAYOUT_DEFINITION_INVALID_EXTENSION", `${path}.rect`, "扩建区 rect 必须是世界内、格对齐的正矩形。"));
        ok = false;
      }
      if (!isNonNegativeInt(record.costCents)) {
        issues.push(issue("LAYOUT_DEFINITION_INVALID_EXTENSION", `${path}.costCents`, "扩建区 costCents 必须是非负整数分。"));
        ok = false;
      }
      if (typeof record.legacyGranted !== "boolean") {
        issues.push(issue("LAYOUT_DEFINITION_INVALID_EXTENSION", `${path}.legacyGranted`, "扩建区 legacyGranted 必须是布尔值。"));
        ok = false;
      }
      if (ok && typeof record.id === "string" && typeof record.displayName === "string" && rect !== null) {
        extensions.push({
          id: record.id,
          displayName: record.displayName,
          rect,
          costCents: record.costCents as number,
          legacyGranted: record.legacyGranted as boolean,
        });
      }
    }
  }

  // ---- 模块目录 --------------------------------------------------------------------------
  const modules: StoreModuleCatalogEntry[] = [];
  if (!Array.isArray(raw.modules) || raw.modules.length === 0) {
    issues.push(issue("LAYOUT_DEFINITION_INVALID_MODULES", "$.modules", "modules 必须是非空模块目录数组。"));
  } else {
    const seenModuleIds = new Set<string>();
    for (let index = 0; index < raw.modules.length; index += 1) {
      const path = `$.modules[${index}]`;
      const record = raw.modules[index];
      if (!isRecord(record)) {
        issues.push(issue("LAYOUT_DEFINITION_INVALID_MODULE", path, "模块目录条目必须是对象。"));
        continue;
      }
      let ok = true;
      const id = typeof record.id === "string" ? record.id : null;
      if (id === null || id.trim() === "" || id !== id.trim() || id.length > MODULE_ID_MAX_LENGTH) {
        issues.push(issue("LAYOUT_INVALID_ID", `${path}.id`, "模块目录 id 必须是非空、无首尾空白的字符串。"));
        ok = false;
      } else if (seenModuleIds.has(id)) {
        issues.push(issue("LAYOUT_DEFINITION_DUPLICATE_MODULE_ID", `${path}.id`, `模块目录 id "${id}" 重复。`));
        ok = false;
      } else {
        seenModuleIds.add(id);
      }
      const kind = isStoreModuleKind(record.kind) ? record.kind : null;
      if (kind === null) {
        issues.push(issue("LAYOUT_DEFINITION_INVALID_MODULE", `${path}.kind`, `目录模块 kind 必须是 ${STORE_MODULE_KINDS.join(" / ")}。`));
        ok = false;
      }
      const area = isStoreModuleArea(record.area) ? record.area : null;
      if (area === null) {
        issues.push(issue("LAYOUT_DEFINITION_INVALID_MODULE", `${path}.area`, `目录模块 area 必须是 ${STORE_MODULE_AREAS.join(" / ")}。`));
        ok = false;
      }
      const spaceId = isStoreModuleSpaceId(record.spaceId) ? record.spaceId : null;
      if (spaceId === null) {
        issues.push(issue("LAYOUT_DEFINITION_INVALID_MODULE", `${path}.spaceId`, `目录模块 spaceId 必须是 ${STORE_MODULE_SPACE_IDS.join(" / ")}。`));
        ok = false;
      }
      if (area !== null && spaceId !== null && getStoreModuleAreaForSpace(spaceId) !== area) {
        issues.push(issue("LAYOUT_DEFINITION_INVALID_MODULE", `${path}.area`, `目录模块 area "${area}" 与 spaceId "${spaceId}" 不一致。`));
        ok = false;
      }
      if (kind === "shelf" && spaceId !== null && spaceId !== "shop_floor") {
        issues.push(issue("LAYOUT_DEFINITION_INVALID_MODULE", `${path}.kind`, "店外空间（shop_facade / shop_frontage）只允许 decoration，不允许 shelf。"));
        ok = false;
      }
      const isFacade = spaceId === "shop_facade";
      const allowedForKind = kind === "shelf"
        ? SHELF_MODULE_FIELDS
        : kind === "decoration"
          ? (isFacade ? FACADE_DECORATION_MODULE_FIELDS : DECORATION_MODULE_FIELDS)
          : null;
      if (allowedForKind !== null) {
        for (const key of Object.keys(record)) {
          if (!allowedForKind.has(key)) {
            issues.push(issue("LAYOUT_UNKNOWN_FIELD", `${path}.${key}`, `${kind} 模块不允许字段 "${key}"。`));
          }
        }
        for (const key of allowedForKind) {
          if (!hasOwn(record, key)) {
            issues.push(issue("LAYOUT_MISSING_FIELD", `${path}.${key}`, `${kind} 模块缺少必填字段 "${key}"。`));
            ok = false;
          }
        }
      }
      if (typeof record.displayName !== "string" || record.displayName.trim() === "" || record.displayName.length > DISPLAY_NAME_MAX_LENGTH) {
        issues.push(issue("LAYOUT_DEFINITION_INVALID_MODULE", `${path}.displayName`, "displayName 必须是非空字符串。"));
        ok = false;
      }
      const footprint = readFootprint(record.footprint, `${path}.footprint`, issues);
      if (footprint === null) ok = false;
      if (typeof record.spriteAssetId !== "string" || record.spriteAssetId.trim() === "") {
        issues.push(issue("LAYOUT_DEFINITION_INVALID_MODULE", `${path}.spriteAssetId`, "spriteAssetId 必须是非空资源 key（011E 前允许占位）。"));
        ok = false;
      }
      if (typeof record.rotatable !== "boolean") {
        issues.push(issue("LAYOUT_DEFINITION_INVALID_MODULE", `${path}.rotatable`, "rotatable 必须是布尔值。"));
        ok = false;
      }
      let artKey = id ?? "";
      if (hasOwn(record, "artKey")) {
        if (typeof record.artKey !== "string" || record.artKey.trim() === "" || record.artKey.length > MODULE_ID_MAX_LENGTH) {
          issues.push(issue("LAYOUT_DEFINITION_INVALID_MODULE", `${path}.artKey`, "artKey 必须是非空字符串（可复用既有美术 key）。"));
          ok = false;
        } else {
          artKey = record.artKey;
        }
      }
      let slotIds: string[] = [];
      if (isFacade) {
        if (!isStringArray(record.slotIds, 1) || new Set(record.slotIds).size !== record.slotIds.length) {
          issues.push(issue("LAYOUT_DEFINITION_INVALID_MODULE", `${path}.slotIds`, "facade 候选需要非空、不重复的 slotIds 数组。"));
          ok = false;
        } else {
          slotIds = [...record.slotIds];
          for (const slotId of slotIds) {
            const slot = facadeSlots.find((candidate) => candidate.id === slotId);
            if (slot === undefined) {
              if (exterior !== null) {
                issues.push(issue("LAYOUT_DEFINITION_INVALID_MODULE", `${path}.slotIds`, `目录模块 ${String(record.id)} 引用了不存在的 facade 槽位 ${slotId}。`));
              }
              ok = false;
              continue;
            }
            if (!slot.allowedCatalogIds.includes(id ?? "")) {
              issues.push(issue("LAYOUT_DEFINITION_INVALID_MODULE", `${path}.slotIds`, `facade 槽位 ${slotId} 的 allowedCatalogIds 未包含 ${String(record.id)}。`));
              ok = false;
            }
            if (footprint !== null && (footprint.cellsX * GRID !== slot.rect.width || footprint.cellsY * GRID !== slot.rect.height)) {
              issues.push(issue("LAYOUT_DEFINITION_INVALID_FOOTPRINT", `${path}.footprint`, `facade 候选 ${String(record.id)} 的 footprint 必须等于槽位 ${slotId} 的 rect/16（${slot.rect.width / GRID}×${slot.rect.height / GRID} 格）。`));
              ok = false;
            }
          }
        }
        if (record.rotatable === true) {
          issues.push(issue("LAYOUT_DEFINITION_INVALID_MODULE", `${path}.rotatable`, "facade 槽位固定不可旋转；候选 rotatable 必须为 false。"));
          ok = false;
        }
      } else if (footprint !== null && spaceId === "shop_floor" && world !== null) {
        if (footprint.cellsX * GRID > world.width || footprint.cellsY * GRID > world.height) {
          issues.push(issue("LAYOUT_DEFINITION_INVALID_FOOTPRINT", `${path}.footprint`, "footprint 超过室内世界尺寸，永远无法放置。"));
          ok = false;
        }
      } else if (footprint !== null && spaceId === "shop_frontage" && exterior !== null) {
        if (footprint.cellsX * GRID > exterior.frontage.width || footprint.cellsY * GRID > exterior.frontage.height) {
          issues.push(issue("LAYOUT_DEFINITION_INVALID_FOOTPRINT", `${path}.footprint`, "frontage footprint 超过前坪尺寸，永远无法放置。"));
          ok = false;
        }
      }

      if (kind === "shelf") {
        let categories: string[] | null = null;
        if (!isStringArray(record.productCategories, 1)) {
          issues.push(issue("LAYOUT_DEFINITION_INVALID_MODULE", `${path}.productCategories`, "货架需要非空 productCategories 字符串数组。"));
          ok = false;
        } else {
          categories = [...record.productCategories];
          if (references.categoryIds !== undefined) {
            for (const categoryId of categories) {
              if (!references.categoryIds.has(categoryId)) {
                issues.push(issue("LAYOUT_DEFINITION_UNKNOWN_CATEGORY_REFERENCE", `${path}.productCategories`, `货架引用了不存在的商品类别 ${categoryId}。`));
                ok = false;
              }
            }
          }
        }
        let shelfContainerId: string | null = null;
        if (typeof record.shelfContainerId !== "string" || record.shelfContainerId.trim() === "") {
          issues.push(issue("LAYOUT_DEFINITION_INVALID_MODULE", `${path}.shelfContainerId`, "货架需要非空 shelfContainerId。"));
          ok = false;
        } else {
          shelfContainerId = record.shelfContainerId;
          if (references.shelfContainerIds !== undefined && !references.shelfContainerIds.has(shelfContainerId)) {
            issues.push(issue("LAYOUT_DEFINITION_UNKNOWN_SHELF_CONTAINER_REFERENCE", `${path}.shelfContainerId`, `货架引用了不存在的货架容器 ${shelfContainerId}。`));
            ok = false;
          }
        }
        const point = readInteractionPoint(record.interactionPoint, `${path}.interactionPoint`, issues, "LAYOUT_DEFINITION_INVALID_MODULE");
        if (point === null) ok = false;
        if (!isPositiveInt(record.shelfCapacity)) {
          issues.push(issue("LAYOUT_DEFINITION_INVALID_MODULE", `${path}.shelfCapacity`, "货架 shelfCapacity 必须是正整数（不含等级加成的基础容量）。"));
          ok = false;
        }
        if (!isNonNegativeInt(record.shelfSpecCostCents)) {
          issues.push(issue("LAYOUT_DEFINITION_INVALID_MODULE", `${path}.shelfSpecCostCents`, "货架 shelfSpecCostCents 必须是非负整数分（0 = 默认免费规格）。"));
          ok = false;
        }
        if (typeof record.shelfEnforceCategories !== "boolean") {
          issues.push(issue("LAYOUT_DEFINITION_INVALID_MODULE", `${path}.shelfEnforceCategories`, "货架 shelfEnforceCategories 必须是布尔值（旧默认架为 false，规格变体可为 true）。"));
          ok = false;
        }
        if (ok && id !== null && kind !== null && area !== null && spaceId !== null && footprint !== null && categories !== null && shelfContainerId !== null && point !== null && typeof record.displayName === "string" && typeof record.spriteAssetId === "string" && typeof record.rotatable === "boolean") {
          modules.push({
            id, kind, area, spaceId, slotIds: [], displayName: record.displayName, footprint, spriteAssetId: record.spriteAssetId, artKey, rotatable: record.rotatable,
            productCategories: categories, shelfContainerId, interactionPoint: point, tags: [], effects: [],
            shelfCapacity: record.shelfCapacity as number,
            shelfSpecCostCents: record.shelfSpecCostCents as number,
            shelfEnforceCategories: record.shelfEnforceCategories as boolean,
          });
        }
      } else if (kind === "decoration") {
        let tags: string[] | null = null;
        if (!isStringArray(record.tags, 1)) {
          issues.push(issue("LAYOUT_DEFINITION_INVALID_MODULE", `${path}.tags`, "装饰需要非空 tags 字符串数组。"));
          ok = false;
        } else {
          tags = [...record.tags];
        }
        const effects: StoreDecorationEffect[] = [];
        if (!Array.isArray(record.effects)) {
          issues.push(issue("LAYOUT_DEFINITION_INVALID_EFFECT", `${path}.effects`, "装饰 effects 必须是数组（可为空）。"));
          ok = false;
        } else {
          for (let effectIndex = 0; effectIndex < record.effects.length; effectIndex += 1) {
            const effect = readEffect(record.effects[effectIndex], `${path}.effects[${effectIndex}]`, issues);
            if (effect === null) ok = false;
            else effects.push(effect);
          }
        }
        if (ok && id !== null && kind !== null && area !== null && spaceId !== null && footprint !== null && tags !== null && typeof record.displayName === "string" && typeof record.spriteAssetId === "string" && typeof record.rotatable === "boolean") {
          modules.push({
            id, kind, area, spaceId, slotIds, displayName: record.displayName, footprint, spriteAssetId: record.spriteAssetId, artKey, rotatable: record.rotatable,
            productCategories: [], shelfContainerId: null, interactionPoint: null, tags, effects,
            shelfCapacity: null, shelfSpecCostCents: null, shelfEnforceCategories: false,
          });
        }
      }
    }
  }

  // 槽位 ↔ 目录 的互相引用（避免 allowedCatalogIds 落空 / facade 候选无槽位可去）。
  if (exterior !== null && modules.length > 0) {
    for (const slot of exterior.facadeSlots) {
      for (const catalogId of slot.allowedCatalogIds) {
        const entry = modules.find((candidate) => candidate.id === catalogId);
        if (entry === undefined || entry.spaceId !== "shop_facade" || !entry.slotIds.includes(slot.id)) {
          issues.push(issue("LAYOUT_DEFINITION_INVALID_FACADE_SLOT", `$.exterior.facadeSlots[${slot.id}].allowedCatalogIds`, `槽位 ${slot.id} 的候选 ${catalogId} 必须是 slotIds 含该槽位的 facade 目录模块。`));
        }
      }
      if (slot.defaultCatalogId !== null && !slot.allowedCatalogIds.includes(slot.defaultCatalogId)) {
        issues.push(issue("LAYOUT_DEFINITION_INVALID_FACADE_SLOT", `$.exterior.facadeSlots[${slot.id}].defaultCatalogId`, `槽位 ${slot.id} 的 defaultCatalogId 必须在 allowedCatalogIds 中。`));
      }
    }
  }

  let defaultLayout: StoreLayoutSnapshot | null = null;
  if (issues.length === 0 && world !== null && exterior !== null) {
    const definitionWithoutDefault: StoreLayoutDefinition = {
      schemaVersion: STORE_LAYOUT_DEFINITION_SCHEMA_VERSION,
      gridSize: GRID,
      world,
      fixedRegions,
      modules,
      exterior,
      extensions,
      defaultLayout: { schemaVersion: STORE_LAYOUT_SCHEMA_VERSION, instances: [], unlockedRegions: [] },
    };
    defaultLayout = validateDefaultLayoutBlock(raw.defaultLayout, definitionWithoutDefault, issues);
    if (defaultLayout !== null) {
      // 默认 facade 选择必须与各槽位 defaultCatalogId 一致（默认全选；null 表示默认空槽）。
      const facadeBySlot = new Map<string, StoreModuleInstance>();
      for (const instance of defaultLayout.instances) {
        if (instance.spaceId === "shop_facade" && instance.slotId !== null) facadeBySlot.set(instance.slotId, instance);
      }
      for (const slot of exterior.facadeSlots) {
        const selected = facadeBySlot.get(slot.id);
        if (slot.defaultCatalogId === null) {
          if (selected !== undefined) {
            issues.push(issue("LAYOUT_DEFINITION_INVALID_DEFAULT_LAYOUT", "$.defaultLayout.instances", `槽位 ${slot.id} 的 defaultCatalogId 为 null，但默认布局仍包含 ${selected.catalogId}。`));
          }
        } else if (selected === undefined || selected.catalogId !== slot.defaultCatalogId) {
          issues.push(issue("LAYOUT_DEFINITION_INVALID_DEFAULT_LAYOUT", "$.defaultLayout.instances", `槽位 ${slot.id} 的默认选择必须是 ${slot.defaultCatalogId}（当前：${selected === undefined ? "无" : selected.catalogId}）。`));
        }
      }
    }
  } else if (hasOwn(raw, "defaultLayout") && issues.length > 0) {
    issues.push(issue("LAYOUT_DEFINITION_INVALID_DEFAULT_LAYOUT", "$.defaultLayout", "布局资源其它部分存在错误，未继续校验 defaultLayout。"));
  }

  if (issues.length > 0 || world === null || exterior === null || defaultLayout === null) {
    return { definition: null, issues };
  }
  return {
    definition: {
      schemaVersion: STORE_LAYOUT_DEFINITION_SCHEMA_VERSION,
      gridSize: GRID,
      world,
      fixedRegions,
      modules,
      exterior,
      extensions,
      defaultLayout,
    },
    issues: [],
  };
}

/** 同一封闭区供玩家碰撞和顾客路径使用；旧 v2 的赠送权限已在还原时归一化。 */
export function closedStoreAreas(snapshot: StoreLayoutSnapshot, definition: StoreLayoutDefinition) {
  return definition.extensions.filter(area => !snapshot.unlockedRegions.includes(area.id));
}

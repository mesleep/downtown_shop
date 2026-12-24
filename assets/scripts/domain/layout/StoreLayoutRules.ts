/**
 * TASK-011A — StoreLayout 纯规则：占地/旋转/交互点几何、放置合法性、快照校验、
 * default-store-layout.json 资源校验。
 *
 * 本模块不 import cc / DOM / Node API，不读时间、不取随机；所有输出只由入参决定。
 * 011A 的放置合法性覆盖：结构/目录引用、旋转合法性、世界边界、与固定区域重叠、模块之间重叠。
 * TASK-011C 的完整可达性（入口→货架交互点→收银队列→收银台→出口、玩家可达库存区）在
 * validateStoreModulePlacement 之上另行实现：固定区域/交互点/货架容器元数据已在此提供。
 */

import {
  STORE_DECORATION_EFFECT_KINDS,
  STORE_FIXED_REGION_KINDS,
  STORE_LAYOUT_DEFINITION_SCHEMA_VERSION,
  STORE_LAYOUT_GRID_SIZE,
  STORE_LAYOUT_SCHEMA_VERSION,
  STORE_MODULE_KINDS,
  STORE_MODULE_ROTATIONS,
  type StoreDecorationEffect,
  type StoreFixedRegion,
  type StoreFootprint,
  type StoreInteractionPoint,
  type StoreLayoutDefinition,
  type StoreLayoutIssue,
  type StoreLayoutIssueCode,
  type StoreLayoutResourceValidationResult,
  type StoreLayoutSnapshot,
  type StoreLayoutValidationResult,
  type StoreModuleCatalogEntry,
  type StoreModuleInstance,
  type StoreModuleKind,
  type StoreModuleRotation,
  type StoreRect,
} from "./StoreLayoutTypes";

const GRID = STORE_LAYOUT_GRID_SIZE;

export const STORE_MODULE_INSTANCE_FIELDS = [
  "id",
  "catalogId",
  "kind",
  "gridX",
  "gridY",
  "rotation",
  "level",
] as const;

const INSTANCE_FIELD_SET: ReadonlySet<string> = new Set(STORE_MODULE_INSTANCE_FIELDS);
const LAYOUT_SNAPSHOT_FIELDS: ReadonlySet<string> = new Set(["schemaVersion", "instances"]);
const LAYOUT_RESOURCE_FIELDS: ReadonlySet<string> = new Set([
  "schemaVersion",
  "gridSize",
  "world",
  "fixedRegions",
  "modules",
  "defaultLayout",
]);
const FIXED_REGION_FIELDS: ReadonlySet<string> = new Set(["id", "kind", "displayName", "rect", "accessPoint"]);
const SHELF_MODULE_FIELDS: ReadonlySet<string> = new Set([
  "id",
  "kind",
  "displayName",
  "footprint",
  "spriteAssetId",
  "rotatable",
  "productCategories",
  "shelfContainerId",
  "interactionPoint",
]);
const DECORATION_MODULE_FIELDS: ReadonlySet<string> = new Set([
  "id",
  "kind",
  "displayName",
  "footprint",
  "spriteAssetId",
  "rotatable",
  "tags",
  "effects",
]);
const FOOTPRINT_FIELDS: ReadonlySet<string> = new Set(["cellsX", "cellsY"]);
const RECT_FIELDS: ReadonlySet<string> = new Set(["x", "y", "width", "height"]);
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
  /** 移动/旋转已存在实例时忽略自身（以及同 id 项）。 */
  readonly ignoreInstanceId?: string;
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

/** 模块旋转后的世界占地矩形（px）。调用方保证 catalog 已找到且 rotation 合法。 */
export function getStoreModuleRect(
  entry: StoreModuleCatalogEntry,
  instance: Pick<StoreModuleInstance, "gridX" | "gridY" | "rotation">,
): StoreRect {
  const cells = getModuleFootprintCells(entry.footprint, instance.rotation);
  return {
    x: instance.gridX * GRID,
    y: instance.gridY * GRID,
    width: cells.cellsX * GRID,
    height: cells.cellsY * GRID,
  };
}

/**
 * 模块交互点的世界坐标（011C 可达性/011B 预览用）。
 * 交互点先相对 rotation=0 的占地左下角定义，再绕占地中心顺时针旋转；90/270 时外接矩形互换。
 * 例：shelf_snacks（13×4 格，交互点 (104,-26)）在 gridX=9, gridY=26 → 世界 (248, 390)。
 */
export function getStoreModuleInteractionPoint(
  entry: StoreModuleCatalogEntry,
  instance: Pick<StoreModuleInstance, "gridX" | "gridY" | "rotation">,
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
  return {
    x: instance.gridX * GRID + (rotated.cellsX * GRID) / 2 + rx,
    y: instance.gridY * GRID + (rotated.cellsY * GRID) / 2 + ry,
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

/** 点击/落点查询：返回覆盖指定世界点的模块实例（从上到下按实例 id 排序，确定性）。 */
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
      const rect = getStoreModuleRect(entry, instance);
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
    schemaVersion: STORE_LAYOUT_SCHEMA_VERSION,
    instances: snapshot.instances.map((instance) => ({
      id: instance.id,
      catalogId: instance.catalogId,
      kind: instance.kind,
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
    schemaVersion: STORE_LAYOUT_SCHEMA_VERSION,
    instances: snapshot.instances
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

export function storeLayoutSnapshotsEqual(a: StoreLayoutSnapshot, b: StoreLayoutSnapshot): boolean {
  return JSON.stringify(canonicalizeStoreLayoutSnapshot(a)) === JSON.stringify(canonicalizeStoreLayoutSnapshot(b));
}

export function nextStoreModuleRotation(rotation: StoreModuleRotation): StoreModuleRotation {
  return ((rotation + 90) % 360) as StoreModuleRotation;
}

// ---------------------------------------------------------------------------------------------
// 单实例字段校验（快照校验与草稿放置校验共用）
// ---------------------------------------------------------------------------------------------

interface Candidate {
  readonly index: number;
  readonly instance: StoreModuleInstance;
  readonly entry: StoreModuleCatalogEntry;
  readonly path: string;
}

function readCandidate(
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
  const id = typeof raw.id === "string" ? raw.id : null;
  const issueId = id === null || id.trim() === "" ? undefined : id;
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
  if (id === null || id.trim() === "" || id !== id.trim() || id.length > MODULE_ID_MAX_LENGTH) {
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
  if (catalogId === null || kind === null || gridX === null || gridY === null || rotation === null || level === null) {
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
  if (rotation !== 0 && !entry.rotatable) {
    issues.push(issue("LAYOUT_NOT_ROTATABLE", `${path}.rotation`, `目录模块 ${entry.id} 不可旋转（仅允许 rotation=0）。`, issueId));
    return null;
  }
  if (id === null || id.trim() === "" || id !== id.trim() || id.length > MODULE_ID_MAX_LENGTH) {
    return null;
  }
  return {
    index,
    path,
    entry,
    instance: { id, catalogId, kind, gridX, gridY, rotation, level },
  };
}

function appendBoundsAndFixedIssues(
  candidate: Candidate,
  definition: StoreLayoutDefinition,
  issues: StoreLayoutIssue[],
): void {
  const { instance, entry, path } = candidate;
  const rect = getStoreModuleRect(entry, instance);
  if (
    rect.x < 0 ||
    rect.y < 0 ||
    rect.x + rect.width > definition.world.width ||
    rect.y + rect.height > definition.world.height
  ) {
    issues.push(issue(
      "LAYOUT_OUT_OF_BOUNDS",
      path,
      `模块 ${instance.id} 占地 (x=${rect.x}, y=${rect.y}, ${rect.width}×${rect.height}) 超出世界 ${definition.world.width}×${definition.world.height}；gridX=${instance.gridX}, gridY=${instance.gridY}。`,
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
}

function appendOverlapWithOthers(
  candidate: Candidate,
  definition: StoreLayoutDefinition,
  others: readonly StoreModuleInstance[],
  issues: StoreLayoutIssue[],
  ignoreInstanceId?: string,
): void {
  const rect = getStoreModuleRect(candidate.entry, candidate.instance);
  for (const other of others) {
    if (other.id === candidate.instance.id) continue;
    if (ignoreInstanceId !== undefined && other.id === ignoreInstanceId) continue;
    const otherEntry = findStoreModuleCatalogEntry(definition, other.catalogId);
    if (otherEntry === undefined) continue;
    if (storeRectsOverlap(rect, getStoreModuleRect(otherEntry, other))) {
      issues.push(issue(
        "LAYOUT_OVERLAPS_MODULE",
        candidate.path,
        `模块 ${candidate.instance.id} 与模块 ${other.id} 占地重叠。`,
        candidate.instance.id,
      ));
    }
  }
}

// ---------------------------------------------------------------------------------------------
// 布局快照校验（存档 layout section / 草稿提交前）
// ---------------------------------------------------------------------------------------------

/**
 * 严格校验一个布局快照。通过时返回按 id 规范化排序的副本（不丢数据，只固定顺序）。
 * 校验内容：根字段白名单/schemaVersion、实例字段白名单与类型、catalog/kind/rotatable、
 * 唯一 id、世界边界、固定区域重叠、模块两两重叠。任何问题都会使 ok=false。
 */
export function validateStoreLayoutSnapshot(
  raw: unknown,
  definition: StoreLayoutDefinition,
): StoreLayoutValidationResult {
  const issues: StoreLayoutIssue[] = [];
  if (!isRecord(raw)) {
    issues.push(issue("LAYOUT_INVALID_ROOT", "$", "布局快照必须是 JSON 对象。"));
    return { ok: false, snapshot: null, issues };
  }
  for (const key of Object.keys(raw)) {
    if (!LAYOUT_SNAPSHOT_FIELDS.has(key)) {
      issues.push(issue("LAYOUT_UNKNOWN_FIELD", `$.${key}`, `布局快照不允许未知字段 "${key}"；拒绝静默丢弃。`));
    }
  }
  if (!hasOwn(raw, "schemaVersion")) {
    issues.push(issue("LAYOUT_MISSING_FIELD", "$.schemaVersion", "布局快照缺少 schemaVersion。"));
  } else if (raw.schemaVersion !== STORE_LAYOUT_SCHEMA_VERSION) {
    issues.push(issue("LAYOUT_UNSUPPORTED_SCHEMA", "$.schemaVersion", `布局快照 schemaVersion 必须是 ${STORE_LAYOUT_SCHEMA_VERSION}；got ${JSON.stringify(raw.schemaVersion)}。`));
  }
  if (!hasOwn(raw, "instances")) {
    issues.push(issue("LAYOUT_MISSING_FIELD", "$.instances", "布局快照缺少 instances 数组。"));
    return { ok: false, snapshot: null, issues };
  }
  if (!Array.isArray(raw.instances)) {
    issues.push(issue("LAYOUT_INVALID_INSTANCES", "$.instances", "instances 必须是数组。"));
    return { ok: false, snapshot: null, issues };
  }

  const rawInstances: readonly unknown[] = raw.instances;
  const seenIds = new Set<string>();
  for (let index = 0; index < rawInstances.length; index += 1) {
    const record = rawInstances[index];
    if (!isRecord(record) || typeof record.id !== "string" || record.id.trim() === "") continue;
    if (seenIds.has(record.id)) {
      issues.push(issue("LAYOUT_DUPLICATE_ID", `$.instances[${index}].id`, `模块实例 id "${record.id}" 重复；id 必须唯一。`, record.id));
    } else {
      seenIds.add(record.id);
    }
  }

  const candidates: Candidate[] = [];
  for (let index = 0; index < rawInstances.length; index += 1) {
    const candidate = readCandidate(rawInstances[index], definition, `$.instances[${index}]`, issues, index);
    if (candidate !== null) candidates.push(candidate);
  }
  for (const candidate of candidates) appendBoundsAndFixedIssues(candidate, definition, issues);
  for (let left = 0; left < candidates.length; left += 1) {
    const a = candidates[left]!;
    const aRect = getStoreModuleRect(a.entry, a.instance);
    for (let right = left + 1; right < candidates.length; right += 1) {
      const b = candidates[right]!;
      const bRect = getStoreModuleRect(b.entry, b.instance);
      if (storeRectsOverlap(aRect, bRect)) {
        issues.push(issue("LAYOUT_OVERLAPS_MODULE", b.path, `模块 ${a.instance.id} 与模块 ${b.instance.id} 占地重叠。`, b.instance.id));
      }
    }
  }

  if (issues.length > 0) return { ok: false, snapshot: null, issues };
  const snapshot = canonicalizeStoreLayoutSnapshot({
    schemaVersion: STORE_LAYOUT_SCHEMA_VERSION,
    instances: candidates.map((candidate) => candidate.instance),
  });
  return { ok: true, snapshot, issues: [] };
}

/**
 * 校验把一个模块放到（或移动到）当前布局的合法性（草稿操作使用）。
 * `otherInstances` 是除被移动/旋转实例以外的当前实例；添加时传全部现有实例。
 * 与 validateStoreLayoutSnapshot 共用同一套规则，但只返回与这个模块相关的问题。
 */
export function validateStoreModulePlacement(
  instance: StoreModuleInstance,
  definition: StoreLayoutDefinition,
  otherInstances: readonly StoreModuleInstance[],
  options: StoreModulePlacementOptions = {},
): StoreLayoutIssue[] {
  const path = options.path ?? "$";
  const issues: StoreLayoutIssue[] = [];
  const candidate = readCandidate(instance, definition, path, issues, 0);
  if (candidate === null) return issues;
  appendBoundsAndFixedIssues(candidate, definition, issues);
  appendOverlapWithOthers(candidate, definition, otherInstances, issues, options.ignoreInstanceId);
  return issues;
}

// ---------------------------------------------------------------------------------------------
// default-store-layout.json 资源校验
// ---------------------------------------------------------------------------------------------

function readRect(raw: unknown, path: string, issues: StoreLayoutIssue[]): StoreRect | null {
  if (!isRecord(raw)) {
    issues.push(issue("LAYOUT_DEFINITION_INVALID_FIXED_REGION", path, "rect 必须是对象。"));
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
    if (ok) issues.push(issue("LAYOUT_DEFINITION_INVALID_FIXED_REGION", path, "rect 的 x/y 必须是整数，width/height 必须是正整数。"));
    return null;
  }
  return { x: raw.x, y: raw.y, width: raw.width, height: raw.height };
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

function isStringArray(value: unknown, minLength: number, maxLength: number = TAG_MAX_LENGTH): value is readonly string[] {
  return (
    Array.isArray(value) &&
    value.length >= minLength &&
    value.every((item) => typeof item === "string" && item.trim() !== "" && item.length <= maxLength)
  );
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
 * 解析并校验 default-store-layout.json（或内置镜像）。issues 为空时返回规范化 definition。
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
    issues.push(issue("LAYOUT_DEFINITION_UNSUPPORTED_SCHEMA", "$.schemaVersion", `default-store-layout.json schemaVersion 必须是 ${STORE_LAYOUT_DEFINITION_SCHEMA_VERSION}。`));
  }
  const gridSizeOk = raw.gridSize === GRID;
  if (!gridSizeOk) {
    issues.push(issue("LAYOUT_DEFINITION_GRID_MISMATCH", "$.gridSize", `布局网格固定为 ${GRID}px；got ${JSON.stringify(raw.gridSize)}。`));
  }

  let world: { width: number; height: number } | null = null;
  if (!isRecord(raw.world)) {
    issues.push(issue("LAYOUT_DEFINITION_INVALID_WORLD", "$.world", "world 必须是 { width, height } 对象。"));
  } else {
    const w = raw.world;
    for (const key of Object.keys(w)) {
      if (!WORLD_FIELDS.has(key)) issues.push(issue("LAYOUT_UNKNOWN_FIELD", `$.world.${key}`, `world 不允许未知字段 "${key}"。`));
    }
    if (
      !isPositiveInt(w.width) ||
      !isPositiveInt(w.height) ||
      w.width % GRID !== 0 ||
      w.height % GRID !== 0
    ) {
      issues.push(issue("LAYOUT_DEFINITION_INVALID_WORLD", "$.world", `world.width/height 必须是 ${GRID} 的正整数倍。`));
    } else {
      world = { width: w.width, height: w.height };
    }
  }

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
      const rect = readRect(record.rect, `${path}.rect`, issues);
      if (rect === null) ok = false;
      let accessPoint: StoreInteractionPoint | null = null;
      if (hasOwn(record, "accessPoint")) {
        const point = readInteractionPoint(record.accessPoint, `${path}.accessPoint`, issues, "LAYOUT_DEFINITION_INVALID_FIXED_REGION");
        if (point === null) ok = false;
        else accessPoint = point;
      }
      if (rect !== null && world !== null && (rect.x < 0 || rect.y < 0 || rect.x + rect.width > world.width || rect.y + rect.height > world.height)) {
        issues.push(issue("LAYOUT_DEFINITION_INVALID_FIXED_REGION", `${path}.rect`, `固定区域 ${String(record.id)} 超出世界 ${world.width}×${world.height}。`));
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
      const allowedForKind = kind === "shelf" ? SHELF_MODULE_FIELDS : kind === "decoration" ? DECORATION_MODULE_FIELDS : null;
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
      if (footprint === null) {
        ok = false;
      } else if (world !== null && (footprint.cellsX * GRID > world.width || footprint.cellsY * GRID > world.height)) {
        issues.push(issue("LAYOUT_DEFINITION_INVALID_FOOTPRINT", `${path}.footprint`, "footprint 超过世界尺寸，永远无法放置。"));
        ok = false;
      }
      if (typeof record.spriteAssetId !== "string" || record.spriteAssetId.trim() === "") {
        issues.push(issue("LAYOUT_DEFINITION_INVALID_MODULE", `${path}.spriteAssetId`, "spriteAssetId 必须是非空资源 ID 字符串（011E 前允许占位）。"));
        ok = false;
      }
      if (typeof record.rotatable !== "boolean") {
        issues.push(issue("LAYOUT_DEFINITION_INVALID_MODULE", `${path}.rotatable`, "rotatable 必须是布尔值。"));
        ok = false;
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
        if (ok && id !== null && kind !== null && footprint !== null && categories !== null && shelfContainerId !== null && point !== null && typeof record.displayName === "string" && typeof record.spriteAssetId === "string" && typeof record.rotatable === "boolean") {
          modules.push({
            id, kind, displayName: record.displayName, footprint, spriteAssetId: record.spriteAssetId, rotatable: record.rotatable,
            productCategories: categories, shelfContainerId, interactionPoint: point, tags: [], effects: [],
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
        if (ok && id !== null && kind !== null && footprint !== null && tags !== null && typeof record.displayName === "string" && typeof record.spriteAssetId === "string" && typeof record.rotatable === "boolean") {
          modules.push({
            id, kind, displayName: record.displayName, footprint, spriteAssetId: record.spriteAssetId, rotatable: record.rotatable,
            productCategories: [], shelfContainerId: null, interactionPoint: null, tags, effects,
          });
        }
      }
    }
  }

  let defaultLayout: StoreLayoutSnapshot | null = null;
  if (issues.length === 0 && world !== null) {
    const definitionWithoutDefault: StoreLayoutDefinition = {
      schemaVersion: STORE_LAYOUT_DEFINITION_SCHEMA_VERSION,
      gridSize: GRID,
      world,
      fixedRegions,
      modules,
      defaultLayout: { schemaVersion: STORE_LAYOUT_SCHEMA_VERSION, instances: [] },
    };
    defaultLayout = validateDefaultLayoutBlock(raw.defaultLayout, definitionWithoutDefault, issues);
  } else if (hasOwn(raw, "defaultLayout")) {
    issues.push(issue("LAYOUT_DEFINITION_INVALID_DEFAULT_LAYOUT", "$.defaultLayout", "布局资源其它部分存在错误，未继续校验 defaultLayout。"));
  }

  if (issues.length > 0 || world === null || defaultLayout === null) {
    return { definition: null, issues };
  }
  return {
    definition: {
      schemaVersion: STORE_LAYOUT_DEFINITION_SCHEMA_VERSION,
      gridSize: GRID,
      world,
      fixedRegions,
      modules,
      defaultLayout,
    },
    issues: [],
  };
}

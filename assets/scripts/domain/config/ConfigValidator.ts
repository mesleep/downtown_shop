import {EQUIPMENT_GROWTH_CATALOG} from "../shop/CheckoutDeviceCatalog";
import { parseCalendarConfig, type CalendarConfig } from "../time/GameCalendar";
import type { GameTime } from "../time/GameTime";
import {
  deriveExitsFromDoors,
  RegionRegistry,
  type CollisionHalfExtents,
  type DoorDefinition,
  type ExitDefinition,
  type InteractionPointDefinition,
  type ObstacleDefinition,
  type RegionDefinition,
  type RoadDefinition,
  type SpawnPointDefinition,
} from "../world/RegionDefinition";
import {
  getDoorClickRect,
  isDoorFacing,
  normalizeLegacyRegionDoors,
} from "../world/DoorPortal";
import type { WorldPosition } from "../world/WorldPosition";
import { GameConfigRegistry } from "./ConfigRegistry";
import {
  CONFIG_COLLECTION_NAMES,
  CONFIG_SCHEMA_VERSION,
  CONSULTATION_ANSWER_BONUS_MINUTES_DEFAULT,
  CONSULTATION_ANSWER_BONUS_MINUTES_LIMITS,
  CONSULTATION_PATIENCE_MINUTES_DEFAULT,
  CONSULTATION_PATIENCE_MINUTES_LIMITS,
  type BalanceDefinition,
  type CategoryDefinition,
  type ConfigCollectionName,
  type ConfigManifest,
  type EquipmentDefinition,
  type ItemDefinition,
  type ShopDefinition,
  type ShopLevelDefinition,
  type SupplierDefinition,
  type CustomerArchetypesConfig,
  type CustomerSpawnRulesConfig,
  type CustomerRoutesConfig,
  type CheckoutRulesConfig,
  type FinanceRulesConfig,
} from "./ConfigTypes";
import type { CustomerArchetype } from "../customer/CustomerSimulation";
import { parseCustomerRoutesConfig } from "../customer/CustomerRoutes";
import { parseEmployeesConfig } from "../employee/Employee";
import { validateGrowthRules } from "../shop/GrowthRules";
import { getBuiltinStoreLayoutDefinition } from "../layout/DefaultStoreLayout";
import { validateStoreLayoutResource } from "../layout/StoreLayoutRules";
import {
  STORE_LAYOUT_RESOURCE_NAME,
  type StoreLayoutDefinition,
  type StoreLayoutDiagnostic,
} from "../layout/StoreLayoutTypes";

export interface ConfigIssue {
  readonly collection: string;
  readonly recordId?: string;
  readonly fieldPath: string;
  readonly code: string;
  readonly message: string;
}

export class ConfigValidationError extends Error {
  public constructor(public readonly issues: readonly ConfigIssue[]) {
    super(
      ["配置校验失败：", ...issues.map(formatIssue)].join("\n"),
    );
    this.name = "ConfigValidationError";
  }
}

function formatIssue(issue: ConfigIssue): string {
  const record = issue.recordId === undefined ? "" : `[${issue.recordId}]`;
  return `- ${issue.collection}${record}.${issue.fieldPath} (${issue.code}): ${issue.message}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isId(value: unknown): value is string {
  return typeof value === "string" && /^[a-z][a-z0-9_]*$/.test(value);
}

function isNonNegativeSafeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function isPositiveSafeInteger(value: unknown): value is number {
  return isNonNegativeSafeInteger(value) && value > 0;
}

function isPositiveFinite(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

function isNonNegativeFinite(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function deepCloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

const SUPPORTED_COLLECTIONS = new Set<string>(CONFIG_COLLECTION_NAMES);
const SEASONS = new Set(["spring", "summer", "autumn", "winter"]);
const CONTENT_VERSION_PATTERN = /^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/;

/** 校验统一清单；未知/重复/缺失集合均明确拒绝。 */
export function validateConfigManifest(raw: unknown): ConfigManifest {
  const issues: ConfigIssue[] = [];
  const add = (fieldPath: string, code: string, message: string): void => {
    issues.push({ collection: "manifest", fieldPath, code, message });
  };
  if (!isRecord(raw)) {
    add("$", "INVALID_MANIFEST", "manifest.json 必须是对象。");
    throw new ConfigValidationError(issues);
  }
  if (raw.schemaVersion !== CONFIG_SCHEMA_VERSION) {
    add("schemaVersion", "UNSUPPORTED_SCHEMA_VERSION", `只支持 schemaVersion=${CONFIG_SCHEMA_VERSION}。`);
  }
  if (typeof raw.contentVersion !== "string" || !CONTENT_VERSION_PATTERN.test(raw.contentVersion)) {
    add("contentVersion", "INVALID_CONTENT_VERSION", "contentVersion 必须是形如 0.1.0 的语义版本字符串。");
  }
  const collections: ConfigCollectionName[] = [];
  if (!Array.isArray(raw.collections)) {
    add("collections", "INVALID_COLLECTIONS", "collections 必须是字符串数组。");
  } else {
    const seen = new Set<string>();
    for (let index = 0; index < raw.collections.length; index += 1) {
      const name = raw.collections[index];
      if (typeof name !== "string" || !SUPPORTED_COLLECTIONS.has(name)) {
        add(`collections[${index}]`, "UNKNOWN_COLLECTION", `未知或未注册的集合：${String(name)}。`);
        continue;
      }
      if (seen.has(name)) {
        add(`collections[${index}]`, "DUPLICATE_COLLECTION", `集合重复声明：${name}。`);
        continue;
      }
      seen.add(name);
      collections.push(name as ConfigCollectionName);
    }
    for (const required of CONFIG_COLLECTION_NAMES) {
      if (!seen.has(required)) {
        add("collections", "MISSING_COLLECTION", `缺少必要集合：${required}。`);
      }
    }
  }
  if (issues.length > 0) {
    throw new ConfigValidationError(issues);
  }
  return {
    schemaVersion: CONFIG_SCHEMA_VERSION,
    contentVersion: raw.contentVersion as string,
    collections,
  };
}

interface CollectionContext {
  readonly collection: string;
  readonly issues: ConfigIssue[];
}

function addIssue(
  context: CollectionContext,
  fieldPath: string,
  code: string,
  message: string,
  recordId?: string,
): void {
  context.issues.push(
    recordId === undefined
      ? { collection: context.collection, fieldPath, code, message }
      : { collection: context.collection, recordId, fieldPath, code, message },
  );
}

function unwrapCollection(
  context: CollectionContext,
  raw: unknown,
  dataKey: string,
): unknown {
  if (!isRecord(raw)) {
    addIssue(context, "$", "INVALID_COLLECTION", `${context.collection}.json 必须是对象。`);
    return undefined;
  }
  if (raw.schemaVersion !== CONFIG_SCHEMA_VERSION) {
    addIssue(context, "schemaVersion", "UNSUPPORTED_SCHEMA_VERSION", `只支持 schemaVersion=${CONFIG_SCHEMA_VERSION}。`);
  }
  if (!(dataKey in raw)) {
    addIssue(context, dataKey, "MISSING_FIELD", `缺少 ${dataKey} 字段。`);
    return undefined;
  }
  return raw[dataKey];
}

function requireRecord(
  context: CollectionContext,
  value: unknown,
  fieldPath: string,
  recordId?: string,
): Record<string, unknown> | undefined {
  if (!isRecord(value)) {
    addIssue(context, fieldPath, "INVALID_TYPE", "必须是对象。", recordId);
    return undefined;
  }
  return value;
}

function requireString(
  context: CollectionContext,
  record: Record<string, unknown>,
  field: string,
  recordId?: string,
): string | undefined {
  const value = record[field];
  if (!isNonEmptyString(value)) {
    addIssue(context, field, "INVALID_STRING", "必须是非空字符串。", recordId);
    return undefined;
  }
  return value;
}

function requireId(
  context: CollectionContext,
  record: Record<string, unknown>,
  field: string,
  recordId?: string,
): string | undefined {
  const value = record[field];
  if (!isId(value)) {
    addIssue(context, field, "INVALID_ID", "ID 必须匹配 /^[a-z][a-z0-9_]*$/。", recordId);
    return undefined;
  }
  return value;
}

function requireStringArray(
  context: CollectionContext,
  record: Record<string, unknown>,
  field: string,
  recordId?: string,
): string[] | undefined {
  const value = record[field];
  if (!Array.isArray(value) || value.some((entry) => !isNonEmptyString(entry))) {
    addIssue(context, field, "INVALID_STRING_ARRAY", "必须是非空字符串数组。", recordId);
    return undefined;
  }
  if (new Set(value).size !== value.length) {
    addIssue(context, field, "DUPLICATE_ARRAY_ENTRY", "数组内不得有重复值。", recordId);
    return undefined;
  }
  return [...value] as string[];
}

function requireIdArray(
  context: CollectionContext,
  record: Record<string, unknown>,
  field: string,
  recordId?: string,
): string[] | undefined {
  const value = record[field];
  if (!Array.isArray(value) || value.some((entry) => !isId(entry))) {
    addIssue(context, field, "INVALID_ID_ARRAY", "必须是合法 ID 字符串数组。", recordId);
    return undefined;
  }
  if (new Set(value).size !== value.length) {
    addIssue(context, field, "DUPLICATE_ARRAY_ENTRY", "引用数组内不得有重复 ID。", recordId);
    return undefined;
  }
  return [...value] as string[];
}

function requireEnumArray(
  context: CollectionContext,
  record: Record<string, unknown>,
  field: string,
  allowed: ReadonlySet<string>,
  recordId?: string,
): string[] | undefined {
  const value = record[field];
  if (!Array.isArray(value) || value.some((entry) => typeof entry !== "string" || !allowed.has(entry))) {
    addIssue(context, field, "INVALID_ENUM", `必须是 ${Array.from(allowed).join("/")} 组成的数组。`, recordId);
    return undefined;
  }
  if (new Set(value).size !== value.length) {
    addIssue(context, field, "DUPLICATE_ARRAY_ENTRY", "数组内不得有重复值。", recordId);
    return undefined;
  }
  return [...value] as string[];
}

function requirePosition(
  context: CollectionContext,
  value: unknown,
  fieldPath: string,
  recordId?: string,
): WorldPosition | undefined {
  if (!isRecord(value)) {
    addIssue(context, fieldPath, "INVALID_POSITION", "位置必须是 {x,y} 对象。", recordId);
    return undefined;
  }
  const { x, y } = value;
  if (typeof x !== "number" || typeof y !== "number" || !Number.isFinite(x) || !Number.isFinite(y)) {
    addIssue(context, fieldPath, "INVALID_POSITION", "位置 x/y 必须是有限数值。", recordId);
    return undefined;
  }
  return { x, y };
}

function requireInteger(
  context: CollectionContext,
  record: Record<string, unknown>,
  field: string,
  predicate: (value: unknown) => value is number,
  code: string,
  description: string,
  recordId?: string,
): number | undefined {
  const value = record[field];
  if (!predicate(value)) {
    addIssue(context, field, code, description, recordId);
    return undefined;
  }
  return value;
}

function parseBalance(raw: unknown): BalanceDefinition {
  const context: CollectionContext = { collection: "balance", issues: [] };
  const data = unwrapCollection(context, raw, "balance");
  if (isRecord(data)) {
    const initialTimeRecord = requireRecord(context, data.initialTime, "initialTime");
    let initialTime: GameTime | undefined;
    if (initialTimeRecord !== undefined) {
      const dayIndex = requireInteger(
        context, initialTimeRecord, "dayIndex", isNonNegativeSafeInteger,
        "INVALID_DAY_INDEX", "dayIndex 必须是非负安全整数。",
      );
      const minuteOfDay = requireInteger(
        context, initialTimeRecord, "minuteOfDay", isNonNegativeSafeInteger,
        "INVALID_TIME", "minuteOfDay 必须是非负安全整数。",
      );
      if (dayIndex !== undefined && minuteOfDay !== undefined) {
        initialTime = { dayIndex, minuteOfDay };
      }
    }
    let calendar: CalendarConfig | undefined;
    try {
      calendar = parseCalendarConfig(data.calendar);
    } catch (error: unknown) {
      addIssue(context, "calendar", "INVALID_CALENDAR", error instanceof Error ? error.message : String(error));
    }
    const realMs = requireInteger(
      context, data, "realMillisecondsPerGameMinute", isPositiveSafeInteger,
      "INVALID_TIME_SPEED", "每游戏分钟现实毫秒必须是正安全整数。",
    );
    if (realMs !== undefined && realMs > 3_600_000) {
      addIssue(context, "realMillisecondsPerGameMinute", "OUT_OF_RANGE", "每游戏分钟现实毫秒不得超过 3600000。");
    }
    const funds = requireInteger(
      context, data, "initialFundsCents", isNonNegativeSafeInteger,
      "INVALID_MONEY", "初始经营资金必须是非负安全整数分。",
    );
    const moveSpeed = data.moveSpeedUnitsPerSecond;
    if (!isPositiveFinite(moveSpeed) || moveSpeed > 10000) {
      addIssue(context, "moveSpeedUnitsPerSecond", "INVALID_MOVE_SPEED", "移动速度必须是 (0,10000] 的有限数。");
    }
    const tileSize = requireInteger(
      context, data, "tileSize", isPositiveSafeInteger,
      "INVALID_TILE_SIZE", "tileSize 必须是正整数。",
    );
    if (tileSize !== undefined && (tileSize < 8 || tileSize > 1024)) {
      addIssue(context, "tileSize", "OUT_OF_RANGE", "tileSize 必须在 8..1024 之间。");
    }
    const halfWidth = requireInteger(
      context, data, "collisionHalfWidth", isPositiveSafeInteger,
      "INVALID_COLLISION", "collisionHalfWidth 必须是正整数。",
    );
    const halfHeight = requireInteger(
      context, data, "collisionHalfHeight", isPositiveSafeInteger,
      "INVALID_COLLISION", "collisionHalfHeight 必须是正整数。",
    );
    if (tileSize !== undefined && halfWidth !== undefined && halfWidth * 2 > tileSize) {
      addIssue(context, "collisionHalfWidth", "OUT_OF_RANGE", "角色碰撞宽度不得超过基础地图网格。");
    }
    if (tileSize !== undefined && halfHeight !== undefined && halfHeight * 2 > tileSize) {
      addIssue(context, "collisionHalfHeight", "OUT_OF_RANGE", "角色碰撞高度不得超过基础地图网格。");
    }
    const initialRegionId = requireId(context, data, "initialRegionId");
    const initialSpawnId = requireId(context, data, "initialSpawnId");
    const initialRandomSeed = requireInteger(
      context, data, "initialRandomSeed", (value): value is number =>
        isPositiveSafeInteger(value) && value <= 0xffffffff,
      "INVALID_RANDOM_SEED", "initialRandomSeed 必须是 1..4294967295 的整数。",
    );
    if (
      calendar !== undefined && initialTime !== undefined && initialTime.minuteOfDay >= calendar.minutesPerDay
    ) {
      addIssue(context, "initialTime.minuteOfDay", "INVALID_TIME", "初始时间 minuteOfDay 超出日历分钟范围。");
    }
    if (
      context.issues.length === 0 &&
      calendar !== undefined && initialTime !== undefined && realMs !== undefined &&
      funds !== undefined && typeof moveSpeed === "number" && tileSize !== undefined &&
      halfWidth !== undefined && halfHeight !== undefined && initialRegionId !== undefined &&
      initialSpawnId !== undefined && initialRandomSeed !== undefined
    ) {
      return {
        initialTime,
        calendar,
        realMillisecondsPerGameMinute: realMs,
        initialFundsCents: funds,
        moveSpeedUnitsPerSecond: moveSpeed,
        tileSize,
        collisionHalfWidth: halfWidth,
        collisionHalfHeight: halfHeight,
        initialRegionId,
        initialSpawnId,
        initialRandomSeed,
      };
    }
  }
  throw new ConfigValidationError(context.issues);
}

function parseCategories(raw: unknown): CategoryDefinition[] {
  const context: CollectionContext = { collection: "categories", issues: [] };
  const data = unwrapCollection(context, raw, "categories");
  const records: CategoryDefinition[] = [];
  const seen = new Set<string>();
  if (!Array.isArray(data)) addIssue(context, "categories", "INVALID_COLLECTION", "categories 必须是数组。");
  else for (let index = 0; index < data.length; index += 1) {
    const record = requireRecord(context, data[index], `[${index}]`);
    if (record === undefined) continue;
    const id = requireId(context, record, "id", `[${index}]`);
    if (id !== undefined && seen.has(id)) addIssue(context, "id", "DUPLICATE_ID", `商品类别 ID 重复：${id}。`, id);
    if (id !== undefined) seen.add(id);
    const name = requireString(context, record, "name", id);
    const displayName = requireString(context, record, "displayName", id);
    const rawParent = record.parentId;
    let parentId: string | null = null;
    if (rawParent !== null) {
      if (!isId(rawParent)) addIssue(context, "parentId", "INVALID_CATEGORY_PARENT", "parentId 必须为 null 或合法分类 ID。", id);
      else parentId = rawParent;
    }
    if (parentId !== null && parentId === id) addIssue(context, "parentId", "CATEGORY_SELF_CYCLE", "分类不能以自身为父分类。", id);
    const sortOrder = requireInteger(context, record, "sortOrder", isNonNegativeSafeInteger, "INVALID_SORT_ORDER", "sortOrder 必须为非负安全整数。", id);
    if (id !== undefined && name !== undefined && displayName !== undefined && sortOrder !== undefined) records.push({ id, name, displayName, parentId, sortOrder });
  }
  const byId = new Map(records.map((r) => [r.id, r]));
  for (const r of records) {
    if (r.parentId === null) continue;
    if (!byId.has(r.parentId)) { addIssue(context, "parentId", "UNKNOWN_CATEGORY_PARENT", `父分类不存在：${r.parentId}。`, r.id); continue; }
    const parent = byId.get(r.parentId)!;
    if (parent.parentId !== null) addIssue(context, "parentId", "CATEGORY_TOO_DEEP", "当前仅支持两级分类，父分类必须为一级。", r.id);
    const walk = new Set<string>([r.id]); let cursor: CategoryDefinition | undefined = parent;
    while (cursor !== undefined) { if (walk.has(cursor.id)) { addIssue(context, "parentId", "CATEGORY_CYCLE", "分类父子关系存在循环。", r.id); break; } walk.add(cursor.id); cursor = cursor.parentId === null ? undefined : byId.get(cursor.parentId); }
  }
  if (context.issues.length > 0) throw new ConfigValidationError(context.issues);
  const rank = (r: CategoryDefinition): number => r.parentId === null
    ? r.sortOrder * 100000
    : (byId.get(r.parentId)?.sortOrder ?? 0) * 100000 + 1000 + r.sortOrder;
  return records.sort((a, b) => rank(a) - rank(b) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}
function parseItems(raw: unknown): ItemDefinition[] {
  const context: CollectionContext = { collection: "items", issues: [] };
  const data = unwrapCollection(context, raw, "items");
  const records: ItemDefinition[] = [];
  const seen = new Set<string>();
  if (!Array.isArray(data)) {
    addIssue(context, "items", "INVALID_COLLECTION", "items 必须是数组。");
  } else {
    for (let index = 0; index < data.length; index += 1) {
      const record = requireRecord(context, data[index], `[${index}]`);
      if (record === undefined) continue;
      const id = requireId(context, record, "id", `[${index}]`);
      if (id !== undefined && seen.has(id)) {
        addIssue(context, "id", "DUPLICATE_ID", `商品 ID 重复：${id}。`, id);
      }
      if (id !== undefined) seen.add(id);
      const name = requireString(context, record, "name", id);
      const categoryId = requireId(context, record, "categoryId", id);
      const tags = requireStringArray(context, record, "tags", id);
      const unit = requireString(context, record, "unit", id);
      const basePurchasePriceCents = requireInteger(
        context, record, "basePurchasePriceCents", isNonNegativeSafeInteger,
        "INVALID_MONEY", "进价必须是非负安全整数分。", id,
      );
      const referenceRetailPriceCents = requireInteger(
        context, record, "referenceRetailPriceCents", isNonNegativeSafeInteger,
        "INVALID_MONEY", "参考售价必须是非负安全整数分。", id,
      );
      const unlockShopLevel = requireInteger(
        context, record, "unlockShopLevel", isPositiveSafeInteger,
        "INVALID_SHOP_LEVEL", "解锁店铺等级必须是正整数。", id,
      );
      const requiredEquipmentIds = requireIdArray(context, record, "requiredEquipmentIds", id);
      const supplierIds = requireIdArray(context, record, "supplierIds", id);
      const shelfType = requireId(context, record, "shelfType", id);
      const shelfLifeDaysValue = record.shelfLifeDays;
      let shelfLifeDays: number | null | undefined;
      if (shelfLifeDaysValue === null) {
        shelfLifeDays = null;
      } else if (isPositiveSafeInteger(shelfLifeDaysValue)) {
        shelfLifeDays = shelfLifeDaysValue;
      } else {
        addIssue(context, "shelfLifeDays", "INVALID_QUANTITY", "保质期天数必须是 null 或正整数。", id);
      }
      const seasonTags = requireEnumArray(context, record, "seasonTags", SEASONS, id);
      const festivalIds = requireIdArray(context, record, "festivalIds", id);
      let assetKey: string | undefined;
      if (record.assetKey !== undefined) {
        if (isId(record.assetKey)) assetKey = record.assetKey;
        else addIssue(context, "assetKey", "INVALID_ID", "assetKey 若提供必须匹配 ID 格式。", id);
      }
      if (
        id !== undefined && name !== undefined && categoryId !== undefined && tags !== undefined &&
        unit !== undefined && basePurchasePriceCents !== undefined &&
        referenceRetailPriceCents !== undefined && unlockShopLevel !== undefined &&
        requiredEquipmentIds !== undefined && supplierIds !== undefined && shelfType !== undefined &&
        shelfLifeDays !== undefined && seasonTags !== undefined && festivalIds !== undefined
      ) {
        records.push({
          id, name, categoryId, tags, unit, basePurchasePriceCents, referenceRetailPriceCents,
          unlockShopLevel, requiredEquipmentIds, supplierIds, shelfType, shelfLifeDays, seasonTags,
          festivalIds, ...(assetKey === undefined ? {} : { assetKey }),
        });
      }
    }
  }
  if (context.issues.length > 0) throw new ConfigValidationError(context.issues);
  return records;
}

function parseSuppliers(raw: unknown): SupplierDefinition[] {
  const context: CollectionContext = { collection: "suppliers", issues: [] };
  const data = unwrapCollection(context, raw, "suppliers");
  const records: SupplierDefinition[] = [];
  const seen = new Set<string>();
  if (!Array.isArray(data)) {
    addIssue(context, "suppliers", "INVALID_COLLECTION", "suppliers 必须是数组。");
  } else {
    for (let index = 0; index < data.length; index += 1) {
      const record = requireRecord(context, data[index], `[${index}]`);
      if (record === undefined) continue;
      const id = requireId(context, record, "id", `[${index}]`);
      if (id !== undefined && seen.has(id)) addIssue(context, "id", "DUPLICATE_ID", `供应商 ID 重复：${id}。`, id);
      if (id !== undefined) seen.add(id);
      const name = requireString(context, record, "name", id);
      const regionId = requireId(context, record, "regionId", id);
      const interactionPointId = requireId(context, record, "interactionPointId", id);
      const itemIds = requireIdArray(context, record, "itemIds", id);
      if (id !== undefined && name !== undefined && regionId !== undefined &&
          interactionPointId !== undefined && itemIds !== undefined) {
        records.push({ id, name, regionId, interactionPointId, itemIds });
      }
    }
  }
  if (context.issues.length > 0) throw new ConfigValidationError(context.issues);
  return records;
}

function parseEquipment(raw: unknown): EquipmentDefinition[] {
  const context: CollectionContext = { collection: "equipment", issues: [] };
  const data = unwrapCollection(context, raw, "equipment");
  const records: EquipmentDefinition[] = [];
  const seen = new Set<string>();
  if (!Array.isArray(data)) {
    addIssue(context, "equipment", "INVALID_COLLECTION", "equipment 必须是数组。");
  } else {
    for (let index = 0; index < data.length; index += 1) {
      const record = requireRecord(context, data[index], `[${index}]`);
      if (record === undefined) continue;
      const id = requireId(context, record, "id", `[${index}]`);
      if (id !== undefined && seen.has(id)) addIssue(context, "id", "DUPLICATE_ID", `设备 ID 重复：${id}。`, id);
      if (id !== undefined) seen.add(id);
      const name = requireString(context, record, "name", id);
      const description = requireString(context, record, "description", id);
      if (id !== undefined && name !== undefined && description !== undefined) {
        records.push({ id, name, description });
      }
    }
  }
  if (context.issues.length > 0) throw new ConfigValidationError(context.issues);
  return records;
}

function parseShopLevels(raw: unknown): ShopLevelDefinition[] {
  const context: CollectionContext = { collection: "shop_levels", issues: [] };
  const data = unwrapCollection(context, raw, "shop_levels");
  const records: ShopLevelDefinition[] = [];
  const seen = new Set<number>();
  if (!Array.isArray(data)) {
    addIssue(context, "shop_levels", "INVALID_COLLECTION", "shop_levels 必须是数组。");
  } else {
    for (let index = 0; index < data.length; index += 1) {
      const record = requireRecord(context, data[index], `[${index}]`);
      if (record === undefined) continue;
      const level = requireInteger(
        context, record, "level", (value): value is number => isPositiveSafeInteger(value) && value <= 8,
        "INVALID_SHOP_LEVEL", "店铺等级必须是 1..8 的整数。", `[${index}]`,
      );
      if (level !== undefined && seen.has(level)) {
        addIssue(context, "level", "DUPLICATE_SHOP_LEVEL", `店铺等级重复：${level}。`, String(level));
      }
      if (level !== undefined) seen.add(level);
      const name = requireString(context, record, "name", level === undefined ? `[${index}]` : String(level));
      if (level !== undefined && name !== undefined) records.push({ level, name });
    }
  }
  if (context.issues.length > 0) throw new ConfigValidationError(context.issues);
  return records;
}

function parseShops(raw: unknown): ShopDefinition[] {
  const context: CollectionContext = { collection: "shops", issues: [] };
  const data = unwrapCollection(context, raw, "shops");
  const records: ShopDefinition[] = [];
  const seen = new Set<string>();
  if (!Array.isArray(data) || data.length === 0) {
    addIssue(context, "shops", "INVALID_COLLECTION", "shops 必须是非空数组。");
  } else {
    for (let index = 0; index < data.length; index += 1) {
      const record = requireRecord(context, data[index], `[${index}]`);
      if (record === undefined) continue;
      const id = requireId(context, record, "id", `[${index}]`);
      if (id !== undefined && seen.has(id)) {
        addIssue(context, "id", "DUPLICATE_ID", `门店 ID 重复：${id}。`, id);
      }
      if (id !== undefined) seen.add(id);
      const name = requireString(context, record, "name", id);
      const regionId = requireId(context, record, "regionId", id);
      const level = requireInteger(
        context, record, "level", (value): value is number => isPositiveSafeInteger(value) && value <= 8,
        "INVALID_SHOP_LEVEL", "门店等级必须是 1..8 的整数。", id,
      );
      const initialEquipmentIds = requireIdArray(context, record, "initialEquipmentIds", id);
      const warehouseContainerId = requireId(context, record, "warehouseContainerId", id);
      const shelfContainerIds = requireIdArray(context, record, "shelfContainerIds", id);
      if (shelfContainerIds !== undefined && shelfContainerIds.length === 0) {
        addIssue(context, "shelfContainerIds", "INVALID_COLLECTION", "至少需要一个货架容器。", id);
      }
      if (
        warehouseContainerId !== undefined && shelfContainerIds !== undefined &&
        shelfContainerIds.includes(warehouseContainerId)
      ) {
        addIssue(context, "shelfContainerIds", "DUPLICATE_CONTAINER_ID", "仓库容器 ID 不能与货架容器 ID 相同。", id);
      }
      const warehouseCapacity = requireInteger(
        context, record, "warehouseCapacity", isPositiveSafeInteger,
        "INVALID_CAPACITY", "仓库容量必须是正安全整数。", id,
      );
      const shelfCapacity = requireInteger(
        context, record, "shelfCapacity", isPositiveSafeInteger,
        "INVALID_CAPACITY", "单个货架容量必须是正安全整数。", id,
      );
      const retailPriceMinCents = requireInteger(
        context, record, "retailPriceMinCents", isPositiveSafeInteger,
        "INVALID_MONEY", "最低零售价必须是正安全整数分。", id,
      );
      const retailPriceMaxCents = requireInteger(
        context, record, "retailPriceMaxCents", isPositiveSafeInteger,
        "INVALID_MONEY", "最高零售价必须是正安全整数分。", id,
      );
      if (
        retailPriceMinCents !== undefined && retailPriceMaxCents !== undefined &&
        retailPriceMinCents > retailPriceMaxCents
      ) {
        addIssue(context, "retailPriceMaxCents", "INVALID_PRICE_BOUNDS", "最高零售价不得低于最低零售价。", id);
      }
      if (
        id !== undefined && name !== undefined && regionId !== undefined && level !== undefined &&
        initialEquipmentIds !== undefined && warehouseContainerId !== undefined &&
        shelfContainerIds !== undefined && warehouseCapacity !== undefined && shelfCapacity !== undefined &&
        retailPriceMinCents !== undefined && retailPriceMaxCents !== undefined
      ) {
        records.push({
          id, name, regionId, level, initialEquipmentIds, warehouseContainerId, shelfContainerIds,
          warehouseCapacity, shelfCapacity, retailPriceMinCents, retailPriceMaxCents,
        });
      }
    }
  }
  if (context.issues.length > 0) throw new ConfigValidationError(context.issues);
  return records;
}

const DOOR_CONFIG_FIELDS: ReadonlySet<string> = new Set([
  "id",
  "x",
  "y",
  "width",
  "height",
  "facing",
  "artId",
  "prompt",
  "targetRegionId",
  "targetSpawnId",
  "targetDoorId",
  "interactionRadius",
  "enabled",
]);

const ROAD_CONFIG_FIELDS: ReadonlySet<string> = new Set([
  "id",
  "displayName",
  "x",
  "y",
  "width",
  "height",
]);

/** TASK-012A/B：新增结构（roads/doors）字段集合严格，未知字段显式报错而不是静默忽略。 */
function rejectUnknownFields(
  context: CollectionContext,
  record: Record<string, unknown>,
  allowed: ReadonlySet<string>,
  fieldPath: string,
  recordId: string,
): void {
  for (const key of Object.keys(record)) {
    if (!allowed.has(key)) {
      addIssue(context, `${fieldPath}.${key}`, "UNKNOWN_FIELD", `不支持的字段 ${key}。`, recordId);
    }
  }
}

function parseRoadConfig(
  context: CollectionContext,
  raw: unknown,
  index: number,
  regionId: string,
  worldWidth: number | undefined,
  worldHeight: number | undefined,
): RoadDefinition | undefined {
  const path = `roads[${index}]`;
  const record = requireRecord(context, raw, path, regionId);
  if (record === undefined) return undefined;
  rejectUnknownFields(context, record, ROAD_CONFIG_FIELDS, path, regionId);
  const id = requireId(context, record, "id", regionId);
  const displayName = requireString(context, record, "displayName", regionId);
  const x = record.x;
  const y = record.y;
  const width = record.width;
  const height = record.height;
  if (!isNonNegativeSafeInteger(x)) {
    addIssue(context, `${path}.x`, "INVALID_POSITION", "x 必须是非负安全整数。", regionId);
  }
  if (!isNonNegativeSafeInteger(y)) {
    addIssue(context, `${path}.y`, "INVALID_POSITION", "y 必须是非负安全整数。", regionId);
  }
  if (!isPositiveSafeInteger(width)) {
    addIssue(context, `${path}.width`, "INVALID_SIZE", "width 必须是正安全整数。", regionId);
  }
  if (!isPositiveSafeInteger(height)) {
    addIssue(context, `${path}.height`, "INVALID_SIZE", "height 必须是正安全整数。", regionId);
  }
  if (
    id === undefined ||
    displayName === undefined ||
    !isNonNegativeSafeInteger(x) ||
    !isNonNegativeSafeInteger(y) ||
    !isPositiveSafeInteger(width) ||
    !isPositiveSafeInteger(height)
  ) {
    return undefined;
  }
  if (
    worldWidth !== undefined &&
    worldHeight !== undefined &&
    (x + width > worldWidth || y + height > worldHeight)
  ) {
    addIssue(context, path, "ROAD_OUT_OF_BOUNDS", `道路 ${id} 超出地图范围。`, regionId);
    return undefined;
  }
  return { id, displayName, x, y, width, height };
}

function parseDoorConfig(
  context: CollectionContext,
  raw: unknown,
  index: number,
  regionId: string,
  worldWidth: number | undefined,
  worldHeight: number | undefined,
): DoorDefinition | undefined {
  const path = `doors[${index}]`;
  const record = requireRecord(context, raw, path, regionId);
  if (record === undefined) return undefined;
  rejectUnknownFields(context, record, DOOR_CONFIG_FIELDS, path, regionId);
  const id = requireId(context, record, "id", regionId);
  const x = record.x;
  const y = record.y;
  const width = record.width;
  const height = record.height;
  const facing = record.facing;
  const artId = requireString(context, record, "artId", regionId);
  const prompt = requireString(context, record, "prompt", regionId);
  const targetRegionId = requireId(context, record, "targetRegionId", regionId);
  const targetSpawnId = requireId(context, record, "targetSpawnId", regionId);
  const targetDoorId = requireId(context, record, "targetDoorId", regionId);
  const interactionRadius = record.interactionRadius;
  const enabled = record.enabled;
  if (!isNonNegativeFinite(x)) {
    addIssue(context, `${path}.x`, "INVALID_POSITION", "x 必须是非负有限数。", regionId);
  }
  if (!isNonNegativeFinite(y)) {
    addIssue(context, `${path}.y`, "INVALID_POSITION", "y 必须是非负有限数。", regionId);
  }
  if (!isPositiveSafeInteger(width)) {
    addIssue(context, `${path}.width`, "INVALID_SIZE", "width 必须是正安全整数。", regionId);
  }
  if (!isPositiveSafeInteger(height)) {
    addIssue(context, `${path}.height`, "INVALID_SIZE", "height 必须是正安全整数。", regionId);
  }
  if (!isDoorFacing(facing)) {
    addIssue(context, `${path}.facing`, "INVALID_ENUM", "facing 必须是 up/down/left/right。", regionId);
  }
  if (!isPositiveSafeInteger(interactionRadius)) {
    addIssue(context, `${path}.interactionRadius`, "INVALID_RADIUS", "interactionRadius 必须是正安全整数。", regionId);
  }
  if (typeof enabled !== "boolean") {
    addIssue(context, `${path}.enabled`, "INVALID_TYPE", "enabled 必须是布尔值。", regionId);
  }
  if (
    id === undefined ||
    artId === undefined ||
    prompt === undefined ||
    targetRegionId === undefined ||
    targetSpawnId === undefined ||
    targetDoorId === undefined ||
    !isNonNegativeFinite(x) ||
    !isNonNegativeFinite(y) ||
    !isPositiveSafeInteger(width) ||
    !isPositiveSafeInteger(height) ||
    !isDoorFacing(facing) ||
    !isPositiveSafeInteger(interactionRadius) ||
    typeof enabled !== "boolean"
  ) {
    return undefined;
  }
  const door: DoorDefinition = {
    id,
    x,
    y,
    width,
    height,
    facing,
    artId,
    prompt,
    targetRegionId,
    targetSpawnId,
    targetDoorId,
    interactionRadius,
    enabled,
  };
  if (worldWidth !== undefined && worldHeight !== undefined) {
    const clickRect = getDoorClickRect(door);
    if (
      clickRect.x < -1e-9 ||
      clickRect.y < -1e-9 ||
      clickRect.x + clickRect.width > worldWidth + 1e-9 ||
      clickRect.y + clickRect.height > worldHeight + 1e-9
    ) {
      addIssue(context, path, "DOOR_OUT_OF_BOUNDS", `门 ${id} 的可点击区域超出地图范围。`, regionId);
      return undefined;
    }
  }
  return door;
}

interface RawRegionDraft {
  readonly regionId: string;
  readonly exits: readonly ExitDefinition[];
  readonly doors?: readonly DoorDefinition[];
  readonly spawns: readonly SpawnPointDefinition[];
  /** 其余已通过结构校验的区域字段；仅在字段齐全时填入，用于配对完成后组装最终区域。 */
  readonly base?: {
    readonly id: string;
    readonly displayName: string;
    readonly sceneName: string;
    readonly gridWidth: number;
    readonly gridHeight: number;
    readonly obstacles: ObstacleDefinition[];
    readonly roads: RoadDefinition[];
    readonly spawns: SpawnPointDefinition[];
    readonly interactions: InteractionPointDefinition[];
  };
}

function parseLocations(raw: unknown, balance: BalanceDefinition): RegionRegistry {
  const context: CollectionContext = { collection: "locations", issues: [] };
  const data = unwrapCollection(context, raw, "locations");
  const regions: RegionDefinition[] = [];
  const drafts: RawRegionDraft[] = [];
  const collision: CollisionHalfExtents = {
    halfWidth: balance.collisionHalfWidth,
    halfHeight: balance.collisionHalfHeight,
  };
  if (!Array.isArray(data)) {
    addIssue(context, "locations", "INVALID_COLLECTION", "locations 必须是数组。");
  } else {
    for (let regionIndex = 0; regionIndex < data.length; regionIndex += 1) {
      const rawRegion = requireRecord(context, data[regionIndex], `[${regionIndex}]`);
      if (rawRegion === undefined) continue;
      const id = requireId(context, rawRegion, "id", `[${regionIndex}]`);
      const recordId = id ?? `[${regionIndex}]`;
      const displayName = requireString(context, rawRegion, "displayName", recordId);
      const sceneName = requireString(context, rawRegion, "sceneName", recordId);
      const gridWidth = requireInteger(
        context, rawRegion, "gridWidth", isPositiveSafeInteger,
        "INVALID_MAP_SIZE", "gridWidth 必须是正整数。", recordId,
      );
      const gridHeight = requireInteger(
        context, rawRegion, "gridHeight", isPositiveSafeInteger,
        "INVALID_MAP_SIZE", "gridHeight 必须是正整数。", recordId,
      );
      const worldWidth = gridWidth === undefined ? undefined : gridWidth * balance.tileSize;
      const worldHeight = gridHeight === undefined ? undefined : gridHeight * balance.tileSize;
      const obstacles: ObstacleDefinition[] = [];
      if (!Array.isArray(rawRegion.obstacles)) {
        addIssue(context, "obstacles", "INVALID_COLLECTION", "obstacles 必须是数组。", recordId);
      } else {
        for (let index = 0; index < rawRegion.obstacles.length; index += 1) {
          const obstacle = requireRecord(context, rawRegion.obstacles[index], `obstacles[${index}]`, recordId);
          if (obstacle === undefined) continue;
          const obstacleId = requireId(context, obstacle, "id", recordId);
          const path = `obstacles[${index}]`;
          const x = obstacle.x;
          const y = obstacle.y;
          const width = obstacle.width;
          const height = obstacle.height;
          const kind = requireString(context, obstacle, "kind", recordId);
          if (!isNonNegativeFinite(x)) addIssue(context, `${path}.x`, "INVALID_POSITION", "x 必须是非负有限数。", recordId);
          if (!isNonNegativeFinite(y)) addIssue(context, `${path}.y`, "INVALID_POSITION", "y 必须是非负有限数。", recordId);
          if (!isPositiveFinite(width)) addIssue(context, `${path}.width`, "INVALID_SIZE", "width 必须是正有限数。", recordId);
          if (!isPositiveFinite(height)) addIssue(context, `${path}.height`, "INVALID_SIZE", "height 必须是正有限数。", recordId);
          let displayNameValue: string | undefined;
          if (obstacle.displayName !== undefined) {
            if (isNonEmptyString(obstacle.displayName)) displayNameValue = obstacle.displayName;
            else addIssue(context, `${path}.displayName`, "INVALID_STRING", "displayName 必须是非空字符串。", recordId);
          }
          if (
            obstacleId !== undefined && isNonNegativeFinite(x) && isNonNegativeFinite(y) &&
            isPositiveFinite(width) && isPositiveFinite(height) && kind !== undefined
          ) {
            obstacles.push({
              id: obstacleId, x, y, width, height, kind,
              ...(displayNameValue === undefined ? {} : { displayName: displayNameValue }),
            });
          }
        }
      }
      const roads: RoadDefinition[] = [];
      if (rawRegion.roads !== undefined) {
        if (!Array.isArray(rawRegion.roads)) {
          addIssue(context, "roads", "INVALID_COLLECTION", "roads 必须是数组。", recordId);
        } else {
          for (let index = 0; index < rawRegion.roads.length; index += 1) {
            const road = parseRoadConfig(
              context, rawRegion.roads[index], index, recordId, worldWidth, worldHeight,
            );
            if (road !== undefined) roads.push(road);
          }
        }
      }
      const spawns: SpawnPointDefinition[] = [];
      if (!Array.isArray(rawRegion.spawns) || rawRegion.spawns.length === 0) {
        addIssue(context, "spawns", "INVALID_SPAWNS", "spawns 必须是非空数组。", recordId);
      } else {
        for (let index = 0; index < rawRegion.spawns.length; index += 1) {
          const spawn = requireRecord(context, rawRegion.spawns[index], `spawns[${index}]`, recordId);
          if (spawn === undefined) continue;
          const spawnId = requireId(context, spawn, "id", recordId);
          const position = requirePosition(context, spawn.position, `spawns[${index}].position`, recordId);
          if (spawnId !== undefined && position !== undefined) spawns.push({ id: spawnId, position });
        }
      }
      // TASK-012B：doors 是新结构；旧版 exits 仅在没有 doors 字段时兼容读取并规范化为 doors。
      const hasDoorsField = rawRegion.doors !== undefined;
      const hasExitsField = rawRegion.exits !== undefined;
      let doorRecords: DoorDefinition[] | undefined;
      let legacyExitRecords: ExitDefinition[] | undefined;
      if (hasDoorsField && hasExitsField) {
        addIssue(
          context, "exits", "CONFLICTING_PORTAL_SOURCE",
          "doors 与旧版 exits 不能同时声明；请只保留 doors。", recordId,
        );
      }
      if (hasDoorsField) {
        doorRecords = [];
        if (!Array.isArray(rawRegion.doors)) {
          addIssue(context, "doors", "INVALID_COLLECTION", "doors 必须是数组。", recordId);
        } else {
          for (let index = 0; index < rawRegion.doors.length; index += 1) {
            const door = parseDoorConfig(
              context, rawRegion.doors[index], index, recordId, worldWidth, worldHeight,
            );
            if (door !== undefined) doorRecords.push(door);
          }
        }
      } else if (hasExitsField) {
        legacyExitRecords = [];
        if (!Array.isArray(rawRegion.exits)) {
          addIssue(context, "exits", "INVALID_COLLECTION", "exits 必须是数组。", recordId);
        } else {
          for (let index = 0; index < rawRegion.exits.length; index += 1) {
            const exit = requireRecord(context, rawRegion.exits[index], `exits[${index}]`, recordId);
            if (exit === undefined) continue;
            const path = `exits[${index}]`;
            const exitId = requireId(context, exit, "id", recordId);
            const position = requirePosition(context, exit.position, `${path}.position`, recordId);
            const interactionRadius = exit.interactionRadius;
            const exitDisplayName = requireString(context, exit, "displayName", recordId);
            const targetRegionId = requireId(context, exit, "targetRegionId", recordId);
            const targetSpawnId = requireId(context, exit, "targetSpawnId", recordId);
            if (!isPositiveFinite(interactionRadius)) {
              addIssue(context, `${path}.interactionRadius`, "INVALID_RADIUS", "interactionRadius 必须是正有限数。", recordId);
            }
            if (
              exitId !== undefined && position !== undefined && isPositiveFinite(interactionRadius) &&
              exitDisplayName !== undefined && targetRegionId !== undefined && targetSpawnId !== undefined
            ) {
              legacyExitRecords.push({
                id: exitId, position, interactionRadius, displayName: exitDisplayName,
                targetRegionId, targetSpawnId,
              });
            }
          }
        }
      } else {
        addIssue(context, "doors", "INVALID_COLLECTION", "必须提供 doors 数组（旧版地图可改用 exits）。", recordId);
      }
      const interactions: InteractionPointDefinition[] = [];
      if (!Array.isArray(rawRegion.interactions)) {
        addIssue(context, "interactions", "INVALID_COLLECTION", "interactions 必须是数组。", recordId);
      } else {
        for (let index = 0; index < rawRegion.interactions.length; index += 1) {
          const interaction = requireRecord(context, rawRegion.interactions[index], `interactions[${index}]`, recordId);
          if (interaction === undefined) continue;
          const path = `interactions[${index}]`;
          const interactionId = requireId(context, interaction, "id", recordId);
          const type = requireId(context, interaction, "type", recordId);
          const position = requirePosition(context, interaction.position, `${path}.position`, recordId);
          const interactionRadius = interaction.interactionRadius;
          const interactionDisplayName = requireString(context, interaction, "displayName", recordId);
          if (!isPositiveFinite(interactionRadius)) {
            addIssue(context, `${path}.interactionRadius`, "INVALID_RADIUS", "interactionRadius 必须是正有限数。", recordId);
          }
          if (
            interactionId !== undefined && type !== undefined && position !== undefined &&
            isPositiveFinite(interactionRadius) && interactionDisplayName !== undefined
          ) {
            interactions.push({
              id: interactionId, type, position, interactionRadius, displayName: interactionDisplayName,
            });
          }
        }
      }
      if (id !== undefined) {
        drafts.push({
          regionId: id,
          exits: legacyExitRecords ?? [],
          ...(doorRecords === undefined ? {} : { doors: doorRecords }),
          spawns,
          ...(displayName !== undefined && sceneName !== undefined &&
              gridWidth !== undefined && gridHeight !== undefined
            ? {
                base: {
                  id, displayName, sceneName, gridWidth, gridHeight,
                  obstacles, roads, spawns, interactions,
                },
              }
            : {}),
        });
      }
    }
  }
  // 整张地图一起做旧版 exits 配对（跨区域反查），得到每个区域最终的 doors。
  const draftNormalization = normalizeLegacyRegionDoors(
    drafts.map((draft) => ({
      id: draft.regionId,
      exits: draft.exits,
      ...(draft.doors === undefined ? {} : { doors: draft.doors }),
      spawns: draft.spawns,
    })),
  );
  if (!draftNormalization.ok) {
    for (const issue of draftNormalization.issues) {
      addIssue(
        context,
        issue.exitId === undefined ? "exits" : `exits.${issue.exitId}`,
        "INVALID_LEGACY_EXIT_PAIRING",
        issue.message,
        issue.regionId,
      );
    }
  }
  const doorsByRegionId = draftNormalization.ok ? draftNormalization.doorsByRegionId : new Map<string, readonly DoorDefinition[]>();
  if (context.issues.length > 0) throw new ConfigValidationError(context.issues);
  const regionDisplayNames = new Map<string, string>();
  for (const draft of drafts) {
    if (draft.base !== undefined) regionDisplayNames.set(draft.base.id, draft.base.displayName);
  }
  // 配对完成后再组装最终区域：doors 来自规范化结果，exits 是 doors 的兼容派生视图。
  for (const draft of drafts) {
    const base = draft.base;
    if (base === undefined) continue;
    const regionDoors = [...(doorsByRegionId.get(draft.regionId) ?? [])];
    regions.push({
      id: base.id,
      displayName: base.displayName,
      sceneName: base.sceneName,
      gridWidth: base.gridWidth,
      gridHeight: base.gridHeight,
      tileSize: balance.tileSize,
      collision,
      obstacles: base.obstacles,
      spawns: base.spawns,
      doors: regionDoors,
      exits: deriveExitsFromDoors(regionDoors, (targetRegionId) => regionDisplayNames.get(targetRegionId)),
      roads: base.roads,
      interactions: base.interactions,
    });
  }
  try {
    return new RegionRegistry(regions);
  } catch (error: unknown) {
    addIssue(context, "$", "INVALID_REGION_REGISTRY", error instanceof Error ? error.message : String(error));
    throw new ConfigValidationError(context.issues);
  }
}

/**
 * 纯函数校验入口：manifest + 原始集合（unknown）→ 只读注册表。
 * 任何结构/版本/引用错误都抛 ConfigValidationError，绝不返回残缺注册表。
 */
function parseCustomerArchetypes(raw: unknown): CustomerArchetypesConfig {
  const issues: ConfigIssue[] = [];
  const bad = (path: string, message: string): void => { issues.push({ collection: "customer_archetypes", fieldPath: path, code: "INVALID_CUSTOMER_ARCHETYPE", message }); };
  if (!isRecord(raw) || raw.schemaVersion !== 1 || !Array.isArray(raw.archetypes)) { bad("$", "customer_archetypes 必须是 schemaVersion=1 且含 archetypes 数组的对象。"); throw new ConfigValidationError(issues); }
  const seen = new Set<string>(); const records: CustomerArchetype[] = [];
  const posInt = (r: Record<string, unknown>, k: string, p: string): number => { const v = r[k]; if (typeof v !== "number" || !Number.isSafeInteger(v) || v <= 0) { bad(p + "." + k, "必须为正安全整数。"); return 1; } return v; };
  raw.archetypes.forEach((item, i) => {
    const p = `archetypes[${i}]`; if (!isRecord(item)) { bad(p, "必须为对象。"); return; }
    const id = item.id, name = item.displayName;
    if (!isId(id)) { bad(p + ".id", "非法ID。"); return; } if (seen.has(id)) { bad(p + ".id", "顾客原型ID重复。"); return; } seen.add(id);
    if (!isNonEmptyString(name)) bad(p + ".displayName", "名称必须非空。");
    const spawnWeight = posInt(item, "spawnWeight", p);
    const budgetMinCents = posInt(item, "budgetMinCents", p), budgetMaxCents = posInt(item, "budgetMaxCents", p);
    const purchaseQuantityMin = posInt(item, "purchaseQuantityMin", p), purchaseQuantityMax = posInt(item, "purchaseQuantityMax", p);
    const priceToleranceMinBps = posInt(item, "priceToleranceMinBps", p), priceToleranceMaxBps = posInt(item, "priceToleranceMaxBps", p);
    const browsingMinutesMin = posInt(item, "browsingMinutesMin", p), browsingMinutesMax = posInt(item, "browsingMinutesMax", p);
    const patienceMinutesMin = posInt(item, "patienceMinutesMin", p), patienceMinutesMax = posInt(item, "patienceMinutesMax", p);
    if (budgetMinCents > budgetMaxCents) bad(p + ".budgetMinCents", "预算下限大于上限。");
    if (purchaseQuantityMin > purchaseQuantityMax) bad(p + ".purchaseQuantityMin", "数量下限大于上限。");
    if (priceToleranceMinBps > priceToleranceMaxBps) bad(p + ".priceToleranceMinBps", "容忍度下限大于上限。");
    if (browsingMinutesMin > browsingMinutesMax) bad(p + ".browsingMinutesMin", "浏览时间下限大于上限。");
    if (patienceMinutesMin > patienceMinutesMax || patienceMinutesMin < browsingMinutesMin) bad(p + ".patienceMinutesMin", "耐心时间范围非法或小于浏览时间。");
    if (!isRecord(item.preferredCategoryWeights) || Object.entries(item.preferredCategoryWeights).length === 0) { bad(p + ".preferredCategoryWeights", "至少配置一个正类别权重。"); }
    const weights: Record<string, number> = {};
    if (isRecord(item.preferredCategoryWeights)) for (const [k, v] of Object.entries(item.preferredCategoryWeights)) { if (!(idWeightOk(k) && typeof v === "number" && Number.isSafeInteger(v) && v > 0)) bad(p + ".preferredCategoryWeights." + k, "类别ID/权重非法。"); else weights[k] = v; }
    let scanPaymentPreferenceBps: number | undefined;
    if (item.scanPaymentPreferenceBps !== undefined) {
      if (typeof item.scanPaymentPreferenceBps !== "number" || !Number.isSafeInteger(item.scanPaymentPreferenceBps) || item.scanPaymentPreferenceBps < 0 || item.scanPaymentPreferenceBps > 10000) bad(p + ".scanPaymentPreferenceBps", "扫码偏好基点必须为0..10000整数。");
      else scanPaymentPreferenceBps = item.scanPaymentPreferenceBps;
    }
    records.push({ id, displayName: String(name), spawnWeight, budgetMinCents, budgetMaxCents, preferredCategoryWeights: weights, purchaseQuantityMin, purchaseQuantityMax, priceToleranceMinBps: priceToleranceMinBps, priceToleranceMaxBps, browsingMinutesMin, browsingMinutesMax, patienceMinutesMin, patienceMinutesMax, ...(scanPaymentPreferenceBps === undefined ? {} : { scanPaymentPreferenceBps }) });
  });
  if (records.length === 0) bad("archetypes", "至少一个可生成原型。");
  if (issues.length > 0) throw new ConfigValidationError(issues);
  return { schemaVersion: 1, archetypes: records };
}
function idWeightOk(id: string): boolean { return /^category_[a-z0-9_]+$/.test(id); }
function parseCustomerSpawnRules(raw: unknown): CustomerSpawnRulesConfig {
  const issues: ConfigIssue[] = []; const bad = (p: string, m: string): void => { issues.push({ collection: "customer_spawn_rules", fieldPath: p, code: "INVALID_CUSTOMER_SPAWN_RULES", message: m }); };
  if (!isRecord(raw) || raw.schemaVersion !== 1) { bad("$", "schemaVersion 必须为1。"); throw new ConfigValidationError(issues); }
  const int = (k: string, min: number, max: number): number => { const v = raw[k]; if (typeof v !== "number" || !Number.isSafeInteger(v) || v < min || v > max) { bad(k, "整数范围非法。"); return min; } return v; };
  // TASK-008D 新增字段缺省时按默认值解释：保持 v1 内容向后兼容，显式给出时严格校验范围。
  const optionalInt = (k: string, min: number, max: number, fallback: number): number => {
    if (raw[k] === undefined) return fallback;
    return int(k, min, max);
  };
  if (!isId(raw.shopId)) bad("shopId", "非法门店ID。");
  const checkIntervalMinutes = int("checkIntervalMinutes", 1, 1440), spawnProbabilityBps = int("spawnProbabilityBps", 0, 10000);
  const maxActiveCustomers = int("maxActiveCustomers", 1, 1000), visitStartMinuteOfDay = int("visitStartMinuteOfDay", 0, 1439), visitEndMinuteOfDay = int("visitEndMinuteOfDay", 1, 1440), maxSpawnPerCheck = int("maxSpawnPerCheck", 1, 1000);
  const consultationPatienceMinutes = optionalInt("consultationPatienceMinutes", CONSULTATION_PATIENCE_MINUTES_LIMITS.min, CONSULTATION_PATIENCE_MINUTES_LIMITS.max, CONSULTATION_PATIENCE_MINUTES_DEFAULT);
  const consultationAnswerBonusMinutes = optionalInt("consultationAnswerBonusMinutes", CONSULTATION_ANSWER_BONUS_MINUTES_LIMITS.min, CONSULTATION_ANSWER_BONUS_MINUTES_LIMITS.max, CONSULTATION_ANSWER_BONUS_MINUTES_DEFAULT);
  if (visitStartMinuteOfDay >= visitEndMinuteOfDay) bad("visitStartMinuteOfDay", "生成时段起必须早于止。");
  if (issues.length > 0) throw new ConfigValidationError(issues);
  return { schemaVersion: 1, shopId: String(raw.shopId), checkIntervalMinutes, spawnProbabilityBps, maxActiveCustomers, visitStartMinuteOfDay, visitEndMinuteOfDay, maxSpawnPerCheck, consultationPatienceMinutes, consultationAnswerBonusMinutes };
}
function parseCheckoutRules(raw: unknown): CheckoutRulesConfig {
  const issues: ConfigIssue[] = [];
  const bad = (path: string, message: string): void => { issues.push({ collection: "checkout_rules", fieldPath: path, code: "INVALID_CHECKOUT_RULES", message }); };
  if (!isRecord(raw) || raw.schemaVersion !== 1) { bad("$", "schemaVersion 必须为1。"); throw new ConfigValidationError(issues); }
  const minutes = (key: string): number => {
    const value = raw[key];
    if (typeof value !== "number" || !Number.isSafeInteger(value) || value <= 0 || value > 1440) { bad(key, "必须为1..1440的安全整数游戏分钟。"); return 12; }
    return value;
  };
  const cashServiceMinutes = minutes("cashServiceMinutes"); const scanServiceMinutes = minutes("scanServiceMinutes");
  if (!isId(raw.scanEquipmentId)) bad("scanEquipmentId", "非法设备ID。");
  if (typeof raw.allowScanFallbackToCash !== "boolean") bad("allowScanFallbackToCash", "必须为布尔值。");
  if (issues.length > 0) throw new ConfigValidationError(issues);
  return { schemaVersion: 1, cashServiceMinutes, scanServiceMinutes, scanEquipmentId: String(raw.scanEquipmentId), allowScanFallbackToCash: raw.allowScanFallbackToCash as boolean };
}
function parseFinanceRules(raw: unknown): FinanceRulesConfig {
  const issues: ConfigIssue[] = [];
  const bad = (path: string, message: string): void => { issues.push({ collection: "finance_rules", fieldPath: path, code: "INVALID_FINANCE_RULES", message }); };
  if (!isRecord(raw) || raw.schemaVersion !== 1) { bad("$", "schemaVersion 必须为1。"); throw new ConfigValidationError(issues); }
  const positive = (key: string, max = 100000000): number => {
    const v = raw[key]; if (typeof v !== "number" || !Number.isSafeInteger(v) || v <= 0 || v > max) { bad(key, "必须为正安全整数。"); return 1; } return v;
  };
  const employeeDailyWageCents = positive("employeeDailyWageCents"); const dailyRentCents = positive("dailyRentCents");
  const minute = (key: string): number => { const v = raw[key]; if (typeof v !== "number" || !Number.isSafeInteger(v) || v < 0 || v >= 1440) { bad(key, "必须为0..1439游戏分钟。"); return 0; } return v; };
  const wageDueMinuteOfDay = minute("wageDueMinuteOfDay"); const rentDueMinuteOfDay = minute("rentDueMinuteOfDay");
  const graceMinutes = raw.graceMinutes; if (typeof graceMinutes !== "number" || !Number.isSafeInteger(graceMinutes) || graceMinutes < 0 || graceMinutes > 1440) bad("graceMinutes", "必须为0..1440整数。");
  const firstBillDayIndex = raw.firstBillDayIndex; if (typeof firstBillDayIndex !== "number" || !Number.isSafeInteger(firstBillDayIndex) || firstBillDayIndex < 0) bad("firstBillDayIndex", "必须为非负安全整数。");
  if (issues.length > 0) throw new ConfigValidationError(issues);
  return { schemaVersion: 1, employeeDailyWageCents, dailyRentCents, wageDueMinuteOfDay, rentDueMinuteOfDay, graceMinutes: graceMinutes as number, firstBillDayIndex: firstBillDayIndex as number };
}
/** TASK-011A：buildGameConfigRegistry 的可选上下文（不参与内容指纹）。 */
export interface BuildGameConfigOptions {
  /** LoadGameConfig 读取 default-store-layout.json 失败时的原因文本，仅用于回退诊断。 */
  readonly storeLayoutLoadError?: string;
}

export function buildGameConfigRegistry(
  manifestRaw: unknown,
  rawCollections: ReadonlyMap<string, unknown>,
  options: BuildGameConfigOptions = {},
): GameConfigRegistry {
  const manifest = validateConfigManifest(manifestRaw);
  for (const collection of CONFIG_COLLECTION_NAMES) {
    if (!rawCollections.has(collection)) {
      throw new ConfigValidationError([{
        collection, fieldPath: "$", code: "MISSING_COLLECTION", message: `缺少必要集合：${collection}。`,
      }]);
    }
  }
  const balance = parseBalance(rawCollections.get("balance"));
  const categories = parseCategories(rawCollections.get("categories"));
  const items = parseItems(rawCollections.get("items"));
  const suppliers = parseSuppliers(rawCollections.get("suppliers"));
  const equipment = parseEquipment(rawCollections.get("equipment"));
  const shopLevels = parseShopLevels(rawCollections.get("shop_levels"));
  const shops = parseShops(rawCollections.get("shops"));
  const regionRegistry = parseLocations(rawCollections.get("locations"), balance);
  const customerArchetypes = parseCustomerArchetypes(rawCollections.get("customer_archetypes"));
  const customerSpawnRules = parseCustomerSpawnRules(rawCollections.get("customer_spawn_rules"));
  const checkoutRules = parseCheckoutRules(rawCollections.get("checkout_rules"));
  let employeeConfig: ReturnType<typeof parseEmployeesConfig>;
  try { employeeConfig = parseEmployeesConfig(rawCollections.get("employees")); }
  catch (error: unknown) {
    throw new ConfigValidationError([{ collection: "employees", fieldPath: "$", code: "INVALID_EMPLOYEES_CONFIG", message: error instanceof Error ? error.message : String(error) }]);
  }
  const financeRules = parseFinanceRules(rawCollections.get("finance_rules"));
  let growthRules: ReturnType<typeof validateGrowthRules>;
  try { growthRules = validateGrowthRules(rawCollections.get("growth_rules")); }
  catch (error: unknown) { throw new ConfigValidationError([{ collection: "growth_rules", fieldPath: "$", code: "INVALID_GROWTH_RULES", message: error instanceof Error ? error.message : String(error) }]); }

  const issues: ConfigIssue[] = [];
  const add = (collection: string, recordId: string | undefined, fieldPath: string, code: string, message: string): void => {
    issues.push(recordId === undefined ? { collection, fieldPath, code, message } : { collection, recordId, fieldPath, code, message });
  };
  let customerRoutes: CustomerRoutesConfig = { schemaVersion: 1, routes: [] };
  try {
    customerRoutes = parseCustomerRoutesConfig(
      rawCollections.get("customer_routes"),
      (regionId) => regionRegistry.get(regionId),
      new Set(shops.map((record) => record.id)),
      (shopId) => shops.find((record) => record.id === shopId)?.shelfContainerIds ?? [],
    );
  } catch (error: unknown) {
    add("customer_routes", undefined, "$", "INVALID_CUSTOMER_ROUTES", error instanceof Error ? error.message : String(error));
  }
  const categoryIds = new Set(categories.map((record) => record.id));
  const leafCategoryIds = new Set(categories.filter((r) => r.parentId !== null).map((record) => record.id));
  const equipmentIds = new Set(equipment.map((record) => record.id));
  const supplierIds = new Set(suppliers.map((record) => record.id));
  const shopLevelsSet = new Set(shopLevels.map((record) => record.level));

  // TASK-011A：default-store-layout.json 是独立于 manifest.collections 的加法布局资源。
  // 资源未提供（旧构建/加载失败）时回退内置 TS 镜像并记录诊断；资源存在但非法则 fail-fast。
  // 布局定义不进 configFingerprint（见 ConfigFingerprint.EXCLUDED_CONFIG_GETTERS），
  // 这样不含 layout 的 v3 旧档仍能通过指纹校验并走 v3→v4 迁移；非法布局由读档回退+诊断处理。
  const shelfContainerIds = new Set<string>(shops.flatMap((record) => record.shelfContainerIds));
  let storeLayout: StoreLayoutDefinition;
  let storeLayoutDiagnostics: readonly StoreLayoutDiagnostic[] = [];
  const storeLayoutRaw = rawCollections.get(STORE_LAYOUT_RESOURCE_NAME);
  if (storeLayoutRaw === undefined) {
    storeLayout = getBuiltinStoreLayoutDefinition();
    storeLayoutDiagnostics = [{
      code: "LAYOUT_RESOURCE_MISSING_BUILTIN_FALLBACK",
      message: options.storeLayoutLoadError === undefined
        ? `未提供 ${STORE_LAYOUT_RESOURCE_NAME}.json；使用内置 TS 镜像作为默认布局。`
        : `读取 ${STORE_LAYOUT_RESOURCE_NAME}.json 失败（${options.storeLayoutLoadError}）；使用内置 TS 镜像作为默认布局。`,
      issues: [],
    }];
  } else {
    const layoutResult = validateStoreLayoutResource(storeLayoutRaw, { categoryIds, shelfContainerIds });
    if (layoutResult.definition === null) {
      for (const problem of layoutResult.issues) {
        add("default-store-layout", problem.instanceId, problem.path, problem.code, problem.message);
      }
      storeLayout = getBuiltinStoreLayoutDefinition(); // 占位；下方 issues.length > 0 会抛错
    } else {
      storeLayout = layoutResult.definition;
    }
  }
  for (const rule of growthRules.rules) {
    if (!shopLevelsSet.has(rule.fromLevel) || !shopLevelsSet.has(rule.toLevel)) add("growth_rules", undefined, "levels", "UNKNOWN_SHOP_LEVEL_REFERENCE", `升级需要存在等级 ${rule.fromLevel}/${rule.toLevel}。`);
    for (const equipmentId of rule.unlockEquipmentIds) if (!equipmentIds.has(equipmentId)) add("growth_rules", undefined, "unlockEquipmentIds", "UNKNOWN_EQUIPMENT_REFERENCE", `引用了不存在的设备 ${equipmentId}。`);
  }
  const itemById = new Map(items.map((record) => [record.id, record]));
  if (!equipmentIds.has(checkoutRules.scanEquipmentId)) add("checkout_rules", undefined, "scanEquipmentId", "UNKNOWN_EQUIPMENT_REFERENCE", `引用了不存在的设备 ${checkoutRules.scanEquipmentId}。`);
  for (const a of customerArchetypes.archetypes) for (const categoryId of Object.keys(a.preferredCategoryWeights)) if (!categoryIds.has(categoryId)) add("customer_archetypes", a.id, "preferredCategoryWeights", "UNKNOWN_CATEGORY_REFERENCE", `引用了不存在的类别 ${categoryId}。`);
  if (!shops.some((s) => s.id === customerSpawnRules.shopId)) add("customer_spawn_rules", undefined, "shopId", "UNKNOWN_SHOP_REFERENCE", `引用了不存在的门店 ${customerSpawnRules.shopId}。`);
  for (const item of items) {
    if (!categoryIds.has(item.categoryId) || !leafCategoryIds.has(item.categoryId)) {
      add("items", item.id, "categoryId", "UNKNOWN_CATEGORY_REFERENCE", `引用了不存在的商品类别 ${item.categoryId}。`);
    }
    for (const supplierId of item.supplierIds) {
      if (!supplierIds.has(supplierId)) {
        add("items", item.id, "supplierIds", "UNKNOWN_SUPPLIER_REFERENCE", `引用了不存在的供应商 ${supplierId}。`);
      }
    }
    for (const equipmentId of item.requiredEquipmentIds) {
      if (!equipmentIds.has(equipmentId)) {
        add("items", item.id, "requiredEquipmentIds", "UNKNOWN_EQUIPMENT_REFERENCE", `引用了不存在的设备 ${equipmentId}。`);
      }
    }
    if (!shopLevelsSet.has(item.unlockShopLevel)) {
      add("items", item.id, "unlockShopLevel", "UNKNOWN_SHOP_LEVEL_REFERENCE", `引用了不存在的店铺等级 ${item.unlockShopLevel}。`);
    }
  }
  for (const supplier of suppliers) {
    let region: RegionDefinition | undefined;
    try {
      region = regionRegistry.get(supplier.regionId);
    } catch {
      add("suppliers", supplier.id, "regionId", "UNKNOWN_REGION_REFERENCE", `引用了不存在的区域 ${supplier.regionId}。`);
    }
    if (region !== undefined) {
      const interaction = region.interactions.find((candidate) => candidate.id === supplier.interactionPointId);
      if (interaction === undefined) {
        add("suppliers", supplier.id, "interactionPointId", "UNKNOWN_INTERACTION_REFERENCE", `区域 ${supplier.regionId} 不存在交互点 ${supplier.interactionPointId}。`);
      } else if (interaction.type !== "supplier") {
        add("suppliers", supplier.id, "interactionPointId", "INVALID_INTERACTION_TYPE", `交互点 ${supplier.interactionPointId} 的类型必须是 supplier。`);
      }
    }
    for (const itemId of supplier.itemIds) {
      const item = itemById.get(itemId);
      if (item === undefined) {
        add("suppliers", supplier.id, "itemIds", "UNKNOWN_ITEM_REFERENCE", `引用了不存在的商品 ${itemId}。`);
      } else if (!item.supplierIds.includes(supplier.id)) {
        add("suppliers", supplier.id, "itemIds", "INCONSISTENT_SUPPLIER_REFERENCE", `商品 ${itemId} 的 supplierIds 未包含 ${supplier.id}。`);
      }
    }
    for (const item of items) {
      if (item.supplierIds.includes(supplier.id) && !supplier.itemIds.includes(item.id)) {
        add("items", item.id, "supplierIds", "INCONSISTENT_SUPPLIER_REFERENCE", `供应商 ${supplier.id} 的 itemIds 未包含 ${item.id}。`);
      }
    }
  }
  for (const shop of shops) {
    if (!shopLevelsSet.has(shop.level)) {
      add("shops", shop.id, "level", "UNKNOWN_SHOP_LEVEL_REFERENCE", `引用了不存在的店铺等级 ${shop.level}。`);
    }
    for (const equipmentId of shop.initialEquipmentIds) {
      if (!equipmentIds.has(equipmentId)) {
        add("shops", shop.id, "initialEquipmentIds", "UNKNOWN_EQUIPMENT_REFERENCE", `引用了不存在的设备 ${equipmentId}。`);
      }
    }
    let region: RegionDefinition | undefined;
    try {
      region = regionRegistry.get(shop.regionId);
    } catch {
      add("shops", shop.id, "regionId", "UNKNOWN_REGION_REFERENCE", `引用了不存在的区域 ${shop.regionId}。`);
    }
    if (region !== undefined) {
      for (const shelfContainerId of shop.shelfContainerIds) {
        const interaction = region.interactions.find((candidate) => candidate.id === shelfContainerId);
        if (interaction === undefined) {
          add("shops", shop.id, "shelfContainerIds", "UNKNOWN_INTERACTION_REFERENCE", `区域 ${shop.regionId} 不存在货架交互点 ${shelfContainerId}。`);
        } else if (interaction.type !== "shelf") {
          add("shops", shop.id, "shelfContainerIds", "INVALID_INTERACTION_TYPE", `交互点 ${shelfContainerId} 的类型必须是 shelf。`);
        }
      }
    }
    for (const item of items) {
      if (
        item.referenceRetailPriceCents < shop.retailPriceMinCents ||
        item.referenceRetailPriceCents > shop.retailPriceMaxCents
      ) {
        add("shops", shop.id, "retailPriceMinCents", "INVALID_RETAIL_PRICE_BOUNDS", `商品 ${item.id} 的参考售价 ${item.referenceRetailPriceCents} 不在门店价格边界内。`);
      }
    }
  }
  let initialRegion: RegionDefinition | undefined;
  try {
    initialRegion = regionRegistry.get(balance.initialRegionId);
  } catch {
    add("balance", undefined, "initialRegionId", "UNKNOWN_INITIAL_REGION_REFERENCE", `初始区域不存在：${balance.initialRegionId}。`);
  }
  if (initialRegion !== undefined && !initialRegion.spawns.some((spawn) => spawn.id === balance.initialSpawnId)) {
    add("balance", undefined, "initialSpawnId", "UNKNOWN_INITIAL_SPAWN_REFERENCE", `初始区域 ${balance.initialRegionId} 不存在出生点 ${balance.initialSpawnId}。`);
  }
  // TASK-011A：布局世界尺寸必须与初始商店区域（locations.json，tileSize 换算后）一致。
  if (initialRegion !== undefined) {
    const expectedWidth = initialRegion.gridWidth * initialRegion.tileSize;
    const expectedHeight = initialRegion.gridHeight * initialRegion.tileSize;
    if (storeLayout.world.width !== expectedWidth || storeLayout.world.height !== expectedHeight) {
      add("default-store-layout", undefined, "$.world", "LAYOUT_WORLD_MISMATCH_REGION", `默认布局世界 ${storeLayout.world.width}×${storeLayout.world.height} 与初始区域 ${initialRegion.id} 的 ${expectedWidth}×${expectedHeight} 不一致。`);
    }
  }
  if (issues.length > 0) {
    throw new ConfigValidationError(issues);
  }
  return new GameConfigRegistry(
    manifest,
    deepCloneJson(balance),
    categories,
    items,
    suppliers,
    equipment,
    shopLevels,
    shops,
    regionRegistry,
    customerArchetypes,
    customerSpawnRules,
    customerRoutes,
    checkoutRules,
    employeeConfig.employees,
    financeRules,
    growthRules,
    storeLayout,
    storeLayoutDiagnostics,
  );
}

/**
 * Explicit additive merchandise variant from a validated base config. Reuses production
 * collection parsers and repeats only the affected cross-reference gates; leaves all other
 * validated collections/geometry unchanged. The variant contentVersion participates in save fingerprint.
 */
export function extendGameConfigMerchandise(
  base: GameConfigRegistry,
  extraCategories: readonly CategoryDefinition[],
  extraItems: readonly ItemDefinition[],
  supplierAdditions: readonly { readonly supplierId: string; readonly itemIds: readonly string[] }[],
  versionSuffix: string,
  layout: StoreLayoutDefinition = base.getStoreLayout(),
): GameConfigRegistry {
  if (!/^[a-z0-9-]+$/.test(versionSuffix)) throw new Error("INVALID_CONTENT_VARIANT");
  const categories = parseCategories({ schemaVersion: 1, categories: [...base.getCategories(), ...extraCategories] });
  const items = parseItems({ schemaVersion: 1, items: [...base.getItems(), ...extraItems] });
  const replacements = new Map<string, readonly string[]>();
  for (const addition of supplierAdditions) {
    if (replacements.has(addition.supplierId)) throw new Error("DUPLICATE_SUPPLIER_ADDITION");
    base.getSupplier(addition.supplierId);
    replacements.set(addition.supplierId, addition.itemIds);
  }
  const suppliers = parseSuppliers({ schemaVersion: 1, suppliers: base.getSuppliers().map(s => ({ ...s, itemIds: [...s.itemIds, ...(replacements.get(s.id) ?? [])] })) });
  const byCategory = new Map(categories.map(c => [c.id, c]));
  const byItem = new Map(items.map(i => [i.id, i]));
  const bySupplier = new Map(suppliers.map(s => [s.id, s]));
  for (const item of items) {
    if (byCategory.get(item.categoryId)?.parentId == null) throw new Error("UNKNOWN_ITEM_LEAF_CATEGORY:" + item.id);
    base.getShopLevel(item.unlockShopLevel);
    for (const equipmentId of item.requiredEquipmentIds) base.getEquipmentById(equipmentId);
    for (const supplierId of item.supplierIds) {
      if (!bySupplier.get(supplierId)?.itemIds.includes(item.id)) throw new Error("INVALID_ITEM_SUPPLIER:" + item.id);
    }
    for (const sup of suppliers) {
      if (sup.itemIds.includes(item.id) !== item.supplierIds.includes(sup.id)) throw new Error("INVALID_SUPPLIER_ITEM:" + item.id);
    }
  }
  for (const sup of suppliers) for (const id of sup.itemIds) if (!byItem.has(id)) throw new Error("UNKNOWN_SUPPLIER_ITEM:" + id);
  const manifest = { ...base.getManifest(), contentVersion: base.getContentVersion() + "+" + versionSuffix };
  return new GameConfigRegistry(manifest, base.getBalance(), categories, items, suppliers, base.getEquipment(), base.getShopLevels(),
    base.getShops(), base.getRegionRegistry(), { schemaVersion: 1, archetypes: base.getCustomerArchetypes() }, base.getCustomerSpawnRules(),
    base.getCustomerRoutes(), base.getCheckoutRules(), base.getEmployees(), base.getFinanceRules(), base.getGrowthRules(),
    layout, base.getStoreLayoutDiagnostics());
}


/** Opt-in, validated configuration overlay; legacy registry values are not modified. */
export function withEquipmentGrowthConfig(base:GameConfigRegistry):GameConfigRegistry{
 if(base.getEquipmentGrowthCatalog())return base;
 const catalog=EQUIPMENT_GROWTH_CATALOG;
 base.getEquipmentById(catalog.checkoutDevice.equipmentId);
 if(base.getCheckoutRules().scanEquipmentId!==catalog.checkoutDevice.equipmentId||base.getStoreLayout().fixedRegions.filter(r=>r.kind==="checkout").length!==1||
   base.getShops().some(shop=>shop.initialEquipmentIds.includes(catalog.checkoutDevice.equipmentId)))throw Error("INVALID_EQUIPMENT_GROWTH_HOST");
 const balance=parseBalance({schemaVersion:1,balance:{...base.getBalance(),initialFundsCents:catalog.initialFundsCents}});
 const growth=validateGrowthRules({schemaVersion:1,rules:base.getGrowthRules().rules.map(r=>({...r,unlockEquipmentIds:r.unlockEquipmentIds.filter(id=>id!==catalog.checkoutDevice.equipmentId)}))});
 const spawnRules=parseCustomerSpawnRules({...base.getCustomerSpawnRules(),checkIntervalMinutes:20,spawnProbabilityBps:6500,maxActiveCustomers:3});
 const manifest={...base.getManifest(),contentVersion:base.getContentVersion()+"+"+catalog.revision};
 return new GameConfigRegistry(manifest,balance,base.getCategories(),base.getItems(),base.getSuppliers(),base.getEquipment(),base.getShopLevels(),base.getShops(),base.getRegionRegistry(),
  {schemaVersion:1,archetypes:base.getCustomerArchetypes()},spawnRules,base.getCustomerRoutes(),base.getCheckoutRules(),base.getEmployees(),base.getFinanceRules(),growth,base.getStoreLayout(),base.getStoreLayoutDiagnostics(),catalog);
}

/** 044: independent full-layout v19; no existing mode or content configuration is mutated. */
export function withDailyOperationsConfig(base:GameConfigRegistry):GameConfigRegistry{
 if(base.getDailyOperationsMode())return base;
 const catalog=base.getEquipmentGrowthCatalog();if(!catalog)throw Error("DAILY_OPERATIONS_REQUIRES_EQUIPMENT_GROWTH");
 // Only the ten original shelf SKUs, not food materials, finished meals or later add-ons.
 const openingIds=new Set(["item_bottled_water","item_spicy_snack","item_instant_noodle","item_potato_chips","item_biscuit","item_gel_pen","item_exercise_book","item_boxed_milk","item_eraser","item_chewing_gum"]);
 for(const id of Array.from(openingIds))base.getItem(id);
 const items=parseItems({schemaVersion:1,items:base.getItems().map(item=>openingIds.has(item.id)?{...item,basePurchasePriceCents:Math.max(1,Math.round(item.basePurchasePriceCents*8500/10000))}:item)});
 const finance=parseFinanceRules({...base.getFinanceRules(),dailyRentCents:500});
 const manifest={...base.getManifest(),contentVersion:base.getContentVersion()+"+daily-operations-v1"};
 return new GameConfigRegistry(manifest,base.getBalance(),base.getCategories(),items,base.getSuppliers(),base.getEquipment(),base.getShopLevels(),base.getShops(),base.getRegionRegistry(),
  {schemaVersion:1,archetypes:base.getCustomerArchetypes()},base.getCustomerSpawnRules(),base.getCustomerRoutes(),base.getCheckoutRules(),base.getEmployees(),finance,base.getGrowthRules(),base.getStoreLayout(),base.getStoreLayoutDiagnostics(),catalog,"daily-operations-v1");
}

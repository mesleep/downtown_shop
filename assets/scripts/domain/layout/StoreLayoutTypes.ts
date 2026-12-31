/**
 * TASK-011A / TASK-012D / TASK-025 — 商店布局（StoreLayout）纯数据契约（snapshot schemaVersion 3）。
 *
 * 坐标约定（16px 网格，整数存档，无浮点）：
 * - 世界坐标与 locations.json / Cocos 场景一致：x 向右、y 向上，单位 px。
 * - **室内**（area="interior", spaceId="shop_floor"）：世界 960×704；grid 单元覆盖
 *   [gridX*16, gridX*16+16) × [gridY*16, gridY*16+16)；gridX/gridY 是旋转后占地外接矩形左下角格。
 * - **店外前坪**（area="exterior", spaceId="shop_frontage"）：世界 2048×1536；gridX/gridY 相对
 *   前坪 origin (exterior.frontage.x, exterior.frontage.y) = (512,768)；16px 网格（24×8 格）。
 * - **店外立面槽位**（area="exterior", spaceId="shop_facade"）：位置固定，由 slotId 决定；
 *   gridX/gridY 恒等于该槽 anchor（floor(rect.x/16), floor(rect.y/16)），rotation 恒为 0；
 *   世界 rect 以 definition.exterior.facadeSlots[slotId].rect 为准（catalog 条目不再各带 rect）。
 * - rotation 采用 0|90|180|270 四档（顺时针）；90/270 时非方形 footprint 的 cellsX/cellsY 互换；
 *   交互点随外接矩形中心旋转（室内货架；店外装饰无交互点）。
 * - level 为 1 起始的正整数（预留 011B 升级）；011A/012D 只持久化并校验。
 *
 * 存档只保存已提交的 `StoreLayoutSnapshot`（interior + exterior 全量实例 + unlockedRegions）；
 * 草稿 StoreLayoutDraft 永远不进存档。`slotId` 仅 facade 实例非 null；其余空间为 null。
 * TASK-025：v3 新增 unlockedRegions（已付费扩建区，排序）；定义 v3 新增 extensions 与货架规格字段。
 */

/** `default-store-layout.json` 在 resources/configs 下的资源名（文件名带连字符，沿用架构师要求）。 */
export const STORE_LAYOUT_RESOURCE_NAME = "default-store-layout";
export const STORE_LAYOUT_RESOURCE_FILE = "default-store-layout.json";

/**
 * 布局快照（存档 layout section）的 schema 版本：
 * - v2 = area/spaceId/slotId + exterior 空间（TASK-012D）；
 * - v3 = 新增规范化 unlockedRegions（已付费扩建区，TASK-025）。
 */
export const STORE_LAYOUT_SCHEMA_VERSION = 3 as const;
/** 027B explicit coarse geometry, not a silent reinterpretation of v3 coordinates. */
export const STORE_LAYOUT_SCHEMA_VERSION_COARSE = 4 as const;
export type StoreRoomProfile = "coarse80-v1";
/** v2 快照（无 unlockedRegions）；仅用于 v2→v3 迁移。 */
export const STORE_LAYOUT_SCHEMA_VERSION_V2 = 2 as const;
/** v1 快照（纯 interior，无 area/spaceId）；仅用于 v4→v5 迁移。 */
export const STORE_LAYOUT_SCHEMA_VERSION_V1 = 1 as const;

/**
 * 布局资源（default-store-layout.json）的 schema 版本：
 * v3 = 货架规格字段（capacity/cost/category/artKey）+ extensions（付费扩建区）。
 */
export const STORE_LAYOUT_DEFINITION_SCHEMA_VERSION = 3 as const;

/** 放置网格边长（px）。 */
export const STORE_LAYOUT_GRID_SIZE = 16 as const;

export const STORE_MODULE_KINDS = ["shelf", "decoration"] as const;
export type StoreModuleKind = (typeof STORE_MODULE_KINDS)[number];

export const STORE_MODULE_AREAS = ["interior", "exterior"] as const;
export type StoreModuleArea = (typeof STORE_MODULE_AREAS)[number];

export const STORE_MODULE_SPACE_IDS = ["shop_floor", "shop_facade", "shop_frontage"] as const;
export type StoreModuleSpaceId = (typeof STORE_MODULE_SPACE_IDS)[number];

/** 店外空间（facade + frontage）。 */
export const STORE_EXTERIOR_SPACE_IDS: readonly StoreModuleSpaceId[] = ["shop_facade", "shop_frontage"];

/** spaceId → area 的唯一映射。 */
export function getStoreModuleAreaForSpace(spaceId: StoreModuleSpaceId): StoreModuleArea {
  return spaceId === "shop_floor" ? "interior" : "exterior";
}

export const STORE_MODULE_ROTATIONS = [0, 90, 180, 270] as const;
export type StoreModuleRotation = (typeof STORE_MODULE_ROTATIONS)[number];

export const STORE_FIXED_REGION_KINDS = ["wall", "entrance", "checkout", "storage"] as const;
export type StoreFixedRegionKind = (typeof STORE_FIXED_REGION_KINDS)[number];

export const STORE_DECORATION_EFFECT_KINDS = [
  "local_price_multiplier",
  "local_purchase_weight",
  "local_patience_bonus",
  "shop_attraction",
  "footfall_weight",
  "first_purchase_intent",
] as const;
export type StoreDecorationEffectKind = (typeof STORE_DECORATION_EFFECT_KINDS)[number];

/**
 * 存档里的单个可移动/可替换模块实例（schemaVersion 2）。
 * 所有数值字段都是整数；不含像素浮点、不含草稿/UI 状态。
 */
export interface StoreModuleInstance {
  readonly id: string;
  readonly catalogId: string;
  readonly kind: StoreModuleKind;
  /** interior ↔ shop_floor；exterior ↔ shop_facade | shop_frontage。 */
  readonly area: StoreModuleArea;
  readonly spaceId: StoreModuleSpaceId;
  /** facade 槽位 id（signboard/awning/doorlamp/window_left/window_right/door_mat）；其它空间恒为 null。 */
  readonly slotId: string | null;
  readonly gridX: number;
  readonly gridY: number;
  readonly rotation: StoreModuleRotation;
  readonly level: number;
}

/** 已提交布局（StoreLayoutCommitted）v2：interior + exterior 全量实例；唯一允许进入存档的布局状态。 */
export interface StoreLayoutSnapshot {
  readonly schemaVersion: typeof STORE_LAYOUT_SCHEMA_VERSION | typeof STORE_LAYOUT_SCHEMA_VERSION_COARSE;
  readonly roomProfile?: StoreRoomProfile;
  readonly instances: readonly StoreModuleInstance[];
  /** 已解锁扩建区的稳定 id，规范化时按 UTF-16 码元升序。 */
  readonly unlockedRegions: readonly string[];
}

/** 旧版 v2 快照（TASK-012D/024，无 unlockedRegions）；只用于迁移。 */
export interface StoreLayoutSnapshotV2 {
  readonly schemaVersion: typeof STORE_LAYOUT_SCHEMA_VERSION_V2;
  readonly instances: readonly StoreModuleInstance[];
}

/** 旧版 v1 快照（TASK-011A 存档 v4；仅 interior，无 area/spaceId/slotId）。只在迁移代码中使用。 */
export interface StoreLayoutSnapshotV1 {
  readonly schemaVersion: typeof STORE_LAYOUT_SCHEMA_VERSION_V1;
  readonly instances: readonly Omit<StoreModuleInstance, "area" | "spaceId" | "slotId">[];
}

/** 以网格单元计的未旋转 footprint。 */
export interface StoreFootprint {
  readonly cellsX: number;
  readonly cellsY: number;
}

/** 世界坐标矩形，单位 px（整数）。 */
export interface StoreRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/**
 * 交互点：rotation=0 时相对占地左下角的 px 偏移 + 交互半径。
 * 负 y 表示货架正面（南侧）外的通道。旋转时随占地绕外接矩形中心旋转。
 */
export interface StoreInteractionPoint {
  readonly x: number;
  readonly y: number;
  readonly radius: number;
}

/** TASK-011D 预留：装饰区域增益元数据。011A/012D 只解析/校验，不应用任何效果。 */
export interface StoreDecorationEffect {
  readonly kind: StoreDecorationEffectKind;
  /** 作用对象的商品标签（item.tags，例如 drink/snack/stationery）。 */
  readonly targetTags: readonly string[];
  readonly radiusCells: number;
  readonly valueBps: number;
  readonly capBps: number;
}

/** 单条模块目录定义（规范化后：缺省的集合字段统一为 [] / null）。 */
export interface StoreModuleCatalogEntry {
  readonly id: string;
  readonly kind: StoreModuleKind;
  readonly area: StoreModuleArea;
  readonly spaceId: StoreModuleSpaceId;
  /** facade 候选可用的槽位 id 列表；非 facade 为 []。window_left/window_right 共享同一候选 id。 */
  readonly slotIds: readonly string[];
  readonly displayName: string;
  readonly footprint: StoreFootprint;
  /** 美术资源 key；011A 室内为占位路径，012D 店外对齐 PIXEL_ART_TOWN_KEYS（shop_sign_warm/deco_pot_plant…）。 */
  readonly spriteAssetId: string;
  /** 室内美术 key（默认 = 目录 id；规格变体可复用基础架素材）。 */
  readonly artKey: string;
  readonly rotatable: boolean;
  /** 货架：可售商品类别（config categories 的 leaf category id）。装饰为 []。 */
  readonly productCategories: readonly string[];
  /** 货架：对应经济系统里的货架容器 ID（如 shop_shelf_snacks）。装饰为 null。 */
  readonly shelfContainerId: string | null;
  /** 货架：基础容量（不含店铺等级加成）。装饰为 null。 */
  readonly shelfCapacity: number | null;
  /** 货架：换型费用（分，TUNING；0 = 默认/不需付费换型）。装饰为 null。 */
  readonly shelfSpecCostCents: number | null;
  /** 货架：是否严格按 productCategories 限制上架（默认三个旧架保持原宽松权限 = false）。 */
  readonly shelfEnforceCategories: boolean;
  /** 货架：交互点；装饰为 null。 */
  readonly interactionPoint: StoreInteractionPoint | null;
  /** 装饰：内容标签。货架为 []。 */
  readonly tags: readonly string[];
  /** 装饰：区域增益定义（TASK-011D 使用）。货架为 []。 */
  readonly effects: readonly StoreDecorationEffect[];
}

/** 固定不可移动元素（室内墙、入口、收银台、库存区）。布局编辑只能避开，不能移动/删除。 */
export interface StoreFixedRegion {
  readonly id: string;
  readonly kind: StoreFixedRegionKind;
  readonly displayName: string;
  readonly rect: StoreRect;
  /** 011C 导航可达性用：玩家/顾客可站立的交互点（入口、收银台、库存区）；墙体为 null。 */
  readonly accessPoint: StoreInteractionPoint | null;
}

/** 店外立面固定槽位定义（不可拖动；只能 setFacadeSlot 替换/置空合法 catalogId）。 */
export interface StoreFacadeSlotDefinition {
  readonly id: string;
  readonly displayName: string;
  /** 槽位世界 rect（y 向上）；渲染与占位以它为准。 */
  readonly rect: StoreRect;
  /** 规范锚点格 = floor(rect.x/16), floor(rect.y/16)；facade 实例的 gridX/gridY 必须等于它。 */
  readonly gridX: number;
  readonly gridY: number;
  /** 默认 catalogId（null = 默认无）；槽位允许被置空（null）→ 对应实例不存在。 */
  readonly defaultCatalogId: string | null;
  readonly allowedCatalogIds: readonly string[];
}

/** TASK-012D 店外几何：自店外立面 + 门前前坪 + 门净空 + 固定槽位。世界 2048×1536。 */
export interface StoreExteriorDefinition {
  /** 街区世界尺寸（2048×1536）。 */
  readonly world: { readonly width: number; readonly height: number };
  /** 自店外立面 base 320×192：x=544..864, y=896..1088。 */
  readonly storefront: StoreRect;
  /** 自店前坪 384×128：x=512..896, y=768..896（24×8 格，origin=(512,768)）；南侧紧邻主路 y=640..768。 */
  readonly frontage: StoreRect;
  /** 门外站位 / 门锚点 world (704,880)。 */
  readonly doorApproach: { readonly x: number; readonly y: number };
  /** 门净空（禁止前坪模块占用）：x=656..752, y=768..896 整列 96×128。 */
  readonly doorClearance: StoreRect;
  readonly facadeSlots: readonly StoreFacadeSlotDefinition[];
}

/**
 * 付费扩建区（TASK-025 TUNING）。rect 位于室内世界内；未在快照 unlockedRegions 中时
 * 该 rect 内不能放室内模块（通行/不阻挡仍按普通地板处理，不新增固定障碍）。
 */
export interface StoreExtensionDefinition {
  readonly id: string;
  readonly displayName: string;
  readonly rect: StoreRect;
  /** 一次性解锁费用（分，整数）；确认时光标前不扣费。 */
  readonly costCents: number;
  /** 旧 v2 快照迁移时直接获得（不收费），保持旧档原有可摆权不缩水。 */
  readonly legacyGranted: boolean;
}

/** 仅运行时派生的室内放置格；底层 world/gridSize 仍使用既有 16px 坐标。 */
export interface StoreInteriorPlacementGrid {
  readonly profile: "coarse80-v1";
  readonly origin: { readonly x: number; readonly y: number };
  readonly cellSize: number;
  readonly cols: number;
  readonly initialRows: number;
  readonly maxRows: number;
}

/** 校验后的默认布局定义（由 default-store-layout.json 解析；缺失时回退内置 TS 镜像）。 */
export interface StoreLayoutDefinition {
  readonly schemaVersion: typeof STORE_LAYOUT_DEFINITION_SCHEMA_VERSION;
  readonly gridSize: typeof STORE_LAYOUT_GRID_SIZE;
  /** 仅由显式粗格定义派生；旧配置和快照不改变。 */
  readonly interiorPlacementGrid?: StoreInteriorPlacementGrid;
  readonly customerCrowdMode?:"crowd-v1";
  /** Explicit new mode only: permits prepared station/dining fixture variants. Not stored in old layout snapshots. */
  readonly preparedFoodMode?:"food-v1";
  /** Fixed, explicit v17-only spatial template. Not a new v4 save marker. */
  readonly backroomLayoutMode?:"backroom-layout-v1";
  readonly backroomRestMode?:"backroom-rest-v1";
  readonly flexibleBackroomPlan?:import("./FlexibleBackroomProfile").FlexibleBackroomPlan;
  /** 室内世界（shop_floor）尺寸：960×704。 */
  readonly world: { readonly width: number; readonly height: number };
  readonly fixedRegions: readonly StoreFixedRegion[];
  readonly modules: readonly StoreModuleCatalogEntry[];
  readonly exterior: StoreExteriorDefinition;
  /** 室内付费扩建区（TUNING）；默认布局与旧档不依赖额外世界尺寸。 */
  readonly extensions: readonly StoreExtensionDefinition[];
  /** 新局初始布局（interior + exterior），也是旧档迁移唯一使用的默认布局。 */
  readonly defaultLayout: StoreLayoutSnapshot;
}

/** 布局校验/草稿操作的稳定问题码。 */
export type StoreLayoutIssueCode =
  // 快照/实例结构与语义
  | "LAYOUT_INVALID_ROOT"
  | "LAYOUT_UNSUPPORTED_SCHEMA"
  | "LAYOUT_UNKNOWN_FIELD"
  | "LAYOUT_MISSING_FIELD"
  | "LAYOUT_INVALID_INSTANCES"
  | "LAYOUT_INVALID_INSTANCE"
  | "LAYOUT_INVALID_ID"
  | "LAYOUT_DUPLICATE_ID"
  | "LAYOUT_UNKNOWN_CATALOG_ID"
  | "LAYOUT_KIND_MISMATCH"
  | "LAYOUT_NOT_ROTATABLE"
  | "LAYOUT_INVALID_GRID_COORDINATE"
  | "LAYOUT_INVALID_ROTATION"
  | "LAYOUT_INVALID_LEVEL"
  | "LAYOUT_OUT_OF_BOUNDS"
  | "LAYOUT_OVERLAPS_FIXED_REGION"
  | "LAYOUT_OVERLAPS_MODULE"
  // 空间（TASK-012D：interior / shop_facade / shop_frontage）
  | "LAYOUT_INVALID_SPACE"
  | "LAYOUT_SPACE_CATALOG_MISMATCH"
  | "LAYOUT_MISSING_EXTERIOR"
  // shop_facade 固定槽位
  | "LAYOUT_UNKNOWN_FACADE_SLOT"
  | "LAYOUT_FACADE_CATALOG_NOT_ALLOWED"
  | "LAYOUT_FACADE_SLOT_MISMATCH"
  | "LAYOUT_DUPLICATE_FACADE_SLOT"
  | "LAYOUT_FACADE_SLOT_IMMOVABLE"
  // shop_frontage 前坪
  | "LAYOUT_FRONTAGE_OUT_OF_BOUNDS"
  | "LAYOUT_FRONTAGE_DOOR_CLEARANCE"
  | "LAYOUT_OVERLAPS_FACADE_SLOT"
  | "LAYOUT_AREA_LOCKED"
  | "LAYOUT_UNKNOWN_EXTENSION"
  | "LAYOUT_INVALID_EXTENSIONS"
  | "LAYOUT_SHELF_VARIANT_MISMATCH"
  | "LAYOUT_STOCK_OVERFLOW"
  | "LAYOUT_STOCK_CATEGORY_MISMATCH"
  | "LAYOUT_INSUFFICIENT_FUNDS"
  | "LAYOUT_SETTLEMENT_FAILED"
  // 草稿操作
  | "LAYOUT_CROWD_ACTIVE"
  | "LAYOUT_DRAFT_NOT_ACTIVE"
  | "LAYOUT_UNKNOWN_INSTANCE_ID"
  | "LAYOUT_NOTHING_TO_UNDO"
  // 目录/资源结构（default-store-layout.json）
  | "LAYOUT_DEFINITION_INVALID_ROOT"
  | "LAYOUT_DEFINITION_UNSUPPORTED_SCHEMA"
  | "LAYOUT_DEFINITION_GRID_MISMATCH"
  | "LAYOUT_DEFINITION_INVALID_WORLD"
  | "LAYOUT_DEFINITION_INVALID_EXTERIOR"
  | "LAYOUT_DEFINITION_INVALID_FACADE_SLOT"
  | "LAYOUT_DEFINITION_INVALID_FRONTAGE"
  | "LAYOUT_DEFINITION_INVALID_FIXED_REGIONS"
  | "LAYOUT_DEFINITION_INVALID_FIXED_REGION"
  | "LAYOUT_DEFINITION_DUPLICATE_FIXED_REGION_ID"
  | "LAYOUT_DEFINITION_INVALID_MODULES"
  | "LAYOUT_DEFINITION_INVALID_MODULE"
  | "LAYOUT_DEFINITION_DUPLICATE_MODULE_ID"
  | "LAYOUT_DEFINITION_INVALID_FOOTPRINT"
  | "LAYOUT_DEFINITION_UNKNOWN_CATEGORY_REFERENCE"
  | "LAYOUT_DEFINITION_UNKNOWN_SHELF_CONTAINER_REFERENCE"
  | "LAYOUT_DEFINITION_INVALID_EFFECT"
  | "LAYOUT_DEFINITION_INVALID_EXTENSION"
  | "LAYOUT_DEFINITION_DUPLICATE_EXTENSION_ID"
  | "LAYOUT_DEFINITION_INVALID_DEFAULT_LAYOUT"
  | "LAYOUT_DEFINITION_MISSING_EXTERIOR_DEFAULT"
  | "LAYOUT_WORLD_MISMATCH_REGION"
  // TASK-011C：室内布局可达性/动态导航确认门（通道净宽要求 ≥64px；固定/货架交互点可达）
  | "ACCESS_ENTRANCE_BLOCKED"
  | "ACCESS_EXIT_BLOCKED"
  | "ACCESS_SHELF_MISSING"
  | "ACCESS_SHELF_INTERACTION_BLOCKED"
  | "ACCESS_SHELF_UNREACHABLE"
  | "ACCESS_QUEUE_BLOCKED"
  | "ACCESS_CHECKOUT_UNREACHABLE"
  | "ACCESS_STORAGE_UNREACHABLE"
  | "ACCESS_DOOR_CLEARANCE_BLOCKED"
  | "ACCESS_PATH_TOO_NARROW"
  | "ACCESS_WAITING_BLOCKED"
  | "ACCESS_FOOD_STATION_UNREACHABLE"
  | "ACCESS_DINING_SEAT_UNREACHABLE"
  | "ACCESS_PLAYER_BLOCKED";

export interface StoreLayoutIssue {
  readonly code: StoreLayoutIssueCode;
  /** 相对布局快照/资源根的可读路径，例如 `$.instances[2].gridX`。 */
  readonly path: string;
  readonly message: string;
  readonly instanceId?: string;
}

/**
 * 读档/迁移回退诊断：布局缺失或非法时**不拒绝整个存档**，而是回退默认并留下可查询的诊断。
 * - LAYOUT_RESOURCE_MISSING_BUILTIN_FALLBACK：default-store-layout.json 未加载，使用内置 TS 镜像。
 * - LAYOUT_MIGRATED_DEFAULT_APPLIED：v1/v2/v3 旧档整体迁移；或 v4 旧档的 interior 保留 + 默认 exterior 补齐。
 * - LAYOUT_MISSING_DEFAULT_APPLIED：v5 存档没有 layout section，回退默认布局。
 * - LAYOUT_INVALID_DEFAULT_APPLIED：layout section 结构/interior 非法，回退整套默认布局（issues 记录原因）。
 * - LAYOUT_MISSING_EXTERIOR_DEFAULT_APPLIED：v5 布局没有任何 exterior 实例，回退默认 exterior（interior 保留）。
 * - LAYOUT_INVALID_EXTERIOR_DEFAULT_APPLIED：v5 exterior 非法，回退默认 exterior（interior 保留，issues 记录原因）。
 */
export type StoreLayoutDiagnosticCode =
  | "LAYOUT_RESOURCE_MISSING_BUILTIN_FALLBACK"
  | "LAYOUT_MIGRATED_DEFAULT_APPLIED"
  | "LAYOUT_V2_TO_V3_MIGRATED"
  | "LAYOUT_MISSING_DEFAULT_APPLIED"
  | "LAYOUT_INVALID_DEFAULT_APPLIED"
  | "LAYOUT_MISSING_EXTERIOR_DEFAULT_APPLIED"
  | "LAYOUT_INVALID_EXTERIOR_DEFAULT_APPLIED";

export interface StoreLayoutDiagnostic {
  readonly code: StoreLayoutDiagnosticCode;
  readonly message: string;
  readonly issues: readonly StoreLayoutIssue[];
}

/** 布局快照校验结果：ok=true 时 snapshot 为按 id 排序后的规范化副本。 */
export type StoreLayoutValidationResult =
  | { readonly ok: true; readonly snapshot: StoreLayoutSnapshot; readonly issues: readonly [] }
  | { readonly ok: false; readonly snapshot: null; readonly issues: readonly StoreLayoutIssue[] };

/** 布局资源解析结果：definition 仅在 issues 为空时非 null。 */
export interface StoreLayoutResourceValidationResult {
  readonly definition: StoreLayoutDefinition | null;
  readonly issues: readonly StoreLayoutIssue[];
}

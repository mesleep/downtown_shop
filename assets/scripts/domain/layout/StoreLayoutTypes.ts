/**
 * TASK-011A — 商店布局（StoreLayout）纯数据契约。
 *
 * 坐标约定（016px 网格，整数存档，无浮点）：
 * - 世界坐标与现有 locations.json / Cocos 场景一致：x 向右、y 向上，单位 px。
 * - 网格单元 (gridX, gridY) 覆盖世界矩形 [gridX*16, gridX*16+16) × [gridY*16, gridY*16+16)。
 * - StoreModuleInstance 的 gridX/gridY 是**旋转后**占地外接矩形的左下角格；rotation=90/270 时
 *   非方形 footprint 的 cellsX/cellsY 互换（见 StoreLayoutRules.getModuleFootprintCells）。
 * - rotation 采用 0|90|180|270 四档（顺时针）；交互点与占地一起绕外接矩形中心旋转。
 * - level 为 1 起始的正整数，预留给 TASK-011B 的升级/替换玩法；011A 只持久化并校验。
 *
 * 存档只保存 `StoreLayoutSnapshot`（已提交布局）；草稿 StoreLayoutDraft 永远不进存档。
 */

/** `default-store-layout.json` 在 resources/configs 下的资源名（文件名带连字符，沿用架构师要求）。 */
export const STORE_LAYOUT_RESOURCE_NAME = "default-store-layout";
export const STORE_LAYOUT_RESOURCE_FILE = "default-store-layout.json";

/** 布局快照（存档 layout section）的 schema 版本。 */
export const STORE_LAYOUT_SCHEMA_VERSION = 1 as const;

/** 布局资源（default-store-layout.json）的 schema 版本。 */
export const STORE_LAYOUT_DEFINITION_SCHEMA_VERSION = 1 as const;

/** 放置网格边长（px）。 */
export const STORE_LAYOUT_GRID_SIZE = 16 as const;

export const STORE_MODULE_KINDS = ["shelf", "decoration"] as const;
export type StoreModuleKind = (typeof STORE_MODULE_KINDS)[number];

export const STORE_MODULE_ROTATIONS = [0, 90, 180, 270] as const;
export type StoreModuleRotation = (typeof STORE_MODULE_ROTATIONS)[number];

export const STORE_FIXED_REGION_KINDS = ["wall", "entrance", "checkout", "storage"] as const;
export type StoreFixedRegionKind = (typeof STORE_FIXED_REGION_KINDS)[number];

export const STORE_DECORATION_EFFECT_KINDS = [
  "local_price_multiplier",
  "local_purchase_weight",
  "local_patience_bonus",
] as const;
export type StoreDecorationEffectKind = (typeof STORE_DECORATION_EFFECT_KINDS)[number];

/** 存档里的单个可移动模块实例。所有字段都是整数/字符串/枚举，不含像素浮点。 */
export interface StoreModuleInstance {
  readonly id: string;
  readonly catalogId: string;
  readonly kind: StoreModuleKind;
  readonly gridX: number;
  readonly gridY: number;
  readonly rotation: StoreModuleRotation;
  readonly level: number;
}

/** 已提交布局（StoreLayoutCommitted）：唯一允许进入存档的布局状态。 */
export interface StoreLayoutSnapshot {
  readonly schemaVersion: typeof STORE_LAYOUT_SCHEMA_VERSION;
  readonly instances: readonly StoreModuleInstance[];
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

/** TASK-011D 预留：装饰区域增益元数据。011A 只解析/校验，不应用任何效果。 */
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
  readonly displayName: string;
  readonly footprint: StoreFootprint;
  /** 占位可用的美术资源 ID；011E 落地真实资源前允许指向尚不存在的路径。 */
  readonly spriteAssetId: string;
  readonly rotatable: boolean;
  /** 货架：可售商品类别（config categories 的 leaf category id）。装饰为 []。 */
  readonly productCategories: readonly string[];
  /** 货架：对应经济系统里的货架容器 ID（如 shop_shelf_snacks）。装饰为 null。 */
  readonly shelfContainerId: string | null;
  /** 货架：交互点；装饰为 null。 */
  readonly interactionPoint: StoreInteractionPoint | null;
  /** 装饰：内容标签。货架为 []。 */
  readonly tags: readonly string[];
  /** 装饰：区域增益定义（TASK-011D 使用）。货架为 []。 */
  readonly effects: readonly StoreDecorationEffect[];
}

/** 固定不可移动元素（墙、入口、收银台、库存区）。布局编辑只能避开，不能移动/删除。 */
export interface StoreFixedRegion {
  readonly id: string;
  readonly kind: StoreFixedRegionKind;
  readonly displayName: string;
  readonly rect: StoreRect;
  /** 011C 导航可达性用：玩家/顾客可站立的交互点（入口、收银台、库存区）；墙体为 null。 */
  readonly accessPoint: StoreInteractionPoint | null;
}

/** 校验后的默认布局定义（由 default-store-layout.json 解析；缺失时回退内置 TS 镜像）。 */
export interface StoreLayoutDefinition {
  readonly schemaVersion: typeof STORE_LAYOUT_DEFINITION_SCHEMA_VERSION;
  readonly gridSize: typeof STORE_LAYOUT_GRID_SIZE;
  readonly world: { readonly width: number; readonly height: number };
  readonly fixedRegions: readonly StoreFixedRegion[];
  readonly modules: readonly StoreModuleCatalogEntry[];
  /** 新局初始布局，也是 v3→v4 迁移唯一使用的默认布局。 */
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
  // 草稿操作
  | "LAYOUT_DRAFT_NOT_ACTIVE"
  | "LAYOUT_UNKNOWN_INSTANCE_ID"
  | "LAYOUT_NOTHING_TO_UNDO"
  // 目录/资源结构（default-store-layout.json）
  | "LAYOUT_DEFINITION_INVALID_ROOT"
  | "LAYOUT_DEFINITION_UNSUPPORTED_SCHEMA"
  | "LAYOUT_DEFINITION_GRID_MISMATCH"
  | "LAYOUT_DEFINITION_INVALID_WORLD"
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
  | "LAYOUT_DEFINITION_INVALID_DEFAULT_LAYOUT"
  | "LAYOUT_WORLD_MISMATCH_REGION";

export interface StoreLayoutIssue {
  readonly code: StoreLayoutIssueCode;
  /** 相对布局快照/资源根的可读路径，例如 `$.instances[2].gridX`。 */
  readonly path: string;
  readonly message: string;
  readonly instanceId?: string;
}

/**
 * 读档/迁移回退诊断：布局缺失或非法时**不拒绝整个存档**，而是回退默认布局并留下可查询的诊断。
 * - LAYOUT_RESOURCE_MISSING_BUILTIN_FALLBACK：default-store-layout.json 未加载，使用内置 TS 镜像。
 * - LAYOUT_MIGRATED_DEFAULT_APPLIED：v1/v2/v3 旧档按 default-store-layout.json 确定性补齐默认布局。
 * - LAYOUT_MISSING_DEFAULT_APPLIED：v4 存档没有 layout section，回退默认布局。
 * - LAYOUT_INVALID_DEFAULT_APPLIED：layout section 非法，回退默认布局（issues 记录具体原因）。
 */
export type StoreLayoutDiagnosticCode =
  | "LAYOUT_RESOURCE_MISSING_BUILTIN_FALLBACK"
  | "LAYOUT_MIGRATED_DEFAULT_APPLIED"
  | "LAYOUT_MISSING_DEFAULT_APPLIED"
  | "LAYOUT_INVALID_DEFAULT_APPLIED";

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

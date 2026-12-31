import {isFlexibleBackroom,resolveFlexibleBackroom,readFlexibleBackroomPlan,type FlexibleBackroomPlan} from "../../domain/layout/FlexibleBackroomProfile";
import {resolveControlledRestSpace,isControlledBackroomRest} from "../../domain/layout/BackroomRestControlledProfile";
import type {BackroomRestValidated} from "../../domain/layout/BackroomRestFacilityPrototype";
import {matchesControlledBackroomFloor,isControlledBackroom} from "../../domain/layout/BackroomControlledProfile";
/**
 * TASK-011A / TASK-012D — StoreLayout 应用服务。
 *
 * 持有唯一权威的「已提交布局」+（装修中的）内存草稿 +（UI 预览用的）内存 preview。
 * 对外提供只读查询、草稿操作（interior + exterior）、预览（非法候选红显）、提交/取消、校验、
 * 快照导出、读档回退诊断，以及店外渲染/编辑视图（facade 槽位 + 前坪目录）。
 *
 * - 草稿 StoreLayoutDraft 只在内存；exportSnapshot() 永远只导出已提交布局。
 * - getRenderableSnapshot() 是“可渲染快照”：preview（候选，可非法）> draft.working > committed。
 * - preview 永不进入 draft/存档；成功 op / undo / commit / cancel 会清空 preview。
 * - 所有方法纯确定性：不读现实时间、不用 Math.random、不依赖存储。
 * - 读档回退（TASK-012D）：exterior 缺失/非法 → 仅回退默认 exterior（interior 保留）；
 *   结构/interior 非法 → 整套默认布局；v4→v5 为「保留 interior + 默认 exterior」+ 迁移诊断。
 */

import {
  type StoreFacadeSlotDefinition,
  type StoreFixedRegion,
  type StoreFootprint,
  type StoreInteractionPoint,
  type StoreLayoutDefinition,
  type StoreLayoutDiagnostic,
  type StoreLayoutIssue,
  type StoreLayoutIssueCode,
  type StoreLayoutSnapshot,
  type StoreRoomProfile,
  type StoreLayoutValidationResult,
  type StoreModuleCatalogEntry,
  type StoreModuleInstance,
  type StoreModuleRotation,
  type StoreRect,
} from "../../domain/layout/StoreLayoutTypes";
import {
  validateStoreLayoutAccessibility as validateBaseStoreLayoutAccessibility,
  type StoreLayoutAccessibilityReport,
} from "../../domain/layout/StoreAccessibility";
import { resolvePreparedFoodSpace } from "../prepared-food/PreparedFoodSpace";
import { isDiningFacility, isHotFoodCounter } from "../../domain/layout/PreparedFoodFacilityCatalog";
import { StoreLayoutEffects } from "../../domain/layout/StoreLayoutEffects";
import { createStoreFloorGridSpace, createStorePlacementGridSpace, canonicalToPlacementGrid, placementGridToCanonical, worldToGridCell } from "../../domain/layout/GridSpace";
import { deriveCoarseShopDefinition, deriveCrowdShopDefinition, isMarkedCoarseShopLayout, resolveProfiledShopDefinition } from "../../domain/layout/CoarseShopSpace";
import {
  canonicalizeStoreLayoutSnapshot,
  cloneStoreLayoutSnapshot,
  findStoreModuleCatalogEntry,
  findStoreModulesAtWorldPoint,
  getDefaultExteriorInstances,
  getModuleFootprintCells,
  getStoreModuleInteractionPoint,
  getStoreModuleRect,
  isRecord,
  migrateStoreLayoutSnapshotV2ToV3,
  toStoreLayoutV3CandidateForPartition,
  validateStoreLayoutPartitions,
  validateStoreLayoutSnapshot,
  validateStoreModulePlacement,
} from "../../domain/layout/StoreLayoutRules";
import {
  applyStoreLayoutDraftOperation,
  commitStoreLayoutDraft,
  createStoreLayoutDraft,
  isStoreLayoutDraftDirty,
  previewStoreLayoutDraftOperation,
  undoStoreLayoutDraftOperation,
  type StoreLayoutCommitOutcome,
  type StoreLayoutDraft,
  type StoreLayoutDraftOperation,
  type StoreLayoutPreview,
} from "../../domain/layout/StoreLayout";

/** 严格恢复（restore）遇到非法布局时抛出；issues 给出具体字段与原因。 */
/**
 * Add the explicit food-mode placement gate to the same committed editing validation.
 * No extra route generation for historical modes or rooms without food facilities.
 */
function validateStoreLayoutAccessibility(snapshot:StoreLayoutSnapshot,definition:StoreLayoutDefinition):StoreLayoutAccessibilityReport {
  const base=validateBaseStoreLayoutAccessibility(snapshot,definition);
  if(!base.ok||definition.preparedFoodMode!=="food-v1"||!snapshot.instances.some(instance=>{
    const entry=findStoreModuleCatalogEntry(definition,instance.catalogId);
    return entry!==undefined&&(isHotFoodCounter(entry)||isDiningFacility(entry));
  }))return base;
  const space=resolvePreparedFoodSpace(snapshot,definition);
  return space.ok?base:{...base,ok:false,issues:[...base.issues,...space.issues]};
}

export class StoreLayoutValidationError extends Error {
  public constructor(public readonly issues: readonly StoreLayoutIssue[]) {
    super(`STORE_LAYOUT_INVALID: ${issues.map((item) => `${item.code}@${item.path}`).join(", ") || "unknown"}`);
    this.name = "StoreLayoutValidationError";
  }
}

export interface StoreLayoutSaveResolutionOptions {
  /** 旧存档迁移来源版本（1/2/3/4）；非空时按来源补齐默认/迁移诊断。 */
  readonly migratedFromVersion?: number | null;
  /** Only old unified v1-v6 callers may preserve their historical recovery of unmarked unknown layout versions. */
  readonly legacyOuterVersion?: boolean;
}

export interface StoreLayoutSaveResolution {
  readonly snapshot: StoreLayoutSnapshot;
  readonly diagnostics: readonly StoreLayoutDiagnostic[];
}

/** 通过校验的分区实例拼成规范 v2 快照（按 id 排序）。 */
function snapshotFromParts(
  interior: readonly StoreModuleInstance[],
  exterior: readonly StoreModuleInstance[],
  unlockedRegions: readonly string[] = [],
): StoreLayoutSnapshot {
  return canonicalizeStoreLayoutSnapshot({
    schemaVersion: 3,
    unlockedRegions,
    instances: [...interior, ...exterior],
  });
}

function firstIssueLabel(issues: readonly StoreLayoutIssue[]): string {
  const first = issues[0];
  return first === undefined ? "" : `，例如 ${first.code}@${first.path}`;
}

/**
 * 读档/迁移时解析 layout section（v2 分区回退）：
 * - 合法 v2 → 规范化使用（无诊断；旧档来源附 LAYOUT_MIGRATED_DEFAULT_APPLIED）；
 * - 缺失：v1/v2/v3 来源 → 整套默认布局 + MIGRATED；v4/v5 来源 → 整套默认布局 + MISSING；
 * - envelope / interior 非法 → 整套默认布局 + LAYOUT_INVALID_DEFAULT_APPLIED（issues 全量）；
 * - exterior 缺失（没有任何 exterior 实例）→ interior 保留 + 默认 exterior + LAYOUT_MISSING_EXTERIOR_DEFAULT_APPLIED；
 * - exterior 非法 → interior 保留 + 默认 exterior + LAYOUT_INVALID_EXTERIOR_DEFAULT_APPLIED（issues 为 exterior 问题）。
 * 绝不因为布局问题拒绝整份存档；不修改入参；返回独立副本。
 */
export function resolveStoreLayoutSectionForSave(
  rawLayout: unknown,
  definition: StoreLayoutDefinition,
  options: StoreLayoutSaveResolutionOptions = {},
): StoreLayoutSaveResolution {
  if ((!options.legacyOuterVersion && isMarkedCoarseShopLayout(rawLayout)) || definition.interiorPlacementGrid !== undefined) {
    const actual = resolveProfiledShopDefinition(rawLayout, definition);
    const validation = validateStoreLayoutSnapshot(rawLayout, actual);
    if (!validation.ok) throw new StoreLayoutValidationError(validation.issues);
    if(isFlexibleBackroom(actual))return {snapshot:validation.snapshot,diagnostics:[]};
    const accessibility = validateStoreLayoutAccessibility(validation.snapshot, actual);
    if (!accessibility.ok) throw new StoreLayoutValidationError(accessibility.issues);
    return {snapshot: validation.snapshot, diagnostics: []};
  }
  const migratedFromVersion = options.migratedFromVersion ?? null;
  const defaultSnapshot = canonicalizeStoreLayoutSnapshot(definition.defaultLayout);
  const defaultExterior = getDefaultExteriorInstances(definition);

  const migratedDiagnostic = (): StoreLayoutDiagnostic => ({
    code: "LAYOUT_MIGRATED_DEFAULT_APPLIED",
    message: migratedFromVersion === 4
      ? "存档为 schema v4：保留 interior 布局并补齐默认 exterior（6 个外立面槽位 + 3 个前坪模块）；不随机生成任何模块。"
      : `存档为 schema v${String(migratedFromVersion)}；已按 default-store-layout.json 确定性补齐默认布局（interior + exterior）；不随机生成任何模块。`,
    issues: [],
  });

  if (rawLayout === undefined) {
    if (migratedFromVersion !== null && migratedFromVersion <= 3) {
      return { snapshot: defaultSnapshot, diagnostics: [migratedDiagnostic()] };
    }
    return {
      snapshot: defaultSnapshot,
      diagnostics: [{
        code: "LAYOUT_MISSING_DEFAULT_APPLIED",
        message: "存档缺少 layout section；已回退到 default-store-layout.json 的默认布局（interior + exterior）。",
        issues: [],
      }],
    };
  }

  const layoutVersion = isRecord(rawLayout) ? rawLayout.schemaVersion : undefined;
  let rawForValidation: unknown = rawLayout;
  let legacyRootIssues: readonly StoreLayoutIssue[] = [];
  if (layoutVersion === 2) {
    const migration = migrateStoreLayoutSnapshotV2ToV3(rawLayout, definition);
    if (migration.ok) {
      const v2ToV3: StoreLayoutDiagnostic = {
        code: "LAYOUT_V2_TO_V3_MIGRATED",
        message: "存档布局为 v2（无 unlockedRegions）；已保留全部实例、库存与既有可摆权，并免费授予旧档扩建区 north_bay（不扣费、不重复收费）。",
        issues: [],
      };
      return {
        snapshot: migration.snapshot,
        diagnostics: migratedFromVersion === null ? [v2ToV3] : [migratedDiagnostic(), v2ToV3],
      };
    }
    const prepared = toStoreLayoutV3CandidateForPartition(rawLayout, definition);
    rawForValidation = prepared.candidate;
    legacyRootIssues = prepared.rootIssues;
  }
  const partition = validateStoreLayoutPartitions(rawForValidation, definition);
  const envelopeIssues: StoreLayoutIssue[] = [...legacyRootIssues, ...partition.envelopeIssues];
  if (envelopeIssues.length > 0 || partition.interiorIssues.length > 0) {
    const issues: StoreLayoutIssue[] = [
      ...envelopeIssues,
      ...partition.interiorIssues,
      ...partition.exteriorIssues,
    ];
    return {
      snapshot: defaultSnapshot,
      diagnostics: [{
        code: "LAYOUT_INVALID_DEFAULT_APPLIED",
        message: `存档 layout section 非法（${issues.length} 项${firstIssueLabel(issues)}）；已回退整套默认布局（interior + exterior），其余经营数据保留。`,
        issues,
      }],
    };
  }

  if (partition.exteriorRawCount === 0) {
    return {
      snapshot: snapshotFromParts(partition.interiorInstances, defaultExterior, partition.unlockedRegions),
      diagnostics: [{
        code: "LAYOUT_MISSING_EXTERIOR_DEFAULT_APPLIED",
        message: "存档 layout 没有任何 exterior 实例（shop_facade / shop_frontage）；已仅回退默认 exterior（6 槽位 + 3 前坪模块），interior 布局保留。",
        issues: [],
      }],
    };
  }

  if (partition.exteriorIssues.length > 0) {
    const issues = partition.exteriorIssues;
    return {
      snapshot: snapshotFromParts(partition.interiorInstances, defaultExterior, partition.unlockedRegions),
      diagnostics: [{
        code: "LAYOUT_INVALID_EXTERIOR_DEFAULT_APPLIED",
        message: `存档 exterior 布局非法（${issues.length} 项${firstIssueLabel(issues)}）；已仅回退默认 exterior，interior 布局保留。`,
        issues,
      }],
    };
  }

  const snapshot = snapshotFromParts(partition.interiorInstances, partition.exteriorInstances, partition.unlockedRegions);
  return {
    snapshot,
    diagnostics: migratedFromVersion !== null ? [migratedDiagnostic()] : [],
  };
}

/** 服务层草稿操作结果：没有活动草稿时 draft 为 null，issues 为 LAYOUT_DRAFT_NOT_ACTIVE。 */
export type StoreLayoutServiceDraftOutcome =
  | { readonly ok: true; readonly draft: StoreLayoutDraft; readonly issues: readonly []; readonly instance?: StoreModuleInstance }
  | { readonly ok: false; readonly draft: StoreLayoutDraft | null; readonly issues: readonly StoreLayoutIssue[] };

export interface StoreLayoutRestoreResult {
  readonly service: StoreLayoutService;
  readonly diagnostics: readonly StoreLayoutDiagnostic[];
}

// ---------------------------------------------------------------------------------------------
// 店外渲染/编辑视图（getExteriorDraftView 返回值）
// ---------------------------------------------------------------------------------------------

export interface StoreFacadeSlotCandidateView {
  readonly catalogId: string;
  readonly displayName: string;
  readonly spriteAssetId: string;
  /** 该候选是否合法可用于本槽位（= 目录存在且 spaceId=shop_facade 且在 allowedCatalogIds 中）。 */
  readonly allowed: boolean;
  readonly selected: boolean;
}

export interface StoreFacadeSlotView {
  readonly id: string;
  readonly displayName: string;
  readonly rect: StoreRect;
  readonly gridX: number;
  readonly gridY: number;
  readonly allowedCatalogIds: readonly string[];
  readonly defaultCatalogId: string | null;
  readonly candidates: readonly StoreFacadeSlotCandidateView[];
  readonly selectedCatalogId: string | null;
  readonly selectedInstanceId: string | null;
  readonly selectedSpriteAssetId: string | null;
}

export interface StoreFrontageSlotView {
  readonly rect: StoreRect;
  readonly origin: { readonly x: number; readonly y: number };
  readonly gridWidth: number;
  readonly gridHeight: number;
  readonly doorClearance: StoreRect;
  readonly doorApproach: { readonly x: number; readonly y: number };
  /** 前坪可放置的目录模块（6 种 ext_* decoration；含 footprint/spriteAssetId/tags/effects）。 */
  readonly catalog: readonly StoreModuleCatalogEntry[];
  /** 当前（草稿/预览/已提交）前坪模块，已按 id 排序。 */
  readonly modules: readonly StoreModuleInstance[];
}

/** getExteriorDraftView()：只读视图；有草稿/预览时反映草稿/候选，无草稿时为已提交布局。 */
export interface StoreExteriorDraftView {
  readonly draftActive: boolean;
  readonly dirty: boolean;
  readonly revision: number;
  readonly previewActive: boolean;
  readonly snapshot: StoreLayoutSnapshot;
  readonly issues: readonly StoreLayoutIssue[];
  readonly world: { readonly width: number; readonly height: number };
  readonly gridSize: number;
  readonly storefront: StoreRect;
  readonly facadeSlots: readonly StoreFacadeSlotView[];
  readonly frontage: StoreFrontageSlotView;
}

/** getExteriorCatalog()：店外目录（facade 槽位定义 + 前坪目录 + 全部 exterior 目录）。 */
export interface StoreExteriorCatalogView {
  readonly facadeSlots: readonly StoreFacadeSlotDefinition[];
  readonly frontage: readonly StoreModuleCatalogEntry[];
  readonly modules: readonly StoreModuleCatalogEntry[];
  readonly definition: StoreLayoutDefinition["exterior"];
}

// ---------------------------------------------------------------------------------------------
// 店内装修/编辑视图（TASK-011B，getInteriorDraftView 返回值）
// ---------------------------------------------------------------------------------------------

export interface StoreInteriorModuleView {
  readonly id: string;
  readonly catalogId: string;
  readonly displayName: string;
  readonly kind: StoreModuleCatalogEntry["kind"];
  readonly gridX: number;
  readonly gridY: number;
  readonly rotation: StoreModuleRotation;
  readonly footprint: StoreFootprint;
  /** Canonical footprint above; coarse placement uses explicit user-facing coordinates below. */
  readonly placement?: {readonly gridX: number; readonly gridY: number; readonly footprint: StoreFootprint};
  /** 旋转后世界矩形（interior 世界 960×704，16px 网格）。 */
  readonly rect: StoreRect;
  readonly interactionPoint: StoreInteractionPoint | null;
  readonly rotatable: boolean;
  /** 目录中的美术 key（与 catalogId 一致：shelf_snacks/deco_warm_lamp/...）。 */
  readonly artKey: string;
  readonly shelfContainerId: string | null;
  readonly shelfCapacity: number | null;
  readonly shelfSpecCostCents: number | null;
  readonly shelfEnforceCategories: boolean;
  readonly productCategories: readonly string[];
}

/** 扩建区视图（室内）：已解锁状态与费用；坐标/行列供编辑器画区与提示。 */
export interface StoreExtensionView {
  readonly id: string;
  readonly displayName: string;
  readonly rect: StoreRect;
  readonly costCents: number;
  readonly unlocked: boolean;
  /** 零基格范围（含）。 */
  readonly gridX: number;
  readonly gridY: number;
  readonly cols: number;
  readonly rows: number;
}

/** getInteriorDraftView()：只读视图；有草稿/预览时反映草稿/候选，无草稿时为已提交布局。 */
export interface StoreInteriorDraftView {
  readonly draftActive: boolean;
  readonly dirty: boolean;
  readonly revision: number;
  readonly previewActive: boolean;
  readonly snapshot: StoreLayoutSnapshot;
  readonly issues: readonly StoreLayoutIssue[];
  readonly world: { readonly width: number; readonly height: number };
  readonly gridSize: number;
  readonly fixedRegions: readonly StoreFixedRegion[];
  /** 目录：3 货架 + 6 室内装饰（均为 shop_floor）。 */
  readonly catalog: readonly StoreModuleCatalogEntry[];
  /** 可新增的室内装饰（6 种；货架为固定 3 类不可增删）。 */
  readonly decorations: readonly StoreModuleCatalogEntry[];
  readonly modules: readonly StoreInteriorModuleView[];
  /** 当前快照已解锁扩建区（排序）。 */
  readonly unlockedRegions: readonly string[];
  readonly extensions: readonly StoreExtensionView[];
  /** 编辑器画格与 1 基行列用的共享空间（室内，默认 60×44，16px）。 */
  readonly gridSpace: {
    readonly spaceId: "shop_floor";
    readonly originX: number;
    readonly originY: number;
    readonly cellSize: number;
    readonly cols: number;
    readonly rows: number;
  };
  /** Explicit coarse placement lattice; gridSize still means canonical storage unit. */
  readonly placementGrid?: {readonly originX: number; readonly originY: number; readonly cellSize: number; readonly cols: number; readonly rows: number};
  /** 当前可渲染快照的可达性预检（确认时才最终拦截；UI 可提前提示）。 */
  readonly accessibility: StoreLayoutAccessibilityReport;
}

function draftIssue(code: StoreLayoutIssueCode, path: string, message: string, instanceId?: string): StoreLayoutIssue {
  return instanceId === undefined ? { code, path, message } : { code, path, message, instanceId };
}

export class StoreLayoutService {
  private committed: StoreLayoutSnapshot;
  private restSpace:BackroomRestValidated|null=null;
  private flexibleCommitGuard?:(plan:FlexibleBackroomPlan)=>boolean;
  public getFlexibleBackroomPlan():FlexibleBackroomPlan|null{return this.definition.flexibleBackroomPlan?readFlexibleBackroomPlan(this.definition.flexibleBackroomPlan):null;}
  public bindFlexibleBackroomCommitGuard(guard:(plan:FlexibleBackroomPlan)=>boolean):void{
    if(!isFlexibleBackroom(this.definition)||this.flexibleCommitGuard)throw Error("FLEXIBLE_BACKROOM_MODE_REQUIRED");this.flexibleCommitGuard=guard;
  }
  public previewFlexibleBackroom(raw:unknown,quantity=0,snapshot=this.getSnapshot()){
    const proof=resolveFlexibleBackroom(snapshot,this.definition,raw,quantity);
    if(!proof.ok)return proof;
    const food=resolvePreparedFoodSpace(snapshot,proof.physicalDefinition,proof.customerRoute);
    if(!food.ok)return {ok:false as const,issues:food.issues.map(i=>({code:i.code,detail:i.message,instanceId:i.instanceId}))};
    return proof;
  }
  private applyFlexibleProof(proof:BackroomRestValidated,snapshot:StoreLayoutSnapshot):void{
    this.definition={...proof.physicalDefinition,defaultLayout:snapshot};this.restSpace=proof;
  }
  public applyFlexibleBackroom(raw:unknown,quantity=0):void{
    const plan=readFlexibleBackroomPlan(raw);
    if(!this.flexibleCommitGuard?.(plan))throw Error("FLEXIBLE_BACKROOM_COMMIT_UNAUTHORIZED");
    const proof=this.previewFlexibleBackroom(plan,quantity);
    if(!proof.ok)throw Error(proof.issues.map(i=>i.detail).join("；"));
    this.applyFlexibleProof(proof,this.getSnapshot());
  }
  private restCommitGuard?: (installed:boolean)=>boolean;
  public bindControlledRestCommitGuard(guard:(installed:boolean)=>boolean):void{if(!isControlledBackroomRest(this.definition))throw Error("REST_PROFILE_REQUIRED");this.restCommitGuard=guard;}
  public getBackroomRestSpace():BackroomRestValidated|null{return this.restSpace;}
  public previewControlledRest(installed:boolean,quantity:number):BackroomRestValidated{return resolveControlledRestSpace(this.getSnapshot(),this.definition,installed,quantity);}
  public applyControlledRest(proof:BackroomRestValidated):void{if(!isControlledBackroomRest(this.definition)||!isControlledBackroomRest(proof.physicalDefinition)||!matchesControlledBackroomFloor(this.committed,proof.physicalDefinition))throw Error("REST_PROFILE_REQUIRED");const installed=proof.restSlots.length>0;if(this.restCommitGuard?.(installed)===false)throw Error("REST_INSTALLATION_UNPAID");const exact=resolveControlledRestSpace(this.getSnapshot(),this.definition,installed,0);if(JSON.stringify(exact.restFacilities)!==JSON.stringify(proof.restFacilities))throw Error("REST_INSTALLATION_GEOMETRY");this.definition=exact.physicalDefinition;this.restSpace=exact;}
  private draft: StoreLayoutDraft | null = null;
  /** UI 预览候选（可非法）：只在内存，不改变 draft、不进存档。 */
  private preview: StoreLayoutPreview | null = null;
  private readonly diagnostics: readonly StoreLayoutDiagnostic[];

  private constructor(
    private definition: StoreLayoutDefinition,
    committed: StoreLayoutSnapshot,
    diagnostics: readonly StoreLayoutDiagnostic[],
  ) {
    this.committed = committed;
    this.diagnostics = diagnostics;
  }

  /** 新局：默认布局（interior + exterior）来自 default-store-layout.json（经 config registry 校验）。 */
  public static createNew(definition: StoreLayoutDefinition, roomProfile?: StoreRoomProfile): StoreLayoutService {
    if (roomProfile === "coarse80-v1" && definition.interiorPlacementGrid === undefined) definition = definition.preparedFoodMode ? deriveCrowdShopDefinition(definition) : deriveCoarseShopDefinition(definition);
    const validation = validateStoreLayoutSnapshot(definition.defaultLayout, definition);
    if (!validation.ok) throw new StoreLayoutValidationError(validation.issues);
    const service=new StoreLayoutService(definition,validation.snapshot,[]);
    if(definition.flexibleBackroomPlan){const proof=service.previewFlexibleBackroom(definition.flexibleBackroomPlan);if(!proof.ok)throw Error(proof.issues.map(i=>i.detail).join(";"));service.applyFlexibleProof(proof,validation.snapshot);}
    return service;
  }

  /** 严格恢复 v2 快照：非法抛 StoreLayoutValidationError（validator 已保证传入的是合法快照）。 */
  public static restore(snapshot: StoreLayoutSnapshot, definition: StoreLayoutDefinition, flexiblePlan?:unknown): StoreLayoutService {
    definition = resolveProfiledShopDefinition(snapshot, definition);
    const validation = validateStoreLayoutSnapshot(snapshot, definition);
    if(!matchesControlledBackroomFloor(snapshot,definition))throw new Error("BACKROOM_FIXED_FLOOR_REQUIRED");
    if (!validation.ok) throw new StoreLayoutValidationError(validation.issues);
    if(isFlexibleBackroom(definition)){
      const service=new StoreLayoutService(definition,validation.snapshot,[]);
      const proof=service.previewFlexibleBackroom(flexiblePlan);
      if(!proof.ok)throw Error(proof.issues.map(i=>i.detail).join(";"));
      service.applyFlexibleProof(proof,validation.snapshot);return service;
    }
    if(definition.preparedFoodMode){
      const accessibility=validateStoreLayoutAccessibility(validation.snapshot,definition);
      if(!accessibility.ok)throw new StoreLayoutValidationError(accessibility.issues);
    }
    return new StoreLayoutService(definition, validation.snapshot, []);
  }

  /** 带回退的恢复（独立于 validator 的入口）：缺失/非法 → 默认 + 分区回退诊断挂到服务上。 */
  public static restoreOrFallback(rawLayout: unknown, definition: StoreLayoutDefinition): StoreLayoutRestoreResult {
    if(isControlledBackroom(definition)){const v=validateStoreLayoutSnapshot(rawLayout,definition);if(!v.ok||!matchesControlledBackroomFloor(v.snapshot,definition))throw Error("BACKROOM_FIXED_FLOOR_REQUIRED");return {service:new StoreLayoutService(definition,v.snapshot,[]),diagnostics:[]};}
    const resolution = resolveStoreLayoutSectionForSave(rawLayout, definition);
    const service = new StoreLayoutService(resolveProfiledShopDefinition(resolution.snapshot, definition), resolution.snapshot, resolution.diagnostics);
    return { service, diagnostics: resolution.diagnostics };
  }

  /**
   * TASK-025：极少数情况下经营结算在布局已提交后失败（预检已排除容量/品类/余额），
   * 用它把正式布局与草稿恢复到提交前，避免出现“布局生效但未扣费/未涨容量”的半提交状态。
   */
  public rollbackCommittedSnapshot(snapshot: StoreLayoutSnapshot, draft: StoreLayoutDraft | null = null): void {
    if(!matchesControlledBackroomFloor(snapshot,this.definition))throw Error("BACKROOM_FIXED_FLOOR_REQUIRED");
    const validation = validateStoreLayoutSnapshot(snapshot, this.definition);
    if (!validation.ok) throw new StoreLayoutValidationError(validation.issues);
    if(this.definition.flexibleBackroomPlan){
      const proof=this.previewFlexibleBackroom(this.definition.flexibleBackroomPlan,0,validation.snapshot);
      if(!proof.ok)throw Error("FLEXIBLE_ROLLBACK_INVALID");
      this.applyFlexibleProof(proof,validation.snapshot);
    }
    this.committed = validation.snapshot;
    this.draft = draft;
    this.preview = null;
  }

  // ---- 只读 API -------------------------------------------------------------------------

  /** 定义是 config registry 深冻结对象；只读返回（含 exterior.facadeSlots / frontage / 全部 catalog）。 */
  public getDefinition(): StoreLayoutDefinition {
    return this.definition;
  }

  /** 已提交布局（规范化、按 id 排序）的独立副本；修改返回值不会影响服务。 */
  public getSnapshot(): StoreLayoutSnapshot {
    return canonicalizeStoreLayoutSnapshot(this.committed);
  }

  /** 存档/导出入口：只包含已提交布局，绝不含草稿、preview 或撤销历史。 */
  public exportSnapshot(): StoreLayoutSnapshot {
    return this.getSnapshot();
  }

  /**
   * TASK-012D 渲染用只读快照（规范化、按 id 排序）：
   * - 有 preview 候选 → 返回含候选修改的快照（**即使非法**，供红色预览）；
   * - 否则有草稿 → 返回草稿 working 的规范快照；
   * - 否则等同已提交 exportSnapshot()。
   * 永远不会回退/清洗草稿或 preview；也不会进入存档。
   */
  public getRenderableSnapshot(): StoreLayoutSnapshot {
    if (this.preview !== null) return canonicalizeStoreLayoutSnapshot(this.preview.snapshot);
    if (this.draft !== null) return canonicalizeStoreLayoutSnapshot(this.draft.working);
    return this.getSnapshot();
  }

  /** exportPreviewSnapshot 是 getRenderableSnapshot 的别名（方便调用方语义）。 */
  public exportPreviewSnapshot(): StoreLayoutSnapshot {
    return this.getRenderableSnapshot();
  }

  /** 当前可渲染快照的 issues：preview 的 issues；无 preview 时校验草稿（通常为空）；无草稿 → []。 */
  public getRenderableIssues(): readonly StoreLayoutIssue[] {
    if (this.preview !== null) {
      return this.preview.issues.map((item) => ({ ...item }));
    }
    if (this.draft !== null) {
      const validation = validateStoreLayoutSnapshot(this.draft.working, this.definition);
      return validation.ok ? [] : validation.issues.map((item) => ({ ...item }));
    }
    return [];
  }

  public getDraftPreview(): StoreLayoutPreview | null {
    return this.preview;
  }

  public getInstances(): readonly StoreModuleInstance[] {
    return this.committed.instances.map((instance) => ({ ...instance }));
  }

  public getInstance(instanceId: string): StoreModuleInstance | null {
    const found = this.committed.instances.find((instance) => instance.id === instanceId);
    return found === undefined ? null : { ...found };
  }

  public getCatalogEntry(catalogId: string): StoreModuleCatalogEntry | null {
    return findStoreModuleCatalogEntry(this.definition, catalogId) ?? null;
  }

  public getFacadeSlotDefinitions(): readonly StoreFacadeSlotDefinition[] {
    return this.definition.exterior.facadeSlots;
  }

  public getExteriorCatalog(): StoreExteriorCatalogView {
    const modules = this.definition.modules.filter((entry) => entry.area === "exterior");
    return {
      facadeSlots: this.definition.exterior.facadeSlots,
      frontage: modules.filter((entry) => entry.spaceId === "shop_frontage"),
      modules,
      definition: this.definition.exterior,
    };
  }

  public getFrontageCatalog(): readonly StoreModuleCatalogEntry[] {
    return this.definition.modules.filter((entry) => entry.spaceId === "shop_frontage");
  }

  /** 实例旋转后的占地格数；实例不存在返回 null。 */
  public getFootprintCells(instanceId: string): StoreFootprint | null {
    const instance = this.committed.instances.find((candidate) => candidate.id === instanceId);
    if (instance === undefined) return null;
    const entry = findStoreModuleCatalogEntry(this.definition, instance.catalogId);
    if (entry === undefined) return null;
    return getModuleFootprintCells(entry.footprint, instance.rotation);
  }

  /** 世界矩形（interior 世界 / 前坪 origin + grid / facade 槽位 rect；见 StoreLayoutRules.getStoreModuleRect）。 */
  public getWorldRect(instanceId: string): StoreRect | null {
    const instance = this.committed.instances.find((candidate) => candidate.id === instanceId);
    if (instance === undefined) return null;
    const entry = findStoreModuleCatalogEntry(this.definition, instance.catalogId);
    if (entry === undefined) return null;
    return getStoreModuleRect(entry, instance, this.definition);
  }

  /** 交互点世界坐标（011C 可达性）；装饰/店外返回 null。 */
  public getInteractionPoint(instanceId: string): StoreInteractionPoint | null {
    const instance = this.committed.instances.find((candidate) => candidate.id === instanceId);
    if (instance === undefined) return null;
    const entry = findStoreModuleCatalogEntry(this.definition, instance.catalogId);
    if (entry === undefined) return null;
    return getStoreModuleInteractionPoint(entry, instance, this.definition);
  }

  public getModulesAtWorldPoint(worldX: number, worldY: number): readonly StoreModuleInstance[] {
    return findStoreModulesAtWorldPoint(this.definition, this.committed, worldX, worldY);
  }

  /** 最近一次读档/恢复产生的布局诊断（新局为空）；返回独立副本。 */
  public getDiagnostics(): readonly StoreLayoutDiagnostic[] {
    return this.diagnostics.map((diagnostic) => ({
      ...diagnostic,
      issues: diagnostic.issues.map((item) => ({ ...item })),
    }));
  }

  public validateLayout(raw: unknown): StoreLayoutValidationResult {
    return validateStoreLayoutSnapshot(raw, this.definition);
  }

  /** 011B 预览用：以已提交布局为背景校验一个候选实例（不修改状态；按空间自动套用规则）。 */
  public validatePlacement(instance: StoreModuleInstance, ignoreInstanceId?: string): readonly StoreLayoutIssue[] {
    const others = this.committed.instances.filter(
      (candidate) => candidate.id !== instance.id && (ignoreInstanceId === undefined || candidate.id !== ignoreInstanceId),
    );
    return validateStoreModulePlacement(instance, this.definition, others, { unlockedRegions: this.committed.unlockedRegions });
  }

  /**
   * TASK-012D 前坪候选校验（不修改状态）：按目录生成候选，校验边界/门净空/facade 槽位/重叠。
   * `ignoreInstanceId` 用于“移动已有前坪模块”时排除自身。
   */
  public validateFrontagePlacement(
    catalogId: string,
    gridX: number,
    gridY: number,
    rotation: StoreModuleRotation = 0,
    ignoreInstanceId?: string,
  ): readonly StoreLayoutIssue[] {
    const entry = findStoreModuleCatalogEntry(this.definition, catalogId);
    if (entry === undefined) {
      return [draftIssue("LAYOUT_UNKNOWN_CATALOG_ID", "$.instances", `catalogId "${catalogId}" 不在 default-store-layout.json 的模块目录中。`)];
    }
    if (entry.spaceId !== "shop_frontage") {
      return [draftIssue("LAYOUT_SPACE_CATALOG_MISMATCH", "$.instances.catalogId", `目录 ${entry.id} 属于 ${entry.spaceId}，不能放入前坪（shop_frontage）。`)];
    }
    const candidate: StoreModuleInstance = {
      id: ignoreInstanceId ?? "frontage_preview",
      catalogId,
      kind: entry.kind,
      area: entry.area,
      spaceId: entry.spaceId,
      slotId: null,
      gridX,
      gridY,
      rotation,
      level: 1,
    };
    const others = this.committed.instances.filter(
      (item) => item.id !== candidate.id && (ignoreInstanceId === undefined || item.id !== ignoreInstanceId),
    );
    return validateStoreModulePlacement(candidate, this.definition, others, { unlockedRegions: this.committed.unlockedRegions });
  }

  /** TASK-012D facade 槽位候选校验（不修改状态）：null=置空；非法候选返回 issues。 */
  public validateFacadeSelection(slotId: string, catalogId: string | null): readonly StoreLayoutIssue[] {
    const draft = createStoreLayoutDraft(this.committed);
    return previewStoreLayoutDraftOperation(draft, this.definition, { type: "set_facade_slot", slotId, catalogId }).issues;
  }

  /** TASK-011D：装修面板/信息卡用——当前可渲染快照下生效的店内增益来源与数值（封顶后）。 */
  public getInteriorEffectSummary(): { readonly lines: readonly string[]; readonly ok: boolean } {
    const snapshot = this.getRenderableSnapshot();
    const sources = new StoreLayoutEffects(this.definition).describeInterior(snapshot);
    const namesById = new Map(snapshot.instances.filter((item) => item.spaceId === "shop_floor").map((item) => [item.id, item.catalogId] as const));
    const order = ["local_price_multiplier", "local_purchase_weight", "local_patience_bonus"] as const;
    const labels: Record<string, string> = {
      local_price_multiplier: "售价",
      local_purchase_weight: "购买权重",
      local_patience_bonus: "耐心",
    };
    const grouped = new Map<string, { names: Map<string, string>; raw: number; cap: number }>();
    for (const source of sources) {
      for (const effect of source.effects) {
        if (effect.inRangeShelfInstanceIds.length === 0) continue;
        const key = effect.kind;
        const group = grouped.get(key) ?? { names: new Map<string, string>(), raw: 0, cap: Number.MAX_SAFE_INTEGER };
        if (!group.names.has(source.catalogId)) {
          group.names.set(source.catalogId, source.displayName);
          group.raw += effect.valueBps;
        }
        group.cap = Math.min(group.cap, effect.capBps);
        grouped.set(key, group);
      }
    }
    const lines: string[] = [];
    for (const kind of order) {
      const group = grouped.get(kind);
      if (group === undefined) continue;
      const effective = Math.min(group.raw, group.cap);
      const pct = (bps: number): string => `${(bps / 100).toFixed(bps % 100 === 0 ? 0 : 1)}%`;
      const names = Array.from(group.names.values()).join("、");
      lines.push(`${labels[kind]} +${pct(effective)} ← ${names}${group.raw > group.cap ? "（封顶）" : ""}`);
    }
    void namesById;
    return { lines, ok: lines.length > 0 };
  }

  /** TASK-012E：店外装修面板/信息卡用——已提交/草稿快照的到店吸引力与首购意愿（封顶后）及来源。 */
  public getExteriorEffectSummary(): { readonly lines: readonly string[]; readonly text: string; readonly ok: boolean } {
    const snapshot = this.getRenderableSnapshot();
    const ext = new StoreLayoutEffects(this.definition).resolveExterior(snapshot);
    const pct = (bps: number): string => `${(bps / 100).toFixed(bps % 100 === 0 ? 0 : 1)}%`;
    const attractionNames = Array.from(new Set(ext.contributions
      .filter((item) => item.kind === "shop_attraction" || item.kind === "footfall_weight")
      .map((item) => item.sourceDisplayName)));
    const intentNames = Array.from(new Set(ext.contributions
      .filter((item) => item.kind === "first_purchase_intent")
      .map((item) => item.sourceDisplayName)));
    const lines: string[] = [];
    if (attractionNames.length > 0) lines.push(`到店 +${pct(ext.attractionBonusBps)} ← ${attractionNames.join("、")}`);
    if (intentNames.length > 0) lines.push(`首购意愿 +${pct(ext.firstPurchaseIntentBonusBps)} ← ${intentNames.join("、")}`);
    return { lines, text: lines.join(" · "), ok: lines.length > 0 };
  }

  // ---- TASK-011B：店内装修（shop_floor）API ------------------------------------------------

  /** 室内目录：3 货架 + 6 装饰（shop_floor），顺序与资源一致。 */
  public getInteriorCatalog(): readonly StoreModuleCatalogEntry[] {
    return this.definition.modules.filter((entry) => entry.spaceId === "shop_floor");
  }

  /** 店内可新增装饰目录（6 种）；货架为固定 3 类，只允许拖拽/旋转，不允许新增/删除。 */
  public getInteriorDecorations(): readonly StoreModuleCatalogEntry[] {
    return this.definition.modules.filter((entry) => entry.spaceId === "shop_floor" && entry.kind === "decoration");
  }

  /** 当前可渲染快照的可达性校验（TASK-011C）；只读、确定性，不修改状态。 */
  public getInteriorAccessibilityReport(): StoreLayoutAccessibilityReport {
    return validateStoreLayoutAccessibility(this.getRenderableSnapshot(), this.definition);
  }

  /** TASK-011B：店内只读视图（固定区域 + 模块 rect/交互点 + 目录 + 当前 issues + 可达性预检）。 */
  /** Input adapter: unprojected logical world point -> canonical placement anchor. Never clamps. */
  public getInteriorPlacementAnchor(worldX:number,worldY:number): {readonly gridX:number;readonly gridY:number} {
    const space=createStorePlacementGridSpace(this.definition,this.getRenderableSnapshot().unlockedRegions);
    const cell=worldToGridCell(space,worldX,worldY);
    return placementGridToCanonical(space,this.definition,cell.gridX,cell.gridY);
  }

  public getInteriorDraftView(): StoreInteriorDraftView {
    const snapshot = this.getRenderableSnapshot();
    const issues = this.getRenderableIssues();
    const interior = snapshot.instances
      .filter((instance) => instance.spaceId === "shop_floor")
      .slice()
      .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    const modules: StoreInteriorModuleView[] = [];
    const placementSpace = createStorePlacementGridSpace(this.definition,snapshot.unlockedRegions);
    for (const instance of interior) {
      const entry = findStoreModuleCatalogEntry(this.definition, instance.catalogId);
      if (entry === undefined) continue;
      const coarse = this.definition.interiorPlacementGrid === undefined ? null : canonicalToPlacementGrid(placementSpace,this.definition,instance);
      const footprint = getModuleFootprintCells(entry.footprint,instance.rotation);
      modules.push({
        ...(coarse === null ? {} : {placement: {...coarse,footprint: {cellsX:footprint.cellsX*this.definition.gridSize/placementSpace.cellSize,cellsY:footprint.cellsY*this.definition.gridSize/placementSpace.cellSize}}}),
        id: instance.id,
        catalogId: instance.catalogId,
        displayName: entry.displayName,
        kind: entry.kind,
        gridX: instance.gridX,
        gridY: instance.gridY,
        rotation: instance.rotation,
        footprint: getModuleFootprintCells(entry.footprint, instance.rotation),
        rect: getStoreModuleRect(entry, instance, this.definition),
        interactionPoint: getStoreModuleInteractionPoint(entry, instance, this.definition),
        rotatable: entry.rotatable,
        artKey: entry.artKey,
        shelfContainerId: entry.shelfContainerId,
        shelfCapacity: entry.shelfCapacity,
        shelfSpecCostCents: entry.shelfSpecCostCents,
        shelfEnforceCategories: entry.shelfEnforceCategories,
        productCategories: [...entry.productCategories],
      });
    }
    const floorGrid = createStoreFloorGridSpace(this.definition);
    return {
      draftActive: this.draft !== null,
      dirty: this.draft !== null && isStoreLayoutDraftDirty(this.draft),
      revision: this.draft?.revision ?? 0,
      previewActive: this.preview !== null,
      snapshot,
      issues,
      world: { ...this.definition.world },
      gridSize: this.definition.gridSize,
      fixedRegions: this.definition.fixedRegions.map((region) => ({ ...region, rect: { ...region.rect }, accessPoint: region.accessPoint === null ? null : { ...region.accessPoint } })),
      catalog: this.getInteriorCatalog(),
      decorations: this.getInteriorDecorations(),
      modules,
      unlockedRegions: [...snapshot.unlockedRegions],
      extensions: this.definition.extensions.map((extension) => ({
        id: extension.id,
        displayName: extension.displayName,
        rect: { ...extension.rect },
        costCents: extension.costCents,
        unlocked: snapshot.unlockedRegions.includes(extension.id),
        gridX: (extension.rect.x - floorGrid.origin.x) / floorGrid.cellSize,
        gridY: (extension.rect.y - floorGrid.origin.y) / floorGrid.cellSize,
        cols: extension.rect.width / floorGrid.cellSize,
        rows: extension.rect.height / floorGrid.cellSize,
      })),
      gridSpace: {
        spaceId: "shop_floor",
        originX: floorGrid.origin.x,
        originY: floorGrid.origin.y,
        cellSize: floorGrid.cellSize,
        cols: floorGrid.cols,
        rows: floorGrid.rows,
      },
      ...(this.definition.interiorPlacementGrid === undefined ? {} : {placementGrid: {originX:placementSpace.origin.x,originY:placementSpace.origin.y,cellSize:placementSpace.cellSize,cols:placementSpace.cols,rows:placementSpace.rows}}),
      accessibility: validateStoreLayoutAccessibility(snapshot, this.definition),
    };
  }

  /**
   * TASK-011B：室内候选放置校验（不修改状态）；只允许 shop_floor 目录。
   * ignoreInstanceId 用于移动已有模块时排除自身。
   */
  public validateInteriorPlacement(
    catalogId: string,
    gridX: number,
    gridY: number,
    rotation: StoreModuleRotation = 0,
    ignoreInstanceId?: string,
  ): readonly StoreLayoutIssue[] {
    const entry = findStoreModuleCatalogEntry(this.definition, catalogId);
    if (entry === undefined) {
      return [draftIssue("LAYOUT_UNKNOWN_CATALOG_ID", "$.instances", `catalogId "${catalogId}" 不在 default-store-layout.json 的模块目录中。`)];
    }
    if (entry.spaceId !== "shop_floor") {
      return [draftIssue("LAYOUT_SPACE_CATALOG_MISMATCH", "$.instances.catalogId", `目录 ${entry.id} 属于 ${entry.spaceId}，不能放入室内（shop_floor）。`)];
    }
    const candidate: StoreModuleInstance = {
      id: ignoreInstanceId ?? "interior_preview",
      catalogId,
      kind: entry.kind,
      area: "interior",
      spaceId: "shop_floor",
      slotId: null,
      gridX,
      gridY,
      rotation,
      level: 1,
    };
    const others = this.committed.instances.filter((item) => item.id !== candidate.id);
    return validateStoreModulePlacement(candidate, this.definition, others, { unlockedRegions: this.committed.unlockedRegions });
  }

  private nextInteriorInstanceId(catalogId: string, base: StoreLayoutSnapshot): string {
    const existing = new Set(base.instances.map((instance) => instance.id));
    for (let suffix = 1; suffix < 10000; suffix += 1) {
      const candidate = `${catalogId}_${suffix}`;
      if (!existing.has(candidate)) return candidate;
    }
    return `${catalogId}_overflow`;
  }

  /**
   * TASK-011B：新增室内装饰模块（自动生成唯一 id `<catalogId>_<n>`；也可传 instanceId 覆盖）。
   * 仅允许 6 种室内装饰；3 类货架为固定可移动品类（不可新增/删除；缺少货架会在确认时被可达性校验拒绝）。
   */
  public addInteriorModule(
    catalogId: string,
    gridX: number,
    gridY: number,
    rotation: StoreModuleRotation = 0,
    instanceId?: string,
  ): StoreLayoutServiceDraftOutcome {
    if (this.draft === null) {
      return {
        ok: false,
        draft: null,
        issues: [draftIssue("LAYOUT_DRAFT_NOT_ACTIVE", "$", "没有进行中的装修草稿；请先调用 startDraft()。")],
      };
    }
    const entry = findStoreModuleCatalogEntry(this.definition, catalogId);
    if (entry === undefined) {
      return {
        ok: false,
        draft: this.draft,
        issues: [draftIssue("LAYOUT_UNKNOWN_CATALOG_ID", "$.instances.catalogId", `catalogId "${catalogId}" 不在 default-store-layout.json 的模块目录中。`)],
      };
    }
    if (entry.spaceId !== "shop_floor" || entry.kind !== "decoration") {
      return {
        ok: false,
        draft: this.draft,
        issues: [draftIssue("LAYOUT_SPACE_CATALOG_MISMATCH", "$.instances.catalogId", `只能新增室内装饰；${catalogId} 为货架/店外目录，不可通过 addInteriorModule 新增。`)],
      };
    }
    const instance: StoreModuleInstance = {
      id: instanceId ?? this.nextInteriorInstanceId(catalogId, this.draft.working),
      catalogId,
      kind: entry.kind,
      area: "interior",
      spaceId: "shop_floor",
      slotId: null,
      gridX,
      gridY,
      rotation,
      level: 1,
    };
    const outcome = this.applyDraftOperation({ type: "add", instance });
    if (outcome.ok) {
      return { ok: true, draft: outcome.draft, issues: [], instance: { ...instance } };
    }
    return outcome;
  }

  /** TASK-011B：室内新增候选预览（含非法候选红显；不修改 draft/存档）。 */
  public previewAddInteriorModule(
    catalogId: string,
    gridX: number,
    gridY: number,
    rotation: StoreModuleRotation = 0,
  ): StoreLayoutPreview {
    const entry = findStoreModuleCatalogEntry(this.definition, catalogId);
    if (this.draft === null || entry === undefined) {
      return {
        ok: false,
        snapshot: this.getRenderableSnapshot(),
        issues: [draftIssue(
          this.draft === null ? "LAYOUT_DRAFT_NOT_ACTIVE" : "LAYOUT_UNKNOWN_CATALOG_ID",
          this.draft === null ? "$" : "$.instances.catalogId",
          this.draft === null ? "没有进行中的装修草稿；请先调用 startDraft()。" : `catalogId "${catalogId}" 不在 default-store-layout.json 的模块目录中。`,
        )],
      };
    }
    const existingIds = new Set(this.draft.working.instances.map((instance) => instance.id));
    let previewId = `${catalogId}_preview`;
    for (let suffix = 1; existingIds.has(previewId); suffix += 1) previewId = `${catalogId}_preview_${suffix}`;
    const instance: StoreModuleInstance = {
      id: previewId,
      catalogId,
      kind: entry.kind,
      area: "interior",
      spaceId: "shop_floor",
      slotId: null,
      gridX,
      gridY,
      rotation,
      level: 1,
    };
    return this.previewOperation({ type: "add", instance });
  }

  /** TASK-012D：店外只读视图（facade 槽位候选/当前选择 + 前坪目录/当前模块 + 当前 issues/snapshot）。 */
  public getExteriorDraftView(): StoreExteriorDraftView {
    const snapshot = this.getRenderableSnapshot();
    const issues = this.getRenderableIssues();
    const exterior = this.definition.exterior;
    const facadeInstances = snapshot.instances.filter((instance) => instance.spaceId === "shop_facade");
    const frontageInstances = snapshot.instances.filter((instance) => instance.spaceId === "shop_frontage").slice().sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    const facadeBySlot = new Map<string, StoreModuleInstance>();
    for (const instance of facadeInstances) {
      if (instance.slotId !== null && !facadeBySlot.has(instance.slotId)) facadeBySlot.set(instance.slotId, instance);
    }
    const facadeSlots: StoreFacadeSlotView[] = exterior.facadeSlots.map((slot) => {
      const selected = facadeBySlot.get(slot.id);
      const selectedEntry = selected === undefined ? undefined : findStoreModuleCatalogEntry(this.definition, selected.catalogId);
      const candidates: StoreFacadeSlotCandidateView[] = slot.allowedCatalogIds.map((catalogId) => {
        const entry = findStoreModuleCatalogEntry(this.definition, catalogId);
        const allowed = entry !== undefined && entry.area === "exterior" && entry.spaceId === "shop_facade" && slot.allowedCatalogIds.includes(catalogId) && entry.slotIds.includes(slot.id);
        return {
          catalogId,
          displayName: entry?.displayName ?? catalogId,
          spriteAssetId: entry?.spriteAssetId ?? "",
          allowed,
          selected: selected !== undefined && selected.catalogId === catalogId,
        };
      });
      // 非法预览（例如把雨棚候选塞进招牌槽）：当前选中的候选不在 allowedCatalogIds 里，
      // 仍追加一条 allowed:false / selected:true 的候选，便于 UI 红显“当前非法选择”。
      if (selected !== undefined && !slot.allowedCatalogIds.includes(selected.catalogId)) {
        candidates.push({
          catalogId: selected.catalogId,
          displayName: selectedEntry?.displayName ?? selected.catalogId,
          spriteAssetId: selectedEntry?.spriteAssetId ?? "",
          allowed: false,
          selected: true,
        });
      }
      return {
        id: slot.id,
        displayName: slot.displayName,
        rect: { ...slot.rect },
        gridX: slot.gridX,
        gridY: slot.gridY,
        allowedCatalogIds: [...slot.allowedCatalogIds],
        defaultCatalogId: slot.defaultCatalogId,
        candidates,
        selectedCatalogId: selected?.catalogId ?? null,
        selectedInstanceId: selected?.id ?? null,
        selectedSpriteAssetId: selectedEntry?.spriteAssetId ?? null,
      };
    });
    return {
      draftActive: this.draft !== null,
      dirty: this.draft !== null && isStoreLayoutDraftDirty(this.draft),
      revision: this.draft?.revision ?? 0,
      previewActive: this.preview !== null,
      snapshot,
      issues,
      world: { ...exterior.world },
      gridSize: this.definition.gridSize,
      storefront: { ...exterior.storefront },
      facadeSlots,
      frontage: {
        rect: { ...exterior.frontage },
        origin: { x: exterior.frontage.x, y: exterior.frontage.y },
        gridWidth: exterior.frontage.width / this.definition.gridSize,
        gridHeight: exterior.frontage.height / this.definition.gridSize,
        doorClearance: { ...exterior.doorClearance },
        doorApproach: { ...exterior.doorApproach },
        catalog: this.getFrontageCatalog(),
        modules: frontageInstances.map((instance) => ({ ...instance })),
      },
    };
  }

  // ---- 草稿 API（不存档；interior + exterior 共用） -----------------------------------------

  /** 进入装修草稿；若已有草稿则返回同一草稿（幂等，不覆盖）。会清空 UI preview。 */
  public startDraft(): StoreLayoutDraft {
    if (this.draft === null) {
      this.draft = createStoreLayoutDraft(this.committed);
    }
    this.preview = null;
    return this.draft;
  }

  public getDraft(): StoreLayoutDraft | null {
    return this.draft;
  }

  public isDraftDirty(): boolean {
    return this.draft !== null && isStoreLayoutDraftDirty(this.draft);
  }

  public hasDraftPreview(): boolean {
    return this.preview !== null;
  }

  public clearDraftPreview(): void {
    this.preview = null;
  }

  /**
   * 统一草稿操作入口（interior + exterior）：add / move / rotate / delete / set_facade_slot。
   * 成功 → 更新 draft 并清空 preview；失败 → draft 不变（保留最近 preview 以便显示红显 + issues）。
   */
  public applyDraftOperation(operation: StoreLayoutDraftOperation): StoreLayoutServiceDraftOutcome {
    if (this.draft === null) {
      return {
        ok: false,
        draft: null,
        issues: [draftIssue("LAYOUT_DRAFT_NOT_ACTIVE", "$", "没有进行中的装修草稿；请先调用 startDraft()。")],
      };
    }
    const outcome = applyStoreLayoutDraftOperation(this.draft, this.definition, operation);
    if (outcome.ok) {
      this.draft = outcome.draft;
      this.preview = null;
    }
    return outcome;
  }

  public addDraftModule(instance: StoreModuleInstance): StoreLayoutServiceDraftOutcome {
    return this.applyDraftOperation({ type: "add", instance });
  }

  public moveDraftModule(instanceId: string, gridX: number, gridY: number): StoreLayoutServiceDraftOutcome {
    return this.applyDraftOperation({ type: "move", instanceId, gridX, gridY });
  }

  public rotateDraftModule(instanceId: string, rotation: StoreModuleRotation): StoreLayoutServiceDraftOutcome {
    return this.applyDraftOperation({ type: "rotate", instanceId, rotation });
  }

  public deleteDraftModule(instanceId: string): StoreLayoutServiceDraftOutcome {
    return this.applyDraftOperation({ type: "delete", instanceId });
  }

  /** facade 固定槽位替换/置空；只有 allowedCatalogIds 里的候选合法。 */
  public setFacadeSlot(slotId: string, catalogId: string | null): StoreLayoutServiceDraftOutcome {
    return this.applyDraftOperation({ type: "set_facade_slot", slotId, catalogId });
  }

  /** TASK-025：给既有室内货架换同容器的规格（保留实例 id / 库存 / 定价 / 成本）。 */
  public setShelfVariant(instanceId: string, catalogId: string): StoreLayoutServiceDraftOutcome {
    return this.applyDraftOperation({ type: "set_shelf_variant", instanceId, catalogId });
  }

  /** TASK-025：在草稿中解锁扩建区（确认时统一结算费用；取消/余额不足不扣费）。 */
  public unlockExtension(extensionId: string): StoreLayoutServiceDraftOutcome {
    return this.applyDraftOperation({ type: "unlock_extension", extensionId });
  }

  private nextFrontageInstanceId(catalogId: string): string {
    const existing = new Set((this.draft?.working ?? this.committed).instances.map((instance) => instance.id));
    for (let suffix = 1; suffix < 10000; suffix += 1) {
      const candidate = `${catalogId}_${suffix}`;
      if (!existing.has(candidate)) return candidate;
    }
    return `${catalogId}_overflow`;
  }

  /**
   * 新增前坪模块（自动生成唯一 id `<catalogId>_<n>`，如 ext_pot_flower_1；也可传 instanceId 覆盖）。
   * 返回 outcome 额外带 `instance`（成功时）便于 UI 立即选中刚添加的模块。
   */
  public addFrontageModule(
    catalogId: string,
    gridX: number,
    gridY: number,
    rotation: StoreModuleRotation = 0,
    instanceId?: string,
  ): StoreLayoutServiceDraftOutcome {
    if (this.draft === null) {
      return {
        ok: false,
        draft: null,
        issues: [draftIssue("LAYOUT_DRAFT_NOT_ACTIVE", "$", "没有进行中的装修草稿；请先调用 startDraft()。")],
      };
    }
    const entry = findStoreModuleCatalogEntry(this.definition, catalogId);
    if (entry === undefined) {
      return {
        ok: false,
        draft: this.draft,
        issues: [draftIssue("LAYOUT_UNKNOWN_CATALOG_ID", "$.instances.catalogId", `catalogId "${catalogId}" 不在 default-store-layout.json 的模块目录中。`)],
      };
    }
    const instance: StoreModuleInstance = {
      id: instanceId ?? this.nextFrontageInstanceId(catalogId),
      catalogId,
      kind: entry.kind,
      area: "exterior",
      spaceId: "shop_frontage",
      slotId: null,
      gridX,
      gridY,
      rotation,
      level: 1,
    };
    const outcome = this.applyDraftOperation({ type: "add", instance });
    if (outcome.ok) {
      return { ok: true, draft: outcome.draft, issues: [], instance: { ...instance } };
    }
    return outcome;
  }

  public undoDraftOperation(): StoreLayoutServiceDraftOutcome {
    if (this.draft === null) {
      return {
        ok: false,
        draft: null,
        issues: [draftIssue("LAYOUT_DRAFT_NOT_ACTIVE", "$", "没有进行中的装修草稿；请先调用 startDraft()。")],
      };
    }
    const outcome = undoStoreLayoutDraftOperation(this.draft);
    if (outcome.ok) {
      this.draft = outcome.draft;
      this.preview = null;
    }
    return outcome;
  }

  /**
   * 确认提交：只有整份草稿通过严格校验（interior + exterior）才更新正式布局并结束草稿；
   * 失败时正式布局与草稿都保持不变。未进入草稿时返回失败（LAYOUT_DRAFT_NOT_ACTIVE）。
   */
  public commitDraft(): StoreLayoutCommitOutcome {
    if (this.draft === null) {
      return {
        ok: false,
        snapshot: null,
        issues: [draftIssue("LAYOUT_DRAFT_NOT_ACTIVE", "$", "没有进行中的装修草稿可提交。")],
      };
    }
    const outcome = commitStoreLayoutDraft(this.draft, this.definition);
    if(outcome.ok&&!matchesControlledBackroomFloor(outcome.snapshot,this.definition))return {ok:false,snapshot:null,issues:[{code:"LAYOUT_CROWD_ACTIVE",path:"$.layout",message:"当前后场试验固定室内格与仓架；暂仅允许外观装修。"}]};
    if (!outcome.ok) return outcome;
    // TASK-011C：确认装修时必须验证入口/货架交互点/收银队列/收银台/库存区/出口可达且通道净宽 ≥64px；
    // 失败时正式布局与草稿都保持不变（草稿可继续调整或取消）。
    const accessibility = validateStoreLayoutAccessibility(outcome.snapshot, this.definition);
    if (!accessibility.ok) {
      return { ok: false, snapshot: null, issues: accessibility.issues.map((issue) => ({ ...issue })) };
    }
    if(this.definition.flexibleBackroomPlan){
      const proof=this.previewFlexibleBackroom(this.definition.flexibleBackroomPlan,0,outcome.snapshot);
      if(!proof.ok)return {ok:false,snapshot:null,issues:proof.issues.map(i=>draftIssue("LAYOUT_CROWD_ACTIVE","$.layout",i.detail,i.instanceId))};
      this.applyFlexibleProof(proof,outcome.snapshot);
    }
    this.committed = outcome.snapshot;
    this.draft = null;
    this.preview = null;
    return outcome;
  }

  /** 取消：丢弃草稿与 preview，正式布局保持进入草稿前的状态（完全回滚）。 */
  public cancelDraft(): void {
    this.draft = null;
    this.preview = null;
  }

  // ---- 预览 API（UI 红显；不修改 draft / 不进存档） -----------------------------------------

  private previewOperation(operation: StoreLayoutDraftOperation): StoreLayoutPreview {
    if (this.draft === null) {
      return {
        ok: false,
        snapshot: this.getRenderableSnapshot(),
        issues: [draftIssue("LAYOUT_DRAFT_NOT_ACTIVE", "$", "没有进行中的装修草稿；请先调用 startDraft()。")],
      };
    }
    const preview = previewStoreLayoutDraftOperation(this.draft, this.definition, operation);
    this.preview = preview;
    return { ...preview, snapshot: cloneStoreLayoutSnapshot(preview.snapshot), issues: preview.issues.map((item) => ({ ...item })) };
  }

  /**
   * 预览任意草稿操作（候选修改即使非法也会进入 getRenderableSnapshot / getExteriorDraftView().snapshot，
   * 并以 getRenderableIssues() 返回问题；用于红色非法预览）。不修改 draft；不进入存档。
   */
  public previewDraftOperation(operation: StoreLayoutDraftOperation): StoreLayoutPreview {
    return this.previewOperation(operation);
  }

  public previewAddFrontageModule(
    catalogId: string,
    gridX: number,
    gridY: number,
    rotation: StoreModuleRotation = 0,
  ): StoreLayoutPreview {
    if (this.draft === null) return this.previewOperation({ type: "add", instance: { id: "x", catalogId, kind: "decoration", area: "exterior", spaceId: "shop_frontage", slotId: null, gridX, gridY, rotation, level: 1 } });
    const work = this.draft.working;
    const existingIds = new Set(work.instances.map((instance) => instance.id));
    let previewId = `${catalogId}_preview`;
    for (let suffix = 1; existingIds.has(previewId); suffix += 1) previewId = `${catalogId}_preview_${suffix}`;
    const entry = findStoreModuleCatalogEntry(this.definition, catalogId);
    const instance: StoreModuleInstance = {
      id: previewId,
      catalogId,
      kind: entry?.kind ?? "decoration",
      area: "exterior",
      spaceId: "shop_frontage",
      slotId: null,
      gridX,
      gridY,
      rotation,
      level: 1,
    };
    return this.previewOperation({ type: "add", instance });
  }

  public previewMoveDraftModule(instanceId: string, gridX: number, gridY: number): StoreLayoutPreview {
    return this.previewOperation({ type: "move", instanceId, gridX, gridY });
  }

  public previewRotateDraftModule(instanceId: string, rotation: StoreModuleRotation): StoreLayoutPreview {
    return this.previewOperation({ type: "rotate", instanceId, rotation });
  }

  public previewSetFacadeSlot(slotId: string, catalogId: string | null): StoreLayoutPreview {
    return this.previewOperation({ type: "set_facade_slot", slotId, catalogId });
  }
}

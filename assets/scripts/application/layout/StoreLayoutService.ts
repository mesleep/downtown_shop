/**
 * TASK-011A — StoreLayout 应用服务。
 *
 * 持有唯一权威的「已提交布局」+（装修中的）内存草稿。对外提供只读查询、草稿操作
 * （add/move/rotate/delete/undo）、提交/取消、校验、快照导出，以及读档回退诊断。
 *
 * - 草稿 StoreLayoutDraft 只在内存；exportSnapshot() 永远只导出已提交布局。
 * - 所有方法纯确定性：不读现实时间、不用 Math.random、不依赖存储。
 * - 非法/缺失布局的读档回退（默认布局 + 诊断）由 resolveStoreLayoutSectionForSave 完成，
 *   GameSaveSnapshotValidator 与 restoreOrFallback 共用同一逻辑。
 */

import {
  type StoreFootprint,
  type StoreInteractionPoint,
  type StoreLayoutDefinition,
  type StoreLayoutDiagnostic,
  type StoreLayoutIssue,
  type StoreLayoutSnapshot,
  type StoreLayoutValidationResult,
  type StoreModuleCatalogEntry,
  type StoreModuleInstance,
  type StoreModuleRotation,
  type StoreRect,
} from "../../domain/layout/StoreLayoutTypes";
import {
  canonicalizeStoreLayoutSnapshot,
  cloneStoreLayoutSnapshot,
  findStoreModuleCatalogEntry,
  findStoreModulesAtWorldPoint,
  getModuleFootprintCells,
  getStoreModuleInteractionPoint,
  getStoreModuleRect,
  validateStoreLayoutSnapshot,
  validateStoreModulePlacement,
} from "../../domain/layout/StoreLayoutRules";
import {
  applyStoreLayoutDraftOperation,
  commitStoreLayoutDraft,
  createStoreLayoutDraft,
  isStoreLayoutDraftDirty,
  undoStoreLayoutDraftOperation,
  type StoreLayoutCommitOutcome,
  type StoreLayoutDraft,
  type StoreLayoutDraftOperation,
  type StoreLayoutDraftOutcome,
} from "../../domain/layout/StoreLayout";

/** 严格恢复（restore）遇到非法布局时抛出；issues 给出具体字段与原因。 */
export class StoreLayoutValidationError extends Error {
  public constructor(public readonly issues: readonly StoreLayoutIssue[]) {
    super(`STORE_LAYOUT_INVALID: ${issues.map((item) => `${item.code}@${item.path}`).join(", ") || "unknown"}`);
    this.name = "StoreLayoutValidationError";
  }
}

export interface StoreLayoutSaveResolutionOptions {
  /** 旧存档迁移来源版本（1/2/3）；非空时补默认布局会带 LAYOUT_MIGRATED_DEFAULT_APPLIED 诊断。 */
  readonly migratedFromVersion?: number | null;
}

export interface StoreLayoutSaveResolution {
  readonly snapshot: StoreLayoutSnapshot;
  readonly diagnostics: readonly StoreLayoutDiagnostic[];
}

function defaultFallbackSnapshot(definition: StoreLayoutDefinition): StoreLayoutSnapshot {
  return cloneStoreLayoutSnapshot(definition.defaultLayout);
}

/**
 * 读档/迁移时解析 layout section：
 * - 有合法 layout → 规范化后使用（按 id 排序）；
 * - 缺失 → 默认布局 + LAYOUT_MISSING_DEFAULT_APPLIED（旧档迁移来源时为 LAYOUT_MIGRATED_DEFAULT_APPLIED）；
 * - 非法（结构/字段/目录/越界/重叠/浮点坐标/重复 id…）→ 默认布局 + LAYOUT_INVALID_DEFAULT_APPLIED，
 *   诊断 issues 保留全部具体原因。**绝不因为布局非法而拒绝整份存档**（经营数据照常恢复）。
 * 不修改入参；返回的 snapshot 是独立深拷贝。
 */
export function resolveStoreLayoutSectionForSave(
  rawLayout: unknown,
  definition: StoreLayoutDefinition,
  options: StoreLayoutSaveResolutionOptions = {},
): StoreLayoutSaveResolution {
  const migratedFromVersion = options.migratedFromVersion ?? null;
  if (rawLayout === undefined) {
    if (migratedFromVersion !== null) {
      return {
        snapshot: defaultFallbackSnapshot(definition),
        diagnostics: [{
          code: "LAYOUT_MIGRATED_DEFAULT_APPLIED",
          message: `存档为 schema v${migratedFromVersion}，不含布局数据；已按 default-store-layout.json 确定性补齐默认货架布局（不随机生成模块）。`,
          issues: [],
        }],
      };
    }
    return {
      snapshot: defaultFallbackSnapshot(definition),
      diagnostics: [{
        code: "LAYOUT_MISSING_DEFAULT_APPLIED",
        message: "存档缺少 layout section；已回退到 default-store-layout.json 的默认布局。",
        issues: [],
      }],
    };
  }
  const validation = validateStoreLayoutSnapshot(rawLayout, definition);
  if (validation.ok) {
    if (migratedFromVersion !== null) {
      return {
        snapshot: validation.snapshot,
        diagnostics: [{
          code: "LAYOUT_MIGRATED_DEFAULT_APPLIED",
          message: `存档为 schema v${migratedFromVersion}；已按 default-store-layout.json 确定性补齐默认货架布局（不随机生成模块）。`,
          issues: [],
        }],
      };
    }
    return { snapshot: validation.snapshot, diagnostics: [] };
  }
  const first = validation.issues[0];
  return {
    snapshot: defaultFallbackSnapshot(definition),
    diagnostics: [{
      code: "LAYOUT_INVALID_DEFAULT_APPLIED",
      message: `存档 layout section 非法（${validation.issues.length} 项${first === undefined ? "" : `，例如 ${first.code}@${first.path}`}）；已回退到 default-store-layout.json 的默认布局，其余经营数据保留。`,
      issues: validation.issues,
    }],
  };
}

/** 服务层草稿操作结果：没有活动草稿时 draft 为 null，issues 为 LAYOUT_DRAFT_NOT_ACTIVE。 */
export type StoreLayoutServiceDraftOutcome =
  | { readonly ok: true; readonly draft: StoreLayoutDraft; readonly issues: readonly [] }
  | { readonly ok: false; readonly draft: StoreLayoutDraft | null; readonly issues: readonly StoreLayoutIssue[] };

export interface StoreLayoutRestoreResult {
  readonly service: StoreLayoutService;
  readonly diagnostics: readonly StoreLayoutDiagnostic[];
}

export class StoreLayoutService {
  private committed: StoreLayoutSnapshot;
  private draft: StoreLayoutDraft | null = null;
  private readonly diagnostics: readonly StoreLayoutDiagnostic[];

  private constructor(
    private readonly definition: StoreLayoutDefinition,
    committed: StoreLayoutSnapshot,
    diagnostics: readonly StoreLayoutDiagnostic[],
  ) {
    this.committed = committed;
    this.diagnostics = diagnostics;
  }

  /** 新局：默认布局来自 default-store-layout.json（经 config registry 校验）。 */
  public static createNew(definition: StoreLayoutDefinition): StoreLayoutService {
    const validation = validateStoreLayoutSnapshot(definition.defaultLayout, definition);
    if (!validation.ok) throw new StoreLayoutValidationError(validation.issues);
    return new StoreLayoutService(definition, validation.snapshot, []);
  }

  /** 严格恢复：非法布局抛 StoreLayoutValidationError（validator 已保证传入的是合法快照）。 */
  public static restore(snapshot: StoreLayoutSnapshot, definition: StoreLayoutDefinition): StoreLayoutService {
    const validation = validateStoreLayoutSnapshot(snapshot, definition);
    if (!validation.ok) throw new StoreLayoutValidationError(validation.issues);
    return new StoreLayoutService(definition, validation.snapshot, []);
  }

  /**
   * 带回退的恢复（独立于 validator 的入口）：缺失/非法 layout 回退默认布局并把诊断挂到服务上
   * （getDiagnostics()）。TASK-011B 编辑器/调试工具可直接使用。
   */
  public static restoreOrFallback(rawLayout: unknown, definition: StoreLayoutDefinition): StoreLayoutRestoreResult {
    const resolution = resolveStoreLayoutSectionForSave(rawLayout, definition);
    const service = new StoreLayoutService(definition, resolution.snapshot, resolution.diagnostics);
    return { service, diagnostics: resolution.diagnostics };
  }

  // ---- 只读 API -------------------------------------------------------------------------

  /** 定义是 config registry 深冻结对象；只读返回。 */
  public getDefinition(): StoreLayoutDefinition {
    return this.definition;
  }

  /** 已提交布局（规范化、按 id 排序）的独立副本；修改返回值不会影响服务。 */
  public getSnapshot(): StoreLayoutSnapshot {
    return canonicalizeStoreLayoutSnapshot(this.committed);
  }

  /** 存档/导出入口：只包含已提交布局，绝不含草稿或撤销历史。 */
  public exportSnapshot(): StoreLayoutSnapshot {
    return this.getSnapshot();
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

  /** 实例旋转后的占地格数；实例不存在返回 null。 */
  public getFootprintCells(instanceId: string): StoreFootprint | null {
    const instance = this.committed.instances.find((candidate) => candidate.id === instanceId);
    if (instance === undefined) return null;
    const entry = findStoreModuleCatalogEntry(this.definition, instance.catalogId);
    if (entry === undefined) return null;
    return getModuleFootprintCells(entry.footprint, instance.rotation);
  }

  public getWorldRect(instanceId: string): StoreRect | null {
    const instance = this.committed.instances.find((candidate) => candidate.id === instanceId);
    if (instance === undefined) return null;
    const entry = findStoreModuleCatalogEntry(this.definition, instance.catalogId);
    if (entry === undefined) return null;
    return getStoreModuleRect(entry, instance);
  }

  /** 交互点世界坐标（011C 可达性）；装饰返回 null。 */
  public getInteractionPoint(instanceId: string): StoreInteractionPoint | null {
    const instance = this.committed.instances.find((candidate) => candidate.id === instanceId);
    if (instance === undefined) return null;
    const entry = findStoreModuleCatalogEntry(this.definition, instance.catalogId);
    if (entry === undefined) return null;
    return getStoreModuleInteractionPoint(entry, instance);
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

  /** 011B 预览用：以已提交布局为背景校验一个候选实例（不修改状态）。 */
  public validatePlacement(instance: StoreModuleInstance, ignoreInstanceId?: string): readonly StoreLayoutIssue[] {
    const others = this.committed.instances.filter(
      (candidate) => candidate.id !== instance.id && (ignoreInstanceId === undefined || candidate.id !== ignoreInstanceId),
    );
    return validateStoreModulePlacement(instance, this.definition, others);
  }

  // ---- 草稿 API（不存档） ----------------------------------------------------------------

  /** 进入装修草稿；若已有草稿则返回同一草稿（幂等，不覆盖）。 */
  public startDraft(): StoreLayoutDraft {
    if (this.draft === null) {
      this.draft = createStoreLayoutDraft(this.committed);
    }
    return this.draft;
  }

  public getDraft(): StoreLayoutDraft | null {
    return this.draft;
  }

  public isDraftDirty(): boolean {
    return this.draft !== null && isStoreLayoutDraftDirty(this.draft);
  }

  private applyDraftOperation(operation: StoreLayoutDraftOperation): StoreLayoutServiceDraftOutcome {
    if (this.draft === null) {
      return {
        ok: false,
        draft: null,
        issues: [{ code: "LAYOUT_DRAFT_NOT_ACTIVE", path: "$", message: "没有进行中的装修草稿；请先调用 startDraft()。" }],
      };
    }
    const outcome: StoreLayoutDraftOutcome = applyStoreLayoutDraftOperation(this.draft, this.definition, operation);
    if (outcome.ok) this.draft = outcome.draft;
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

  public undoDraftOperation(): StoreLayoutServiceDraftOutcome {
    if (this.draft === null) {
      return {
        ok: false,
        draft: null,
        issues: [{ code: "LAYOUT_DRAFT_NOT_ACTIVE", path: "$", message: "没有进行中的装修草稿；请先调用 startDraft()。" }],
      };
    }
    const outcome = undoStoreLayoutDraftOperation(this.draft);
    if (outcome.ok) this.draft = outcome.draft;
    return outcome;
  }

  /**
   * 确认提交：只有整份草稿通过校验才更新正式布局并结束草稿；失败时正式布局与草稿都保持不变。
   * 未进入草稿时返回失败（LAYOUT_DRAFT_NOT_ACTIVE），不做事后提交。
   */
  public commitDraft(): StoreLayoutCommitOutcome {
    if (this.draft === null) {
      return {
        ok: false,
        snapshot: null,
        issues: [{ code: "LAYOUT_DRAFT_NOT_ACTIVE", path: "$", message: "没有进行中的装修草稿可提交。" }],
      };
    }
    const outcome = commitStoreLayoutDraft(this.draft, this.definition);
    if (!outcome.ok) return outcome;
    this.committed = outcome.snapshot;
    this.draft = null;
    return outcome;
  }

  /** 取消：丢弃草稿，正式布局保持进入草稿前的状态（完全回滚）。 */
  public cancelDraft(): void {
    this.draft = null;
  }
}

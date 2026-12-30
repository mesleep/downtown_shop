/**
 * TASK-011A / TASK-012D — StoreLayout 草稿/提交纯函数（无状态、无 RNG、无时间）。
 *
 * StoreLayoutDraft 只在内存中：{ base: 进入装修时的正式布局, working: 当前草稿, undoStack: 撤销历史 }。
 * 对草稿的每个操作都返回**新** draft（入参不被修改）；失败时原样返回旧 draft + issues。
 * 操作统一适用于 interior + exterior：
 * - add / move / rotate / delete：interior 与 frontage 自由模块；facade 槽位不可移动/旋转。
 * - set_facade_slot：替换/置空 facade 固定槽位（只能选 allowedCatalogIds 里的目录模块）。
 * 每次成功操作都会用 validateStoreLayoutSnapshot 校验整份 working（含“至少保留 1 个 exterior 实例”），
 * 因此草稿始终合法；commit 只产出通过严格校验的规范排序新快照；cancel 返回 base 副本。
 *
 * previewStoreLayoutDraftOperation 是纯预览（不修改 draft）：结构化套用候选修改（即使非法）并
 * 返回规范化快照 + issues，供 UI 显示红色非法预览；它永远不会进入存档。
 */

import type {
  StoreLayoutDefinition,
  StoreLayoutIssue,
  StoreLayoutIssueCode,
  StoreLayoutSnapshot,
  StoreModuleInstance,
  StoreModuleRotation,
} from "./StoreLayoutTypes";
import {
  canonicalizeStoreLayoutSnapshot,
  cloneStoreLayoutSnapshot,
  findStoreFacadeSlotDefinition,
  findStoreModuleCatalogEntry,
  validateStoreLayoutSnapshot,
} from "./StoreLayoutRules";

/** 装修中的草稿布局（不存档；interior + exterior 共用同一份）。 */
export interface StoreLayoutDraft {
  /** 进入草稿时的已提交布局（规范排序副本）。cancel 的返回值。 */
  readonly base: StoreLayoutSnapshot;
  /** 当前草稿内容；仅内存。 */
  readonly working: StoreLayoutSnapshot;
  /** 成功应用的操作数（用于 UI 判断 dirty / 重绘）。 */
  readonly revision: number;
  /** 每次成功操作前的 working 快照栈（011B/012D 的“撤销当前操作”）。 */
  readonly undoStack: readonly StoreLayoutSnapshot[];
}

export type StoreLayoutDraftOperation =
  | { readonly type: "add"; readonly instance: StoreModuleInstance }
  | { readonly type: "move"; readonly instanceId: string; readonly gridX: number; readonly gridY: number }
  | { readonly type: "rotate"; readonly instanceId: string; readonly rotation: StoreModuleRotation }
  | { readonly type: "delete"; readonly instanceId: string }
  | { readonly type: "set_facade_slot"; readonly slotId: string; readonly catalogId: string | null }
  | { readonly type: "set_shelf_variant"; readonly instanceId: string; readonly catalogId: string }
  | { readonly type: "unlock_extension"; readonly extensionId: string };

export type StoreLayoutDraftOutcome =
  | { readonly ok: true; readonly draft: StoreLayoutDraft; readonly issues: readonly [] }
  | { readonly ok: false; readonly draft: StoreLayoutDraft; readonly issues: readonly StoreLayoutIssue[] };

export type StoreLayoutCommitOutcome =
  | { readonly ok: true; readonly snapshot: StoreLayoutSnapshot; readonly issues: readonly [] }
  | { readonly ok: false; readonly snapshot: null; readonly issues: readonly StoreLayoutIssue[] };

/** 纯预览结果：snapshot 含候选修改（即使非法），issues 为整份校验/结构问题。 */
export interface StoreLayoutPreview {
  readonly ok: boolean;
  readonly snapshot: StoreLayoutSnapshot;
  readonly issues: readonly StoreLayoutIssue[];
}

function draftIssue(code: StoreLayoutIssueCode, path: string, message: string, instanceId?: string): StoreLayoutIssue {
  return instanceId === undefined ? { code, path, message } : { code, path, message, instanceId };
}

function failed(draft: StoreLayoutDraft, issues: readonly StoreLayoutIssue[]): StoreLayoutDraftOutcome {
  return { ok: false, draft, issues };
}

function applied(
  draft: StoreLayoutDraft,
  working: StoreLayoutSnapshot,
): StoreLayoutDraftOutcome {
  return {
    ok: true,
    draft: {
      base: draft.base,
      working,
      revision: draft.revision + 1,
      undoStack: [...draft.undoStack, draft.working],
    },
    issues: [],
  };
}

/** 从已提交布局创建草稿（working = base 的独立拷贝；之后所有操作都不修改 base）。 */
export function createStoreLayoutDraft(committed: StoreLayoutSnapshot): StoreLayoutDraft {
  const base = canonicalizeStoreLayoutSnapshot(committed);
  return { base, working: cloneStoreLayoutSnapshot(base), revision: 0, undoStack: [] };
}

export function isStoreLayoutDraftDirty(draft: StoreLayoutDraft): boolean {
  return JSON.stringify(canonicalizeStoreLayoutSnapshot(draft.working)) !== JSON.stringify(draft.base);
}

/** 草稿中 facade 槽位当前实例（无则 null）。 */
export function findFacadeSlotInstance(
  snapshot: StoreLayoutSnapshot,
  slotId: string,
): StoreModuleInstance | undefined {
  return snapshot.instances.find((instance) => instance.spaceId === "shop_facade" && instance.slotId === slotId);
}

interface StructuralResult {
  readonly working: StoreLayoutSnapshot;
  readonly issues: readonly StoreLayoutIssue[];
}

/** 所有结构操作都只能改 instances/unlockedRegions；版本与已解锁区域必须原样保留。 */
function withWorking(working: StoreLayoutSnapshot, patch: Partial<Pick<StoreLayoutSnapshot, "instances" | "unlockedRegions">>): StoreLayoutSnapshot {
  return {
    schemaVersion: working.schemaVersion,
    ...(working.roomProfile === undefined ? {} : {roomProfile: working.roomProfile}),
    unlockedRegions: patch.unlockedRegions ?? working.unlockedRegions,
    instances: patch.instances ?? working.instances,
  };
}

/**
 * 只做结构套用（不校验几何合法性）：供 apply 与 preview 共用。
 * 对“未知实例/未知槽位/不可移动 facade”这类无法表达候选修改的情况直接返回 issue 与原 working。
 */
function applyOperationStructurally(
  working: StoreLayoutSnapshot,
  definition: StoreLayoutDefinition,
  operation: StoreLayoutDraftOperation,
): StructuralResult {
  const instances = working.instances;
  switch (operation.type) {
    case "add": {
      return { working: withWorking(working, { instances: [...instances, operation.instance] }), issues: [] };
    }
    case "move": {
      const index = instances.findIndex((candidate) => candidate.id === operation.instanceId);
      if (index < 0) {
        return { working, issues: [draftIssue("LAYOUT_UNKNOWN_INSTANCE_ID", "$.instances", `草稿中不存在模块实例 "${operation.instanceId}"。`, operation.instanceId)] };
      }
      const current = instances[index]!;
      if (current.spaceId === "shop_facade") {
        return { working, issues: [draftIssue("LAYOUT_FACADE_SLOT_IMMOVABLE", `$.instances[${index}]`, `facade 槽位实例 ${current.id} 不可移动；请用 setFacadeSlot 替换。`, current.id)] };
      }
      const next = instances.slice();
      next[index] = { ...current, gridX: operation.gridX, gridY: operation.gridY };
      return { working: withWorking(working, { instances: next }), issues: [] };
    }
    case "rotate": {
      const index = instances.findIndex((candidate) => candidate.id === operation.instanceId);
      if (index < 0) {
        return { working, issues: [draftIssue("LAYOUT_UNKNOWN_INSTANCE_ID", "$.instances", `草稿中不存在模块实例 "${operation.instanceId}"。`, operation.instanceId)] };
      }
      const current = instances[index]!;
      if (current.spaceId === "shop_facade") {
        return { working, issues: [draftIssue("LAYOUT_FACADE_SLOT_IMMOVABLE", `$.instances[${index}]`, `facade 槽位实例 ${current.id} 不可旋转；槽位固定朝向。`, current.id)] };
      }
      const next = instances.slice();
      next[index] = { ...current, rotation: operation.rotation };
      return { working: withWorking(working, { instances: next }), issues: [] };
    }
    case "delete": {
      const index = instances.findIndex((candidate) => candidate.id === operation.instanceId);
      if (index < 0) {
        return { working, issues: [draftIssue("LAYOUT_UNKNOWN_INSTANCE_ID", "$.instances", `草稿中不存在模块实例 "${operation.instanceId}"。`, operation.instanceId)] };
      }
      return {
        working: withWorking(working, { instances: instances.filter((_item, candidateIndex) => candidateIndex !== index) }),
        issues: [],
      };
    }
    case "set_facade_slot": {
      const slot = findStoreFacadeSlotDefinition(definition, operation.slotId);
      if (slot === undefined) {
        return { working, issues: [draftIssue("LAYOUT_UNKNOWN_FACADE_SLOT", "$.operation.slotId", `未知的 facade 槽位 "${operation.slotId}"。`)] };
      }
      const existingIndex = instances.findIndex((candidate) => candidate.spaceId === "shop_facade" && candidate.slotId === slot.id);
      const existing = existingIndex >= 0 ? instances[existingIndex] : undefined;
      if (operation.catalogId === null) {
        if (existingIndex < 0) return { working, issues: [] };
        return {
          working: withWorking(working, { instances: instances.filter((_item, candidateIndex) => candidateIndex !== existingIndex) }),
          issues: [],
        };
      }
      const entry = findStoreModuleCatalogEntry(definition, operation.catalogId);
      if (entry === undefined) {
        return { working, issues: [draftIssue("LAYOUT_UNKNOWN_CATALOG_ID", "$.operation.catalogId", `catalogId "${operation.catalogId}" 不在模块目录中。`)] };
      }
      const candidate: StoreModuleInstance = {
        id: existing?.id ?? `facade_${slot.id}`,
        catalogId: entry.id,
        kind: entry.kind,
        area: "exterior",
        spaceId: "shop_facade",
        slotId: slot.id,
        gridX: slot.gridX,
        gridY: slot.gridY,
        rotation: 0,
        level: existing?.level ?? 1,
      };
      if (existingIndex >= 0) {
        const next = instances.slice();
        next[existingIndex] = candidate;
        return { working: withWorking(working, { instances: next }), issues: [] };
      }
      return { working: withWorking(working, { instances: [...instances, candidate] }), issues: [] };
    }
    case "set_shelf_variant": {
      const index = instances.findIndex((candidate) => candidate.id === operation.instanceId);
      if (index < 0) {
        return { working, issues: [draftIssue("LAYOUT_UNKNOWN_INSTANCE_ID", "$.instances", `草稿中不存在模块实例 "${operation.instanceId}"。`, operation.instanceId)] };
      }
      const current = instances[index]!;
      if (current.kind !== "shelf" || current.spaceId !== "shop_floor") {
        return { working, issues: [draftIssue("LAYOUT_SHELF_VARIANT_MISMATCH", `$.instances[${index}].catalogId`, "只有室内货架可以换规格。", current.id)] };
      }
      const currentEntry = findStoreModuleCatalogEntry(definition, current.catalogId);
      const nextEntry = findStoreModuleCatalogEntry(definition, operation.catalogId);
      if (nextEntry === undefined || nextEntry.kind !== "shelf" || nextEntry.spaceId !== "shop_floor") {
        return { working, issues: [draftIssue("LAYOUT_SHELF_VARIANT_MISMATCH", `$.instances[${index}].catalogId`, `catalogId "${operation.catalogId}" 不是可换型的室内货架规格。`, current.id)] };
      }
      if (currentEntry === undefined || nextEntry.shelfContainerId !== currentEntry.shelfContainerId) {
        return { working, issues: [draftIssue("LAYOUT_SHELF_VARIANT_MISMATCH", `$.instances[${index}].catalogId`, "货架规格必须属于同一容器（换型保留容器 ID/库存/价格/成本）。", current.id)] };
      }
      if (nextEntry.id === currentEntry.id) {
        return { working, issues: [draftIssue("LAYOUT_SHELF_VARIANT_MISMATCH", `$.instances[${index}].catalogId`, "当前已是该货架规格。", current.id)] };
      }
      const next = instances.slice();
      next[index] = { ...current, catalogId: nextEntry.id };
      return { working: withWorking(working, { instances: next }), issues: [] };
    }
    case "unlock_extension": {
      const extension = definition.extensions.find((candidate) => candidate.id === operation.extensionId);
      if (extension === undefined) {
        return { working, issues: [draftIssue("LAYOUT_UNKNOWN_EXTENSION", "$.operation.extensionId", `未知的扩建区 "${operation.extensionId}"。`)] };
      }
      if (working.unlockedRegions.includes(extension.id)) {
        return { working, issues: [draftIssue("LAYOUT_INVALID_EXTENSIONS", "$.unlockedRegions", `扩建区「${extension.displayName}」已解锁，不能重复购买。`)] };
      }
      return {
        working: withWorking(working, {
          unlockedRegions: [...working.unlockedRegions, extension.id].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)),
        }),
        issues: [],
      };
    }
    default: {
      const exhaustive: never = operation;
      return { working, issues: [draftIssue("LAYOUT_UNKNOWN_INSTANCE_ID", "$.operation", `未知的草稿操作：${JSON.stringify(exhaustive)}。`)] };
    }
  }
}

/**
 * 应用一个草稿操作。失败时（目录非法、越界、压固定区域/门净空、与其它模块重叠、未知实例 id、
 * 槽位候选不符、清空全部 exterior 等）返回原 draft 不变 + issues，绝不产生部分写入。
 * 成功后 draft.working 始终通过严格校验（含 interior + exterior）。
 */
export function applyStoreLayoutDraftOperation(
  draft: StoreLayoutDraft,
  definition: StoreLayoutDefinition,
  operation: StoreLayoutDraftOperation,
): StoreLayoutDraftOutcome {
  const structural = applyOperationStructurally(draft.working, definition, operation);
  if (structural.issues.length > 0) return failed(draft, structural.issues);
  const validation = validateStoreLayoutSnapshot(structural.working, definition);
  if (!validation.ok) return failed(draft, validation.issues);
  return applied(draft, structural.working);
}

/**
 * 纯预览：套用候选修改（即使非法也包含在返回快照里），并给出完整 issues。
 * 不修改 draft / 服务状态，不进入存档；供 UI 做红色非法预览（配合 StoreLayoutService.preview*）。
 */
export function previewStoreLayoutDraftOperation(
  draft: StoreLayoutDraft,
  definition: StoreLayoutDefinition,
  operation: StoreLayoutDraftOperation,
): StoreLayoutPreview {
  const structural = applyOperationStructurally(draft.working, definition, operation);
  const validation = validateStoreLayoutSnapshot(structural.working, definition);
  const issues: StoreLayoutIssue[] = [...structural.issues, ...(validation.ok ? [] : validation.issues)];
  return {
    ok: issues.length === 0,
    snapshot: canonicalizeStoreLayoutSnapshot(structural.working),
    issues,
  };
}

/** 撤销最近一次成功操作；无历史时返回原 draft + LAYOUT_NOTHING_TO_UNDO。 */
export function undoStoreLayoutDraftOperation(draft: StoreLayoutDraft): StoreLayoutDraftOutcome {
  const previous = draft.undoStack[draft.undoStack.length - 1];
  if (previous === undefined) {
    return failed(draft, [draftIssue("LAYOUT_NOTHING_TO_UNDO", "$.undoStack", "没有可撤销的草稿操作。")]);
  }
  return {
    ok: true,
    draft: {
      base: draft.base,
      working: previous,
      revision: draft.revision + 1,
      undoStack: draft.undoStack.slice(0, -1),
    },
    issues: [],
  };
}

/** 提交：校验整份 working；成功时返回规范排序的新正式布局（不修改 draft 本身）。 */
export function commitStoreLayoutDraft(
  draft: StoreLayoutDraft,
  definition: StoreLayoutDefinition,
): StoreLayoutCommitOutcome {
  const result = validateStoreLayoutSnapshot(draft.working, definition);
  if (!result.ok) return { ok: false, snapshot: null, issues: result.issues };
  return { ok: true, snapshot: result.snapshot, issues: [] };
}

/** 取消：丢弃草稿，返回进入草稿时的正式布局副本。 */
export function cancelStoreLayoutDraft(draft: StoreLayoutDraft): StoreLayoutSnapshot {
  return cloneStoreLayoutSnapshot(draft.base);
}

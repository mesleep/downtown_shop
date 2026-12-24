/**
 * TASK-011A — StoreLayout 草稿/提交纯函数（无状态、无 RNG、无时间）。
 *
 * StoreLayoutDraft 只在内存中：{ base: 进入装修时的正式布局, working: 当前草稿, undoStack: 撤销历史 }。
 * 对草稿的每个操作都返回**新** draft（入参不被修改）；失败时原样返回旧 draft + issues。
 * 提交（commit）只在整份 working 通过 validateStoreLayoutSnapshot 后产出一个新的正式快照；
 * 取消（cancel）直接返回 base 的副本。草稿与撤销历史从不进入存档。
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
  validateStoreLayoutSnapshot,
  validateStoreModulePlacement,
} from "./StoreLayoutRules";

/** 装修中的草稿布局（不存档）。 */
export interface StoreLayoutDraft {
  /** 进入草稿时的已提交布局（规范排序副本）。cancel 的返回值。 */
  readonly base: StoreLayoutSnapshot;
  /** 当前草稿内容；仅内存。 */
  readonly working: StoreLayoutSnapshot;
  /** 成功应用的操作数（用于 UI 判断 dirty / 重绘）。 */
  readonly revision: number;
  /** 每次成功操作前的 working 快照栈（011B 的“撤销当前操作”）。 */
  readonly undoStack: readonly StoreLayoutSnapshot[];
}

export type StoreLayoutDraftOperation =
  | { readonly type: "add"; readonly instance: StoreModuleInstance }
  | { readonly type: "move"; readonly instanceId: string; readonly gridX: number; readonly gridY: number }
  | { readonly type: "rotate"; readonly instanceId: string; readonly rotation: StoreModuleRotation }
  | { readonly type: "delete"; readonly instanceId: string };

export type StoreLayoutDraftOutcome =
  | { readonly ok: true; readonly draft: StoreLayoutDraft; readonly issues: readonly [] }
  | { readonly ok: false; readonly draft: StoreLayoutDraft; readonly issues: readonly StoreLayoutIssue[] };

export type StoreLayoutCommitOutcome =
  | { readonly ok: true; readonly snapshot: StoreLayoutSnapshot; readonly issues: readonly [] }
  | { readonly ok: false; readonly snapshot: null; readonly issues: readonly StoreLayoutIssue[] };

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

/**
 * 应用一个草稿操作。失败时（目录非法、越界、压固定区域、与其它模块重叠、未知实例 id 等）
 * 返回原 draft 不变 + issues，绝不产生部分写入。
 */
export function applyStoreLayoutDraftOperation(
  draft: StoreLayoutDraft,
  definition: StoreLayoutDefinition,
  operation: StoreLayoutDraftOperation,
): StoreLayoutDraftOutcome {
  const working = draft.working;
  switch (operation.type) {
    case "add": {
      const instance = operation.instance;
      const issues: StoreLayoutIssue[] = [];
      if (working.instances.some((candidate) => candidate.id === instance.id)) {
        issues.push(draftIssue("LAYOUT_DUPLICATE_ID", "$.instances", `模块实例 id "${instance.id}" 已存在；不能重复添加。`, instance.id));
      }
      issues.push(...validateStoreModulePlacement(instance, definition, working.instances, { path: "$.instances" }));
      if (issues.length > 0) return failed(draft, issues);
      return applied(draft, {
        schemaVersion: working.schemaVersion,
        instances: [...working.instances, instance],
      });
    }
    case "move": {
      const index = working.instances.findIndex((candidate) => candidate.id === operation.instanceId);
      if (index < 0) {
        return failed(draft, [draftIssue("LAYOUT_UNKNOWN_INSTANCE_ID", "$.instances", `草稿中不存在模块实例 "${operation.instanceId}"。`, operation.instanceId)]);
      }
      const current = working.instances[index]!;
      const candidate: StoreModuleInstance = { ...current, gridX: operation.gridX, gridY: operation.gridY };
      const others = working.instances.filter((_item, candidateIndex) => candidateIndex !== index);
      const issues = validateStoreModulePlacement(candidate, definition, others, { path: `$.instances[${index}]` });
      if (issues.length > 0) return failed(draft, issues);
      const instances = working.instances.slice();
      instances[index] = candidate;
      return applied(draft, { schemaVersion: working.schemaVersion, instances });
    }
    case "rotate": {
      const index = working.instances.findIndex((candidate) => candidate.id === operation.instanceId);
      if (index < 0) {
        return failed(draft, [draftIssue("LAYOUT_UNKNOWN_INSTANCE_ID", "$.instances", `草稿中不存在模块实例 "${operation.instanceId}"。`, operation.instanceId)]);
      }
      const current = working.instances[index]!;
      const candidate: StoreModuleInstance = { ...current, rotation: operation.rotation };
      const others = working.instances.filter((_item, candidateIndex) => candidateIndex !== index);
      const issues = validateStoreModulePlacement(candidate, definition, others, { path: `$.instances[${index}]` });
      if (issues.length > 0) return failed(draft, issues);
      const instances = working.instances.slice();
      instances[index] = candidate;
      return applied(draft, { schemaVersion: working.schemaVersion, instances });
    }
    case "delete": {
      const index = working.instances.findIndex((candidate) => candidate.id === operation.instanceId);
      if (index < 0) {
        return failed(draft, [draftIssue("LAYOUT_UNKNOWN_INSTANCE_ID", "$.instances", `草稿中不存在模块实例 "${operation.instanceId}"。`, operation.instanceId)]);
      }
      const instances = working.instances.filter((_item, candidateIndex) => candidateIndex !== index);
      return applied(draft, { schemaVersion: working.schemaVersion, instances });
    }
    default: {
      // 防御未知/畸形操作（运行期来自 UI 的数据不可信）：不修改草稿。
      const exhaustive: never = operation;
      return failed(draft, [draftIssue("LAYOUT_UNKNOWN_INSTANCE_ID", "$.operation", `未知的草稿操作：${JSON.stringify(exhaustive)}。`)]);
    }
  }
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

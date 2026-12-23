/**
 * TASK-008E 保存诊断：保存失败不再只显示笼统的“保存错误”。
 * 纯数据与格式化，不 import cc / 平台 API，也不读写存储。
 */

export type SaveDiagnosticStage =
  | "safety_guard"
  | "snapshot_capture"
  | "serialization"
  | "snapshot_validation"
  | "storage_backup"
  | "storage_main"
  | "rollback";

/** 保存失败的最小诊断：永远同时带阶段、稳定错误码与可读原因。 */
export interface SaveDiagnostic {
  readonly stage: SaveDiagnosticStage;
  readonly errorCode: string;
  readonly message: string;
}

export const SAVE_DIAGNOSTIC_STAGES: readonly SaveDiagnosticStage[] = [
  "safety_guard",
  "snapshot_capture",
  "serialization",
  "snapshot_validation",
  "storage_backup",
  "storage_main",
  "rollback",
];

const STAGE_TEXT: Readonly<Record<SaveDiagnosticStage, string>> = {
  safety_guard: "保存前安全检查",
  snapshot_capture: "抓取运行态快照",
  serialization: "序列化存档数据",
  snapshot_validation: "校验存档快照",
  storage_backup: "备份上一份有效存档",
  storage_main: "写入主存档",
  rollback: "回滚主存档",
};

export function isSaveDiagnosticStage(value: unknown): value is SaveDiagnosticStage {
  return typeof value === "string" && (SAVE_DIAGNOSTIC_STAGES as readonly string[]).includes(value);
}

export function describeSaveDiagnosticStage(stage: SaveDiagnosticStage): string {
  return `${STAGE_TEXT[stage]}（${stage}）`;
}

/** 每次保存尝试的结果分类；成功/安全阻止同样记录，不只记录异常。 */
export type SaveAttemptOutcome = "saved" | "blocked" | "failed";

/**
 * 最近一次保存尝试的诊断记录。成功时 stage 为最后完成的 storage_main、errorCode 为 SAVE_OK；
 * 安全阻止固定 stage=safety_guard、errorCode=原因码；失败携带实际出错阶段与错误码。
 */
export interface SaveAttemptRecord extends SaveDiagnostic {
  readonly outcome: SaveAttemptOutcome;
  readonly savedAt?: string;
  readonly saveId?: string;
  readonly backupUpdated?: boolean;
}

export function savedSaveAttempt(savedAt: string, saveId: string, backupUpdated: boolean): SaveAttemptRecord {
  return {
    outcome: "saved",
    stage: "storage_main",
    errorCode: "SAVE_OK",
    message: backupUpdated ? "主存档已写入，上一份有效存档已保留为备份。" : "主存档已写入。",
    savedAt,
    saveId,
    backupUpdated,
  };
}

export function failedSaveAttempt(diagnostic: SaveDiagnostic): SaveAttemptRecord {
  return {
    outcome: "failed",
    stage: diagnostic.stage,
    errorCode: diagnostic.errorCode,
    message: diagnostic.message,
  };
}

export function blockedSaveAttempt(reasonCode: string, message: string): SaveAttemptRecord {
  return { outcome: "blocked", stage: "safety_guard", errorCode: reasonCode, message };
}

/** 统一展示：stage + errorCode + message，三者都不吞掉。 */
export function formatSaveDiagnostic(diagnostic: SaveDiagnostic): string {
  return `[${diagnostic.stage}] ${diagnostic.errorCode}：${diagnostic.message}`;
}

export function formatSaveFailure(diagnostic: SaveDiagnostic): string {
  return `保存失败 ${formatSaveDiagnostic(diagnostic)}`;
}

export function formatSaveBlocked(reasonCode: string, message: string): string {
  return `未保存 ${formatSaveDiagnostic({ stage: "safety_guard", errorCode: reasonCode, message })}`;
}

export interface SaveErrorDiagnosticFallback {
  readonly stage: SaveDiagnosticStage;
  readonly errorCode: string;
}

function nonEmptyString(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value : null;
}

function readRollbackFailure(value: unknown): SaveDiagnostic | null {
  if (typeof value !== "object" || value === null) return null;
  const record = value as Record<string, unknown>;
  if (!isSaveDiagnosticStage(record.stage)) return null;
  const errorCode = nonEmptyString(record.errorCode);
  if (errorCode === null || typeof record.message !== "string") return null;
  return { stage: record.stage, errorCode, message: record.message };
}

/**
 * 把抛出的错误收敛为统一诊断，保证界面与日志都能看到 stage/code/message：
 * - 优先读取 error.stage（SaveSlotError 已按阶段标注；GameSaveValidationError 用 fallback.stage）；
 * - errorCode 优先用 error.code（校验稳定码或 SAVE_* 存储码）；
 * - 底层原始错误码（SaveSlotError.originalErrorCode）只追加到 message，不覆盖稳定错误码；
 * - 主存档写入失败且回滚也失败时，把 rollback 诊断追加到 message。
 */
export function saveDiagnosticFromError(error: unknown, fallback: SaveErrorDiagnosticFallback): SaveDiagnostic {
  let stage: SaveDiagnosticStage = fallback.stage;
  let errorCode = fallback.errorCode;
  let originalErrorCode: string | null = null;
  let rollbackFailure: SaveDiagnostic | null = null;
  let message: string;
  if (error instanceof Error) {
    message = error.message;
  } else if (typeof error === "object" && error !== null) {
    message = nonEmptyString((error as { readonly message?: unknown }).message) ?? String(error);
  } else {
    message = String(error);
  }
  if (typeof error === "object" && error !== null) {
    const record = error as Record<string, unknown>;
    if (isSaveDiagnosticStage(record.stage)) stage = record.stage;
    errorCode = nonEmptyString(record.code) ?? errorCode;
    originalErrorCode = nonEmptyString(record.originalErrorCode);
    rollbackFailure = readRollbackFailure(record.rollbackFailure);
  }
  if (originalErrorCode !== null && !message.includes(originalErrorCode)) {
    message = `${message}（原始错误码 ${originalErrorCode}）`;
  }
  if (rollbackFailure !== null) {
    message = `${message}；回滚也失败 [${rollbackFailure.stage}] ${rollbackFailure.errorCode}：${rollbackFailure.message}`;
  }
  return { stage, errorCode, message };
}

import { describe, expect, it } from "vitest";
import { GameSaveValidationError } from "../../../assets/scripts/application/save/GameSaveErrors";
import {
  SAVE_DIAGNOSTIC_STAGES,
  blockedSaveAttempt,
  describeSaveDiagnosticStage,
  failedSaveAttempt,
  formatSaveBlocked,
  formatSaveDiagnostic,
  formatSaveFailure,
  isSaveDiagnosticStage,
  saveDiagnosticFromError,
  savedSaveAttempt,
  type SaveDiagnostic,
  type SaveDiagnosticStage,
} from "../../../assets/scripts/application/save/SaveDiagnostics";

describe("TASK-008E SaveDiagnostics: 阶段与展示", () => {
  it("声明全部 7 个保存阶段，并拒绝未知阶段", () => {
    expect([...SAVE_DIAGNOSTIC_STAGES]).toEqual([
      "safety_guard",
      "snapshot_capture",
      "serialization",
      "snapshot_validation",
      "storage_backup",
      "storage_main",
      "rollback",
    ]);
    for (const stage of SAVE_DIAGNOSTIC_STAGES) {
      expect(isSaveDiagnosticStage(stage)).toBe(true);
      expect(describeSaveDiagnosticStage(stage)).toContain(stage);
    }
    expect(isSaveDiagnosticStage("save_failed")).toBe(false);
    expect(isSaveDiagnosticStage(null)).toBe(false);
  });

  it("失败展示同时包含 stage、errorCode、message，不吞掉任何一项", () => {
    for (const stage of SAVE_DIAGNOSTIC_STAGES) {
      const diagnostic: SaveDiagnostic = {
        stage,
        errorCode: `CODE_${stage.toUpperCase()}`,
        message: `原因-${stage}`,
      };
      expect(formatSaveDiagnostic(diagnostic)).toBe(`[${stage}] CODE_${stage.toUpperCase()}：原因-${stage}`);
      const failure = formatSaveFailure(diagnostic);
      expect(failure).toBe(`保存失败 [${stage}] CODE_${stage.toUpperCase()}：原因-${stage}`);
      expect(failure).toContain(stage);
      expect(failure).toContain(diagnostic.errorCode);
      expect(failure).toContain(diagnostic.message);
    }
  });

  it("安全阻止展示为“未保存”而不是“保存失败”，并带 safety_guard 与原因码", () => {
    const text = formatSaveBlocked("PLAYER_CHECKOUT_ACTIVE", "请先完成当前服务或离开收银岗位，再保存。");
    expect(text).toBe("未保存 [safety_guard] PLAYER_CHECKOUT_ACTIVE：请先完成当前服务或离开收银岗位，再保存。");
    expect(text.startsWith("未保存")).toBe(true);
    expect(text).not.toContain("保存失败");
  });
});

describe("TASK-008E SaveDiagnostics: 成功/阻止/失败尝试记录", () => {
  it("成功记录带 storage_main / SAVE_OK / savedAt，并记录是否更新备份", () => {
    const withBackup = savedSaveAttempt("2026-12-23T12:00:00.000Z", "save-1", true);
    expect(withBackup).toMatchObject({
      outcome: "saved",
      stage: "storage_main",
      errorCode: "SAVE_OK",
      savedAt: "2026-12-23T12:00:00.000Z",
      saveId: "save-1",
      backupUpdated: true,
    });
    expect(withBackup.message).toContain("备份");
    expect(savedSaveAttempt("2026-12-23T12:00:00.000Z", "save-1", false)).toMatchObject({
      outcome: "saved", stage: "storage_main", errorCode: "SAVE_OK", backupUpdated: false, savedAt: "2026-12-23T12:00:00.000Z",
    });
    expect(savedSaveAttempt("2026-12-23T12:00:00.000Z", "save-1", false).message).not.toContain("备份");
  });

  it("失败记录原样携带诊断的阶段/错误码/原因", () => {
    const diagnostic: SaveDiagnostic = { stage: "storage_backup", errorCode: "SAVE_WRITE_FAILED", message: "备份写入失败" };
    expect(failedSaveAttempt(diagnostic)).toEqual({ outcome: "failed", ...diagnostic });
  });

  it("安全阻止记录固定 stage=safety_guard，errorCode 为原因码", () => {
    expect(blockedSaveAttempt("TRIAL_ORDER_PENDING", "还有未结束的试营业订单。")).toEqual({
      outcome: "blocked",
      stage: "safety_guard",
      errorCode: "TRIAL_ORDER_PENDING",
      message: "还有未结束的试营业订单。",
    });
  });
});

describe("TASK-008E SaveDiagnostics: saveDiagnosticFromError 错误收敛", () => {
  it("无阶段错误使用调用方回退阶段与回退错误码", () => {
    const diagnostic = saveDiagnosticFromError(new Error("capture exploded"), {
      stage: "snapshot_capture",
      errorCode: "SAVE_CAPTURE_FAILED",
    });
    expect(diagnostic).toEqual({ stage: "snapshot_capture", errorCode: "SAVE_CAPTURE_FAILED", message: "capture exploded" });
  });

  it("GameSaveValidationError 保留稳定校验码，阶段由调用场景回退（抓取或校验）", () => {
    const error = new GameSaveValidationError("INVALID_SAVE_TIMESTAMP", "$.savedAt", "savedAt must be UTC ISO-8601");
    const atCapture = saveDiagnosticFromError(error, { stage: "snapshot_capture", errorCode: "SAVE_CAPTURE_FAILED" });
    expect(atCapture.stage).toBe("snapshot_capture");
    expect(atCapture.errorCode).toBe("INVALID_SAVE_TIMESTAMP");
    expect(atCapture.message).toContain("$.savedAt");
    expect(atCapture.message).toContain("savedAt must be UTC ISO-8601");
    const atStore = saveDiagnosticFromError(error, { stage: "storage_main", errorCode: "SAVE_STORE_FAILED" });
    expect(atStore.stage).toBe("storage_main");
    expect(atStore.errorCode).toBe("INVALID_SAVE_TIMESTAMP");
  });

  it("带 stage 的错误优先采用其阶段，保留稳定错误码并附上原始底层错误码", () => {
    const error = Object.assign(new Error("Could not write the backup slot; ... quota exceeded"), {
      code: "SAVE_WRITE_FAILED",
      stage: "storage_backup",
      originalErrorCode: "QUOTA_EXCEEDED",
    });
    const diagnostic = saveDiagnosticFromError(error, { stage: "storage_main", errorCode: "SAVE_STORE_FAILED" });
    expect(diagnostic.stage).toBe("storage_backup");
    expect(diagnostic.errorCode).toBe("SAVE_WRITE_FAILED");
    expect(diagnostic.message).toContain("quota exceeded");
    expect(diagnostic.message).toContain("原始错误码 QUOTA_EXCEEDED");
  });

  it("message 已包含原始错误码时不重复追加", () => {
    const error = Object.assign(new Error("SAVE_CONFIG_FINGERPRINT_MISMATCH at $.configFingerprint"), {
      code: "SAVE_CONFIG_FINGERPRINT_MISMATCH",
      stage: "snapshot_validation",
      originalErrorCode: "SAVE_CONFIG_FINGERPRINT_MISMATCH",
    });
    const diagnostic = saveDiagnosticFromError(error, { stage: "storage_main", errorCode: "SAVE_STORE_FAILED" });
    expect(diagnostic.message.match(/SAVE_CONFIG_FINGERPRINT_MISMATCH/g)).toHaveLength(1);
    expect(diagnostic.stage).toBe("snapshot_validation");
  });

  it("主档写失败且回滚也失败时，把 rollback 诊断追加到 message，主阶段仍为 storage_main", () => {
    const error = Object.assign(new Error("Could not write the main save slot; the new save was not committed."), {
      code: "SAVE_WRITE_FAILED",
      stage: "storage_main",
      originalErrorCode: "DISK_FULL",
      rollbackFailure: {
        stage: "rollback" as SaveDiagnosticStage,
        errorCode: "EROFS",
        message: "Could not restore the previous main save: read-only file system",
      },
    });
    const diagnostic = saveDiagnosticFromError(error, { stage: "snapshot_capture", errorCode: "SAVE_CAPTURE_FAILED" });
    expect(diagnostic.stage).toBe("storage_main");
    expect(diagnostic.errorCode).toBe("SAVE_WRITE_FAILED");
    expect(diagnostic.message).toContain("DISK_FULL");
    expect(diagnostic.message).toContain("回滚也失败 [rollback] EROFS");
    expect(diagnostic.message).toContain("read-only file system");
  });

  it("非 Error 值与非法 stage 不会抛出，回退到调用方参数", () => {
    expect(saveDiagnosticFromError("plain failure", { stage: "serialization", errorCode: "SAVE_SERIALIZATION_FAILED" })).toEqual({
      stage: "serialization", errorCode: "SAVE_SERIALIZATION_FAILED", message: "plain failure",
    });
    expect(saveDiagnosticFromError({ code: "OTHER_CODE", stage: "not-a-stage", message: "object failure" }, {
      stage: "storage_main", errorCode: "SAVE_STORE_FAILED",
    })).toEqual({ stage: "storage_main", errorCode: "OTHER_CODE", message: "object failure" });
    expect(saveDiagnosticFromError(null, { stage: "storage_main", errorCode: "SAVE_STORE_FAILED" })).toEqual({
      stage: "storage_main", errorCode: "SAVE_STORE_FAILED", message: "null",
    });
  });
});

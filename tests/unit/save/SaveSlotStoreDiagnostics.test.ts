import { describe, expect, it, vi } from "vitest";
import { GameRuntime } from "../../../assets/scripts/bootstrap/GameRuntime";
import { saveDiagnosticFromError } from "../../../assets/scripts/application/save/SaveDiagnostics";
import {
  SaveSlotError,
  SaveSlotStore,
} from "../../../assets/scripts/infrastructure/storage/SaveSlotStore";
import type { SaveStoragePort } from "../../../assets/scripts/infrastructure/storage/SaveStoragePort";
import { PRODUCTION_GAME_CONFIG } from "../../fixtures/config/ProductionConfigFixture";
import { advanceSaveRuntimeBy, EMPTY_UI_SEQUENCES } from "../../fixtures/save/SaveRuntimeFixture";

class MemorySaveStorage implements SaveStoragePort {
  public readonly values = new Map<string, string>();
  public readonly writeCalls: string[] = [];
  public readonly failReadKeys = new Set<string>();
  public failWrite: ((key: string, value: string, values: Map<string, string>) => void) | null = null;

  public read(key: string): string | null {
    if (this.failReadKeys.has(key)) throw new Error(`read blocked for ${key}`);
    return this.values.get(key) ?? null;
  }

  public write(key: string, value: string): void {
    this.writeCalls.push(key);
    if (this.failWrite !== null) this.failWrite(key, value, this.values);
    this.values.set(key, value);
  }

  public remove(key: string): void {
    this.values.delete(key);
  }
}

function codedError(message: string, code: string): Error & { code: string } {
  return Object.assign(new Error(message), { code });
}

function capturePair(): {
  readonly s1: ReturnType<GameRuntime["exportSaveSnapshot"]>;
  readonly s2: ReturnType<GameRuntime["exportSaveSnapshot"]>;
  readonly s3: ReturnType<GameRuntime["exportSaveSnapshot"]>;
} {
  const runtime = GameRuntime.createNewFromConfig(PRODUCTION_GAME_CONFIG);
  const s1 = runtime.exportSaveSnapshot({ savedAt: "2026-12-23T10:00:00.000Z", saveId: "diag-s1", uiSequences: EMPTY_UI_SEQUENCES });
  advanceSaveRuntimeBy(runtime, 1);
  const s2 = runtime.exportSaveSnapshot({ savedAt: "2026-12-23T10:01:00.000Z", saveId: "diag-s2", uiSequences: EMPTY_UI_SEQUENCES });
  advanceSaveRuntimeBy(runtime, 1);
  const s3 = runtime.exportSaveSnapshot({ savedAt: "2026-12-23T10:02:00.000Z", saveId: "diag-s3", uiSequences: EMPTY_UI_SEQUENCES });
  return { s1, s2, s3 };
}

function thrownBy(action: () => unknown): unknown {
  let thrown: unknown;
  try {
    action();
  } catch (error: unknown) {
    thrown = error;
  }
  expect(thrown).toBeInstanceOf(SaveSlotError);
  return thrown;
}

function expectSaveSlotError(thrown: unknown): SaveSlotError {
  expect(thrown).toBeInstanceOf(SaveSlotError);
  return thrown as SaveSlotError;
}

describe("TASK-008E SaveSlotStore diagnostics: validation / serialization stages", () => {
  it("新快照校验失败：不改存储，SaveSlotError.stage=snapshot_validation 且保留原校验错误码与 message", () => {
    const storage = new MemorySaveStorage();
    const store = new SaveSlotStore(storage, PRODUCTION_GAME_CONFIG);
    const { s1 } = capturePair();
    store.save(s1);
    const writeCallsBefore = storage.writeCalls.length;
    const mainBefore = storage.values.get(store.mainKey);

    const mismatched = { ...s1, saveId: "diag-bad-fingerprint", configFingerprint: "fnv1a64:0000000000000000" };
    const thrown = expectSaveSlotError(thrownBy(() => store.save(mismatched)));
    expect(thrown.code).toBe("SAVE_CONFIG_FINGERPRINT_MISMATCH");
    expect(thrown.stage).toBe("snapshot_validation");
    expect(thrown.originalErrorCode).toBeUndefined();
    expect(thrown.rollbackFailure).toBeUndefined();
    expect(thrown.message).toContain("SAVE_CONFIG_FINGERPRINT_MISMATCH");
    expect(thrown.message).toContain("$.configFingerprint");
    expect(saveDiagnosticFromError(thrown, { stage: "storage_main", errorCode: "SAVE_STORE_FAILED" })).toMatchObject({
      stage: "snapshot_validation",
      errorCode: "SAVE_CONFIG_FINGERPRINT_MISMATCH",
    });
    expect(storage.writeCalls).toHaveLength(writeCallsBefore);
    expect(storage.values.get(store.mainKey)).toBe(mainBefore);
    expect(store.load().snapshot).toEqual(s1);

    const wrongVersion = { ...s1, saveId: "diag-bad-version", schemaVersion: 999 };
    const versionError = expectSaveSlotError(thrownBy(() => store.save(wrongVersion)));
    expect(versionError.code).toBe("UNSUPPORTED_SAVE_SCHEMA_VERSION");
    expect(versionError.stage).toBe("snapshot_validation");
    expect(storage.writeCalls).toHaveLength(writeCallsBefore);
  });

  it("序列化失败：stage=serialization / code=SAVE_SERIALIZATION_FAILED，且不触碰存储", () => {
    const storage = new MemorySaveStorage();
    const store = new SaveSlotStore(storage, PRODUCTION_GAME_CONFIG);
    const { s1 } = capturePair();
    const writeCallsBefore = storage.writeCalls.length;
    const originalStringify = JSON.stringify;
    let fullSnapshotCalls = 0;
    // 校验器自身会先对快照做一次 JSON 往返；SaveSlotStore.save 的显式序列化是第二次完整快照 stringify。
    // 第二次抛错即可在不改产品代码的前提下覆盖 serialization 阶段。
    const spy = vi.spyOn(JSON, "stringify").mockImplementation((value: any, replacer?: any, space?: any): any => {
      const record = value as Record<string, unknown> | null;
      if (
        record !== null && typeof record === "object"
        && "schemaVersion" in record && "saveId" in record && "configFingerprint" in record
        && "session" in record && "economy" in record && "checkout" in record
      ) {
        fullSnapshotCalls += 1;
        if (fullSnapshotCalls >= 2) throw new Error("serialize exploded");
      }
      return originalStringify(value, replacer, space);
    });
    try {
      const thrown = expectSaveSlotError(thrownBy(() => store.save(s1)));
      expect(thrown.code).toBe("SAVE_SERIALIZATION_FAILED");
      expect(thrown.stage).toBe("serialization");
      expect(thrown.message).toContain("Could not serialize the validated snapshot");
      expect(thrown.message).toContain("serialize exploded");
      expect(fullSnapshotCalls).toBe(2);
      expect(storage.writeCalls).toHaveLength(writeCallsBefore);
      expect(storage.values.size).toBe(0);
    } finally {
      spy.mockRestore();
    }
  });
});

describe("TASK-008E SaveSlotStore diagnostics: storage / rollback stages", () => {
  it("保存前读取旧主档失败：stage=storage_backup / SAVE_STORAGE_READ_FAILED，不写任何槽", () => {
    const storage = new MemorySaveStorage();
    const store = new SaveSlotStore(storage, PRODUCTION_GAME_CONFIG);
    const { s1 } = capturePair();
    storage.failReadKeys.add(store.mainKey);
    const thrown = expectSaveSlotError(thrownBy(() => store.save(s1)));
    expect(thrown.code).toBe("SAVE_STORAGE_READ_FAILED");
    expect(thrown.stage).toBe("storage_backup");
    expect(thrown.message).toContain("Cannot read the main slot before saving");
    expect(thrown.message).toContain("read blocked for");
    expect(storage.writeCalls).toHaveLength(0);
    expect(storage.values.size).toBe(0);
  });

  it("备份写失败：stage=storage_backup / SAVE_WRITE_FAILED + 原始错误码，旧主档保持不变", () => {
    const storage = new MemorySaveStorage();
    const store = new SaveSlotStore(storage, PRODUCTION_GAME_CONFIG);
    const { s1, s2, s3 } = capturePair();
    store.save(s1);
    store.save(s2); // main=s2, backup=s1
    storage.failWrite = (key) => {
      if (key === store.backupKey) {
        // Same shape as a browser DOMException quota failure: meaningful name + numeric legacy code.
        throw Object.assign(new Error("quota exceeded in test storage"), { name: "QuotaExceededError", code: 22 });
      }
    };
    const thrown = expectSaveSlotError(thrownBy(() => store.save(s3)));
    expect(thrown.code).toBe("SAVE_WRITE_FAILED");
    expect(thrown.stage).toBe("storage_backup");
    expect(thrown.originalErrorCode).toBe("QuotaExceededError");
    expect(thrown.rollbackFailure).toBeUndefined();
    expect(thrown.message).toContain("backup slot");
    expect(thrown.message).toContain("main slot was not changed");
    const diagnostic = saveDiagnosticFromError(thrown, { stage: "storage_main", errorCode: "SAVE_STORE_FAILED" });
    expect(diagnostic.stage).toBe("storage_backup");
    expect(diagnostic.errorCode).toBe("SAVE_WRITE_FAILED");
    expect(diagnostic.message).toContain("原始错误码 QuotaExceededError");
    expect(storage.values.get(store.mainKey)).toBe(JSON.stringify(s2));
    expect(JSON.parse(storage.values.get(store.backupKey)!)).toEqual(s1);
    expect(store.load().snapshot).toEqual(s2);
  });

  it("主档写失败且回滚成功：stage=storage_main / SAVE_WRITE_FAILED + 原始错误码，无 rollbackFailure，旧档恢复", () => {
    const storage = new MemorySaveStorage();
    const store = new SaveSlotStore(storage, PRODUCTION_GAME_CONFIG);
    const { s1, s2, s3 } = capturePair();
    store.save(s1);
    store.save(s2); // main=s2, backup=s1
    let mainWriteAttempts = 0;
    storage.failWrite = (key, _value, values) => {
      if (key !== store.mainKey) return;
      mainWriteAttempts += 1;
      if (mainWriteAttempts === 1) {
        values.set(key, "{torn-main");
        throw codedError("input/output error", "EIO");
      }
      // 第二次是回滚写：允许成功。
    };
    const thrown = expectSaveSlotError(thrownBy(() => store.save(s3)));
    expect(mainWriteAttempts).toBe(2);
    expect(thrown.code).toBe("SAVE_WRITE_FAILED");
    expect(thrown.stage).toBe("storage_main");
    expect(thrown.originalErrorCode).toBe("EIO");
    expect(thrown.rollbackFailure).toBeUndefined();
    expect(thrown.message).toContain("previous main save was restored");
    expect(storage.values.get(store.mainKey)).toBe(JSON.stringify(s2));
    const loaded = store.load();
    expect(loaded.source).toBe("main");
    expect(loaded.snapshot).toEqual(s2);
    expect(loaded.warning).toBeNull();
  });

  it("主档写失败且回滚也失败：stage=storage_main + rollbackFailure(stage=rollback, 原始错误码)，旧备份仍可读", () => {
    const storage = new MemorySaveStorage();
    const store = new SaveSlotStore(storage, PRODUCTION_GAME_CONFIG);
    const { s1, s2, s3 } = capturePair();
    store.save(s1);
    store.save(s2); // main=s2, backup=s1 → 写 s3 前 backup 被更新为 s2
    let mainWriteAttempts = 0;
    storage.failWrite = (key, _value, values) => {
      if (key !== store.mainKey) return;
      mainWriteAttempts += 1;
      if (mainWriteAttempts === 1) {
        values.set(key, "{torn-main");
        throw codedError("disk full", "DISK_FULL");
      }
      values.set(key, "{torn-rollback");
      throw codedError("read-only file system", "EROFS");
    };
    const thrown = expectSaveSlotError(thrownBy(() => store.save(s3)));
    expect(mainWriteAttempts).toBe(2);
    expect(thrown.code).toBe("SAVE_WRITE_FAILED");
    expect(thrown.stage).toBe("storage_main");
    expect(thrown.originalErrorCode).toBe("DISK_FULL");
    expect(thrown.rollbackFailure).toEqual({
      stage: "rollback",
      errorCode: "EROFS",
      message: "Could not restore the previous main save: read-only file system",
    });
    expect(thrown.message).toContain("could not be restored");
    expect(thrown.message).toContain("backup remains available for fallback load");
    const diagnostic = saveDiagnosticFromError(thrown, { stage: "snapshot_capture", errorCode: "SAVE_CAPTURE_FAILED" });
    expect(diagnostic.stage).toBe("storage_main");
    expect(diagnostic.errorCode).toBe("SAVE_WRITE_FAILED");
    expect(diagnostic.message).toContain("原始错误码 DISK_FULL");
    expect(diagnostic.message).toContain("回滚也失败 [rollback] EROFS");
    expect(storage.values.get(store.mainKey)).toBe("{torn-rollback");
    // 备份已在前一步刷新为上一份有效 main（s2），回滚失败仍可回退读取。
    const loaded = store.load();
    expect(loaded.source).toBe("backup");
    expect(loaded.snapshot).toEqual(s2);
    expect(loaded.warning).toContain("Main save is unusable");
    expect(loaded.errors.main).toContain("SAVE_JSON_INVALID");
  });

  it("读路径错误保持旧 code 且不带保存阶段（兼容 load/tryLoad/clear 调用方）", () => {
    const storage = new MemorySaveStorage();
    const store = new SaveSlotStore(storage, PRODUCTION_GAME_CONFIG);
    const thrown = expectSaveSlotError(thrownBy(() => store.load()));
    expect(thrown.code).toBe("SAVE_SLOT_EMPTY");
    expect(thrown.stage).toBeUndefined();
    expect(thrown.originalErrorCode).toBeUndefined();
    expect(thrown.rollbackFailure).toBeUndefined();
  });
});

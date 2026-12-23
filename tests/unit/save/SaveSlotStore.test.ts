import { describe, expect, it } from "vitest";
import { GameRuntime } from "../../../assets/scripts/bootstrap/GameRuntime";
import {
  SaveSlotError,
  SaveSlotStore,
  type SaveSlotStoreOptions,
} from "../../../assets/scripts/infrastructure/storage/SaveSlotStore";
import type { SaveStoragePort } from "../../../assets/scripts/infrastructure/storage/SaveStoragePort";
import { PRODUCTION_GAME_CONFIG } from "../../fixtures/config/ProductionConfigFixture";
import { advanceSaveRuntimeBy, EMPTY_UI_SEQUENCES } from "../../fixtures/save/SaveRuntimeFixture";

class MemorySaveStorage implements SaveStoragePort {
  public readonly values = new Map<string, string>();
  public readonly writeCalls: string[] = [];
  public failWrite: ((key: string, value: string, values: Map<string, string>) => void) | null = null;
  public readonly failReadKeys = new Set<string>();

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

function newStore(storage: MemorySaveStorage, options: SaveSlotStoreOptions = {}): SaveSlotStore {
  return new SaveSlotStore(storage, PRODUCTION_GAME_CONFIG, options);
}

function capturePair(): { readonly s1: ReturnType<GameRuntime["exportSaveSnapshot"]>; readonly s2: ReturnType<GameRuntime["exportSaveSnapshot"]> } {
  const runtime = GameRuntime.createNewFromConfig(PRODUCTION_GAME_CONFIG);
  const s1 = runtime.exportSaveSnapshot({ savedAt: "2026-12-20T10:00:00.000Z", saveId: "slot-s1", uiSequences: EMPTY_UI_SEQUENCES });
  advanceSaveRuntimeBy(runtime, 5);
  const s2 = runtime.exportSaveSnapshot({ savedAt: "2026-12-20T10:05:00.000Z", saveId: "slot-s2", uiSequences: EMPTY_UI_SEQUENCES });
  return { s1, s2 };
}

describe("TASK-012A SaveSlotStore: one official slot + previous valid backup", () => {
  it("round-trips, exposes metadata/summary, and only backs up a valid previous main", () => {
    const storage = new MemorySaveStorage();
    const store = newStore(storage);
    const { s1, s2 } = capturePair();

    const first = store.save(s1);
    expect(first.backupUpdated).toBe(false);
    expect(first.previousMainWasValid).toBe(false);
    expect(first.metadata).toMatchObject({
      saveId: "slot-s1", savedAt: "2026-12-20T10:00:00.000Z", contentVersion: PRODUCTION_GAME_CONFIG.getContentVersion(),
      gameDayIndex: 0, gameMinuteOfDay: 480, gameAbsoluteMinute: 480, shopLevel: 1,
    });
    expect(storage.values.has(store.mainKey)).toBe(true);
    expect(storage.values.has(store.backupKey)).toBe(false);
    const loadedFirst = store.load();
    expect(loadedFirst.source).toBe("main");
    expect(loadedFirst.snapshot).toEqual(s1);
    expect(loadedFirst.warning).toBeNull();
    expect(loadedFirst.metadata).toEqual(first.metadata);
    expect(store.inspect()).toMatchObject({
      loadableSource: "main", activeMetadata: first.metadata, warning: null,
      main: { present: true, valid: true, errorCode: null, errorMessage: null },
      backup: { present: false, valid: false, errorCode: null, errorMessage: null },
    });

    const second = store.save(s2);
    expect(second.backupUpdated).toBe(true);
    expect(second.previousMainWasValid).toBe(true);
    expect(JSON.parse(storage.values.get(store.backupKey)!)).toEqual(s1);
    expect(JSON.parse(storage.values.get(store.mainKey)!)).toEqual(s2);
    expect(store.load().snapshot).toEqual(s2);
    expect(store.load().warning).toBeNull();
    expect(store.inspect().backup.valid).toBe(true);
    expect(store.inspect().backup.metadata?.saveId).toBe("slot-s1");

    // A valid main wins even when the backup is independently corrupt.
    storage.values.set(store.backupKey, "{legacy-broken");
    expect(store.load().source).toBe("main");
    expect(store.load().snapshot).toEqual(s2);
    expect(store.inspect().backup.errorCode).toBe("SAVE_JSON_INVALID");
  });

  it("falls back to the previous valid backup when main is bad; reports empty/unreadable explicitly when neither is valid", () => {
    const storage = new MemorySaveStorage();
    const store = newStore(storage);
    const { s1, s2 } = capturePair();
    store.save(s1);
    store.save(s2); // backup = s1, main = s2

    // Corrupt JSON in main -> backup (s1) is loaded with warning + per-slot error.
    storage.values.set(store.mainKey, "{not-json");
    const loaded = store.load();
    expect(loaded.source).toBe("backup");
    expect(loaded.snapshot).toEqual(s1);
    expect(loaded.warning).toContain("Main save is unusable");
    expect(loaded.warning).toContain("SAVE_JSON_INVALID");
    expect(loaded.errors.main).toContain("SAVE_JSON_INVALID");
    expect(loaded.errors.backup).toBeNull();
    const fallbackInspection = store.inspect();
    expect(fallbackInspection.loadableSource).toBe("backup");
    expect(fallbackInspection.warning).toContain("Main save is unusable");
    expect(fallbackInspection.main).toMatchObject({ present: true, valid: false, errorCode: "SAVE_JSON_INVALID", metadata: null });
    expect(fallbackInspection.backup).toMatchObject({ present: true, valid: true, errorCode: null });
    expect(fallbackInspection.activeMetadata?.saveId).toBe("slot-s1");

    // Main is structurally valid JSON but semantically invalid; backup is bad too -> hard error.
    const youtube = JSON.parse(JSON.stringify(s1)) as Record<string, unknown>;
    storage.values.set(store.mainKey, JSON.stringify({ ...youtube, schemaVersion: 4 }));
    storage.values.set(store.backupKey, JSON.stringify({ ...s1, configFingerprint: "fnv1a64:0000000000000000" }));
    const failed = store.tryLoad();
    expect(failed.ok).toBe(false);
    if (!failed.ok) {
      expect(failed.code).toBe("SAVE_SLOT_UNREADABLE");
      expect(failed.errors.main).toContain("UNSUPPORTED_SAVE_SCHEMA_VERSION");
      expect(failed.errors.backup).toContain("SAVE_CONFIG_FINGERPRINT_MISMATCH");
    }
    let thrown: unknown;
    try {
      store.load();
    } catch (error: unknown) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(SaveSlotError);
    expect((thrown as SaveSlotError).code).toBe("SAVE_SLOT_UNREADABLE");
    expect((thrown as SaveSlotError).message).toContain("Main:");
    expect((thrown as SaveSlotError).message).toContain("Backup:");
    expect((thrown as SaveSlotError).errors.main).toContain("UNSUPPORTED_SAVE_SCHEMA_VERSION");
    expect((thrown as SaveSlotError).errors.backup).toContain("SAVE_CONFIG_FINGERPRINT_MISMATCH");
    expect(store.inspect()).toMatchObject({
      loadableSource: null, activeMetadata: null,
      main: { present: true, valid: false, errorCode: "UNSUPPORTED_SAVE_SCHEMA_VERSION" },
      backup: { present: true, valid: false, errorCode: "SAVE_CONFIG_FINGERPRINT_MISMATCH" },
    });
  });

  it("reports empty slots separately and can load a backup when main is missing", () => {
    const storage = new MemorySaveStorage();
    const store = newStore(storage);
    expect(store.inspect()).toMatchObject({ loadableSource: null, warning: null });
    expect(store.tryLoad()).toMatchObject({ ok: false, code: "SAVE_SLOT_EMPTY" });
    let thrown: unknown;
    try {
      store.load();
    } catch (error: unknown) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(SaveSlotError);
    expect((thrown as SaveSlotError).code).toBe("SAVE_SLOT_EMPTY");

    const { s1 } = capturePair();
    storage.values.set(store.backupKey, JSON.stringify(s1));
    const loaded = store.load();
    expect(loaded.source).toBe("backup");
    expect(loaded.snapshot).toEqual(s1);
    expect(loaded.errors.main).toBeNull();
    expect(loaded.warning).toContain("main slot is missing");
  });

  it("validates a bad new snapshot before touching storage and rejects config mismatch", () => {
    const storage = new MemorySaveStorage();
    const store = newStore(storage);
    const { s1 } = capturePair();
    store.save(s1);
    const writeCallsBefore = storage.writeCalls.length;
    const mainBefore = storage.values.get(store.mainKey);

    const mismatched = { ...s1, saveId: "mismatched", configFingerprint: "fnv1a64:0000000000000000" };
    expect(() => store.save(mismatched)).toThrowError(/SAVE_CONFIG_FINGERPRINT_MISMATCH/);
    expect(storage.writeCalls).toHaveLength(writeCallsBefore);
    expect(storage.values.get(store.mainKey)).toBe(mainBefore);
    expect(store.load().snapshot).toEqual(s1);

    const wrongVersion = { ...s1, saveId: "wrong-version", schemaVersion: 4 };
    expect(() => store.save(wrongVersion)).toThrowError(/UNSUPPORTED_SAVE_SCHEMA_VERSION/);
    expect(storage.writeCalls).toHaveLength(writeCallsBefore);

    // Directly planted mismatch in main is rejected on load with a readable code.
    storage.values.set(store.mainKey, JSON.stringify(mismatched));
    const result = store.tryLoad();
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("SAVE_SLOT_UNREADABLE");
      expect(result.errors.main).toContain("SAVE_CONFIG_FINGERPRINT_MISMATCH");
    }
    expect(store.inspect().main.errorCode).toBe("SAVE_CONFIG_FINGERPRINT_MISMATCH");
  });

  it("a main write failure restores the previous valid main and reports SAVE_WRITE_FAILED", () => {
    const storage = new MemorySaveStorage();
    const store = newStore(storage);
    const { s1, s2 } = capturePair();
    store.save(s1);
    store.save(s2); // backup = s1, main = s2
    const s3 = { ...s2, saveId: "slot-s3", savedAt: "2026-12-20T10:10:00.000Z" };
    let failOnce = true;
    storage.failWrite = (key, _value, values) => {
      if (key === store.mainKey && failOnce) {
        failOnce = false;
        values.set(key, "{partially-corrupted");
        throw new Error("quota exceeded");
      }
    };

    let thrown: unknown;
    try {
      store.save(s3);
    } catch (error: unknown) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(SaveSlotError);
    expect((thrown as SaveSlotError).code).toBe("SAVE_WRITE_FAILED");
    expect((thrown as SaveSlotError).message).toContain("previous main save was restored");
    expect(storage.values.get(store.mainKey)).toBe(JSON.stringify(s2));
    const loaded = store.load();
    expect(loaded.source).toBe("main");
    expect(loaded.snapshot).toEqual(s2);
    expect(loaded.warning).toBeNull();
    // The backup was refreshed with the previous valid main before the failed write.
    expect(JSON.parse(storage.values.get(store.backupKey)!)).toEqual(s2);
  });

  it("when main rollback also fails, the previous valid backup remains loadable", () => {
    const storage = new MemorySaveStorage();
    const store = newStore(storage);
    const { s1, s2 } = capturePair();
    store.save(s1);
    store.save(s2); // backup = s1, main = s2
    storage.failWrite = (key, _value, values) => {
      if (key === store.mainKey) {
        values.set(key, "{corrupted");
        throw new Error("disk full");
      }
    };
    const s3 = { ...s2, saveId: "slot-s3", savedAt: "2026-12-20T10:10:00.000Z" };
    expect(() => store.save(s3)).toThrowError(SaveSlotError);
    expect(storage.values.get(store.mainKey)).toBe("{corrupted");
    const loaded = store.load();
    expect(loaded.source).toBe("backup");
    expect(loaded.snapshot).toEqual(s2); // backup was refreshed from previous main before the failed write
    expect(loaded.warning).toContain("backup");
    expect(loaded.errors.main).toContain("SAVE_JSON_INVALID");
  });

  it("a backup write failure aborts before the main slot changes", () => {
    const storage = new MemorySaveStorage();
    const store = newStore(storage);
    const { s1, s2 } = capturePair();
    store.save(s1);
    store.save(s2); // backup = s1, main = s2
    storage.failWrite = (key) => {
      if (key === store.backupKey) throw new Error("backup quota exceeded");
    };
    const s3 = { ...s2, saveId: "slot-s3", savedAt: "2026-12-20T10:10:00.000Z" };
    let thrown: unknown;
    try {
      store.save(s3);
    } catch (error: unknown) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(SaveSlotError);
    expect((thrown as SaveSlotError).code).toBe("SAVE_WRITE_FAILED");
    expect((thrown as SaveSlotError).message).toContain("backup slot");
    expect(storage.values.get(store.mainKey)).toBe(JSON.stringify(s2));
    expect(JSON.parse(storage.values.get(store.backupKey)!)).toEqual(s1);
    expect(store.load().snapshot).toEqual(s2);
  });

  it("clear removes both official keys", () => {
    const storage = new MemorySaveStorage();
    const store = newStore(storage);
    const { s1, s2 } = capturePair();
    store.save(s1);
    store.save(s2);
    store.clear();
    expect(storage.values.size).toBe(0);
    expect(store.tryLoad()).toMatchObject({ ok: false, code: "SAVE_SLOT_EMPTY" });
  });
});

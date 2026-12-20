import type { GameSaveSnapshot } from "../../application/save/GameSaveSnapshot";
import {
  GameSaveValidationError,
  validateGameSaveSnapshot,
} from "../../application/save/GameSaveSnapshotValidator";
import type { GameConfigRegistry } from "../../domain/config/ConfigRegistry";
import type { SaveStoragePort } from "./SaveStoragePort";

export const DEFAULT_SAVE_MAIN_KEY = "town_shop.save.main.v1";
export const DEFAULT_SAVE_BACKUP_KEY = "town_shop.save.backup.v1";

export type SaveSlotSource = "main" | "backup";
export type SaveSlotFailureCode = "SAVE_SLOT_EMPTY" | "SAVE_SLOT_UNREADABLE" | "SAVE_STORAGE_READ_FAILED";
export type SaveSlotErrorCode = SaveSlotFailureCode | "SAVE_WRITE_FAILED" | "SAVE_CLEAR_FAILED";

export interface SaveSlotErrors {
  readonly main: string | null;
  readonly backup: string | null;
}

/** Compact summary shown in save/load menus. */
export interface SaveSlotMetadata {
  readonly saveId: string;
  readonly savedAt: string;
  readonly contentVersion: string;
  readonly configFingerprint: string;
  readonly gameDayIndex: number;
  readonly gameMinuteOfDay: number;
  readonly gameAbsoluteMinute: number;
  readonly shopLevel: number;
}

export interface SaveSlotEntryInspection {
  readonly present: boolean;
  readonly valid: boolean;
  readonly metadata: SaveSlotMetadata | null;
  readonly errorCode: string | null;
  readonly errorMessage: string | null;
}

export interface SaveSlotInspection {
  readonly main: SaveSlotEntryInspection;
  readonly backup: SaveSlotEntryInspection;
  /** Which slot a load would use, or null when neither is valid. */
  readonly loadableSource: SaveSlotSource | null;
  readonly activeMetadata: SaveSlotMetadata | null;
  readonly warning: string | null;
}

export interface LoadedSaveSlot {
  readonly snapshot: GameSaveSnapshot;
  readonly source: SaveSlotSource;
  readonly metadata: SaveSlotMetadata;
  /** Non-null when the main slot was unusable and the previous valid backup was loaded. */
  readonly warning: string | null;
  readonly errors: SaveSlotErrors;
}

export type SaveSlotLoadResult =
  | ({ readonly ok: true } & LoadedSaveSlot)
  | ({ readonly ok: false; readonly code: SaveSlotFailureCode; readonly message: string; readonly errors: SaveSlotErrors });

export interface SaveSlotSaveResult {
  readonly metadata: SaveSlotMetadata;
  /** True when the previous valid main slot was copied to the backup key before writing. */
  readonly backupUpdated: boolean;
  readonly previousMainWasValid: boolean;
}

export interface SaveSlotStoreOptions {
  readonly mainKey?: string;
  readonly backupKey?: string;
}

export class SaveSlotError extends Error {
  public constructor(
    public readonly code: SaveSlotErrorCode,
    message: string,
    public readonly errors: SaveSlotErrors = { main: null, backup: null },
  ) {
    super(message);
    this.name = "SaveSlotError";
  }
}

interface SlotReadOutcome {
  readonly present: boolean;
  readonly snapshot: GameSaveSnapshot | null;
  readonly metadata: SaveSlotMetadata | null;
  readonly errorCode: string | null;
  readonly errorMessage: string | null;
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function metadataOf(snapshot: GameSaveSnapshot): SaveSlotMetadata {
  const time = snapshot.session.clock.time;
  return {
    saveId: snapshot.saveId,
    savedAt: snapshot.savedAt,
    contentVersion: snapshot.contentVersion,
    configFingerprint: snapshot.configFingerprint,
    gameDayIndex: time.dayIndex,
    gameMinuteOfDay: time.minuteOfDay,
    gameAbsoluteMinute: time.dayIndex * 1440 + time.minuteOfDay,
    shopLevel: snapshot.economy.shopLevel,
  };
}

/**
 * One official slot plus one previous-valid backup, both in SaveStoragePort. No cloud.
 *
 * save():  validate new snapshot -> read/validate current main -> write it to backup (only
 *          when valid) -> write new main. A backup-write failure aborts before main changes;
 *          a main-write failure attempts to restore the previous raw main and reports an error.
 * load():  validate main; if unusable, validate backup and return it with source=backup and
 *          a warning; if both unusable throw/report a descriptive error (never return raw).
 * inspect(): never throws for corrupt data; reports per-slot validity/errors + metadata.
 */
export class SaveSlotStore {
  public readonly mainKey: string;
  public readonly backupKey: string;

  public constructor(
    private readonly storage: SaveStoragePort,
    private readonly config: GameConfigRegistry,
    options: SaveSlotStoreOptions = {},
  ) {
    this.mainKey = options.mainKey ?? DEFAULT_SAVE_MAIN_KEY;
    this.backupKey = options.backupKey ?? DEFAULT_SAVE_BACKUP_KEY;
    if (this.mainKey.trim() === "" || this.backupKey.trim() === "" || this.mainKey === this.backupKey) {
      throw new Error("SAVE_SLOT_KEYS_INVALID");
    }
  }

  private readSlot(key: string): SlotReadOutcome {
    let raw: string | null;
    try {
      raw = this.storage.read(key);
    } catch (error: unknown) {
      return {
        present: false, snapshot: null, metadata: null, errorCode: "SAVE_STORAGE_READ_FAILED",
        errorMessage: `Storage read failed for slot "${key}": ${describeError(error)}`,
      };
    }
    if (raw === null) return { present: false, snapshot: null, metadata: null, errorCode: null, errorMessage: null };
    try {
      const parsed: unknown = JSON.parse(raw);
      const snapshot = validateGameSaveSnapshot(parsed, this.config);
      return { present: true, snapshot, metadata: metadataOf(snapshot), errorCode: null, errorMessage: null };
    } catch (error: unknown) {
      if (error instanceof GameSaveValidationError) {
        return { present: true, snapshot: null, metadata: null, errorCode: error.code, errorMessage: error.message };
      }
      if (error instanceof SyntaxError) {
        return {
          present: true, snapshot: null, metadata: null, errorCode: "SAVE_JSON_INVALID",
          errorMessage: `SAVE_JSON_INVALID: Slot "${key}" is not valid JSON: ${error.message}`,
        };
      }
      return {
        present: true, snapshot: null, metadata: null, errorCode: "SAVE_VALIDATION_FAILED",
        errorMessage: `SAVE_VALIDATION_FAILED: Slot "${key}" could not be validated: ${describeError(error)}`,
      };
    }
  }

  private static entryOf(outcome: SlotReadOutcome): SaveSlotEntryInspection {
    return {
      present: outcome.present,
      valid: outcome.snapshot !== null,
      metadata: outcome.metadata,
      errorCode: outcome.errorCode,
      errorMessage: outcome.errorMessage,
    };
  }

  private static warningFor(main: SlotReadOutcome): string {
    const reason = main.errorMessage ?? (main.present ? "unknown validation failure" : "main slot is missing");
    return `Main save is unusable; loaded the previous valid backup instead. Main slot: ${reason}`;
  }

  /** Read-only summary; corrupt data is reported, never thrown. */
  public inspect(): SaveSlotInspection {
    const main = this.readSlot(this.mainKey);
    const backup = this.readSlot(this.backupKey);
    let loadableSource: SaveSlotSource | null = null;
    let activeMetadata: SaveSlotMetadata | null = null;
    let warning: string | null = null;
    if (main.snapshot !== null) {
      loadableSource = "main";
      activeMetadata = main.metadata;
    } else if (backup.snapshot !== null) {
      loadableSource = "backup";
      activeMetadata = backup.metadata;
      warning = SaveSlotStore.warningFor(main);
    }
    return {
      main: SaveSlotStore.entryOf(main),
      backup: SaveSlotStore.entryOf(backup),
      loadableSource,
      activeMetadata,
      warning,
    };
  }

  /** Non-throwing load variant for menu rendering. */
  public tryLoad(): SaveSlotLoadResult {
    const main = this.readSlot(this.mainKey);
    if (main.snapshot !== null && main.metadata !== null) {
      return { ok: true, snapshot: main.snapshot, source: "main", metadata: main.metadata, warning: null, errors: { main: null, backup: null } };
    }
    const backup = this.readSlot(this.backupKey);
    if (backup.snapshot !== null && backup.metadata !== null) {
      return {
        ok: true, snapshot: backup.snapshot, source: "backup", metadata: backup.metadata,
        warning: SaveSlotStore.warningFor(main), errors: { main: main.errorMessage, backup: null },
      };
    }
    const errors: SaveSlotErrors = { main: main.errorMessage, backup: backup.errorMessage };
    if (!main.present && !backup.present && main.errorCode === null && backup.errorCode === null) {
      return { ok: false, code: "SAVE_SLOT_EMPTY", message: "There is no save in the main slot or the backup slot.", errors };
    }
    const readFailed = main.errorCode === "SAVE_STORAGE_READ_FAILED" || backup.errorCode === "SAVE_STORAGE_READ_FAILED";
    const code: SaveSlotFailureCode = readFailed ? "SAVE_STORAGE_READ_FAILED" : "SAVE_SLOT_UNREADABLE";
    const message = readFailed
      ? `Save slot storage could not be read. Main: ${main.errorMessage ?? "missing"}. Backup: ${backup.errorMessage ?? "missing"}.`
      : `No valid save is available. Main: ${main.errorMessage ?? "missing"}. Backup: ${backup.errorMessage ?? "missing"}.`;
    return { ok: false, code, message, errors };
  }

  /** Throws SaveSlotError when neither slot is valid; returns validated snapshot + fallback warning. */
  public load(): LoadedSaveSlot {
    const result = this.tryLoad();
    if (!result.ok) throw new SaveSlotError(result.code, result.message, result.errors);
    return { snapshot: result.snapshot, source: result.source, metadata: result.metadata, warning: result.warning, errors: result.errors };
  }

  /**
   * Validates the new snapshot BEFORE touching storage. Full new snapshot is never written
   * to the main key unless the previous valid main was safely copied to the backup first.
   */
  public save(raw: unknown): SaveSlotSaveResult {
    const validated = validateGameSaveSnapshot(raw, this.config);
    const serializedNew = JSON.stringify(validated);
    let previousMainRaw: string | null;
    try {
      previousMainRaw = this.storage.read(this.mainKey);
    } catch (error: unknown) {
      throw new SaveSlotError("SAVE_STORAGE_READ_FAILED", `Cannot read the main slot before saving: ${describeError(error)}`);
    }
    let previousMainValid = false;
    if (previousMainRaw !== null) {
      try {
        validateGameSaveSnapshot(JSON.parse(previousMainRaw), this.config);
        previousMainValid = true;
      } catch {
        previousMainValid = false;
      }
    }
    let backupUpdated = false;
    if (previousMainValid && previousMainRaw !== null) {
      try {
        this.storage.write(this.backupKey, previousMainRaw);
        backupUpdated = true;
      } catch (error: unknown) {
        throw new SaveSlotError(
          "SAVE_WRITE_FAILED",
          `Could not write the backup slot; the main slot was not changed and the previous save remains readable. ${describeError(error)}`,
        );
      }
    }
    try {
      this.storage.write(this.mainKey, serializedNew);
    } catch (error: unknown) {
      let rollbackNote = "There was no previously valid main save to restore; any existing valid backup is unchanged.";
      if (previousMainValid && previousMainRaw !== null) {
        try {
          this.storage.write(this.mainKey, previousMainRaw);
          rollbackNote = "The previous main save was restored.";
        } catch {
          rollbackNote = backupUpdated
            ? "The previous main save could not be restored; the previous valid backup remains available for fallback load."
            : "The previous main save could not be restored and no backup was written.";
        }
      }
      throw new SaveSlotError(
        "SAVE_WRITE_FAILED",
        `Could not write the main save slot; the new save was not committed. ${rollbackNote} ${describeError(error)}`,
      );
    }
    return { metadata: metadataOf(validated), backupUpdated, previousMainWasValid: previousMainValid };
  }

  /** Removes both official keys (for an explicit "delete save / start new game" action). */
  public clear(): void {
    try {
      this.storage.remove(this.mainKey);
      this.storage.remove(this.backupKey);
    } catch (error: unknown) {
      throw new SaveSlotError("SAVE_CLEAR_FAILED", `Could not clear save slots: ${describeError(error)}`);
    }
  }
}

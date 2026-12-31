import {FLEXIBLE_BACKROOM_MAIN_KEY,FLEXIBLE_BACKROOM_BACKUP_KEY} from "../../domain/layout/FlexibleBackroomProfile";
import {PROCUREMENT_MAIN_KEY,PROCUREMENT_BACKUP_KEY} from "../../application/procurement/EmployeeProcurementService";
import {DAILY_OPERATIONS_MAIN_KEY,DAILY_OPERATIONS_BACKUP_KEY} from "../../domain/shop/ShopOperation";
import {BACKROOM_REST_MAIN_KEY,BACKROOM_REST_BACKUP_KEY} from "../../domain/layout/BackroomRestControlledProfile";
import {BACKROOM_MAIN_KEY,BACKROOM_BACKUP_KEY} from "../../domain/layout/BackroomControlledProfile";
import {EQUIPMENT_GROWTH_MAIN_KEY,EQUIPMENT_GROWTH_BACKUP_KEY} from "../../domain/shop/CheckoutDeviceCatalog";
import {ENDURANCE_MAIN_KEY,ENDURANCE_BACKUP_KEY} from "../../application/employee/EmploymentService";
import {MANUAL_WORK_MAIN_KEY,MANUAL_WORK_BACKUP_KEY,SOLO_START_MAIN_KEY,SOLO_START_BACKUP_KEY,SCHEDULED_WORK_MAIN_KEY,SCHEDULED_WORK_BACKUP_KEY} from "../../application/work/ManualWorkRuntime";
import type { GameSaveSnapshot } from "../../application/save/GameSaveSnapshot";
import type { GameSaveValidationErrorCode } from "../../application/save/GameSaveErrors";
import type { SaveDiagnostic, SaveDiagnosticStage } from "../../application/save/SaveDiagnostics";
import {
  GameSaveValidationError,
  validateGameSaveSnapshot,
} from "../../application/save/GameSaveSnapshotValidator";
import type { GameConfigRegistry } from "../../domain/config/ConfigRegistry";
import type { StoreLayoutDiagnostic } from "../../domain/layout/StoreLayoutTypes";
import type { SaveStoragePort } from "./SaveStoragePort";

export const DEFAULT_SAVE_MAIN_KEY = "town_shop.save.main.v1";
export const DEFAULT_SAVE_BACKUP_KEY = "town_shop.save.backup.v1";

export type SaveSlotSource = "main" | "backup";
export type SaveSlotFailureCode = "SAVE_SLOT_EMPTY" | "SAVE_SLOT_UNREADABLE" | "SAVE_STORAGE_READ_FAILED";
export type SaveSlotErrorCode =
  | SaveSlotFailureCode
  | "SAVE_WRITE_FAILED"
  | "SAVE_CLEAR_FAILED"
  | "SAVE_VALIDATION_FAILED"
  | "SAVE_SERIALIZATION_FAILED"
  | GameSaveValidationErrorCode;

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
  /**
   * TASK-011A：读档时布局回退/迁移诊断（缺失/非法 layout 或 v1/v2/v3 迁移补默认布局）。
   * 正常合法 v4 存档为空数组；调用方（GameBootstrap/UI）可在加载后展示/记录。
   */
  readonly layoutDiagnostics: readonly StoreLayoutDiagnostic[];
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
  /** TASK-010A：与 runtime 相同的天气规则 raw（缺省=内置默认镜像）；校验天气 forecast 重算一致性需要。 */
  readonly weatherRulesRaw?: unknown;
}

/**
 * TASK-008E：保存失败时尽量保留“出错阶段 + 原始错误码 + 回滚结果”，
 * 同时保持原有 code/message 语义不变（旧调用方仍按 code/message 判断/展示）。
 */
export interface SaveSlotErrorDetails {
  /** 仅保存路径会标注；load/inspect 等读路径的 SaveSlotError 可以没有阶段。 */
  readonly stage?: SaveDiagnosticStage;
  /** 底层错误码（如底层存储的 quota 错误名）或包装前的原始错误码。 */
  readonly originalErrorCode?: string;
  /** 主存档写失败后回滚也失败时的诊断（stage=rollback）。 */
  readonly rollbackFailure?: SaveDiagnostic;
}

export class SaveSlotError extends Error {
  public readonly stage?: SaveDiagnosticStage;
  public readonly originalErrorCode?: string;
  public readonly rollbackFailure?: SaveDiagnostic;

  public constructor(
    public readonly code: SaveSlotErrorCode,
    message: string,
    public readonly errors: SaveSlotErrors = { main: null, backup: null },
    details: SaveSlotErrorDetails = {},
  ) {
    super(message);
    this.name = "SaveSlotError";
    if (details.stage !== undefined) this.stage = details.stage;
    if (details.originalErrorCode !== undefined) this.originalErrorCode = details.originalErrorCode;
    if (details.rollbackFailure !== undefined) this.rollbackFailure = details.rollbackFailure;
  }
}

interface SlotReadOutcome {
  readonly present: boolean;
  readonly snapshot: GameSaveSnapshot | null;
  readonly metadata: SaveSlotMetadata | null;
  readonly errorCode: string | null;
  readonly errorMessage: string | null;
  /** TASK-011A：该槽位校验时的布局回退/迁移诊断（即使槽位最终不可用也为数组）。 */
  readonly layoutDiagnostics: readonly StoreLayoutDiagnostic[];
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function originalErrorCodeOf(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null) return undefined;
  const code = (error as { readonly code?: unknown }).code;
  if (typeof code === "string" && code.trim() !== "") return code;
  if (error instanceof Error && error.name !== "" && error.name !== "Error") return error.name;
  if (typeof code === "number" && Number.isFinite(code)) return String(code);
  return undefined;
}

function saveSlotErrorDetails(error: unknown, stage: SaveDiagnosticStage, rollbackFailure?: SaveDiagnostic): SaveSlotErrorDetails {
  const details: { stage: SaveDiagnosticStage; originalErrorCode?: string; rollbackFailure?: SaveDiagnostic } = { stage };
  const originalErrorCode = originalErrorCodeOf(error);
  if (originalErrorCode !== undefined) details.originalErrorCode = originalErrorCode;
  if (rollbackFailure !== undefined) details.rollbackFailure = rollbackFailure;
  return details;
}

/**
 * 新快照自身校验失败（不触碰存储）。沿用 GameSaveValidationError 的稳定错误码与 message，
 * 同时补上 stage=snapshot_validation，便于界面显示“是哪一步、哪个错误码、什么原因”。
 */
function snapshotValidationError(error: unknown): SaveSlotError {
  if (error instanceof GameSaveValidationError) {
    return new SaveSlotError(error.code, error.message, undefined, { stage: "snapshot_validation" });
  }
  return new SaveSlotError(
    "SAVE_VALIDATION_FAILED",
    `Snapshot validation failed before saving: ${describeError(error)}`,
    undefined,
    saveSlotErrorDetails(error, "snapshot_validation"),
  );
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
  private readonly weatherRulesRaw: unknown;

  public constructor(
    private readonly storage: SaveStoragePort,
    private readonly config: GameConfigRegistry,
    options: SaveSlotStoreOptions = {},
  ) {
    this.mainKey = options.mainKey ?? DEFAULT_SAVE_MAIN_KEY;
    this.backupKey = options.backupKey ?? DEFAULT_SAVE_BACKUP_KEY;
    this.weatherRulesRaw = options.weatherRulesRaw;
    if((this.mainKey===FLEXIBLE_BACKROOM_MAIN_KEY)!==(this.backupKey===FLEXIBLE_BACKROOM_BACKUP_KEY)||(this.mainKey===PROCUREMENT_MAIN_KEY)!==(this.backupKey===PROCUREMENT_BACKUP_KEY)||(this.mainKey===DAILY_OPERATIONS_MAIN_KEY)!==(this.backupKey===DAILY_OPERATIONS_BACKUP_KEY)||(this.mainKey===BACKROOM_REST_MAIN_KEY)!==(this.backupKey===BACKROOM_REST_BACKUP_KEY)||(this.mainKey===BACKROOM_MAIN_KEY)!==(this.backupKey===BACKROOM_BACKUP_KEY)||(this.mainKey===MANUAL_WORK_MAIN_KEY)!==(this.backupKey===MANUAL_WORK_BACKUP_KEY)||(this.mainKey===SOLO_START_MAIN_KEY)!==(this.backupKey===SOLO_START_BACKUP_KEY)||(this.mainKey===SCHEDULED_WORK_MAIN_KEY)!==(this.backupKey===SCHEDULED_WORK_BACKUP_KEY)||(this.mainKey===ENDURANCE_MAIN_KEY)!==(this.backupKey===ENDURANCE_BACKUP_KEY)||(this.mainKey===EQUIPMENT_GROWTH_MAIN_KEY)!==(this.backupKey===EQUIPMENT_GROWTH_BACKUP_KEY))throw Error("MANUAL_WORK_SAVE_SLOT_KEYS_MISMATCH");
    if (this.mainKey.trim() === "" || this.backupKey.trim() === "" || this.mainKey === this.backupKey) {
      throw new Error("SAVE_SLOT_KEYS_INVALID");
    }
  }

  private assertSlotVersion(snapshot:GameSaveSnapshot):void{
    const manual=this.mainKey===MANUAL_WORK_MAIN_KEY&&this.backupKey===MANUAL_WORK_BACKUP_KEY;
    const solo=this.mainKey===SOLO_START_MAIN_KEY&&this.backupKey===SOLO_START_BACKUP_KEY;
    const scheduled=this.mainKey===SCHEDULED_WORK_MAIN_KEY&&this.backupKey===SCHEDULED_WORK_BACKUP_KEY;
    const endurance=this.mainKey===ENDURANCE_MAIN_KEY&&this.backupKey===ENDURANCE_BACKUP_KEY;
    const equipmentGrowth=this.mainKey===EQUIPMENT_GROWTH_MAIN_KEY&&this.backupKey===EQUIPMENT_GROWTH_BACKUP_KEY;
    const backroom=this.mainKey===BACKROOM_MAIN_KEY&&this.backupKey===BACKROOM_BACKUP_KEY;
    const rest=this.mainKey===BACKROOM_REST_MAIN_KEY&&this.backupKey===BACKROOM_REST_BACKUP_KEY;
    const daily=this.mainKey===DAILY_OPERATIONS_MAIN_KEY&&this.backupKey===DAILY_OPERATIONS_BACKUP_KEY;
    const procurement=this.mainKey===PROCUREMENT_MAIN_KEY&&this.backupKey===PROCUREMENT_BACKUP_KEY;
    const flexible=this.mainKey===FLEXIBLE_BACKROOM_MAIN_KEY&&this.backupKey===FLEXIBLE_BACKROOM_BACKUP_KEY;
    if((snapshot.schemaVersion===21)!==flexible||(snapshot.schemaVersion===20)!==procurement||(snapshot.schemaVersion===19)!==daily||(snapshot.schemaVersion===18)!==rest||(snapshot.schemaVersion===17)!==backroom||(snapshot.schemaVersion===16)!==equipmentGrowth||(snapshot.schemaVersion===12)!==manual||(snapshot.schemaVersion===13)!==solo||(snapshot.schemaVersion===14)!==scheduled||(snapshot.schemaVersion===15)!==endurance)throw new GameSaveValidationError("INVALID_SAVE_ROOT","$.schemaVersion","Manual-work saves are isolated from existing slots.");
  }
  private readSlot(key: string): SlotReadOutcome {
    let raw: string | null;
    try {
      raw = this.storage.read(key);
    } catch (error: unknown) {
      return {
        present: false, snapshot: null, metadata: null, errorCode: "SAVE_STORAGE_READ_FAILED",
        errorMessage: `Storage read failed for slot "${key}": ${describeError(error)}`,
        layoutDiagnostics: [],
      };
    }
    if (raw === null) return { present: false, snapshot: null, metadata: null, errorCode: null, errorMessage: null, layoutDiagnostics: [] };
    try {
      const parsed: unknown = JSON.parse(raw);
      // TASK-011A：布局缺失/非法回退诊断由 validator 通过回调上报；这里随加载结果返回，不静默吞掉。
      const layoutDiagnostics: StoreLayoutDiagnostic[] = [];
      const snapshot = validateGameSaveSnapshot(parsed, this.config, this.weatherRulesRaw, {
        onLayoutDiagnostic: (diagnostic) => layoutDiagnostics.push(diagnostic),
      });
      this.assertSlotVersion(snapshot);
      return { present: true, snapshot, metadata: metadataOf(snapshot), errorCode: null, errorMessage: null, layoutDiagnostics };
    } catch (error: unknown) {
      if (error instanceof GameSaveValidationError) {
        return { present: true, snapshot: null, metadata: null, errorCode: error.code, errorMessage: error.message, layoutDiagnostics: [] };
      }
      if (error instanceof SyntaxError) {
        return {
          present: true, snapshot: null, metadata: null, errorCode: "SAVE_JSON_INVALID",
          errorMessage: `SAVE_JSON_INVALID: Slot "${key}" is not valid JSON: ${error.message}`,
          layoutDiagnostics: [],
        };
      }
      return {
        present: true, snapshot: null, metadata: null, errorCode: "SAVE_VALIDATION_FAILED",
        errorMessage: `SAVE_VALIDATION_FAILED: Slot "${key}" could not be validated: ${describeError(error)}`,
        layoutDiagnostics: [],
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
      return { ok: true, snapshot: main.snapshot, source: "main", metadata: main.metadata, warning: null, errors: { main: null, backup: null }, layoutDiagnostics: main.layoutDiagnostics };
    }
    const backup = this.readSlot(this.backupKey);
    if (backup.snapshot !== null && backup.metadata !== null) {
      return {
        ok: true, snapshot: backup.snapshot, source: "backup", metadata: backup.metadata,
        warning: SaveSlotStore.warningFor(main), errors: { main: main.errorMessage, backup: null },
        layoutDiagnostics: backup.layoutDiagnostics,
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
    return {
      snapshot: result.snapshot, source: result.source, metadata: result.metadata, warning: result.warning,
      errors: result.errors, layoutDiagnostics: result.layoutDiagnostics,
    };
  }

  /**
   * Validates the new snapshot BEFORE touching storage. Full new snapshot is never written
   * to the main key unless the previous valid main was safely copied to the backup first.
   * TASK-008E：所有失败都标注阶段（snapshot_validation / serialization / storage_backup /
   * storage_main / rollback），并保留原 code/message 与底层原始错误码。
   */
  public save(raw: unknown): SaveSlotSaveResult {
    let validated: GameSaveSnapshot;
    try {
      validated = validateGameSaveSnapshot(raw, this.config, this.weatherRulesRaw);
      this.assertSlotVersion(validated);
    } catch (error: unknown) {
      throw snapshotValidationError(error);
    }
    let serializedNew: string;
    try {
      serializedNew = JSON.stringify(validated);
    } catch (error: unknown) {
      throw new SaveSlotError(
        "SAVE_SERIALIZATION_FAILED",
        `Could not serialize the validated snapshot: ${describeError(error)}`,
        undefined,
        saveSlotErrorDetails(error, "serialization"),
      );
    }
    let previousMainRaw: string | null;
    try {
      previousMainRaw = this.storage.read(this.mainKey);
    } catch (error: unknown) {
      // 读取旧主档是为了决定能否安全写备份；读不到就不进入备份/主档写入阶段。
      throw new SaveSlotError(
        "SAVE_STORAGE_READ_FAILED",
        `Cannot read the main slot before saving: ${describeError(error)}`,
        undefined,
        saveSlotErrorDetails(error, "storage_backup"),
      );
    }
    let previousMainValid = false;
    if (previousMainRaw !== null) {
      try {
        this.assertSlotVersion(validateGameSaveSnapshot(JSON.parse(previousMainRaw), this.config, this.weatherRulesRaw));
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
          undefined,
          saveSlotErrorDetails(error, "storage_backup"),
        );
      }
    }
    try {
      this.storage.write(this.mainKey, serializedNew);
    } catch (error: unknown) {
      let rollbackNote = "There was no previously valid main save to restore; any existing valid backup is unchanged.";
      let rollbackFailure: SaveDiagnostic | undefined;
      if (previousMainValid && previousMainRaw !== null) {
        try {
          this.storage.write(this.mainKey, previousMainRaw);
          rollbackNote = "The previous main save was restored.";
        } catch (rollbackError: unknown) {
          rollbackNote = backupUpdated
            ? "The previous main save could not be restored; the previous valid backup remains available for fallback load."
            : "The previous main save could not be restored and no backup was written.";
          rollbackFailure = {
            stage: "rollback",
            errorCode: originalErrorCodeOf(rollbackError) ?? "SAVE_ROLLBACK_FAILED",
            message: `Could not restore the previous main save: ${describeError(rollbackError)}`,
          };
        }
      }
      throw new SaveSlotError(
        "SAVE_WRITE_FAILED",
        `Could not write the main save slot; the new save was not committed. ${rollbackNote} ${describeError(error)}`,
        undefined,
        saveSlotErrorDetails(error, "storage_main", rollbackFailure),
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

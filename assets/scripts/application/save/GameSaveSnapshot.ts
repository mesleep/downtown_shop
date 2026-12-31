import type {FlexibleBackroomPlan} from "../../domain/layout/FlexibleBackroomProfile";
import type {ProcurementSnapshot} from "../procurement/EmployeeProcurementService";
import type {BackroomRestMarker} from "../../domain/layout/BackroomRestControlledProfile";
import type {BackroomMarker} from "../../domain/layout/BackroomControlledProfile";
import type {EmploymentEnduranceSnapshot} from "../employee/EmploymentService";
import type {WorkSchedulerSnapshot} from "../work/WorkScheduler";
import type {PlayerWorkSnapshot} from "../work/PlayerWorkService";
import type {WorkClaimsSnapshot} from "../work/WorkClaims";
import type { PreparedFoodSnapshot } from "../prepared-food/PreparedFoodService";
import type { EmploymentSnapshot } from "../employee/EmploymentService";
import type { EmployeeRosterSnapshot } from "../employee/EmployeeWorkRoster";
import type { StoreEnvironmentSnapshot } from "../../domain/environment/StoreEnvironment";
import type { CustomerConsultationSnapshot } from "../customer/CustomerConsultationService";
import type { EmployeeSnapshot } from "../employee/EmployeeAutomation";
import type { OperatingFinanceSnapshot } from "../finance/OperatingFinance";
import type { SessionSnapshot } from "../session/SessionSnapshot";
import type { CheckoutServiceSnapshot } from "../shop/CheckoutService";
import type { PlayerLocationSnapshot } from "../world/PlayerLocationState";
import type { StoreCustomerSnapshot } from "../../domain/customer/CustomerStoreSimulation";
import type { WorldEventRuntimeSnapshot } from "../../domain/events/WorldEventTypes";
import type { EconomySnapshot } from "../../domain/shop/ShopState";
import type { WeatherRuntimeSnapshot } from "../../domain/weather/WeatherTypes";
import type { StoreLayoutSnapshot } from "../../domain/layout/StoreLayoutTypes";
import { GameSaveValidationError } from "./GameSaveErrors";
import type {DailyOperationsMarker, ShopOperationSnapshot } from "../../domain/shop/ShopOperation";

/**
 * Outer unified-save schema.
 * - v1: first complete V0.2 format (no worldEvents) — still accepted and upgraded in memory.
 * - v2: additive TASK-009C worldEvents section; all v1 saves remain readable.
 * - v3: additive TASK-010A weather section (deterministic independent weather stream, forecast,
 *   legal influences); v1 and v2 saves remain readable and are upgraded additively in memory.
 * - v4: additive TASK-011A `layout` section (committed StoreLayoutSnapshot only: 16px grid,
 *   integer gridX/gridY, no floats, no draft/UI state). v1/v2/v3 saves remain readable and are
 *   upgraded additively in memory; missing/illegal layouts fall back to the default layout
 *   from default-store-layout.json with a diagnostic instead of rejecting the whole save.
 * - v5: TASK-012D `layout.schemaVersion` 2 — instances gain area/spaceId/slotId and the snapshot
 *   now carries both interior (shop_floor) and exterior (fixed shop_facade slots + free-grid
 *   shop_frontage) modules. v4→v5 keeps the v4 interior layout, backfills area/spaceId and adds
 *   the default exterior; v1/v2/v3 chain through v4→v5. Exterior-only breakage falls back to the
 *   default exterior while keeping the interior layout (diagnostic reported).
 * - v6: TASK-015D `shopOperation` {schemaVersion:1,state:open|closing|closed}; v1–v5 saves
 *   migrate additively to state open. Layout remains v2. Pause tokens/UI drafts/camera/velocity/
 *   animation phase/editor tokens are never saved.
 */
export const GAME_SAVE_SCHEMA_VERSION = 6 as const;
/** 027B coarse-only outer version prevents older v6 clients from silently defaulting layout v4. */
export const GAME_SAVE_SCHEMA_VERSION_COARSE = 7 as const;
export const GAME_SAVE_SCHEMA_VERSION_PHYSICAL_EMPLOYEE=8 as const;
export const GAME_SAVE_SCHEMA_VERSION_CROWD=9 as const;
export const GAME_SAVE_SCHEMA_VERSION_MANAGEMENT=10 as const;
export const GAME_SAVE_SCHEMA_VERSION_PREPARED_FOOD=11 as const;
export const GAME_SAVE_SCHEMA_VERSION_MANUAL_WORK=12 as const;
export const GAME_SAVE_SCHEMA_VERSION_SOLO_START=13 as const;
export const GAME_SAVE_SCHEMA_VERSION_SCHEDULED_WORK=14 as const;
export const GAME_SAVE_SCHEMA_VERSION_ENDURANCE=15 as const;
export const GAME_SAVE_SCHEMA_VERSION_EQUIPMENT_GROWTH=16 as const;
export const GAME_SAVE_SCHEMA_VERSION_BACKROOM=17 as const;
export const GAME_SAVE_SCHEMA_VERSION_BACKROOM_REST=18 as const;
export const GAME_SAVE_SCHEMA_VERSION_DAILY_OPERATIONS=19 as const;
export const GAME_SAVE_SCHEMA_VERSION_PROCUREMENT=20 as const;
export const GAME_SAVE_SCHEMA_VERSION_FLEXIBLE_BACKROOM=21 as const;
/** TASK-012D schema (layout v2 + exterior); accepted for additive v5→v6 upgrade. */
export const GAME_SAVE_SCHEMA_VERSION_V5 = 5 as const;
/** TASK-011A schema (layout schemaVersion 1, interior only); accepted for additive v4→v5 upgrade. */
export const GAME_SAVE_SCHEMA_VERSION_V4 = 4 as const;
/** TASK-010A schema (weather, no layout); accepted for additive v3→v4→v5 upgrade. */
export const GAME_SAVE_SCHEMA_VERSION_V3 = 3 as const;
/** TASK-009C schema (worldEvents, no weather); accepted only for additive v2→v3 upgrade. */
export const GAME_SAVE_SCHEMA_VERSION_V2 = 2 as const;
export const LEGACY_GAME_SAVE_SCHEMA_VERSION = 1 as const;
export const SAVE_ID_MAX_LENGTH = 200;

/**
 * UI-issued transaction / order counters. They are not owned by any game service but
 * MUST survive restore: reusing an old counter value would recreate an ID that the
 * idempotent economy already knows (e.g. `ui_purchase_1` / `trial_order_1`).
 * Each value is the last issued ordinal; 0 means "nothing issued yet".
 */
export interface UiSequencesSnapshot {
  readonly purchaseRequestSequence: number;
  readonly autoRestockSequence: number;
  readonly transferSequence: number;
  readonly trialOrderSequence: number;
}

export const UI_SEQUENCE_FIELDS = [
  "purchaseRequestSequence",
  "autoRestockSequence",
  "transferSequence",
  "trialOrderSequence",
] as const;

/**
 * Every persisted, pure-data runtime domain. Sections are copied verbatim from each
 * service's own export; the unified layer adds only identity/version metadata.
 * Cocos nodes, pause tokens, UI draft fields and callback closures are never stored.
 */
export interface GameSaveSections {
  readonly session: SessionSnapshot;
  readonly navigation: PlayerLocationSnapshot;
  readonly economy: EconomySnapshot;
  readonly customerSimulation: StoreCustomerSnapshot;
  readonly checkout: CheckoutServiceSnapshot;
  readonly employee?: EmployeeSnapshot;
  readonly finance: OperatingFinanceSnapshot;
  readonly consultation: CustomerConsultationSnapshot;
  /** TASK-009C 世界事件调度/活动/冷却/历史；v1 旧档加载时升级为空事件调度状态。 */
  readonly worldEvents: WorldEventRuntimeSnapshot;
  /** TASK-010A 独立天气随机流/当前窗口/预报/合法影响；v1/v2 旧档加载时按存档分钟确定性引导。 */
  readonly weather: WeatherRuntimeSnapshot;
  /** TASK-011A/012D 已提交商店布局（v2：interior + exterior；仅 committed，不含草稿/preview/UI 状态/浮点像素）。 */
  readonly layout: StoreLayoutSnapshot;
  /** TASK-015D 轻量营业状态（open/closing/closed）；不存自动打烊计时/暂停令牌/UI草稿。 */
  readonly shopOperation: ShopOperationSnapshot;
  readonly preparedFood?:PreparedFoodSnapshot;
  readonly playerWork?:PlayerWorkSnapshot;
  readonly workClaims?:WorkClaimsSnapshot;
  readonly workScheduler?:WorkSchedulerSnapshot;
  readonly employeeEndurance?:EmploymentEnduranceSnapshot;
  readonly backroom?:BackroomMarker;
  readonly backroomRest?:BackroomRestMarker;
  readonly dailyOperations?:DailyOperationsMarker;
  readonly procurement?:ProcurementSnapshot;
  readonly flexibleBackroom?:FlexibleBackroomPlan;
  readonly employment?: EmploymentSnapshot;
  readonly employeeRoster?: EmployeeRosterSnapshot;
  readonly storeEnvironment?: StoreEnvironmentSnapshot;
}

export interface GameSaveSnapshot extends GameSaveSections {
  readonly schemaVersion: typeof GAME_SAVE_SCHEMA_VERSION | typeof GAME_SAVE_SCHEMA_VERSION_COARSE | typeof GAME_SAVE_SCHEMA_VERSION_PHYSICAL_EMPLOYEE | typeof GAME_SAVE_SCHEMA_VERSION_CROWD | typeof GAME_SAVE_SCHEMA_VERSION_MANAGEMENT | typeof GAME_SAVE_SCHEMA_VERSION_PREPARED_FOOD | typeof GAME_SAVE_SCHEMA_VERSION_MANUAL_WORK | typeof GAME_SAVE_SCHEMA_VERSION_SOLO_START | typeof GAME_SAVE_SCHEMA_VERSION_SCHEDULED_WORK | typeof GAME_SAVE_SCHEMA_VERSION_ENDURANCE | typeof GAME_SAVE_SCHEMA_VERSION_EQUIPMENT_GROWTH | typeof GAME_SAVE_SCHEMA_VERSION_BACKROOM | typeof GAME_SAVE_SCHEMA_VERSION_BACKROOM_REST | typeof GAME_SAVE_SCHEMA_VERSION_DAILY_OPERATIONS | typeof GAME_SAVE_SCHEMA_VERSION_PROCUREMENT | typeof GAME_SAVE_SCHEMA_VERSION_FLEXIBLE_BACKROOM;
  readonly saveId: string;
  readonly contentVersion: string;
  readonly configFingerprint: string;
  /** Display metadata only. Supplied by the caller; pure services never read the wall clock. */
  readonly savedAt: string;
  /**
   * Present when the caller captured ShopUiController's counters. Optional for
   * snapshots without any UI-issued IDs; required once the economy contains
   * `ui_purchase_*`, `ui_auto_restock_*`, `ui_transfer_*` or `trial_order_*` state.
   */
  readonly uiSequences?: UiSequencesSnapshot;
}

/** Input for `GameRuntime.exportSaveSnapshot` / `captureGameSaveSnapshot`. */
export interface CaptureGameSaveOptions {
  /** ISO-8601 UTC timestamp from the caller (e.g. `new Date().toISOString()`), display only. */
  readonly savedAt: string;
  /** Optional caller-generated ID; defaults to a deterministic value derived from savedAt. */
  readonly saveId?: string;
  /** Current ShopUiController counters; see UiSequencesSnapshot. */
  readonly uiSequences?: UiSequencesSnapshot;
}

export function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isValidSaveId(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.length <= SAVE_ID_MAX_LENGTH;
}

const ISO_UTC_SAVED_AT = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?Z$/;
const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const;

/** Strict UTC ISO-8601 shape accepted for display-only `savedAt` (millisecond precision optional). */
export function isValidIsoUtcTimestamp(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const match = ISO_UTC_SAVED_AT.exec(value);
  if (match === null) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6]);
  if (year < 1970 || year > 9999 || month < 1 || month > 12 || hour > 23 || minute > 59 || second > 59) return false;
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const maxDay = month === 2 && leap ? 29 : DAYS_IN_MONTH[month - 1]!;
  return day >= 1 && day <= maxDay;
}

/** Validate and copy the four UI counters; unknown or missing fields are rejected, never dropped. */
export function validateUiSequences(raw: unknown, path = "$.uiSequences"): UiSequencesSnapshot {
  if (!isPlainRecord(raw)) {
    throw new GameSaveValidationError("INVALID_UI_SEQUENCES", path, "uiSequences must be an object with the four UI counters.");
  }
  const allowed = new Set<string>(UI_SEQUENCE_FIELDS);
  for (const key of Object.keys(raw)) {
    if (!allowed.has(key)) {
      throw new GameSaveValidationError("INVALID_UI_SEQUENCES", `${path}.${key}`, `Unknown UI sequence field "${key}"; refusing to drop data.`);
    }
  }
  for (const field of UI_SEQUENCE_FIELDS) {
    const value = raw[field];
    if (!Number.isSafeInteger(value) || (value as number) < 0) {
      throw new GameSaveValidationError("INVALID_UI_SEQUENCES", `${path}.${field}`, `${field} must be a non-negative safe integer; got ${describeValue(value)}.`);
    }
  }
  return {
    purchaseRequestSequence: raw.purchaseRequestSequence as number,
    autoRestockSequence: raw.autoRestockSequence as number,
    transferSequence: raw.transferSequence as number,
    trialOrderSequence: raw.trialOrderSequence as number,
  };
}

export function describeValue(value: unknown): string {
  if (value === undefined) return "undefined";
  if (typeof value === "number" && !Number.isFinite(value)) return String(value);
  try {
    const text = JSON.stringify(value);
    if (text === undefined) return String(value);
    return text.length > 120 ? `${text.slice(0, 117)}...` : text;
  } catch {
    return String(value);
  }
}

/**
 * TASK-015D — 轻量营业状态机：open（正常接待）→ closing（打烊排空）→ closed（可装修）。
 * 只负责营业意图；不冻结游戏时间、不自动开门、不收打烊费、不锁门、不影响批发市场。
 * 顾客/收银/订单/预留的排空与一致性由调用方（GameRuntime）根据各自权威数据检查；
 * 这里仅保存状态并提供纯函数判定“是否满足进入 closed 的必要条件”。
 */
export type DailyOperationsMode="daily-operations-v1";
export const DAILY_OPERATIONS_MAIN_KEY="town_shop.save.daily-operations.main.v1";
export const DAILY_OPERATIONS_BACKUP_KEY="town_shop.save.daily-operations.backup.v1";
export const DAILY_OPERATIONS_MARKER=Object.freeze({schemaVersion:1 as const,mode:"daily-operations-v1" as const});
export type DailyOperationsMarker=typeof DAILY_OPERATIONS_MARKER;
export const DAILY_SLEEP_START_MINUTE=1200, DAILY_SLEEP_WAKE_MINUTE=480;
export type ShopOperationState = "open" | "closing" | "closed";

export interface ShopOperationSnapshot {
  readonly schemaVersion: 1;
  readonly state: ShopOperationState;
}

export const SHOP_OPERATION_SNAPSHOT_SCHEMA_VERSION = 1 as const;
export const DEFAULT_SHOP_OPERATION_SNAPSHOT: Readonly<ShopOperationSnapshot> = Object.freeze({
  schemaVersion: 1,
  state: "open",
});

/** 排空判定输入：全部来自现有权威服务，不复制/清空顾客、订单或预留。 */
export interface ShopDrainState {
  readonly activeCustomers: number;
  readonly queueLength: number;
  readonly checkoutActive: boolean;
  readonly stationOccupied: boolean;
  readonly reservedOrders: number;
  readonly servingOrders: number;
  readonly pendingConsultations: number;
}

export function canCompleteClosingDrain(state: ShopDrainState): boolean {
  return state.activeCustomers === 0
    && state.queueLength === 0
    && !state.checkoutActive
    // stationOccupied 只表示员工在收银岗位（空闲也可在岗），不是“活跃收银”；不阻塞打烊。
    && state.reservedOrders === 0
    && state.servingOrders === 0
    && state.pendingConsultations === 0;
}

const STATES: readonly ShopOperationState[] = ["open", "closing", "closed"];

export class ShopOperationError extends Error {
  public constructor(public readonly code: string, message: string) {
    super(message);
    this.name = "ShopOperationError";
  }
}

export class ShopOperationService {
  private state: ShopOperationState;
  /** 每次状态转换递增；仅内存用于 UI/诊断（不入存档）。 */
  private transitionCount = 0;

  private constructor(state: ShopOperationState) {
    if (!STATES.includes(state)) throw new ShopOperationError("INVALID_SHOP_OPERATION_STATE", `Unknown shop operation state ${String(state)}.`);
    this.state = state;
  }

  public static createClosed(): ShopOperationService { return new ShopOperationService("closed"); }

  public static createOpen(): ShopOperationService {
    return new ShopOperationService("open");
  }

  public static restore(snapshot: unknown): ShopOperationService {
    if (typeof snapshot !== "object" || snapshot === null || Array.isArray(snapshot)) {
      throw new ShopOperationError("INVALID_SHOP_OPERATION_SNAPSHOT", "shopOperation must be an object.");
    }
    const s = snapshot as Record<string, unknown>;
    const keys = Object.keys(s);
    if (s.schemaVersion !== SHOP_OPERATION_SNAPSHOT_SCHEMA_VERSION || keys.length !== 2 || !keys.includes("state") || !STATES.includes(s.state as ShopOperationState)) {
      throw new ShopOperationError("INVALID_SHOP_OPERATION_SNAPSHOT", "shopOperation must be {schemaVersion:1,state:open|closing|closed} with no extra fields.");
    }
    return new ShopOperationService(s.state as ShopOperationState);
  }

  public getState(): ShopOperationState { return this.state; }
  public isOpen(): boolean { return this.state === "open"; }
  public isClosing(): boolean { return this.state === "closing"; }
  public isClosed(): boolean { return this.state === "closed"; }
  public getTransitionCount(): number { return this.transitionCount; }
  public canEditLayout(): boolean { return this.state === "closed"; }

  /** open → closing：停止新顾客生成/新咨询；已有订单/预留继续。不能从 closed 直接打烊。 */
  public requestClosing(): boolean {
    if (this.state !== "open") return false;
    this.state = "closing";
    this.transitionCount += 1;
    return true;
  }

  /** closing → open：取消打烊；不恢复已离店顾客、已完成订单或已过期咨询。 */
  public cancelClosing(): boolean {
    if (this.state !== "closing") return false;
    this.state = "open";
    this.transitionCount += 1;
    return true;
  }

  /** closing → closed：仅在排空判定全部为 0 时成立；绝不清表、不重置服务。 */
  public completeClosing(state: ShopDrainState): boolean {
    if (this.state !== "closing") return false;
    if (!canCompleteClosingDrain(state)) return false;
    this.state = "closed";
    this.transitionCount += 1;
    return true;
  }

  /** closed → open：玩家主动开门。 */
  public reopen(): boolean {
    if (this.state !== "closed") return false;
    this.state = "open";
    this.transitionCount += 1;
    return true;
  }

  public exportSnapshot(): ShopOperationSnapshot {
    return Object.freeze({ schemaVersion: SHOP_OPERATION_SNAPSHOT_SCHEMA_VERSION, state: this.state });
  }
}

export function isShopOperationState(value: unknown): value is ShopOperationState {
  return value === "open" || value === "closing" || value === "closed";
}

import type { GameConfigRegistry } from "../../domain/config/ConfigRegistry";
import type { ShopEconomy } from "../../domain/shop/ShopEconomy";
import { DEFAULT_CHECKOUT_RULES, type CheckoutRulesConfig } from "../../domain/shop/CheckoutRules";
import type { CustomerOperatingStatistics, CustomerStoreSimulation } from "../../domain/customer/CustomerStoreSimulation";
import { BeginServingOrder } from "../economy/BeginServingOrder";
import { CancelSaleOrder } from "../economy/CancelSaleOrder";
import { CheckoutOrder } from "../economy/CheckoutOrder";

export type CustomerPaymentMethod = "cash" | "scan";
export type CheckoutRules = CheckoutRulesConfig;
export type CheckoutReleaseState = "unoccupied" | "occupied" | "draining";
export type CheckoutOperatorSpeedResolver = (operatorId: string, role: "cashier") => number;
const MIN_OPERATOR_SPEED_BPS = 4500;
const MAX_OPERATOR_SPEED_BPS = 14500;
function validOperatorSpeedBps(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= MIN_OPERATOR_SPEED_BPS && value <= MAX_OPERATOR_SPEED_BPS;
}
function durationAtSpeed(base: number, speedBps: number): number {
  return Math.max(1, Math.ceil(base * 10000 / speedBps));
}
export interface ActiveCheckoutService {
  readonly customerId: string;
  readonly orderId: string;
  readonly paymentMethod: CustomerPaymentMethod;
  readonly startedAtMinute: number;
  readonly completesAtMinute: number;
  readonly lockedSpeedBps?: number;
  readonly lockedDurationMinutes?: number;
  readonly totalCents: number;
  readonly lines: readonly { readonly itemId: string; readonly quantity: number; readonly unitPriceCents: number }[];
}
export interface CheckoutServiceResult {
  readonly orderId: string; readonly customerId: string; readonly paymentMethod: CustomerPaymentMethod;
  readonly revenueCents: number; readonly completedAtMinute: number; readonly firstSale: boolean;
}
export const CHECKOUT_SNAPSHOT_SCHEMA_VERSION = 1 as const;
/**
 * 收银服务独立快照 v1。只含纯数据；`currentMinute` 是收银服务已推进到的分钟，
 * `occupiedBy` 记录当前在岗者（"player" 或员工 ID），`active` 精确记录在途服务。
 * 暂停令牌、计时器、UI 回调与顾客/订单对象本体绝不进入快照。
 */
export interface CheckoutServiceSnapshot {
  readonly schemaVersion: typeof CHECKOUT_SNAPSHOT_SCHEMA_VERSION;
  readonly occupied: boolean;
  readonly occupiedBy: string | null;
  readonly active: ActiveCheckoutService | null;
  readonly releaseAfterCurrent?: true;
  readonly handoffAvailableAtMinute?: number;
  readonly completedCount: number;
  readonly lastResult: CheckoutServiceResult | null;
  readonly firstSale: boolean;
  readonly currentMinute: number;
}
export interface CheckoutServiceView {
  readonly stationOccupied: boolean;
  readonly occupiedBy: string | null;
  readonly active: ActiveCheckoutService | null;
  readonly waitingCount: number;
  readonly completedCount: number;
  readonly busy: boolean;
  readonly currentMinute: number;
  readonly progressBps: number;
  readonly statistics: CustomerOperatingStatistics;
}

const CHECKOUT_SNAPSHOT_ROOT_KEYS = ["schemaVersion", "occupied", "occupiedBy", "active", "completedCount", "lastResult", "firstSale", "currentMinute"] as const;
const ACTIVE_CHECKOUT_KEYS = ["customerId", "orderId", "paymentMethod", "startedAtMinute", "completesAtMinute", "totalCents", "lines"] as const;
const ACTIVE_CHECKOUT_LINE_KEYS = ["itemId", "quantity", "unitPriceCents"] as const;
const CHECKOUT_RESULT_KEYS = ["orderId", "customerId", "paymentMethod", "revenueCents", "completedAtMinute", "firstSale"] as const;

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function failCheckoutSnapshot(detail: string): never {
  throw new Error(`INVALID_CHECKOUT_SNAPSHOT:${detail}`);
}

function requireExactKeys(record: Record<string, unknown>, keys: readonly string[], label: string): void {
  for (const key of keys) {
    if (!Object.prototype.hasOwnProperty.call(record, key)) failCheckoutSnapshot(`${label}.${key} is missing.`);
  }
  for (const key of Object.keys(record)) {
    if (!keys.includes(key)) failCheckoutSnapshot(`${label}.${key} is an unknown field; refusing to drop data.`);
  }
}

function readSnapshotActive(raw: unknown, rules: CheckoutRulesConfig, speedEnabled: boolean, operatorId: string | null): ActiveCheckoutService | null {
  if (raw === null) return null;
  if (!isPlainRecord(raw)) failCheckoutSnapshot("active must be an object or null.");
  const hasSpeed = Object.prototype.hasOwnProperty.call(raw, "lockedSpeedBps");
  const hasDuration = Object.prototype.hasOwnProperty.call(raw, "lockedDurationMinutes");
  if (hasSpeed !== hasDuration || (!speedEnabled && hasSpeed)) failCheckoutSnapshot("active speed lock fields must be paired and only present in efficiency mode.");
  requireExactKeys(raw, hasSpeed ? [...ACTIVE_CHECKOUT_KEYS, "lockedSpeedBps", "lockedDurationMinutes"] : ACTIVE_CHECKOUT_KEYS, "active");
  if (typeof raw.customerId !== "string" || !/^customer_\d{6}$/.test(raw.customerId)) failCheckoutSnapshot("active.customerId must be a customer_NNNNNN id.");
  if (typeof raw.orderId !== "string" || raw.orderId.trim() === "") failCheckoutSnapshot("active.orderId must be a non-empty string.");
  if (raw.paymentMethod !== "cash" && raw.paymentMethod !== "scan") failCheckoutSnapshot("active.paymentMethod must be cash or scan.");
  const paymentMethod = raw.paymentMethod as CustomerPaymentMethod;
  const startedAtMinute = raw.startedAtMinute;
  const completesAtMinute = raw.completesAtMinute;
  if (!Number.isSafeInteger(startedAtMinute) || (startedAtMinute as number) < 0) failCheckoutSnapshot("active.startedAtMinute must be a non-negative safe integer.");
  const baseDuration = paymentMethod === "cash" ? rules.cashServiceMinutes : rules.scanServiceMinutes;
  let lock: { lockedSpeedBps: number; lockedDurationMinutes: number } | undefined;
  if (hasSpeed) {
    if (!validOperatorSpeedBps(raw.lockedSpeedBps) || (operatorId === "player" && raw.lockedSpeedBps !== 10000)) failCheckoutSnapshot("active.lockedSpeedBps is invalid for operator.");
    const lockedDurationMinutes = durationAtSpeed(baseDuration, raw.lockedSpeedBps);
    if (!Number.isSafeInteger(lockedDurationMinutes) || raw.lockedDurationMinutes !== lockedDurationMinutes) failCheckoutSnapshot("active.lockedDurationMinutes does not match the locked speed.");
    lock = { lockedSpeedBps: raw.lockedSpeedBps, lockedDurationMinutes };
  }
  const duration = lock?.lockedDurationMinutes ?? baseDuration;
  if (!Number.isSafeInteger(completesAtMinute) || completesAtMinute !== (startedAtMinute as number) + duration) {
    failCheckoutSnapshot(`active.completesAtMinute must equal startedAtMinute + ${paymentMethod} service duration ${duration}.`);
  }
  if (!Array.isArray(raw.lines) || raw.lines.length === 0) failCheckoutSnapshot("active.lines must be a non-empty array.");
  const lines: { readonly itemId: string; readonly quantity: number; readonly unitPriceCents: number }[] = [];
  for (let index = 0; index < raw.lines.length; index += 1) {
    const value = raw.lines[index];
    if (!isPlainRecord(value)) failCheckoutSnapshot(`active.lines[${index}] must be an object.`);
    requireExactKeys(value, ACTIVE_CHECKOUT_LINE_KEYS, `active.lines[${index}]`);
    if (typeof value.itemId !== "string" || value.itemId.trim() === "") failCheckoutSnapshot(`active.lines[${index}].itemId must be a non-empty string.`);
    if (!Number.isSafeInteger(value.quantity) || (value.quantity as number) <= 0) failCheckoutSnapshot(`active.lines[${index}].quantity must be a positive safe integer.`);
    if (!Number.isSafeInteger(value.unitPriceCents) || (value.unitPriceCents as number) <= 0) failCheckoutSnapshot(`active.lines[${index}].unitPriceCents must be a positive safe integer.`);
    lines.push(Object.freeze({ itemId: value.itemId as string, quantity: value.quantity as number, unitPriceCents: value.unitPriceCents as number }));
  }
  const totalCents = lines.reduce((sum, line) => sum + line.quantity * line.unitPriceCents, 0);
  if (!Number.isSafeInteger(totalCents) || totalCents <= 0 || raw.totalCents !== totalCents) {
    failCheckoutSnapshot("active.totalCents must equal the sum of active line totals.");
  }
  return Object.freeze({
    customerId: raw.customerId as string, orderId: raw.orderId as string, paymentMethod,
    startedAtMinute: startedAtMinute as number, completesAtMinute: completesAtMinute as number,
    totalCents, lines: Object.freeze(lines), ...(lock ?? {}),
  });
}

function readSnapshotResult(raw: unknown): CheckoutServiceResult | null {
  if (raw === null) return null;
  if (!isPlainRecord(raw)) failCheckoutSnapshot("lastResult must be an object or null.");
  requireExactKeys(raw, CHECKOUT_RESULT_KEYS, "lastResult");
  if (typeof raw.orderId !== "string" || raw.orderId.trim() === "") failCheckoutSnapshot("lastResult.orderId must be a non-empty string.");
  if (typeof raw.customerId !== "string" || raw.customerId.trim() === "") failCheckoutSnapshot("lastResult.customerId must be a non-empty string.");
  if (raw.paymentMethod !== "cash" && raw.paymentMethod !== "scan") failCheckoutSnapshot("lastResult.paymentMethod must be cash or scan.");
  if (!Number.isSafeInteger(raw.revenueCents) || (raw.revenueCents as number) <= 0) failCheckoutSnapshot("lastResult.revenueCents must be a positive safe integer.");
  if (!Number.isSafeInteger(raw.completedAtMinute) || (raw.completedAtMinute as number) < 0) failCheckoutSnapshot("lastResult.completedAtMinute must be a non-negative safe integer.");
  if (typeof raw.firstSale !== "boolean") failCheckoutSnapshot("lastResult.firstSale must be a boolean.");
  return Object.freeze({
    orderId: raw.orderId as string, customerId: raw.customerId as string,
    paymentMethod: raw.paymentMethod as CustomerPaymentMethod, revenueCents: raw.revenueCents as number,
    completedAtMinute: raw.completedAtMinute as number, firstSale: raw.firstSale,
  });
}

/**
 * TASK-007C 单一收银服务引擎：顾客与未来员工共用同一套 `enterStation/tick/leaveStation`。
 * 只服务已到达队首，UI/员工不得绕过；服务按统一游戏分钟计时，只有显式离开岗位才中断并取消订单。
 */
export class CheckoutService {
  private occupied = false;
  private occupiedBy: string | null = null;
  private active: ActiveCheckoutService | null = null;
  private releaseAfterCurrent = false;
  private handoffAvailableAtMinute: number | undefined;
  private completedCount = 0;
  private lastResult: CheckoutServiceResult | null = null;
  private firstSale = false;
  private currentMinute = 0;

  public constructor(
    private readonly economy: ShopEconomy,
    private readonly simulation: CustomerStoreSimulation,
    _config: GameConfigRegistry,
    private readonly rules: CheckoutRulesConfig = DEFAULT_CHECKOUT_RULES,
    private readonly isScanUnlocked: () => boolean = () => this.hasScanEquipment(),
    private readonly resolveOperatorSpeedBps?: CheckoutOperatorSpeedResolver,
    private readonly enableSafeRelease = false,
    private readonly canEnterOperator?: (operatorId:string,minute:number)=>boolean,
  ) {
    if (!Number.isSafeInteger(rules.cashServiceMinutes) || rules.cashServiceMinutes <= 0
      || !Number.isSafeInteger(rules.scanServiceMinutes) || rules.scanServiceMinutes <= 0
      || rules.scanEquipmentId.trim() === "") throw new Error("CHECKOUT_RULES_INVALID");
  }
  private canStartScheduled?: (id:string,duration?:number)=>boolean;
  public setScheduledStartGuard(guard:(id:string,duration?:number)=>boolean):void{this.canStartScheduled=guard;}
  private hasScanEquipment(): boolean {
    // 设备解锁状态由统一经济核心保存；初始仅基础收银，升级解锁扫码设备后生效。
    return this.economy.isEquipmentGrowthMode()?this.economy.isCheckoutDeviceInstalled(this.rules.scanEquipmentId):this.economy.getEquipmentIds().includes(this.rules.scanEquipmentId);
  }
  private get shopId(): string { return this.economy.shopId; }
  private get scanAvailable(): boolean { return this.isScanUnlocked(); }

  public canReconfigureAtMinute(minute:number):boolean{return Number.isSafeInteger(minute)&&minute===this.currentMinute&&!this.occupied&&this.active===null&&!this.releaseAfterCurrent&&(this.handoffAvailableAtMinute===undefined||minute>=this.handoffAvailableAtMinute);}
  public isOccupied(): boolean { return this.occupied; }
  public getOperatorId(): string | null { return this.occupiedBy; }
  public getReleaseState(): CheckoutReleaseState {
    return this.releaseAfterCurrent ? "draining" : this.occupied ? "occupied" : "unoccupied";
  }
  /** Safe handoff deliberately does not cancel an existing sale. Caller must remain physically available until released. */
  public requestReleaseAfterCurrent(operatorId: string): boolean {
    if (!this.enableSafeRelease || !this.occupied || this.occupiedBy !== operatorId) return false;
    if (this.active === null) {
      this.occupied = false;
      this.occupiedBy = null;
      this.releaseAfterCurrent = false;
    } else {
      this.releaseAfterCurrent = true;
    }
    return true;
  }
  public getActive(): ActiveCheckoutService | null { return this.active === null ? null : { ...this.active, lines: this.active.lines.map((l) => ({ ...l })) }; }
  public getLastResult(): CheckoutServiceResult | null { return this.lastResult; }
  public getView(): CheckoutServiceView {
    const active = this.getActive();
    const total = active === null ? 0 : active.completesAtMinute - active.startedAtMinute;
    const progressBps = active === null || total <= 0 ? 0 : Math.max(0, Math.min(10000, Math.floor((this.currentMinute - active.startedAtMinute) * 10000 / total)));
    return { stationOccupied: this.occupied, occupiedBy: this.occupiedBy, active: this.getActive(), waitingCount: this.simulation.getQueueEntries().length,
      completedCount: this.completedCount, busy: this.active !== null, currentMinute: this.currentMinute, progressBps,
      statistics: this.simulation.getOperatingStatistics() };
  }
  private preferenceFor(customerId: string, archetypeId: string): CustomerPaymentMethod {
    const bps = this.simulation.getRegistry().getArchetype(archetypeId)?.scanPaymentPreferenceBps ?? 0;
    const ordinal = Number(customerId.slice(9));
    return (ordinal * 2654435761) % 10000 < bps ? "scan" : "cash";
  }
  private choosePaymentFor(customerId: string, archetypeId: string): CustomerPaymentMethod | null {
    const preferred = this.preferenceFor(customerId, archetypeId);
    if (preferred === "cash") return "cash";
    if (this.scanAvailable) return "scan";
    return this.rules.allowScanFallbackToCash ? "cash" : null;
  }
  /** 玩家到达收银岗位；可反复调用保持原服务。 */
  public enterStation(atMinute: number, operatorId = "player"): boolean {
    if (!Number.isSafeInteger(atMinute) || atMinute < 0 || this.canEnterOperator?.(operatorId,atMinute)===false) return false;
    if (this.enableSafeRelease) {
      if (atMinute < this.currentMinute || (this.handoffAvailableAtMinute !== undefined && atMinute < this.handoffAvailableAtMinute)) return false;
      if (this.occupied) return this.occupiedBy === operatorId;
      this.handoffAvailableAtMinute = undefined;
    }
    this.currentMinute = atMinute;
    if (this.occupied) return this.occupiedBy === operatorId;
    this.occupied = true;
    this.occupiedBy = operatorId;
    this.tryStartNext(atMinute);
    return true;
  }
  /** 唯一合法启动入口：仅实际到达队首且拥有真实 reserved 订单。 */
  private tryStartNext(atMinute: number): void {
    if (!this.occupied || this.active !== null || this.releaseAfterCurrent ||(this.canStartScheduled&&!this.canStartScheduled(this.occupiedBy??""))) return;
    const head = this.simulation.getCheckoutQueue().getServiceableHead();
    if (head === null) return;
    const customer = this.simulation.getActiveCustomers().find((c) => c.id === head.customerId);
    if (customer === undefined || customer.status !== "queued" || customer.orderId === null) return;
    const order = this.economy.getOrder(customer.orderId);
    if (order === null || order.status !== "reserved" || order.shopId !== this.shopId || order.customerId !== customer.id) return;
    const paymentMethod = this.choosePaymentFor(customer.id, customer.archetypeId);
    if (paymentMethod === null) return;
    const baseDuration = paymentMethod === "cash" ? this.rules.cashServiceMinutes : this.rules.scanServiceMinutes;
    let lock: { lockedSpeedBps: number; lockedDurationMinutes: number } | undefined;
    if (this.resolveOperatorSpeedBps !== undefined) {
      const operatorId = this.occupiedBy;
      if (operatorId === null) return;
      const speed = operatorId === "player" ? 10000 : this.resolveOperatorSpeedBps(operatorId, "cashier");
      if (!validOperatorSpeedBps(speed)) return;
      lock = { lockedSpeedBps: speed, lockedDurationMinutes: durationAtSpeed(baseDuration, speed) };
    }
    const duration = lock?.lockedDurationMinutes ?? baseDuration;
    if (!Number.isSafeInteger(atMinute + duration)||this.canStartScheduled?.(this.occupiedBy??"",duration)===false) return;
    try {
      new BeginServingOrder(this.economy).execute({ orderId: order.orderId });
    } catch { return; }
    this.active = Object.freeze({
      customerId: customer.id, orderId: order.orderId, paymentMethod, startedAtMinute: atMinute, completesAtMinute: atMinute + duration,
      ...(lock ?? {}), totalCents: order.lines.reduce((sum, line) => sum + line.quantity * line.unitPriceCents, 0),
      lines: Object.freeze(order.lines.map((line) => Object.freeze({ itemId: line.itemId, quantity: line.quantity, unitPriceCents: line.unitPriceCents }))),
    });
  }
  /** 统一游戏分钟驱动：计时到点自动调用现有 CheckoutOrder 一次并结算；连续接待下一位。 */
  public advanceTo(absMinute: number): CheckoutServiceResult | null {
    if (!Number.isSafeInteger(absMinute) || absMinute < 0) return null;
    if (this.enableSafeRelease) {
      if (absMinute < this.currentMinute) return null;
      if (this.handoffAvailableAtMinute !== undefined && absMinute >= this.handoffAvailableAtMinute) this.handoffAvailableAtMinute = undefined;
    }
    this.currentMinute = absMinute;
    if (!this.occupied) return null;
    if (this.active === null) { this.tryStartNext(absMinute); return null; }
    if (absMinute < this.active.completesAtMinute) return null;
    const active = this.active;
    let result;
    try {
      const completedMinute = active.completesAtMinute;
      result = new CheckoutOrder(this.economy).execute({ orderId: active.orderId }, { dayIndex: Math.floor(completedMinute / 1440), minuteOfDay: completedMinute % 1440 });
    } catch { return null; }
    const completedAtMinute = active.completesAtMinute;
    this.active = null;
    this.completedCount += 1;
    this.simulation.releaseServedCustomer(active.customerId);
    this.firstSale = this.firstSale || !this.economy.getLedgerEntries().slice(0, -1).some((e) => e.type === "sale");
    this.lastResult = Object.freeze({ orderId: active.orderId, customerId: active.customerId, paymentMethod: active.paymentMethod,
      revenueCents: result.revenueCents, completedAtMinute, firstSale: this.firstSale });
    if (this.releaseAfterCurrent) {
      this.releaseAfterCurrent = false;
      this.occupied = false;
      this.occupiedBy = null;
      // A subsequent actor can claim the till from the next actual game minute, including after a same-minute save.
      if (this.currentMinute === completedAtMinute) this.handoffAvailableAtMinute = completedAtMinute + 1;
    } else {
      this.tryStartNext(completedAtMinute);
    }
    return this.lastResult;
  }
  /**
   * 玩家离开岗位：若正在服务则明确取消当前订单并释放预留、顾客离店；不产生收入。
   * 排队中其余顾客保持原队列/订单，待下一次到岗从新队首开始。
   */
  public leaveStation(operatorId = "player"): boolean {
    if (!this.occupied || this.occupiedBy !== operatorId) return false;
    this.occupied = false;
    this.occupiedBy = null;
    this.releaseAfterCurrent = false;
    const active = this.active;
    if (active !== null) {
      new CancelSaleOrder(this.economy).execute({ orderId: active.orderId });
      this.simulation.interruptQueuedCustomer(active.customerId);
      this.active = null;
    }
    return true;
  }

  /** 纯数据快照：在途服务、在岗者、计数与上一结果；无计时器/回调/暂停令牌。 */
  public exportSnapshot(): CheckoutServiceSnapshot {
    return {
      schemaVersion: CHECKOUT_SNAPSHOT_SCHEMA_VERSION,
      occupied: this.occupied,
      occupiedBy: this.occupiedBy,
      active: this.getActive(),
      ...(this.releaseAfterCurrent ? { releaseAfterCurrent: true as const } : {}),
      ...(this.handoffAvailableAtMinute !== undefined ? { handoffAvailableAtMinute: this.handoffAvailableAtMinute } : {}),
      completedCount: this.completedCount,
      lastResult: this.lastResult === null ? null : { ...this.lastResult },
      firstSale: this.firstSale,
      currentMinute: this.currentMinute,
    };
  }

  /**
   * 严格校验后整体替换收银状态（任何检查失败都不改当前状态）。
   * 恢复后 `advanceTo` 仍按原 completesAtMinute 恰好结算一次；`leaveStation` 仍走同一取消策略。
   * 校验范围：自身字段/状态机、在途订单与队列顾客/队首一致、支付方式可由当前设备与规则重新得出、
   * 订单行与 active.lines/totalCents 一致、上笔结果显示的订单/时间/金额与经营账本一致。
   */
  public restoreSnapshot(raw: unknown): void {
    if (!isPlainRecord(raw)) failCheckoutSnapshot("root must be an object.");
    if (raw.schemaVersion !== CHECKOUT_SNAPSHOT_SCHEMA_VERSION) failCheckoutSnapshot(`schemaVersion must be ${CHECKOUT_SNAPSHOT_SCHEMA_VERSION}.`);
    const hasDrain = Object.prototype.hasOwnProperty.call(raw, "releaseAfterCurrent");
    const hasHandoff = Object.prototype.hasOwnProperty.call(raw, "handoffAvailableAtMinute");
    if ((!this.enableSafeRelease && (hasDrain || hasHandoff)) || (hasDrain && hasHandoff)) failCheckoutSnapshot("safe release fields require the enabled mode and are mutually exclusive.");
    requireExactKeys(raw, [...CHECKOUT_SNAPSHOT_ROOT_KEYS,
      ...(hasDrain ? ["releaseAfterCurrent"] : []), ...(hasHandoff ? ["handoffAvailableAtMinute"] : [])], "root");
    if (typeof raw.occupied !== "boolean") failCheckoutSnapshot("occupied must be a boolean.");
    if (raw.occupiedBy !== null && (typeof raw.occupiedBy !== "string" || raw.occupiedBy.trim() === "")) {
      failCheckoutSnapshot("occupiedBy must be null or a non-empty string.");
    }
    const occupied = raw.occupied;
    const occupiedBy = raw.occupiedBy as string | null;
    if (occupied ? occupiedBy === null : occupiedBy !== null) failCheckoutSnapshot("occupied and occupiedBy disagree.");
    if (!Number.isSafeInteger(raw.completedCount) || (raw.completedCount as number) < 0) failCheckoutSnapshot("completedCount must be a non-negative safe integer.");
    if (typeof raw.firstSale !== "boolean") failCheckoutSnapshot("firstSale must be a boolean.");
    if (!Number.isSafeInteger(raw.currentMinute) || (raw.currentMinute as number) < 0) failCheckoutSnapshot("currentMinute must be a non-negative safe integer.");
    const completedCount = raw.completedCount as number;
    const firstSale = raw.firstSale;
    const currentMinute = raw.currentMinute as number;
    const active = readSnapshotActive(raw.active, this.rules, this.resolveOperatorSpeedBps !== undefined, occupiedBy);
    const lastResult = readSnapshotResult(raw.lastResult);
    if (hasDrain && (raw.releaseAfterCurrent !== true || !occupied || active === null)) {
      failCheckoutSnapshot("releaseAfterCurrent must be true for an occupied station with active service.");
    }
    if (hasHandoff && (!Number.isSafeInteger(raw.handoffAvailableAtMinute) || raw.handoffAvailableAtMinute !== currentMinute + 1
      || occupied || active !== null || lastResult === null || lastResult.completedAtMinute !== currentMinute)) {
      failCheckoutSnapshot("handoffAvailableAtMinute must be next minute after a real same-minute completed service, at an unoccupied station.");
    }

    if (active !== null) {
      if (!occupied) failCheckoutSnapshot("an active service requires an occupied station.");
      if (active.startedAtMinute > currentMinute || currentMinute >= active.completesAtMinute) {
        failCheckoutSnapshot("active timing requires startedAtMinute <= currentMinute < completesAtMinute (an overdue active is invalid).");
      }
      const customer = this.simulation.getActiveCustomers().find((candidate) => candidate.id === active.customerId);
      if (customer === undefined || customer.status !== "queued" || customer.orderId !== active.orderId || customer.shopId !== this.shopId) {
        failCheckoutSnapshot("active customer must be the same queued customer that owns active.orderId.");
      }
      const order = this.economy.getOrder(active.orderId);
      if (order === null || order.status !== "serving" || order.shopId !== this.shopId || order.customerId !== active.customerId) {
        failCheckoutSnapshot("active.orderId must reference a serving order for the active customer.");
      }
      if (order.lines.length !== active.lines.length) failCheckoutSnapshot("active.lines must exactly match the serving order lines.");
      for (let index = 0; index < order.lines.length; index += 1) {
        const orderLine = order.lines[index]!;
        const activeLine = active.lines[index]!;
        if (orderLine.itemId !== activeLine.itemId || orderLine.quantity !== activeLine.quantity || orderLine.unitPriceCents !== activeLine.unitPriceCents) {
          failCheckoutSnapshot(`active.lines[${index}] does not match the serving order line.`);
        }
      }
      const orderTotal = order.lines.reduce((sum, line) => sum + line.quantity * line.unitPriceCents, 0);
      if (orderTotal !== active.totalCents) failCheckoutSnapshot("active.totalCents must match the serving order total.");
      const head = this.simulation.getCheckoutQueue().getServiceableHead();
      if (head === null || head.customerId !== active.customerId) failCheckoutSnapshot("active customer must be the arrived head of the checkout queue.");
      const expectedPayment = this.choosePaymentFor(customer.id, customer.archetypeId);
      if (expectedPayment === null || expectedPayment !== active.paymentMethod) {
        failCheckoutSnapshot("active.paymentMethod cannot be produced from the active customer's archetype and current scan equipment.");
      }
    } else if (!occupied) {
      // An unoccupied station cannot serve anyone; non-null active was already rejected above.
    }

    if (completedCount === 0) {
      if (lastResult !== null) failCheckoutSnapshot("lastResult must be null when completedCount is 0.");
      if (firstSale) failCheckoutSnapshot("firstSale must be false while completedCount is 0.");
    } else {
      if (lastResult === null) failCheckoutSnapshot("lastResult is required when completedCount is greater than 0.");
      if (lastResult.firstSale !== firstSale) failCheckoutSnapshot("lastResult.firstSale must equal firstSale.");
    }
    if (lastResult !== null) {
      if (lastResult.completedAtMinute > currentMinute) failCheckoutSnapshot("lastResult.completedAtMinute cannot be later than currentMinute.");
      const order = this.economy.getOrder(lastResult.orderId);
      if (order === null || order.status !== "completed") failCheckoutSnapshot("lastResult.orderId must reference a completed order.");
      if (order.shopId !== this.shopId || order.customerId !== lastResult.customerId) failCheckoutSnapshot("lastResult order/customer does not match the completed order.");
      const orderTotal = order.lines.reduce((sum, line) => sum + line.quantity * line.unitPriceCents, 0);
      if (orderTotal !== lastResult.revenueCents) failCheckoutSnapshot("lastResult.revenueCents must match the completed order total.");
      const ledgerEntry = this.economy.getLedgerEntries().find((entry) => entry.transactionId === `sale:${lastResult.orderId}`);
      if (ledgerEntry === undefined || ledgerEntry.type !== "sale" || ledgerEntry.revenueCents !== lastResult.revenueCents) {
        failCheckoutSnapshot("lastResult.orderId has no matching sale ledger entry.");
      }
      const completedAtAbsMinute = ledgerEntry.gameTime.dayIndex * 1440 + ledgerEntry.gameTime.minuteOfDay;
      if (completedAtAbsMinute !== lastResult.completedAtMinute) failCheckoutSnapshot("lastResult.completedAtMinute must match the sale ledger game time.");
    }

    // All checks passed: adopt atomically.
    this.occupied = occupied;
    this.occupiedBy = occupiedBy;
    this.active = active;
    this.releaseAfterCurrent = hasDrain;
    this.handoffAvailableAtMinute = hasHandoff ? raw.handoffAvailableAtMinute as number : undefined;
    this.completedCount = completedCount;
    this.lastResult = lastResult;
    this.firstSale = firstSale;
    this.currentMinute = currentMinute;
  }
}

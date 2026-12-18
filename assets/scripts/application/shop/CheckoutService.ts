import type { GameConfigRegistry } from "../../domain/config/ConfigRegistry";
import type { ShopEconomy } from "../../domain/shop/ShopEconomy";
import { DEFAULT_CHECKOUT_RULES, type CheckoutRulesConfig } from "../../domain/shop/CheckoutRules";
import type { CustomerOperatingStatistics, StoreCustomerRecord, CustomerStoreSimulation } from "../../domain/customer/CustomerStoreSimulation";
import { BeginServingOrder } from "../economy/BeginServingOrder";
import { CancelSaleOrder } from "../economy/CancelSaleOrder";
import { CheckoutOrder } from "../economy/CheckoutOrder";

export type CustomerPaymentMethod = "cash" | "scan";
export type CheckoutRules = CheckoutRulesConfig;
export interface ActiveCheckoutService {
  readonly customerId: string;
  readonly orderId: string;
  readonly paymentMethod: CustomerPaymentMethod;
  readonly startedAtMinute: number;
  readonly completesAtMinute: number;
  readonly totalCents: number;
  readonly lines: readonly { readonly itemId: string; readonly quantity: number; readonly unitPriceCents: number }[];
}
export interface CheckoutServiceResult {
  readonly orderId: string; readonly customerId: string; readonly paymentMethod: CustomerPaymentMethod;
  readonly revenueCents: number; readonly completedAtMinute: number; readonly firstSale: boolean;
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

/**
 * TASK-007C 单一收银服务引擎：顾客与未来员工共用同一套 `enterStation/tick/leaveStation`。
 * 只服务已到达队首，UI/员工不得绕过；服务按统一游戏分钟计时，只有显式离开岗位才中断并取消订单。
 */
export class CheckoutService {
  private occupied = false;
  private occupiedBy: string | null = null;
  private active: ActiveCheckoutService | null = null;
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
  ) {
    if (!Number.isSafeInteger(rules.cashServiceMinutes) || rules.cashServiceMinutes <= 0
      || !Number.isSafeInteger(rules.scanServiceMinutes) || rules.scanServiceMinutes <= 0
      || rules.scanEquipmentId.trim() === "") throw new Error("CHECKOUT_RULES_INVALID");
  }
  private hasScanEquipment(): boolean {
    // TASK-008B 前店铺初始设备仅基础收银；未解锁扫码设备时一律现金。由经济状态只读判断。
    const unlocked = (this.economy as unknown as { getUnlockedEquipmentIds?: () => readonly string[] }).getUnlockedEquipmentIds;
    return typeof unlocked === "function" && unlocked.call(this.economy).includes(this.rules.scanEquipmentId);
  }
  private get shopId(): string { return this.economy.shopId; }
  private get scanAvailable(): boolean { return this.isScanUnlocked(); }

  public isOccupied(): boolean { return this.occupied; }
  public getOperatorId(): string | null { return this.occupiedBy; }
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
  private preferenceFor(customer: StoreCustomerRecord): CustomerPaymentMethod {
    const bps = this.simulation.getRegistry().getArchetype(customer.archetypeId)?.scanPaymentPreferenceBps ?? 0;
    const ordinal = Number(customer.id.slice(9));
    return (ordinal * 2654435761) % 10000 < bps ? "scan" : "cash";
  }
  private choosePayment(customer: StoreCustomerRecord): CustomerPaymentMethod | null {
    const preferred = this.preferenceFor(customer);
    if (preferred === "cash") return "cash";
    if (this.scanAvailable) return "scan";
    return this.rules.allowScanFallbackToCash ? "cash" : null;
  }
  /** 玩家到达收银岗位；可反复调用保持原服务。 */
  public enterStation(atMinute: number, operatorId = "player"): boolean {
    if (!Number.isSafeInteger(atMinute) || atMinute < 0) return false;
    this.currentMinute = atMinute;
    if (this.occupied) return this.occupiedBy === operatorId;
    this.occupied = true;
    this.occupiedBy = operatorId;
    this.tryStartNext(atMinute);
    return true;
  }
  /** 唯一合法启动入口：仅实际到达队首且拥有真实 reserved 订单。 */
  private tryStartNext(atMinute: number): void {
    if (!this.occupied || this.active !== null) return;
    const head = this.simulation.getCheckoutQueue().getServiceableHead();
    if (head === null) return;
    const customer = this.simulation.getActiveCustomers().find((c) => c.id === head.customerId);
    if (customer === undefined || customer.status !== "queued" || customer.orderId === null) return;
    const order = this.economy.getOrder(customer.orderId);
    if (order === null || order.status !== "reserved" || order.shopId !== this.shopId || order.customerId !== customer.id) return;
    const paymentMethod = this.choosePayment(customer);
    if (paymentMethod === null) return;
    try {
      new BeginServingOrder(this.economy).execute({ orderId: order.orderId });
    } catch { return; }
    const duration = paymentMethod === "cash" ? this.rules.cashServiceMinutes : this.rules.scanServiceMinutes;
    this.active = Object.freeze({
      customerId: customer.id, orderId: order.orderId, paymentMethod, startedAtMinute: atMinute, completesAtMinute: atMinute + duration,
      totalCents: order.lines.reduce((sum, line) => sum + line.quantity * line.unitPriceCents, 0),
      lines: Object.freeze(order.lines.map((line) => Object.freeze({ itemId: line.itemId, quantity: line.quantity, unitPriceCents: line.unitPriceCents }))),
    });
  }
  /** 统一游戏分钟驱动：计时到点自动调用现有 CheckoutOrder 一次并结算；连续接待下一位。 */
  public advanceTo(absMinute: number): CheckoutServiceResult | null {
    if (!Number.isSafeInteger(absMinute) || absMinute < 0) return null;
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
    this.tryStartNext(completedAtMinute);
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
    const active = this.active;
    if (active !== null) {
      new CancelSaleOrder(this.economy).execute({ orderId: active.orderId });
      this.simulation.interruptQueuedCustomer(active.customerId);
      this.active = null;
    }
    return true;
  }
}

import type { ShopEconomy } from "../../domain/shop/ShopEconomy";
import type { GameConfigRegistry } from "../../domain/config/ConfigRegistry";
import type { EmployeeDefinition, EmployeeTask } from "../../domain/employee/Employee";
import type { CustomerStoreSimulation } from "../../domain/customer/CustomerStoreSimulation";
import { planAutomaticRestock } from "../shop/AutomaticRestockPlanner";
import { ExecuteAutomaticRestock, type AutomaticRestockResult } from "../shop/ExecuteAutomaticRestock";
import type { CheckoutService } from "../shop/CheckoutService";
import type { CustomerConsultationService } from "../customer/CustomerConsultationService";

export interface EmployeeSnapshot {
  readonly schemaVersion: 1; readonly employeeId: string; readonly task: EmployeeTask;
  readonly onDuty: boolean; readonly lastProcessedMinute: number; readonly lastRestockMinute: number | null;
}
const TASKS: readonly EmployeeTask[] = ["idle", "cashier", "restock", "consultation"];

/**
 * TASK-008 初始员工自动经营：与玩家共用同一 CheckoutService；不创建第二套销售/预留函数。
 * 任务由玩家选择；收银在岗自动值守，补货复用门店自动计划并默认保持玩家售价。
 * 所有推进只看统一游戏分钟；暂停/后台期间由调用方停止 advanceTo 即自然冻结。
 */
export class EmployeeAutomation {
  private task: EmployeeTask;
  private onDuty: boolean;
  private lastMinute: number;
  private lastRestockMinute: number | null = null;
  private lastRestock: AutomaticRestockResult | null = null;
  private sequence = 0;
  public constructor(private readonly economy: ShopEconomy, private readonly config: GameConfigRegistry,
    _simulation: CustomerStoreSimulation, private readonly checkout: CheckoutService,
    public readonly definition: EmployeeDefinition, startMinute: number,
    private readonly consultations: CustomerConsultationService | null = null) {
    if (!Number.isSafeInteger(startMinute) || startMinute < 0) throw new Error("EMPLOYEE_INVALID_START_MINUTE");
    this.task = definition.defaultTask; this.lastMinute = startMinute; this.onDuty = this.isWorkMinute(startMinute);
  }
  private isWorkMinute(absMinute: number): boolean {
    const m = absMinute % 1440;
    return m >= this.definition.workStartMinuteOfDay && m < this.definition.workEndMinuteOfDay;
  }
  public getTask(): EmployeeTask { return this.task; }
  public isOnDuty(): boolean { return this.onDuty; }
  public getLastProcessedMinute(): number { return this.lastMinute; }
  public getLastRestockResult(): AutomaticRestockResult | null { return this.lastRestock; }
  public getPresentationState(): { readonly task: EmployeeTask; readonly onDuty: boolean; readonly stationedAtCheckout: boolean } {
    return { task: this.task, onDuty: this.onDuty, stationedAtCheckout: this.checkout.getOperatorId() === this.definition.id };
  }
  /** 玩家选择当前工作任务；收银/待命/补货/咨询。离岗或换岗同一分钟即执行相应停止/取消策略。 */
  public assignTask(task: EmployeeTask): boolean {
    if (!TASKS.includes(task)) return false;
    this.task = task;
    this.applyCurrentTask();
    return true;
  }
  private applyCurrentTask(): void {
    const shouldCashier = this.onDuty && this.task === "cashier";
    if (shouldCashier) this.checkout.enterStation(this.lastMinute, this.definition.id);
    else if (this.checkout.getOperatorId() === this.definition.id) this.checkout.leaveStation(this.definition.id);
  }
  public advanceTo(absMinute: number): AutomaticRestockResult | null {
    if (!Number.isSafeInteger(absMinute) || absMinute < this.lastMinute) throw new Error("EMPLOYEE_INVALID_TIME_ADVANCE");
    while (this.lastMinute < absMinute) {
      this.lastMinute += 1;
      this.onDuty = this.isWorkMinute(this.lastMinute);
      this.applyCurrentTask();
      if (this.onDuty && this.task === "restock" && this.lastMinute % this.definition.restockIntervalMinutes === 0) {
        this.runRestock(this.lastMinute);
      }
      if (this.onDuty && this.task === "consultation") this.consultations?.answerOldest(this.definition.id, this.lastMinute);
    }
    this.applyCurrentTask();
    return this.lastRestock;
  }
  private runRestock(absMinute: number): void {
    // 默认保持售价，不覆盖玩家手动定价；仅当该员工配置明确为reference时才使用参考价。
    const plan = planAutomaticRestock(this.economy, this.config, this.economy.shopId, this.definition.restockPricingMode);
    if (plan.totalQuantity <= 0) { this.lastRestock = null; return; }
    this.sequence += 1;
    const result = new ExecuteAutomaticRestock(this.economy, this.config).execute(plan, `employee_${this.definition.id}_${this.sequence}`);
    this.lastRestock = result; this.lastRestockMinute = absMinute;
  }
  public exportSnapshot(): EmployeeSnapshot {
    return { schemaVersion: 1, employeeId: this.definition.id, task: this.task, onDuty: this.onDuty,
      lastProcessedMinute: this.lastMinute, lastRestockMinute: this.lastRestockMinute };
  }
  public restoreSnapshot(raw: unknown): void {
    const fail = (d: string): never => { throw new Error(`INVALID_EMPLOYEE_SNAPSHOT:${d}`); };
    if (typeof raw !== "object" || raw === null || Array.isArray(raw)) fail("root");
    const s = raw as Record<string, unknown>;
    if (s.schemaVersion !== 1 || s.employeeId !== this.definition.id || !TASKS.includes(s.task as EmployeeTask)
      || typeof s.onDuty !== "boolean" || !Number.isSafeInteger(s.lastProcessedMinute) || (s.lastProcessedMinute as number) < 0) fail("fields");
    const minute = s.lastProcessedMinute as number;
    if (s.onDuty !== this.isWorkMinute(minute)) fail("dutyShift");
    if (s.lastRestockMinute !== null && (!Number.isSafeInteger(s.lastRestockMinute) || (s.lastRestockMinute as number) < 0 || (s.lastRestockMinute as number) > minute)) fail("restockTime");
    const task = s.task as EmployeeTask; this.task = task; this.onDuty = s.onDuty as boolean; this.lastMinute = minute;
    this.lastRestockMinute = s.lastRestockMinute as number | null;
    this.checkout.leaveStation(this.definition.id);
    this.applyCurrentTask();
  }
}

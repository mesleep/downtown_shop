import type { EmploymentService } from "../employee/EmploymentService";
import type { ShopEconomy } from "../../domain/shop/ShopEconomy";
import type { GameTime } from "../../domain/time/GameTime";
import type { FinanceRulesConfig } from "../../domain/shop/FinanceRules";
import { PayOperatingExpense } from "../economy/PayOperatingExpense";

export type OperatingBillKind = "wage" | "rent";
export type OperatingBillStatus = "pending" | "paid" | "overdue";
export interface OperatingBill {
  readonly billId: string; readonly kind: OperatingBillKind; readonly amountCents: number;
  readonly dueAtMinute: number; readonly graceUntilMinute: number; readonly status: OperatingBillStatus;
  readonly paidAtMinute: number | null;
}
export interface OperatingFinanceSnapshot {
  readonly schemaVersion: 1; readonly lastProcessedMinute: number; readonly bills: readonly OperatingBill[];
}
export interface OperatingFinanceTotals {
  readonly wagesPaidCents: number; readonly rentPaidCents: number; readonly totalPaidCents: number;
  readonly unpaidCents: number; readonly overdueCents: number; readonly pendingBills: number;
}
function timeOf(absMinute: number): GameTime { return { dayIndex: Math.floor(absMinute / 1440), minuteOfDay: absMinute % 1440 }; }

/**
 * TASK-008A 应付账单：按日配置工资/房租，到期自动尝试经统一费用事务支付，
 * 余额不足保留为待付并可享宽限期；宽限后标逾期但不删除、不强制破产，后续回款可补缴。
 * 同一账单 ID 与费用事务双层幂等，重复推进/恢复不会重复扣款。
 */
export class OperatingFinance {
  private lastMinute: number;
  private bills: OperatingBill[] = [];
  private lastError: string | null = null;
  public constructor(private readonly economy: ShopEconomy, private readonly rules: FinanceRulesConfig, startMinute: number, private readonly employment?:EmploymentService) {
    if (!Number.isSafeInteger(startMinute) || startMinute < 0) throw new Error("FINANCE_INVALID_START");
    if (!Number.isSafeInteger(rules.employeeDailyWageCents) || rules.employeeDailyWageCents <= 0
      || !Number.isSafeInteger(rules.dailyRentCents) || rules.dailyRentCents <= 0
      || !Number.isSafeInteger(rules.graceMinutes) || rules.graceMinutes < 0
      || !Number.isSafeInteger(rules.firstBillDayIndex) || rules.firstBillDayIndex < 0) throw new Error("FINANCE_INVALID_RULES");
    this.lastMinute = startMinute;
  }
  public getBills(): readonly OperatingBill[] { return [...this.bills,...(this.employment?.getBills()??[])].map((b) => Object.freeze({ ...b })); }
  public getLastError(): string | null { return this.lastError; }
  public getLastProcessedMinute(): number { return this.lastMinute; }
  public getTotals(): OperatingFinanceTotals {
    let wages = 0, rent = 0, unpaid = 0, overdue = 0, pendingBills = 0;
    for (const b of this.getBills()) {
      if (b.status === "paid") { if (b.kind === "wage") wages += b.amountCents; else rent += b.amountCents; }
      else { unpaid += b.amountCents; pendingBills += 1; if (b.status === "overdue") overdue += b.amountCents; }
    }
    return { wagesPaidCents: wages, rentPaidCents: rent, totalPaidCents: wages + rent, unpaidCents: unpaid, overdueCents: overdue, pendingBills };
  }
  private ensureBill(kind: OperatingBillKind, dayIndex: number): void {
    const billId = kind === "wage" ? `wage_employee_young_clerk_day_${String(dayIndex).padStart(4, "0")}` : `rent_shop_main_day_${String(dayIndex).padStart(4, "0")}`;
    if (this.bills.some((b) => b.billId === billId)) return;
    const dueAtMinute = dayIndex * 1440 + (kind === "wage" ? this.rules.wageDueMinuteOfDay : this.rules.rentDueMinuteOfDay);
    this.bills.push(Object.freeze({ billId, kind, amountCents: kind === "wage" ? this.rules.employeeDailyWageCents : this.rules.dailyRentCents,
      dueAtMinute, graceUntilMinute: dueAtMinute + this.rules.graceMinutes, status: "pending", paidAtMinute: null }));
  }
  private ensureDueBills(throughMinute: number): void {
    const throughDay = Math.floor(throughMinute / 1440);
    for (let day = this.rules.firstBillDayIndex; day <= throughDay; day += 1) {
      this.ensureBill("rent", day); if(!this.employment)this.ensureBill("wage", day);
    }
  }
  /** 玩家或自动流程明确付清某账单；金额只取账单本身，不能改金额。 */
  public payBill(billId: string, absMinute: number): boolean {
    if (!Number.isSafeInteger(absMinute) || absMinute < 0) return false;
    const bill = this.bills.find((b) => b.billId === billId);
    if (bill === undefined) return this.employment?.payArrears(billId)??false;
    if (bill.status === "paid") return true;
    try {
      new PayOperatingExpense(this.economy).execute({ expenseId: bill.billId, shopId: this.economy.shopId, category: bill.kind, amountCents: bill.amountCents }, timeOf(absMinute));
      this.bills = this.bills.map((b) => b.billId === billId ? Object.freeze({ ...b, status: "paid", paidAtMinute: absMinute }) : b);
      this.lastError = null; return true;
    } catch (error: unknown) { this.lastError = error instanceof Error ? error.message : String(error); return false; }
  }
  public advanceTo(absMinute: number): void {
    if (!Number.isSafeInteger(absMinute) || absMinute < this.lastMinute) throw new Error("FINANCE_INVALID_ADVANCE");
    for (let m = this.lastMinute + 1; m <= absMinute; m += 1) {
      this.ensureDueBills(m);
      this.employment?.advanceTo(m);
      for (const bill of this.bills) {
        if (bill.status === "paid" || m < bill.dueAtMinute) continue;
        if (bill.status === "pending") this.payBill(bill.billId, m);
        const latest = this.bills.find((b) => b.billId === bill.billId)!;
        if (latest.status === "pending" && m > latest.graceUntilMinute) this.bills = this.bills.map((b) => b.billId === bill.billId ? Object.freeze({ ...b, status: "overdue" }) : b);
      }
    }
    if (absMinute > this.lastMinute) this.lastMinute = absMinute;
  }
  public exportSnapshot(): OperatingFinanceSnapshot { return { schemaVersion: 1, lastProcessedMinute: this.lastMinute, bills: this.bills.map((b) => ({ ...b })) }; }
  public restoreSnapshot(raw: unknown): void {
    const fail = (d: string): never => { throw new Error(`INVALID_FINANCE_SNAPSHOT:${d}`); };
    if (typeof raw !== "object" || raw === null || Array.isArray(raw)) fail("root");
    const s = raw as Record<string, unknown>;
    if (s.schemaVersion !== 1 || !Number.isSafeInteger(s.lastProcessedMinute) || (s.lastProcessedMinute as number) < 0 || !Array.isArray(s.bills)) fail("header");
    const ids = new Set<string>(); const bills: OperatingBill[] = [];
    for (const value of s.bills as unknown[]) {
      if (typeof value !== "object" || value === null || Array.isArray(value)) fail("bill");
      const b = value as Record<string, unknown>;
      if ((this.employment&&b.kind==="wage") || typeof b.billId !== "string" || ids.has(b.billId) || (b.kind !== "wage" && b.kind !== "rent") || !Number.isSafeInteger(b.amountCents) || (b.amountCents as number) <= 0
        || !Number.isSafeInteger(b.dueAtMinute) || !Number.isSafeInteger(b.graceUntilMinute) || (b.graceUntilMinute as number) < (b.dueAtMinute as number)
        || (b.status !== "pending" && b.status !== "paid" && b.status !== "overdue")) fail("billFields");
      if (b.status === "paid" ? !Number.isSafeInteger(b.paidAtMinute) : b.paidAtMinute !== null) fail("paidAt");
      const billId = b.billId as string;
      ids.add(billId); bills.push(Object.freeze({ billId, kind: b.kind as OperatingBillKind, amountCents: b.amountCents as number, dueAtMinute: b.dueAtMinute as number, graceUntilMinute: b.graceUntilMinute as number, status: b.status as OperatingBillStatus, paidAtMinute: b.paidAtMinute as number | null }));
    }
    this.lastMinute = s.lastProcessedMinute as number; this.bills = bills; this.lastError = null;
  }
}

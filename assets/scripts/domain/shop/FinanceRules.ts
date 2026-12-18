/** TASK-008A 温和的初期经营费用 TUNING；不是最终平衡值，也非现实工资/租金。 */
export interface FinanceRulesConfig {
  readonly schemaVersion: 1;
  readonly employeeDailyWageCents: number;
  readonly dailyRentCents: number;
  readonly wageDueMinuteOfDay: number;
  readonly rentDueMinuteOfDay: number;
  readonly graceMinutes: number;
  readonly firstBillDayIndex: number;
}
export const DEFAULT_FINANCE_RULES: FinanceRulesConfig = Object.freeze({
  schemaVersion: 1, employeeDailyWageCents: 6000, dailyRentCents: 12000,
  wageDueMinuteOfDay: 1140, rentDueMinuteOfDay: 600, graceMinutes: 180, firstBillDayIndex: 1,
});

export type EmployeeTask = "idle" | "cashier" | "restock" | "consultation" | "cook";
export interface EmployeeDefinition {
  readonly id: string; readonly displayName: string; readonly profileNote: string; readonly appearanceKey: string;
  readonly workStartMinuteOfDay: number; readonly workEndMinuteOfDay: number;
  readonly defaultTask: EmployeeTask; readonly restockIntervalMinutes: number;
  readonly restockPricingMode: "keep" | "reference";
}
export interface EmployeesConfig { readonly schemaVersion: 1; readonly employees: readonly EmployeeDefinition[]; }
const TASKS: readonly EmployeeTask[] = ["idle", "cashier", "restock", "consultation"];
export function validateEmployeeDefinition(value: EmployeeDefinition): void {
  if (value.id.trim() === "" || value.displayName.trim() === "" || !/^employee_[a-z0-9_]+$/.test(value.id)) throw new Error("INVALID_EMPLOYEE_DEFINITION");
  if (!Number.isSafeInteger(value.workStartMinuteOfDay) || !Number.isSafeInteger(value.workEndMinuteOfDay)
    || value.workStartMinuteOfDay < 0 || value.workEndMinuteOfDay > 1440 || value.workStartMinuteOfDay >= value.workEndMinuteOfDay) throw new Error("INVALID_EMPLOYEE_SHIFT");
  if (!TASKS.includes(value.defaultTask) || !Number.isSafeInteger(value.restockIntervalMinutes) || value.restockIntervalMinutes <= 0
    || (value.restockPricingMode !== "keep" && value.restockPricingMode !== "reference")) throw new Error("INVALID_EMPLOYEE_TASK_CONFIG");
}
export function parseEmployeesConfig(raw: unknown): EmployeesConfig {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) throw new Error("INVALID_EMPLOYEES_CONFIG");
  const data = raw as { schemaVersion?: unknown; employees?: unknown };
  if (data.schemaVersion !== 1 || !Array.isArray(data.employees)) throw new Error("INVALID_EMPLOYEES_CONFIG");
  const employees: EmployeeDefinition[] = []; const ids = new Set<string>();
  for (const entry of data.employees as unknown[]) {
    if (typeof entry !== "object" || entry === null || Array.isArray(entry)) throw new Error("INVALID_EMPLOYEE_DEFINITION");
    const e = entry as Record<string, unknown>;
    const record: EmployeeDefinition = {
      id: String(e.id), displayName: String(e.displayName), profileNote: String(e.profileNote), appearanceKey: String(e.appearanceKey),
      workStartMinuteOfDay: e.workStartMinuteOfDay as number, workEndMinuteOfDay: e.workEndMinuteOfDay as number,
      defaultTask: e.defaultTask as EmployeeTask, restockIntervalMinutes: e.restockIntervalMinutes as number,
      restockPricingMode: e.restockPricingMode as "keep" | "reference",
    };
    validateEmployeeDefinition(record);
    if (ids.has(record.id)) throw new Error("DUPLICATE_EMPLOYEE_ID");
    ids.add(record.id); employees.push(Object.freeze(record));
  }
  if (employees.length === 0) throw new Error("EMPLOYEES_EMPTY");
  return Object.freeze({ schemaVersion: 1, employees: Object.freeze(employees) });
}

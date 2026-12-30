import type { EmployeeDefinition } from "../../domain/employee/Employee";
import type { EmploymentCandidate } from "./EmploymentService";
/** Prototype content; stable identity and data only. No hardcoded economic/dispatch special cases. */
export function createStarterEmploymentCandidates(primary:EmployeeDefinition,expectedWageCents:number):readonly EmploymentCandidate[]{
  return [
    {definition:{...primary},expectedWageCents,skills:{idle:10000,cashier:10000,restock:10000,consultation:10000,cook:10000,service:10000}},
    {definition:{...primary,id:"employee_market_helper",displayName:"小林",profileNote:"擅长整理库存，想找一份稳定的工作",appearanceKey:"employee",defaultTask:"restock"},
      expectedWageCents:Math.max(1,Math.round(expectedWageCents*.95)),skills:{idle:10000,cashier:9000,restock:11500,consultation:10000,cook:9500,service:10500}},
  ];
}

import type { GameConfigRegistry } from "../../domain/config/ConfigRegistry";
export function createEmploymentCandidates(config:GameConfigRegistry):readonly EmploymentCandidate[]{
  const primary=config.getEmployees()[0];if(!primary)throw Error("EMPLOYEE_CANDIDATES_EMPTY");
  return createStarterEmploymentCandidates(primary,config.getFinanceRules().employeeDailyWageCents);
}

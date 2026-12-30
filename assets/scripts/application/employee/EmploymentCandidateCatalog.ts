import type { EmployeeDefinition } from "../../domain/employee/Employee";
import type { EmploymentCandidate } from "./EmploymentService";
/** Prototype content; stable identity and data only. No hardcoded economic/dispatch special cases. */
export function createStarterEmploymentCandidates(primary:EmployeeDefinition,expectedWageCents:number,includeEndurance=false):readonly EmploymentCandidate[]{
  return [
    {definition:{...primary},expectedWageCents,...(includeEndurance?{enduranceProfile:{employeeId:primary.id,profileRevision:"starter-endurance-v1",capacityUnits:10000,restRecoveryMultiplierBps:10000}}:{}),skills:{idle:10000,cashier:10000,restock:10000,consultation:10000,cook:10000,service:10000}},
    {definition:{...primary,id:"employee_market_helper",displayName:"小林",profileNote:"擅长整理库存，想找一份稳定的工作",appearanceKey:"employee",defaultTask:"restock"},
      expectedWageCents:Math.max(1,Math.round(expectedWageCents*.95)),...(includeEndurance?{enduranceProfile:{employeeId:"employee_market_helper",profileRevision:"starter-endurance-v1",capacityUnits:12000,restRecoveryMultiplierBps:9500}}:{}),skills:{idle:10000,cashier:9000,restock:11500,consultation:10000,cook:9500,service:10500}},
  ];
}

import type { GameConfigRegistry } from "../../domain/config/ConfigRegistry";
export function createEmploymentCandidates(config:GameConfigRegistry,includeEndurance=false):readonly EmploymentCandidate[]{
  const primary=config.getEmployees()[0];if(!primary)throw Error("EMPLOYEE_CANDIDATES_EMPTY");
  return createStarterEmploymentCandidates(primary,config.getFinanceRules().employeeDailyWageCents,includeEndurance);
}

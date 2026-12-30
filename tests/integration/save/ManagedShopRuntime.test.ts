import { describe,it,expect } from "vitest";
import { GameRuntime } from "../../../assets/scripts/bootstrap/GameRuntime";
import { PRODUCTION_GAME_CONFIG } from "../../fixtures/config/ProductionConfigFixture";
import { advanceSaveRuntimeBy,stockShopForSales,SAVE_UI_SEQUENCES,EMPTY_UI_SEQUENCES } from "../../fixtures/save/SaveRuntimeFixture";
const config=PRODUCTION_GAME_CONFIG;
const newRun=()=>GameRuntime.createNewFromConfig(config,undefined,undefined,undefined,"coarse80-v1","physical-v1","crowd-v1","management-v1");
const save=(uiSequences=EMPTY_UI_SEQUENCES)=>({savedAt:"2026-12-30T08:00:00.000Z",saveId:"management-test",uiSequences});
describe("production v10 management and shared environment",()=>{
 it("new exact v10, restores real workforce, remodel and salary; older v9 remains unchanged",()=>{
  const r=newRun(),emp=r.employment!,roster=r.employeeRoster!,env=r.storeEnvironment!;
  expect(emp.getContracts()).toHaveLength(1);
  const candidate=emp.getCandidates().find(c=>c.definition.id!==r.employeeAutomation.definition.id)!;
  expect(roster.hire(candidate,candidate.expectedWageCents)).toBe(true);
  expect(roster.getAutomations()).toHaveLength(2);
  expect(emp.scheduleWage(r.employeeAutomation.definition.id,1500)).toBe(true);
  expect(env.execute({kind:"wallpaper",id:"warm"}).ok).toBe(true);
  expect(env.execute({kind:"floor",id:"wood"}).ok).toBe(true);
  const before=r.exportSaveSnapshot(save());expect(before.schemaVersion).toBe(10);
  expect(GameRuntime.restoreFromSave(before,config).exportSaveSnapshot(save())).toEqual(before);
  const old=GameRuntime.createNewFromConfig(config,undefined,undefined,undefined,"coarse80-v1","physical-v1","crowd-v1");
  const oldSnapshot=old.exportSaveSnapshot(save());expect(oldSnapshot.schemaVersion).toBe(9);expect(GameRuntime.restoreFromSave(oldSnapshot,config).exportSaveSnapshot(save())).toEqual(oldSnapshot);
  for(const variant of [
   {...before,schemaVersion:9},
   {...before,employment:undefined},
   {...before,employeeRoster:{schemaVersion:1,additional:[]}},
   {...before,storeEnvironment:{...before.storeEnvironment,wallpaperId:"unknown"}}
  ])expect(()=>GameRuntime.restoreFromSave(JSON.parse(JSON.stringify(variant)),config)).toThrow();
 });
 it("real payroll, same ledger, real visits and deterministic save across wage due",()=>{
  const r=newRun(),emp=r.employment!,roster=r.employeeRoster!,env=r.storeEnvironment!;
  stockShopForSales(r,3,{warehouseEach:2});
  const candidate=emp.getCandidates().find(c=>c.definition.id!==r.employeeAutomation.definition.id)!;
  expect(roster.hire(candidate,candidate.expectedWageCents)).toBe(true);
  env.execute({kind:"wallpaper",id:"warm"});env.execute({kind:"floor",id:"wood"});
  advanceSaveRuntimeBy(r,1440+700);
  const s=r.exportSaveSnapshot(save(SAVE_UI_SEQUENCES));
  expect(s.employment?.bills.filter(b=>b.status==="paid").length).toBeGreaterThan(0);
  expect(s.finance.bills.every(b=>b.kind==="rent")).toBe(true);
  expect(r.customerSimulation.getCustomerExperience().samples).toBeGreaterThan(0);
  expect(GameRuntime.restoreFromSave(s,config).exportSaveSnapshot(save(SAVE_UI_SEQUENCES))).toEqual(s);
 });
});

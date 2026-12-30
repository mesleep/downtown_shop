import { expect, it } from "vitest";
import { GameRuntime } from "../../../assets/scripts/bootstrap/GameRuntime";
import { validateStories, restoreHistory } from "../../../assets/scripts/application/events/CharacterStory";
import { readFileSync } from "node:fs";
const sample: unknown = JSON.parse(readFileSync("assets/resources/events/character_stories.json","utf8"));
import { PRODUCTION_GAME_CONFIG } from "../../fixtures/config/ProductionConfigFixture";
import { advanceSaveRuntimeBy, SAVE_UI_SEQUENCES } from "../../fixtures/save/SaveRuntimeFixture";

const pack = validateStories(sample);
it.each([0,1])("runs choice %i with the business clock and survives saves", choice => {
  const game = GameRuntime.createNewFromConfig(PRODUCTION_GAME_CONFIG);
  const next = (r: GameRuntime, meeting: number) => r.worldEvents.nextConversation(pack,
    r.employeeAutomation.getHistory(), "scene_shop", "employee_young_clerk", true, meeting);
  expect(next(game,480)).toBeUndefined();
  advanceSaveRuntimeBy(game,5);
  const scene = next(game,480)!;
  const option = scene.options[choice]!;
  game.employeeAutomation.answer(scene,option);
  expect(() => game.employeeAutomation.answer(scene,option)).toThrow();
  const save = game.exportSaveSnapshot({ savedAt:"2026-12-29T12:00:00.000Z", saveId:"story-save-roundtrip-001", uiSequences:SAVE_UI_SEQUENCES });
  const resumed = GameRuntime.restoreFromSave(JSON.parse(JSON.stringify(save)),PRODUCTION_GAME_CONFIG);
  expect(resumed.employeeAutomation.getTrust()).toBe(option.trust);
  expect(Boolean(resumed.checkoutService.getOperatorId())).toBe(choice===1);
  advanceSaveRuntimeBy(resumed,29);
  expect(next(resumed,514)).toBeUndefined();
  advanceSaveRuntimeBy(resumed,1);
  expect(resumed.checkoutService.getOperatorId()).toBe("employee_young_clerk");
  expect(next(resumed,480)).toBeUndefined();
  const follow = next(resumed,515)!;
  expect(follow.after).toBe(scene.id+"."+option.id);
  resumed.employeeAutomation.answer(follow,follow.options[0]!);
  advanceSaveRuntimeBy(resumed,1440);
  expect(next(resumed,1955)).toBeUndefined();
});
it("rejects unsafe data and accepts a legacy history", () => {
  const first = pack.scenes[0]!;
  for(const patch of [{script:"x"},{text:"<b>"},{actor:"unknown"},{after:"missing.choice"},
    {options:[{...first.options[0],leave:999}]}]) {
    expect(()=>validateStories({version:1,scenes:[{...first,...patch}]})).toThrow();
  }
  expect(restoreHistory(undefined,480)).toEqual([]);
  expect(()=>restoreHistory([{scene:"a",reply:"b",at:481,leave:0,trust:1}],480)).toThrow();
});

import { EmploymentService } from "../../../assets/scripts/application/employee/EmploymentService";
import { createEmploymentCandidates } from "../../../assets/scripts/application/employee/EmploymentCandidateCatalog";
import { eligible,employmentConditionsMatch } from "../../../assets/scripts/application/events/CharacterStory";
it("actual multi-day wages trigger real low-pay/high-morale/retention conditions, not narrative trust",()=>{
  const cfg=PRODUCTION_GAME_CONFIG,actor="employee_young_clerk";
  const create=(wage:number)=>{
    const r=GameRuntime.createNewFromConfig(cfg),rules=cfg.getFinanceRules(),candidates=createEmploymentCandidates(cfg);
    const employment=new EmploymentService(r.economy,rules,candidates,480);
    expect(employment.hire(actor,wage,()=>true)).toBe(true);return {r,employment,rules};
  };
  const low=create(200),high=create(1600),warning=pack.scenes.find(s=>s.id==="wage_low_warning")!,positive=pack.scenes.find(s=>s.id==="wage_positive")!,departure=pack.scenes.find(s=>s.id==="wage_resignation_talk")!;
  const next=(x:ReturnType<typeof create>,scene:typeof warning,day:number)=>{const at=(day+1)*1440+480;x.r.worldEvents.advanceTo(at);return x.r.worldEvents.nextConversation({version:1,scenes:[scene]},[],"scene_shop",actor,true,at,x.employment.getEmployeeFacts(actor));};
  expect(employmentConditionsMatch(warning,low.employment.getEmployeeFacts(actor))).toBe(false);
  const d=(n:number)=>n*1440+low.rules.wageDueMinuteOfDay;
  low.employment.advanceTo(d(2));high.employment.advanceTo(d(3));
  expect(low.r.economy.getLedgerEntries().filter(x=>x.transactionId.startsWith("expense:wage_"))).toHaveLength(2);
  expect(high.r.economy.getLedgerEntries().filter(x=>x.transactionId.startsWith("expense:wage_"))).toHaveLength(3);
  expect(next(low,warning,2)?.id).toBe(warning.id);
  expect(next(high,positive,3)?.id).toBe(positive.id);
  expect(eligible({version:1,scenes:[positive]},[],480,"scene_shop",actor,true,480)).toBeUndefined();
  expect(employmentConditionsMatch(positive,{...high.employment.getEmployeeFacts(actor)!,employeeId:"employee_market_helper"})).toBe(false);
  low.employment.advanceTo(d(5));expect(next(low,departure,5)?.id).toBe(departure.id);
  const scene=next(high,positive,3)!;
  // Story responses modify narrative history only; actual payroll fact untouched.
  const facts=high.employment.getEmployeeFacts(actor),before=high.r.economy.exportSnapshot();
  high.r.employeeAutomation.answer(scene,scene.options[0]!);
  expect(high.r.employeeAutomation.getTrust()).toBe(2);
  expect(high.employment.getEmployeeFacts(actor)).toEqual(facts);expect(high.r.economy.exportSnapshot()).toEqual(before);
});
it("employment story conditions validate exact fields/ranges, null wages and mismatched IDs",()=>{
 const base=pack.scenes[0]!;
 const scene={...base,id:"pay_test",actor:"employee_market_helper",after:"",employmentConditions:[{field:"actualWageCents",op:"gte",value:1}]};
 const parsed=validateStories({version:1,scenes:[scene]});
 const facts={employeeId:"employee_market_helper",motivation:100,trust:100,lowWageDays:0,actualWageCents:null,contractWageCents:1000,expectedWageCents:1000,staminaBps:10000,status:"employed" as const};
 expect(eligible(parsed,[],485,"scene_shop",scene.actor,true,485,facts)).toBeUndefined();
 expect(eligible(parsed,[],485,"scene_shop",scene.actor,true,485,{...facts,actualWageCents:1})?.id).toBe(scene.id);
 for(const condition of [{field:"arbitrary",op:"eq",value:1},{field:"motivation",op:"gte",value:101},{field:"status",op:"gte",value:"employed"},{field:"wageTrust",op:"eq",value:0,code:"eval"}]){
  expect(()=>validateStories({version:1,scenes:[{...scene,employmentConditions:[condition]}]})).toThrow();
 }
});

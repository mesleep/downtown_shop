import {it,expect} from "vitest";
import {GameRuntime} from "../../../assets/scripts/bootstrap/GameRuntime";
import {PRODUCTION_GAME_CONFIG as cfg} from "../../fixtures/config/ProductionConfigFixture";
import {FLEXIBLE_BACKROOM_MODE} from "../../../assets/scripts/domain/layout/FlexibleBackroomProfile";
import {withFirstSaleConfig} from "../../../assets/scripts/domain/config/FlexibleBackroomConfig";
import {readProductionConfigRaw} from "../../fixtures/config/ProductionConfigFixture";
import {buildGameConfigRegistry} from "../../../assets/scripts/domain/config/ConfigValidator";
export const fresh=(cfg0=cfg,flex=true)=>GameRuntime.createNewFromConfig(cfg0,undefined,undefined,undefined,"coarse80-v1","physical-v1","crowd-v1","management-v1","prepared-food-v1","manual-work-v1","solo-start-v1","scheduled-work-v1","endurance-v1","equipment-growth-v1",undefined,undefined,"daily-operations-v1","employee-procurement-v1",flex?FLEXIBLE_BACKROOM_MODE:undefined);
function day(r:GameRuntime){
 const e=r.economy,t=r.session.getTime(),shopId=e.shopId;
 const lines=["item_bottled_water","item_spicy_snack","item_instant_noodle","item_potato_chips","item_biscuit","item_gel_pen","item_exercise_book","item_boxed_milk","item_eraser","item_chewing_gum"].map(itemId=>({itemId,quantity:3}));
 const cost=e.purchaseStock({shopId,purchaseId:"first-batch",supplierId:"supplier_market",lines},t);
 const id=r.getEmployeeAutomations()[0]!.definition.id;
 expect(r.employeeRoster!.setPolicy(id,["restock","cashier"])).toBe(true);
 for(let i=t.minuteOfDay+1;i<=540;i++){r.session.advanceGameMinutes(1);r.advanceOperatingTo(i);}
 const stocked=e.getTotalShelfQuantity();
 expect(r.employeeRoster!.setPolicy(id,["cashier","restock"])).toBe(true);
 const start=e.getWalletBalanceCents();
 expect(r.shopOperation.isClosed()).toBe(true);
 expect(r.reopenShop()).toBe(true);
 let peak=0,queue=0,queuedMinutes=0,first=0;
 for(let i=541;i<=1200;i++){
  r.session.advanceGameMinutes(1);r.advanceOperatingTo(i);
  const s=r.customerSimulation.getOperatingStatistics();
  peak=Math.max(peak,s.active);queue=Math.max(queue,s.waiting);if(s.waiting)queuedMinutes++;
  if(!first&&s.served)first=i;
 }
 const summary=e.getDailySummary(0);
 expect(summary.netCashChangeCents).toBe(e.getWalletBalanceCents()-12000);
 expect(summary.grossProfitCents).toBe(summary.salesRevenueCents-summary.costOfGoodsSoldCents);
 return {level:e.getShopLevel(),gross:summary.grossProfitCents,stocked,...r.customerSimulation.getOperatingStatistics(),peak,queue,queuedMinutes,first,start,stock:e.getTotalInventoryQuantity(),purchase:cost.totalCostCents,end:e.getWalletBalanceCents(),sales:e.getCompletedSales()};
}

it.each([2654435769,3001,8009])("first day %i",seed=>{
 const raw=readProductionConfigRaw(),collections=new Map(raw.collections);
 (collections.get("balance") as {balance:{initialRandomSeed:number}}).balance.initialRandomSeed=seed;
 const old=fresh(buildGameConfigRegistry(raw.manifest,collections));
 const baseline=day(old);
 console.log("048",seed,JSON.stringify(baseline));
 const live=fresh(withFirstSaleConfig(old.config));
 const after=day(live);
 console.log("049",seed,JSON.stringify(after));
 expect(after.level).toBe(1);
 expect(after.arrivals).toBeLessThan(baseline.arrivals);
 expect(after.queuedMinutes).toBeLessThan(baseline.queuedMinutes);
 expect(after.first).toBeLessThanOrEqual(620);
 expect(after.sales).toBeGreaterThan(0);
});

import {EMPTY_UI_SEQUENCES} from "../../fixtures/save/SaveRuntimeFixture";
it("keeps a one-shelf save distinct from the original three-shelf profile",()=>{
 const base=fresh(),r=fresh(withFirstSaleConfig(base.config));
 const args={savedAt:"2026-12-31T12:00:00.000Z",saveId:"first-sale-049",uiSequences:EMPTY_UI_SEQUENCES};
 expect(base.config.getPrimaryShop().shelfContainerIds).toHaveLength(3);
 expect(r.config.getPrimaryShop().shelfContainerIds).toHaveLength(1);
 expect(r.getEmployeeAutomations()).toHaveLength(1);
 const id=r.getEmployeeAutomations()[0]!.definition.id;
 expect(r.employeeRoster!.setPolicy(id,["restock","cashier"])).toBe(true);
 const snapshot=r.exportSaveSnapshot(args);
 expect(GameRuntime.restoreFromSave(snapshot,cfg).exportSaveSnapshot(args)).toEqual(snapshot);
 expect(GameRuntime.restoreFromSave(snapshot,base.config).employeeRoster!.getPolicy(id)?.orderedRoles).toEqual(["restock","cashier"]);
});

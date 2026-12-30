import {describe,it,expect} from "vitest";
import { GameRuntime } from "../../../assets/scripts/bootstrap/GameRuntime";
import { PRODUCTION_GAME_CONFIG } from "../../fixtures/config/ProductionConfigFixture";
import { advanceSaveRuntimeBy,advanceSaveRuntimeOneMinute,stockShopForSales,SAVE_UI_SEQUENCES } from "../../fixtures/save/SaveRuntimeFixture";
import { customerRouteAnchors, buildStoreDynamicRoute } from "../../../assets/scripts/application/layout/StoreLayoutRuntimeFactory";
import {CUSTOMER_CROWD_DIAMETER} from "../../../assets/scripts/domain/customer/CustomerCrowdMovement";
const config=PRODUCTION_GAME_CONFIG;
const fresh=()=>GameRuntime.createNewFromConfig(config,undefined,undefined,undefined,"coarse80-v1","physical-v1","crowd-v1");
const save={savedAt:"2026-12-30T08:00:00.000Z",saveId:"crowd-test",uiSequences:SAVE_UI_SEQUENCES};
describe("035A production crowd visits",()=>{
 it("directional actual route and cold/island catalog keep existing container IDs",()=>{
   const r=fresh(),def=r.storeLayout.getDefinition();
   expect(def.customerCrowdMode).toBe("crowd-v1");
   for(const v of def.modules.filter(m=>m.id.includes("_cold_")))expect(v.shelfEnforceCategories&&v.productCategories.join()==="category_drinks").toBe(true);
   expect(def.modules.filter(m=>m.id.includes("_island")&&m.footprint.cellsX===10&&m.footprint.cellsY===10)).toHaveLength(3);
   const route=buildStoreDynamicRoute(config,r.storeLayout,r.economy.shopId);
   expect(route.shelfAccessPoints).toHaveLength(3);
   for(const a of route.shelfAccessPoints){expect(a.ports?.length).toBeGreaterThan(0);for(const p of a.ports??[])expect(route.points.some(q=>q.id===p.pointId)).toBe(true);}
   expect(customerRouteAnchors(route).queueCapacity).toBe(3);
 });
 it("real customers move without overlapping, reserve real stock, depart and rate; exact version9 save",()=>{
   const r=fresh();stockShopForSales(r,5,{warehouseEach:1});
   let sawSelecting=false,maxActive=0;
   for(let i=0;i<240;i++){
     advanceSaveRuntimeOneMinute(r);
     const active=r.customerSimulation.getActiveCustomers();
     maxActive=Math.max(maxActive,active.length);
     if(active.some(c=>c.status==="selecting"))sawSelecting=true;
     const positions=active.map(c=>r.customerSimulation.getCustomerLocation(c.id)!);
     for(let z=0;z<positions.length;z++)for(let j=0;j<z;j++)expect(Math.hypot(positions[z]!.x-positions[j]!.x,positions[z]!.y-positions[j]!.y)).toBeGreaterThanOrEqual(CUSTOMER_CROWD_DIAMETER-1e-6);
     if(i===69||i===149){const before=r.exportSaveSnapshot(save),restored=GameRuntime.restoreFromSave(before,config);expect(restored.exportSaveSnapshot(save)).toEqual(before);}
   }
   expect(maxActive).toBeGreaterThan(1);expect(sawSelecting).toBe(true);
   expect(r.customerSimulation.getOperatingStatistics().served).toBeGreaterThan(0);
   const exp=r.customerSimulation.getCustomerExperience();expect(exp.samples).toBeGreaterThan(0);expect(exp.samples).toBeLessThanOrEqual(20);expect(new Set(exp.recent.map(e=>e.customerId)).size).toBe(exp.samples);
   const before=r.exportSaveSnapshot(save);expect(before.schemaVersion).toBe(9);const restored=GameRuntime.restoreFromSave(before,config);advanceSaveRuntimeBy(r,20);advanceSaveRuntimeBy(restored,20);expect(restored.exportSaveSnapshot(save)).toEqual(r.exportSaveSnapshot(save));
 });

 it("strict outer v9 rejects downgrades, missing profiles and malformed customer data",()=>{
   const r=fresh(),snapshot=r.exportSaveSnapshot(save);
   const clone=()=>JSON.parse(JSON.stringify(snapshot));
   for(const alter of [(s:any)=>s.schemaVersion=8,(s:any)=>delete s.customerSimulation.crowdMode,(s:any)=>s.customerSimulation.schemaVersion=2,(s:any)=>s.customerSimulation.experience=[{customerId:"customer_000001",score:200}]]){
     const changed=clone();alter(changed);expect(()=>GameRuntime.restoreFromSave(changed,config)).toThrow();
   }
   const old=GameRuntime.createNewFromConfig(config,undefined,undefined,undefined,"coarse80-v1","physical-v1");
   const oldSave=old.exportSaveSnapshot(save);expect(oldSave.schemaVersion).toBe(8);expect(GameRuntime.restoreFromSave(oldSave,config).exportSaveSnapshot(save)).toEqual(oldSave);
 });
 it("actual comfort observation persists bounded, single final experience",()=>{
   const r=fresh();stockShopForSales(r,5,{warehouseEach:1});
   r.customerSimulation.setExperiencePolicy({observeComfortAt:()=>99,scoreAdjustment:()=>99});
   advanceSaveRuntimeBy(r,80);
   expect(r.customerSimulation.getActiveCustomers().some(c=>c.crowdComfort===7)).toBe(true);
   const saved=r.exportSaveSnapshot(save),restored=GameRuntime.restoreFromSave(saved,config);
   expect(restored.exportSaveSnapshot(save)).toEqual(saved);
   advanceSaveRuntimeBy(r,160);
   const ratings=r.customerSimulation.getCustomerExperience().recent;expect(ratings.length).toBeGreaterThan(0);expect(ratings.every(e=>e.comfort===7&&e.score>=0&&e.score<=100)).toBe(true);
 });
});

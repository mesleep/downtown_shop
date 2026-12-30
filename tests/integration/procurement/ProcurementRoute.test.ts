import {describe,it,expect} from "vitest";
import {GameRuntime} from "../../../assets/scripts/bootstrap/GameRuntime";
import {PRODUCTION_GAME_CONFIG as cfg} from "../../fixtures/config/ProductionConfigFixture";
import {buildEmployeeProcurementRoute,advanceProcurementLeg,procurementLegDistance,procurementRegion,procurementSegmentClear} from "../../../assets/scripts/application/procurement/ProcurementRoute";
describe("046 real procurement route",()=>{
 it("actually sweeps a region-aware six-leg route from the real v19 shop to market and back to warehouse",()=>{
 const r=GameRuntime.createNewFromConfig(cfg,undefined,undefined,undefined,"coarse80-v1","physical-v1","crowd-v1","management-v1","prepared-food-v1","manual-work-v1","solo-start-v1","scheduled-work-v1","endurance-v1","equipment-growth-v1",undefined,undefined,"daily-operations-v1");
 const g={config:r.config,snapshot:r.storeLayout.getSnapshot(),definition:r.storeLayout.getDefinition()};
 const route=buildEmployeeProcurementRoute(g,{x:480,y:150});
 let total=0,moved=0;
 for(const leg of route.legs){let at=leg.points[0]!,i=1,n=0;while(i<leg.points.length){const v=advanceProcurementLeg(g,leg,at,i,80);for(let z=1;z<v.trace.length;z++)expect(procurementSegmentClear(procurementRegion(g,leg.regionId),v.trace[z-1]!,v.trace[z]!)).toBe(true);at=v.position;i=v.nextPoint;n++;moved+=v.moved;if(n>200)throw Error("stuck leg");}total+=n;expect(at).toEqual(leg.points.at(-1));}
 expect(moved).toBeCloseTo(route.distance,4);expect(total).toBeGreaterThan(35);
 console.log("actual route",route.legs.map(x=>[x.id,x.regionId,Math.round(procurementLegDistance(x))]),"walking actual minutes",total,"distance",route.distance,route.warehousePoint);
 });
});

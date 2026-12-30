import {describe,expect,it} from "vitest";
import {buildManualWorkDisplay,buildManualPlans,adjustManualPlanLine,carryBoxPose} from "../../../assets/scripts/presentation/manual-work/ManualWorkDisplayModel";
import type {PlayerWorkView,PlayerRestockResult} from "../../../assets/scripts/application/work/PlayerWorkService";
const active={jobId:"player_work_1",resourceKey:"restock:shop_main",warehouseId:"warehouse",shelfContainerId:"target",planKind:"manual" as const,intentLines:[{itemId:"water",quantity:5},{itemId:"chips",quantity:7}],layoutStamp:"test"};
const view:PlayerWorkView={phase:"loading",active,remainingMinutes:2,carrying:false,movementAllowed:false,canLeaveStore:false,canCancel:true,blockedReason:null,lastResult:null};
describe("manual work actual read-only display",()=>{
  it("draws actual phase and remaining only, carrying is not a second stock quantity",()=>{
    const read=(v:PlayerWorkView)=>buildManualWorkDisplay(v,()=>"真实货架");
    expect(read(view)).toMatchObject({phase:"loading",progress:0,remaining:2,carrying:false,targetId:"target",targetName:"真实货架",quantity:12,canCancel:true});
    expect(read({...view,remainingMinutes:1})).toMatchObject({progress:.5,remaining:1});
    expect(read({...view,phase:"carrying",carrying:true,remainingMinutes:0})).toMatchObject({progress:null,carrying:true,quantity:12});
    expect(read({...view,phase:"shelving",carrying:true,remainingMinutes:1})).toMatchObject({progress:.5,carrying:true});
    const r={planId:"player_work_1",restockedQuantity:8,intendedQuantity:12,completeIntent:false,fullySuccessful:true,unfulfilledQuantity:4} as PlayerRestockResult;
    expect(read({...view,active:null,phase:"idle",canCancel:false,lastResult:r})).toMatchObject({phase:"idle",quantity:0,targetId:null,canCancel:false,result:{id:"player_work_1",complete:false,moved:8,intended:12,shortfall:4}});
  });
  it("only offers actual plans, caps manual selection within available quantities and 12 box limit",()=>{
    const plans=buildManualPlans([{shelfContainerId:"s",quantity:12,lines:[{itemId:"a",quantity:8},{itemId:"b",quantity:4}]},{shelfContainerId:"missing",quantity:1,lines:[{itemId:"a",quantity:1}]}],id=>id==="s"?{id,name:"实际货架",used:4,capacity:24}:null);
    expect(plans).toHaveLength(1);const p=plans[0]!;
    expect(adjustManualPlanLine(p,p.lines,"a",1)).toEqual(p.lines);
    const reduced=adjustManualPlanLine(p,p.lines,"a",-5);expect(reduced).toEqual([{itemId:"a",quantity:3},{itemId:"b",quantity:4}]);
    expect(adjustManualPlanLine(p,reduced,"a",99)).toEqual(p.lines);
    expect(adjustManualPlanLine(p,p.lines,"b",-99)).toEqual([{itemId:"a",quantity:8}]);
    expect(adjustManualPlanLine(p,p.lines,"fake",5)).toEqual(p.lines);
  });
  it("eight-way crate follows actual actor pose and layers behind upward walking",()=>{
    expect(carryBoxPose({column:0,moving:false,phaseCycles:0})).toEqual({x:0,y:24,behind:false});
    expect(carryBoxPose({column:3,moving:false,phaseCycles:0})).toEqual({x:-10,y:24,behind:true});
    expect(carryBoxPose({column:4,moving:false,phaseCycles:0})).toEqual({x:0,y:24,behind:true});
    expect(carryBoxPose({column:7,moving:true,phaseCycles:.125})).toEqual({x:10,y:24.75,behind:false});
  });
});

import {describe,it,expect} from "vitest";
import {buildIntentMarkerModel,layoutIntentMarkers,type IntentMarkerInput} from "../../../assets/scripts/presentation/customer/CustomerIntentMarkerModel";
import type {StoreCustomerRecord} from "../../../assets/scripts/domain/customer/CustomerStoreSimulation";
import type {CustomerConsultationRequest} from "../../../assets/scripts/application/customer/CustomerConsultationService";
import type {FoodVisit} from "../../../assets/scripts/application/prepared-food/PreparedFoodService";
const base={id:"c",status:"browsing",statusSinceMinute:10,arrivedAtMinute:5,patienceMinutes:20,patienceDeadlineMinute:40,plan:null,foodJourney:null,crowdWaitMinutes:0} as unknown as StoreCustomerRecord;
const plan={customerId:"c",lines:[{itemId:"water",containerId:"s",quantity:1,quotedUnitPriceCents:100}],estimatedTotalCents:100};
const queue={customerId:"c",arrival:"arrived",joinedAtMinute:20} as const;
const order={status:"reserved",lines:[{itemId:"water"}]};
const project=(customer:Partial<StoreCustomerRecord>={},other:Partial<IntentMarkerInput>={})=>buildIntentMarkerModel({customer:{...base,...customer},minute:30,consultation:null,queue:null,order:null,foodVisit:null,blocked:false,...other});
describe("actual customer marker semantics and authoritative timers",()=>{
  it("prioritizes a blocked marker, keeps overlap-free bounded displacement, suppresses only lower priority if needed",()=>{const plain=project(),block=project({status:"walking_to_shelf",plan},{blocked:true});const x=layoutIntentMarkers([{id:"a",model:plain,x:110,y:100},{id:"b",model:block,x:100,y:100}]);expect(x[0]).toMatchObject({id:"b",x:100,y:100,visible:true});expect(x[1]?.visible).toBe(true);expect(Math.abs(x[1]!.x-110)).toBeLessThanOrEqual(30);expect(Math.abs(x[1]!.y-100)).toBeLessThanOrEqual(30);const dense=layoutIntentMarkers(Array.from({length:8},(_,i)=>({id:String(i),model:i===4?block:plain,x:100,y:100})));expect(dense[0]?.id).toBe("4");expect(dense.some(p=>!p.visible)).toBe(true);});
  it("normal browse/walk no countdown; real plan/search product; blocked current state distinct",()=>{
    expect(project()).toMatchObject({glyph:"browse",itemId:null,timer:null});
    expect(project({status:"walking_to_shelf",plan},{blocked:false})).toMatchObject({glyph:"search",itemId:"water",question:true,timer:null});
    expect(project({status:"walking_to_shelf",plan},{blocked:true})).toMatchObject({glyph:"blocked",underlying:"search",itemId:"water",timer:{kind:"patience",remaining:10,fraction:.5}});
    expect(project({status:"walking_to_shelf",plan,crowdWaitMinutes:100},{blocked:false})).toMatchObject({glyph:"search",timer:null});
  });
  it("known queue deadline, serving removes timer and extension actually restores remaining fraction",()=>{
    const c={status:"queued" as const,plan};
    expect(project(c,{queue,order})).toMatchObject({glyph:"queue",timer:{kind:"patience",deadline:40,remaining:10,fraction:.5}});
    expect(project(c,{queue,order,minute:39})).toMatchObject({timer:{remaining:1,fraction:.05}});
    expect(project(c,{queue,order,minute:40})).toMatchObject({timer:{remaining:0,fraction:0}});
    expect(project({...c,patienceDeadlineMinute:50},{queue,order,minute:30})).toMatchObject({timer:{remaining:20,fraction:2/3}});
    expect(project(c,{queue,order:{...order,status:"serving"}})).toMatchObject({glyph:"checkout",timer:null});
    expect(project(c,{queue,order:null})).toMatchObject({timer:null});
    expect(project({...c,status:"leaving"},{queue,order})).toMatchObject({glyph:"exit",timer:null});
  });
  it("consultation exact item and inquiry expiry separate from actual patience",()=>{
    const q={customerId:"c",itemId:"water",status:"pending",askedAtMinute:20,expiresAtMinute:40} as CustomerConsultationRequest;
    expect(project({}, {consultation:q})).toMatchObject({glyph:"consult",question:true,itemId:"water",timer:{kind:"consultation",remaining:10,fraction:.5}});
    expect(project({}, {consultation:q,minute:40})).toMatchObject({glyph:"browse",timer:null});
  });
  it("food unserved deadline, paid seat deadline separate, no fake paid pickup timeout",()=>{
    const f={stationId:"station",recipeId:"recipe_oden",mealPaid:false,dineIn:true,addonOffer:null};
    const visit={status:"cooking",requestedAt:20,deadline:40} as FoodVisit;
    expect(project({status:"waiting_for_food",foodJourney:f},{foodVisit:visit})).toMatchObject({glyph:"food",itemId:"item_meal_oden",timer:{kind:"patience",remaining:10,fraction:.5}});
    expect(project({status:"walking_to_food_pickup",foodJourney:{...f,mealPaid:true}},{foodVisit:{...visit,status:"await_pickup"}})).toMatchObject({glyph:"pickup",timer:null});
    expect(project({status:"waiting_for_seat",foodJourney:{...f,mealPaid:true}},{foodVisit:{...visit,status:"await_seat",seatDeadline:40,collectedAt:25}})).toMatchObject({glyph:"seat",timer:{kind:"seat",remaining:10,fraction:2/3}});
  });
});

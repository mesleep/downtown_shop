import {describe,it,expect} from "vitest";
import {GameRuntime} from "../../../assets/scripts/bootstrap/GameRuntime";
import {PRODUCTION_GAME_CONFIG as config} from "../../fixtures/config/ProductionConfigFixture";
import {currentAbsMinute,EMPTY_UI_SEQUENCES} from "../../fixtures/save/SaveRuntimeFixture";
import {EmployeePhysicalWork,type EmployeeConsultationPort} from "../../../assets/scripts/application/employee/EmployeePhysicalWork";
import {buildStoreAccessNavigation,isSegmentClearOfRects} from "../../../assets/scripts/domain/layout/StoreAccessibility";
import {crowdSegmentClear} from "../../../assets/scripts/domain/customer/CustomerCrowdMovement";
const save={savedAt:"2026-12-30T09:00:00.000Z",saveId:"physical-consult",uiSequences:EMPTY_UI_SEQUENCES};
function create(role:"idle"|"consultation"="consultation"){
 const r=GameRuntime.createNewFromConfig(config,undefined,undefined,undefined,"coarse80-v1","physical-v1","crowd-v1","management-v1","prepared-food-v1");
 const roster=r.employeeRoster!,employment=r.employment!,candidate=employment.getCandidates().find(c=>c.definition.id!==r.employeeAutomation.definition.id)!;
 expect(roster.hire(candidate,candidate.expectedWageCents)).toBe(true);expect(roster.assign(candidate.definition.id,role)).toBe(true);
 // Real ordinary goods; no kitchen necessary to validate consultation strategy.
 const items=config.getItems().map(i=>({itemId:i.id,quantity:8}));
 const wh=r.config.getPrimaryShop().warehouseContainerId;
 r.economy.purchaseStock({purchaseId:"consult-fixture",shopId:r.economy.shopId,supplierId:"supplier_market",lines:items},r.session.getTime());
 for(const i of config.getItems()){const to=i.categoryId==="category_snacks"?"shop_shelf_snacks":i.categoryId==="category_stationery"?"shop_shelf_stationery":"shop_shelf_daily";r.economy.transferStock({transferId:"consult-fixture-"+i.id,shopId:r.economy.shopId,itemId:i.id,quantity:8,fromContainerId:wh,toContainerId:to});}
 return {r,workerId:candidate.definition.id};
}
const tick=(r:GameRuntime)=>{r.session.advanceGameMinutes(1);r.advanceOperatingTo(currentAbsMinute(r));};
describe("038 physical consultation uses actual live requests and layout",()=>{
 it("normal operating comparison, unanswered timeout marker and actual worker nearby ≥1 minute, exact in-flight save",()=>{
   const served=create("consultation"),control=create("idle");const r=served.r,w=r.employeeRoster!.getAutomation(served.workerId)!;const s=r.consultationService;
   const answered=new Set<string>(),missedSeen=new Set<string>();let saved=false,moved=false,minGap=Infinity,previousPhase="",penaltyObserved=0,protectedOrders=0,replanned=false;let priorTarget:string|null=null,priorEndpoint:string|null=null;
   for(let i=0;i<600;i++){
     previousPhase=w.getPresentationState().work!.phase;
     const before=new Map(control.r.customerSimulation.getActiveCustomers().map(c=>[c.id,c]));
     tick(r);tick(control.r);
     for(const q of control.r.consultationService.getRequests().filter(q=>q.status==="expired"&&!missedSeen.has(q.requestId))){
       missedSeen.add(q.requestId);const prev=before.get(q.customerId),now=control.r.customerSimulation.getActiveCustomers().find(c=>c.id===q.customerId);
       if(q.timedOutWhileWaiting&&prev&&now&&prev.patienceDeadlineMinute>currentAbsMinute(control.r)&&prev.patienceDeadlineMinute-now.patienceDeadlineMinute===6)penaltyObserved++;
       if(prev?.orderId&&now?.orderId===prev.orderId&&q.closedAtMinute===q.expiresAtMinute){expect(q.timedOutWhileWaiting).toBeUndefined();protectedOrders++;}
     }
     const view=w.getPresentationState().work!,ws=w.exportSnapshot().work!;
     const endpoint=ws.route.at(-1),target=ws.targetConsultationRequestId??null;
     const endpointKey=endpoint?endpoint.x+":"+endpoint.y:null;
     if(target&&target===priorTarget&&endpointKey&&priorEndpoint&&endpointKey!==priorEndpoint)replanned=true;
     priorTarget=target;priorEndpoint=endpointKey;
     if(view.phase==="to_consultation"&&view.walkTrace.length>1)moved=true;
     const customers=s.getCustomerPositions().map(c=>c.position);
     if(view.phase==="to_consultation"||view.phase==="consultation_ready")
       for(let k=1;k<view.walkTrace.length;k++)expect(crowdSegmentClear(view.walkTrace[k-1]!,view.walkTrace[k]!,customers)).toBe(true);
     for(const request of s.getRequests().filter(q=>q.answeredBy===served.workerId&&!answered.has(q.requestId))){
       answered.add(request.requestId);const pos=r.customerSimulation.getCustomerLocation(request.customerId)!;
       const gap=Math.hypot(pos.x-view.position.x,pos.y-view.position.y);minGap=Math.min(minGap,gap);
       expect(gap).toBeGreaterThanOrEqual(32-1e-6);expect(gap).toBeLessThanOrEqual(64);
       expect(previousPhase).toBe("consultation_ready");expect(request.answeredAtMinute).toBeGreaterThan(request.askedAtMinute);
     }
     if(!saved&&view.phase==="to_consultation"&&w.exportSnapshot().work?.targetConsultationRequestId){
       const snap=r.exportSaveSnapshot(save);const resumed=GameRuntime.restoreFromSave(snap,config);expect(resumed.exportSaveSnapshot(save)).toEqual(snap);saved=true;
     }
   }
   const a=s.getRequests(),b=control.r.consultationService.getRequests();
   console.info("038 actual service comparison",{answered:answered.size,minimumAnswerGap:minGap,walked:moved,saved,penaltyObserved,protectedOrders,replanned,consultation:s.getRequestStats(),control:control.r.consultationService.getRequestStats(),missedA:a.filter(q=>q.timedOutWhileWaiting).length,missedB:b.filter(q=>q.timedOutWhileWaiting).length,ratingA:r.customerSimulation.getCustomerExperience().average,ratingB:control.r.customerSimulation.getCustomerExperience().average});
   expect(answered.size).toBeGreaterThan(0);expect(moved).toBe(true);expect(saved).toBe(true);
   expect(b.some(q=>q.timedOutWhileWaiting)).toBe(true);expect(b.every(q=>q.answeredBy===null)).toBe(true);
   expect(penaltyObserved).toBeGreaterThan(0);expect(protectedOrders).toBeGreaterThan(0);
   const missedRatings=control.r.customerSimulation.getCustomerExperience().recent.filter(e=>b.some(q=>q.customerId===e.customerId&&q.timedOutWhileWaiting));
   expect(missedRatings.length).toBeGreaterThan(0);
   console.info("actual missed customer rating proof",missedRatings);
   expect(missedRatings.some(e=>e.reason==="patience_exhausted"||e.reason==="queue_timeout")).toBe(true);
   expect(missedRatings.some(e=>e.reason==="served"&&e.waitMinutes===0&&e.score===85)).toBe(true);
   for(const e of missedRatings){const base=e.reason==="served"?95:e.reason==="out_of_stock"||e.reason==="no_matching_items"?40:30;expect(e.score).toBe(Math.max(0,Math.min(100,base-Math.min(35,e.waitMinutes*2)-10)));}

   expect(a.filter(q=>q.answeredBy===served.workerId).length).toBe(answered.size);
   const snapshot=r.exportSaveSnapshot(save);expect(GameRuntime.restoreFromSave(snapshot,config).exportSaveSnapshot(save)).toEqual(snapshot);
 });
 it("far/remote player action rejected; valid physical answer by exact ID and no duplicate",()=>{
   const {r}=create("idle");let pending=r.consultationService.getPending()[0];
   for(let i=0;i<180&&!pending;i++){tick(r);pending=r.consultationService.getPending()[0];}
   expect(pending).toBeDefined();const s=r.consultationService,t=currentAbsMinute(r),target=r.customerSimulation.getCustomerLocation(pending!.customerId)!;
   expect(s.answerOldest("player",t)).toBeNull();
   expect(s.claimRequest(pending!.requestId,"workerA")).toBe(true);expect(s.claimRequest(pending!.requestId,"workerB")).toBe(false);
   expect(s.answerAt(pending!.requestId,"player",t,{x:0,y:0},r.storeLayout)).toBeNull();
   const geometry=buildStoreAccessNavigation(r.storeLayout.getSnapshot(),r.storeLayout.getDefinition());
   const nearby=geometry.reachableCells.find(p=>Math.hypot(p.x-target.x,p.y-target.y)<=64&&isSegmentClearOfRects(p,target,geometry.blockers,8))!;
   expect(nearby).toBeDefined();expect(s.canAnswerAt(pending!.requestId,nearby,r.storeLayout)).toBe(true);
   const answer=s.answerAt(pending!.requestId,"player",t,nearby,r.storeLayout);expect(answer?.requestId).toBe(pending!.requestId);
   expect(s.answerAt(pending!.requestId,"player",t,nearby,r.storeLayout)).toBeNull();expect(s.getRequestStats().answered).toBe(1);expect(s.claimRequest(pending!.requestId,"workerB")).toBe(false);
 });
 it("actual layout worker cannot approach an occupied neighbor, no remote fallback, stale legacy entrance state idles",()=>{
   const {r}=create("idle"),geometry=buildStoreAccessNavigation(r.storeLayout.getSnapshot(),r.storeLayout.getDefinition());
   const initial=new EmployeePhysicalWork(r.storeLayout).view().position;
   let target=geometry.reachableCells.find(p=>Math.hypot(p.x-initial.x,p.y-initial.y)>150)!;
   let blocked=true,answerCount=0,pending=true,claimed=false;
   const port:EmployeeConsultationPort={getTargets:()=>pending?[{requestId:"consult_test",customerId:"actual_fixture",position:target}]:[],getCustomers:()=>blocked?[{id:"blocking_actor",position:initial},{id:"actual_fixture",position:target}]:[{id:"actual_fixture",position:target}],hasRequest:id=>id==="consult_test",claim:()=>{claimed=true;return true;},release:()=>{claimed=false;},answer:()=>{answerCount++;pending=false;return true;}};
   const w=new EmployeePhysicalWork(r.storeLayout,false,undefined,port);
   for(let i=0;i<4;i++)w.step("consultation",true,()=>null,()=>{},()=>{throw Error("remote fallback")});
   expect(answerCount).toBe(0);expect(w.view().position).toEqual(initial);expect(claimed).toBe(false);
   blocked=false;
   w.step("consultation",true,()=>null,()=>{},()=>{});
   expect(w.view().phase).toBe("to_consultation");
   const oldEnd=w.snapshot().route.at(-1)!;const oldPosition=w.view().position;
   target=geometry.reachableCells.slice().sort((a,b)=>Math.hypot(b.x-oldEnd.x,b.y-oldEnd.y)-Math.hypot(a.x-oldEnd.x,a.y-oldEnd.y)).find(p=>Math.hypot(p.x-oldPosition.x,p.y-oldPosition.y)>150)!;
   w.step("consultation",true,()=>null,()=>{},()=>{});
   expect(w.snapshot().targetConsultationRequestId).toBe("consult_test");expect(w.snapshot().route.at(-1)).not.toEqual(oldEnd);
   expect(Math.hypot(w.view().position.x-oldPosition.x,w.view().position.y-oldPosition.y)).toBeLessThanOrEqual(80+1e-6);expect(answerCount).toBe(0);
   let ready=false;
   for(let i=0;i<35&&!ready;i++){w.step("consultation",true,()=>null,()=>{},()=>{});ready=w.view().phase==="consultation_ready";}
   expect(ready).toBe(true);expect(answerCount).toBe(0);expect(w.snapshot().remainingMinutes).toBe(1);
   const snap=w.snapshot(),restored=new EmployeePhysicalWork(r.storeLayout,false,undefined,port);
   restored.restore(snap,"consultation",true);expect(restored.snapshot()).toEqual(snap);
   restored.step("consultation",true,()=>null,()=>{},()=>{});expect(answerCount).toBe(1);expect(restored.view().phase).toBe("idle");
   const legacy=new EmployeePhysicalWork(r.storeLayout,false,undefined,port);
   legacy.restore({...legacy.snapshot(),phase:"consultation_ready"},"consultation",true);expect(legacy.view().phase).toBe("idle");
 });

 it("role switch releases the actual claimed request without answering",()=>{
   const {r,workerId}=create("consultation"),w=r.employeeRoster!.getAutomation(workerId)!;let id:string|undefined;
   for(let i=0;i<180&&!id;i++){tick(r);id=w.exportSnapshot().work?.targetConsultationRequestId;}
   expect(id).toBeDefined();expect(r.consultationService.claimRequest(id!,"other")).toBe(false);
   expect(w.assignTask("idle")).toBe(true);expect(w.exportSnapshot().work?.targetConsultationRequestId).toBeUndefined();
   expect(r.consultationService.claimRequest(id!,"other")).toBe(true);r.consultationService.releaseRequest(id!,"other");
   expect(r.consultationService.getRequests().find(q=>q.requestId===id)?.status).toBe("pending");
 });
});

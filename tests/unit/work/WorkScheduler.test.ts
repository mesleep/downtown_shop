import {describe,it,expect} from "vitest";
import {WorkClaims,type WorkJob} from "../../../assets/scripts/application/work/WorkClaims";
import {WorkScheduler,type WorkActorInput,type WorkExecutionObservation,type WorkTickInput} from "../../../assets/scripts/application/work/WorkScheduler";
const a="employee_a",b="employee_b",p="player";
const job=(role:WorkJob["role"],jobKey:string,targetId:string,since=0,deadline:number|null=null):WorkJob=>({role,jobKey,targetId,availableSinceMinute:since,deadlineMinute:deadline});
const cashier=job("cashier","checkout:shop_main","checkout_main");
const restock=job("restock","restock:shop_main","shelf_food");
const consult=job("consultation","consult:consult_001","consult_001",0,30);
const cook=job("cook","cook:station_1","station_1",0,40);
const all=[cashier,restock,consult,cook];
const actor=(actorId:string,available=true,jobs:readonly WorkJob[]=all):WorkActorInput=>({actorId,available,eligibleJobs:jobs.map(({jobKey,targetId})=>({jobKey,targetId}))});
const obs=(id:string,j:WorkJob,patch:Partial<WorkExecutionObservation>={}):WorkExecutionObservation=>({actorId:id,jobKey:j.jobKey,targetId:j.targetId,valid:true,engaged:false,progressed:false,safeToRelease:true,completed:false,...patch});
const busy=(id:string,j:WorkJob)=>obs(id,j,{engaged:true,progressed:true,safeToRelease:false});
const tick=(s:WorkScheduler,minute:number,jobs:readonly WorkJob[],observations:readonly WorkExecutionObservation[]=[],actors:readonly WorkActorInput[]=[actor(a)],playerRequest?:WorkTickInput["playerRequest"])=>s.advanceOneMinute({minute,actors,jobs,observations,...(playerRequest?{playerRequest}:{})});
describe("WorkClaims authoritative exclusive leases",()=>{
  it("rejects unregistered/invalid actor/job, preserves unique actor and resource identity, release requires owner and boundary",()=>{
    const c=new WorkClaims([p,a,b]);
    expect(c.tryClaim("employee_unknown",cashier,0)).toEqual({ok:false,reason:"invalid_actor"});
    expect(c.tryClaim(a,{...cashier,jobKey:"cook:station_1"},0)).toEqual({ok:false,reason:"invalid_job"});
    expect(c.tryClaim(a,{...consult,targetId:"other"},0)).toEqual({ok:false,reason:"invalid_job"});
    expect(c.tryClaim(a,cashier,0)).toMatchObject({ok:true,acquired:true});
    expect(c.tryClaim(a,cashier,0)).toMatchObject({ok:true,acquired:false});expect(c.getClaims()).toHaveLength(1);
    expect(c.tryClaim(a,restock,0)).toEqual({ok:false,reason:"actor_busy"});
    expect(c.tryClaim(b,cashier,0)).toEqual({ok:false,reason:"resource_busy"});
    expect(c.markEngaged(a,cashier.jobKey,1)).toBe(true);
    expect(c.requestDrain(a,cashier.jobKey,2,"player_request")).toBe(true);
    expect(c.requestDrain(a,cashier.jobKey,3,"unavailable")).toBe(true);
    expect(c.activeClaim(a)).toMatchObject({phase:"draining",drainReason:"player_request"});
    expect(c.markEngaged(a,cashier.jobKey,3)).toBe(false);
    expect(c.tryClaim(a,cashier,3)).toEqual({ok:false,reason:"draining"});
    expect(c.release(b,cashier.jobKey,3,true)).toBe(false);
    expect(c.release(a,cashier.jobKey,3,false)).toBe(false);
    expect(c.removeActor(a)).toBe(false);
    expect(c.tryClaim(p,cashier,3)).toEqual({ok:false,reason:"resource_busy"});
    expect(c.release(a,cashier.jobKey,3,true)).toBe(true);expect(c.tryClaim(p,cashier,3).ok).toBe(true);
    expect(c.removeActor(a)).toBe(true);
  });
  it("strict snapshot rejects bad owner, phase, role/key, time and duplicates without state mutation",()=>{
    const c=new WorkClaims([a,b]);c.tryClaim(a,restock,4);c.markProgress(a,restock.jobKey,5);
    const snap=c.exportSnapshot(),restored=new WorkClaims([a,b]);restored.restoreSnapshot(snap,5);
    expect(restored.exportSnapshot()).toEqual(snap);
    for(const patch of [{actorId:"employee_unknown"},{role:"cook"},{targetId:""},{phase:"draining"},{lastProgressMinute:8},{claimedAtMinute:6},{extra:true}]){
      expect(()=>restored.restoreSnapshot({schemaVersion:1,claims:[{...snap.claims[0],...patch}]},5)).toThrow();
      expect(restored.exportSnapshot()).toEqual(snap);
    }
    expect(()=>restored.restoreSnapshot({schemaVersion:1,claims:[snap.claims[0],{...snap.claims[0],actorId:b}]},5)).toThrow();
    expect(restored.exportSnapshot()).toEqual(snap);
  });
});
describe("pure WorkScheduler fallback policy and deterministic real-boundary commands",()=>{
  it("validates distinct primary + at most 3 fallback, idle standalone; no demand doesn't fabricate work",()=>{
    const s=new WorkScheduler([a,p],0);
    expect(s.setPolicy(a,["cashier","restock","consultation","cook"])).toBe(true);
    expect(s.setPolicy(a,["cashier","cashier"])).toBe(false);
    expect(s.setPolicy(a,["cashier","idle"])).toBe(false);
    expect(s.setPolicy(p,["cashier"])).toBe(false);
    for(let n=1;n<=4;n++)expect(tick(s,n,[])).toEqual([]);
    expect(s.getClaims()).toEqual([]);
    expect(s.getPolicy(a)?.primaryUnavailableSinceMinute).toBe(1);
  });
  it("primary absent 3 completed minutes -> fallback, real primary return held until executor safe, snapshot resumes exact",()=>{
    const s=new WorkScheduler([a],0);s.setPolicy(a,["cashier","restock"]);
    for(let n=1;n<=3;n++)expect(tick(s,n,[restock])).toEqual([]);
    expect(tick(s,4,[restock])).toMatchObject([{kind:"assign",claim:{actorId:a,role:"restock"}}]);
    expect(tick(s,5,[cashier,restock],[busy(a,restock)])).toMatchObject([{kind:"requestDrain",reason:"higher_priority",claim:{role:"restock",phase:"draining"}}]);
    expect(s.getPolicy(a)?.returnPendingRole).toBe("cashier");
    expect(s.getClaims()).toHaveLength(1);
    const snap=s.exportSnapshot(),resume=new WorkScheduler([a],0);resume.restoreSnapshot(snap);
    expect(resume.exportSnapshot()).toEqual(snap);
    // Missing observation is not a safe boundary, even beyond idle timeout.
    for(const next of [s,resume]){
      expect(tick(next,6,[cashier,restock])).toEqual([]);
      expect(tick(next,7,[cashier,restock],[busy(a,restock)])).toEqual([]);
      expect(tick(next,8,[cashier,restock],[obs(a,restock)])).toMatchObject([{kind:"release",reason:"higher_priority"},{kind:"assign",claim:{role:"cashier"}}]);
    }
    expect(resume.exportSnapshot()).toEqual(s.exportSnapshot());
  });
  it("global rank before deadline, tie deadlines then real wait then stable ID, no simultaneous ownership",()=>{
    const s=new WorkScheduler([a,b],0);s.setPolicy(a,["cashier","restock"]);s.setPolicy(b,["restock"]);
    for(let n=1;n<=3;n++)expect(tick(s,n,[],[],[actor(b),actor(a)])).toEqual([]);
    expect(tick(s,4,[restock],[],[actor(b),actor(a)])).toMatchObject([{kind:"assign",claim:{actorId:b,role:"restock"}}]);
    const later=job("restock","restock:shop_main","shelf_late",0,30),soon=job("restock","restock:shop_main","shelf_soon",0,15);
    const x=new WorkScheduler([a,b],0),y=new WorkScheduler([b,a],0);
    for(const k of [x,y]){k.setPolicy(a,["restock"]);k.setPolicy(b,["restock"]);}
    const ax=actor(a,true,[later]),bx=actor(b,true,[soon]);
    expect(tick(x,1,[later,soon],[],[ax,bx])).toMatchObject([{kind:"assign",claim:{actorId:b,targetId:"shelf_soon"}}]);
    tick(y,1,[soon,later],[],[bx,ax]);expect(x.exportSnapshot()).toEqual(y.exportSnapshot());
    const t=new WorkScheduler([a,b],0);t.setPolicy(a,["restock"]);t.setPolicy(b,["restock"]);
    expect(tick(t,1,[restock],[],[actor(b),actor(a)])).toMatchObject([{kind:"assign",claim:{actorId:a}}]);
    expect(t.getClaims()).toHaveLength(1);
  });
  it("explicit player requests preserve engaged worker, then legally claim after acknowledgment; no worker steals player",()=>{
    const s=new WorkScheduler([a,p],0);s.setPolicy(a,["cashier"]);
    const actors=[actor(p),actor(a)];
    tick(s,1,[cashier],[],actors);
    expect(tick(s,2,[cashier],[busy(a,cashier)],actors,{kind:"claim",jobKey:cashier.jobKey,targetId:cashier.targetId})).toMatchObject([{kind:"requestDrain",reason:"player_request"}]);
    expect(s.getActiveClaim(p)).toBeNull();
    expect(tick(s,3,[cashier],[],actors)).toEqual([]);expect(s.getActiveClaim(a)?.phase).toBe("draining");
    expect(tick(s,4,[cashier],[obs(a,cashier)],actors)).toMatchObject([{kind:"release",reason:"player_request"},{kind:"assign",claim:{actorId:p}}]);
    expect(tick(s,5,[cashier],[busy(p,cashier)],actors)).toEqual([]);expect(s.getActiveClaim(a)).toBeNull();
    expect(tick(s,6,[cashier],[busy(p,cashier)],actors,{kind:"release"})).toMatchObject([{kind:"requestDrain",reason:"player_release"}]);
    expect(tick(s,7,[cashier],[obs(p,cashier)],actors)).toMatchObject([{kind:"release",reason:"player_release"},{kind:"assign",claim:{actorId:a}}]);
  });
  it("progress protects claim; only true safe idle timeout allows another real owner",()=>{
    const s=new WorkScheduler([a,b],0);s.setPolicy(a,["restock"]);s.setPolicy(b,["restock"]);
    tick(s,1,[restock],[],[actor(a),actor(b)]);
    for(let n=2;n<=4;n++)expect(tick(s,n,[restock],[obs(a,restock,{progressed:true})],[actor(a),actor(b)])).toEqual([]);
    for(let n=5;n<=6;n++)expect(tick(s,n,[restock],[obs(a,restock)],[actor(a),actor(b)])).toEqual([]);
    expect(tick(s,7,[restock],[obs(a,restock)],[actor(a),actor(b)])).toMatchObject([{kind:"release",reason:"timeout"},{kind:"assign",claim:{actorId:b}}]);
  });
  it("invalid/expired, unavailability/forced rest, policy changes never abandon engaged work without acknowledgement",()=>{
    const s=new WorkScheduler([a],0);s.setPolicy(a,["consultation","cook"]);
    tick(s,1,[consult]);
    expect(tick(s,2,[],[obs(a,consult,{valid:false,safeToRelease:false,engaged:true})])).toMatchObject([{kind:"requestDrain",reason:"invalid"}]);
    expect(tick(s,3,[cook],[],[actor(a,false)])).toEqual([]);
    expect(s.removeActor(a)).toBe(false);
    expect(tick(s,4,[cook],[obs(a,consult)],[actor(a,false)])).toMatchObject([{kind:"release",reason:"invalid"}]);
    expect(s.getClaims()).toHaveLength(0);expect(s.removeActor(a)).toBe(true);
    const t=new WorkScheduler([a],0);t.setPolicy(a,["cashier"]);tick(t,1,[cashier]);t.setPolicy(a,["cook"]);
    expect(tick(t,2,[cashier,cook],[busy(a,cashier)])).toMatchObject([{kind:"requestDrain",reason:"policy_changed"}]);
    expect(tick(t,3,[cook],[obs(a,cashier)])).toMatchObject([{kind:"release",reason:"policy_changed"},{kind:"assign",claim:{role:"cook"}}]);
  });
  it("strict deterministic one-minute inputs and save restore reject duplicates, role/timer/owner mismatches",()=>{
    const s=new WorkScheduler([a,p],0);s.setPolicy(a,["cashier","restock"]);
    tick(s,1,[cashier],[],[actor(a),actor(p)]);
    const snap=s.exportSnapshot();expect(tick(s,1,[cashier])).toEqual([]);expect(s.exportSnapshot()).toEqual(snap);
    expect(()=>tick(s,3,[cashier])).toThrow("WORK_SCHEDULER_REQUIRES_NEXT_MINUTE");
    expect(()=>tick(s,2,[cashier],[obs(p,cashier)],[actor(a),actor(p)])).toThrow("WORK_OBSERVATION_OWNERSHIP_MISMATCH");
    expect(()=>tick(s,2,[cashier,cashier],[],[actor(a)])).toThrow();
    expect(()=>tick(s,2,[cashier],[obs(a,cashier,{engaged:true,safeToRelease:true})])).toThrow();
    expect(s.exportSnapshot()).toEqual(snap);
    const t=new WorkScheduler([p,a],0);t.restoreSnapshot(snap);expect(t.exportSnapshot()).toEqual(snap);
    const bad=[{...snap,fallbackDelayMinutes:9},{...snap,policies:[]},{...snap,policies:[{...snap.policies[0],orderedRoles:["cashier","cashier"]}]},
      {...snap,policies:[{...snap.policies[0],primaryUnavailableSinceMinute:4}]},{...snap,policies:[{...snap.policies[0],returnPendingRole:"restock"}]},
      {...snap,claims:{schemaVersion:1,claims:[{...snap.claims.claims[0],actorId:"employee_other"}]}}];
    for(const v of bad){expect(()=>t.restoreSnapshot(v)).toThrow();expect(t.exportSnapshot()).toEqual(snap);}
  });
});
it("ignores stale opportunities after authoritative completion/invalidity for the entire minute; expired jobs cannot newly claim",()=>{
  const s=new WorkScheduler([a,b,p],0);for(const id of [a,b])s.setPolicy(id,["consultation"]);
  tick(s,1,[consult],[],[actor(a),actor(b),actor(p)]);
  const done=tick(s,2,[consult],[obs(a,consult,{completed:true})],[actor(a),actor(b),actor(p)],{kind:"claim",jobKey:consult.jobKey,targetId:consult.targetId});
  expect(done).toMatchObject([{kind:"release",reason:"completed"}]);expect(done).toHaveLength(1);
  expect(s.getClaims()).toHaveLength(0);
  const invalid=job("consultation","consult:invalid_request","invalid_request",0,4);
  expect(tick(s,3,[invalid],[],[actor(a,true,[invalid]),actor(b,true,[invalid]),actor(p,true,[invalid])])).toMatchObject([{kind:"assign",claim:{actorId:a}}]);
  expect(tick(s,4,[invalid],[obs(a,invalid,{valid:false})],[actor(a,true,[invalid]),actor(b,true,[invalid]),actor(p,true,[invalid])])).toMatchObject([{kind:"release"}]);
  expect(s.getClaims()).toEqual([]);
});

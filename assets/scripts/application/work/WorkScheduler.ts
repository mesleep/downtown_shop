import {
  WorkClaims,isWorkActor,isWorkJob,isWorkJobRefIdentity,isWorkMinute,exactWorkKeys,
  type WorkClaim,type WorkJob,type WorkRole,type WorkClaimsSnapshot,type WorkReleaseReason,
} from "./WorkClaims";

/** Rest is a real exclusive facility lease, not a configured fallback duty. */
export type PolicyRole=Exclude<WorkRole,"rest"|"procurement">|"idle";
const POLICY_ROLES:readonly PolicyRole[]=["cashier","restock","consultation","cook","idle"];
export interface WorkJobRef {readonly jobKey:string;readonly targetId:string}
export interface WorkActorInput {
  readonly actorId:string;
  /** Actual shift/work permission, not whether actor is idle. False requests safe release; busy authorized workers stay true. */
  readonly available:boolean;
  readonly eligibleJobs:readonly WorkJobRef[];
}
export interface WorkExecutionObservation extends WorkJobRef {
  readonly actorId:string;
  /** True only while the actual target/work identity is still legitimate. Demand disappearing is distinct. */
  readonly valid:boolean;
  readonly engaged:boolean;
  readonly progressed:boolean;
  /** Executor attests that release is safe NOW (not merely that cancellation could be attempted). */
  readonly safeToRelease:boolean;
  readonly completed:boolean;
}
export type PlayerWorkRequest={readonly kind:"claim";readonly jobKey:string;readonly targetId:string}|{readonly kind:"release"};
export interface WorkTickInput {
  readonly minute:number;
  readonly actors:readonly WorkActorInput[];
  readonly jobs:readonly WorkJob[];
  readonly observations:readonly WorkExecutionObservation[];
  /** Omission preserves pending explicit request; release cancels request and requests own safe release. */
  readonly playerRequest?:PlayerWorkRequest;
}
export type {WorkReleaseReason} from "./WorkClaims";
export type WorkCommand=
  |{readonly kind:"assign";readonly claim:WorkClaim}
  |{readonly kind:"requestDrain";readonly claim:WorkClaim;readonly reason:WorkReleaseReason}
  |{readonly kind:"release";readonly claim:WorkClaim;readonly reason:WorkReleaseReason};
export interface WorkActorPolicy {
  readonly actorId:string; readonly orderedRoles:readonly PolicyRole[];
  readonly primaryUnavailableSinceMinute:number|null;
  readonly returnPendingRole:PolicyRole|null;
}
export interface WorkSchedulerSnapshot {
  readonly schemaVersion:1;readonly lastProcessedMinute:number;readonly fallbackDelayMinutes:number;readonly idleClaimTimeoutMinutes:number;
  readonly policies:readonly WorkActorPolicy[];readonly claims:WorkClaimsSnapshot;
  readonly pendingPlayerRequest:WorkJobRef|null;
}
const sameRef=(a:WorkJobRef,b:WorkJobRef)=>a.jobKey===b.jobKey&&a.targetId===b.targetId;
const keyOf=(r:WorkJobRef)=>r.jobKey+"\u0000"+r.targetId;
const compare=(a:string,b:string)=>a<b?-1:a>b?1:0;
const clonePolicy=(p:WorkActorPolicy):WorkActorPolicy=>({...p,orderedRoles:[...p.orderedRoles]});
const REF_KEYS=["jobKey","targetId"];
const refValid=(value:unknown):value is WorkJobRef=>exactWorkKeys(value,REF_KEYS)&&isWorkJobRefIdentity(value.jobKey,value.targetId);
const deadline=(j:WorkJob)=>j.deadlineMinute??Number.MAX_SAFE_INTEGER;
const jobCompare=(a:WorkJob,b:WorkJob)=>deadline(a)-deadline(b)||a.availableSinceMinute-b.availableSinceMinute||compare(a.jobKey,b.jobKey)||compare(a.targetId,b.targetId);
const policyValid=(roles:unknown):roles is readonly PolicyRole[]=>Array.isArray(roles)&&roles.length>=1&&roles.length<=4&&new Set(roles).size===roles.length&&roles.every(r=>POLICY_ROLES.includes(r))&&(!roles.includes("idle")||roles.length===1);

/**
 * Deterministic one-minute policy and ownership commands only.
 * All jobs and safe-boundary observations come from the actual execution adapter. No service,
 * monetary, movement, inventory, or fatigue state is advanced here.
 */
export class WorkScheduler {
  private claims:WorkClaims;
  private policies=new Map<string,WorkActorPolicy>();
  private lastMinute:number;
  private pendingPlayerRequest:WorkJobRef|null=null;
  public constructor(actorIds:readonly string[],startMinute:number,private readonly fallbackDelayMinutes=3,private readonly idleClaimTimeoutMinutes=3,sharedClaims?:WorkClaims){
    if(!isWorkMinute(startMinute)||!isWorkMinute(fallbackDelayMinutes,1,60)||!isWorkMinute(idleClaimTimeoutMinutes,1,60))throw Error("INVALID_WORK_SCHEDULER_START");
    this.claims=sharedClaims??new WorkClaims(actorIds);if(this.claims.getActorIds().join(",")!==[...actorIds].sort().join(","))throw Error("WORK_SCHEDULER_ACTORS_MISMATCH");this.lastMinute=startMinute;
    for(const actorId of this.claims.getActorIds())if(actorId!=="player")this.policies.set(actorId,{actorId,orderedRoles:["idle"],primaryUnavailableSinceMinute:null,returnPendingRole:null});
  }
  public getLastProcessedMinute(){return this.lastMinute;}
  public requestPlayerJob(ref:WorkJobRef):boolean{if(!this.claims.hasActor("player")||!refValid(ref))return false;this.pendingPlayerRequest={...ref};return true;}
  public getClaims(){return this.claims.getClaims();}
  public getActiveClaim(id:string){return this.claims.activeClaim(id);}
  public getPolicy(id:string):WorkActorPolicy|null{const p=this.policies.get(id);return p?clonePolicy(p):null;}
  public getPolicies():readonly WorkActorPolicy[]{return Array.from(this.policies.values()).sort((a,b)=>compare(a.actorId,b.actorId)).map(clonePolicy);}
  public registerActor(id:string):boolean{
    if(!this.claims.registerActor(id))return false;
    if(id!=="player")this.policies.set(id,{actorId:id,orderedRoles:["idle"],primaryUnavailableSinceMinute:null,returnPendingRole:null});
    return true;
  }
  public removeActor(id:string):boolean{
    if(!this.claims.removeActor(id))return false;
    this.policies.delete(id);if(id==="player")this.pendingPlayerRequest=null;return true;
  }
  public setPolicy(actorId:string,orderedRoles:readonly PolicyRole[]):boolean{
    if(!this.policies.has(actorId)||!policyValid(orderedRoles))return false;
    const old=this.policies.get(actorId)!;
    if(old.orderedRoles.length===orderedRoles.length&&old.orderedRoles.every((r,i)=>r===orderedRoles[i]))return true;
    this.policies.set(actorId,{actorId,orderedRoles:[...orderedRoles],primaryUnavailableSinceMinute:null,returnPendingRole:null});return true;
  }

  /** The execution adapter must explicitly adopt physical jobs; a reservation alone cannot imply work done. */
  public advanceOneMinute(input:WorkTickInput):readonly WorkCommand[]{
    const m=input.minute;
    if(m===this.lastMinute)return [];
    if(!isWorkMinute(m)||m!==this.lastMinute+1)throw Error("WORK_SCHEDULER_REQUIRES_NEXT_MINUTE");
    // Validate entire read-only boundary first, avoiding partial mutation on bad adapter inputs.
    const actors=new Map<string,WorkActorInput>(),jobs=new Map<string,WorkJob>(),observations=new Map<string,WorkExecutionObservation>();
    if(!Array.isArray(input.actors)||!Array.isArray(input.jobs)||!Array.isArray(input.observations))throw Error("INVALID_WORK_TICK");
    for(const value of input.actors as readonly unknown[]){
      if(!exactWorkKeys(value,["actorId","available","eligibleJobs"])||!isWorkActor(value.actorId)||!this.claims.hasActor(value.actorId)||actors.has(value.actorId)||typeof value.available!=="boolean"||!Array.isArray(value.eligibleJobs)||value.eligibleJobs.some(r=>!refValid(r))||new Set(value.eligibleJobs.map(keyOf)).size!==value.eligibleJobs.length)throw Error("INVALID_WORK_ACTOR_INPUT");
      const a=value as unknown as WorkActorInput;actors.set(a.actorId,a);
    }
    for(const j of input.jobs){
      if(!isWorkJob(j,m)||jobs.has(keyOf(j)))throw Error("INVALID_WORK_JOB_INPUT");
      jobs.set(keyOf(j),j);
    }
    for(const value of input.observations as readonly unknown[]){
      if(!exactWorkKeys(value,["actorId","jobKey","targetId","valid","engaged","progressed","safeToRelease","completed"])||!isWorkActor(value.actorId)||!this.claims.hasActor(value.actorId)||observations.has(value.actorId)||
        !refValid({jobKey:value.jobKey,targetId:value.targetId})||!["valid","engaged","progressed","safeToRelease","completed"].every(k=>typeof value[k]==="boolean")||
        (value.completed&&(!value.safeToRelease||value.engaged))||(value.engaged&&value.safeToRelease))throw Error("INVALID_WORK_EXECUTION_OBSERVATION");
      const o=value as unknown as WorkExecutionObservation;const existing=this.claims.activeClaim(o.actorId);
      if(!existing||!sameRef(existing,o))throw Error("WORK_OBSERVATION_OWNERSHIP_MISMATCH");
      observations.set(o.actorId,o);
    }
    const req=input.playerRequest;
    if(req!==undefined&&(!this.claims.hasActor("player")||!(req.kind==="release"?exactWorkKeys(req,["kind"]):req.kind==="claim"&&exactWorkKeys(req,["kind","jobKey","targetId"])&&refValid({jobKey:req.jobKey,targetId:req.targetId}))))throw Error("INVALID_PLAYER_WORK_REQUEST");
    if(req?.kind==="release")this.pendingPlayerRequest=null;
    else if(req?.kind==="claim")this.pendingPlayerRequest={jobKey:req.jobKey,targetId:req.targetId};

    const commands:WorkCommand[]=[],excluded=new Set<string>(),blockedThisMinute=new Set<string>(),blockedRefs=new Set<string>();
    const available=Array.from(jobs.values()).filter(j=>j.deadlineMinute===null||m<j.deadlineMinute).sort(jobCompare);
    const hasDemand=(ref:WorkJobRef)=>!blockedRefs.has(keyOf(ref))&&available.some(j=>sameRef(j,ref));
    const eligible=(id:string,j:WorkJob)=>!blockedRefs.has(keyOf(j))&&actors.get(id)?.available===true&&actors.get(id)!.eligibleJobs.some(r=>sameRef(r,j));
    const claimable=(id:string,j:WorkJob)=>{const own=this.claims.resourceClaim(j.jobKey);return eligible(id,j)&&(!own||own.actorId===id)&&!excluded.has(id+"\u0000"+keyOf(j));};
    const demandFor=(id:string,role:PolicyRole)=>available.filter(j=>j.role===role&&claimable(id,j));
    // Release only from actual executor attestation. Drain emits once, ownership retained.
    const relinquish=(claim:WorkClaim,reason:WorkReleaseReason,observation?:WorkExecutionObservation)=>{
      if(observation?.safeToRelease===true){
        if(this.claims.release(claim.actorId,claim.jobKey,m,true)){
          commands.push({kind:"release",claim:{...claim},reason});
          if(reason==="completed"||reason==="invalid")blockedRefs.add(keyOf(claim));
          if(reason==="invalid"||reason==="timeout"||reason==="no_demand")excluded.add(claim.actorId+"\u0000"+keyOf(claim));
          if(reason==="unavailable"||reason==="player_release")blockedThisMinute.add(claim.actorId);
        }
      }else if(claim.phase!=="draining"){
        this.claims.requestDrain(claim.actorId,claim.jobKey,m,reason);
        commands.push({kind:"requestDrain",claim:this.claims.activeClaim(claim.actorId)!,reason});
      }
    };
    // Refresh genuine executor state first. Missing observation never proves progress or safety.
    for(const claim of this.claims.getClaims()){
      const o=observations.get(claim.actorId);
      if(o?.engaged&&claim.phase==="claimed")this.claims.markEngaged(claim.actorId,claim.jobKey,m);
      if(o?.progressed)this.claims.markProgress(claim.actorId,claim.jobKey,m);
    }
    for(const claim of this.claims.getClaims()){
      const o=observations.get(claim.actorId);
      if(o?.completed){relinquish(claim,"completed",o);continue;}
      if(claim.role==="procurement"){if(o&&!o.valid)relinquish(claim,"invalid",o);else if(claim.phase==="draining"&&o?.safeToRelease)relinquish(claim,claim.drainReason??"completed",o);continue;}
      if(claim.role==="rest"&&claim.phase!=="draining"){if(o&&!o.valid)relinquish(claim,"invalid",o);continue;}
      if(claim.phase==="draining"){
        // A prior drain request is irreversible until the executor acknowledges release.
        if(o?.safeToRelease)relinquish(claim,claim.drainReason??"completed",o);
        continue;
      }
      if(actors.get(claim.actorId)?.available!==true){relinquish(claim,"unavailable",o);continue;}
      if(o&&!o.valid){blockedRefs.add(keyOf(claim));relinquish(claim,"invalid",o);continue;}
      if(claim.actorId==="player"&&(req?.kind==="release"||(this.pendingPlayerRequest&&!sameRef(this.pendingPlayerRequest,claim)))){
        relinquish(claim,"player_release",o);continue;
      }
      // A job opportunity list describes new demand; in-flight engaged work remains authoritative.
      if(!hasDemand(claim)&&(claim.phase==="claimed"||o?.safeToRelease||o?.engaged===false)){
        relinquish(claim,"no_demand",o);continue;
      }
      if(o?.safeToRelease&&!o.engaged&&!o.progressed&&m-claim.lastProgressMinute>=this.idleClaimTimeoutMinutes){
        relinquish(claim,"timeout",o);
      }
    }

    // Explicit player request has priority only for genuine eligible jobs and legally safe release.
    if(this.pendingPlayerRequest){
      const j=available.find(x=>sameRef(x,this.pendingPlayerRequest!));
      if(!j||!eligible("player",j))this.pendingPlayerRequest=null;
      else {
        const player=this.claims.activeClaim("player"),owner=this.claims.resourceClaim(j.jobKey);
        if(player&&sameRef(player,j))this.pendingPlayerRequest=null;
        else {
          if(owner&&owner.actorId!=="player")relinquish(owner,"player_request",observations.get(owner.actorId));
          const result=!player&&!blockedThisMinute.has("player")?this.claims.tryClaim("player",j,m):null;
          if(result?.ok){if(result.acquired)commands.push({kind:"assign",claim:result.claim});this.pendingPlayerRequest=null;}
        }
      }
    }
    // Update primary unavailability timers for all real registered workers. A resource owned by
    // another actor is unavailable to this actor, even if demand exists; ordinary fallback is legal.
    for(const p of this.getPolicies()){
      const primary=p.orderedRoles[0]!,active=this.claims.activeClaim(p.actorId),a=actors.get(p.actorId);
      const hasPrimary=primary!=="idle"&&(demandFor(p.actorId,primary).length>0||(active?.role===primary&&observations.get(p.actorId)?.engaged===true));
      const since=a?.available!==true||primary==="idle"||hasPrimary?null:p.primaryUnavailableSinceMinute??m;
      let pending=p.returnPendingRole;
      if(!active||active.phase!=="draining")pending=null;
      // If a policy changes, drain a current role that is no longer allowed. If a higher role
      // becomes genuinely claimable, request a return, but never reserve its resource in advance.
      if(active&&active.role!=="rest"&&active.role!=="procurement"&&active.phase!=="draining"){
        const index=p.orderedRoles.indexOf(active.role as PolicyRole);
        const higher=p.orderedRoles.slice(0,index<0?p.orderedRoles.length:index).find(r=>r!=="idle"&&demandFor(p.actorId,r).length>0);
        if(index<0||higher){
          pending=higher??null;
          relinquish(active,index<0?"policy_changed":"higher_priority",observations.get(p.actorId));
        }
      }
      if(!this.claims.activeClaim(p.actorId))pending=null;
      this.policies.set(p.actorId,{...p,primaryUnavailableSinceMinute:since,returnPendingRole:pending});
    }

    // Global ordered arbitration, not one independent greedy loop per actor.
    const candidates:{actorId:string;rank:number;job:WorkJob}[]=[];
    for(const p of this.getPolicies()){
      if(this.claims.activeClaim(p.actorId)||actors.get(p.actorId)?.available!==true||blockedThisMinute.has(p.actorId))continue;
      for(const [rank,role] of p.orderedRoles.entries()){
        if(role==="idle")continue;
        if(rank>0&&(p.primaryUnavailableSinceMinute===null||m-p.primaryUnavailableSinceMinute<this.fallbackDelayMinutes))continue;
        for(const j of demandFor(p.actorId,role))candidates.push({actorId:p.actorId,rank,job:j});
      }
    }
    candidates.sort((a,b)=>a.rank-b.rank||deadline(a.job)-deadline(b.job)||a.job.availableSinceMinute-b.job.availableSinceMinute||compare(a.actorId,b.actorId)||compare(a.job.jobKey,b.job.jobKey)||compare(a.job.targetId,b.job.targetId));
    for(const c of candidates){
      if(this.claims.activeClaim(c.actorId)||this.claims.resourceClaim(c.job.jobKey)||!claimable(c.actorId,c.job))continue;
      const r=this.claims.tryClaim(c.actorId,c.job,m);
      if(r.ok&&r.acquired)commands.push({kind:"assign",claim:r.claim});
    }
    this.lastMinute=m;
    return commands;
  }
  public exportSnapshot():WorkSchedulerSnapshot{return {schemaVersion:1,lastProcessedMinute:this.lastMinute,fallbackDelayMinutes:this.fallbackDelayMinutes,idleClaimTimeoutMinutes:this.idleClaimTimeoutMinutes,policies:this.getPolicies(),claims:this.claims.exportSnapshot(),pendingPlayerRequest:this.pendingPlayerRequest?{...this.pendingPlayerRequest}:null};}
  public restoreSnapshot(raw:unknown):void{
    const fail=():never=>{throw Error("INVALID_WORK_SCHEDULER_SNAPSHOT");};
    if(!exactWorkKeys(raw,["schemaVersion","lastProcessedMinute","fallbackDelayMinutes","idleClaimTimeoutMinutes","policies","claims","pendingPlayerRequest"])||raw.schemaVersion!==1||!isWorkMinute(raw.lastProcessedMinute)||raw.fallbackDelayMinutes!==this.fallbackDelayMinutes||raw.idleClaimTimeoutMinutes!==this.idleClaimTimeoutMinutes||!Array.isArray(raw.policies))return fail();
    const last=raw.lastProcessedMinute,claims=new WorkClaims(this.claims.getActorIds()),policies=new Map<string,WorkActorPolicy>();
    claims.restoreSnapshot(raw.claims,last);
    for(const x of raw.policies){
      if(!exactWorkKeys(x,["actorId","orderedRoles","primaryUnavailableSinceMinute","returnPendingRole"]))return fail();
      const p=x as unknown as WorkActorPolicy;
      if(!claims.hasActor(p.actorId)||p.actorId==="player"||policies.has(p.actorId)||!policyValid(p.orderedRoles)||
        !(p.primaryUnavailableSinceMinute===null||isWorkMinute(p.primaryUnavailableSinceMinute,0,last))||
        (p.orderedRoles[0]==="idle"&&p.primaryUnavailableSinceMinute!==null)||
        (p.returnPendingRole!==null&&(!p.orderedRoles.includes(p.returnPendingRole)||p.returnPendingRole==="idle"||claims.activeClaim(p.actorId)?.phase!=="draining")))return fail();
      const current=claims.activeClaim(p.actorId);
      if(p.returnPendingRole!==null&&current&&p.orderedRoles.includes(current.role as PolicyRole)&&p.orderedRoles.indexOf(p.returnPendingRole)>=p.orderedRoles.indexOf(current.role as PolicyRole))return fail();
      policies.set(p.actorId,clonePolicy(p));
    }
    if(claims.getActorIds().filter(a=>a!=="player").some(a=>!policies.has(a)))return fail();
    if(raw.pendingPlayerRequest!==null&&(!claims.hasActor("player")||!refValid(raw.pendingPlayerRequest)))return fail();
    this.claims.restoreSnapshot(claims.exportSnapshot(),last);this.policies=policies;this.pendingPlayerRequest=raw.pendingPlayerRequest?{...raw.pendingPlayerRequest}:null;this.lastMinute=last;
  }
}

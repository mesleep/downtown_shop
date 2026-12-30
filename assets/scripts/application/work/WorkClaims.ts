/** Pure job ownership only. A claim is not an order, reservation, inventory, or service transaction. */
export type WorkRole="cashier"|"restock"|"consultation"|"cook"|"rest"|"procurement";
export type WorkClaimPhase="claimed"|"in_progress"|"draining";
export type WorkReleaseReason="completed"|"invalid"|"unavailable"|"no_demand"|"timeout"|"policy_changed"|"higher_priority"|"player_request"|"player_release";
const RELEASE_REASONS:readonly WorkReleaseReason[]=["completed","invalid","unavailable","no_demand","timeout","policy_changed","higher_priority","player_request","player_release"];
export interface WorkJob {
  readonly role:WorkRole; readonly jobKey:string; readonly targetId:string;
  readonly availableSinceMinute:number; readonly deadlineMinute:number|null;
}
export interface WorkClaim {
  readonly actorId:string; readonly role:WorkRole; readonly jobKey:string; readonly targetId:string;
  readonly claimedAtMinute:number; readonly lastProgressMinute:number; readonly phase:WorkClaimPhase;readonly drainReason:WorkReleaseReason|null;
}
export interface WorkClaimsSnapshot {readonly schemaVersion:1;readonly claims:readonly WorkClaim[]}
export const WORK_ROLES:readonly WorkRole[]=["cashier","restock","consultation","cook","rest","procurement"];
export const isWorkActor=(id:unknown):id is string=>typeof id==="string"&&(id==="player"||/^employee_[a-z0-9_]{1,64}$/.test(id));
const identifier=(id:unknown):id is string=>typeof id==="string"&&/^[A-Za-z0-9_-]{1,128}(?::[A-Za-z0-9_-]{1,128})*$/.test(id)&&id.length<=256;
export const isWorkMinute=(value:unknown,min=0,max=Number.MAX_SAFE_INTEGER):value is number=>typeof value==="number"&&Number.isSafeInteger(value)&&value>=min&&value<=max;
export const exactWorkKeys=(value:unknown,keys:readonly string[]):value is Record<string,unknown>=>!!value&&typeof value==="object"&&!Array.isArray(value)&&Object.keys(value).length===keys.length&&keys.every(k=>Object.prototype.hasOwnProperty.call(value,k));
export function isWorkJobIdentity(value:{role:unknown;jobKey:unknown;targetId:unknown}):boolean {
  if(!WORK_ROLES.includes(value.role as WorkRole)||!identifier(value.jobKey)||!identifier(value.targetId))return false;
  const [prefix,...parts]=value.jobKey.split(":");
  const expected=value.role==="consultation"?"consult":value.role==="cashier"?"checkout":value.role;
  if(prefix!==expected||parts.length!==(value.role==="rest"?2:1))return false;
  // Resource key and target must describe the same concrete job where resource == target.
  return value.role==="restock"||value.role==="cashier"||value.role==="procurement"||parts.join(":")===value.targetId;
}
export function isWorkJobRefIdentity(jobKey:unknown,targetId:unknown):boolean {
  if(typeof jobKey!=="string")return false;
  const prefix=jobKey.split(":")[0];
  const role=prefix==="checkout"?"cashier":prefix==="consult"?"consultation":prefix;
  return isWorkJobIdentity({role,jobKey,targetId});
}
export const isWorkJob=(value:unknown,minute:number):value is WorkJob=>{
  if(!exactWorkKeys(value,["role","jobKey","targetId","availableSinceMinute","deadlineMinute"])||!isWorkJobIdentity(value as unknown as WorkJob))return false;
  return isWorkMinute(value.availableSinceMinute,0,minute)&&(value.deadlineMinute===null||isWorkMinute(value.deadlineMinute,value.availableSinceMinute));
};
const byActor=(a:WorkClaim,b:WorkClaim)=>a.actorId<b.actorId?-1:a.actorId>b.actorId?1:0;
export type ClaimFailure="invalid_actor"|"invalid_job"|"actor_busy"|"resource_busy"|"expired"|"draining";
export type ClaimResult={readonly ok:true;readonly acquired:boolean;readonly claim:WorkClaim}|{readonly ok:false;readonly reason:ClaimFailure};
const CLAIM_KEYS=["actorId","role","jobKey","targetId","claimedAtMinute","lastProgressMinute","phase","drainReason"];

/** Synchronous unique ownership table. All returned records are copies; release is explicitly executor-acknowledged. */
export class WorkClaims {
  private readonly actors=new Set<string>();
  private readonly byActor=new Map<string,WorkClaim>();
  private readonly byJob=new Map<string,WorkClaim>();
  public constructor(actorIds:readonly string[]){
    if(actorIds.some(x=>!isWorkActor(x))||new Set(actorIds).size!==actorIds.length)throw Error("INVALID_WORK_ACTORS");
    for(const id of actorIds)this.actors.add(id);
  }
  public registerActor(id:string):boolean{if(!isWorkActor(id)||this.actors.has(id))return false;this.actors.add(id);return true;}
  public removeActor(id:string):boolean{if(this.byActor.has(id))return false;return this.actors.delete(id);}
  public hasActor(id:string):boolean{return this.actors.has(id);}
  public getActorIds():readonly string[]{return Array.from(this.actors).sort();}
  public getClaims():readonly WorkClaim[]{return Array.from(this.byActor.values()).sort(byActor).map(c=>({...c}));}
  public activeClaim(actorId:string):WorkClaim|null{const c=this.byActor.get(actorId);return c?{...c}:null;}
  public resourceClaim(jobKey:string):WorkClaim|null{const c=this.byJob.get(jobKey);return c?{...c}:null;}
  public tryClaim(actorId:string,job:WorkJob,minute:number):ClaimResult{
    if(!this.hasActor(actorId))return {ok:false,reason:"invalid_actor"};
    if(!isWorkMinute(minute)||!isWorkJob(job,minute))return {ok:false,reason:"invalid_job"};
    if(job.deadlineMinute!==null&&minute>=job.deadlineMinute)return {ok:false,reason:"expired"};
    const previous=this.byActor.get(actorId);
    if(previous){
      if(previous.jobKey!==job.jobKey||previous.targetId!==job.targetId||previous.role!==job.role)return {ok:false,reason:"actor_busy"};
      return previous.phase==="draining"?{ok:false,reason:"draining"}:{ok:true,acquired:false,claim:{...previous}};
    }
    if(this.byJob.has(job.jobKey))return {ok:false,reason:"resource_busy"};
    const claim:WorkClaim={actorId,role:job.role,jobKey:job.jobKey,targetId:job.targetId,claimedAtMinute:minute,lastProgressMinute:minute,phase:"claimed",drainReason:null};
    this.put(claim);return {ok:true,acquired:true,claim:{...claim}};
  }
  private put(claim:WorkClaim):void{this.byActor.set(claim.actorId,claim);this.byJob.set(claim.jobKey,claim);}
  private owned(actorId:string,jobKey:string,minute:number):WorkClaim|undefined{
    const c=this.byActor.get(actorId);return c&&c.jobKey===jobKey&&isWorkMinute(minute,c.lastProgressMinute)?c:undefined;
  }
  public markProgress(actorId:string,jobKey:string,minute:number):boolean{
    const c=this.owned(actorId,jobKey,minute);if(!c)return false;this.put({...c,lastProgressMinute:minute});return true;
  }
  public markEngaged(actorId:string,jobKey:string,minute:number):boolean{
    const c=this.owned(actorId,jobKey,minute);if(!c||c.phase==="draining")return false;
    this.put({...c,phase:"in_progress",lastProgressMinute:minute});return true;
  }
  public requestDrain(actorId:string,jobKey:string,minute:number,reason:WorkReleaseReason):boolean{
    const c=this.owned(actorId,jobKey,minute);if(!c||!RELEASE_REASONS.includes(reason))return false;
    if(c.phase!=="draining")this.put({...c,phase:"draining",drainReason:reason});return true;
  }
  public release(actorId:string,jobKey:string,minute:number,safeBoundary:boolean):boolean{
    const c=this.owned(actorId,jobKey,minute);if(!c||safeBoundary!==true)return false;
    this.byActor.delete(actorId);this.byJob.delete(jobKey);return true;
  }
  public exportSnapshot():WorkClaimsSnapshot{return {schemaVersion:1,claims:this.getClaims()};}
  public restoreSnapshot(raw:unknown,minute:number):void{
    if(!isWorkMinute(minute)||!exactWorkKeys(raw,["schemaVersion","claims"])||raw.schemaVersion!==1||!Array.isArray(raw.claims)||raw.claims.length>this.actors.size)throw Error("INVALID_WORK_CLAIMS_SNAPSHOT");
    const a=new Map<string,WorkClaim>(),j=new Map<string,WorkClaim>();
    for(const value of raw.claims){
      if(!exactWorkKeys(value,CLAIM_KEYS))throw Error("INVALID_WORK_CLAIMS_SNAPSHOT");
      const c=value as unknown as WorkClaim;
      if(!this.hasActor(c.actorId)||!isWorkJobIdentity(c)||!isWorkMinute(c.claimedAtMinute,0,minute)||!isWorkMinute(c.lastProgressMinute,c.claimedAtMinute,minute)||!["claimed","in_progress","draining"].includes(c.phase)||(c.phase==="draining"?c.drainReason===null||!RELEASE_REASONS.includes(c.drainReason):c.drainReason!==null)||a.has(c.actorId)||j.has(c.jobKey))throw Error("INVALID_WORK_CLAIMS_SNAPSHOT");
      a.set(c.actorId,{...c});j.set(c.jobKey,{...c});
    }
    this.byActor.clear();this.byJob.clear();for(const c of a.values())this.put(c);
  }
}

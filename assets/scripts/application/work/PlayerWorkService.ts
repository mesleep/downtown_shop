import type { GameConfigRegistry } from "../../domain/config/ConfigRegistry";
import { buildStoreAccessNavigation, isSegmentClearOfRects, validateStoreLayoutAccessibility } from "../../domain/layout/StoreAccessibility";
import type { StoreLayoutDefinition, StoreLayoutSnapshot, StoreInteractionPoint } from "../../domain/layout/StoreLayoutTypes";
import type { ShopEconomy } from "../../domain/shop/ShopEconomy";
import type { WorldPosition } from "../../domain/world/WorldPosition";
import { ExecuteAutomaticRestock, type AutomaticRestockResult } from "../shop/ExecuteAutomaticRestock";
import { planAutomaticRestock, type AutomaticRestockPlan } from "../shop/AutomaticRestockPlanner";

export const PLAYER_WORK_ACTOR_ID = "player" as const;
export const PLAYER_RESTOCK_BATCH_SIZE = 12;
export const PLAYER_RESTOCK_LOADING_MINUTES = 2;
export const PLAYER_RESTOCK_SHELVING_MINUTES = 2;
export type PlayerWorkPhase = "idle" | "loading" | "carrying" | "shelving";
export type PlayerWorkBlockedReason = "busy" | "paused" | "not_in_shop" | "invalid_position" | "not_at_warehouse" | "not_at_shelf" | "invalid_shelf" |
  "invalid_item" | "invalid_quantity" | "no_stock_or_capacity" | "resource_busy" | "claim_lost" | "layout_changed" | "transaction_conflict" | "wrong_phase";
export interface PlayerWorkSpatialPort {
  getLocation(): { readonly regionId:string;readonly position:WorldPosition };
  getDefinition():StoreLayoutDefinition;
  getSnapshot():StoreLayoutSnapshot;
  isPaused():boolean;
}
/** One owner per shared resource and one active resource per actor; root supplies both invariants. */
export interface PlayerWorkClaimPort {
  tryClaim(resourceKey:string,actorId:string,jobId:string,targetShelfContainerId?:string):boolean;
  owns(resourceKey:string,actorId:string,jobId:string,targetShelfContainerId?:string):boolean;
  release(resourceKey:string,actorId:string,jobId:string,targetShelfContainerId?:string):void;
}
export interface PlayerRestockLine {readonly itemId:string;readonly quantity:number;}
export interface PlayerRestockJob {
  readonly jobId:string;readonly resourceKey:string;readonly warehouseId:string;readonly shelfContainerId:string;
  readonly planKind:"automatic"|"manual";readonly intentLines:readonly PlayerRestockLine[];readonly layoutStamp:string;
}
export interface PlayerWorkSnapshot {
  readonly schemaVersion:1;readonly actorId:typeof PLAYER_WORK_ACTOR_ID;readonly phase:PlayerWorkPhase;
  readonly active:PlayerRestockJob|null;readonly remainingMinutes:number;readonly lastProcessedMinute:number;readonly nextRestockSequence:number;
}
export interface PlayerRestockOption { readonly shelfContainerId:string;readonly lines:readonly PlayerRestockLine[];readonly quantity:number; }
export interface PlayerRestockResult extends AutomaticRestockResult {
  readonly intendedQuantity:number;readonly revalidatedQuantity:number;readonly unfulfilledQuantity:number;readonly completeIntent:boolean;
}
export interface PlayerWorkView {
  readonly phase:PlayerWorkPhase;readonly active:PlayerRestockJob|null;readonly remainingMinutes:number;
  readonly carrying:boolean;readonly movementAllowed:boolean;readonly canLeaveStore:boolean;readonly canCancel:boolean;
  readonly blockedReason:PlayerWorkBlockedReason|null;readonly lastResult:PlayerRestockResult|null;
}
export type PlayerWorkOutcome={readonly ok:true}|{readonly ok:false;readonly reason:PlayerWorkBlockedReason};
const PHASES:readonly PlayerWorkPhase[]=["idle","loading","carrying","shelving"];
const ROOT_KEYS=["active","actorId","lastProcessedMinute","nextRestockSequence","phase","remainingMinutes","schemaVersion"];
const JOB_KEYS=["intentLines","jobId","layoutStamp","planKind","resourceKey","shelfContainerId","warehouseId"];
const plain=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
const exact=(v:Record<string,unknown>,keys:readonly string[])=>Object.keys(v).sort().join(",")===keys.slice().sort().join(",");
const int=(v:unknown,min:number,max=Number.MAX_SAFE_INTEGER):v is number=>typeof v==="number"&&Number.isSafeInteger(v)&&v>=min&&v<=max;
const total=(lines:readonly PlayerRestockLine[])=>lines.reduce((s,l)=>s+l.quantity,0);
const copyJob=(job:PlayerRestockJob):PlayerRestockJob=>({...job,intentLines:job.intentLines.map(l=>({...l}))});
const copyResult=(r:PlayerRestockResult):PlayerRestockResult=>({...r,pricing:r.pricing.map(v=>({...v})),failures:r.failures.map(v=>({...v}))});

/** The player's physical restock intent is not an inventory. Only the existing real executor moves stock. */
export class PlayerWorkService {
  private phase:PlayerWorkPhase="idle";
  private active:PlayerRestockJob|null=null;
  private remainingMinutes=0;
  private lastProcessedMinute:number;
  private nextRestockSequence=1;
  private blockedReason:PlayerWorkBlockedReason|null=null;
  private lastResult:PlayerRestockResult|null=null;
  public constructor(private readonly economy:ShopEconomy,private readonly config:GameConfigRegistry,private readonly spatial:PlayerWorkSpatialPort,
    private readonly claims:PlayerWorkClaimPort,startMinute:number) {
    if(!int(startMinute,0))throw Error("PLAYER_WORK_INVALID_START");
    this.lastProcessedMinute=startMinute;
  }
  private shop(){return this.config.getShop(this.economy.shopId);}
  private resourceKey():string{return "restock:"+this.economy.shopId;}
  private layoutStamp():string {
    const snapshot=this.spatial.getSnapshot();
    // Committed, canonical stable identity; no draft or visual data.
    return JSON.stringify([snapshot.schemaVersion,snapshot.roomProfile??null,snapshot.unlockedRegions,snapshot.instances]);
  }
  public movementAllowed():boolean{return this.phase==="idle"||this.phase==="carrying";}
  public canLeaveStore():boolean{return this.phase==="idle";}
  public getCurrentMinute():number{return this.lastProcessedMinute;}
  public getView():PlayerWorkView{return {phase:this.phase,active:this.active?copyJob(this.active):null,remainingMinutes:this.remainingMinutes,
    carrying:this.phase==="carrying"||this.phase==="shelving",movementAllowed:this.movementAllowed(),canLeaveStore:this.canLeaveStore(),
    canCancel:this.active!==null,blockedReason:this.blockedReason,lastResult:this.lastResult?copyResult(this.lastResult):null};}
  private fail(reason:PlayerWorkBlockedReason):PlayerWorkOutcome{this.blockedReason=reason;return {ok:false,reason};}
  private geometry(){
    const definition=this.spatial.getDefinition(),snapshot=this.spatial.getSnapshot(),location=this.spatial.getLocation();
    if(location.regionId!=="scene_shop")return {reason:"not_in_shop" as const};
    const p=location.position;
    if(!p||!Number.isFinite(p.x)||!Number.isFinite(p.y))return {reason:"invalid_position" as const};
    const region=this.config.getRegion("scene_shop");
    const report=validateStoreLayoutAccessibility(snapshot,definition,{playerPosition:p,playerHalfWidth:region.collision.halfWidth,playerHalfHeight:region.collision.halfHeight});
    if(!report.ok)return {reason:"invalid_position" as const};
    const navigation=buildStoreAccessNavigation(snapshot,definition);
    return {reason:null,definition,report,navigation,position:p};
  }
  private atAccess(where:"warehouse"|"shelf",shelfId?:string):PlayerWorkBlockedReason|null {
    const g=this.geometry();if(g.reason!==null)return g.reason;
    let access:StoreInteractionPoint|null|undefined;
    if(where==="warehouse"){
      access=g.definition.fixedRegions.find(r=>r.kind==="storage")?.accessPoint;
      if(!g.report.storageReachCell||!access)return "invalid_position";
    }else{
      const shelf=g.report.shelves.find(r=>r.containerId===shelfId);
      access=shelf?.interactionPoint;
      if(!shelf?.reachCell||!access)return "invalid_shelf";
    }
    return Math.hypot(g.position.x-access.x,g.position.y-access.y)<=access.radius+1e-6
      &&isSegmentClearOfRects(g.position,access,g.navigation.blockers,8)?null:where==="warehouse"?"not_at_warehouse":"not_at_shelf";
  }
  private validShelf(shelfId:string):boolean{
    return this.shop().shelfContainerIds.includes(shelfId)&&validateStoreLayoutAccessibility(this.spatial.getSnapshot(),this.spatial.getDefinition()).shelves.some(s=>s.containerId===shelfId&&s.reachCell!==null);
  }
  private clamp(shelfId:string,lines:readonly PlayerRestockLine[]):PlayerRestockLine[]{
    let left=Math.max(0,Math.min(PLAYER_RESTOCK_BATCH_SIZE,this.economy.getContainerCapacity(shelfId)-this.economy.getContainerRecords(shelfId).reduce((n,r)=>n+r.quantity,0)));
    const result:PlayerRestockLine[]=[];
    for(const line of lines){
      if(left===0)break;
      if(!this.economy.isShelfItemAllowed(shelfId,line.itemId))continue;
      const stock=this.economy.getInventoryRecord(this.shop().warehouseContainerId,line.itemId);
      const quantity=Math.min(left,line.quantity,Math.max(0,(stock?.quantity??0)-(stock?.reservedQuantity??0)));
      if(quantity>0){result.push({itemId:line.itemId,quantity});left-=quantity;}
    }
    return result;
  }
  private automaticLines(shelfId:string):PlayerRestockLine[]{
    return planAutomaticRestock(this.economy,this.config,this.economy.shopId,"keep").lines.filter(l=>l.toContainerId===shelfId).map(l=>({itemId:l.itemId,quantity:l.quantity}));
  }
  public getAvailablePlans():readonly PlayerRestockOption[]{
    return this.shop().shelfContainerIds.filter(id=>this.validShelf(id)).map(shelfContainerId=>{
      const lines=this.clamp(shelfContainerId,this.automaticLines(shelfContainerId));
      return {shelfContainerId,lines,quantity:total(lines)};
    });
  }
  private normalizedManual(shelfId:string,raw:readonly PlayerRestockLine[]):PlayerRestockLine[]|PlayerWorkBlockedReason{
    if(!Array.isArray(raw)||raw.length===0||raw.length>200)return "invalid_quantity";
    const merged=new Map<string,number>();
    for(const line of raw){
      if(!line||typeof line.itemId!=="string"||!this.economy.isShelfItemAllowed(shelfId,line.itemId))return "invalid_item";
      if(!int(line.quantity,1))return "invalid_quantity";
      merged.set(line.itemId,Math.min(PLAYER_RESTOCK_BATCH_SIZE,(merged.get(line.itemId)??0)+Math.min(line.quantity,PLAYER_RESTOCK_BATCH_SIZE)));
    }
    return Array.from(merged.entries(),([itemId,quantity])=>({itemId,quantity}));
  }
  public beginRestock(shelfContainerId:string,manualLines?:readonly PlayerRestockLine[]):PlayerWorkOutcome{
    if(this.active!==null)return this.fail("busy");
    if(this.spatial.isPaused())return this.fail("paused");
    const where=this.atAccess("warehouse");if(where)return this.fail(where);
    if(!this.validShelf(shelfContainerId))return this.fail("invalid_shelf");
    const raw=manualLines===undefined?this.automaticLines(shelfContainerId):this.normalizedManual(shelfContainerId,manualLines);
    if(typeof raw==="string")return this.fail(raw);
    const lines=this.clamp(shelfContainerId,raw);if(!lines.length)return this.fail("no_stock_or_capacity");
    const jobId="player_work_"+this.nextRestockSequence,resourceKey=this.resourceKey();
    if(this.transactionSequenceHighWater()>=this.nextRestockSequence)return this.fail("transaction_conflict");
    if(this.nextRestockSequence>=Number.MAX_SAFE_INTEGER)return this.fail("transaction_conflict");
    if(!this.claims.tryClaim(resourceKey,PLAYER_WORK_ACTOR_ID,jobId,shelfContainerId)||!this.claims.owns(resourceKey,PLAYER_WORK_ACTOR_ID,jobId,shelfContainerId))return this.fail("resource_busy");
    this.nextRestockSequence++;
    this.active={jobId,resourceKey,warehouseId:this.shop().warehouseContainerId,shelfContainerId,planKind:manualLines===undefined?"automatic":"manual",intentLines:lines,layoutStamp:this.layoutStamp()};
    this.phase="loading";this.remainingMinutes=PLAYER_RESTOCK_LOADING_MINUTES;this.blockedReason=null;this.lastResult=null;
    return {ok:true};
  }
  private guardJob():PlayerWorkBlockedReason|null{
    const j=this.active;if(!j)return "wrong_phase";
    if(!this.claims.owns(j.resourceKey,PLAYER_WORK_ACTOR_ID,j.jobId,j.shelfContainerId))return "claim_lost";
    if(j.layoutStamp!==this.layoutStamp())return "layout_changed";
    return this.geometry().reason;
  }
  public beginShelving():PlayerWorkOutcome{
    if(this.phase!=="carrying"||!this.active)return this.fail("wrong_phase");
    if(this.spatial.isPaused())return this.fail("paused");
    const guard=this.guardJob();if(guard){this.finish(guard);return this.fail(guard);}
    const where=this.atAccess("shelf",this.active.shelfContainerId);if(where)return this.fail(where);
    this.phase="shelving";this.remainingMinutes=PLAYER_RESTOCK_SHELVING_MINUTES;this.blockedReason=null;return {ok:true};
  }
  private finish(reason:PlayerWorkBlockedReason|null):void{
    const j=this.active;
    if(j&&this.claims.owns(j.resourceKey,PLAYER_WORK_ACTOR_ID,j.jobId,j.shelfContainerId))this.claims.release(j.resourceKey,PLAYER_WORK_ACTOR_ID,j.jobId,j.shelfContainerId);
    this.active=null;this.phase="idle";this.remainingMinutes=0;this.blockedReason=reason;
  }
  public cancel():boolean{
    if(!this.active)return false;
    this.finish(null);this.lastResult=null;return true;
  }
  private completionPlan(job:PlayerRestockJob):AutomaticRestockPlan{
    let intent=job.intentLines;
    if(job.planKind==="automatic"){
      const possible=new Map(this.automaticLines(job.shelfContainerId).map(l=>[l.itemId,l.quantity]));
      intent=intent.map(l=>({...l,quantity:Math.min(l.quantity,possible.get(l.itemId)??0)}));
    }
    const lines=this.clamp(job.shelfContainerId,intent).map(l=>({...l,toContainerId:job.shelfContainerId}));
    return {shopId:this.economy.shopId,pricingMode:"keep",lines,totalQuantity:total(lines)};
  }
  private transactionSequenceHighWater():number{
    let max=0;const batches=new Map<number,{quantity:number;target:string;items:Set<string>}>();
    for(const t of this.economy.exportSnapshot().transactions){
      if(!t.transactionId.startsWith("transfer:player_work_"))continue;
      const match=/^transfer:player_work_([1-9]\d*):transfer:(0|[1-9]\d*)$/.exec(t.transactionId);
      if(!match||t.type!=="transfer"||!int(Number(match[1]),1)||!int(Number(match[2]),0,PLAYER_RESTOCK_BATCH_SIZE-1))throw Error("INVALID_PLAYER_WORK_TRANSACTION_ID");
      if(t.fromContainerId!==this.shop().warehouseContainerId||!this.shop().shelfContainerIds.includes(t.toContainerId)||!int(t.quantity,1,PLAYER_RESTOCK_BATCH_SIZE))throw Error("INVALID_PLAYER_WORK_TRANSACTION");
      const sequence=Number(match[1]);
      const batch=batches.get(sequence)??{quantity:0,target:t.toContainerId,items:new Set<string>()};
      if(batch.target!==t.toContainerId||batch.items.has(t.itemId)||batch.quantity+t.quantity>PLAYER_RESTOCK_BATCH_SIZE)throw Error("INVALID_PLAYER_WORK_BATCH");
      batch.quantity+=t.quantity;batch.items.add(t.itemId);batches.set(sequence,batch);
      max=Math.max(max,sequence);
    }
    return max;
  }
  private commitTrip():PlayerRestockResult|null{
    const j=this.active!;
    // A persisted active job can never have a previously committed transaction.
    if(this.economy.exportSnapshot().transactions.some(t=>t.transactionId.startsWith("transfer:"+j.jobId+":transfer:"))){
      this.finish("transaction_conflict");return null;
    }
    const plan=this.completionPlan(j);
    try{
      const executed=new ExecuteAutomaticRestock(this.economy,this.config).execute(plan,j.jobId);
      const intendedQuantity=total(j.intentLines),unfulfilledQuantity=intendedQuantity-executed.restockedQuantity;
      this.lastResult={...executed,intendedQuantity,revalidatedQuantity:plan.totalQuantity,unfulfilledQuantity,completeIntent:unfulfilledQuantity===0&&executed.fullySuccessful};
      const result=copyResult(this.lastResult);this.finish(plan.totalQuantity===0?"no_stock_or_capacity":null);return result;
    }catch(e){this.finish("transaction_conflict");throw e;}
  }
  public advanceTo(targetMinute:number):PlayerRestockResult|null{
    if(!int(targetMinute,this.lastProcessedMinute))throw Error("PLAYER_WORK_INVALID_ADVANCE");
    if(this.spatial.isPaused()&&targetMinute!==this.lastProcessedMinute)throw Error("PLAYER_WORK_PAUSED_CLOCK");
    let completed:PlayerRestockResult|null=null;
    while(this.lastProcessedMinute<targetMinute){
      this.lastProcessedMinute++;
      if(!this.active)continue;
      const guard=this.guardJob();if(guard){this.finish(guard);continue;}
      if(this.phase==="loading"){
        const where=this.atAccess("warehouse");
        if(where){this.finish(where);continue;}
        if(--this.remainingMinutes===0)this.phase="carrying";
      }else if(this.phase==="shelving"){
        const where=this.atAccess("shelf",this.active.shelfContainerId);
        if(where){this.phase="carrying";this.remainingMinutes=0;this.blockedReason=where;continue;}
        if(--this.remainingMinutes===0)completed=this.commitTrip();
      }
    }
    return completed;
  }
  public exportSnapshot():PlayerWorkSnapshot{return {schemaVersion:1,actorId:PLAYER_WORK_ACTOR_ID,phase:this.phase,
    active:this.active?copyJob(this.active):null,remainingMinutes:this.remainingMinutes,lastProcessedMinute:this.lastProcessedMinute,nextRestockSequence:this.nextRestockSequence};}
  /** Composite restore should require an already restored matching shared lease; standalone fixtures can reclaim. */
  public restoreSnapshot(raw:unknown,requireExistingClaim=false):void{
    const fail=(why:string):never=>{throw Error("INVALID_PLAYER_WORK_SNAPSHOT:"+why);};
    if(this.active)fail("restore_busy");
    if(!plain(raw)||!exact(raw,ROOT_KEYS)||raw.schemaVersion!==1||raw.actorId!==PLAYER_WORK_ACTOR_ID||!PHASES.includes(raw.phase as PlayerWorkPhase)
      ||!int(raw.nextRestockSequence,1)||!int(raw.lastProcessedMinute,0)||!int(raw.remainingMinutes,0,2))return fail("header");
    const s=raw as unknown as PlayerWorkSnapshot,high=this.transactionSequenceHighWater();
    if(s.nextRestockSequence<=high)fail("sequence");
    if(s.phase==="idle"){
      if(s.active!==null||s.remainingMinutes!==0)fail("idle");
    }else{
      const j=s.active;
      if(!plain(j)||!exact(j,JOB_KEYS)||typeof j.jobId!=="string"||j.jobId!=="player_work_"+(s.nextRestockSequence-1)||s.nextRestockSequence<2
        ||j.resourceKey!==this.resourceKey()||j.warehouseId!==this.shop().warehouseContainerId||typeof j.shelfContainerId!=="string"||!this.validShelf(j.shelfContainerId)
        ||(j.planKind!=="manual"&&j.planKind!=="automatic")||j.layoutStamp!==this.layoutStamp()||!Array.isArray(j.intentLines)||j.intentLines.length<1||j.intentLines.length>PLAYER_RESTOCK_BATCH_SIZE)return fail("job");
      const ids=new Set<string>();let sum=0;
      for(const l of j.intentLines){
        if(!plain(l)||!exact(l,["itemId","quantity"])||typeof l.itemId!=="string"||ids.has(l.itemId)||!this.economy.isShelfItemAllowed(j.shelfContainerId,l.itemId)||!int(l.quantity,1,PLAYER_RESTOCK_BATCH_SIZE))return fail("intent");
        ids.add(l.itemId);sum+=l.quantity;
      }
      if(sum>PLAYER_RESTOCK_BATCH_SIZE||this.economy.exportSnapshot().transactions.some(t=>t.transactionId.startsWith("transfer:"+j.jobId+":transfer:")))return fail("batch_or_committed");
      if(s.phase==="carrying"?s.remainingMinutes!==0:s.remainingMinutes<1||s.remainingMinutes>2)return fail("duration");
      const location=s.phase==="loading"?this.atAccess("warehouse"):s.phase==="shelving"?this.atAccess("shelf",j.shelfContainerId):this.geometry().reason;
      if(location!==null)return fail("location");
      const owns=this.claims.owns(j.resourceKey,PLAYER_WORK_ACTOR_ID,j.jobId,j.shelfContainerId);
      if(!owns&&(requireExistingClaim||!this.claims.tryClaim(j.resourceKey,PLAYER_WORK_ACTOR_ID,j.jobId,j.shelfContainerId)))return fail("lease");
    }
    this.phase=s.phase;this.active=s.active?copyJob(s.active):null;this.remainingMinutes=s.remainingMinutes;this.lastProcessedMinute=s.lastProcessedMinute;this.nextRestockSequence=s.nextRestockSequence;this.blockedReason=null;this.lastResult=null;
  }
}

import type {CustomerConsultationService} from "../customer/CustomerConsultationService";
import type {TransferStockCommand} from "../../domain/shop/ShopState";
import type { GameConfigRegistry } from "../../domain/config/ConfigRegistry";
import type { ShopEconomy } from "../../domain/shop/ShopEconomy";
import { buildStoreAccessNavigation, isSegmentClearOfRects, validateStoreLayoutAccessibility } from "../../domain/layout/StoreAccessibility";
import type { GameSession } from "../session/GameSession";
import type { WorldNavigation } from "../world/WorldNavigation";
import type { StoreLayoutService } from "../layout/StoreLayoutService";
import type { CheckoutService } from "../shop/CheckoutService";
import type { EmployeeWorkRoster } from "../employee/EmployeeWorkRoster";
import type { EmployeeSnapshot } from "../employee/EmployeeAutomation";
import { PlayerWorkService, type PlayerRestockLine, type PlayerWorkOutcome } from "./PlayerWorkService";
import { WorkClaims } from "./WorkClaims";

export type ManualWorkMode = "manual-work-v1";
export const MANUAL_WORK_MAIN_KEY = "town_shop.save.manual-work.main.v1";
export const MANUAL_WORK_BACKUP_KEY = "town_shop.save.manual-work.backup.v1";
export const SOLO_START_MAIN_KEY = "town_shop.save.solo-start.main.v1";
export const SOLO_START_BACKUP_KEY = "town_shop.save.solo-start.backup.v1";
export const RESTOCK_WORK_PHASES:readonly string[] = ["to_storage","loading","to_shelf","shelving"];
export interface EmployeeRestockLane {
  registerActor(id:string):boolean;
  tryClaim(id:string,target:string,minute:number):boolean;
  owns(id:string,target:string):boolean;
  markProgress(id:string,target:string,minute:number):void;
  release(id:string,minute:number):void;
}
export type ManualWorkOutcome = PlayerWorkOutcome | {readonly ok:false; readonly reason:"checkout_busy"};
/** One shared restock lane. Checkout retains its existing authoritative operator, not a second lease. */
export class ManualWorkRuntime {
  public readonly claims:WorkClaims;
  public readonly playerWork:PlayerWorkService;
  public readonly employeeLane:EmployeeRestockLane;
  private checkout:CheckoutService|null=null;
  private roster:EmployeeWorkRoster|null=null;
  private readonly resourceKey:string;
  public constructor(private readonly economy:ShopEconomy,private readonly config:GameConfigRegistry,private readonly session:GameSession,
    private readonly navigation:WorldNavigation,private readonly layout:StoreLayoutService,actorIds:readonly string[],minute:number){
    this.resourceKey="restock:"+economy.shopId;
    this.claims=new WorkClaims(["player",...actorIds]);
    const owns=(id:string,target:string|undefined)=>{const c=this.claims.resourceClaim(this.resourceKey);return !!c&&c.actorId===id&&c.role==="restock"&&c.targetId===target;};
    const acquire=(id:string,target:string,at:number)=>{
      const t=this.session.getTime();if(this.session.isPaused()||(id==="player"&&(at!==t.dayIndex*1440+t.minuteOfDay)))return false;
      if(!this.config.getShop(this.economy.shopId).shelfContainerIds.includes(target)||this.checkout?.getOperatorId()===id)return false;
      const result=this.claims.tryClaim(id,{role:"restock",jobKey:this.resourceKey,targetId:target,availableSinceMinute:at,deadlineMinute:null},at);
      if(!result.ok)return false;
      return this.claims.markEngaged(id,this.resourceKey,at);
    };
    this.playerWork=new PlayerWorkService(economy,config,{
      getLocation:()=>navigation.getLocationSnapshot(),getDefinition:()=>layout.getDefinition(),getSnapshot:()=>layout.getSnapshot(),isPaused:()=>session.isPaused()
    },{
      tryClaim:(_r,id,_job,target)=>!!target&&acquire(id,target,this.playerWork.getCurrentMinute()),
      owns:(_r,id,_job,target)=>owns(id,target),
      release:(_r,id,_job,target)=>{if(owns(id,target))this.claims.release(id,this.resourceKey,this.playerWork.getCurrentMinute(),true);}
    },minute);
    this.employeeLane={
      registerActor:id=>this.claims.hasActor(id)||this.claims.registerActor(id),
      tryClaim:acquire, owns:(id,target)=>owns(id,target),
      markProgress:(id,target,at)=>{if(owns(id,target))this.claims.markProgress(id,this.resourceKey,at);},
      release:(id,at)=>{const c=this.claims.resourceClaim(this.resourceKey);if(c?.actorId===id)this.claims.release(id,this.resourceKey,at,true);}
    };
    this.navigation.setWorkGuard(()=>this.canMovePlayer(),()=>this.canExitStore());
    this.economy.setPhysicalTransferGuard(command=>this.canTransfer(command));
  }
  private canTransfer(command:TransferStockCommand):boolean{
    const claim=this.claims.resourceClaim(this.resourceKey);
    if(!claim||claim.targetId!==command.toContainerId||command.fromContainerId!==this.config.getShop(this.economy.shopId).warehouseContainerId||command.shopId!==this.economy.shopId)return false;
    if(claim.actorId==="player"){
      const view=this.playerWork.getView(),job=view.active;
      return view.phase==="shelving"&&view.remainingMinutes===0&&!!job&&command.transferId.startsWith(job.jobId+":transfer:")&&job.intentLines.some(l=>l.itemId===command.itemId&&command.quantity<=l.quantity);
    }
    const state=this.roster?.getAutomation(claim.actorId)?.exportSnapshot(),work=state?.work;
    return state?.task==="restock"&&state.onDuty&&work?.phase==="shelving"&&work.remainingMinutes===0&&work.targetShelfId===claim.targetId&&
      command.transferId.startsWith("employee_"+claim.actorId+"_"+(state.nextRestockSequence-1)+":transfer:");
  }
  public attachCheckout(checkout:CheckoutService,roster:EmployeeWorkRoster):void{this.checkout=checkout;this.roster=roster;}
  public bindSoloConsultations(service:CustomerConsultationService):void{
    service.setPhysicalActorGuards(
      id=>{const worker=this.roster?.getAutomation(id);return !!worker&&worker.isOnDuty()&&worker.getTask()==="consultation";},
      (id,requestId,minute,position)=>{
        if(this.session.isPaused())return false;
        if(id==="player"){
          const current=this.navigation.getLocationSnapshot(),t=this.session.getTime();
          return this.canExitStore()&&current.regionId==="scene_shop"&&minute===t.dayIndex*1440+t.minuteOfDay&&minute===this.playerWork.getCurrentMinute()&&
            Math.hypot(current.position.x-position.x,current.position.y-position.y)<1e-6;
        }
        const actor=this.roster?.getAutomation(id),work=actor?.getPresentationState().work;
        return !!actor&&actor.isOnDuty()&&actor.getTask()==="consultation"&&actor.getLastProcessedMinute()===minute&&work?.phase==="consultation_ready"&&work.targetConsultationRequestId===requestId&&Math.hypot(work.position.x-position.x,work.position.y-position.y)<1e-6;
      });
  }
  public atCheckout():boolean{
    const location=this.navigation.getLocationSnapshot();if(location.regionId!=="scene_shop")return false;
    const definition=this.layout.getDefinition(),snapshot=this.layout.getSnapshot(),region=this.config.getRegion("scene_shop");
    const access=definition.fixedRegions.find(r=>r.kind==="checkout")?.accessPoint;if(!access)return false;
    const nav=buildStoreAccessNavigation(snapshot,definition);
    const report=validateStoreLayoutAccessibility(snapshot,definition,{playerPosition:location.position,playerHalfWidth:region.collision.halfWidth,playerHalfHeight:region.collision.halfHeight});
    return report.ok&&!!report.checkoutReachCell&&Math.hypot(location.position.x-access.x,location.position.y-access.y)<=access.radius+1e-6&&isSegmentClearOfRects(location.position,access,nav.blockers,8);
  }
  public canEnterCheckout(id:string,minute:number):boolean{
    if(this.session.isPaused()||this.claims.activeClaim(id)!==null)return false;
    if(id==="player"){const t=this.session.getTime();return minute===t.dayIndex*1440+t.minuteOfDay&&minute===this.playerWork.getCurrentMinute()&&this.playerWork.getView().phase==="idle"&&this.atCheckout();}
    const automation=this.roster?.getAutomation(id),w=automation?.getPresentationState();
    return !!w&&automation?.getLastProcessedMinute()===minute&&w.onDuty&&w.task==="cashier"&&w.work?.phase==="cashier_ready";
  }
  public beginRestock(target:string,lines?:readonly PlayerRestockLine[]):ManualWorkOutcome{
    if(this.checkout?.getOperatorId()==="player")return {ok:false,reason:"checkout_busy"};
    return this.playerWork.beginRestock(target,lines);
  }
  public beginShelving():PlayerWorkOutcome{return this.playerWork.beginShelving();}
  public cancelRestock():boolean{return !this.session.isPaused()&&this.playerWork.cancel();}
  public enterCheckout():boolean{const t=this.session.getTime();return this.checkout?.enterStation(t.dayIndex*1440+t.minuteOfDay,"player")===true;}
  public requestCheckoutRelease():boolean{return !this.session.isPaused()&&this.checkout?.requestReleaseAfterCurrent("player")===true;}
  public cancelCheckout():boolean{return !this.session.isPaused()&&this.checkout?.leaveStation("player")===true;}
  public canMovePlayer():boolean{return this.playerWork.movementAllowed()&&this.checkout?.getOperatorId()!=="player";}
  public canExitStore():boolean{return this.playerWork.canLeaveStore()&&this.checkout?.getOperatorId()!=="player";}
  public canEditLayout():boolean{return this.canExitStore()&&!this.checkout?.isOccupied()&&this.claims.getClaims().length===0;}
  /** Same real minute as the runtime; never advance from a view. */
  public advanceTo(minute:number):void{
    this.playerWork.advanceTo(minute);
    const active=this.playerWork.getView().active;
    if(active)this.claims.markProgress("player",this.resourceKey,minute);
  }
  public assertCrossDomain(employees:readonly EmployeeSnapshot[],minute:number):void{
    const view=this.playerWork.getView();
    if(this.playerWork.getCurrentMinute()!==minute)throw Error("MANUAL_WORK_CLOCK");
    const claimant=this.claims.resourceClaim(this.resourceKey);
    for(const c of this.claims.getClaims()){
      if(c.jobKey!==this.resourceKey||c.role!=="restock"||c.phase!=="in_progress"||!this.config.getShop(this.economy.shopId).shelfContainerIds.includes(c.targetId))throw Error("MANUAL_WORK_INVALID_CLAIM");
    }
    if(view.active?(claimant?.actorId!=="player"||claimant.targetId!==view.active.shelfContainerId):claimant?.actorId==="player")throw Error("MANUAL_WORK_PLAYER_CLAIM_MISMATCH");
    for(const employee of employees){
      const work=employee.work,active=!!work&&RESTOCK_WORK_PHASES.includes(work.phase);
      if(active?(!employee.onDuty||employee.task!=="restock"||claimant?.actorId!==employee.employeeId||claimant.targetId!==work!.targetShelfId):claimant?.actorId===employee.employeeId)throw Error("MANUAL_WORK_EMPLOYEE_CLAIM_MISMATCH");
    }
    if(claimant&&claimant.actorId!=="player"&&!employees.some(e=>e.employeeId===claimant.actorId))throw Error("MANUAL_WORK_UNKNOWN_ACTOR");
    const batches=new Map<string,{target:string;quantity:number;items:Set<string>}>();
    for(const t of this.economy.exportSnapshot().transactions){
      if(t.type!=="transfer")continue;
      const player=/^transfer:player_work_[1-9]\d*:transfer:\d+$/.test(t.transactionId);
      const employee=employees.some(e=>{const prefix="transfer:employee_"+e.employeeId+"_";return t.transactionId.startsWith(prefix)&&/^[1-9]\d*:transfer:\d+$/.test(t.transactionId.slice(prefix.length));});
      if((!player&&!employee)||t.fromContainerId!==this.config.getShop(this.economy.shopId).warehouseContainerId||!this.config.getShop(this.economy.shopId).shelfContainerIds.includes(t.toContainerId)||t.quantity>12)throw Error("MANUAL_WORK_INVALID_TRANSFER_HISTORY");
      const match=/^(.*):transfer:(\d+)$/.exec(t.transactionId);
      if(!match||Number(match[2])>11)throw Error("MANUAL_WORK_INVALID_TRANSFER_HISTORY");
      const key=match[1]!,batch=batches.get(key)??{target:t.toContainerId,quantity:0,items:new Set<string>()};
      if(batch.target!==t.toContainerId||batch.items.has(t.itemId)||batch.quantity+t.quantity>12)throw Error("MANUAL_WORK_INVALID_TRANSFER_HISTORY");
      batch.quantity+=t.quantity;batch.items.add(t.itemId);batches.set(key,batch);
    }
    if(this.checkout?.getOperatorId()==="player"&&(!this.atCheckout()||view.phase!=="idle"))throw Error("MANUAL_WORK_PLAYER_CHECKOUT_POSITION");
  }
}

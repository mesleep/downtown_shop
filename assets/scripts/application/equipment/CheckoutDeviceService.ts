import type {GameConfigRegistry} from "../../domain/config/ConfigRegistry";
import type {ShopEconomy} from "../../domain/shop/ShopEconomy";
import {getCheckoutDeviceSlotId} from "../../domain/shop/CheckoutDeviceCatalog";
import type {GameSession} from "../session/GameSession";
import type {CheckoutService} from "../shop/CheckoutService";
import type {ManualWorkRuntime} from "../work/ManualWorkRuntime";
import type {StoreLayoutService} from "../layout/StoreLayoutService";
import type {GameTime} from "../../domain/time/GameTime";
export interface CheckoutDeviceQuote{
 readonly equipmentId:string;readonly slotId:string;readonly priceCents:number;readonly walletCents:number;readonly remainingCents:number;
 readonly recommendedReserveCents:number;readonly belowReserve:boolean;readonly installed:boolean;readonly eligible:boolean;readonly reasons:readonly string[];
 readonly cashServiceMinutes:number;readonly scanServiceMinutes:number;
}
/** A single real fixed-counter attachment, legal only at a released physical counter. */
export class CheckoutDeviceService{
 public constructor(private readonly config:GameConfigRegistry,private readonly economy:ShopEconomy,private readonly session:GameSession,
  private readonly layout:StoreLayoutService,private readonly checkout:CheckoutService,private readonly manual:ManualWorkRuntime,private readonly getOperatingMinute:()=>number){
   if(!config.getEquipmentGrowthCatalog())throw Error("EQUIPMENT_GROWTH_MODE_REQUIRED");
   const slot=this.currentSlot();
   if(!slot||economy.getInstalledCheckoutDevices().some(d=>d.slotId!==slot))throw Error("EQUIPMENT_INVALID_COMMITTED_HOST");
   economy.bindCheckoutDeviceInstallationGuard((command,time)=>command.slotId===this.currentSlot()&&this.safetyReasons(time).length===0);
 }
 private currentSlot():string|null{
   const expected=getCheckoutDeviceSlotId(this.config),hosts=this.layout.getDefinition().fixedRegions.filter(r=>r.kind==="checkout");
   const slot=hosts.length===1?hosts[0]!.id+":payment_terminal":null;
   return expected===slot&&!!this.layout.getInteriorAccessibilityReport().checkoutReachCell?slot:null;
 }
 private safetyReasons(time:GameTime):string[]{
   const reasons:string[]=[],minute=time.dayIndex*1440+time.minuteOfDay,actual=this.session.getTime();
   if(this.session.isPaused())reasons.push("游戏暂停中，请返回现场操作。");
   if(minute!==actual.dayIndex*1440+actual.minuteOfDay||this.getOperatingMinute()!==minute||this.manual.playerWork.getCurrentMinute()!==minute||this.manual.scheduler?.getLastProcessedMinute()!==minute)reasons.push("游戏时间尚未同步。");
   if(!this.currentSlot()||!this.manual.atCheckout())reasons.push("请前往实际收银台。");
   if(this.layout.getDraft())reasons.push("请先结束装修草稿。");
   if(this.manual.playerWork.getView().phase!=="idle"||this.manual.claims.activeClaim("player"))reasons.push("请先完成当前工作。");
   const key="checkout:"+this.economy.shopId;
   if(!this.checkout.canReconfigureAtMinute(minute)||this.manual.claims.resourceClaim(key)||this.manual.scheduler?.exportSnapshot().pendingPlayerRequest?.jobKey===key)reasons.push("请先完成当前收银及安全交接，柜台必须空闲。");
   return reasons;
 }
 public quote():CheckoutDeviceQuote{
   const catalog=this.config.getEquipmentGrowthCatalog()!,device=catalog.checkoutDevice,wallet=this.economy.getWalletBalanceCents(),remaining=wallet-device.priceCents,
    installed=this.economy.isCheckoutDeviceInstalled(device.equipmentId),reasons=this.safetyReasons(this.session.getTime());
   if(installed)reasons.push("已安装扫码设备。");
   if(remaining<0)reasons.push("钱包资金不足。");
   const rules=this.config.getCheckoutRules();
   return {equipmentId:device.equipmentId,slotId:getCheckoutDeviceSlotId(this.config)!,priceCents:device.priceCents,walletCents:wallet,remainingCents:remaining,
    recommendedReserveCents:catalog.recommendedReserveCents,belowReserve:remaining<catalog.recommendedReserveCents,installed,eligible:reasons.length===0,reasons,
    cashServiceMinutes:rules.cashServiceMinutes,scanServiceMinutes:rules.scanServiceMinutes};
 }
 public purchase(purchaseId:string,slotId=this.quote().slotId,equipmentId=this.quote().equipmentId){
   return this.economy.purchaseCheckoutDevice({purchaseId,shopId:this.economy.shopId,equipmentId,slotId},this.session.getTime());
 }
}

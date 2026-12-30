import {it} from "vitest";
import {GameRuntime} from "../../../assets/scripts/bootstrap/GameRuntime";
import {readProductionConfigRaw} from "../../fixtures/config/ProductionConfigFixture";
import {buildGameConfigRegistry} from "../../../assets/scripts/domain/config/ConfigValidator";
import {planAutomaticRestock} from "../../../assets/scripts/application/shop/AutomaticRestockPlanner";
import {ExecuteAutomaticRestock} from "../../../assets/scripts/application/shop/ExecuteAutomaticRestock";
it.runIf(process.env.AUDIT_041_FREEDOM==="1")("real checkout and cash in protected travel/exploration windows",()=>{
 for(const seed of [2654435769,3001,8009]){
 const raw=readProductionConfigRaw(),collections=new Map(raw.collections),balance:any=collections.get("balance"),staff:any=collections.get("employees"),finance:any=collections.get("finance_rules"),spawn:any=collections.get("customer_spawn_rules");
 balance.balance.initialRandomSeed=seed;balance.balance.initialFundsCents=12000;
 staff.employees[0].workStartMinuteOfDay=780;staff.employees[0].workEndMinuteOfDay=960;finance.employeeDailyWageCents=250;spawn.visitEndMinuteOfDay=960;
 const cfg=buildGameConfigRegistry(raw.manifest,collections),r=GameRuntime.createNewFromConfig(cfg,undefined,undefined,undefined,"coarse80-v1","physical-v1","crowd-v1","management-v1","prepared-food-v1"),e=r.economy,shop=cfg.getPrimaryShop(),items=cfg.getItems();const employeeId=r.employeeAutomation.definition.id;
 let seq=0,min=12000,partial=0,denied=0,dayRows:any[]=[],lastStats=r.customerSimulation.getOperatingStatistics();
 function cash(){min=Math.min(min,e.getWalletBalanceCents());}
 function stock(){let avail=e.getWalletBalanceCents(),free=e.getContainerCapacity(shop.warehouseContainerId)-e.getWarehouseTotalQuantity(),need=0;const lines:{itemId:string,quantity:number}[]=[];
 for(const item of items){const current=[shop.warehouseContainerId,...shop.shelfContainerIds].reduce((sum,id)=>sum+(e.getInventoryRecord(id,item.id)?.quantity??0),0),want=Math.max(0,3-current),qty=Math.min(want,free,Math.floor(avail/item.basePurchasePriceCents));need+=want;if(qty){lines.push({itemId:item.id,quantity:qty});free-=qty;avail-=qty*item.basePurchasePriceCents;}}
 const n=lines.reduce((a,x)=>a+x.quantity,0);if(n<need)partial++;if(n===0&&need>0)denied++;
 if(n)e.purchaseStock({purchaseId:"freedom-"+(++seq),shopId:e.shopId,supplierId:"supplier_market",lines},r.session.getTime());cash();return n;}
 function restock(){const plan=planAutomaticRestock(e,r.config,e.shopId,"keep");if(!plan.totalQuantity)return 0;return new ExecuteAutomaticRestock(e,r.config).execute(plan,"freedom-"+(++seq)).restockedQuantity;}
 for(let d=0;d<7;d++){
 const s=d*1440+480,end=d*1440+1200;if(d){r.session.advanceGameMinutes(s-(d-1)*1440-1200);r.advanceOperatingTo(s);cash();}
 let job:{start:number,bought:boolean}|null={start:s,bought:false},middayPending=true,loadUntil=0,nextRefill=s+60;
 let tripMin=0,loadMin=0,trips=1,freeMin=0,playerAt=0,employeeAt=0,exploreQueue=0,exploreBusy=0,exploreServed=0,exploreRevenue=0,explorePurchases=0,ordinaryRefillUnits=0,queuePeak=0,overrun=0;
 const travel=(m:number)=>!!job&&m>=job.start&&m<job.start+35;
 for(let m=s+1;m<=end;m++){
  const tod=m%1440,p=r.checkoutService.getView(),wantsMidday=middayPending&&tod>=660&&tod<=720;
  if(middayPending&&tod>720)middayPending=false;
  // Only begin trips or restock when player can physically leave station without cancelling a live order.
  if(wantsMidday&&!job&&m>loadUntil&&!p.busy){if(p.occupiedBy==="player")r.checkoutService.leaveStation("player");job={start:m-1,bought:false};middayPending=false;trips++;}
  if(tod<765&&!job&&m>loadUntil&&m>=nextRefill&&!p.busy){nextRefill=m+60;if(e.getWarehouseTotalQuantity()>0){if(p.occupiedBy==="player")r.checkoutService.leaveStation("player");loadUntil=m+7;}}
  const unavailable=travel(m)||m<=loadUntil||!!job||tod>=765;
  if(unavailable&&p.occupiedBy==="player"&&!p.busy)r.checkoutService.leaveStation("player");
  else if(!unavailable&&!p.stationOccupied)r.checkoutService.enterStation(m-1,"player");
  const before=r.checkoutService.getView();
  if(job&&m<=job.start+35){tripMin++;if(before.occupiedBy==="player")throw Error("PLAYER_AT_CASHIER_DURING_TRAVEL");}
  if(m<=loadUntil){loadMin++;if(before.occupiedBy==="player")throw Error("PLAYER_AT_CASHIER_DURING_LOAD");}
  r.session.advanceGameMinutes(1);r.advanceOperatingTo(m);cash();
  if(job&&m===job.start+20){if(tod>=780)throw Error("PURCHASE_DURING_EXPLORATION");stock();job.bought=true;}
  if(job&&m===job.start+35){if(!job.bought)throw Error("NO_ACTUAL_MARKET_PURCHASE_ACTION");job=null;loadUntil=m+8;}
  if(loadUntil>0&&m===loadUntil){if(tod>=780)throw Error("REFILL_DURING_EXPLORATION");ordinaryRefillUnits+=restock();}
  const v=r.checkoutService.getView(),q=r.customerSimulation.getQueueEntries();
  if(tod<780&&v.occupiedBy==="player")playerAt++;
  if(tod>=780&&tod<960){
   if(v.occupiedBy==="player"||job||m<=loadUntil){overrun++;}
   else{freeMin++;if(v.occupiedBy===employeeId)employeeAt++;if(v.busy&&v.occupiedBy===employeeId)exploreBusy++;exploreQueue+=q.length;queuePeak=Math.max(queuePeak,q.length);}
   const l=e.getLedgerEntries().filter(x=>x.gameTime.dayIndex===d&&x.gameTime.minuteOfDay===tod);
   exploreServed+=l.filter(x=>x.type==="sale").length;exploreRevenue+=l.reduce((a,x)=>a+x.revenueCents,0);explorePurchases+=l.filter(x=>x.type==="purchase").length;
  }
 }
 const st=r.customerSimulation.getOperatingStatistics(),l=e.getLedgerEntries().filter(x=>x.gameTime.dayIndex===d),sum=(key:"revenueCents"|"costOfGoodsSoldCents"|"operatingExpenseCents")=>l.reduce((a,x)=>a+x[key],0);
 dayRows.push({day:d+1,cash:e.getWalletBalanceCents(),revenue:sum("revenueCents"),gross:sum("revenueCents")-sum("costOfGoodsSoldCents"),expense:sum("operatingExpenseCents"),arrivals:st.arrivals-lastStats.arrivals,served:st.served-lastStats.served,oos:st.leftByReason.out_of_stock-lastStats.leftByReason.out_of_stock,timeout:st.leftByReason.queue_timeout-lastStats.leftByReason.queue_timeout,interrupt:st.leftByReason.service_interrupted-lastStats.leftByReason.service_interrupted,trips,tripMin,loadMin,ordinaryRefillUnits,playerAt,employeeAt,freeMin,exploreQueue,queuePeak,exploreBusy,exploreServed,exploreRevenue,explorePurchases,overrun});lastStats=st;
 }
 console.log("FREE041",JSON.stringify({seed,min,partial,denied,dayRows,bills:r.operatingFinance.getBills().map(x=>({kind:x.kind,amount:x.amountCents,status:x.status}))}));
 }
},180000);

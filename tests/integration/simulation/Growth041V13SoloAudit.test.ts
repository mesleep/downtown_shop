import {it,expect} from "vitest";
import {GameRuntime} from "../../../assets/scripts/bootstrap/GameRuntime";
import {readProductionConfigRaw} from "../../fixtures/config/ProductionConfigFixture";
import {buildGameConfigRegistry} from "../../../assets/scripts/domain/config/ConfigValidator";
import {isWalkablePosition,type RegionDefinition} from "../../../assets/scripts/domain/world/RegionDefinition";
import type {WorldPosition} from "../../../assets/scripts/domain/world/WorldPosition";
import {findNearestInteractionTarget} from "../../../assets/scripts/application/world/InteractionTarget";
import {buildStoreAccessNavigation,validateStoreLayoutAccessibility,isSegmentClearOfRects} from "../../../assets/scripts/domain/layout/StoreAccessibility";
import {currentAbsMinute} from "../../fixtures/save/SaveRuntimeFixture";
type Bucket="procurement"|"haul_walk"|"loading"|"shelving"|"checkout_walk"|"checkout_active"|"checkout_wait"|"consult_walk"|"consult_service"|"free"|"off_hours";
const emptyBuckets=():Record<Bucket,number>=>({procurement:0,haul_walk:0,loading:0,shelving:0,checkout_walk:0,checkout_active:0,checkout_wait:0,consult_walk:0,consult_service:0,free:0,off_hours:0});
const distance=(a:WorldPosition,b:WorldPosition)=>Math.hypot(a.x-b.x,a.y-b.y);
const same=(a:WorldPosition,b:WorldPosition)=>a.x===b.x&&a.y===b.y;
function clear(region:RegionDefinition,a:WorldPosition,b:WorldPosition){const steps=Math.max(1,Math.ceil(distance(a,b)/4));for(let i=0;i<=steps;i++)if(!isWalkablePosition(region,{x:a.x+(b.x-a.x)*i/steps,y:a.y+(b.y-a.y)*i/steps}))return false;return true;}
function pathTo(region:RegionDefinition,current:WorldPosition,goal:(p:WorldPosition)=>boolean):WorldPosition[]{
 if(goal(current))return [];
 const grid=16,key=(x:number,y:number)=>x+":"+y,coordinates=new Map<string,WorldPosition>();
 for(let y=8;y<region.gridHeight*region.tileSize;y+=grid)for(let x=8;x<region.gridWidth*region.tileSize;x+=grid){const p={x,y};if(isWalkablePosition(region,p))coordinates.set(key(x,y),p);}
 const start=Array.from(coordinates.values()).sort((a,b)=>distance(a,current)-distance(b,current)).find(p=>clear(region,current,p));if(!start)throw Error("no nearest cell "+region.id);
 const queue=[start],prev=new Map<string,string|null>([[key(start.x,start.y),null]]);let last:WorldPosition|undefined;
 for(let i=0;i<queue.length;i++){const p=queue[i]!;if(goal(p)){last=p;break;}for(const [dx,dy] of [[16,0],[-16,0],[0,16],[0,-16]] as const){const n=coordinates.get(key(p.x+dx,p.y+dy));if(n&&!prev.has(key(n.x,n.y))&&clear(region,p,n)){prev.set(key(n.x,n.y),key(p.x,p.y));queue.push(n);}}}
 if(!last)throw Error("no actual path in "+region.id);
 let k:string|null=key(last.x,last.y);const path:WorldPosition[]=[];while(k!==null){path.push(coordinates.get(k)!);k=prev.get(k)??null;}path.reverse();
 // Compress straight safe segments to model continuous walking rather than reaccelerating on every cell.
 const reduced:WorldPosition[]=[];for(let i=0;i<path.length;i++){const a=path[i-1],b=path[i],c=path[i+1];if(a&&b&&c&&b.x-a.x===c.x-b.x&&b.y-a.y===c.y-b.y)continue;reduced.push(b!);}return reduced;
}
it.runIf(process.env.AUDIT_041_V13==="1"||process.env.AUDIT_041_V16==="1"||process.env.AUDIT_044_V19==="1")("real manual work, market trips, 7-day self-operation",async()=>{
 const daily=process.env.AUDIT_044_V19==="1";
 const independent=process.env.AUDIT_041_V16==="1"||daily;
 const noScan=daily&&process.env.AUDIT_044_NO_SCAN==="1",wholesaleBps=daily?Number(process.env.AUDIT_044_WHOLESALE_BPS??10000):10000,rentCents=daily?Number(process.env.AUDIT_044_RENT_CENTS??1000):1000,stockTarget=daily&&process.env.AUDIT_044_STOCK_FOOD_DRINKS==="1";
 const scanPrice=independent||process.env.AUDIT_041_V13_PRICE==="50"?5000:7000, reserve=5000;
 const seeds=process.env.AUDIT_041_V13_ONE==="1"?[2654435769]:[2654435769,3001,8009];
 for(const seed of seeds){
 const raw=readProductionConfigRaw(),collections=new Map(raw.collections),bal=collections.get("balance") as {balance:{initialRandomSeed:number;initialFundsCents:number}},growth=collections.get("growth_rules") as {rules:{upgradeCostCents:number;warehouseCapacityBonus:number;shelfCapacityBonus:number}[]};
 if(rentCents!==1000)(collections.get("finance_rules") as {dailyRentCents:number}).dailyRentCents=rentCents;
 if(wholesaleBps!==10000){const rawItems=collections.get("items") as {items:{basePurchasePriceCents:number;unlockShopLevel:number}[]};for(const item of rawItems.items)if(item.unlockShopLevel===1)item.basePurchasePriceCents=Math.max(1,Math.round(item.basePurchasePriceCents*wholesaleBps/10000));}
 bal.balance.initialRandomSeed=seed;bal.balance.initialFundsCents=12000;if(!independent){growth.rules[0]!.upgradeCostCents=scanPrice;growth.rules[0]!.warehouseCapacityBonus=0;growth.rules[0]!.shelfCapacityBonus=0;}
 const config=buildGameConfigRegistry(raw.manifest,collections),r=GameRuntime.createNewFromConfig(config,undefined,undefined,undefined,"coarse80-v1","physical-v1","crowd-v1","management-v1","prepared-food-v1","manual-work-v1","solo-start-v1",independent?"scheduled-work-v1":undefined,independent?"endurance-v1":undefined,independent?"equipment-growth-v1":undefined,undefined,undefined,daily?"daily-operations-v1":undefined),e=r.economy,shop=config.getPrimaryShop(),items=config.getItems().filter(x=>x.unlockShopLevel===1);
 const work=r.manualWork!,buckets=emptyBuckets(),dayRows:unknown[]=[],trips:{out:number;buy:number;back:number;quantity:number;cost:number}[]=[];
 let minimum=12000,dayMin=12000,firstEligible:number|null=null,firstAffordable:number|null=null,boughtAt:number|null=null,afterUpgrade:number|null=null,purchases=0,units=0,partial=0,denied=0,hauls=0,haulUnits=0,answered=0,previous=r.customerSimulation.getOperatingStatistics();
 const startWallet=e.getWalletBalanceCents();
 const actualRules=r.customerSimulation.getRegistry().config.spawnRules;
 if(independent){expect(actualRules.checkIntervalMinutes).toBe(20);expect(actualRules.spawnProbabilityBps).toBe(6500);expect(r.customerSimulation.getEffectiveActiveLimit()).toBe(3);}
 let peakActive=0,peakQueue=0,queuedMinutes=0,queueCustomerMinutes=0,employeeCheckoutMinutes=0;
 const minute=()=>currentAbsMinute(r);
 const cash=()=>{minimum=Math.min(minimum,e.getWalletBalanceCents());dayMin=Math.min(dayMin,e.getWalletBalanceCents());};
 const eligibility=()=>{
   if(boughtAt!==null)return;
   const ok=independent?purchases>0:e.getUpgradeQuote().eligible;if(ok&&e.getWalletBalanceCents()>=scanPrice&&firstEligible===null)firstEligible=minute();
   if(ok&&e.getWalletBalanceCents()>=scanPrice+reserve&&firstAffordable===null)firstAffordable=minute();
 };
 function advance(bucket:Bucket,ms?:number){
   const before=minute(),active=r.checkoutService.getActive(),operator=r.checkoutService.getOperatorId();
   if(ms===undefined)r.session.advanceGameMinutes(1);else r.session.advanceRealTime(ms);
   const now=minute();if(now===before)return;
   r.advanceOperatingTo(now);buckets[bucket==="checkout_wait"&&active?"checkout_active":bucket]+=now-before;cash();eligibility();
   const st=r.customerSimulation.getOperatingStatistics();
   if(active&&operator&&operator!=="player")employeeCheckoutMinutes+=now-before;
   peakActive=Math.max(peakActive,st.active);peakQueue=Math.max(peakQueue,st.waiting);queuedMinutes+=(st.waiting>0?now-before:0);queueCustomerMinutes+=st.waiting*(now-before);
 }
 function tick(n:number,bucket:Bucket){for(let i=0;i<n;i++)advance(bucket);}
 function walk(goal:(p:WorldPosition)=>boolean,bucket:Bucket){
   const region=r.navigation.getCurrentRegion(),p=r.navigation.getLocationSnapshot().position;
   const path=pathTo(region,p,goal);
   for(const point of path){
     r.navigation.resetPlayerMotion();
     for(let i=0;i<3000;i++){
       const a=r.navigation.getLocationSnapshot().position,d=distance(a,point);
       if(d<3.5)break;
       const ms=Math.round(Math.min(.08,Math.max(.02,d/140))*1000);
       r.navigation.movePlayer({x:(point.x-a.x)/d,y:(point.y-a.y)/d},ms/1000);
       advance(bucket,ms);
       if(i===2999)throw Error("blocked actual walk "+region.id+" "+JSON.stringify({a,point}));
     }
   }
   r.navigation.resetPlayerMotion();
   const actual=r.navigation.getLocationSnapshot().position;
   if(!goal(actual)&&!(path.length&&distance(actual,path[path.length-1]!)<4))throw Error("walk target invalid");
 }
 function walkCell(goal:WorldPosition,bucket:Bucket){walk(p=>same(p,goal)||distance(p,goal)<4,bucket);}
 function walkInteraction(id:string,bucket:Bucket){
   const region=r.navigation.getCurrentRegion();
   walk(p=>findNearestInteractionTarget(region,p)?.target.id===id,bucket);
   if(r.navigation.getNearbyInteraction()?.target.id!==id)throw Error("not physically by "+id);
 }
 async function exit(id:string){
   walkInteraction(id,"procurement");
   await r.navigation.transitionToExit(id,{loadScene:async()=>{}});
 }
 function drain(){
   if(r.checkoutService.getOperatorId()!=="player")return;
   expect(work.requestCheckoutRelease()).toBe(true);
   for(let i=0;i<60&&r.checkoutService.getOperatorId()==="player";i++)advance("checkout_wait");
   if(r.checkoutService.getOperatorId()!==null)throw Error("drain timed out");
 }
 function deficits(){return items.map(item=>({itemId:item.id,quantity:Math.max(0,(stockTarget&&["category_food","category_drinks"].includes(item.categoryId)?4:3)-[shop.warehouseContainerId,...shop.shelfContainerIds].reduce((n,id)=>n+(e.getInventoryRecord(id,item.id)?.quantity??0),0)),cost:item.basePurchasePriceCents})).filter(x=>x.quantity>0);}
 async function procure(){
   if(!deficits().length)return;drain();let t=minute();
   await exit("shop_to_street");await exit("street_to_market");walkInteraction("supplier_market","procurement");
   if(minute()-t<30)tick(30-(minute()-t),"procurement");
   const out=minute()-t;tick(5,"procurement");
   const desired=deficits();let free=e.getContainerCapacity(shop.warehouseContainerId)-e.getWarehouseTotalQuantity(),money=e.getWalletBalanceCents();
   const lines:{itemId:string;quantity:number}[]=[];
   for(const d of desired){const qty=Math.min(d.quantity,free,Math.floor(money/d.cost));if(qty>0){lines.push({itemId:d.itemId,quantity:qty});free-=qty;money-=qty*d.cost;}}
   const quantity=lines.reduce((a,b)=>a+b.quantity,0);let cost=0;
   expect(r.navigation.getCurrentRegion().id).toBe("scene_market");expect(r.navigation.getNearbyInteraction()?.target.id).toBe("supplier_market");
   if(!r.worldEvents.isSupplierAvailable("supplier_market")||quantity===0){denied++;}
   else{if(quantity<desired.reduce((n,x)=>n+x.quantity,0))partial++;const result=e.purchaseStock({purchaseId:"solo-audit-buy-"+(++purchases),shopId:e.shopId,supplierId:"supplier_market",lines},r.session.getTime());cost=result.totalCostCents;units+=quantity;cash();eligibility();}
   t=minute();await exit("market_to_street");await exit("street_to_shop");if(minute()-t<30)tick(30-(minute()-t),"procurement");
   expect(r.navigation.getCurrentRegion().id).toBe("scene_shop");
   trips.push({out,buy:5,back:minute()-t,quantity:cost?quantity:0,cost});
 }
 function stockPlan(){return work.playerWork.getAvailablePlans().find(p=>p.quantity>0);}
 function restock(){
   let plan=stockPlan();if(!plan)return;drain();
   for(let i=0;i<10&&plan;i++){
     const report=validateStoreLayoutAccessibility(r.storeLayout.getSnapshot(),r.storeLayout.getDefinition());
     walkCell(report.storageReachCell!,"haul_walk");
     if(daily){plan=stockPlan();if(!plan)break;}
     const start=work.beginRestock(plan.shelfContainerId);if(!start.ok)throw Error("restock failed "+start.reason);
     tick(2,"loading");expect(work.playerWork.getView().phase).toBe("carrying");
     walkCell(report.shelves.find(x=>x.containerId===plan!.shelfContainerId)!.reachCell!,"haul_walk");
     expect(work.beginShelving().ok).toBe(true);tick(2,"shelving");
     const result=work.playerWork.getView().lastResult;expect(result).not.toBeNull();
     hauls++;haulUnits+=result!.restockedQuantity;plan=stockPlan();
   }
 }
 function consult(){
   const nav=buildStoreAccessNavigation(r.storeLayout.getSnapshot(),r.storeLayout.getDefinition()),position=r.navigation.getLocationSnapshot().position;
   for(const target of r.consultationService.getPhysicalTargets()){
     const cell=nav.reachableCells.filter(c=>distance(c,target.position)<48&&isSegmentClearOfRects(c,target.position,nav.blockers,8)).sort((a,b)=>distance(a,position)-distance(b,position))[0];
     if(!cell||distance(position,cell)>190)continue;
     drain();walkCell(cell,"consult_walk");const result=r.answerPlayerConsultation(target.requestId);if(result){answered++;tick(1,"consult_service");}return;
   }
 }
 function stand(){if(daily)return;if(r.checkoutService.getOperatorId()==="player")return;const report=validateStoreLayoutAccessibility(r.storeLayout.getSnapshot(),r.storeLayout.getDefinition());walkCell(report.checkoutReachCell!,"checkout_walk");if(!work.enterCheckout()){advance("checkout_wait");expect(work.enterCheckout()).toBe(true);}}
 function maybeBuy(){if(noScan||daily&&!r.shopOperation.isClosed())return;if(boughtAt===null&&firstAffordable!==null&&e.getWalletBalanceCents()>=scanPrice+reserve&&(independent||e.getUpgradeQuote().eligible)){drain();if(independent){if(daily){const report=validateStoreLayoutAccessibility(r.storeLayout.getSnapshot(),r.storeLayout.getDefinition());walkCell(report.checkoutReachCell!,"checkout_walk");}for(let i=0;i<5&&!r.checkoutDevices!.quote().eligible;i++)advance("checkout_wait");if(!r.checkoutDevices!.quote().eligible)return;r.checkoutDevices!.purchase("solo-audit-real-scanner");expect(e.getShopLevel()).toBe(1);}else e.upgradeShop({upgradeId:"solo-audit-scan-proxy",shopId:e.shopId},r.session.getTime());boughtAt=minute();afterUpgrade=e.getWalletBalanceCents();cash();}}
 if(daily){expect(r.getEmployeeAutomations()).toHaveLength(1);expect(r.shopOperation.isClosed()).toBe(true);}else expect(r.getEmployeeAutomations()).toEqual([]);
 for(let day=0;day<7;day++){
   const start=day*1440+480,end=day*1440+1200;
   if(minute()<start)tick(start-minute(),"off_hours");
   const beforeBuckets={...buckets};dayMin=e.getWalletBalanceCents();peakActive=0;peakQueue=0;queuedMinutes=0;queueCustomerMinutes=0;employeeCheckoutMinutes=0;
   await procure();restock();consult();stand();if(daily)expect(r.reopenShop()).toBe(true);let midday=false,nextRefill=Math.floor(minute()/30)*30+30;
   while(minute()<end){
     if(!midday&&minute()>=day*1440+720){midday=true;await procure();restock();consult();stand();}
     if(minute()>=nextRefill){nextRefill=Math.floor(minute()/30)*30+30;if(stockPlan()){restock();consult();stand();}else if(!r.checkoutService.getActive()){consult();stand();}}
     maybeBuy();stand();advance(daily?"free":"checkout_wait");
   }
   drain();
   if(daily){
      expect(r.requestShopClosing()).toBe(true);
      for(let i=0;i<180&&!r.shopOperation.isClosed();i++)advance("off_hours");
      expect(r.shopOperation.isClosed()).toBe(true);
      if(!noScan&&boughtAt===null&&r.economy.getWalletBalanceCents()>=scanPrice+reserve){
        for(let i=0;i<30&&!r.getSleepQuote()?.eligible;i++)advance("off_hours");
        maybeBuy();
      }
      for(let i=0;i<40&&!r.getSleepQuote()?.eligible;i++)advance("off_hours");
      expect(r.getSleepQuote()?.eligible).toBe(true);
   }
   const st=r.customerSimulation.getOperatingStatistics(),ledger=e.getLedgerEntries().filter(x=>x.gameTime.dayIndex===day),sum=(key:"revenueCents"|"costOfGoodsSoldCents"|"operatingExpenseCents")=>ledger.reduce((n,row)=>n+row[key],0);
   dayRows.push({employeeCheckoutMinutes,peakActive,peakQueue,queuedMinutes,queueCustomerMinutes,leftByReason:Object.fromEntries(Object.keys(st.leftByReason).map(k=>[k,st.leftByReason[k as keyof typeof st.leftByReason]-previous.leftByReason[k as keyof typeof st.leftByReason]])),day:day+1,end:minute(),cash:e.getWalletBalanceCents(),minimum:dayMin,revenue:sum("revenueCents"),cogs:sum("costOfGoodsSoldCents"),expense:sum("operatingExpenseCents"),arrivals:st.arrivals-previous.arrivals,served:st.served-previous.served,outOfStock:st.leftByReason.out_of_stock-previous.leftByReason.out_of_stock,timeout:st.leftByReason.queue_timeout-previous.leftByReason.queue_timeout,buckets:Object.fromEntries(Object.keys(buckets).map(k=>[k,buckets[k as Bucket]-beforeBuckets[k as Bucket]]))});previous=st;
   if(daily&&day<6){const report=r.sleepUntilNextMorning();buckets.off_hours+=report.minutesAdvanced;cash();}
 }
 if(daily){expect(r.employment!.getContracts()).toHaveLength(1);expect(r.employment!.getBills().length).toBeGreaterThan(0);}else{expect(r.employment!.getContracts()).toHaveLength(0);expect(r.employment!.getBills()).toHaveLength(0);}
 const ledger=e.getLedgerEntries(),sum=(key:"revenueCents"|"costOfGoodsSoldCents"|"operatingExpenseCents"|"cashDeltaCents")=>ledger.reduce((n,row)=>n+row[key],0);
 expect(startWallet+sum("cashDeltaCents")).toBe(e.getWalletBalanceCents());
 console.log(daily?"DAILY044V19":independent?"SOLO041V16":"SOLO041V13",JSON.stringify({...(daily?{noScan,wholesaleBps,rentCents,stockTarget,bills:r.operatingFinance.getBills(),contract:r.employment!.getContracts()[0]}:{}),flow:[actualRules.checkIntervalMinutes,actualRules.spawnProbabilityBps,r.customerSimulation.getEffectiveActiveLimit()],seed,scanPrice,reserve,minimum,finalCash:e.getWalletBalanceCents(),firstEligible,firstAffordable,boughtAt,afterUpgrade,purchases,units,partial,denied,hauls,haulUnits,answered,revenue:sum("revenueCents"),cogs:sum("costOfGoodsSoldCents"),expense:sum("operatingExpenseCents"),cashDelta:sum("cashDeltaCents"),sales:ledger.filter(x=>x.type==="sale").length,buckets,trips,dayRows}));
 }
},180000);

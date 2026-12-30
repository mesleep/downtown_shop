import {it} from "vitest";
import {GameRuntime} from "../../../assets/scripts/bootstrap/GameRuntime";
import {readProductionConfigRaw} from "../../fixtures/config/ProductionConfigFixture";
import {buildGameConfigRegistry} from "../../../assets/scripts/domain/config/ConfigValidator";
import {planAutomaticRestock} from "../../../assets/scripts/application/shop/AutomaticRestockPlanner";
import {ExecuteAutomaticRestock} from "../../../assets/scripts/application/shop/ExecuteAutomaticRestock";
// Explicitly opt in: 54 x 7 real game days; not a default regression test.
it.runIf(process.env.AUDIT_041 === "1")("seven-day real v11 sensitivity",()=>{
 const focus=process.env.AUDIT_041_FOCUS==="1";
 const seeds=[2654435769,3001,8009],pairs:readonly (readonly [number,number])[]=focus?[[12000,7000],[12000,8000],[15000,9000]]:[[10000,3000],[12000,4500],[15000,5000]],strategies=["normal","conservative","poor"] as const;
 for(const mode of ["employee","solo_proxy"] as const)for(const strategy of strategies)for(const [funds,price] of pairs)for(const seed of seeds){
 if(focus&&!(mode==="solo_proxy"&&strategy!=="poor"||mode==="employee"&&strategy==="poor"&&price===7000))continue;
 const raw=readProductionConfigRaw(),collections=new Map(raw.collections),bal:any=collections.get("balance"),growth:any=collections.get("growth_rules"),finance:any=collections.get("finance_rules");
 bal.balance.initialRandomSeed=seed;bal.balance.initialFundsCents=funds;growth.rules[0].upgradeCostCents=price;growth.rules[0].warehouseCapacityBonus=0;growth.rules[0].shelfCapacityBonus=0;
 if(mode==="solo_proxy"){finance.employeeDailyWageCents=1;const employees:any=collections.get("employees");employees.employees[0].defaultTask="idle";}
 const config=buildGameConfigRegistry(raw.manifest,collections),r=GameRuntime.createNewFromConfig(config,undefined,undefined,undefined,"coarse80-v1","physical-v1","crowd-v1","management-v1","prepared-food-v1");
 const economy=r.economy,items=config.getItems().filter(x=>x.unlockShopLevel===1),shop=config.getPrimaryShop();
 let firstBuy:null|number=null,afterBuy:null|number=null,firstEligible:null|number=null,minimum=funds,shortPurchase=0,deniedPurchase=0,totalOrdered=0,sequence=0,dayRows:any[]=[],lastSale="",busy=0,waitsPre:number[]=[],waitsPost:number[]=[],servicePre:number[]=[],servicePost:number[]=[],offUntil=0,absence=0,stockUnits=0;
 const reserve=focus||strategy==="conservative"?5000:4000,target=strategy==="normal"?5:3;
 const total=(id:string)=>[shop.warehouseContainerId,...shop.shelfContainerIds].reduce((sum,c)=>(economy.getInventoryRecord(c,id)?.quantity??0)+sum,0);
 function checkCash(){minimum=Math.min(minimum,economy.getWalletBalanceCents());}
 function buy(){let available=economy.getWalletBalanceCents(),free=economy.getContainerCapacity(shop.warehouseContainerId)-economy.getWarehouseTotalQuantity();const lines:{itemId:string,quantity:number}[]=[];let desired=0;for(const item of items){const need=Math.max(0,target-total(item.id));desired+=need;const qty=Math.min(need,free,Math.floor(available/item.basePurchasePriceCents));if(qty>0){free-=qty;available-=qty*item.basePurchasePriceCents;lines.push({itemId:item.id,quantity:qty});}}
 const bought=lines.reduce((a,x)=>a+x.quantity,0);if(desired>bought)shortPurchase++;if(desired>0&&bought===0)deniedPurchase++;if(bought){economy.purchaseStock({purchaseId:"audit-"+(++sequence),shopId:economy.shopId,supplierId:"supplier_market",lines},r.session.getTime());stockUnits+=bought;totalOrdered+=bought;checkCash();return true;}return false;}
 function refill(){const plan=planAutomaticRestock(economy,r.config,economy.shopId,"keep");if(!plan.totalQuantity)return false;new ExecuteAutomaticRestock(economy,r.config).execute(plan,"audit-r-"+(++sequence));return true;}
 let prev=r.customerSimulation.getOperatingStatistics();
 for(let day=0;day<7;day++){
 const start=day*1440+480,end=day*1440+1200;
 if(day){r.session.advanceGameMinutes(start-((day-1)*1440+1200));r.advanceOperatingTo(start);checkCash();}
 if(strategy!=="poor"||day%2===0){buy();refill();if(mode==="solo_proxy")offUntil=start+(strategy==="normal"?35:strategy==="conservative"?25:65);}
 let qPeak=0,qSum=0;
 for(let m=start+1;m<=end;m++){
 const tod=m%1440,vprev=r.checkoutService.getView();
 if(mode==="solo_proxy"){
   if(m<=offUntil){if(vprev.stationOccupied&&vprev.occupiedBy==="player"&&!vprev.busy)r.checkoutService.leaveStation("player");absence++;}
   else if(m<end-15&&!vprev.stationOccupied)r.checkoutService.enterStation(m-1,"player");
   else if(m>=end-15&&vprev.occupiedBy==="player"&&!vprev.busy)r.checkoutService.leaveStation("player");
 }
 r.session.advanceGameMinutes(1);r.advanceOperatingTo(m);checkCash();
 const refillInterval=strategy==="normal"?15:strategy==="conservative"?30:60;
 if(tod===720&&strategy==="conservative"){
   const did=buy();if(did&&mode==="solo_proxy")offUntil=Math.max(offUntil,m+25);
 }
 if(tod%refillInterval===0){const did=refill();if(did&&mode==="solo_proxy")offUntil=Math.max(offUntil,m+(strategy==="normal"?8:strategy==="conservative"?10:20));}
 const q=r.customerSimulation.getQueueEntries(),v=r.checkoutService.getView(),a=v.active;
 qPeak=Math.max(qPeak,q.length);qSum+=q.length;if(v.busy)busy++;
 if(a&&a.orderId!==lastSale){lastSale=a.orderId;const entry=q.find(x=>x.customerId===a.customerId),post=firstBuy!==null;(post?servicePost:servicePre).push(a.completesAtMinute-a.startedAtMinute);if(entry)(post?waitsPost:waitsPre).push(m-entry.joinedAtMinute);}
 if(firstEligible===null&&economy.getCompletedSales()>=3&&economy.getWalletBalanceCents()>=price)firstEligible=m;
 if(firstBuy===null&&economy.getCompletedSales()>=3&&economy.getWalletBalanceCents()>=price+reserve&&economy.getUpgradeQuote().eligible){economy.upgradeShop({upgradeId:"audit",shopId:economy.shopId},r.session.getTime());firstBuy=m;afterBuy=economy.getWalletBalanceCents();checkCash();}
 }
 const st=r.customerSimulation.getOperatingStatistics(),ledger=economy.getLedgerEntries().filter(x=>x.gameTime.dayIndex===day),sum=(key:"revenueCents"|"costOfGoodsSoldCents"|"operatingExpenseCents")=>ledger.reduce((a,x)=>a+x[key],0);
 dayRows.push({day:day+1,cash:economy.getWalletBalanceCents(),rev:sum("revenueCents"),gross:sum("revenueCents")-sum("costOfGoodsSoldCents"),expense:sum("operatingExpenseCents"),served:st.served-prev.served,arrivals:st.arrivals-prev.arrivals,oos:st.leftByReason.out_of_stock-prev.leftByReason.out_of_stock,timeout:st.leftByReason.queue_timeout-prev.leftByReason.queue_timeout,patience:st.leftByReason.patience_exhausted-prev.leftByReason.patience_exhausted,qPeak,qMean:qSum/720});prev=st;
 }
 const average=(a:number[])=>a.length?a.reduce((x,v)=>x+v,0)/a.length:null;
 console.info("EXP041",JSON.stringify({seed,mode,strategy,funds,price,reserve,firstEligible,firstBuy,afterBuy,minimum,shortPurchase,deniedPurchase,totalOrdered,busy,absence,preWait:average(waitsPre),postWait:average(waitsPost),preService:average(servicePre),postService:average(servicePost),preN:servicePre.length,postN:servicePost.length,dayRows}));
 }
},300000);

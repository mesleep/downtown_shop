import {it} from "vitest";
import {GameRuntime} from "../../../assets/scripts/bootstrap/GameRuntime";
import {readProductionConfigRaw} from "../../fixtures/config/ProductionConfigFixture";
import {buildGameConfigRegistry} from "../../../assets/scripts/domain/config/ConfigValidator";
import {planAutomaticRestock} from "../../../assets/scripts/application/shop/AutomaticRestockPlanner";
import {ExecuteAutomaticRestock} from "../../../assets/scripts/application/shop/ExecuteAutomaticRestock";
it.runIf(process.env.AUDIT_041_MULTIPATH==="1")("real v11 part time staffing and stock first",()=>{
 for(const mode of ["full","short","solo_proxy","short_stockfirst"] as const)for(const seed of [2654435769,3001,8009]){
 const raw=readProductionConfigRaw(),collections=new Map(raw.collections),bal:any=collections.get("balance"),finance:any=collections.get("finance_rules"),employees:any=collections.get("employees");
 bal.balance.initialRandomSeed=seed;bal.balance.initialFundsCents=12000;
 const short=mode==="short"||mode==="short_stockfirst",solo=mode==="solo_proxy";
 if(short){employees.employees[0].workStartMinuteOfDay=660;employees.employees[0].workEndMinuteOfDay=1020;finance.employeeDailyWageCents=500;}
 if(solo){employees.employees[0].defaultTask="idle";finance.employeeDailyWageCents=1;}
 const cfg=buildGameConfigRegistry(raw.manifest,collections),r=GameRuntime.createNewFromConfig(cfg,undefined,undefined,undefined,"coarse80-v1","physical-v1","crowd-v1","management-v1","prepared-food-v1"),e=r.economy,shop=cfg.getPrimaryShop(),items=cfg.getItems(),target=mode==="short_stockfirst"?5:3;
 const employeeId=r.employeeAutomation.definition.id;
 let seq=0,min=12000,offUntil=0,firstScan:null|number=null,firstExpansion:null|number=null,partial=0,denied=0,dayRows:any[]=[],prev=r.customerSimulation.getOperatingStatistics(),prevEntry="",starts:number[]=[],waits:number[]=[],occupancy={player:0,employee:0,unoccupied:0},busy={player:0,employee:0};
 const minCash=()=>{min=Math.min(min,e.getWalletBalanceCents());};
 function stock(){let available=e.getWalletBalanceCents(),free=e.getContainerCapacity(shop.warehouseContainerId)-e.getWarehouseTotalQuantity(),des=0;const lines:{itemId:string,quantity:number}[]=[];
 for(const item of items){const total=[shop.warehouseContainerId,...shop.shelfContainerIds].reduce((sum,id)=>sum+(e.getInventoryRecord(id,item.id)?.quantity??0),0);const n=Math.max(0,target-total);des+=n;const qty=Math.min(n,free,Math.floor(available/item.basePurchasePriceCents));if(qty>0){free-=qty;available-=qty*item.basePurchasePriceCents;lines.push({itemId:item.id,quantity:qty});}}
 const n=lines.reduce((sum,x)=>sum+x.quantity,0);if(n<des)partial++;if(n===0&&des>0)denied++;
 if(n)e.purchaseStock({purchaseId:"multi-"+(++seq),shopId:e.shopId,supplierId:"supplier_market",lines},r.session.getTime());minCash();return n>0;}
 function refill(){const plan=planAutomaticRestock(e,r.config,e.shopId,"keep");if(!plan.totalQuantity)return false;new ExecuteAutomaticRestock(e,r.config).execute(plan,"multi-"+(++seq));return true;}
 for(let day=0;day<7;day++){
 const s=day*1440+480,end=day*1440+1200;if(day){r.session.advanceGameMinutes(s-((day-1)*1440+1200));r.advanceOperatingTo(s);minCash();}
 stock();refill();offUntil=s+25;
 for(let m=s+1;m<=end;m++){
 const tod=m%1440,prev=r.checkoutService.getView();const playerWindow=(solo||short&&(tod<645||tod>1020))&&tod<1185&&m>offUntil;
 if(!playerWindow&&prev.occupiedBy==="player"&&!prev.busy)r.checkoutService.leaveStation("player");
 else if(playerWindow&&!prev.stationOccupied)r.checkoutService.enterStation(m-1,"player");
 r.session.advanceGameMinutes(1);r.advanceOperatingTo(m);minCash();
 if(tod===720){if(stock()&&(solo||short&&(tod<645||tod>1020)))offUntil=Math.max(offUntil,m+25);}
 if(tod%30===0&&refill()&&(solo||short&&(tod<645||tod>1020)))offUntil=Math.max(offUntil,m+10);
 const v=r.checkoutService.getView(),q=r.customerSimulation.getQueueEntries(),a=v.active,operator=v.occupiedBy==="player"?"player":v.occupiedBy===employeeId?"employee":"unoccupied";occupancy[operator]++;
 if(v.busy&&operator!=="unoccupied")busy[operator]++;
 if(a&&a.orderId!==prevEntry){prevEntry=a.orderId;starts.push(a.completesAtMinute-a.startedAtMinute);const p=q.find(x=>x.customerId===a.customerId);if(p)waits.push(m-p.joinedAtMinute);}
 if(firstScan===null&&e.getWalletBalanceCents()>=12000&&e.getCompletedSales()>=3)firstScan=m;
 if(firstExpansion===null&&e.getWalletBalanceCents()>=17000)firstExpansion=m;
 }
 const st=r.customerSimulation.getOperatingStatistics(),ledger=e.getLedgerEntries().filter(x=>x.gameTime.dayIndex===day),sum=(key:"revenueCents"|"costOfGoodsSoldCents"|"operatingExpenseCents")=>ledger.reduce((a,x)=>a+x[key],0);
 const bill=r.employment!.getContract(employeeId);dayRows.push({day:day+1,cash:e.getWalletBalanceCents(),rev:sum("revenueCents"),gross:sum("revenueCents")-sum("costOfGoodsSoldCents"),expense:sum("operatingExpenseCents"),served:st.served-prev.served,arrivals:st.arrivals-prev.arrivals,oos:st.leftByReason.out_of_stock-prev.leftByReason.out_of_stock,timeout:st.leftByReason.queue_timeout-prev.leftByReason.queue_timeout,interrupt:st.leftByReason.service_interrupted-prev.leftByReason.service_interrupted,lowWageDays:bill?.lowWageDays,status:bill?.status});prev=st;
 }
 const avg=(a:number[])=>a.length?a.reduce((x,v)=>x+v,0)/a.length:null;
 console.log("MULTI041",JSON.stringify({mode,seed,min,firstScan,firstExpansion,partial,denied,dayRows,occupancy,busy,meanWait:avg(waits),meanService:avg(starts),bills:r.operatingFinance.getBills().map(x=>({kind:x.kind,amount:x.amountCents,status:x.status}))}));
 }
},180000);

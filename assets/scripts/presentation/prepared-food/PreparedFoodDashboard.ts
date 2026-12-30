import type {PreparedFoodService,FoodSpatialPort,FoodVisitStatus} from "../../application/prepared-food/PreparedFoodService";
import type {ShopEconomy} from "../../domain/shop/ShopEconomy";
import type {GameConfigRegistry} from "../../domain/config/ConfigRegistry";

export type FoodDashboardSpatial = Pick<FoodSpatialPort,"getStations"|"getSeats"|"getWorkerOffers"> & {readonly getNominalSeats?:()=>number};
/** Read-only projection of committed facilities, stock, visits and ledger; never creates an order or mutates time. */
export function buildPreparedFoodDashboard(service:PreparedFoodService,economy:ShopEconomy,config:GameConfigRegistry,spatial:FoodDashboardSpatial,dayIndex:number){
  const stations=spatial.getStations().filter(s=>economy.isFoodStationContainer(s.containerId));
  const seats=spatial.getSeats(),availableSeats=service.getAvailableSeats().length;
  const nominal=spatial.getNominalSeats?.(),nominalSeats=typeof nominal==="number"&&Number.isSafeInteger(nominal)&&nominal>=seats.length?nominal:null;
  const stationIds=new Set(stations.map(s=>s.id)),workers=spatial.getWorkerOffers().filter(w=>stationIds.has(w.stationId));
  const uniqueWorkers=new Set(workers.map(w=>w.id)).size,workersAtPoint=new Set(workers.filter(w=>w.atWorkPoint).map(w=>w.id)).size;
  const warehouse=config.getShop(economy.shopId).warehouseContainerId;
  const menu=service.getMenuOptions().map(o=>{
    const ingredients=o.recipe.ingredients.map(i=>{const record=economy.getInventoryRecord(warehouse,i.itemId);return {name:config.getItem(i.itemId).name,available:record?record.quantity-record.reservedQuantity:0,perPortion:i.quantity};});
    return {id:o.recipe.id,name:o.recipe.name,priceCents:o.priceCents,portions:Math.min(...ingredients.map(i=>Math.floor(i.available/i.perPortion))),ingredients};
  });
  const counts:Record<FoodVisitStatus,number>={queued:0,cooking:0,ready:0,await_pickup:0,await_seat:0,walking_to_seat:0,dining:0,finished:0,cancelled:0};
  const visits=service.getVisits();visits.forEach(v=>counts[v.status]++);
  const activeVisits=visits.filter(v=>v.status!=="finished"&&v.status!=="cancelled").slice().sort((a,b)=>a.requestedAt-b.requestedAt||a.orderId.localeCompare(b.orderId)).map(v=>({...v,recipeName:menu.find(m=>m.id===v.recipeId)?.name??"热食",remainingMinutes:Math.ceil(v.remainingWorkBps/Math.max(1,workers.find(w=>w.id===v.workerId)?.efficiencyBps??10000))}));
  const mealOrders=new Set(economy.getFoodPreparations().map(p=>p.preparation.orderId));let foodRevenue=0,foodCost=0,foodWaste=0,soldMeals=0;
  economy.getLedgerEntries().filter(e=>e.gameTime.dayIndex===dayIndex).forEach(e=>{
    if(e.type==="sale"&&mealOrders.has(e.transactionId.slice("sale:".length))){foodRevenue+=e.revenueCents;foodCost+=e.costOfGoodsSoldCents;soldMeals++;}
    if(e.type==="food_waste"&&mealOrders.has(e.transactionId.slice("food_waste:".length)))foodWaste+=e.costOfGoodsSoldCents;
  });
  return {stations:stations.length,seats:seats.length,availableSeats,nominalSeats,workers:uniqueWorkers,workersAtPoint,menu,counts,activeVisits,foodRevenue,foodCost,foodWaste,soldMeals,shopNet:economy.getDailySummary(dayIndex).netProfitCents};
}

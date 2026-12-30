import { describe, expect, it } from "vitest";
import { TEST_GAME_CONFIG } from "../../fixtures/config/ProductionConfigFixture";
import { ShopEconomy } from "../../../assets/scripts/domain/shop/ShopEconomy";
import { FOOD_DRINK_ITEM, FOOD_TISSUE_ITEM, PREPARED_FOOD_CATEGORY, withPreparedFoodConfig, getFoodRecipe } from "../../../assets/scripts/domain/prepared-food/PreparedFoodCatalog";
import { PreparedFoodService, type FoodSpatialPort, type FoodStation, type FoodSeat, type FoodWorkerOffer } from "../../../assets/scripts/application/prepared-food/PreparedFoodService";
import type { StoreLayoutShelfSpecInput } from "../../../assets/scripts/domain/shop/ShopState";
import type { WorldPosition } from "../../../assets/scripts/domain/world/WorldPosition";

const config=withPreparedFoodConfig(TEST_GAME_CONFIG), shop=config.getPrimaryShop(), W=shop.warehouseContainerId;
const A="shop_shelf_daily", B="shop_shelf_snacks", S="shop_shelf_stationery";
const SPECS: readonly StoreLayoutShelfSpecInput[] = [
  {containerId:B,baseCapacity:8,allowedCategoryIds:[PREPARED_FOOD_CATEGORY]},
  {containerId:A,baseCapacity:8,allowedCategoryIds:[PREPARED_FOOD_CATEGORY]},
  {containerId:S,baseCapacity:40,allowedCategoryIds:null},
];
const minute=(n:number)=>({dayIndex:0,minuteOfDay:n});
const recipe=getFoodRecipe("recipe_oden");
const position = (x:number,y=0)=>({x,y});
const station1:FoodStation={id:"counter_a",containerId:A,orderPoint:position(20),workerPoint:position(30),pickupPoint:position(40)};
const station2:FoodStation={id:"counter_b",containerId:B,orderPoint:position(100),workerPoint:position(110),pickupPoint:position(120)};
const seat1:FoodSeat={id:"seat_1",position:position(60)};
const aisle=position(200);
const employee1:FoodWorkerOffer={id:"employee_one",stationId:station1.id,atWorkPoint:true,available:true,efficiencyBps:10000};
function createFixture(){
  const economy=ShopEconomy.createNew(config,shop.id,SPECS.map(s=>({...s,instanceId:s.containerId,catalogId:s.containerId,enforceCategories:s.allowedCategoryIds!==null,specCostCents:0})));
  economy.purchaseStock({purchaseId:"initial",shopId:shop.id,supplierId:"supplier_market",lines:[
    ...recipe.ingredients.map(x=>({...x,quantity:x.quantity*6})), {itemId:FOOD_DRINK_ITEM,quantity:10},{itemId:FOOD_TISSUE_ITEM,quantity:10},
  ]},minute(480));
  for(const itemId of [FOOD_DRINK_ITEM,FOOD_TISSUE_ITEM])economy.transferStock({transferId:itemId,shopId:shop.id,itemId,fromContainerId:W,toContainerId:S,quantity:10});
  const positions=new Map<string,WorldPosition>(); let stations=[station1,station2], seats=[seat1], workers:FoodWorkerOffer[]=[];
  const spatial:FoodSpatialPort={
    getStations:()=>stations,getSeats:()=>seats,getWorkerOffers:()=>workers,getCustomerPosition:id=>positions.get(id)??null,
    getAddonAccessPoints:id=>id===S?[aisle]:[],
  };
  const svc=new PreparedFoodService(config,economy,spatial,480);
  return {economy,svc,spatial,positions,setStations:(x:FoodStation[])=>{stations=x;},setSeats:(x:FoodSeat[])=>{seats=x;},setWorkers:(x:FoodWorkerOffer[])=>{workers=x;}};
}
const request=(customerId:string,stationId=station1.id,dineIn=false,patienceMinutes=20,budgetCents=2000)=>({customerId,stationId,recipeId:recipe.id,budgetCents,dineIn,patienceMinutes});
function paid(f:ReturnType<typeof createFixture>, customerId:string, at:number){
  const v=f.svc.getVisit(customerId)!;
  f.economy.beginServingOrder({orderId:v.orderId});
  f.economy.checkoutOrder({orderId:v.orderId},minute(at));
  expect(f.svc.notifyCheckout(customerId,at)).toBe(true);
}
function hashBps(text:string):number { let h=2166136261;for(let i=0;i<text.length;i++)h=Math.imul(h^text.charCodeAt(i),16777619)>>>0;return h%10000; }
const addonCustomer=Array.from({length:100},(_,i)=>"customer_"+i).find(id=>hashBps(id+"|drink")<7000&&hashBps(id+"|tissue")<4000)!;

describe("real prepared food worker / customer / seat service contracts",()=>{
  it("requires actual order point and at-station worker; FIFO, unique worker, real work duration and timeout",()=>{
    const f=createFixture();const a="customer_a", b="customer_b";
    expect(()=>f.svc.requestMeal(request(a),480)).toThrow();
    f.positions.set(a,station1.orderPoint); f.positions.set(b,station1.orderPoint);
    const before=f.economy.getInventoryValueCents();
    f.svc.requestMeal(request(a,station1.id,false,8),480);f.svc.requestMeal(request(b),480);
    f.setWorkers([{...employee1,atWorkPoint:false}]); f.svc.advanceTo(481);
    expect(f.svc.getVisit(a)?.status).toBe("queued");expect(f.economy.getFoodPreparations()).toHaveLength(0);
    f.setWorkers([employee1]);f.svc.advanceTo(482);
    expect(f.svc.getVisit(a)).toMatchObject({status:"cooking",startedAt:482,remainingWorkBps:30000,workerId:employee1.id});
    expect(f.svc.getVisit(b)?.status).toBe("queued");expect(f.economy.getInventoryValueCents()).toBe(before);
    f.svc.advanceTo(484);expect(f.svc.getReadyOrders()).toHaveLength(0);
    f.svc.advanceTo(485);expect(f.svc.getReadyOrders()).toHaveLength(1);
    expect(f.svc.getVisit(b)).toMatchObject({status:"cooking",startedAt:485});
    expect(f.svc.getReadyOrders()[0]?.customerId).toBe(a);
    f.svc.advanceTo(488);expect(f.svc.getVisit(a)).toMatchObject({status:"cancelled",reason:"timeout"});
    expect(f.economy.getFoodPreparation("food_order_"+a)?.status).toBe("cancelled");
    expect(f.svc.getReadyOrders().map(o=>o.customerId)).toEqual([b]);
  });
  it("one actual worker cannot be assigned two counters or work after leaving",()=>{
    const f=createFixture(); f.positions.set("one",station1.orderPoint);f.positions.set("two",station2.orderPoint);
    f.svc.requestMeal(request("one"),480);f.svc.requestMeal(request("two",station2.id),480);
    f.setWorkers([employee1,{...employee1,stationId:station2.id}]);f.svc.advanceTo(481);
    expect(f.svc.getVisit("two")?.status).toBe("queued");
    expect(f.svc.interruptWorker(employee1.id,481)).toBe(true);
    expect(f.svc.interruptWorker(employee1.id,481)).toBe(true);
    f.setWorkers([]);f.svc.advanceTo(482);
    expect(f.svc.getVisit("one")).toMatchObject({status:"cancelled",reason:"interrupted"});
    expect(f.economy.getDailySummary(0).foodWasteCents).toBe(280);
  });
  it("actual checkout once, collect at real point, reserve exclusive seat, actual seating enables real second order after actual shelf selection",()=>{
    const f=createFixture(),c=addonCustomer;f.positions.set(c,station1.orderPoint);f.setWorkers([employee1]);
    f.svc.requestMeal(request(c,station1.id,true),480);f.svc.advanceTo(484);
    expect(f.svc.notifyCheckout(c,484)).toBe(false); expect(f.svc.collectMeal(c,484)).toBe(false);
    paid(f,c,484);expect(f.svc.getPickupTarget(c)).toEqual(station1.pickupPoint);expect(f.svc.collectMeal(c,484)).toBe(false);
    f.positions.set(c,station1.pickupPoint);expect(f.svc.collectMeal(c,484)).toBe(true);
    f.svc.advanceTo(485);expect(f.svc.getSeatTarget(c)?.id).toBe(seat1.id);
    expect(f.svc.getAvailableSeats()).toHaveLength(0);
    expect(f.svc.getVisit(c)?.seatedAt).toBeNull();expect(f.svc.getAddonOffers(c)).toHaveLength(0);
    f.positions.set(c,seat1.position);f.svc.advanceTo(486);
    expect(f.svc.getVisit(c)).toMatchObject({status:"dining",seatedAt:486,diningEndsAt:492});
    f.svc.advanceTo(492);expect(f.svc.getAvailableSeats()).toHaveLength(1);
    expect(f.svc.getVisit(c)).toMatchObject({status:"finished",reason:"dined"});
    const offers=f.svc.getAddonOffers(c);expect(offers).toHaveLength(2);
    expect(f.svc.selectAddon(c,offers[0]!,492)).toBe(false);
    f.positions.set(c,aisle);
    for(const o of offers)expect(f.svc.selectAddon(c,o,492)).toBe(true);
    const second=f.svc.reserveAddonOrder(c,492)!;
    expect(second.lines.map(o=>o.itemId).sort()).toEqual([FOOD_DRINK_ITEM,FOOD_TISSUE_ITEM].sort());
    expect(f.svc.reserveAddonOrder(c,492)).toEqual(second);
    expect(f.svc.finalizeVisit(c)).toBe(false);
    const oldWallet=f.economy.getWalletBalanceCents();
    f.economy.beginServingOrder({orderId:second.orderId});f.economy.checkoutOrder({orderId:second.orderId},minute(493));
    expect(f.economy.getWalletBalanceCents()).toBe(oldWallet+350);
    expect(f.economy.getCompletedSales()).toBe(2);
    expect(f.svc.getExperienceBonus(c)).toBeGreaterThan(0);
    expect(f.svc.finalizeVisit(c)).toBe(true);
    expect(()=>f.svc.requestMeal(request(c),493)).toThrow();
  });
  it("finite seats cannot overlap; no worker/seat/wallet fake gains; already paid abandon is no refund",()=>{
    const f=createFixture();const c="first", d="second";
    f.positions.set(c,station1.orderPoint);f.positions.set(d,station2.orderPoint);
    f.setWorkers([employee1,{...employee1,id:"employee_two",stationId:station2.id}]);
    f.svc.requestMeal(request(c,station1.id,true),480);f.svc.requestMeal(request(d,station2.id,true),480);f.svc.advanceTo(484);
    paid(f,c,484);paid(f,d,484);
    f.positions.set(c,station1.pickupPoint);f.positions.set(d,station2.pickupPoint);
    f.svc.collectMeal(c,484);f.svc.collectMeal(d,484);f.svc.advanceTo(485);
    expect(f.svc.getSeatTarget(c)?.id).toBe(seat1.id);expect(f.svc.getSeatTarget(d)).toBeNull();
    f.positions.set(c,seat1.position);f.svc.advanceTo(486);f.svc.advanceTo(489);
    expect(f.svc.getVisit(d)).toMatchObject({status:"finished",reason:"no_seat"});
    expect(f.svc.getAddonOffers(d)).toEqual([]);
    const wallet=f.economy.getWalletBalanceCents();
    f.svc.cancelVisit(c,489);expect(f.economy.getWalletBalanceCents()).toBe(wallet);
    expect(f.svc.getAvailableSeats()).toHaveLength(1);
  });
  it("restores in-flight actual work, order and seat state; fails duplicate/wrong economic links, preserves paid uncollected state",()=>{
    const f=createFixture();const c="restored";f.positions.set(c,station1.orderPoint);f.setWorkers([employee1]);
    f.svc.requestMeal(request(c,station1.id,true),480);f.svc.advanceTo(482);
    let econ=ShopEconomy.restore(JSON.parse(JSON.stringify(f.economy.exportSnapshot())),config,SPECS);
    let svc=new PreparedFoodService(config,econ,f.spatial,0);svc.restoreSnapshot(JSON.parse(JSON.stringify(f.svc.exportSnapshot())));expect(svc.exportSnapshot()).toEqual(f.svc.exportSnapshot());
    const malformed=JSON.parse(JSON.stringify(svc.exportSnapshot()));malformed.visits[0].recipeId="recipe_hotdog";
    expect(()=>svc.restoreSnapshot(malformed)).toThrow();
    svc.advanceTo(484);const order=svc.getReadyOrders()[0]!;econ.beginServingOrder({orderId:order.orderId});econ.checkoutOrder({orderId:order.orderId},minute(484));svc.notifyCheckout(c,484);
    econ=ShopEconomy.restore(JSON.parse(JSON.stringify(econ.exportSnapshot())),config,SPECS);
    const raw=JSON.parse(JSON.stringify(svc.exportSnapshot()));svc=new PreparedFoodService(config,econ,f.spatial,0);svc.restoreSnapshot(raw);
    const wallet=econ.getWalletBalanceCents();svc.advanceTo(500);
    expect(svc.getVisit(c)).toMatchObject({status:"cancelled",reason:"paid_uncollected"});
    expect(econ.getCompletedSales()).toBe(1);expect(econ.getWalletBalanceCents()).toBe(wallet);expect(svc.getExperienceBonus(c)).toBeLessThan(0);
    expect(svc.finalizeVisit(c)).toBe(true);
  });
});

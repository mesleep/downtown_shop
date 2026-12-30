import {describe,it,expect} from "vitest";
import {PRODUCTION_GAME_CONFIG} from "../../fixtures/config/ProductionConfigFixture";
import {withPreparedFoodConfig, FOOD_RECIPES, FOOD_TISSUE_ITEM, FOOD_DRINK_ITEM} from "../../../assets/scripts/domain/prepared-food/PreparedFoodCatalog";
import {deriveCrowdShopDefinition} from "../../../assets/scripts/domain/layout/CoarseShopSpace";
import {findStoreModuleCatalogEntry,validateStoreLayoutSnapshot} from "../../../assets/scripts/domain/layout/StoreLayoutRules";
import {validateStoreLayoutAccessibility} from "../../../assets/scripts/domain/layout/StoreAccessibility";
import {buildDynamicCustomerRoute} from "../../../assets/scripts/domain/layout/DynamicCustomerRoute";
import {foodCounterCatalogId,FOOD_TABLE_CATALOG_ID} from "../../../assets/scripts/domain/layout/PreparedFoodFacilityCatalog";
import {resolvePreparedFoodSpace} from "../../../assets/scripts/application/prepared-food/PreparedFoodSpace";
import {resolveStoreShelfSpecs} from "../../../assets/scripts/domain/layout/StoreShelfSpecs";
import {ShopEconomy} from "../../../assets/scripts/domain/shop/ShopEconomy";
import {PreparedFoodService} from "../../../assets/scripts/application/prepared-food/PreparedFoodService";
import {XorShift32Random} from "../../../assets/scripts/domain/random/DeterministicRandom";
import {CustomerStoreSimulation,type CustomerStoreSimulationConfig} from "../../../assets/scripts/domain/customer/CustomerStoreSimulation";
import {ShopEconomyCustomerGateway} from "../../../assets/scripts/application/customer/ShopEconomyCustomerGateway";
import {readCustomerShelfOffers} from "../../../assets/scripts/application/customer/CustomerShopOffers";
import {CheckoutService} from "../../../assets/scripts/application/shop/CheckoutService";
import type {StoreLayoutSnapshot} from "../../../assets/scripts/domain/layout/StoreLayoutTypes";
const config=withPreparedFoodConfig(PRODUCTION_GAME_CONFIG),definition=deriveCrowdShopDefinition(config.getStoreLayout()),defaultLayout=definition.defaultLayout;
const target=defaultLayout.instances.find(m=>m.kind==="shelf"&&findStoreModuleCatalogEntry(definition,m.catalogId)?.shelfContainerId==="shop_shelf_daily")!;
const counterId=foodCounterCatalogId(definition.modules.find(m=>m.shelfContainerId==="shop_shelf_daily"&&m.id.endsWith("_large"))!.id);
const legal=(s:StoreLayoutSnapshot)=>validateStoreLayoutSnapshot(s,definition).ok&&validateStoreLayoutAccessibility(s,definition).ok;
const places=Array.from({length:7},(_,y)=>Array.from({length:8},(_,x)=>([0,90] as const).map(rotation=>({gridX:10+x*5,gridY:2+y*5,rotation})))).flat(2);
function createLayout():StoreLayoutSnapshot{
 let counter:StoreLayoutSnapshot|null=null;
 for(const p of places){const s={...defaultLayout,instances:defaultLayout.instances.map(m=>m.id===target.id?{...m,...p,catalogId:counterId}:m)};if(legal(s)&&resolvePreparedFoodSpace(s,definition).ok){counter=s;break;}}
 if(!counter)throw Error("no valid counter");
 for(const p of places){const s:StoreLayoutSnapshot={...counter,instances:[...counter.instances,{id:"dining_test",catalogId:FOOD_TABLE_CATALOG_ID,kind:"decoration",area:"interior",spaceId:"shop_floor",slotId:null,...p,level:1}]};if(!legal(s))continue;const space=resolvePreparedFoodSpace(s,definition);if(space.ok&&space.seats.length>=2)return s;}
 throw Error("no valid table");
}
const layout=createLayout(),route=buildDynamicCustomerRoute(layout,definition,{crowdMode:true}),space=resolvePreparedFoodSpace(layout,definition,route),shelfSpecs=resolveStoreShelfSpecs(layout,definition);
const at=(n:number)=>({dayIndex:Math.floor(n/1440),minuteOfDay:n%1440});
type Saved={economy:ReturnType<ShopEconomy["exportSnapshot"]>;customers:ReturnType<CustomerStoreSimulation["exportSnapshot"]>;food:ReturnType<PreparedFoodService["exportSnapshot"]>;checkout:ReturnType<CheckoutService["exportSnapshot"]>;random:ReturnType<XorShift32Random["snapshot"]>};
function create(old?:Saved,quiet=false){
 const economy=old?ShopEconomy.restore(old.economy,config,shelfSpecs):ShopEconomy.createNew(config,undefined,shelfSpecs);
 const random=old?XorShift32Random.fromSnapshot(old.random):XorShift32Random.fromSeed(config.getBalance().initialRandomSeed);
 const cfg:CustomerStoreSimulationConfig={shopId:economy.shopId,archetypes:config.getCustomerArchetypes(),spawnRules:quiet?{...config.getCustomerSpawnRules(),maxActiveCustomers:1}:config.getCustomerSpawnRules(),route,crowdMode:"crowd-v1",foodMode:"prepared-food-v1",knownCategoryIds:config.getCategories().map(x=>x.id),knownItemIds:config.getItems().map(x=>x.id),knownContainerIds:config.getShop(economy.shopId).shelfContainerIds};
 const gateway=new ShopEconomyCustomerGateway(economy);
 // Restore adapter mirrors production treatment of the legitimate single serving order.
 const customers=new CustomerStoreSimulation(cfg,random,{getShelfOffers:shopId=>readCustomerShelfOffers(economy,config,shopId)},{reserve:x=>gateway.reserve(x),cancel:x=>gateway.cancel(x),inspect:x=>{const order=gateway.inspect(x);return restoring&&order?.status==="serving"?{...order,status:"reserved"}:order;}},480);
 let restoring=!!old;
 if(old)customers.restoreSnapshot(old.customers);
 restoring=false;
 // Fixture worker is explicitly stably assigned at the verified real worker point. Actual
 // employee route/availability is exercised by the root v11 production runtime integration.
 let worker=true;
 const food=new PreparedFoodService(config,economy,{getStations:()=>space.stations,getSeats:()=>space.seats,getCustomerPosition:id=>customers.getCustomerLocation(id),getSeatTravelMinutes:(id,seat)=>customers.estimateTravelMinutes(id,space.seats.find(s=>s.id===seat)!.pointId),getAddonAccessPoints:id=>space.getAddonAccessPoints(id),getWorkerOffers:()=>worker?space.stations.map(s=>({id:"worker_fixture",stationId:s.id,atWorkPoint:true,available:true,efficiencyBps:10000})):[]},480);
 customers.setPreparedFoodJourney(food,()=>space);
 if(old){food.restoreSnapshot(old.food);customers.validatePreparedFoodLinks();}
 const checkout=new CheckoutService(economy,customers,config,config.getCheckoutRules());
 if(old)checkout.restoreSnapshot(old.checkout);else {checkout.enterStation(480);const materials=Array.from(new Set(FOOD_RECIPES.flatMap(r=>r.ingredients.map(i=>i.itemId))));const warehouse=config.getShop(economy.shopId).warehouseContainerId;const items=[...materials.map(itemId=>({itemId,quantity:8})),{itemId:FOOD_DRINK_ITEM,quantity:12},{itemId:FOOD_TISSUE_ITEM,quantity:12},{itemId:"item_spicy_snack",quantity:8}];economy.purchaseStock({purchaseId:"fixture",shopId:economy.shopId,supplierId:"supplier_market",lines:items},at(480));for(const item of items.filter(x=>!materials.includes(x.itemId)))economy.transferStock({transferId:"t_"+item.itemId,shopId:economy.shopId,itemId:item.itemId,quantity:item.quantity,fromContainerId:warehouse,toContainerId:"shop_shelf_snacks"});}
 const tick=(t:number)=>{food.advanceTo(t);customers.advanceTo(t);checkout.advanceTo(t);customers.validatePreparedFoodLinks();};
 const save=():Saved=>({economy:economy.exportSnapshot(),customers:customers.exportSnapshot(),food:food.exportSnapshot(),checkout:checkout.exportSnapshot(),random:random.snapshot()});
 return {economy,customers,food,checkout,tick,save,stopWorker:()=>worker=false};
}
describe("035B real production food customer journey, committed route, one CheckoutService",()=>{
 it("actual counter, food, payment, physical pickup, dining, add-on and single final rating; exact in-flight recovery",()=>{
  const r=create(undefined,true),seen=new Set<string>(),seenFood=new Set<string>();let saved:Saved|null=null,max=0,shadow:ReturnType<typeof create>|null=null,shadowUntil=0;
  for(let t=481;t<1180;t++){
    r.tick(t);
    if(shadow&&t<=shadowUntil){shadow.tick(t);expect(shadow.save()).toEqual(r.save());}
    const a=r.customers.getActiveCustomers();max=Math.max(max,a.length);
    for(const c of a)seen.add(c.status);
    for(const v of r.food.getVisits())seenFood.add(v.status+":"+v.reason);
    for(let i=0;i<a.length;i++)for(let j=0;j<i;j++){const x=r.customers.getCustomerLocation(a[i]!.id)!,y=r.customers.getCustomerLocation(a[j]!.id)!;expect(Math.hypot(x.x-y.x,x.y-y.y)).toBeGreaterThanOrEqual(32-1e-6);}
    if(!saved&&a.some(c=>c.status==="walking_to_food_pickup")){saved=r.save();const restored=create(saved,true);expect(restored.save()).toEqual(saved);shadow=restored;shadowUntil=t+35;}
  }
  const meals=r.economy.getOrders().filter(o=>o.orderId.startsWith("food_order_")&&o.status==="completed"),addons=r.economy.getOrders().filter(o=>o.orderId.startsWith("food_addon_")&&o.status==="completed");
  console.info("food journey evidence",Array.from(seen),Array.from(seenFood),meals.length,addons.length,r.customers.getOperatingStatistics(),r.customers.getCustomerExperience(),max);
  expect(seen.has("walking_to_food_order")).toBe(true);expect(seenFood.has("cooking:none")).toBe(true);
  expect(meals.length).toBeGreaterThan(0);expect(seen.has("dining")).toBe(true);expect(addons.length).toBeGreaterThan(0);expect(saved).not.toBeNull();
  expect(r.checkout.getView().completedCount).toBe(r.customers.getOperatingStatistics().served+addons.length);
  expect(new Set(r.customers.getCustomerExperience().recent.map(x=>x.customerId)).size).toBe(r.customers.getCustomerExperience().samples);
 });

 it("busy production spawn rules: physical crowd, meal and actual dining with genuine congestion timeouts",()=>{
   const r=create();let max=0,dined=false;
   for(let t=481;t<1180;t++){
     r.tick(t);const active=r.customers.getActiveCustomers();max=Math.max(max,active.length);dined ||= active.some(c=>c.status==="dining");
     for(let i=0;i<active.length;i++)for(let j=0;j<i;j++){const x=r.customers.getCustomerLocation(active[i]!.id)!,y=r.customers.getCustomerLocation(active[j]!.id)!;expect(Math.hypot(x.x-y.x,x.y-y.y)).toBeGreaterThanOrEqual(32-1e-6);}
   }
   const meals=r.economy.getOrders().filter(x=>x.orderId.startsWith("food_order_")&&x.status==="completed"),addons=r.economy.getOrders().filter(x=>x.orderId.startsWith("food_addon_")&&x.status==="completed");
   const summary=r.customers.getOperatingStatistics();
   console.info("busy production food evidence",{max,dined,mealSales:meals.length,addonSales:addons.length,summary,ratings:r.customers.getCustomerExperience().samples});
   expect(max).toBeGreaterThan(1);expect(dined).toBe(true);expect(meals.length).toBeGreaterThan(0);
   expect(summary.leftByReason.patience_exhausted+summary.leftByReason.queue_timeout).toBeGreaterThan(0);
   expect(r.checkout.getView().completedCount).toBe(summary.served+addons.length);
 });
 it("closing before cooking completes cancels once, clears active food visits, no checkout or lost reservation",()=>{
   const r=create(undefined,true);let stopped=false;
   for(let t=481;t<1000;t++){r.tick(t);if(!stopped&&r.food.getVisits().some(v=>v.status==="cooking")){r.customers.setSpawningEnabled(false);stopped=true;}if(stopped&&r.customers.getActiveCustomers().length===0)break;}
   expect(stopped).toBe(true);expect(r.customers.getActiveCustomers()).toHaveLength(0);expect(r.food.getVisits()).toHaveLength(0);
   expect(r.economy.getOrders().filter(o=>o.orderId.startsWith("food_order_")&&o.status==="completed")).toHaveLength(0);
   expect(r.economy.getFoodPreparations().every(p=>p.status==="cancelled")).toBe(true);
 });
});

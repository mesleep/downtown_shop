import {GameConfigRegistry} from "./ConfigRegistry";
import {FLEXIBLE_BACKROOM_MODE,isFlexibleBackroom,makeFlexibleBackroomBase} from "../layout/FlexibleBackroomProfile";
export function withFlexibleBackroomConfig(base:GameConfigRegistry):GameConfigRegistry{
 if(isFlexibleBackroom(base.getStoreLayout()))return base;
 const catalog=base.getEquipmentGrowthCatalog(),daily=base.getDailyOperationsMode(),procurement=base.getProcurementMode();
 if(!catalog||!daily||!procurement)throw Error("FLEXIBLE_BACKROOM_REQUIRES_PROCUREMENT");
 const definition=makeFlexibleBackroomBase(base.getStoreLayout());
 const shops=base.getShops().map(s=>s.id===base.getPrimaryShop().id?{...s,warehouseCapacity:160}:s);
 const growth={...base.getGrowthRules(),rules:base.getGrowthRules().rules.map(rule=>({...rule,warehouseCapacityBonus:0}))};
 return new GameConfigRegistry({...base.getManifest(),contentVersion:base.getContentVersion()+"+"+FLEXIBLE_BACKROOM_MODE},base.getBalance(),base.getCategories(),base.getItems(),base.getSuppliers(),base.getEquipment(),base.getShopLevels(),shops,base.getRegionRegistry(),{schemaVersion:1,archetypes:base.getCustomerArchetypes()},base.getCustomerSpawnRules(),base.getCustomerRoutes(),base.getCheckoutRules(),base.getEmployees(),base.getFinanceRules(),growth,definition,base.getStoreLayoutDiagnostics(),catalog,daily,procurement);
}

/** TASK-049: 独立内容版本，旧 v21 三架配置不变。 */
export const FIRST_SALE = "+first-sale-v1";
export function withFirstSaleConfig(base:GameConfigRegistry):GameConfigRegistry {
 if(base.getContentVersion().endsWith(FIRST_SALE)) return base;
 const floor=base.getStoreLayout(), primary=base.getPrimaryShop();
 if(!isFlexibleBackroom(floor))throw Error("FIRST_SALE_REQUIRES_FLEXIBLE");
 const shelf="shop_shelf_daily";
 const shops=base.getShops().map(s=>s.id===primary.id?{...s,shelfContainerIds:[shelf]}:s);
 const modules=floor.modules.filter(m=>m.kind!=="shelf"||m.shelfContainerId===shelf)
   .map(m=>m.id==="shelf_daily"?{...m,displayName:"杂货架"}:m);
 const instances=floor.defaultLayout.instances.filter(m=>m.kind!=="shelf"||m.id==="shelf_daily_main")
   .map(m=>m.id==="shelf_daily_main"?{...m,catalogId:"shelf_daily"}:m);
 const definition={...floor,modules,defaultLayout:{...floor.defaultLayout,instances}};
 const spawn={...base.getCustomerSpawnRules(),spawnProbabilityBps:2200,openingTraffic:{firstCheckBps:10000,dailyStepBps:1100,ceilingBps:6500}};
 return new GameConfigRegistry({...base.getManifest(),contentVersion:base.getContentVersion()+FIRST_SALE},
   base.getBalance(),base.getCategories(),base.getItems(),base.getSuppliers(),base.getEquipment(),base.getShopLevels(),
   shops,base.getRegionRegistry(),{schemaVersion:1,archetypes:base.getCustomerArchetypes()},spawn,
   base.getCustomerRoutes(),base.getCheckoutRules(),base.getEmployees(),base.getFinanceRules(),base.getGrowthRules(),
   definition,base.getStoreLayoutDiagnostics(),base.getEquipmentGrowthCatalog(),base.getDailyOperationsMode(),base.getProcurementMode());
}

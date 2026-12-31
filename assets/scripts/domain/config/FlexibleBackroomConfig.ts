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

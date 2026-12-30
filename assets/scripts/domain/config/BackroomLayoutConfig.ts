import {BACKROOM_REST_MODE,isControlledBackroomRest} from "../layout/BackroomRestControlledProfile";
import {GameConfigRegistry} from "./ConfigRegistry";
import {BACKROOM_MODE,buildControlledBackroomDefinition,isControlledBackroom} from "../layout/BackroomControlledProfile";
/** New mode only. Economy capacity comes from installed, reachable fixtures in the one validated template. */
export function withBackroomLayoutConfig(base:GameConfigRegistry):GameConfigRegistry{
 if(isControlledBackroom(base.getStoreLayout()))return base;
 const equipment=base.getEquipmentGrowthCatalog();
 if(!equipment||!base.getStoreLayout().preparedFoodMode)throw Error("BACKROOM_REQUIRES_EQUIPMENT_GROWTH");
 const resolved=buildControlledBackroomDefinition(base.getStoreLayout());
 const primary=base.getPrimaryShop().id;
 const shops=base.getShops().map(shop=>shop.id===primary?{...shop,warehouseCapacity:resolved.capacity}:shop);
 const growth={...base.getGrowthRules(),rules:base.getGrowthRules().rules.map(rule=>({...rule,warehouseCapacityBonus:0}))};
 const manifest={...base.getManifest(),contentVersion:base.getContentVersion()+"+"+BACKROOM_MODE};
 return new GameConfigRegistry(manifest,base.getBalance(),base.getCategories(),base.getItems(),base.getSuppliers(),base.getEquipment(),base.getShopLevels(),shops,base.getRegionRegistry(),{schemaVersion:1,archetypes:base.getCustomerArchetypes()},base.getCustomerSpawnRules(),base.getCustomerRoutes(),base.getCheckoutRules(),base.getEmployees(),base.getFinanceRules(),growth,resolved.definition,base.getStoreLayoutDiagnostics(),equipment);
}

export function withBackroomRestConfig(base:GameConfigRegistry):GameConfigRegistry{
 if(isControlledBackroomRest(base.getStoreLayout()))return base;if(!isControlledBackroom(base.getStoreLayout()))throw Error("REST_REQUIRES_BACKROOM");
 const manifest={...base.getManifest(),contentVersion:base.getContentVersion()+"+"+BACKROOM_REST_MODE};
 return new GameConfigRegistry(manifest,base.getBalance(),base.getCategories(),base.getItems(),base.getSuppliers(),base.getEquipment(),base.getShopLevels(),base.getShops(),base.getRegionRegistry(),{schemaVersion:1,archetypes:base.getCustomerArchetypes()},base.getCustomerSpawnRules(),base.getCustomerRoutes(),base.getCheckoutRules(),base.getEmployees(),base.getFinanceRules(),base.getGrowthRules(),{...base.getStoreLayout(),backroomRestMode:BACKROOM_REST_MODE},base.getStoreLayoutDiagnostics(),base.getEquipmentGrowthCatalog());
}

import {GameConfigRegistry} from "./ConfigRegistry";
/** Separate mode after daily operations; preserves all parent economic configuration. */
export function withProcurementConfig(base:GameConfigRegistry):GameConfigRegistry{
 if(base.getProcurementMode())return base;
 const catalog=base.getEquipmentGrowthCatalog(),daily=base.getDailyOperationsMode();
 if(!catalog||!daily)throw Error("PROCUREMENT_REQUIRES_DAILY_OPERATIONS");
 const manifest={...base.getManifest(),contentVersion:base.getContentVersion()+"+employee-procurement-v1"};
 return new GameConfigRegistry(manifest,base.getBalance(),base.getCategories(),base.getItems(),base.getSuppliers(),base.getEquipment(),base.getShopLevels(),base.getShops(),base.getRegionRegistry(),{schemaVersion:1,archetypes:base.getCustomerArchetypes()},base.getCustomerSpawnRules(),base.getCustomerRoutes(),base.getCheckoutRules(),base.getEmployees(),base.getFinanceRules(),base.getGrowthRules(),base.getStoreLayout(),base.getStoreLayoutDiagnostics(),catalog,daily,"employee-procurement-v1");
}

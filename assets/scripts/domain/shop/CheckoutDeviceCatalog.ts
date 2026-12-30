import type {GameConfigRegistry} from "../config/ConfigRegistry";
export interface EquipmentGrowthCatalog {
 readonly revision:"equipment-growth-v1";readonly initialFundsCents:number;readonly recommendedReserveCents:number;
 readonly checkoutDevice:{readonly equipmentId:string;readonly priceCents:number;readonly slotType:"payment_terminal";readonly capability:"scan_payment"};
}
export const EQUIPMENT_GROWTH_CATALOG:EquipmentGrowthCatalog=Object.freeze({
 revision:"equipment-growth-v1",initialFundsCents:12000,recommendedReserveCents:5000,
 checkoutDevice:Object.freeze({equipmentId:"equipment_qr_payment",priceCents:5000,slotType:"payment_terminal",capability:"scan_payment"}),
});
export const EQUIPMENT_GROWTH_MAIN_KEY="town_shop.save.equipment-growth.main.v1";
export const EQUIPMENT_GROWTH_BACKUP_KEY="town_shop.save.equipment-growth.backup.v1";
export function getCheckoutDeviceSlotId(config:GameConfigRegistry):string|null{
 const catalog=config.getEquipmentGrowthCatalog(),hosts=config.getStoreLayout().fixedRegions.filter(r=>r.kind==="checkout");
 return catalog&&hosts.length===1?hosts[0]!.id+":"+catalog.checkoutDevice.slotType:null;
}

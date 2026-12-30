import { describe, expect, it } from "vitest";
import { TEST_GAME_CONFIG } from "../../fixtures/config/ProductionConfigFixture";
import { computeConfigFingerprint } from "../../../assets/scripts/application/save/ConfigFingerprint";
import { ShopEconomy } from "../../../assets/scripts/domain/shop/ShopEconomy";
import { withPreparedFoodConfig, PREPARED_FOOD_CATEGORY, getFoodRecipe } from "../../../assets/scripts/domain/prepared-food/PreparedFoodCatalog";
import type { StoreLayoutShelfSpecInput } from "../../../assets/scripts/domain/shop/ShopState";

const BASE=TEST_GAME_CONFIG;
const FOOD=withPreparedFoodConfig(BASE);
const HOT="shop_shelf_daily", W=BASE.getPrimaryShop().warehouseContainerId, SHOP=BASE.getPrimaryShop().id;
const SPECS: readonly StoreLayoutShelfSpecInput[] = [
  {containerId:"shop_shelf_snacks",baseCapacity:40,allowedCategoryIds:null},
  {containerId:HOT,baseCapacity:8,allowedCategoryIds:[PREPARED_FOOD_CATEGORY]},
  {containerId:"shop_shelf_stationery",baseCapacity:40,allowedCategoryIds:null},
];
const time = (minuteOfDay:number) => ({dayIndex:0,minuteOfDay});
const recipe=getFoodRecipe("recipe_oden");
const create=()=>ShopEconomy.createNew(FOOD,SHOP,SPECS.map(s=>({...s,instanceId:s.containerId,catalogId:s.containerId,enforceCategories:s.allowedCategoryIds!==null,specCostCents:0})));
const stock=(e:ShopEconomy)=>e.purchaseStock({purchaseId:"prep-stock",shopId:SHOP,supplierId:"supplier_market",lines:recipe.ingredients.map(i=>({...i,quantity:i.quantity*3}))},time(480));
const order=(i:number)=>({orderId:"food"+i,customerId:"c"+i,recipeId:recipe.id,containerId:HOT});
const roundtrip=(e:ShopEconomy)=>ShopEconomy.restore(JSON.parse(JSON.stringify(e.exportSnapshot())),FOOD,SPECS);

describe("production prepared food in the actual shop economy",()=>{
  it("extends only explicit new mode; old config/fingerprint and v1 snapshot untouched",()=>{
    expect(BASE.getItemCount()).toBe(10);
    expect(FOOD.getItemCount()).toBe(24);
    expect(computeConfigFingerprint(FOOD)).not.toBe(computeConfigFingerprint(BASE));
    expect(withPreparedFoodConfig(FOOD)).toBe(FOOD);
    expect(ShopEconomy.createNew(BASE).exportSnapshot().schemaVersion).toBe(1);
    expect(create().exportSnapshot().schemaVersion).toBe(2);
    expect(()=>ShopEconomy.restore(create().exportSnapshot(),BASE)).toThrow();
  });
  it("atomically consumes real ingredients, moves WIP value into reserved meal, settles one actual sale and roundtrips",()=>{
    let e=create(); const cash=e.getWalletBalanceCents();
    const p=stock(e); expect(p.totalCostCents).toBe(840);
    expect(e.getWalletBalanceCents()).toBe(cash-840);
    expect(e.beginFoodPreparation(order(1),time(481)).status).toBe("cooking");
    expect(e.getInventoryRecord(W,recipe.ingredients[0]!.itemId)?.quantity).toBe(2);
    expect(e.getInventoryValueCents()).toBe(840);
    expect(e.beginFoodPreparation(order(1),time(482)).status).toBe("cooking");
    e=roundtrip(e);
    expect(e.getOrder("food1")).toBeNull();
    expect(e.finishFoodPreparation("food1",time(484)).status).toBe("ready");
    expect(e.getInventoryRecord(HOT,recipe.outputItemId)).toMatchObject({quantity:1,reservedQuantity:1,totalCostCents:280});
    expect(e.getInventoryValueCents()).toBe(840);
    e=roundtrip(e);
    e.beginServingOrder({orderId:"food1"});
    const sold=e.checkoutOrder({orderId:"food1"},time(486));
    expect(sold).toMatchObject({revenueCents:750,costOfGoodsSoldCents:280,idempotent:false});
    expect(e.checkoutOrder({orderId:"food1"},time(486)).idempotent).toBe(true);
    expect(e.getWalletBalanceCents()).toBe(cash-840+750);
    expect(e.getInventoryValueCents()).toBe(560);
    expect(e.getDailySummary(0)).toMatchObject({salesRevenueCents:750,costOfGoodsSoldCents:280,foodWasteCents:0,grossProfitCents:470});
    expect(roundtrip(e).exportSnapshot()).toEqual(e.exportSnapshot());
  });
  it("writes noncash waste once for cooking and prepared cancellation, never releases cooked meal to ordinary stock",()=>{
    let e=create(); stock(e);
    e.beginFoodPreparation(order(1),time(481)); e.cancelFoodPreparation("food1",time(482)); e.cancelFoodPreparation("food1",time(482));
    e.beginFoodPreparation(order(2),time(483)); e.finishFoodPreparation("food2",time(486)); e.cancelSaleOrder({orderId:"food2",gameTime:time(487)});
    expect(e.cancelSaleOrder({orderId:"food2",gameTime:time(488)}).idempotent).toBe(true);
    expect(e.getLedgerEntries().filter(x=>x.type==="food_waste")).toHaveLength(2);
    expect(e.getInventoryRecord(HOT,recipe.outputItemId)).toBeNull();
    expect(e.getInventoryValueCents()).toBe(280);
    expect(e.getDailySummary(0)).toMatchObject({salesRevenueCents:0,grossProfitCents:0,foodWasteCents:560,netProfitCents:-560});
    e=roundtrip(e); expect(e.getFoodPreparation("food1")?.status).toBe("cancelled"); expect(e.getFoodPreparation("food2")?.status).toBe("cancelled");
  });
  it("rejects fake prep, unavailable raw stock, generic ingredient transfer and ordinary cooked reservation without mutations",()=>{
    const e=create(); const before=e.exportSnapshot();
    expect(()=>e.beginFoodPreparation(order(1),time(481))).toThrow();
    expect(()=>e.beginFoodPreparation({...order(1),containerId:"shop_shelf_snacks"},time(481))).toThrow();
    expect(()=>e.purchaseStock({purchaseId:"fake",shopId:SHOP,supplierId:"supplier_market",lines:[{itemId:recipe.outputItemId,quantity:1}]},time(480))).toThrow();
    expect(e.exportSnapshot()).toEqual(before);
    stock(e); const beforeTransfer=e.exportSnapshot();
    expect(()=>e.transferStock({transferId:"fake",shopId:SHOP,itemId:recipe.ingredients[0]!.itemId,fromContainerId:W,toContainerId:HOT,quantity:1})).toThrow();
    expect(()=>e.reserveSaleOrder({orderId:"fake2",shopId:SHOP,customerId:"fake",lines:[{itemId:recipe.outputItemId,containerId:HOT,quantity:1}]})).toThrow();
    expect(e.exportSnapshot()).toEqual(beforeTransfer);
    e.beginFoodPreparation(order(1),time(481)); const cooking=e.exportSnapshot();
    expect(()=>e.beginFoodPreparation({...order(1),customerId:"other"},time(481))).toThrow();
    expect(()=>e.settleStoreLayout({shopId:SHOP,fees:[],shelfSpecs:SPECS.map(s=>s.containerId===HOT?{...s,allowedCategoryIds:null}:s)},time(482))).toThrow();
    expect(e.exportSnapshot()).toEqual(cooking);
  });
  it("refuses forged prepared economics restore",()=>{
    const e=create(); stock(e);e.beginFoodPreparation(order(1),time(481));e.finishFoodPreparation("food1",time(484));
    const raw=JSON.parse(JSON.stringify(e.exportSnapshot()));
    raw.transactions.find((t:{type:string})=>t.type==="food_prepare").costCents=5;
    expect(()=>ShopEconomy.restore(raw,FOOD,SPECS)).toThrow();
    const raw2=JSON.parse(JSON.stringify(e.exportSnapshot())); raw2.transactions=raw2.transactions.filter((t:{type:string})=>t.type!=="food_ready");
    expect(()=>ShopEconomy.restore(raw2,FOOD,SPECS)).toThrow();
  });
});

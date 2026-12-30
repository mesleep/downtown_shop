import { describe,expect,it } from "vitest";
import { PRODUCTION_GAME_CONFIG } from "../../fixtures/config/ProductionConfigFixture";
import { createEconomy,purchase,transfer,reserve,beginServing,checkout,WAREHOUSE_ID,SNACK_SHELF,WATER,SHOP_ID } from "../../fixtures/economy/EconomyFixture";
import { StoreLayoutService } from "../../../assets/scripts/application/layout/StoreLayoutService";
import { StoreLayoutEffectsService } from "../../../assets/scripts/application/layout/StoreEffectsService";
import { StoreEnvironmentService } from "../../../assets/scripts/application/environment/StoreEnvironmentService";
import { StoreLayoutDemandPolicy } from "../../../assets/scripts/application/layout/StoreLayoutDemandPolicy";
import { NEUTRAL_CUSTOMER_DEMAND_POLICY,type ShelfOffer } from "../../../assets/scripts/domain/customer/CustomerSimulation";
import { StoreEnvironmentError } from "../../../assets/scripts/application/environment/StoreEnvironmentService";
import { STORE_TRACKS,applyStoreExperienceScore } from "../../../assets/scripts/domain/environment/StoreEnvironment";
import { storeEnvironmentMusicFactor,syncStoreEnvironmentAudio } from "../../../assets/scripts/presentation/environment/StoreEnvironmentAudio";
import { buildShopRuntimeRegion } from "../../../assets/scripts/application/layout/StoreRuntimeRegion";
import { validateStoreLayoutAccessibility } from "../../../assets/scripts/domain/layout/StoreAccessibility";
import { UpgradeShop } from "../../../assets/scripts/application/shop/UpgradeShop";
const DEF=PRODUCTION_GAME_CONFIG.getStoreLayout();
function setup(){
  const economy=createEconomy(PRODUCTION_GAME_CONFIG);
  const layout=StoreLayoutService.createNew(DEF,"coarse80-v1");
  const effects=new StoreLayoutEffectsService(layout.getDefinition(),()=>layout.getSnapshot(),itemId=>PRODUCTION_GAME_CONFIG.getItem(itemId).tags);
  const env=StoreEnvironmentService.createNew(layout,economy,effects);
  return {layout,economy,effects,env};
}
function upgrade(economy:ReturnType<typeof createEconomy>):void {
  purchase(economy,"env-stock",[{itemId:WATER,quantity:20}]);
  transfer(economy,"env-stock-shelf",WATER,WAREHOUSE_ID,SNACK_SHELF,15);
  for(let i=0;i<3;i++){const orderId="env-sale-"+i;reserve(economy,orderId,[{itemId:WATER,containerId:SNACK_SHELF,quantity:1}]);beginServing(economy,orderId);checkout(economy,orderId);}
  new UpgradeShop(economy).execute({upgradeId:"env-level2",shopId:SHOP_ID},{dayIndex:0,minuteOfDay:900});
}

describe("TASK-035C committed store environment",()=>{
  it("strict new/restore canonical snapshot, rejects unknown fields and invalid values without mutation",()=>{
    const {layout,economy,effects,env}=setup();
    expect(env.exportSnapshot()).toEqual({schemaVersion:1,wallpaperId:"original",floorMaterialId:"original",shelfAttachments:[],wallDecorations:[],speaker:null});
    expect(env.execute({kind:"wallpaper",id:"warm"})).toEqual({ok:true});
    const snapshot=env.exportSnapshot();
    expect(StoreEnvironmentService.restore(JSON.parse(JSON.stringify(snapshot)),layout,economy,effects).exportSnapshot()).toEqual(snapshot);
    expect(()=>StoreEnvironmentService.restore({...snapshot,extra:5},layout,economy,effects)).toThrow(StoreEnvironmentError);
    expect(()=>StoreEnvironmentService.restore({...snapshot,wallpaperId:"unknown"},layout,economy,effects)).toThrow("ENV_UNKNOWN_SURFACE");
    expect(()=>StoreEnvironmentService.restore({...snapshot,schemaVersion:2},layout,economy,effects)).toThrow("ENV_INVALID_SCHEMA");
    expect(()=>StoreEnvironmentService.restore({...snapshot,speaker:{wallId:"wall_left",slot:0,quality:"premium",trackId:"town_shop",enabled:true,volume:101}},layout,economy,effects)).toThrow("ENV_INVALID_SPEAKER");
    expect(env.exportSnapshot()).toEqual(snapshot);
  });
  it("mounts only real earned upgrade rewards; no changed capacity, geometry, route, stock, price, wallet or ledger",()=>{
    const {layout,economy,env}=setup();
    expect(env.execute({kind:"mountShelf",hostId:"shelf_snacks_main",reward:"sign"})).toEqual({ok:false,reason:"ENV_REWARD_LOCKED"});
    upgrade(economy);
    const before=economy.exportSnapshot(), layoutBefore=layout.exportSnapshot(),definition=layout.getDefinition();
    const region=buildShopRuntimeRegion(PRODUCTION_GAME_CONFIG.getRegion("scene_shop"),layoutBefore,definition);
    const access=validateStoreLayoutAccessibility(layoutBefore,definition);
    const bonusBefore=env.offerAttractionBonusBps(SNACK_SHELF,WATER);
    expect(env.execute({kind:"mountShelf",hostId:"shelf_snacks_main",reward:"sign"})).toEqual({ok:true});
    expect(env.offerAttractionBonusBps(SNACK_SHELF,WATER)).toBe(bonusBefore+400);
    expect(env.execute({kind:"mountShelf",hostId:"shelf_snacks_main",reward:"sign"})).toEqual({ok:false,reason:"ENV_DUPLICATE_SHELF_SLOT"});
    expect(env.execute({kind:"mountShelf",hostId:"shelf_snacks_main",reward:"light"})).toEqual({ok:false,reason:"ENV_REWARD_LOCKED"});
    expect(env.execute({kind:"mountShelf",hostId:"invalid",reward:"sign"})).toEqual({ok:false,reason:"ENV_INVALID_SHELF_HOST"});
    expect(env.execute({kind:"floor",id:"stone"})).toEqual({ok:true});
    expect(env.execute({kind:"wallpaper",id:"fresh"})).toEqual({ok:true});
    expect(economy.exportSnapshot()).toEqual(before);
    expect(layout.exportSnapshot()).toEqual(layoutBefore);
    expect(buildShopRuntimeRegion(PRODUCTION_GAME_CONFIG.getRegion("scene_shop"),layout.exportSnapshot(),definition)).toEqual(region);
    expect(validateStoreLayoutAccessibility(layout.exportSnapshot(),definition)).toEqual(access);
  });
  it("actual shelf host is stable through committed rotation/move and transient draft never changes it",()=>{
    const {layout,economy,env}=setup();upgrade(economy);
    expect(env.execute({kind:"mountShelf",hostId:"shelf_snacks_main",reward:"sign"}).ok).toBe(true);
    const before=env.getView().hosts.find(h=>h.id==="shelf_snacks_main")!.rect;
    layout.startDraft();expect(layout.applyDraftOperation({type:"rotate",instanceId:"shelf_snacks_main",rotation:90}).ok).toBe(true);
    expect(env.getView().hosts.find(h=>h.id==="shelf_snacks_main")!.rect).toEqual(before);
    layout.cancelDraft();
    const def=layout.getDefinition(),snap=layout.exportSnapshot();
    const refreshed={...snap,instances:snap.instances.map(i=>i.id==="shelf_snacks_main"?{...i,gridX:15,gridY:22,rotation:90 as const}:i)};
    expect(layout.validateLayout(refreshed).ok).toBe(true);
    layout.rollbackCommittedSnapshot(refreshed);
    env.reconcileCommittedLayout();
    expect(env.getView().hosts.find(h=>h.id==="shelf_snacks_main")!.rect).not.toEqual(before);
    expect(env.exportSnapshot().shelfAttachments).toEqual([{hostId:"shelf_snacks_main",kind:"sign"}]);
    expect(layout.getDefinition()).toEqual(def);
  });
  it("ordinary actual floor decoration raises local compatible offer preference without duplicate existing weight",()=>{
    const {layout,economy,effects,env}=setup();
    purchase(economy,"env-offer-stock",[{itemId:WATER,quantity:15}]);
    transfer(economy,"env-offer-transfer",WATER,WAREHOUSE_ID,SNACK_SHELF,10);
    const base=env.offerAttractionBonusBps(SNACK_SHELF,WATER);
    const def=layout.getDefinition(),host=layout.getWorldRect("shelf_snacks_main")!;
    const candidate={id:"near_plant",catalogId:"deco_plant",kind:"decoration" as const,area:"interior" as const,spaceId:"shop_floor" as const,slotId:null,rotation:0 as const,level:1,gridX:host.x/16,gridY:(host.y-80)/16};
    const committed=layout.exportSnapshot();
    const nearby={...committed,instances:[...committed.instances,candidate]};
    expect(layout.validateLayout(nearby).ok).toBe(true);layout.rollbackCommittedSnapshot(nearby);
    expect(env.offerAttractionBonusBps(SNACK_SHELF,WATER)).toBeGreaterThan(base);
    expect(env.offerAttractionBonusBps(SNACK_SHELF,"not_an_item")).toBe(0);expect(env.offerAttractionBonusBps("warehouse_main",WATER)).toBe(0);
    const offer:ShelfOffer={containerId:SNACK_SHELF,itemId:WATER,categoryId:"category_drinks",referencePriceCents:150,actualPriceCents:150,availableQuantity:10};
    const policy=new StoreLayoutDemandPolicy(NEUTRAL_CUSTOMER_DEMAND_POLICY,effects,(c,i)=>env.additionalOfferAttractionBonusBps(c,i));
    expect(policy.assess(SHOP_ID,offer).demandMultiplierBps).toBe(10000+env.offerAttractionBonusBps(SNACK_SHELF,WATER));
    reserve(economy,"reserve-all",[{itemId:WATER,containerId:SNACK_SHELF,quantity:10}]);
    expect(env.offerAttractionBonusBps(SNACK_SHELF,WATER)).toBe(0);
    expect(layout.getDefinition()).toEqual(def);
  });
  it("wall anchors use actual coarse boundaries, no door mounting, uniqueness conflicts include speaker",()=>{
    const {env}=setup();
    const slots=env.getView().wallSlots;
    expect(slots.some(p=>p.wallId==="wall_left"&&p.point.x===160)).toBe(true);
    expect(slots.some(p=>p.wallId==="wall_right"&&p.point.x===800)).toBe(true);
    expect(slots.some(p=>p.wallId==="wall_top"&&p.point.y===672)).toBe(true);
    expect(slots.some(p=>p.side==="south"&&p.point.x>=400&&p.point.x<560)).toBe(false);
    const wall=slots.find(p=>p.wallId==="wall_left")!;
    const position={wallId:wall.wallId,slot:wall.slot};
    expect(env.execute({kind:"mountWall",position,decoration:"frame"})).toEqual({ok:true});
    expect(env.execute({kind:"mountWall",position,decoration:"lantern"})).toEqual({ok:false,reason:"ENV_DUPLICATE_WALL_SLOT"});
    expect(env.execute({kind:"configureSpeaker",speaker:{...position,quality:"basic",trackId:"town_shop",enabled:true,volume:50}})).toEqual({ok:false,reason:"ENV_DUPLICATE_WALL_SLOT"});
    expect(env.execute({kind:"mountWall",position:{wallId:"entrance",slot:0},decoration:"frame"})).toEqual({ok:false,reason:"ENV_INVALID_WALL_SLOT"});
  });
  it("comfort only from actual valid shop floor and active playable speaker; no fake music for four locked-asset styles",()=>{
    const {env,layout,economy,effects}=setup();
    expect(env.execute({kind:"wallpaper",id:"warm"}).ok).toBe(true);expect(env.execute({kind:"floor",id:"wood"}).ok).toBe(true);
    const before=env.exportSnapshot(),host=layout.getWorldRect("shelf_snacks_main")!;
    expect(env.observeComfortAt({x:host.x+5,y:host.y+5})).toBe(0);
    expect(env.observeComfortAt({x:20,y:20})).toBe(0);expect(env.observeComfortAt({x:760,y:632})).toBe(0);
    const point={x:480,y:88};expect(env.observeComfortAt(point)).toBe(4);
    const p=env.getView().wallSlots.find(w=>w.wallId==="wall_bottom_left"&&w.slot===2)!;
    const position={wallId:p.wallId,slot:p.slot};
    const speaker={...position,quality:"premium" as const,trackId:"town_shop" as const,enabled:true,volume:50};
    expect(env.execute({kind:"configureSpeaker",speaker}).ok).toBe(true);
    expect(env.getView().speaker).toMatchObject({radiusPx:320,comfort:3,trackAvailable:true});
    expect(env.observeComfortAt(point)).toBe(7);
    expect(env.observeComfortAt({x:520,y:550})).toBe(4);
    expect(applyStoreExperienceScore(95,7,true)).toBe(100);expect(applyStoreExperienceScore(30,7,false)).toBe(30);expect(env.applyExperienceScore(68,3,true)).toBe(71);
    expect(storeEnvironmentMusicFactor(env.getView(),point,true)).toBe(.5);
    expect(storeEnvironmentMusicFactor(env.getView(),point,false)).toBeNull();
    let factor:number|null=null;syncStoreEnvironmentAudio({setStoreMusicOverride(value){factor=value;}},env.getView(),point,true);expect(factor).toBe(.5);
    for(const trackId of ["soft_jazz","light_instrumental","fresh_pop","quiet_ambient"] as const){
      expect(STORE_TRACKS[trackId].isAvailable).toBe(false);
      expect(env.execute({kind:"configureSpeaker",speaker:{...speaker,trackId}}).ok).toBe(true);
      expect(env.observeComfortAt(point)).toBe(4);expect(storeEnvironmentMusicFactor(env.getView(),point,true)).toBeNull();
    }
    expect(env.execute({kind:"configureSpeaker",speaker:{...speaker,volume:100}}).ok).toBe(true);
    expect(env.observeComfortAt(point)).toBe(4);
    expect(env.execute({kind:"configureSpeaker",speaker:{...speaker,enabled:false}}).ok).toBe(true);
    expect(env.observeComfortAt(point)).toBe(4);
    expect(StoreEnvironmentService.restore(env.exportSnapshot(),layout,economy,effects).exportSnapshot()).toEqual(env.exportSnapshot());
    expect(env.execute({kind:"configureSpeaker",speaker:null}).ok).toBe(true);expect(env.exportSnapshot()).toEqual(before);
  });
});

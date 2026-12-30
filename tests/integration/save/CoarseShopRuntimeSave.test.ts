import { describe, expect, it } from "vitest";
import { GameRuntime } from "../../../assets/scripts/bootstrap/GameRuntime";
import { validateGameSaveSnapshot, GameSaveValidationError } from "../../../assets/scripts/application/save/GameSaveSnapshotValidator";
import { PRODUCTION_GAME_CONFIG } from "../../fixtures/config/ProductionConfigFixture";
import { EMPTY_UI_SEQUENCES, SAVE_UI_SEQUENCES, stockShopForSales, runUntilEmployeeCheckout, advanceSaveRuntimeBy } from "../../fixtures/save/SaveRuntimeFixture";
const config=PRODUCTION_GAME_CONFIG;
const saveOptions={savedAt:"2026-12-30T04:00:00.000Z",saveId:"coarse-test",uiSequences:EMPTY_UI_SEQUENCES};
const fresh=()=>GameRuntime.createNewFromConfig(config,undefined,undefined,undefined,"coarse80-v1");

describe("027B opt-in production runtime / strict persisted room profile",()=>{
  it("creates actual coarse region/dynamic route and editor adapters, commits a real decoration, persists and restores exactly",()=>{
    const runtime=fresh();
    expect(runtime.getStoreLayoutSnapshot()).toMatchObject({schemaVersion:4,roomProfile:"coarse80-v1"});
    expect(runtime.navigation.getRegionOverride("scene_shop")?.obstacles.find(item=>item.id==="checkout_counter")).toMatchObject({x:640,y:112,width:160,height:160});
    expect(runtime.customerSimulation.getRoute().queuePointIds).toHaveLength(3);
    const view=runtime.storeLayout.getInteriorDraftView();
    expect(view.placementGrid).toEqual({originX:160,originY:32,cellSize:80,cols:8,rows:7});
    expect(view.modules.find(item=>item.catalogId==="shelf_snacks")?.placement).toEqual({gridX:1,gridY:3,footprint:{cellsX:3,cellsY:1}});
    const anchor=runtime.storeLayout.getInteriorPlacementAnchor(170,530);
    expect(anchor).toEqual({gridX:10,gridY:32});
    runtime.storeLayout.startDraft();
    expect(runtime.storeLayout.addInteriorModule("deco_warm_lamp",anchor.gridX,anchor.gridY,0,"new-coarse-lamp").ok).toBe(true);
    expect(runtime.commitStoreLayoutDraft().ok).toBe(true);
    runtime.reconcileStoreLayoutAfterCommit();
    const snapshot=runtime.exportSaveSnapshot(saveOptions);
    expect(snapshot.schemaVersion).toBe(7);
    expect(snapshot.layout.instances.find(item=>item.id==="new-coarse-lamp")).toMatchObject(anchor);
    expect(snapshot.layout).toMatchObject({schemaVersion:4,roomProfile:"coarse80-v1"});
    const restored=GameRuntime.restoreFromSave(snapshot,config);
    expect(restored.exportSaveSnapshot(saveOptions)).toEqual(snapshot);
    expect(restored.storeLayout.getDefinition().interiorPlacementGrid?.cellSize).toBe(80);
    expect(restored.customerSimulation.getRoute()).toEqual(runtime.customerSimulation.getRoute());
    expect(restored.navigation.getRegionOverride("scene_shop")?.obstacles.find(item=>item.id==="new-coarse-lamp")).toMatchObject({x:160,y:512,width:80,height:80});
  });
  it("uses real draft transaction to expand 8×7 to 8×8 once, charges once and persists the open row",()=>{
    const runtime=fresh();
    const before=runtime.economy.getWalletBalanceCents();
    runtime.storeLayout.startDraft();
    expect(runtime.storeLayout.unlockExtension("north_bay").ok).toBe(true);
    expect(runtime.commitStoreLayoutDraft().ok).toBe(true);
    runtime.reconcileStoreLayoutAfterCommit();
    expect(runtime.economy.getWalletBalanceCents()).toBeLessThan(before);
    const paid=runtime.economy.getWalletBalanceCents();
    expect(runtime.storeLayout.getInteriorDraftView().placementGrid?.rows).toBe(8);
    expect(runtime.navigation.getRegionOverride("scene_shop")?.obstacles.some(item=>item.id==="closed_north_bay")).toBe(false);
    runtime.storeLayout.startDraft();
    expect(runtime.storeLayout.unlockExtension("north_bay").ok).toBe(false);
    runtime.storeLayout.cancelDraft();
    expect(runtime.economy.getWalletBalanceCents()).toBe(paid);
    const snapshot=runtime.exportSaveSnapshot(saveOptions);
    const restored=GameRuntime.restoreFromSave(snapshot,config);
    expect(restored.storeLayout.getInteriorDraftView().placementGrid?.rows).toBe(8);
    expect(restored.exportSaveSnapshot(saveOptions)).toEqual(snapshot);
  });
  it("real stocked coarse shop saves in-flight employee checkout and resumes with same ledger and sales",()=>{
    const runtime=fresh();
    stockShopForSales(runtime,5);
    runUntilEmployeeCheckout(runtime);
    const options={...saveOptions,uiSequences:SAVE_UI_SEQUENCES};
    const inFlight=runtime.exportSaveSnapshot(options);
    expect(inFlight.schemaVersion).toBe(7);
    expect(runtime.checkoutService.getActive()).not.toBeNull();
    const restored=GameRuntime.restoreFromSave(inFlight,config);
    expect(restored.exportSaveSnapshot(options)).toEqual(inFlight);
    advanceSaveRuntimeBy(runtime,120);
    advanceSaveRuntimeBy(restored,120);
    expect(restored.exportSaveSnapshot(options)).toEqual(runtime.exportSaveSnapshot(options));
    expect(restored.checkoutService.getView().completedCount).toBeGreaterThan(0);
  });
  it("old v3 slots remain legacy, even while coarse runtime is in memory; no geometry migration",()=>{
    const old=GameRuntime.createNewFromConfig(config);
    const snapshot=old.exportSaveSnapshot(saveOptions);
    expect(snapshot.layout.schemaVersion).toBe(3);
    expect(snapshot.layout).not.toHaveProperty("roomProfile");
    fresh();
    const restored=GameRuntime.restoreFromSave(snapshot,config);
    expect(restored.storeLayout.getDefinition().interiorPlacementGrid).toBeUndefined();
    expect(restored.exportSaveSnapshot(saveOptions)).toEqual(snapshot);
  });
  it("marked corrupt layout is rejected, never default-recovered or made current",()=>{
    const runtime=fresh();
    const snapshot=runtime.exportSaveSnapshot(saveOptions);
    const corrupted=[
      {...snapshot.layout,roomProfile:"unknown"},
      {...snapshot.layout,roomProfile:undefined},
      {...snapshot.layout,schemaVersion:3},
      {...snapshot.layout,instances:snapshot.layout.instances.map(item=>item.id==="shelf_snacks_main"?{...item,gridX:item.gridX+1}:item)},
      {...snapshot.layout,instances:snapshot.layout.instances.filter(item=>item.id!=="shelf_daily_main")},
    ];
    for(const layout of corrupted) {
      expect(()=>validateGameSaveSnapshot({...snapshot,layout},config)).toThrow(GameSaveValidationError);
      expect(()=>GameRuntime.restoreFromSave({...snapshot,layout},config)).toThrow(GameSaveValidationError);
      expect(GameRuntime.peek()).toBe(runtime);
    }
    expect(()=>validateGameSaveSnapshot({...snapshot,layout:undefined},config)).toThrow(GameSaveValidationError);
    expect(()=>validateGameSaveSnapshot({...snapshot,schemaVersion:6},config)).toThrow(GameSaveValidationError);
    expect(runtime.exportSaveSnapshot(saveOptions)).toEqual(snapshot);
  });
  it("validates saved player against actual coarse region, not stale baked 025 shelves",()=>{
    const runtime=fresh();
    const snapshot=runtime.exportSaveSnapshot(saveOptions);
    // x=160..800 interior; (480,440) lies in an old baked fine shelf but is free in new geometry.
    const valid={...snapshot,navigation:{...snapshot.navigation,regionId:"scene_shop",position:{x:520,y:440}}};
    expect(validateGameSaveSnapshot(valid,config).navigation.position).toEqual({x:520,y:440});
    const blocked={...snapshot,navigation:{...snapshot.navigation,regionId:"scene_shop",position:{x:730,y:150}}};
    expect(()=>validateGameSaveSnapshot(blocked,config)).toThrow(GameSaveValidationError);
  });
});

/** TASK-035C: decoration application service composed with authoritative committed store layout & economy. */
import type { StoreLayoutService } from "../layout/StoreLayoutService";
import type { StoreLayoutEffectsService } from "../layout/StoreEffectsService";
import type { ShopEconomy } from "../../domain/shop/ShopEconomy";
import type { StoreLayoutDefinition, StoreRect } from "../../domain/layout/StoreLayoutTypes";
import { closedStoreAreas } from "../../domain/layout/StoreLayoutRules";
import { createStorePlacementGridSpace, gridSpaceRect } from "../../domain/layout/GridSpace";
import {
  EMPTY_STORE_ENVIRONMENT, STORE_ENVIRONMENT_SCHEMA_VERSION, STORE_ENVIRONMENT_ATTRACTION_CAP_BPS,
  WALLPAPERS, FLOOR_MATERIALS, SHELF_REWARDS, WALL_DECORATIONS, SPEAKER_TIERS, STORE_TRACKS, applyStoreExperienceScore,
  type StoreEnvironmentSnapshot, type StoreEnvironmentCommand, type ShelfAttachment, type WallPosition, type WallDecoration,
  type StoreSpeaker,
} from "../../domain/environment/StoreEnvironment";
type Point = { readonly x: number; readonly y: number };
export interface EnvironmentWallSlot extends WallPosition { readonly point: Point; readonly displayName: string; readonly side: "north"|"south"|"east"|"west" }
export interface EnvironmentShelfHost { readonly id: string; readonly containerId: string; readonly name: string; readonly rect: StoreRect; readonly capacity: number; readonly artKey: string }
export interface StoreEnvironmentView {
  readonly snapshot: StoreEnvironmentSnapshot;
  readonly level: number;
  readonly surfaceComfort: number;
  readonly hosts: readonly EnvironmentShelfHost[];
  readonly wallSlots: readonly EnvironmentWallSlot[];
  readonly speaker: { readonly position: EnvironmentWallSlot; readonly radiusPx: number; readonly comfort: number; readonly trackAvailable: boolean } | null;
}
type InputRecord = Record<string, unknown>;
const finite = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
const own = (o: object, k: unknown): k is string => typeof k === "string" && Object.prototype.hasOwnProperty.call(o,k);
function object(v:unknown): v is InputRecord { return typeof v==="object" && v!==null && !Array.isArray(v); }
function keys(v:unknown, expected:readonly string[]): v is InputRecord {return object(v)&&Object.keys(v).length===expected.length&&expected.every(k=>Object.prototype.hasOwnProperty.call(v,k));}
const sameWall = (a:WallPosition,b:WallPosition):boolean=>a.wallId===b.wallId&&a.slot===b.slot;
const compare=(a:string,b:string):number=>a<b?-1:a>b?1:0;
function copy(s:StoreEnvironmentSnapshot):StoreEnvironmentSnapshot {
  return {schemaVersion:1,wallpaperId:s.wallpaperId,floorMaterialId:s.floorMaterialId,
    shelfAttachments:s.shelfAttachments.map(a=>({...a})).sort((a,b)=>compare(a.hostId,b.hostId)||compare(a.kind,b.kind)),
    wallDecorations:s.wallDecorations.map(a=>({...a})).sort((a,b)=>compare(a.wallId,b.wallId)||a.slot-b.slot),
    speaker:s.speaker===null?null:{...s.speaker}};
}
function inside(p:Point,r:StoreRect):boolean{return p.x>=r.x&&p.x<r.x+r.width&&p.y>=r.y&&p.y<r.y+r.height;}
function distanceToRect(point:Point,r:StoreRect):number {
  return Math.hypot(Math.max(r.x-point.x,0,point.x-r.x-r.width),Math.max(r.y-point.y,0,point.y-r.y-r.height));
}
function wallSlots(definition:StoreLayoutDefinition,unlocked:readonly string[]):EnvironmentWallSlot[] {
  const grid=definition.interiorPlacementGrid;
  const room=grid===undefined?gridSpaceRect(createStorePlacementGridSpace(definition,unlocked)):{x:grid.origin.x,y:grid.origin.y,width:grid.cols*grid.cellSize,height:grid.maxRows*grid.cellSize};
  const step=grid?.cellSize??80,center={x:room.x+room.width/2,y:room.y+room.height/2};
  const entrance=definition.fixedRegions.find(r=>r.kind==="entrance")?.rect;
  const slots:EnvironmentWallSlot[]=[];
  for(const wall of definition.fixedRegions.filter(r=>r.kind==="wall").slice().sort((a,b)=>compare(a.id,b.id))){
    const r=wall.rect;
    const vertical=r.height>=r.width;
    const nearSide=vertical?r.x+r.width/2<center.x:r.y+r.height/2<center.y;
    const side:EnvironmentWallSlot["side"]=vertical?(nearSide?"west":"east"):(nearSide?"south":"north");
    const left=vertical?Math.max(r.y,room.y):Math.max(r.x,room.x);
    const right=vertical?Math.min(r.y+r.height,room.y+room.height):Math.min(r.x+r.width,room.x+room.width);
    const count=Math.floor((right-left)/step);
    for(let slot=0;slot<count;slot++){
      const offset=left+(slot+.5)*step;
      const point=vertical?{x:nearSide?r.x+r.width:r.x,y:offset}:{x:offset,y:nearSide?r.y+r.height:r.y};
      // Stable fixed wall hosts; entrance gap cannot accept a wall slot.
      if(entrance&&inside(point,entrance))continue;
      slots.push({wallId:wall.id,slot,point,side,displayName:`${wall.displayName} ${slot+1}段`});
    }
  }
  return slots;
}
export class StoreEnvironmentError extends Error { public constructor(public readonly code:string){super(code);this.name="StoreEnvironmentError";} }
export type StoreEnvironmentResult = {readonly ok:true}|{readonly ok:false;readonly reason:string};
export class StoreEnvironmentService {
  private state:StoreEnvironmentSnapshot;
  private constructor(private readonly layout:StoreLayoutService,private readonly economy:ShopEconomy,private readonly effects:StoreLayoutEffectsService,state:StoreEnvironmentSnapshot){
    this.state=copy(state);
  }
  public static createNew(layout:StoreLayoutService,economy:ShopEconomy,effects:StoreLayoutEffectsService):StoreEnvironmentService {
    return new StoreEnvironmentService(layout,economy,effects,EMPTY_STORE_ENVIRONMENT);
  }
  public static restore(raw:unknown,layout:StoreLayoutService,economy:ShopEconomy,effects:StoreLayoutEffectsService):StoreEnvironmentService {
    const service=StoreEnvironmentService.createNew(layout,economy,effects);
    service.state=service.validate(raw);
    return service;
  }
  private getHosts():EnvironmentShelfHost[] {
    return this.layout.getInstances().flatMap(i=>{
      if(i.kind!=="shelf"||i.spaceId!=="shop_floor")return [];
      const c=this.layout.getCatalogEntry(i.catalogId),rect=this.layout.getWorldRect(i.id);
      if(!c||!rect||!c.shelfContainerId)return [];
      return [{id:i.id,containerId:c.shelfContainerId,name:c.displayName,rect:{...rect},capacity:this.economy.getContainerCapacity(c.shelfContainerId),artKey:c.artKey}];
    }).sort((a,b)=>compare(a.id,b.id));
  }
  private getWallSlots():EnvironmentWallSlot[]{return wallSlots(this.layout.getDefinition(),this.layout.getSnapshot().unlockedRegions);}
  private position(raw:InputRecord,slots:readonly EnvironmentWallSlot[]):WallPosition {
    if(typeof raw.wallId!=="string"||!Number.isSafeInteger(raw.slot)||!slots.some(p=>p.wallId===raw.wallId&&p.slot===raw.slot))throw new StoreEnvironmentError("ENV_INVALID_WALL_SLOT");
    return {wallId:raw.wallId,slot:raw.slot as number};
  }
  private validate(raw:unknown):StoreEnvironmentSnapshot {
    if(!keys(raw,["schemaVersion","wallpaperId","floorMaterialId","shelfAttachments","wallDecorations","speaker"])||raw.schemaVersion!==STORE_ENVIRONMENT_SCHEMA_VERSION)throw new StoreEnvironmentError("ENV_INVALID_SCHEMA");
    if(!own(WALLPAPERS,raw.wallpaperId)||!own(FLOOR_MATERIALS,raw.floorMaterialId))throw new StoreEnvironmentError("ENV_UNKNOWN_SURFACE");
    const hosts=this.getHosts(),slots=this.getWallSlots();
    if(!Array.isArray(raw.shelfAttachments)||raw.shelfAttachments.length>hosts.length*2||!Array.isArray(raw.wallDecorations)||raw.wallDecorations.length>slots.length)throw new StoreEnvironmentError("ENV_INVALID_COLLECTION");
    const attachments:ShelfAttachment[]=[];
    for(const a of raw.shelfAttachments){
      if(!keys(a,["hostId","kind"])||typeof a.hostId!=="string"||!hosts.some(h=>h.id===a.hostId)||!own(SHELF_REWARDS,a.kind))throw new StoreEnvironmentError("ENV_INVALID_SHELF_HOST");
      const kind=a.kind as ShelfAttachment["kind"];
      if(this.economy.getShopLevel()<SHELF_REWARDS[kind].unlockLevel)throw new StoreEnvironmentError("ENV_REWARD_LOCKED");
      if(attachments.some(p=>p.hostId===a.hostId&&p.kind===kind))throw new StoreEnvironmentError("ENV_DUPLICATE_SHELF_SLOT");
      attachments.push({hostId:a.hostId,kind});
    }
    const walls:WallDecoration[]=[];
    for(const a of raw.wallDecorations){
      if(!keys(a,["wallId","slot","kind"])||!own(WALL_DECORATIONS,a.kind))throw new StoreEnvironmentError("ENV_INVALID_WALL_DECORATION");
      const position=this.position(a,slots);
      if(walls.some(p=>sameWall(p,position)))throw new StoreEnvironmentError("ENV_DUPLICATE_WALL_SLOT");
      walls.push({...position,kind:a.kind as WallDecoration["kind"]});
    }
    let speaker:StoreSpeaker|null=null;
    if(raw.speaker!==null){
      const a=raw.speaker;
      if(!keys(a,["wallId","slot","quality","trackId","volume","enabled"])||!own(SPEAKER_TIERS,a.quality)||!own(STORE_TRACKS,a.trackId)||!Number.isSafeInteger(a.volume)||!finite(a.volume)||a.volume<0||a.volume>100||typeof a.enabled!=="boolean")throw new StoreEnvironmentError("ENV_INVALID_SPEAKER");
      const position=this.position(a,slots);
      if(walls.some(p=>sameWall(p,position)))throw new StoreEnvironmentError("ENV_DUPLICATE_WALL_SLOT");
      speaker={...position,quality:a.quality as StoreSpeaker["quality"],trackId:a.trackId as StoreSpeaker["trackId"],volume:a.volume,enabled:a.enabled};
    }
    return copy({schemaVersion:1,wallpaperId:raw.wallpaperId as StoreEnvironmentSnapshot["wallpaperId"],floorMaterialId:raw.floorMaterialId as StoreEnvironmentSnapshot["floorMaterialId"],shelfAttachments:attachments,wallDecorations:walls,speaker});
  }
  public reconcileCommittedLayout():void {
    const hosts=new Set(this.getHosts().map(h=>h.id));
    this.state={...this.state,shelfAttachments:this.state.shelfAttachments.filter(a=>hosts.has(a.hostId))};
  }
  public exportSnapshot():StoreEnvironmentSnapshot {return this.validate(this.state);}
  public execute(command:StoreEnvironmentCommand):StoreEnvironmentResult {
    const s=this.state;
    let candidate:StoreEnvironmentSnapshot=s;
    try {
      switch(command.kind){
        case "wallpaper":candidate={...s,wallpaperId:command.id};break;
        case "floor":candidate={...s,floorMaterialId:command.id};break;
        case "mountShelf":
          candidate={...s,shelfAttachments:[...s.shelfAttachments,{hostId:command.hostId,kind:command.reward}]};break;
        case "unmountShelf":candidate={...s,shelfAttachments:s.shelfAttachments.filter(a=>a.hostId!==command.hostId||a.kind!==command.reward)};break;
        case "mountWall":candidate={...s,wallDecorations:[...s.wallDecorations,{...command.position,kind:command.decoration}]};break;
        case "unmountWall":candidate={...s,wallDecorations:s.wallDecorations.filter(a=>!sameWall(a,command.position))};break;
        case "configureSpeaker":candidate={...s,speaker:command.speaker};break;
        default:return {ok:false,reason:"ENV_UNKNOWN_COMMAND"};
      }
      this.state=this.validate(candidate);
      return {ok:true};
    } catch(error){return {ok:false,reason:error instanceof StoreEnvironmentError?error.code:"ENV_INVALID_COMMAND"};}
  }
  public getView():StoreEnvironmentView {
    const slots=this.getWallSlots();
    const audio=this.state.speaker;
    const position=audio===null?undefined:slots.find(p=>sameWall(p,audio));
    const tier=audio===null?null:SPEAKER_TIERS[audio.quality];
    const available=audio!==null&&STORE_TRACKS[audio.trackId].isAvailable;
    const active=audio!==null&&audio.enabled&&available&&audio.volume>0;
    const cell=this.layout.getDefinition().interiorPlacementGrid?.cellSize??80;
    return {snapshot:copy(this.state),level:this.economy.getShopLevel(),surfaceComfort:WALLPAPERS[this.state.wallpaperId].comfort+FLOOR_MATERIALS[this.state.floorMaterialId].comfort,
      hosts:this.getHosts(),wallSlots:slots,speaker:audio===null||position===undefined||tier===null?null:{position,radiusPx:active?Math.max(1,Math.floor(tier.radiusCells*Math.min(1,audio.volume/50)))*cell:0,comfort:active&&audio.volume>=25&&audio.volume<=75?tier.comfort:0,trackAvailable:available}};
  }
  /** The existing price/patience effects are untouched. New preference weights only affect actual available compatible offers. */
  public offerAttractionBonusBps(containerId:string,itemId:string):number {
    const host=this.getHosts().find(h=>h.containerId===containerId);
    if(!host)return 0;
    try {
      const stock=this.economy.getInventoryRecord(containerId,itemId);
      if(!stock||stock.quantity<=stock.reservedQuantity||!this.economy.isShelfItemAllowed(containerId,itemId))return 0;
      const existing=this.effects.resolveInterior(containerId,itemId);
      const base=existing.purchaseWeightBonusBps;
      const cell=this.layout.getDefinition().interiorPlacementGrid?.cellSize??80;
      let bonus=0;
      const floorByCatalog=new Map<string,number>();
      const configured=new Set(existing.contributions.filter(c=>c.kind==="local_purchase_weight").map(c=>c.sourceCatalogId));
      for(const instance of this.layout.getInstances()){
        if(instance.kind!=="decoration"||instance.spaceId!=="shop_floor"||configured.has(instance.catalogId))continue;
        const rect=this.layout.getWorldRect(instance.id);if(!rect)continue;
        const distance=Math.hypot(Math.max(host.rect.x-rect.x-rect.width,0,rect.x-host.rect.x-host.rect.width),Math.max(host.rect.y-rect.y-rect.height,0,rect.y-host.rect.y-host.rect.height));
        const contribution=Math.max(0,Math.round(250*(1-distance/(cell*2))));
        floorByCatalog.set(instance.catalogId,Math.max(floorByCatalog.get(instance.catalogId)??0,contribution));
      }
      bonus+=Array.from(floorByCatalog.values()).reduce((a,b)=>a+b,0);
      for(const a of this.state.shelfAttachments)if(a.hostId===host.id)bonus+=SHELF_REWARDS[a.kind].bonusBps;
      const slots=this.getWallSlots();
      for(const a of this.state.wallDecorations){
        const slot=slots.find(p=>sameWall(p,a));if(!slot)continue;
        const d=WALL_DECORATIONS[a.kind];
        const distance=distanceToRect(slot.point,host.rect);
        if(distance<=d.radiusCells*cell)bonus+=Math.round(d.bonusBps*Math.max(0,1-distance/(d.radiusCells*cell)));
      }
      return Math.min(STORE_ENVIRONMENT_ATTRACTION_CAP_BPS,base+bonus);
    }catch{return 0;}
  }
  /** Net addition for wrapping an already existing StoreLayoutDemandPolicy; avoid multiplying floor effects twice. */
  public additionalOfferAttractionBonusBps(containerId:string,itemId:string):number {
    const total=this.offerAttractionBonusBps(containerId,itemId);
    if(total<=0)return 0;
    try{return Math.max(0,total-this.effects.resolveInterior(containerId,itemId).purchaseWeightBonusBps);}catch{return 0;}
  }
  /** A actual customer path calls this on its visited positions; no synthetic guest, no timer or recording. */
  public observeComfortAt(point:Point):number {
    if(!finite(point.x)||!finite(point.y))return 0;
    const definition=this.layout.getDefinition(),snapshot=this.layout.getSnapshot();
    const room=gridSpaceRect(createStorePlacementGridSpace(definition,snapshot.unlockedRegions));
    if(!inside(point,room)||definition.fixedRegions.some(r=>r.kind!=="entrance"&&inside(point,r.rect))||closedStoreAreas(snapshot,definition).some(r=>inside(point,r.rect)))return 0;
    if(this.layout.getModulesAtWorldPoint(point.x,point.y).some(i=>i.spaceId==="shop_floor"))return 0;
    const view=this.getView();
    const speaker=view.speaker;
    const bonus=speaker!==null&&speaker.radiusPx>0&&Math.hypot(point.x-speaker.position.point.x,point.y-speaker.position.point.y)<=speaker.radiusPx?speaker.comfort:0;
    return view.surfaceComfort+bonus;
  }
  public applyExperienceScore(base:number,observedComfort:number,completed:boolean):number{return applyStoreExperienceScore(base,observedComfort,completed);}
}

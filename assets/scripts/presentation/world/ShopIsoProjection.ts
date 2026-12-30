/** TASK-027A. One ground-plane transform for presentation, never persisted. Cocos uses y-up. */
import { groundToControl, controlToGround } from "../../application/world/PlayerControlSpace";
import type { Direction, WorldPosition } from "../../domain/world/WorldPosition";

export const SHOP_ISO_SCALE = 0.54;
export const SHOP_ISO_ACTOR_SCALE = 0.88;
export interface IsoRect { readonly x: number; readonly y: number; readonly width: number; readonly height: number; }
export interface IsoBounds { readonly minX: number; readonly maxX: number; readonly minY: number; readonly maxY: number; }

export function projectShopPoint(x: number, y: number): WorldPosition {
  const v=groundToControl("shop-iso",{x,y});
  return { x: v.x * SHOP_ISO_SCALE, y: v.y * SHOP_ISO_SCALE };
}
export function unprojectShopPoint(x: number, y: number): WorldPosition {
  return controlToGround("shop-iso",{x:x/SHOP_ISO_SCALE,y:y/SHOP_ISO_SCALE});
}
export function projectShopRect(rect: IsoRect): readonly WorldPosition[] {
  const { x, y, width: w, height: h } = rect;
  return [projectShopPoint(x,y), projectShopPoint(x+w,y), projectShopPoint(x+w,y+h), projectShopPoint(x,y+h)];
}
/** Historical 027 ground-normalized direction (kept for comparison tests only). 028 production uses screen control metric directly. */
export function shopGroundIntent(intent: WorldPosition): WorldPosition {
  const length = Math.hypot(intent.x, intent.y);
  if (!length || !Number.isFinite(length)) return { x:0,y:0 };
  const ground = unprojectShopPoint(intent.x,intent.y);
  const groundLength = Math.hypot(ground.x, ground.y);
  return { x:ground.x / groundLength * length, y:ground.y / groundLength * length };
}
const DIRECTIONS: readonly Direction[] = ["right","up_right","up","up_left","left","down_left","down","down_right"];
export function screenDirectionForGroundVector(x:number,y:number):Direction {
  const p=projectShopPoint(x,y);
  return DIRECTIONS[(Math.round(Math.atan2(p.y,p.x)*4/Math.PI)+8)%8]!;
}
export function shopScreenDirection(direction: Direction): Direction {
  const x = direction.includes("right") ? 1 : direction.includes("left") ? -1 : 0;
  const y = direction.includes("up") ? 1 : direction.includes("down") ? -1 : 0;
  return screenDirectionForGroundVector(x,y);
}
/** Ground bounds in the depth plane x, -y; increasing both moves nearer the camera. */
export function isoRectBounds(r: IsoRect): IsoBounds {
  return {minX:r.x,maxX:r.x+r.width,minY:-r.y-r.height,maxY:-r.y};
}
export function isoActorBounds(x:number,y:number): IsoBounds {
  return isoRectBounds({x:x-8,y:y-5,width:16,height:10});
}
export function isoDepthRelation(a: IsoBounds,b: IsoBounds): number {
  const ax0=a.minX-a.maxY,ax1=a.maxX-a.minY,bx0=b.minX-b.maxY,bx1=b.maxX-b.minY,eps=1e-7;
  if(ax1<=bx0+eps||bx1<=ax0+eps)return 0;
  const ab=a.maxX<=b.minX+eps||a.maxY<=b.minY+eps;
  const ba=b.maxX<=a.minX+eps||b.maxY<=a.minY+eps;
  return ab&&!ba?-1:ba&&!ab?1:0;
}
export function isoDepthOrder<T>(entries: readonly T[], bounds:(entry:T)=>IsoBounds, id:(entry:T)=>string): {order:T[];cycles:string[]} {
  const n=entries.length, rects=entries.map(bounds), adj:number[][]=Array.from({length:n},()=>[]), degree=Array<number>(n).fill(0), done=new Set<number>(), order:T[]=[], cycles:string[]=[];
  for(let i=0;i<n;i++) for(let j=i+1;j<n;j++){
    const rel=isoDepthRelation(rects[i]!,rects[j]!); if(!rel)continue;
    const [a,b]=rel<0?[i,j]:[j,i];adj[a]!.push(b!);degree[b!]!++;
  }
  const center=(a:IsoBounds)=>(a.minX+a.maxX+a.minY+a.maxY)/2;
  const sorted=Array.from({length:n},(_,i)=>i).sort((i,j)=>center(rects[i]!)-center(rects[j]!)||id(entries[i]!).localeCompare(id(entries[j]!)));
  for(let k=0;k<n;k++){
    let i=sorted.find(v=>!done.has(v)&&degree[v]===0);
    if(i===undefined){i=sorted.find(v=>!done.has(v))!;cycles.push(id(entries[i]!));}
    done.add(i);order.push(entries[i]!);for(const j of adj[i]!)degree[j]!--;
  }
  return {order,cycles};
}

/** Weak metadata shared by Cocos adapters, independent of engine classes. */
const roots=new WeakSet<object>();
const footprints=new WeakMap<object,IsoBounds>();
export function flagShopIsoRoot(root:object):void{roots.add(root);}
export function isShopIsoRoot(root:object|null|undefined):boolean{return !!root&&roots.has(root);}
export function setIsoFootprint(node:object,rect: IsoRect):void{footprints.set(node,isoRectBounds(rect));}
export function setIsoActorFoot(node:object,x:number,y:number):void{footprints.set(node,isoActorBounds(x,y));}
export function getIsoBounds(node:object):IsoBounds|undefined{return footprints.get(node);}
export function viewPoint(root:object|null|undefined,x:number,y:number):WorldPosition{return isShopIsoRoot(root)?projectShopPoint(x,y):{x,y};}

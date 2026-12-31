import {isFlexibleBackroom} from "../../domain/layout/FlexibleBackroomProfile";
import { Color, Graphics, Node, UITransform } from "cc";
import { BACKROOM_FIXED_ZONING,isControlledBackroom } from "../../domain/layout/BackroomControlledProfile";
import { deriveBackroomPartition } from "../../domain/layout/BackroomGeometryPrototype";
import type { StoreLayoutDefinition } from "../../domain/layout/StoreLayoutTypes";
import type { RegionDefinition } from "../../domain/world/RegionDefinition";
import { projectShopPoint, projectShopRect, type IsoRect, setIsoFootprint } from "./ShopIsoProjection";
type Point = {readonly x:number;readonly y:number};
const ink = new Color(54,43,35);
const wood = new Color(151,105,69);
const top = new Color(210,170,112);
const left = new Color(132,87,57);
const right = new Color(102,71,52);
export function isoPolygon(g:Graphics,points:readonly Point[],fill:Color,stroke?:Color,lineWidth=1):void{
  if(!points.length)return;
  g.moveTo(points[0]!.x,points[0]!.y);
  for(let i=1;i<points.length;i++)g.lineTo(points[i]!.x,points[i]!.y);
  g.close();g.fillColor=fill;g.fill();
  if(stroke){g.strokeColor=stroke;g.lineWidth=lineWidth;g.moveTo(points[0]!.x,points[0]!.y);for(let i=1;i<points.length;i++)g.lineTo(points[i]!.x,points[i]!.y);g.close();g.stroke();}
}
export function isoGroundRect(g:Graphics,r:IsoRect,fill:Color,stroke?:Color,lineWidth=1):void{
  isoPolygon(g,projectShopRect(r),fill,stroke,lineWidth);
}
function raise(p:Point,z:number):Point{return{x:p.x,y:p.y+z};}
function quad(g:Graphics,a:Point,b:Point,lo:number,hi:number,fill:Color,edge?:Color):void{
  isoPolygon(g,[raise(a,lo),raise(b,lo),raise(b,hi),raise(a,hi)],fill,edge);
}
function lerp(a:Point,b:Point,t:number):Point{return{x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t};}
function box(g:Graphics,r:IsoRect,h:number,colors:readonly [Color,Color,Color]=[top,left,right]):readonly Point[]{
  const p=projectShopRect(r), a=p[0]!,b=p[1]!,c=p[2]!;
  quad(g,a,b,0,h,colors[1],ink);quad(g,b,c,0,h,colors[2],ink);
  isoPolygon(g,p.map(q=>raise(q,h)),colors[0],ink);
  return p;
}
function shelfFace(g:Graphics,a:Point,b:Point,h:number,count:number,palette:readonly Color[]):void{
  for(let row=0;row<2;row++){
    const lo=5+row*(h-10)/2,hi=lo+(h-10)/2-4;
    quad(g,lerp(a,b,0.035),lerp(a,b,.965),lo,hi,new Color(86,59,41));
    for(let j=0;j<count;j++){
      const start=(j+.18)/count,end=(j+.79)/count;
      const height=(hi-lo)*(.68+(j%3)*.098);
      quad(g,lerp(a,b,start),lerp(a,b,end),lo+1,lo+height,palette[(j+row*2)%palette.length]!);
      quad(g,lerp(a,b,start),lerp(a,b,end),lo+3,Math.min(lo+6,lo+height),new Color(242,219,181,210));
    }
    quad(g,a,b,hi,hi+3,wood);
  }
}
const palette=[new Color(185,86,60),new Color(220,175,72),new Color(90,141,111),new Color(109,156,182),new Color(236,201,151)];
export function shopPropHeight(kind:string,key:string):number{
  if(kind==="rest_chair")return 34;
  if(key.startsWith("prototype_partition_"))return 18;
  if(key.startsWith("warehouse_"))return 40;
  if(kind==="shelf")return key.includes("hot_food")?29:key.includes("island")?28:key.includes("cold_double")?30:key.includes("cold")||key.includes("drink")?48:43;
  if(key.includes("dining_table"))return 23;
  if(key.includes("dining_bar"))return 31;
  if(kind==="counter")return 30;
  if(kind==="storage")return 40;
  if(key.includes("rug"))return 0;
  if(key.includes("lamp"))return 44;
  if(key.includes("plant")||key.includes("flower"))return 33;
  return 30;
}
export function drawIsoProp(g:Graphics,rect:IsoRect,kind:string,key:string):void{
  const height=shopPropHeight(kind,key);
  if(kind==="rest_chair"){
    // Real 1-cell footprint; chair inset is a visual cutaway, not different collision.
    box(g,{x:rect.x+12,y:rect.y+13,width:rect.width-24,height:rect.height-23},11,[new Color(167,126,83),new Color(110,77,51),new Color(90,63,43)]);
    boxRaised(g,{x:rect.x+12,y:rect.y+rect.height-20,width:rect.width-24,height:9},11,23,[new Color(204,180,134),new Color(148,113,74),new Color(111,83,58)]);
    boxRaised(g,{x:rect.x+17,y:rect.y+17,width:rect.width-34,height:rect.height-38},11,4,[new Color(120,159,120),new Color(78,113,84),new Color(63,93,68)]);return;
  }
  if(key.startsWith("prototype_partition_")){box(g,rect,height,[new Color(183,197,194),new Color(105,135,134),new Color(83,108,109)]);return;}
  if(key.startsWith("warehouse_")){
    const p=box(g,rect,height,[new Color(150,167,166),new Color(89,112,115),new Color(67,88,91)]);
    for(const [a,b] of [[p[0]!,p[1]!],[p[1]!,p[2]!]] as const){for(let row=0;row<2;row++){const lo=4+row*17;quad(g,lerp(a,b,.06),lerp(a,b,.94),lo,lo+13,new Color(55,75,78));quad(g,a,b,lo+13,lo+16,new Color(137,157,155));}}return;
  }
  if(key.includes("rug")){isoGroundRect(g,rect,new Color(135,104,79),new Color(90,58,40),2);return;}
  if(kind==="shelf"&&key.includes("hot_food")){
    box(g,rect,height,[new Color(212,194,158),new Color(140,112,82),new Color(109,87,65)]);
    // Three geometry heating trays in the cabinet surface (decorative, no invented stock).
    const rows=rect.width>=rect.height;
    for(let i=0;i<3;i++){
      const width=rows?rect.width/3-10:rect.width-14,heightY=rows?rect.height-14:rect.height/3-10;
      const x=rect.x+(rows?i*rect.width/3+5:7),y=rect.y+(rows?7:i*rect.height/3+5);
      boxRaised(g,{x,y,width,height:heightY},height,4,[new Color(117,114,98),new Color(76,74,68),new Color(71,66,58)]);
      const center=projectShopPoint(x+width/2,y+heightY/2);
      g.fillColor=new Color(222,153,76);g.ellipse(center.x,center.y+height+5,10,6);g.fill();
    }
    return;
  }
  if(kind==="shelf"&&key.includes("cold")){
    const p=box(g,rect,height,[new Color(186,221,227),new Color(101,154,172),new Color(77,115,137)]);
    quad(g,lerp(p[0]!,p[1]!,.05),lerp(p[0]!,p[1]!,.95),height*.15,height*.83,new Color(151,200,217),new Color(226,245,243));
    quad(g,lerp(p[1]!,p[2]!,.08),lerp(p[1]!,p[2]!,.92),height*.15,height*.83,new Color(129,185,204),new Color(225,241,242));
    return;
  }
  if(key.includes("dining_table")||key.includes("dining_bar")){
    const margin=Math.min(rect.width,rect.height)*.12;
    const legs=[{x:rect.x+margin,y:rect.y+margin},{x:rect.x+rect.width-margin-10,y:rect.y+margin},{x:rect.x+margin,y:rect.y+rect.height-margin-10},{x:rect.x+rect.width-margin-10,y:rect.y+rect.height-margin-10}];
    for(const leg of legs) box(g,{...leg,width:10,height:10},height-4,[top,left,right]);
    boxRaised(g,{x:rect.x+3,y:rect.y+3,width:rect.width-6,height:rect.height-6},height-4,4,[new Color(214,191,143),new Color(144,108,79),new Color(104,76,63)]);
    return;
  }
  if(kind==="shelf"||kind==="storage"||key.includes("display")){
    const p=box(g,rect,height, kind==="storage"?[new Color(176,147,105),new Color(131,104,72),new Color(111,84,60)]:[top,left,right]);
    const a=p[0]!,b=p[1]!,c=p[2]!;
    shelfFace(g,a,b,height,Math.max(1,Math.round(rect.width/24)),palette);
    shelfFace(g,b,c,height,Math.max(1,Math.round(rect.height/24)),palette);
    return;
  }
  if(kind==="counter"){
    box(g,rect,height,[new Color(218,187,133),new Color(97,120,105),new Color(63,99,96)]);
    const x=rect.x+rect.width*.68,y=rect.y+rect.height*.46;
    boxRaised(g,{x:x-13,y:y-10,width:28,height:25},height,12,[new Color(50,65,66),new Color(42,52,56),new Color(33,43,48)]);
    const screen=projectShopPoint(x,y);g.fillColor=new Color(142,199,174);g.rect(screen.x-8,screen.y+height+7,16,9);g.fill();
    if(key.includes(":qr-installed")){
      const qx=rect.x+rect.width*.29,qy=rect.y+rect.height*.40,point=projectShopPoint(qx,qy);
      boxRaised(g,{x:qx-9,y:qy-7,width:18,height:14},height,4,[new Color(45,124,111),new Color(37,82,78),new Color(31,64,65)]);
      g.fillColor=new Color(25,100,91);g.strokeColor=new Color(29,53,52);g.lineWidth=1.2;
      g.roundRect(point.x-9,point.y+height+4,18,21,2);g.fill();g.stroke();
      g.fillColor=new Color(237,249,225);g.rect(point.x-6,point.y+height+8,12,12);g.fill();
      // An abstract checker glyph, not a functional payment QR.
      g.fillColor=new Color(35,83,69);
      for(const [dx,dy] of [[0,0],[0,2],[2,0],[4,4],[6,0],[8,2],[10,0],[0,8],[2,6],[6,8],[8,6],[10,10]] as const){g.rect(point.x-6+dx,point.y+height+8+dy,2,2);g.fill();}
    }
    return;
  }
  const center=projectShopPoint(rect.x+rect.width/2,rect.y+rect.height/2);
  if(key.includes("plant")||key.includes("flower")){
    box(g,rect,9,[new Color(184,127,76),new Color(153,91,57),new Color(112,74,49)]);
    for(const [dx,dy,r] of [[0,17,10],[-8,21,9],[8,24,9],[0,30,10]] as const){
      g.fillColor=new Color(72+Math.round(dy/2),130+Math.round(dy/2),72);g.circle(center.x+dx,center.y+dy,r);g.fill();
    }
    if(key.includes("flower")){g.fillColor=new Color(242,170,156);g.circle(center.x+7,center.y+28,4);g.fill();}
  }else if(key.includes("lamp")){
    box(g,rect,5,[top,left,right]);g.strokeColor=ink;g.lineWidth=3;g.moveTo(center.x,center.y+5);g.lineTo(center.x,center.y+34);g.stroke();
    g.fillColor=new Color(240,204,117);g.circle(center.x,center.y+37,8);g.fill();
  }else{
    box(g,rect,height,[new Color(165,150,101),new Color(78,118,105),new Color(64,90,84)]);
  }
}
function boxRaised(g:Graphics,r:IsoRect,base:number,h:number,colors:readonly [Color,Color,Color]):void{
  const p=projectShopRect(r),a=p[0]!,b=p[1]!,c=p[2]!;
  quad(g,a,b,base,base+h,colors[1],ink);quad(g,b,c,base,base+h,colors[2],ink);
  isoPolygon(g,p.map(q=>raise(q,base+h)),colors[0],ink);
}
export interface ShopIsoEnvironmentPalette {
  readonly floorBase: Color;
  readonly floorTones: readonly [Color,Color];
  readonly floorStroke: Color;
  readonly farWall: readonly [Color,Color,Color];
  readonly nearWall: readonly [Color,Color,Color];
}
export function drawIsoFloor(g:Graphics,region:RegionDefinition,definition?:StoreLayoutDefinition,palette?:ShopIsoEnvironmentPalette):void{
  const grid=definition?.interiorPlacementGrid;
  const w=region.gridWidth*region.tileSize,h=region.gridHeight*region.tileSize;
  const boundary=grid===undefined?{x:0,y:0,width:w,height:h}:{x:grid.origin.x,y:grid.origin.y,width:grid.cols*grid.cellSize,height:grid.maxRows*grid.cellSize};
  g.fillColor=new Color(27,44,40);g.rect(-1800,-1800,3600,3600);g.fill();
  isoPolygon(g,projectShopRect(boundary).map(p=>({x:p.x+5,y:p.y-10})),new Color(17,32,30));
  isoGroundRect(g,boundary,palette?.floorBase??new Color(205,169,120),ink,2);
  // In the coarse room every visible diamond is one actual physical placement square.
  // Legacy room uses the original 32px decorative pattern; its 16px editing grid remains separate.
  const size=grid?.cellSize??32;
  const partition=definition&&(isControlledBackroom(definition)||isFlexibleBackroom(definition))?deriveBackroomPartition(definition.defaultLayout,definition,definition.flexibleBackroomPlan?.zoning??BACKROOM_FIXED_ZONING):null;
  const rear=partition?.ok?partition.partition.rearRect:null;
  for(let gy=0;gy<boundary.height;gy+=size)for(let gx=0;gx<boundary.width;gx+=size){
    const r={x:boundary.x+gx,y:boundary.y+gy,width:Math.min(size,boundary.width-gx),height:Math.min(size,boundary.height-gy)};
    const alternate=(gx/size+gy/size)%2;
    const tone=palette?.floorTones[alternate?0:1]??(alternate?new Color(222,194,151):new Color(215,184,139));
    const back=rear!==null&&r.y>=rear.y&&r.y<rear.y+rear.height;
    isoGroundRect(g,r,back?(alternate?new Color(157,183,178):new Color(146,170,167)):tone,back?new Color(118,147,144):palette?.floorStroke??new Color(195,163,119),grid?1:.55);
  }
  const far=palette?.farWall??([new Color(203,186,148),new Color(157,149,113),new Color(125,134,107)] as const);
  const near=palette?.nearWall??([new Color(178,144,95),new Color(131,103,68),new Color(111,91,62)] as const);
  if(grid!==undefined){
    const {x,y,width,height}=boundary,t=16;
    const entry=definition!.fixedRegions.find(r=>r.kind==="entrance")?.rect;
    const doorX=entry?.x??x+width/2-80,doorW=entry?.width??160;
    const pad={x:doorX,y:entry?.y??0,width:doorW,height:y-(entry?.y??0)};
    if(pad.height>0)isoGroundRect(g,pad,new Color(183,154,114),ink,1);
    // The real collision slabs remain authoritative but they are invisible outside the room.
    box(g,{x:x-t,y,width:t,height},46,far);
    box(g,{x:x-t,y:y+height,width:width+t*2,height:t},46,far);
    box(g,{x:x+width,y,width:t,height},6,near);
    if(doorX>x)box(g,{x,y:y-t,width:doorX-x,height:t},6,near);
    if(doorX+doorW<x+width)box(g,{x:doorX+doorW,y:y-t,width:x+width-doorX-doorW,height:t},6,near);
  }else{
    const walls=region.obstacles.filter(o=>o.kind==="wall"&&!o.id.startsWith("closed_"));
    walls.filter(o=>o.id==="wall_left"||o.id==="wall_top").forEach(o=>box(g,o,46,far));
    walls.filter(o=>o.id!=="wall_left"&&o.id!=="wall_top").forEach(o=>box(g,o,6,near));
  }
}
export function addIsoProp(parent:Node,name:string,rect:IsoRect,kind:string,key:string):Node{
  const node=new Node(name);node.layer=parent.layer;node.parent=parent;node.addComponent(UITransform);
  setIsoFootprint(node,rect);drawIsoProp(node.addComponent(Graphics),rect,kind,key);return node;
}

import { Color, Graphics, Node, UITransform } from "cc";
import type { StoreEnvironmentView } from "../../application/environment/StoreEnvironmentService";
import type { StoreLayoutDefinition } from "../../domain/layout/StoreLayoutTypes";
import type { RegionDefinition } from "../../domain/world/RegionDefinition";
import { drawIsoFloor, isoPolygon, shopPropHeight, type ShopIsoEnvironmentPalette } from "../world/ShopIsoArt";
import { isShopIsoRoot, projectShopPoint } from "../world/ShopIsoProjection";
import { applyWorldDepthOrder } from "../world/WorldDepthOrder";
function palette(view:StoreEnvironmentView):ShopIsoEnvironmentPalette|undefined{
  const s=view.snapshot;if(s.wallpaperId==="original"&&s.floorMaterialId==="original")return undefined;
  const c=(r:number,g:number,b:number)=>new Color(r,g,b,255);
  const base=s.floorMaterialId==="wood"?c(186,142,96):s.floorMaterialId==="stone"?c(170,176,168):c(205,169,120);
  const tones=s.floorMaterialId==="wood"?[c(218,169,113),c(202,150,93)] as const:s.floorMaterialId==="stone"?[c(220,222,213),c(197,203,196)] as const:[c(222,194,151),c(215,184,139)] as const;
  const stroke=s.floorMaterialId==="stone"?c(159,166,159):s.floorMaterialId==="wood"?c(158,114,74):c(195,163,119);
  const far=s.wallpaperId==="warm"?[c(225,179,154),c(190,137,117),c(172,117,95)] as const:s.wallpaperId==="fresh"?[c(190,218,180),c(146,182,142),c(119,154,120)] as const:[c(203,186,148),c(157,149,113),c(125,134,107)] as const;
  const near=s.wallpaperId==="warm"?[c(203,157,133),c(161,105,85),c(144,88,74)] as const:s.wallpaperId==="fresh"?[c(161,199,152),c(109,151,103),c(88,126,86)] as const:[c(178,144,95),c(131,103,68),c(111,91,62)] as const;
  return {floorBase:base,floorTones:tones,floorStroke:stroke,farWall:far,nearWall:near};
}
function create(parent:Node,name:string):{node:Node;g:Graphics}{
  const node=new Node(name);node.parent=parent;node.layer=parent.layer;node.addComponent(UITransform);return {node,g:node.addComponent(Graphics)};
}
function panel(g:Graphics,x:number,y:number,w:number,h:number,fill:Color,edge:Color):void{
  g.fillColor=fill;g.strokeColor=edge;g.lineWidth=1.5;g.roundRect(x-w/2,y-h/2,w,h,2);g.fill();g.stroke();
}
/** Real world overlay; geometry follows committed shelf parent nodes, never changes collision footprint. */
export class StoreEnvironmentWorldView {
  private nodes:Node[]=[];
  private lastKey="";
  private floorKey="";
  public constructor(private readonly root:Node){}
  public sync(region:RegionDefinition,definition:StoreLayoutDefinition,view:StoreEnvironmentView,showCoverage=false):void{
    if(region.id!=="scene_shop"||!isShopIsoRoot(this.root)){this.destroy();return;}
    const floorGraphics=this.root.getChildByName("MapGraphics")?.getComponent(Graphics);
    const floorKey=view.snapshot.wallpaperId+":"+view.snapshot.floorMaterialId+":"+region.id;
    if(floorGraphics&&floorKey!==this.floorKey){floorGraphics.clear();drawIsoFloor(floorGraphics,region,definition,palette(view));this.floorKey=floorKey;}
    const key=JSON.stringify([view.snapshot,view.hosts.map(h=>[h.id,h.rect]),showCoverage,view.speaker?.radiusPx]);
    if(key===this.lastKey&&this.nodes.every(n=>n.isValid&&n.parent?.isValid===true))return;
    this.clearNodes();this.lastKey=key;
    // Mount to existing shelf nodes to preserve the established footprint/occlusion order.
    for(const a of view.snapshot.shelfAttachments){
      const h=view.hosts.find(host=>host.id===a.hostId);if(!h)continue;
      const hostNode=this.root.getChildByName("TownProp_"+h.id)??this.root.getChildByName("TownBase_"+h.id);
      if(!hostNode){this.lastKey="";continue;}
      const {node,g}=create(hostNode,"ShelfAttachment_"+a.kind);this.nodes.push(node);
      const center=projectShopPoint(h.rect.x+h.rect.width/2,h.rect.y+h.rect.height/2);
      const height=shopPropHeight("shelf",h.artKey);
      if(a.kind==="sign"){panel(g,center.x-13,center.y+height+4,25,12,new Color(227,190,112),new Color(106,67,40));g.fillColor=new Color(157,89,50);g.rect(center.x-21,center.y+height+3,16,2);g.fill();}
      else {g.fillColor=new Color(250,219,129);g.ellipse(center.x+13,center.y+height+4,10,4);g.fill();g.fillColor=new Color(255,244,183);g.ellipse(center.x+13,center.y+height+7,6,3);g.fill();}
    }
    for(const a of view.snapshot.wallDecorations){
      const p=view.wallSlots.find(w=>w.wallId===a.wallId&&w.slot===a.slot);if(!p)continue;
      const {node,g}=create(this.root,`TownBase_EnvironmentWall_${a.wallId}_${a.slot}`);this.nodes.push(node);
      const center=projectShopPoint(p.point.x,p.point.y);const z=p.side==="west"||p.side==="north"?30:12;
      panel(g,center.x,center.y+z,17,18,new Color(146,102,65),new Color(76,49,34));
      if(a.kind==="frame"){g.fillColor=new Color(210,207,151);g.rect(center.x-6,center.y+z-6,12,12);g.fill();g.fillColor=new Color(88,133,92);g.rect(center.x-5,center.y+z-4,10,5);g.fill();}
      else{g.fillColor=new Color(250,210,116);g.circle(center.x,center.y+z,6);g.fill();}
    }
    if(view.snapshot.speaker!==null&&view.speaker!==null){
      const p=view.speaker.position,center=projectShopPoint(p.point.x,p.point.y);
      const {node,g}=create(this.root,"TownBase_EnvironmentSpeaker");this.nodes.push(node);
      const z=p.side==="west"||p.side==="north"?29:14;
      panel(g,center.x,center.y+z,18,23,new Color(49,61,70),new Color(25,32,38));
      g.fillColor=view.speaker.radiusPx>0?new Color(115,180,207):new Color(114,126,127);g.circle(center.x,center.y+z-3,5);g.fill();
      g.fillColor=new Color(198,205,197);g.circle(center.x,center.y+z+6,2);g.fill();
      if(showCoverage&&view.speaker.radiusPx>0){
        const {node:coverage,g:cg}=create(this.root,"TownBase_EnvironmentAudioCoverage");this.nodes.push(coverage);
        const points=Array.from({length:40},(_,i)=>{const a=i/40*Math.PI*2;return projectShopPoint(p.point.x+Math.cos(a)*view.speaker!.radiusPx,p.point.y+Math.sin(a)*view.speaker!.radiusPx);});
        isoPolygon(cg,points,new Color(104,171,220,38),new Color(147,199,236,110),2);
      }
    }
    applyWorldDepthOrder(this.root.children);
  }
  private clearNodes():void{for(const n of this.nodes)if(n.isValid)n.destroy();this.nodes=[];}
  public destroy():void{this.clearNodes();this.lastKey="";this.floorKey="";}
}

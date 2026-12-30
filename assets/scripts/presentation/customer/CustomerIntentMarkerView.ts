import {Color,Graphics,Node,Sprite,UITransform} from "cc";
import type {PixelArtLibrary} from "../art/PixelArtLibrary";
import {getProductIconCell} from "../art/ProductIconRegistry";
import type {IntentGlyph,IntentMarkerModel} from "./CustomerIntentMarkerModel";
const OUTLINE=new Color(49,57,53,255),CREAM=new Color(255,247,221,245),INK=new Color(40,66,63,255),RED=new Color(209,73,50,255),BLUE=new Color(69,142,182,255),GREEN=new Color(76,149,104,255),AMBER=new Color(219,149,65,255);
export const INTENT_MARKER_TOP_PX=23;
function line(g:Graphics,points:readonly [number,number][],color=INK,width=2.6):void{if(!points.length)return;g.strokeColor=color;g.lineWidth=width;g.moveTo(...points[0]!);for(const p of points.slice(1))g.lineTo(...p);g.stroke();}
function dot(g:Graphics,x:number,y:number,r:number,color=INK):void{g.fillColor=color;g.circle(x,y,r);g.fill();}
function rect(g:Graphics,x:number,y:number,w:number,h:number,r=2,color=INK):void{g.fillColor=color;g.roundRect(x,y,w,h,r);g.fill();}
function question(g:Graphics,x:number,y:number):void{dot(g,x,y,8,BLUE);line(g,[[x-2.8,y+2.6],[x-1,y+4],[x+2,y+3],[x+3,y+1],[x+1,y-1],[x,y-2]],CREAM,2);dot(g,x,y-4.5,1.2,CREAM);}
function glyph(g:Graphics,kind:IntentGlyph):void{
  if(kind==="browse"){line(g,[[-9,0],[-4,5],[4,5],[9,0],[4,-5],[-4,-5],[-9,0]]);dot(g,0,0,3);return;}
  if(kind==="search"||kind==="consult"){rect(g,-8,-8,16,15,2,AMBER);line(g,[[-4,6],[-4,10],[4,10],[4,6]]);return;}
  if(kind==="shop"){line(g,[[-10,6],[-7,-5],[7,-5],[10,6],[-10,6]]);line(g,[[-5,6],[-3,10],[3,10],[5,6]]);return;}
  if(kind==="queue"){dot(g,-6,5,3);dot(g,5,5,3);rect(g,-9,-7,6,8);rect(g,2,-7,6,8);line(g,[[-9,-10],[9,-10]]);return;}
  if(kind==="checkout"){rect(g,-9,-8,18,16,2,INK);rect(g,-6,1,12,4,1,CREAM);for(const x of [-5,0,5])dot(g,x,-4,1.3,CREAM);return;}
  if(kind==="food"||kind==="dine"){line(g,[[-10,-1],[-7,-6],[7,-6],[10,-1],[-10,-1]]);line(g,[[-6,3],[-5,6],[-6,9]]);line(g,[[0,3],[1,6],[0,9]]);line(g,[[6,3],[7,6],[6,9]]);return;}
  if(kind==="pickup"){rect(g,-8,-8,16,16,2,AMBER);line(g,[[-8,6],[0,2],[8,6],[0,9],[-8,6]]);line(g,[[0,-8],[0,2]]);return;}
  if(kind==="seat"){line(g,[[-6,8],[-6,-4],[7,-4],[7,-10]]);line(g,[[-6,-4],[-8,-10]]);line(g,[[-6,2],[5,2],[5,-4]]);return;}
  if(kind==="exit"){line(g,[[-9,-8],[-9,9],[0,9],[0,-8],[-9,-8]]);line(g,[[-3,0],[11,0],[7,4]]);line(g,[[11,0],[7,-4]]);}
}
function blocked(g:Graphics,x:number,y:number):void{dot(g,x,y,9,RED);line(g,[[x-4,y+4],[x+4,y-4]],CREAM,2.5);line(g,[[x-4,y-4],[x+4,y+4]],CREAM,2.5);}
export class CustomerIntentMarkerView{
  public readonly node:Node;private readonly g:Graphics;private readonly badges:Graphics;private readonly sprite:Sprite;private last="";
  public constructor(parent:Node,private readonly art:PixelArtLibrary|null){
    this.node=new Node("CustomerIntentGeometry");this.node.layer=parent.layer;this.node.parent=parent;this.node.addComponent(UITransform).setContentSize(40,36);
    this.g=this.node.addComponent(Graphics);
    const n=new Node("IntentProduct");n.layer=this.node.layer;n.parent=this.node;n.addComponent(UITransform).setContentSize(25,25);
    this.sprite=n.addComponent(Sprite);this.sprite.sizeMode=Sprite.SizeMode.CUSTOM;this.sprite.type=Sprite.Type.SIMPLE;
    const badgeNode=new Node("IntentBadges");badgeNode.layer=this.node.layer;badgeNode.parent=this.node;this.badges=badgeNode.addComponent(Graphics);
  }
  public render(model:IntentMarkerModel):void{
    const productGlyph=["search","consult","shop","pickup","food"].includes(model.underlying);
    const frame=productGlyph&&model.itemId&&getProductIconCell(model.itemId)?.exact===true?this.art?.getProductIcon(model.itemId)??null:null;
    const key=JSON.stringify(model)+String(!!frame);if(key===this.last)return;this.last=key;
    const g=this.g;g.clear();g.strokeColor=OUTLINE;g.lineWidth=1.4;g.fillColor=CREAM;
    g.roundRect(-17,-15,34,34,9);g.fill();g.stroke();
    this.sprite.spriteFrame=frame;this.sprite.enabled=frame!==null;
    if(!frame)glyph(g,model.underlying);
    this.badges.clear();
    if(model.question)question(this.badges,13,13);
    if(model.glyph==="blocked")blocked(this.badges,13,-3);
    if(model.timer){
      const t=model.timer,col=t.kind==="patience"?(t.fraction<.25?RED:t.fraction<.5?AMBER:GREEN):BLUE;
      g.fillColor=OUTLINE;g.roundRect(-18,-21,36,6,2);g.fill();
      const w=32*t.fraction;if(w>0){g.fillColor=col;g.roundRect(-16,-19.5,w,3,1);g.fill();}
    }
  }
}

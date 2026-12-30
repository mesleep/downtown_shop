import {Color,Graphics,Label,Node,UITransform} from "cc";
import type {PlayerWorkView} from "../../application/work/PlayerWorkService";
import {viewPoint} from "../world/ShopIsoProjection";
import {buildManualWorkDisplay,carryBoxPose,type CarryPose} from "./ManualWorkDisplayModel";
export interface WorkTargetGeometry{readonly rect:{readonly x:number;readonly y:number;readonly width:number;readonly height:number};readonly interactionPoint?:{readonly x:number;readonly y:number}|null}
const GOLD=new Color(245,201,110,230),BG=new Color(35,44,45,190),CREAM=new Color(255,239,207,255);
/** Read-only physical player work presentation. A child box inherits actual player position/actor depth.
 * No event handlers or logical movement, no inventory representation. */
export class PlayerManualWorkWorldView{
  private readonly crate:Node;
  private readonly marker:Node;
  private readonly markerGraphic:Graphics;
  private readonly markerText:Label;
  private readonly targetNode:Node;
  private readonly targetGraphic:Graphics;
  private lastTarget="";
  private debug:ReturnType<typeof buildManualWorkDisplay>|null=null;
  public constructor(private readonly worldRoot:Node,private readonly playerRoot:Node){
    const crate=new Node("PlayerCarryCrate");crate.layer=playerRoot.layer;crate.parent=playerRoot;crate.addComponent(UITransform).setContentSize(22,16);
    const box=crate.addComponent(Graphics);box.fillColor=new Color(181,126,71);box.strokeColor=new Color(81,53,33);box.lineWidth=1.5;
    box.rect(-10,-6,20,12);box.fill();box.stroke();box.fillColor=new Color(226,180,113);box.moveTo(-10,6);box.lineTo(-7,10);box.lineTo(12,10);box.lineTo(10,6);box.close();box.fill();box.stroke();
    box.fillColor=new Color(246,214,154);box.rect(-2,-6,4,16);box.fill();this.crate=crate;crate.active=false;
    this.marker=new Node("PlayerManualWorkLabel");this.marker.layer=worldRoot.layer;this.marker.parent=worldRoot;this.marker.addComponent(UITransform).setContentSize(130,40);
    this.markerGraphic=this.marker.addComponent(Graphics);const text=new Node("WorkText");text.layer=this.marker.layer;text.parent=this.marker;text.addComponent(UITransform).setContentSize(122,22);text.setPosition(0,6,0);
    this.markerText=text.addComponent(Label);this.markerText.fontSize=15;this.markerText.lineHeight=18;this.markerText.color=CREAM;this.markerText.horizontalAlign=Label.HorizontalAlign.CENTER;this.markerText.verticalAlign=Label.VerticalAlign.CENTER;this.markerText.overflow=Label.Overflow.SHRINK;
    this.targetNode=new Node("PlayerWorkTarget");this.targetNode.layer=worldRoot.layer;this.targetNode.parent=worldRoot;this.targetNode.addComponent(UITransform);
    this.targetGraphic=this.targetNode.addComponent(Graphics);this.targetNode.active=false;this.marker.active=false;
  }
  public sync(view:PlayerWorkView|null,pose:CarryPose,lookupTarget:(id:string)=>WorkTargetGeometry|null,targetName:(id:string)=>string):void{
    if(!this.playerRoot.isValid||!this.worldRoot.isValid)return;
    const model=buildManualWorkDisplay(view,targetName);this.debug=model;
    this.crate.active=model.carrying;
    if(model.carrying){const q=carryBoxPose(pose);this.crate.setPosition(q.x,q.y,0);this.crate.setSiblingIndex(q.behind?0:this.playerRoot.children.length-1);}
    this.marker.active=model.phase!=="idle";
    if(this.marker.active){
      const p=this.playerRoot.position;this.marker.setPosition(p.x,p.y+91,0);
      const g=this.markerGraphic;g.clear();g.fillColor=BG;g.roundRect(-62,-15,124,35,8);g.fill();
      if(model.progress!==null){g.fillColor=new Color(66,79,74,255);g.roundRect(-53,-11,106,6,3);g.fill();if(model.progress>0){g.fillColor=GOLD;g.roundRect(-53,-11,106*model.progress,6,3);g.fill();}}
      this.markerText.string=model.phase==="loading"?"装箱 "+model.quantity+"件":model.phase==="shelving"?"上架 "+model.quantity+"件":"→ "+(model.targetName??"目标货架")+" · "+model.quantity+"件";
      this.marker.setSiblingIndex(this.worldRoot.children.length-1);
    }
    const target=model.targetId?lookupTarget(model.targetId):null;
    this.targetNode.active=target!==null&&model.phase!=="idle";
    if(target&&this.targetNode.active){
      const key=JSON.stringify(target);if(key!==this.lastTarget){this.lastTarget=key;
        const r=target.rect,points=[[r.x,r.y],[r.x+r.width,r.y],[r.x+r.width,r.y+r.height],[r.x,r.y+r.height]].map(([x,y])=>viewPoint(this.worldRoot,x!,y!));
        const g=this.targetGraphic;g.clear();g.lineWidth=3;g.strokeColor=GOLD;g.fillColor=new Color(245,201,110,28);
        g.moveTo(points[0]!.x,points[0]!.y);for(const p of points.slice(1))g.lineTo(p.x,p.y);g.close();g.fill();g.stroke();
        if(target.interactionPoint){const p=viewPoint(this.worldRoot,target.interactionPoint.x,target.interactionPoint.y);g.strokeColor=GOLD;g.circle(p.x,p.y,11);g.stroke();g.fillColor=GOLD;g.circle(p.x,p.y,3);g.fill();}
      }
    }else this.lastTarget="";
  }
  public getDebugState(){return {display:this.debug,crateActive:this.crate.activeInHierarchy,crateOffset:{x:this.crate.position.x,y:this.crate.position.y},targetVisible:this.targetNode.activeInHierarchy};}
  public destroy():void{for(const n of [this.crate,this.marker,this.targetNode])if(n.isValid)n.destroy();}
}

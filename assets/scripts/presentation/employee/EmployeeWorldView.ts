import { Color, Graphics, Label, Node, Sprite, UITransform } from "cc";
import type { RegionDefinition } from "../../domain/world/RegionDefinition";
import type { EnduranceView } from "../../domain/employee/EmployeeEndurance";
import type { EmployeeTask } from "../../domain/employee/Employee";
import { PIXEL_ART_CELL_HEIGHT, PIXEL_ART_CELL_WIDTH, type PixelArtLibrary } from "../art/PixelArtLibrary";
import { CharacterAnimationController } from "../animation/CharacterAnimationController";
import { resolveWalkCycle } from "../animation/WalkCycle";
import { isShopIsoRoot, projectShopPoint, viewPoint, setIsoActorFoot, SHOP_ISO_ACTOR_SCALE } from "../world/ShopIsoProjection";
import { EmployeePresentationTrace, type EmployeeWorldPresentation } from "../animation/EmployeePresentationTrace";
import { EMPLOYEE_APPEARANCE } from "../animation/CharacterAppearance";
import { PrototypeCharacterView, prototypeAppearanceEnabled } from "../animation/PrototypeCharacterView";
import { applyWorldDepthOrder } from "../world/WorldDepthOrder";

const TASK_LABEL: Readonly<Record<EmployeeTask, string>> = { idle: "待命", cashier: "收银", restock: "补货", consultation: "咨询", cook:"制作" };
const LABEL_COLOR = new Color(255, 236, 190, 255);
const LABEL_OUTLINE = new Color(44, 34, 28, 255);
const EMPLOYEE_NODE_X = 755;
const EMPLOYEE_NODE_Y = 210;
const EMPLOYEE_MARKER_OFFSET_Y = -25;

/** TASK-008/009D 员工留店表现：像素店员精灵（待命/收银/补货/咨询只读状态），不参与路径或交易。 */
export class EmployeeWorldView {
  private readonly node: Node;
  /** TASK-009F：员工名牌独立放在 root 标签层（在所有角色之上），不随员工节点被其它角色盖住。 */
  private readonly markerNode: Node;
  private readonly marker: Label;
  private readonly crate: Node;
  private restIndicator:Node|null=null;
  private restIndicatorKey="";
  private procurementIndicator:Node|null=null;
  private procurementIndicatorKey="";
  private readonly prototype: PrototypeCharacterView | null = null;
  private readonly sprite: Sprite | null = null;
  /** Actual physical-work trace drives the same displacement-based gait as other characters. */
  private readonly animator: CharacterAnimationController | null;
  private poseKey = "";
  private column = 0;
  private trace = new EmployeePresentationTrace();
  private motionSource = "staff";
  private destroyed = false;

  public constructor(parent: Node, private readonly art: PixelArtLibrary | null = null, private readonly minuteMs = 625, private readonly identity?: {readonly id:string;readonly displayName:string}) {
    this.node = identity?new Node("Employee_"+identity.id):new Node("Employee"); this.node.layer = parent.layer; this.node.parent = parent;
    this.node.addComponent(UITransform);
    const foot=viewPoint(parent,EMPLOYEE_NODE_X,EMPLOYEE_NODE_Y);
    this.node.setPosition(foot.x,foot.y,0);
    if(isShopIsoRoot(parent)){this.node.setScale(SHOP_ISO_ACTOR_SCALE,SHOP_ISO_ACTOR_SCALE,1);setIsoActorFoot(this.node,EMPLOYEE_NODE_X,EMPLOYEE_NODE_Y);}
    const sheet = art?.getCharacterSheet("employee") ?? null;
    if (prototypeAppearanceEnabled()) {
      this.prototype = new PrototypeCharacterView(this.node, EMPLOYEE_APPEARANCE);
      this.animator = new CharacterAnimationController(resolveWalkCycle(9));
    } else if (art !== null && sheet !== null) {
      const spriteNode = new Node("BodySprite"); spriteNode.layer = parent.layer; spriteNode.parent = this.node;
      spriteNode.addComponent(UITransform).setContentSize(PIXEL_ART_CELL_WIDTH, PIXEL_ART_CELL_HEIGHT);
      spriteNode.setPosition(0, PIXEL_ART_CELL_HEIGHT / 2 - 4, 0);
      const sprite = spriteNode.addComponent(Sprite);
      sprite.sizeMode = Sprite.SizeMode.CUSTOM;
      sprite.type = Sprite.Type.SIMPLE;
      sprite.spriteFrame = art.getCharacterCell("employee", 0, 0);
      this.sprite = sprite;
      const rows = art.getCharacterSheetLayout("employee")?.rows ?? 1;
      this.animator = new CharacterAnimationController(resolveWalkCycle(rows));
    } else {
      this.animator = null;
      const body = this.node.addComponent(Graphics); body.fillColor = new Color(235, 170, 95, 255); body.strokeColor = new Color(70, 45, 25, 255); body.lineWidth = 2;
      body.circle(0, 0, 16); body.fill(); body.stroke();
    }
    // TASK-029 prototype: simple carried box, not a separate inventory object or world overlay.
    this.crate = new Node("EmployeeCarryCrate");
    this.crate.layer = parent.layer; this.crate.parent = this.node;
    this.crate.addComponent(UITransform).setContentSize(22,16);
    const box = this.crate.addComponent(Graphics);
    box.fillColor = new Color(181,126,71,255); box.strokeColor = new Color(81,53,33,255); box.lineWidth=1.5;
    box.rect(-10,-6,20,12); box.fill(); box.stroke();
    box.fillColor = new Color(226,180,113,255);
    box.moveTo(-10,6); box.lineTo(-7,10); box.lineTo(12,10); box.lineTo(10,6); box.close(); box.fill(); box.stroke();
    box.fillColor = new Color(246,214,154,255); box.rect(-2,-6,4,16); box.fill();
    this.crate.active=false;
    const markerNode = identity?new Node("EmployeeLabel_"+identity.id):new Node("EmployeeLabel"); markerNode.layer = parent.layer; markerNode.parent = parent;
    markerNode.addComponent(UITransform).setContentSize(150, 24);
    if(isShopIsoRoot(parent))markerNode.setPosition(foot.x,foot.y+(this.prototype?.profile.height ?? PIXEL_ART_CELL_HEIGHT)*SHOP_ISO_ACTOR_SCALE+6,0);
    else markerNode.setPosition(EMPLOYEE_NODE_X, EMPLOYEE_NODE_Y + (this.prototype ? this.prototype.profile.height+8 : EMPLOYEE_MARKER_OFFSET_Y), 0);
    this.markerNode = markerNode;
    this.marker = markerNode.addComponent(Label); this.marker.fontSize = 15; this.marker.lineHeight = 20; this.marker.useSystemFont = true; this.marker.fontFamily = "Arial";
    this.marker.horizontalAlign = Label.HorizontalAlign.CENTER; this.marker.verticalAlign = Label.VerticalAlign.CENTER;
    this.marker.overflow = Label.Overflow.SHRINK; this.marker.color = LABEL_COLOR; this.marker.string = identity?.displayName??"店员";
    this.marker.enableOutline = true; this.marker.outlineColor = LABEL_OUTLINE; this.marker.outlineWidth = 2;
    // 初始顺序：底图 → 角色 → 标签（WorldDepthOrder 契约）。
    applyWorldDepthOrder(parent.children);
  }

  public setCounterRegion(region:RegionDefinition):void {
    const counter=region.obstacles.find(o=>o.kind==="counter");
    if(!counter)return;
    const x=counter.x+counter.width/2,y=counter.y+counter.height+30;
    const parent=this.node.parent;
    const foot=viewPoint(parent,x,y);
    this.node.setPosition(foot.x,foot.y,0);
    if(isShopIsoRoot(parent)){
      setIsoActorFoot(this.node,x,y);
      this.markerNode.setPosition(foot.x,foot.y+(this.prototype?.profile.height ?? PIXEL_ART_CELL_HEIGHT)*SHOP_ISO_ACTOR_SCALE+6,0);
    }else this.markerNode.setPosition(x,y+(this.prototype ? this.prototype.profile.height+8 : EMPLOYEE_MARKER_OFFSET_Y),0);
  }

  /** Read-only visual sync; 0dt preserves the current pose and consumes no path. */
  public sync(
    display: EmployeeWorldPresentation,
    deltaSeconds = 0,
  ): void {
    if (this.destroyed) return;
    this.node.active = display.onDuty;
    this.markerNode.active = display.onDuty;
    this.marker.string = `${this.identity?.displayName??"店员"}·${TASK_LABEL[display.task]}${display.stationedAtCheckout ? "·在台" : ""}`;
    const procurement=display.procurement?.phase!=="pending_dispatch"&&display.procurement?.motion?display.procurement:null;
    const motionSource=procurement?.orderId??"staff";
    const sourceChanged=motionSource!==this.motionSource;
    if(sourceChanged){this.trace=new EmployeePresentationTrace();this.motionSource=motionSource;this.animator?.reset();this.poseKey="";}
    let travel=0, reset=false;
    const resting=!procurement&&(display.endurance?.phase==="resting_here"||display.endurance?.phase==="resting_facility");
    if(display.work !== undefined){
      const step=this.trace.sync(display.work,display.onDuty&&!resting,deltaSeconds,this.minuteMs);
      travel=step.travel; reset=step.reset;
      const parent=this.node.parent, foot=viewPoint(parent,step.x,step.y);
      this.node.setPosition(foot.x,foot.y,0);
      if(isShopIsoRoot(parent)){
        setIsoActorFoot(this.node,step.x,step.y);
        this.markerNode.setPosition(foot.x,foot.y+(this.prototype?.profile.height ?? PIXEL_ART_CELL_HEIGHT)*SHOP_ISO_ACTOR_SCALE+6,0);
      }else this.markerNode.setPosition(foot.x,foot.y+(this.prototype ? this.prototype.profile.height+8 : procurement ? PIXEL_ART_CELL_HEIGHT+6 : EMPLOYEE_MARKER_OFFSET_Y),0);
      const vector=(travel>0.0001)?{x:step.headingX,y:step.headingY}:procurement?.motion?.heading??{x:0,y:0};
      const heading=isShopIsoRoot(parent)?projectShopPoint(vector.x,vector.y):vector;
      if(travel>0.0001||procurement&&Math.hypot(heading.x,heading.y)>0.0001)this.column=((Math.round((-Math.atan2(heading.y,heading.x)*180/Math.PI-90)/45)%8)+8)%8;
      this.marker.string=`${this.identity?.displayName??"店员"}·${procurement?procurement.statusLabel:step.pending||travel>0 ? "行走"+(display.work.targetName?"·"+display.work.targetName:"") : display.work.statusLabel}`;
    }
    const carrying = display.onDuty && !resting && (procurement?procurement.motion!.carrying:display.work?.phase === "to_shelf" || display.work?.phase === "shelving");
    if ((this.sprite !== null || this.prototype !== null) && this.animator !== null && (deltaSeconds>0 || reset || !this.poseKey)) {
      const pose = this.animator.update(this.column, travel>0, deltaSeconds, travel);
      this.prototype?.update({...pose, carrying});
      const poseKey = `${pose.column}:${pose.row}`;
      if (poseKey !== this.poseKey) {
        this.poseKey = poseKey;
        if (this.sprite !== null) this.sprite.spriteFrame = this.art?.getCharacterCell("employee", pose.column, pose.row) ?? this.sprite.spriteFrame;
      }
    }
    if (this.prototype !== null && this.animator !== null) this.prototype.update({column:this.column,moving:this.animator.isMoving,phaseCycles:this.animator.phaseCycles,carrying});
    this.crate.active = carrying;
    if(carrying){
      const left = this.column>=1 && this.column<=3, right=this.column>=5 && this.column<=7;
      const back=this.column>=3 && this.column<=5;
      const bob = this.animator?.isMoving ? Math.sin(this.animator.phaseCycles*4*Math.PI)*0.75 : 0;
      this.crate.setPosition(left?-10:right?10:0,24+bob,0);
      this.crate.setSiblingIndex(back?0:this.node.children.length-1);
    }
    this.syncEnduranceIndicator(display.endurance,display.onDuty&&!procurement);
    this.syncProcurementIndicator(procurement);
    // Actual visible foot participates in the same footprint depth order as every actor.
    applyWorldDepthOrder(this.node.parent?.children ?? []);
  }

  /** Small receipt/arrival graphic with the genuine service progress, never a second timer. */
  private syncProcurementIndicator(p:EmployeeWorldPresentation["procurement"]|null):void{
    const progress=p?.motion?.serviceProgressBps;
    if(progress===undefined||progress===null){if(this.procurementIndicator)this.procurementIndicator.active=false;return;}
    if(!this.procurementIndicator){
      const n=new Node("EmployeeProcurementIndicator");n.layer=this.markerNode.layer;n.parent=this.markerNode;
      n.addComponent(UITransform).setContentSize(35,29);n.setPosition(0,25,0);n.addComponent(Graphics);this.procurementIndicator=n;
    }
    const n=this.procurementIndicator;n.active=true;
    const key=p!.phase+":"+progress;if(key===this.procurementIndicatorKey)return;this.procurementIndicatorKey=key;
    const g=n.getComponent(Graphics)!;g.clear();const ink=new Color(47,45,40),accent=new Color(235,181,95);
    g.fillColor=new Color(26,61,68,245);g.strokeColor=accent;g.lineWidth=1.4;g.roundRect(-16,-13,32,26,5);g.fill();g.stroke();
    g.fillColor=new Color(252,233,191);
    if(p!.phase==="market_processing"){
      // Receipt, three short lines (visible even in compact mobile view).
      g.rect(-6,-4,12,13);g.fill();g.strokeColor=ink;g.lineWidth=1.5;
      for(const y of [6,2,-2]){g.moveTo(-3,y);g.lineTo(3,y);}g.stroke();
    }else{
      // Crate at arrival, distinguish the stationary receiving step from walking with the actual box.
      g.rect(-7,0,14,9);g.fill();g.strokeColor=ink;g.lineWidth=1;g.moveTo(0,0);g.lineTo(0,9);g.stroke();
      g.strokeColor=new Color(252,233,191);g.lineWidth=2;g.moveTo(-8,-3);g.lineTo(8,-3);g.stroke();
    }
    g.fillColor=new Color(58,77,79);g.roundRect(-12,-10,24,3,1);g.fill();
    if(progress>0){g.fillColor=accent;g.roundRect(-12,-10,Math.min(1,progress/10000)*24,3,1);g.fill();}
  }

  private syncEnduranceIndicator(e:EnduranceView|undefined,onDuty:boolean):void{
    const show=onDuty&&!!e&&(e.phase==="draining"||e.phase==="resting_here"||e.phase==="resting_facility");
    if(!show){if(this.restIndicator)this.restIndicator.active=false;return;}
    if(!this.restIndicator){
      const n=new Node("EmployeeRestIndicator");n.layer=this.markerNode.layer;n.parent=this.markerNode;
      n.addComponent(UITransform).setContentSize(44,33);n.setPosition(0,27,0);n.addComponent(Graphics);this.restIndicator=n;
    }
    const n=this.restIndicator;n.active=true;
    const key=e!.phase+":"+Math.round(e!.staminaBps/100);
    if(this.restIndicatorKey===key)return;this.restIndicatorKey=key;
    const g=n.getComponent(Graphics)!;g.clear();
    const waiting=e!.phase==="draining",color=waiting?new Color(255,187,106):new Color(154,231,195);
    g.fillColor=new Color(26,61,68,245);g.strokeColor=color;g.lineWidth=1.6;g.roundRect(-20,-15,40,30,7);g.fill();g.stroke();
    g.fillColor=color;
    if(waiting){g.moveTo(-6,9);g.lineTo(6,9);g.lineTo(0,2);g.close();g.fill();g.moveTo(-6,-5);g.lineTo(6,-5);g.lineTo(0,2);g.close();g.fill();}
    else {g.roundRect(-7,-4,4,14,1);g.roundRect(3,-4,4,14,1);g.fill();}
    g.fillColor=new Color(58,77,79);g.roundRect(-15,-11,30,4,1);g.fill();
    const fill=Math.max(0,Math.min(1,e!.staminaBps/10000));if(fill>0){g.fillColor=color;g.roundRect(-15,-11,30*fill,4,1);g.fill();}
  }

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    if (this.node.isValid) this.node.destroy();
    if (this.markerNode.isValid) this.markerNode.destroy();
  }
}

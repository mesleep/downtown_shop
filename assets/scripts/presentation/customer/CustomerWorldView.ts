import { Color, Graphics, Node, Sprite, UITransform } from "cc";
import type { CustomerStoreSimulation, StoreCustomerStatus } from "../../domain/customer/CustomerStoreSimulation";
import {
  PIXEL_ART_CELL_HEIGHT,
  PIXEL_ART_CELL_WIDTH,
  type PixelArtLibrary,
} from "../art/PixelArtLibrary";
import { CharacterAnimationController } from "../animation/CharacterAnimationController";
import { resolveCharacterWalkCycle } from "../animation/CharacterSpriteRegistry";
import {
  CustomerPresentationRouteBuffer,
  type CustomerRouteBufferPoint,
} from "../animation/CustomerPresentationRouteBuffer";
import { isShopIsoRoot, projectShopPoint, viewPoint, setIsoActorFoot, SHOP_ISO_ACTOR_SCALE } from "../world/ShopIsoProjection";
import { applyWorldDepthOrder } from "../world/WorldDepthOrder";
import { resolveCustomerAppearance } from "../animation/CharacterAppearance";
import { PrototypeCharacterView, prototypeAppearanceEnabled } from "../animation/PrototypeCharacterView";
import {buildIntentMarkerModel,layoutIntentMarkers,type CustomerIntentReads} from "./CustomerIntentMarkerModel";
import {INTENT_MARKER_TOP_PX} from "./CustomerIntentMarkerView";
import { CustomerSpeechPolicy } from "../speech/CustomerSpeechPolicy";
import { WorldSpeechBubbleView } from "../speech/WorldSpeechBubbleView";
import type { CustomerConsultationService } from "../../application/customer/CustomerConsultationService";
import { isJourneyArrived } from "../../domain/customer/CustomerMovement";
import { CUSTOMER_STATUS_ICON_ABOVE_HEAD_PX } from "./CustomerStatusIconView";
import { CustomerStatusMarker } from "./CustomerStatusMarker";

const NODE_COLOR = new Color(110, 205, 235, 255);
const BODY_COLORS: Readonly<Record<string, Color>> = {
  customer_student: new Color(105, 195, 235, 255),
  customer_resident: new Color(245, 170, 105, 255),
  customer_office_worker: new Color(165, 150, 235, 255),
  customer_frugal_resident: new Color(135, 210, 155, 255),
};
// TASK-009H：脚底/脚底下方状态文字（逛/选购/候账/排队/离店）已全部移除，
// 改为头顶独立美术图标（CustomerStatusMarker），不再出现任何顾客状态 Label/文字。

/** 像素顾客表现：只读取逻辑模拟的位置/状态，不推进时间、不消费随机、不决定交易。 */
export class CustomerWorldView {
  private readonly nodes = new Map<string, Node>();
  /** TASK-009H：顾客状态图标独立放在 root 标签层（在所有角色之上），随可见 glide 位置同步。 */
  private readonly markers = new Map<string, CustomerStatusMarker>();
  private readonly lastPositions = new Map<string, { x: number; y: number; column: number }>();
  /** TASK-009J：沿领域行程的剩余路线连续消费；拐角不再等下一个 625ms 逻辑 tick。 */
  private readonly routeBuffers = new Map<string, CustomerPresentationRouteBuffer>();
  private readonly routePoints: readonly CustomerRouteBufferPoint[];
  private readonly prototypeEnabled = prototypeAppearanceEnabled();
  private readonly prototypeBodies = new Map<string, PrototypeCharacterView>();
  private readonly animators = new Map<string, CharacterAnimationController>();
  private readonly poseKeys = new Map<string, string>();
  private destroyed = false;
  private readonly speechPolicy=new CustomerSpeechPolicy();
  private markerDebug:readonly {id:string;model:ReturnType<typeof buildIntentMarkerModel>}[]=[];
  private markerLayouts:ReturnType<typeof layoutIntentMarkers>=[];
  private readonly speechView:WorldSpeechBubbleView;
  public constructor(
    private readonly parent: Node,
    private readonly simulation: CustomerStoreSimulation,
    private readonly art: PixelArtLibrary | null = null,
    private readonly consultation:Pick<CustomerConsultationService,"getPending">|null=null,
    onConsultationTap?:(actorId:string,requestId:string)=>void,
    private readonly intentReads:CustomerIntentReads|null=null,
  ) {
    this.speechView=new WorldSpeechBubbleView(parent,onConsultationTap);
    this.routePoints = simulation.getRoute().points.map((point) => ({
      id: point.id,
      x: point.position.x,
      y: point.position.y,
    }));
  }

  /**
   * TASK-009K: customer foot in UI coordinates (bottom-left origin, y up) for click hit zones
   * and anchored card placement. Reads the visible node position only; never logical state.
   */
  public getCustomerVisualScreenPosition(
    customerId: string,
    viewport: { readonly width: number; readonly height: number },
  ): { x: number; y: number } | null {
    const node = this.nodes.get(customerId);
    if (node === undefined || !node.isValid) return null;
    const rootX = this.parent.position.x;
    const rootY = this.parent.position.y;
    return {
      x: viewport.width / 2 + rootX + node.position.x,
      y: viewport.height / 2 + rootY + node.position.y,
    };
  }

  /** Visible head/marker top screen anchor, including per-character prototype height. */
  public getCustomerSpeechAnchor(customerId:string,viewport:{readonly width:number;readonly height:number}):{x:number;y:number}|null{
    const foot=this.getCustomerVisualScreenPosition(customerId,viewport);if(!foot)return null;
    const body=this.prototypeBodies.get(customerId),scale=isShopIsoRoot(this.parent)?SHOP_ISO_ACTOR_SCALE:1;
    const height=(body?body.profile.height+16:CUSTOMER_STATUS_ICON_ABOVE_HEAD_PX)*scale + INTENT_MARKER_TOP_PX+4;
    const offset=this.markers.get(customerId)?.getIntentOffset()??{x:0,y:0};
    return {x:foot.x+offset.x,y:foot.y+height+offset.y};
  }
  public syncSpeech(viewport:{readonly width:number;readonly height:number},deltaSeconds:number,visible=true):void{
    if(this.destroyed)return;
    const active=this.simulation.getActiveCustomers().flatMap(c=>{
      const location=this.simulation.getCustomerLocation(c.id);return location?[{...c,location,journeyArrived:isJourneyArrived(c.journey)}]:[];
    });
    const minute=this.simulation.getCurrentMinute(),pending=this.consultation?.getPending()??[];
    const candidates=this.speechPolicy.observe(minute,active,pending);
    const blocked=new Set(candidates.filter(c=>c.key.startsWith("crowd:")).map(c=>c.actorId));
    const queue=this.simulation.getQueueEntries();
    this.markerDebug=active.map(c=>({id:c.id,model:buildIntentMarkerModel({customer:c,minute,consultation:pending.find(q=>q.customerId===c.id)??null,queue:queue.find(q=>q.customerId===c.id)??null,order:c.orderId?this.intentReads?.getOrder(c.orderId)??null:null,foodVisit:this.intentReads?.getFoodVisit(c.id)??null,blocked:blocked.has(c.id)})}));
    this.markerDebug.forEach(r=>this.markers.get(r.id)?.setIntent(r.model));
    this.markerLayouts=layoutIntentMarkers(this.markerDebug.flatMap(r=>{const base=this.markers.get(r.id)?.getIntentBase();return base?[{...r,...base}]:[];}));
    this.markerLayouts.forEach(r=>this.markers.get(r.id)?.applyIntentPlacement(r.x,r.y,r.visible));
    this.speechView.sync(candidates,id=>this.getCustomerSpeechAnchor(id,viewport),viewport,deltaSeconds,visible);
  }
  public getIntentMarkerDebugState(){return this.markerDebug.map(x=>({id:x.id,model:{...x.model,timer:x.model.timer?{...x.model.timer}:null},placement:this.markerLayouts.find(p=>p.id===x.id)??null}));}
  public getSpeechDebugState(){return this.speechView.getDebugState();}
    /** TASK-009J diagnostics: current presentation waypoint target for a customer, or null. */
  public getPresentationRouteTarget(customerId: string): { x: number; y: number } | null {
    const buffer = this.routeBuffers.get(customerId);
    if (buffer === undefined) return null;
    const next = buffer.pendingWaypoints[0];
    return next === undefined ? null : { x: next.x, y: next.y };
  }

  /**
   * @param deltaSeconds real frame delta; omitted for initial/paused frames so animation stays idle/frozen.
   * TASK-009E: animation is driven by actual displacement, never by input/key state.
   */
  public sync(deltaSeconds = 0): void {
    if (this.destroyed) return;
    const seen = new Set<string>();
    for (const customer of this.simulation.getActiveCustomers()) {
      const position = this.simulation.getCustomerLocation(customer.id);
      if (position === null) continue;
      seen.add(customer.id);
      let node = this.nodes.get(customer.id);
      const hasSheet = this.art !== null && this.art.getCharacterSheet(customer.archetypeId) !== null;
      if (node === undefined) {
        node = new Node(`Customer_${customer.id}`); node.layer = this.parent.layer; node.parent = this.parent;
        node.addComponent(UITransform);
        if(isShopIsoRoot(this.parent))node.setScale(SHOP_ISO_ACTOR_SCALE,SHOP_ISO_ACTOR_SCALE,1);
        if (this.prototypeEnabled) {
          const profile = resolveCustomerAppearance(customer.id, customer.archetypeId);
          this.prototypeBodies.set(customer.id, new PrototypeCharacterView(node, profile));
        } else if (this.art !== null && hasSheet) {
          const spriteNode = new Node("BodySprite"); spriteNode.layer = this.parent.layer; spriteNode.parent = node;
          spriteNode.addComponent(UITransform).setContentSize(PIXEL_ART_CELL_WIDTH, PIXEL_ART_CELL_HEIGHT);
          spriteNode.setPosition(0, PIXEL_ART_CELL_HEIGHT / 2 - 4, 0);
          const sprite = spriteNode.addComponent(Sprite);
          sprite.sizeMode = Sprite.SizeMode.CUSTOM;
          sprite.type = Sprite.Type.SIMPLE;
          sprite.spriteFrame = this.art.getCharacterCell(customer.archetypeId, 0, 0);
        } else {
          const body = node.addComponent(Graphics);
          body.fillColor = BODY_COLORS[customer.archetypeId] ?? NODE_COLOR;
          body.circle(0, 0, 15); body.fill();
        }
        this.nodes.set(customer.id, node);
        this.markers.set(customer.id, new CustomerStatusMarker(this.parent, this.art, customer.id, this.prototypeBodies.get(customer.id)?.profile.height));
        this.lastPositions.set(customer.id, { x: position.x, y: position.y, column: 0 });
        this.routeBuffers.set(customer.id, new CustomerPresentationRouteBuffer(position.x, position.y));
      }
      const previous = this.lastPositions.get(customer.id) ?? { x: position.x, y: position.y, column: 0 };
      let buffer = this.routeBuffers.get(customer.id);
      if (buffer === undefined) {
        buffer = new CustomerPresentationRouteBuffer(previous.x, previous.y);
        this.routeBuffers.set(customer.id, buffer);
      }
      // TASK-009J：按真实 dt 连续消费完整剩余路线（而非只追最新逻辑点）。仅在出生/恢复/传送
      // >140px 时 snap；领域 tick 仍为 625ms 权威，可见位移驱动步态，逻辑状态完全不动。
      const step = buffer.sync({
        routePoints: this.routePoints,
        journey: customer.journey,
        status: customer.status,
        logical: { x: position.x, y: position.y },
        deltaSeconds,
      });
      const visualDx = step.headingX; const visualDy = step.headingY; const visualDistance = step.travel;
      const moved = visualDistance > 0.02;
      // 方向取最后实际走过的路段，步相按折线长度推进，瞬移不转身（拐角处自然转向），停步时保持上一朝向；不读按键/不改逻辑。
      const visualHeading = isShopIsoRoot(this.parent) ? projectShopPoint(visualDx,visualDy) : {x:visualDx,y:visualDy};
      const column = visualDistance > 0.05
        ? directionColumn(visualHeading.x, visualHeading.y)
        : previous.column;
      const visual = viewPoint(this.parent,step.x,step.y);
      node.setPosition(visual.x,visual.y,0);
      if(isShopIsoRoot(this.parent))setIsoActorFoot(node,step.x,step.y);
      // TASK-009H：头顶美术图标（无文字/无气泡底），随 glide 可见位置同步；位置/淡入由 marker 管理。
      this.markers.get(customer.id)?.sync(customer.status, step.x, step.y, deltaSeconds);
      this.lastPositions.set(customer.id, { x: position.x, y: position.y, column });
      const prototype = this.prototypeBodies.get(customer.id);
      if (prototype !== undefined || (this.art !== null && hasSheet)) {
        let animator = this.animators.get(customer.id);
        if (animator === undefined) {
          const rows = prototype !== undefined ? 9 : (this.art?.getCharacterSheetLayout(customer.archetypeId)?.rows ?? 1);
          // Stable per-customer phase from the id (no gameplay RNG), keeps walkers out of lockstep.
          const spec = resolveCharacterWalkCycle(customer.archetypeId as "customer_student", rows, customer.id);
          animator = new CharacterAnimationController(spec);
          this.animators.set(customer.id, animator);
        }
        const pose = animator.update(column, moved, deltaSeconds, step.snapped ? Math.max(visualDistance, 121) : visualDistance);
        if (prototype !== undefined) { prototype.update(pose); continue; }
        const poseKey = `${pose.column}:${pose.row}`;
        const sprite = node.getChildByName("BodySprite")?.getComponent(Sprite) ?? null;
        if (sprite !== null && this.poseKeys.get(customer.id) !== poseKey) {
          const frame = this.art?.getCharacterCell(customer.archetypeId, pose.column, pose.row) ?? null;
          if (frame !== null) sprite.spriteFrame = frame;
          this.poseKeys.set(customer.id, poseKey);
        }
      }
    }
    this.nodes.forEach((node, id) => {
      if (seen.has(id)) return;
      if (node.isValid) node.destroy();
      const marker = this.markers.get(id);
      if (marker !== undefined) marker.destroy();
      this.nodes.delete(id);
      this.markers.delete(id);
      this.lastPositions.delete(id);
      this.routeBuffers.delete(id);
      this.animators.delete(id);
      this.prototypeBodies.delete(id);
      this.poseKeys.delete(id);
    });
    // TASK-009F：场景底图 < 角色（按 y 排序，高 y 在后）< 所有标签（场景/玩家/员工/顾客名牌）。
    applyWorldDepthOrder(this.parent.children);
  }

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.nodes.forEach((node) => { if (node.isValid) node.destroy(); });
    this.markers.forEach((marker) => marker.destroy());
    this.speechView.destroy();
    this.speechPolicy.clear();
    this.markerDebug=[];
    this.markerLayouts=[];
    this.nodes.clear();
    this.markers.clear();
    this.lastPositions.clear();
    this.routeBuffers.clear();
    this.animators.clear();
    this.prototypeBodies.clear();
    this.poseKeys.clear();
  }
}

/** 屏幕坐标(世界y向上)下的八方向列：0 down,1 down_left,2 left,3 up_left,4 up,5 up_right,6 right,7 down_right。 */
function directionColumn(dx: number, dy: number): number {
  if (Math.abs(dx) < 0.05 && Math.abs(dy) < 0.05) return 0;
  const angle = Math.atan2(dy, dx) * 180 / Math.PI;
  return ((Math.round((-angle - 90) / 45) % 8) + 8) % 8;
}

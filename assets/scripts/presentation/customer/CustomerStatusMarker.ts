import { isShopIsoRoot, viewPoint, SHOP_ISO_ACTOR_SCALE } from "../world/ShopIsoProjection";
import { Color, Node, Sprite, UITransform } from "cc";
import type { StoreCustomerStatus } from "../../domain/customer/CustomerStoreSimulation";
import type { PixelArtLibrary } from "../art/PixelArtLibrary";
import {
  CUSTOMER_STATUS_ICON_ABOVE_HEAD_PX,
  CUSTOMER_STATUS_ICON_DISPLAY_SIZE,
  CustomerStatusIconView,
} from "./CustomerStatusIconView";

import {CustomerIntentMarkerView} from "./CustomerIntentMarkerView";
import type {IntentMarkerModel} from "./CustomerIntentMarkerModel";

const SHADOW_COLOR = new Color(23, 48, 68, 180);
const ICON_WHITE = new Color(255, 255, 255, 255);
/** 与 WorldDepthOrder 的标签层契约一致：CustomerLabel_* 永远绘制在所有角色之上。 */
export const CUSTOMER_STATUS_MARKER_NODE_PREFIX = "CustomerLabel_";

/**
 * TASK-009H：顾客头顶状态图标节点（独立标签层，一个状态一枚 24×24 美术图标，没有文字/气泡）。
 * - 只读 StoreCustomerStatus / PixelArtLibrary；不写模拟、不读时钟/随机。
 * - 位置：脚底锚点 + 86px（头顶上方约 6px），随 glide 的可见位置移动（不跟随逻辑瞬移）。
 * - 图层：parent = WorldView.root，命名 CustomerLabel_<id>，由 applyWorldDepthOrder 固定到角色之上。
 * - 状态切换 120ms 淡入 + 上浮 2px；同状态不重播；离店额外 3px 右上轻移；缺资源时隐藏（不回退文字）。
 */
export class CustomerStatusMarker {
  public readonly node: Node;
  private readonly icon: Sprite;
  private readonly shadow: Sprite;
  private readonly view = new CustomerStatusIconView();
  private lastCellIndex = -1;
  private lastOpacity = -1;
  private hasArt = false;
  private intentView:CustomerIntentMarkerView|null=null;
  private base={x:0,y:0};
  public getIntentBase(){return {...this.base};}
  public getIntentOffset(){return {x:this.node.position.x-this.base.x,y:this.node.position.y-this.base.y};}
  public applyIntentPlacement(x:number,y:number,visible:boolean):void{if(this.node.isValid){this.node.setPosition(x,y,0);if(this.intentView)this.intentView.node.active=visible;}}
  public setIntent(model:IntentMarkerModel):void{
    if(!this.node.isValid)return;
    if(!this.intentView)this.intentView=new CustomerIntentMarkerView(this.node,this.art);
    this.intentView.render(model);this.node.active=true;this.icon.enabled=false;this.shadow.enabled=false;
  }

  public constructor(parent: Node, private readonly art: PixelArtLibrary | null, customerId: string, private readonly prototypeHeight?: number) {
    this.node = new Node(`${CUSTOMER_STATUS_MARKER_NODE_PREFIX}${customerId}`);
    this.node.layer = parent.layer;
    this.node.parent = parent;
    this.node.addComponent(UITransform).setContentSize(CUSTOMER_STATUS_ICON_DISPLAY_SIZE, CUSTOMER_STATUS_ICON_DISPLAY_SIZE);

    const shadowNode = new Node("StatusShadow");
    shadowNode.layer = parent.layer;
    shadowNode.parent = this.node;
    shadowNode.addComponent(UITransform).setContentSize(CUSTOMER_STATUS_ICON_DISPLAY_SIZE, CUSTOMER_STATUS_ICON_DISPLAY_SIZE);
    shadowNode.setPosition(0, -1, 0);
    this.shadow = shadowNode.addComponent(Sprite);
    this.shadow.sizeMode = Sprite.SizeMode.CUSTOM;
    this.shadow.type = Sprite.Type.SIMPLE;
    this.shadow.color = SHADOW_COLOR;

    const iconNode = new Node("StatusIcon");
    iconNode.layer = parent.layer;
    iconNode.parent = this.node;
    iconNode.addComponent(UITransform).setContentSize(CUSTOMER_STATUS_ICON_DISPLAY_SIZE, CUSTOMER_STATUS_ICON_DISPLAY_SIZE);
    this.icon = iconNode.addComponent(Sprite);
    this.icon.sizeMode = Sprite.SizeMode.CUSTOM;
    this.icon.type = Sprite.Type.SIMPLE;
    this.icon.color = ICON_WHITE;

    this.node.active = false;
    this.applyArt(null);
  }

  /** @param deltaSeconds real unpaused frame delta; 0 keeps the current fade frozen (pause). */
  public sync(status: StoreCustomerStatus, footX: number, footY: number, deltaSeconds: number): void {
    if (!this.node.isValid) return;
    const pose = this.view.update(status, deltaSeconds);
    const frame = pose.opacity > 0 ? this.art?.getCustomerStatusIcon(pose.cellIndex) ?? null : null;
    if (pose.opacity > 0 && frame === null && this.intentView===null) {
      // Art not ready/missing: hide (no text fallback); later frames lookup again.
      this.node.active = false;
      return;
    }
    if (!this.node.active) this.node.active = true;
    const height = this.prototypeHeight === undefined ? CUSTOMER_STATUS_ICON_ABOVE_HEAD_PX : this.prototypeHeight + 16;
    if(isShopIsoRoot(this.node.parent)){
      const visual=viewPoint(this.node.parent,footX,footY);
      this.node.setPosition(visual.x + pose.offsetX,visual.y + height*SHOP_ISO_ACTOR_SCALE + pose.offsetY,0);
    }else this.node.setPosition(footX + pose.offsetX,footY + height + pose.offsetY,0);
    this.base={x:this.node.position.x,y:this.node.position.y};
    this.applyArt(frame);
    const alpha = Math.round(Math.max(0, Math.min(1, pose.opacity)) * 255);
    if (alpha !== this.lastOpacity) {
      this.lastOpacity = alpha;
      this.icon.color = new Color(255, 255, 255, alpha);
      this.shadow.color = new Color(23, 48, 68, Math.round(alpha * 0.7));
    }
    if (pose.cellIndex !== this.lastCellIndex || !this.hasArt) {
      this.lastCellIndex = pose.cellIndex;
      this.hasArt = frame !== null;
      this.icon.spriteFrame = frame;
      this.shadow.spriteFrame = frame;
    }
    if(this.intentView){this.icon.enabled=false;this.shadow.enabled=false;}
  }

  public get isValid(): boolean {
    return this.node.isValid;
  }

  public destroy(): void {
    if (this.node.isValid) this.node.destroy();
  }

  private applyArt(frame: ReturnType<PixelArtLibrary["getCustomerStatusIcon"]> | null): void {
    this.hasArt = frame !== null;
    this.icon.spriteFrame = frame;
    this.shadow.spriteFrame = frame;
    this.icon.enabled = frame !== null;
    this.shadow.enabled = frame !== null;
  }
}

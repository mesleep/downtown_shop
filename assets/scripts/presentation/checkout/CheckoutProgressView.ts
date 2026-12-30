import { Color, Graphics, Node, UITransform } from "cc";
import type { CheckoutServiceView } from "../../application/shop/CheckoutService";
import type { RegionDefinition } from "../../domain/world/RegionDefinition";
import { isShopIsoRoot, viewPoint } from "../world/ShopIsoProjection";
import { applyWorldDepthOrder } from "../world/WorldDepthOrder";
import {
  CHECKOUT_PROGRESS_FLASH,
  CHECKOUT_PROGRESS_INK,
  CHECKOUT_PROGRESS_OUTER_HEIGHT,
  CHECKOUT_PROGRESS_OUTER_WIDTH,
  CHECKOUT_PROGRESS_TRACK,
  CheckoutProgressAnimation,
  checkoutProgressDrawModel,
  resolveCheckoutProgressAnchor,
} from "./CheckoutProgressModel";

function color(hex: number, alpha = 255): Color {
  return new Color((hex >> 16) & 0xff, (hex >> 8) & 0xff, hex & 0xff, alpha);
}

/**
 * TASK-009H：收银台上面的世界-space 收银进度条（Cocos 表现层；只读 CheckoutServiceView）。
 * - 节点挂在 WorldView.root，命名 CheckoutProgressView（WorldDepthOrder 归为 other → 最上层，不遮 HUD）。
 * - 锚点：柜台 obstacle 顶边中点下方 20px（柜台前沿顶部，不遮员工/员工名牌/柜台标签）；玩家/员工收银共用这一条。
 * - 空闲隐藏；收银中平滑增长（80% 后转金）；完成强制满条金色闪光 180ms 后收起。
 * - 暂停时 GameBootstrap 用 dt=0 调用 sync → 保留当前值冻结；不读写领域状态/存档。
 */
export class CheckoutProgressView {
  public readonly node: Node;
  private readonly graphics: Graphics;
  private readonly animation: CheckoutProgressAnimation;
  private readonly anchorX: number | null;
  private readonly anchorY: number | null;
  private drawnProgress = -1;
  private drawnFlash = -1;
  private drawnGold: boolean | null = null;
  private destroyed = false;

  public constructor(parent: Node, region: RegionDefinition, initialCompletedCount = 0) {
    this.node = new Node("CheckoutProgressView");
    this.node.layer = parent.layer;
    this.node.parent = parent;
    this.node.addComponent(UITransform).setContentSize(CHECKOUT_PROGRESS_OUTER_WIDTH, CHECKOUT_PROGRESS_OUTER_HEIGHT);
    const anchor = resolveCheckoutProgressAnchor(region);
    const point=anchor===null?null:viewPoint(parent,anchor.x,anchor.y);
    this.anchorX = point?.x ?? null;
    this.anchorY = point===null?null:point.y+(isShopIsoRoot(parent)?34:0);
    this.animation = new CheckoutProgressAnimation(initialCompletedCount);
    this.graphics = this.node.addComponent(Graphics);
    this.node.active = false;
    if (this.anchorX !== null && this.anchorY !== null) this.node.setPosition(this.anchorX,this.anchorY,0);
  }

  public sync(view: CheckoutServiceView, deltaSeconds: number, paused = false, continuousProgress: number | null = null): void {
    if (this.destroyed || !this.node.isValid) return;
    if (this.anchorX === null || this.anchorY === null) {
      this.node.active = false;
      return;
    }
    const pose = this.animation.sync({
      busy: view.busy,
      progressBps: view.progressBps,
      completedCount: view.completedCount,
      continuousProgress,
    }, deltaSeconds, paused);
    if (!pose.visible) {
      this.node.active = false;
      return;
    }
    this.node.active = true;
    if (this.node.position.x !== this.anchorX || this.node.position.y !== this.anchorY) {
      this.node.setPosition(this.anchorX, this.anchorY, 0);
    }
    this.draw(pose);
  }

  public destroy(): void {
    this.destroyed = true;
    if (this.node.isValid) this.node.destroy();
  }

  private draw(pose: ReturnType<CheckoutProgressAnimation["sync"]>): void {
    if (pose.progress === this.drawnProgress && pose.flash === this.drawnFlash && pose.gold === this.drawnGold) return;
    this.drawnProgress = pose.progress;
    this.drawnFlash = pose.flash;
    this.drawnGold = pose.gold;
    const model = checkoutProgressDrawModel(pose);
    const g = this.graphics;
    g.clear();
    // 外框 124×16（深墨底，2px 硬边）
    g.fillColor = color(CHECKOUT_PROGRESS_INK);
    g.rect(model.outer.x, model.outer.y, model.outer.width, model.outer.height);
    g.fill();
    // 内轨 112×10
    g.fillColor = color(CHECKOUT_PROGRESS_TRACK);
    g.rect(model.track.x, model.track.y, model.track.width, model.track.height);
    g.fill();
    // 进度填充：按整像素宽度硬边推进；80%+ / 完成转金
    if (model.fillWidth > 0) {
      g.fillColor = color(model.fillColor);
      g.rect(model.track.x, model.track.y, model.fillWidth, model.track.height);
      g.fill();
    }
    // 完成瞬间整条金色闪光（一次 sin 闪烁）
    if (model.flashAlpha > 0.01) {
      g.fillColor = color(CHECKOUT_PROGRESS_FLASH, Math.round(model.flashAlpha * 255));
      g.rect(model.track.x, model.track.y, model.track.width, model.track.height);
      g.fill();
    }
  }
}

/** 让新建的进度条位于当前世界层最上（WorldDepthOrder 的 other 层）——仅表现层，可重复调用。 */
export function bringCheckoutProgressToFront(root: Node): void {
  applyWorldDepthOrder(root.children);
}

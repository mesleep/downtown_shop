import { Color, Graphics, Label, Node, Sprite, UITransform } from "cc";
import type { PixelArtLibrary } from "../art/PixelArtLibrary";
import type { CustomerIntentModel, CustomerIntentRect } from "./CustomerIntentCard";

const INK_PANEL = new Color(23, 48, 68, 250);
const INK_PANEL_SOLID = new Color(23, 48, 68, 255);
const GOLD_STROKE = new Color(241, 201, 109, 255);
const ROW_DIVIDER = new Color(58, 90, 102, 220);
const WARM_WHITE = new Color(255, 249, 236, 255);
const MUTED_CREAM = new Color(233, 255, 245, 255);
const GOLD_TEXT = new Color(241, 201, 109, 255);
const HINT_WIDTH = 232;
const HINT_HEIGHT = 30;
const HINT_SECONDS = 3.2;

/**
 * TASK-009K — customer intent card overlay (Cocos presentation only).
 *
 * - One card shown at a time, anchored upper-right of the selected customer; follows the
 *   customer's visible glide position every frame (GameBootstrap re-runs placement).
 * - Body and head icon hit zones are handled by CustomerHitTarget pure helpers in
 *   GameBootstrap; this view only draws the card/hint and exposes the current card rect.
 * - Never pauses simulation, never reads/writes gameplay state or RNG, never saved.
 */
export class CustomerIntentView {
  public readonly root: Node;
  private readonly hintNode: Node;
  private hintRemaining = 0;
  private hintShown = false;
  private readonly cardNode: Node;
  private readonly cardBg: Graphics;
  private readonly iconNode: Node;
  private readonly iconSprite: Sprite;
  private readonly iconFallback: Graphics;
  private readonly titleLabel: Label;
  private readonly descriptionLabel: Label;
  private readonly wantLabel: Label;
  private readonly amountLabel: Label;
  private readonly titleNode: Node;
  private readonly descriptionNode: Node;
  private readonly wantNode: Node;
  private readonly amountNode: Node;
  private open = false;
  private modelKey = "";
  private currentRect: CustomerIntentRect | null = null;
  private currentViewport = { width: 1280, height: 720 };
  private destroyed = false;

  public constructor(parent: Node, private readonly art: PixelArtLibrary | null = null) {
    this.root = new Node("CustomerIntentOverlay");
    this.root.layer = parent.layer;
    this.root.parent = parent;
    this.root.addComponent(UITransform).setContentSize(1280, 720);

    // Hint shown once per page session; sits just below the top HUD.
    this.hintNode = new Node("CustomerIntentHint");
    this.hintNode.layer = parent.layer;
    this.hintNode.parent = this.root;
    this.hintNode.addComponent(UITransform).setContentSize(HINT_WIDTH, HINT_HEIGHT);
    const hintBg = this.hintNode.addComponent(Graphics);
    hintBg.fillColor = INK_PANEL;
    hintBg.strokeColor = GOLD_STROKE;
    hintBg.lineWidth = 2;
    hintBg.roundRect(-HINT_WIDTH / 2, -HINT_HEIGHT / 2, HINT_WIDTH, HINT_HEIGHT, 10);
    hintBg.fill(); hintBg.stroke();
    const hintLabel = this.makeLabel("CustomerIntentHintLabel", "点击顾客查看当前意图", 16, WARM_WHITE, HINT_WIDTH - 18, 22);
    hintLabel.node.parent = this.hintNode;
    this.hintNode.active = false;

    this.cardNode = new Node("CustomerIntentCard");
    this.cardNode.layer = parent.layer;
    this.cardNode.parent = this.root;
    this.cardNode.addComponent(UITransform).setContentSize(196, 72);
    this.cardBg = this.cardNode.addComponent(Graphics);

    this.iconNode = new Node("IntentIcon");
    this.iconNode.layer = parent.layer;
    this.iconNode.parent = this.cardNode;
    this.iconNode.addComponent(UITransform).setContentSize(24, 24);
    this.iconSprite = this.iconNode.addComponent(Sprite);
    this.iconSprite.sizeMode = Sprite.SizeMode.CUSTOM;
    this.iconSprite.type = Sprite.Type.SIMPLE;
    this.iconFallback = this.iconNode.addComponent(Graphics);

    this.titleNode = new Node("IntentTitle"); this.titleNode.parent = this.cardNode; this.titleNode.layer = parent.layer;
    this.titleLabel = this.addLabel(this.titleNode, 18, WARM_WHITE, 128, 24);
    this.descriptionNode = new Node("IntentDescription"); this.descriptionNode.parent = this.cardNode; this.descriptionNode.layer = parent.layer;
    this.descriptionLabel = this.addLabel(this.descriptionNode, 14, MUTED_CREAM, 172, 20);
    this.wantNode = new Node("IntentOrderWant"); this.wantNode.parent = this.cardNode; this.wantNode.layer = parent.layer;
    this.wantLabel = this.addLabel(this.wantNode, 13, WARM_WHITE, 172, 16);
    this.amountNode = new Node("IntentOrderAmount"); this.amountNode.parent = this.cardNode; this.amountNode.layer = parent.layer;
    this.amountLabel = this.addLabel(this.amountNode, 13, GOLD_TEXT, 172, 16);
    this.cardNode.active = false;
    // Overlay is added last so the card sits above world/labels/HUD; GameBootstrap clamps it below HUD.
    if (this.root.parent !== null) this.root.setSiblingIndex(this.root.parent.children.length - 1);
  }

  private addLabel(node: Node, fontSize: number, color: Color, width: number, height: number): Label {
    node.addComponent(UITransform).setContentSize(width, height);
    const label = node.addComponent(Label);
    label.fontSize = fontSize;
    label.lineHeight = height;
    label.useSystemFont = true;
    label.fontFamily = "Arial";
    label.color = color;
    label.horizontalAlign = Label.HorizontalAlign.LEFT;
    label.verticalAlign = Label.VerticalAlign.CENTER;
    label.overflow = Label.Overflow.SHRINK;
    label.enableWrapText = false;
    label.string = "";
    return label;
  }

  private makeLabel(name: string, text: string, fontSize: number, color: Color, width: number, height: number): Label {
    const node = new Node(name);
    node.layer = this.root.layer;
    const label = this.addLabel(node, fontSize, color, width, height);
    label.horizontalAlign = Label.HorizontalAlign.CENTER;
    label.string = text;
    return label;
  }

  public get isOpen(): boolean {
    return this.open;
  }

  public getCardRect(): CustomerIntentRect | null {
    return this.currentRect;
  }

  /** Show/refresh the card; placement is in UI coords (bottom-left origin). */
  public show(model: CustomerIntentModel, placement: CustomerIntentRect, viewport: { width: number; height: number }): void {
    if (this.destroyed) return;
    this.currentViewport = viewport;
    this.currentRect = placement;
    this.open = true;
    this.cardNode.active = true;
    this.hideHint();
    const key = `${model.customerId}|${model.status}|${model.hasOrder ? model.orderLines.map((l) => `${l.itemId}:${l.quantity}:${l.lineTotalCents}`).join(",") : ""}|${placement.width}x${placement.height}`;
    if (key !== this.modelKey) {
      this.modelKey = key;
      this.applyModel(model, placement);
    }
    this.applyPlacement(placement);
  }

  /** Follow the selected customer without rebuilding text/background. */
  public updatePlacement(placement: CustomerIntentRect, viewport: { width: number; height: number }): void {
    if (this.destroyed || !this.open) return;
    this.currentViewport = viewport;
    this.currentRect = placement;
    if (placement.width !== this.cardNode.getComponent(UITransform)?.contentSize.width
      || placement.height !== this.cardNode.getComponent(UITransform)?.contentSize.height) {
      // Compact/order resize edge: rebuild via current labels' strings is managed by caller re-show.
      this.applyPlacement(placement);
      return;
    }
    this.applyPlacement(placement);
  }

  public hide(): void {
    if (this.destroyed) return;
    this.open = false;
    this.currentRect = null;
    this.modelKey = "";
    this.cardNode.active = false;
  }

  /** First-time light hint; only the first call has an effect per page session. */
  public showFirstHint(): void {
    if (this.destroyed || this.hintShown || this.open) return;
    this.hintShown = true;
    this.hintRemaining = HINT_SECONDS;
    this.hintNode.active = true;
  }

  public get hasShownHint(): boolean {
    return this.hintShown;
  }

  /** Unpaused frame delta ticks the hint down; paused / zero keeps it frozen. */
  public syncHint(deltaSeconds: number): void {
    if (this.destroyed || !this.hintNode.active) return;
    if (Number.isFinite(deltaSeconds) && deltaSeconds > 0) this.hintRemaining -= Math.min(deltaSeconds, 0.1);
    if (this.hintRemaining <= 0) this.hideHint();
  }

  private hideHint(): void {
    this.hintRemaining = 0;
    this.hintNode.active = false;
  }

  public syncHintLayout(viewport: { width: number; height: number }): void {
    if (this.destroyed) return;
    this.currentViewport = viewport;
    this.hintNode.setPosition(0, viewport.height / 2 - 96, 0);
  }

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    if (this.root.isValid) this.root.destroy();
  }

  private applyModel(model: CustomerIntentModel, placement: CustomerIntentRect): void {
    const w = placement.width;
    const h = placement.height;
    const compact = w < 190;
    const contentW = w - 24;
    const left = -w / 2 + 12;
    const top = h / 2;
    const iconCellTop = top - 6;
    this.cardNode.getComponent(UITransform)?.setContentSize(w, h);

    // Background panel: ink + gold stroke + subtle inner row divider before order lines.
    const bg = this.cardBg;
    bg.clear();
    bg.fillColor = INK_PANEL_SOLID;
    bg.strokeColor = GOLD_STROKE;
    bg.lineWidth = 2;
    bg.roundRect(-w / 2, -h / 2, w, h, 12);
    bg.fill(); bg.stroke();
    bg.lineWidth = 1;
    bg.strokeColor = ROW_DIVIDER;
    bg.moveTo(-w / 2 + 12, -h / 2 + 12);
    bg.lineTo(w / 2 - 12, -h / 2 + 12);
    bg.stroke();

    // Icon at top-left, title beside it; description/order lines span the content width.
    this.iconNode.setPosition(left + 12, iconCellTop - 12, 0);
    const iconFrame = this.art?.getCustomerStatusIcon(model.iconCell) ?? null;
    this.iconSprite.enabled = iconFrame !== null;
    this.iconSprite.spriteFrame = iconFrame;
    this.iconFallback.clear();
    if (iconFrame === null) {
      this.iconFallback.fillColor = GOLD_STROKE;
      this.iconFallback.circle(0, 0, 9);
      this.iconFallback.fill();
    }
    const titleX = left + 24 + 8 + (contentW - 32) / 2;
    this.titleNode.setPosition(titleX, iconCellTop - 12, 0);
    this.titleNode.getComponent(UITransform)?.setContentSize(contentW - 32, 24);
    this.titleLabel.fontSize = 18;
    this.titleLabel.lineHeight = 24;
    this.titleLabel.string = model.title;

    let cursor = iconCellTop - 24;
    this.descriptionNode.setPosition(left + contentW / 2, cursor - 3 - 10, 0);
    this.descriptionNode.getComponent(UITransform)?.setContentSize(contentW, 20);
    this.descriptionLabel.fontSize = 14;
    this.descriptionLabel.lineHeight = 20;
    this.descriptionLabel.string = model.description;
    this.descriptionNode.active = true;
    cursor -= 3 + 20;

    if (model.hasOrder) {
      cursor -= 3;
      const orderFont = compact ? 12 : 13;
      const orderHeight = 15;
      this.wantNode.active = true;
      this.wantLabel.fontSize = orderFont;
      this.wantLabel.lineHeight = orderHeight;
      this.wantLabel.string = model.lines[2] ?? "";
      this.wantNode.setPosition(left + contentW / 2, cursor - orderHeight / 2, 0);
      this.wantNode.getComponent(UITransform)?.setContentSize(contentW, orderHeight);
      cursor -= orderHeight + 1;
      this.amountNode.active = true;
      this.amountLabel.fontSize = orderFont;
      this.amountLabel.lineHeight = orderHeight;
      this.amountLabel.string = model.lines[3] ?? "";
      this.amountNode.setPosition(left + contentW / 2, cursor - orderHeight / 2, 0);
      this.amountNode.getComponent(UITransform)?.setContentSize(contentW, orderHeight);
    } else {
      this.wantNode.active = false;
      this.amountNode.active = false;
    }
  }

  private applyPlacement(placement: CustomerIntentRect): void {
    const view = this.currentViewport;
    this.cardNode.setPosition(
      placement.left + placement.width / 2 - view.width / 2,
      placement.bottom + placement.height / 2 - view.height / 2,
      0,
    );
  }
}

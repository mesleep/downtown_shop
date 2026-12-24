import { Color, Label, Node, Sprite, UITransform } from "cc";
import type { PixelArtLibrary } from "../art/PixelArtLibrary";
import {
  CASH_FEEDBACK_COIN_BASE_OFFSET_Y,
  CASH_FEEDBACK_COIN_SIZE_PX,
  CASH_FEEDBACK_DURATION_SECONDS,
  CASH_FEEDBACK_MAX_STEP_SECONDS,
  CASH_FEEDBACK_START_OFFSET_Y,
  evaluateCashFeedback,
  formatCashFeedbackAmount,
} from "./CashFeedbackModel";

export interface CheckoutCashFeedbackAnchors {
  /** HUD 金额/资金标签中心的本地坐标（与 parent 同一坐标系）。 */
  readonly amount: { readonly x: number; readonly y: number };
  /** HUD 资金图标中心的本地坐标；null 时只显示文字/金额脉冲。 */
  readonly moneyIcon: { readonly x: number; readonly y: number } | null;
  /** 金额标签节点（用于 140ms 脉冲后恢复 scale=1）；null 时跳过脉冲。 */
  readonly labelNode: Node | null;
}

const CASH_GOLD = 0xffe182;
const GLOW_GOLD = 0xffe078;
const COIN_GOLD = 0xffebb0;
const OUTLINE_TEAL = new Color(23, 48, 68, 255);

function rgba(hex: number, alpha: number): Color {
  return new Color((hex >> 16) & 0xff, (hex >> 8) & 0xff, hex & 0xff, Math.round(Math.max(0, Math.min(1, alpha)) * 255));
}

/**
 * TASK-009H 收款反馈视图（Cocos 表现层，挂在 HUD DebugHud 下；只播放一次性动画）。
 * - `play(revenueCents)` 由 GameBootstrap 在 CheckoutPresentationTracker 报告一笔新成交时调用一次。
 * - 金额文字 `+¥12.50` 从资金金额标签正下方（HUD 下沿外 58px）上浮 28px 并淡出，不覆盖“资金 ¥…”文字；
 *   金额标签 140ms 轻弹；资金图标金色光晕（小尺寸、放在 HUD 文字/图标后方，只做光晕不盖字）；
 *   4 枚 icon_money 金币粒子从文字下方更低 10px 处朝金额方向飞升；金额文字始终最后绘制在最上层，
 *   金币在文字后方不压字；700ms 后全部销毁并恢复标签 scale=1。
 * - 不读钱包差/不写经济状态/不推进游戏时间/不存档；暂停时 sync(0) 冻结。
 */
export class CheckoutCashFeedbackView {
  private active = false;
  private destroyed = false;
  private elapsedSeconds = 0;
  private activeLabel: Node | null = null;
  private amountTextNode: Node | null = null;
  private amountTextLabel: Label | null = null;
  private glowNode: Node | null = null;
  private glowSprite: Sprite | null = null;
  private readonly coinNodes: Node[] = [];
  private readonly coinSprites: Sprite[] = [];

  public constructor(
    private readonly parent: Node,
    private readonly art: PixelArtLibrary | null,
    private readonly getAnchors: () => CheckoutCashFeedbackAnchors | null,
  ) {}

  public get isPlaying(): boolean {
    return this.active;
  }

  public play(revenueCents: number): boolean {
    if (this.destroyed || !this.parent.isValid) return false;
    const text = formatCashFeedbackAmount(revenueCents);
    if (text.length === 0) return false;
    this.finish();
    const anchors = this.getAnchors();
    if (anchors === null) return false;
    this.active = true;
    this.elapsedSeconds = 0;
    this.activeLabel = anchors.labelNode;
    this.createGlow(anchors);
    this.createCoins(anchors);
    // 金额文字最后创建 → 同级节点中位于金币之上（文字描边清晰，金币不压字）。
    this.createText(text, anchors);
    this.applyPose();
    return true;
  }

  /** @param deltaSeconds real frame delta; 0/paused freezes the current pose (no elapsed change). */
  public sync(deltaSeconds: number): void {
    if (!this.active || this.destroyed) return;
    if (Number.isFinite(deltaSeconds) && deltaSeconds > 0) {
      this.elapsedSeconds += Math.min(deltaSeconds, CASH_FEEDBACK_MAX_STEP_SECONDS);
    }
    this.applyPose();
  }

  public destroy(): void {
    this.destroyed = true;
    this.finish();
    this.activeLabel = null;
  }

  private applyPose(): void {
    const pose = evaluateCashFeedback(this.elapsedSeconds);
    if (pose.done || this.elapsedSeconds >= CASH_FEEDBACK_DURATION_SECONDS) {
      this.finish();
      return;
    }
    const anchors = this.getAnchors();
    if (this.activeLabel !== null && this.activeLabel.isValid) {
      const scale = pose.labelPulseScale;
      this.activeLabel.setScale(scale, scale, 1);
    }
    if (this.amountTextNode !== null && this.amountTextLabel !== null && anchors !== null) {
      this.amountTextNode.setPosition(anchors.amount.x, anchors.amount.y + CASH_FEEDBACK_START_OFFSET_Y + pose.risePx, 0);
      this.amountTextLabel.color = rgba(CASH_GOLD, pose.textAlpha);
    }
    if (this.glowNode !== null && this.glowSprite !== null && anchors !== null) {
      const icon = anchors.moneyIcon ?? anchors.amount;
      this.glowNode.setPosition(icon.x, icon.y, 0);
      this.glowNode.setScale(pose.glowScale, pose.glowScale, 1);
      this.glowSprite.color = rgba(GLOW_GOLD, pose.glowAlpha);
    }
    for (let i = 0; i < this.coinNodes.length; i += 1) {
      const node = this.coinNodes[i]!;
      const sprite = this.coinSprites[i]!;
      const coin = pose.coins[i];
      if (coin === undefined || anchors === null || !coin.visible) {
        node.active = false;
        continue;
      }
      node.active = true;
      node.setPosition(anchors.amount.x + coin.dx, anchors.amount.y + CASH_FEEDBACK_COIN_BASE_OFFSET_Y + coin.dy, 0);
      node.setScale(coin.scale, coin.scale, 1);
      sprite.color = rgba(COIN_GOLD, coin.alpha);
    }
  }

  private createText(text: string, anchors: CheckoutCashFeedbackAnchors): void {
    const node = new Node("CashFeedbackDelta");
    node.layer = this.parent.layer;
    node.parent = this.parent;
    node.addComponent(UITransform).setContentSize(220, 34);
    const label = node.addComponent(Label);
    label.string = text;
    label.fontSize = 26;
    label.lineHeight = 30;
    label.useSystemFont = true;
    label.fontFamily = "Arial";
    label.horizontalAlign = Label.HorizontalAlign.CENTER;
    label.verticalAlign = Label.VerticalAlign.CENTER;
    label.overflow = Label.Overflow.NONE;
    label.enableOutline = true;
    label.outlineColor = OUTLINE_TEAL;
    label.outlineWidth = 4;
    label.color = rgba(CASH_GOLD, 1);
    node.setPosition(anchors.amount.x, anchors.amount.y + CASH_FEEDBACK_START_OFFSET_Y, 0);
    this.amountTextNode = node;
    this.amountTextLabel = label;
  }

  private createGlow(anchors: CheckoutCashFeedbackAnchors): void {
    const frame = this.art?.getIcon("icon_money") ?? null;
    if (frame === null || anchors.moneyIcon === null) return;
    const node = new Node("CashFeedbackGlow");
    node.layer = this.parent.layer;
    node.parent = this.parent;
    node.addComponent(UITransform).setContentSize(34, 34);
    const sprite = node.addComponent(Sprite);
    sprite.sizeMode = Sprite.SizeMode.CUSTOM;
    sprite.type = Sprite.Type.SIMPLE;
    sprite.spriteFrame = frame;
    sprite.color = rgba(GLOW_GOLD, 1);
    node.setPosition(anchors.moneyIcon.x, anchors.moneyIcon.y, 0);
    // 光晕置于 HUD 像素底条之后、文字/图标之前，避免大金币盖住“资金”字样。
    if (node.parent !== null) node.setSiblingIndex(1);
    this.glowNode = node;
    this.glowSprite = sprite;
  }

  private createCoins(anchors: CheckoutCashFeedbackAnchors): void {
    const frame = this.art?.getIcon("icon_money") ?? null;
    if (frame === null) return;
    for (let i = 0; i < 4; i += 1) {
      const node = new Node(`CashFeedbackCoin_${i}`);
      node.layer = this.parent.layer;
      node.parent = this.parent;
      node.addComponent(UITransform).setContentSize(CASH_FEEDBACK_COIN_SIZE_PX, CASH_FEEDBACK_COIN_SIZE_PX);
      const sprite = node.addComponent(Sprite);
      sprite.sizeMode = Sprite.SizeMode.CUSTOM;
      sprite.type = Sprite.Type.SIMPLE;
      sprite.spriteFrame = frame;
      sprite.color = rgba(COIN_GOLD, 1);
      node.setPosition(anchors.amount.x, anchors.amount.y + CASH_FEEDBACK_COIN_BASE_OFFSET_Y, 0);
      this.coinNodes.push(node);
      this.coinSprites.push(sprite);
    }
  }

  private finish(): void {
    for (const node of this.coinNodes) { if (node.isValid) node.destroy(); }
    this.coinNodes.length = 0;
    this.coinSprites.length = 0;
    if (this.amountTextNode !== null && this.amountTextNode.isValid) this.amountTextNode.destroy();
    this.amountTextNode = null;
    this.amountTextLabel = null;
    if (this.glowNode !== null && this.glowNode.isValid) this.glowNode.destroy();
    this.glowNode = null;
    this.glowSprite = null;
    if (this.activeLabel !== null && this.activeLabel.isValid) {
      this.activeLabel.setScale(1, 1, 1);
    }
    this.active = false;
    this.elapsedSeconds = 0;
  }
}

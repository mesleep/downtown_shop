import {
  Color,
  EventTouch,
  Graphics,
  Label,
  Node,
  Sprite,
  UITransform,
  Vec3,
} from "cc";
import type { CameraViewport } from "../../application/world/WorldNavigation";
import { PixelArtLibrary } from "../art/PixelArtLibrary";
import { layoutProductIconButton, PRODUCT_ICON_SIZE } from "../art/ProductIconLayout";

const OVERLAY_COLOR = new Color(22, 16, 12, 168);
const PANEL_FILL = new Color(44, 38, 33, 252);
const PANEL_STROKE = new Color(232, 190, 122, 255);
const DEFAULT_BUTTON_FILL = new Color(102, 69, 50, 255);
const DEFAULT_BUTTON_STROKE = new Color(240, 210, 156, 255);
const DEFAULT_TEXT = new Color(255, 247, 226, 255);

export interface ModalButtonSpec {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly text: string;
  readonly onClick: () => void;
  readonly fontSize?: number;
  readonly fill?: Color;
  readonly stroke?: Color;
  readonly textColor?: Color;
  readonly disabled?: boolean;
  /**
   * TASK-009F：传入 itemId 时，若商品图集可用则在按钮左侧渲染 32×32 商品图标，
   * 文字区自动右移避开图标（layoutProductIconButton）；缺图/窄按钮时保持原纯文字布局。
   */
  readonly productItemId?: string;
}

export interface ModalSliderSpec {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly value: number;
  readonly onInput: (fraction: number) => void;
  readonly onCommit?: () => void;
  readonly fill?: Color;
  readonly stroke?: Color;
  readonly disabled?: boolean;
}

/** 弹窗头部的可选副操作（如“存档”）；仅传入时渲染，不改变内容区布局。 */
export interface ModalHeaderAction {
  readonly label: string;
  readonly onClick: () => void;
}

/** 可选版式（TASK-009A/D：标题页把菜单收成左侧面板，露出右侧像素街景）；不传则保持全幅旧布局。 */
export interface ModalLayoutOptions {
  readonly width?: number;
  readonly height?: number;
  readonly offsetX?: number;
  readonly offsetY?: number;
  readonly overlayAlpha?: number;
}

/**
 * 统一经营弹窗容器：全屏遮罩拦截底层触摸、居中面板、常驻标题/关闭按钮，
 * 内容区可整体重建（分页/滚动/刷新），不直接读写任何经营状态。
 */
export class ModalController {
  public readonly root: Node;
  public readonly panel: Node;
  public readonly width: number;
  public readonly height: number;
  private readonly titleLabel: Label;
  private body: Node;
  private destroyed = false;

  public constructor(
    parent: Node,
    viewport: CameraViewport,
    title: string,
    onClose: () => void,
    headerAction?: ModalHeaderAction,
    layout?: ModalLayoutOptions,
  ) {
    this.width = Math.min(Math.max(layout?.width ?? Math.min(Math.max(viewport.width - 24, 320), 1260), 280), viewport.width - 16);
    this.height = Math.min(Math.max(layout?.height ?? Math.min(Math.max(viewport.height - 16, 300), 704), 260), viewport.height - 16);
    const root = new Node("ShopModalOverlay");
    root.layer = parent.layer;
    root.parent = parent;
    root.addComponent(UITransform).setContentSize(viewport.width, viewport.height);
    root.setSiblingIndex(parent.children.length - 1);
    this.root = root;
    // 遮罩是独立的下层兄弟节点，只负责拦截底层触摸；不能作为按钮的祖先监听，
    // 否则部分小游戏运行时（微信）会把触摸优先派发给全屏遮罩而不触发按钮。
    const dimmer = new Node("ShopModalDimmer");
    dimmer.layer = parent.layer;
    dimmer.parent = root;
    dimmer.addComponent(UITransform).setContentSize(viewport.width, viewport.height);
    const overlay = dimmer.addComponent(Graphics);
    overlay.fillColor = new Color(OVERLAY_COLOR.r, OVERLAY_COLOR.g, OVERLAY_COLOR.b, layout?.overlayAlpha ?? OVERLAY_COLOR.a);
    overlay.rect(-viewport.width / 2, -viewport.height / 2, viewport.width, viewport.height);
    overlay.fill();
    dimmer.on(Node.EventType.TOUCH_START, this.swallow, this);
    dimmer.on(Node.EventType.TOUCH_MOVE, this.swallow, this);
    dimmer.on(Node.EventType.TOUCH_END, this.swallow, this);
    dimmer.on(Node.EventType.TOUCH_CANCEL, this.swallow, this);

    const panel = new Node("ShopModalPanel");
    panel.layer = parent.layer;
    panel.parent = root;
    panel.setPosition(layout?.offsetX ?? 0, layout?.offsetY ?? 0, 0);
    panel.addComponent(UITransform).setContentSize(this.width, this.height);
    // 像素面板底板：资源可用时 9-slice 拉伸，Graphics 只作缺资源回退。
    const panelFrame = PixelArtLibrary.getCurrent()?.getUi("panel_bg") ?? null;
    if (panelFrame !== null) {
      try {
        panelFrame.insetLeft = 28; panelFrame.insetRight = 28; panelFrame.insetTop = 28; panelFrame.insetBottom = 28;
      } catch {
        // 共享帧 inset 只读时使用整图拉伸；仍保留像素底板。
      }
      const panelBgNode = new Node("PanelPixelBg");
      panelBgNode.layer = parent.layer;
      panelBgNode.parent = panel;
      panelBgNode.addComponent(UITransform).setContentSize(this.width, this.height);
      const panelBgSprite = panelBgNode.addComponent(Sprite);
      panelBgSprite.sizeMode = Sprite.SizeMode.CUSTOM;
      panelBgSprite.type = Sprite.Type.SLICED;
      panelBgSprite.spriteFrame = panelFrame;
      // panel_bg 原图为奶油纸面；统一着色成深暖木纸面，让各弹窗现有奶油/金色文字保持高对比。
      panelBgSprite.color = new Color(104, 96, 84, 255);
    }
    const graphics = panel.addComponent(Graphics);
    graphics.lineWidth = 3;
    if (panelFrame === null) {
      graphics.fillColor = PANEL_FILL;
      graphics.strokeColor = PANEL_STROKE;
      graphics.roundRect(-this.width / 2, -this.height / 2, this.width, this.height, 18);
      graphics.fill();
      graphics.stroke();
    }
    this.panel = panel;
    this.titleLabel = this.createLabel(panel, "ModalTitle", title, 30, 0, this.height / 2 - 38, DEFAULT_TEXT, this.width - 220, 48);
    this.createButton(panel, {
      // 避开微信小游戏右上角系统胶囊（胶囊覆盖最右侧约150设计像素），
      // 保证统一关闭按钮在手机上始终可点；H5/桌面仍位于面板右上角。
      x: this.width / 2 - 190, y: this.height / 2 - 38, width: 120, height: 48,
      text: "关闭", onClick: onClose, fontSize: 22,
    });
    if (headerAction !== undefined) {
      // TASK-008E：经营弹窗打开时触摸仍能到达的存档入口。放在关闭按钮左侧，
      // 标题居中且宽度收窄后不会压到按钮；仅经营弹窗传入，开始/存档菜单不传，其余布局不变。
      this.createButton(panel, {
        x: this.width / 2 - 322, y: this.height / 2 - 38, width: 96, height: 48,
        text: headerAction.label, onClick: headerAction.onClick, fontSize: 20,
        fill: new Color(36, 104, 86, 255), stroke: new Color(150, 235, 190, 255),
      });
    }
    this.body = this.createBody();
  }

  private swallow(event: EventTouch): void {
    event.propagationStopped = true;
  }

  private createBody(): Node {
    const body = new Node("ModalBody");
    body.layer = this.panel.layer;
    body.parent = this.panel;
    body.addComponent(UITransform).setContentSize(this.width, this.height);
    return body;
  }

  public setTitle(title: string): void {
    if (!this.destroyed) this.titleLabel.string = title;
  }

  /** 重建内容区；标题/关闭按钮保留在最上层。 */
  public clearBody(): Node {
    if (!this.destroyed && this.body.isValid) this.body.destroy();
    this.body = this.createBody();
    return this.body;
  }

  private createLabel(
    parent: Node,
    name: string,
    text: string,
    fontSize: number,
    x: number,
    y: number,
    color: Color,
    width: number,
    height: number,
    align: number = Label.HorizontalAlign.CENTER,
    wrap = false,
  ): Label {
    const node = new Node(name);
    node.layer = parent.layer;
    node.parent = parent;
    node.addComponent(UITransform).setContentSize(width, height);
    node.setPosition(x, y, 0);
    const label = node.addComponent(Label);
    label.string = text;
    label.fontSize = fontSize;
    label.lineHeight = Math.round(fontSize * 1.22);
    label.color = color;
    label.horizontalAlign = align;
    label.verticalAlign = Label.VerticalAlign.CENTER;
    label.useSystemFont = true;
    label.fontFamily = "Arial";
    label.enableWrapText = wrap;
    label.overflow = Label.Overflow.CLAMP;
    return label;
  }

  public addLabel(
    name: string,
    text: string,
    fontSize: number,
    x: number,
    y: number,
    width: number,
    height: number,
    color: Color = DEFAULT_TEXT,
    align: number = Label.HorizontalAlign.LEFT,
    wrap = false,
  ): Label {
    return this.createLabel(this.body, name, text, fontSize, x, y, color, width, height, align, wrap);
  }

  private createButton(parent: Node, spec: ModalButtonSpec): Node {
    const node = new Node(`Button_${spec.text}`);
    node.layer = parent.layer;
    node.parent = parent;
    node.addComponent(UITransform).setContentSize(spec.width, spec.height);
    node.setPosition(spec.x, spec.y, 0);
    const graphics = node.addComponent(Graphics);
    graphics.lineWidth = 2;
    const disabled = spec.disabled === true;
    graphics.fillColor = disabled ? new Color(22, 35, 47, 180) : (spec.fill ?? DEFAULT_BUTTON_FILL);
    graphics.strokeColor = disabled ? new Color(55, 76, 92, 220) : (spec.stroke ?? DEFAULT_BUTTON_STROKE);
    graphics.roundRect(-spec.width / 2, -spec.height / 2, spec.width, spec.height, Math.min(12, spec.height / 4));
    graphics.fill();
    graphics.stroke();
    // TASK-009F：商品图标为可选前导元素；缺图集/按钮过窄时不显示，文字布局与旧实现完全一致。
    const iconFrame = spec.productItemId === undefined
      ? null
      : PixelArtLibrary.getCurrent()?.getProductIcon(spec.productItemId) ?? null;
    const iconLayout = iconFrame === null ? null : layoutProductIconButton(spec.width, spec.height);
    if (iconFrame !== null && iconLayout !== null && iconLayout.showIcon) {
      const iconNode = new Node("ButtonProductIcon");
      iconNode.layer = node.layer;
      iconNode.parent = node;
      iconNode.addComponent(UITransform).setContentSize(iconLayout.iconSize, iconLayout.iconSize);
      iconNode.setPosition(iconLayout.iconX, iconLayout.iconY, 0);
      const iconSprite = iconNode.addComponent(Sprite);
      iconSprite.sizeMode = Sprite.SizeMode.CUSTOM;
      iconSprite.type = Sprite.Type.SIMPLE;
      iconSprite.spriteFrame = iconFrame;
    }
    const hasIcon = iconFrame !== null && iconLayout !== null && iconLayout.showIcon;
    const fontSize = spec.fontSize ?? 22;
    const label = this.createLabel(
      node, "ButtonLabel", spec.text, fontSize, hasIcon ? iconLayout.labelX : 0, 0,
      disabled ? new Color(118, 138, 152, 255) : (spec.textColor ?? DEFAULT_TEXT),
      hasIcon ? iconLayout.labelWidth : spec.width - 8, spec.height - 4, Label.HorizontalAlign.CENTER,
    );
    label.verticalAlign = Label.VerticalAlign.CENTER;
    if (!disabled) {
      node.on(Node.EventType.TOUCH_END, (event: EventTouch) => {
        event.propagationStopped = true;
        if (!this.destroyed) spec.onClick();
      });
    }
    return node;
  }

  public addButton(spec: ModalButtonSpec): Node {
    return this.createButton(this.body, spec);
  }

  /**
   * TASK-009F：在弹窗内容区放一个 32×32 商品图标（如库存行、详情标题）。
   * 图集/映射缺失时返回 null，调用方保持原文字布局；不改变任何触摸/逻辑。
   */
  public addProductIcon(name: string, itemId: string, x: number, y: number, size: number = PRODUCT_ICON_SIZE): Node | null {
    const frame = PixelArtLibrary.getCurrent()?.getProductIcon(itemId) ?? null;
    if (frame === null || this.destroyed) return null;
    const node = new Node(name);
    node.layer = this.body.layer;
    node.parent = this.body;
    node.addComponent(UITransform).setContentSize(size, size);
    node.setPosition(x, y, 0);
    const sprite = node.addComponent(Sprite);
    sprite.sizeMode = Sprite.SizeMode.CUSTOM;
    sprite.type = Sprite.Type.SIMPLE;
    sprite.spriteFrame = frame;
    return node;
  }

  public addRect(name: string, x: number, y: number, width: number, height: number, fill: Color, stroke?: Color): Node {
    const node = new Node(name);
    node.layer = this.body.layer;
    node.parent = this.body;
    node.addComponent(UITransform).setContentSize(width, height);
    node.setPosition(x, y, 0);
    const graphics = node.addComponent(Graphics);
    graphics.fillColor = fill;
    graphics.roundRect(-width / 2, -height / 2, width, height, Math.min(10, height / 4));
    graphics.fill();
    if (stroke !== undefined) {
      graphics.lineWidth = 1.5;
      graphics.strokeColor = stroke;
      graphics.roundRect(-width / 2, -height / 2, width, height, Math.min(10, height / 4));
      graphics.stroke();
    }
    return node;
  }

  /**
   * 可触摸拖动滑条。拖动期间只更新控件自身轨道/滑块并回调草稿编辑；
   * 释放后由 onCommit 统一重建内容以显示最新数值，避免在 TOUCH_MOVE 中销毁触摸目标。
   */
  public addSlider(name: string, spec: ModalSliderSpec): Node {
    const node = new Node(name);
    node.layer = this.body.layer;
    node.parent = this.body;
    const transform = node.addComponent(UITransform);
    // 高度至少 56 设计像素，方便手机触摸；视觉轨道较细但命中区域覆盖整行。
    const hitHeight = Math.max(56, spec.height);
    transform.setContentSize(spec.width, hitHeight);
    node.setPosition(spec.x, spec.y, 0);
    const graphics = node.addComponent(Graphics);
    const half = spec.width / 2;
    const draw = (fraction: number): void => {
      const clamped = Math.max(0, Math.min(1, fraction));
      graphics.clear();
      graphics.fillColor = new Color(18, 35, 48, 255);
      graphics.roundRect(-half, -7, spec.width, 14, 7);
      graphics.fill();
      graphics.fillColor = spec.fill ?? new Color(90, 205, 190, 255);
      graphics.roundRect(-half, -7, Math.max(14, spec.width * clamped), 14, 7);
      graphics.fill();
      const thumb = 22;
      graphics.fillColor = spec.stroke ?? new Color(225, 248, 255, 255);
      graphics.circle(-half + spec.width * clamped, 0, thumb);
      graphics.fill();
    };
    draw(spec.value);
    if (spec.disabled === true) return node;
    const applyTouch = (event: EventTouch): void => {
      event.propagationStopped = true;
      const location = event.getUILocation();
      const local = transform.convertToNodeSpaceAR(new Vec3(location.x, location.y, 0));
      const fraction = Math.max(0, Math.min(1, (local.x + half) / spec.width));
      draw(fraction);
      spec.onInput(fraction);
    };
    node.on(Node.EventType.TOUCH_START, applyTouch);
    node.on(Node.EventType.TOUCH_MOVE, applyTouch);
    const finish = (event: EventTouch): void => {
      event.propagationStopped = true;
      applyTouch(event);
      if (!this.destroyed) spec.onCommit?.();
    };
    node.on(Node.EventType.TOUCH_END, finish);
    node.on(Node.EventType.TOUCH_CANCEL, finish);
    return node;
  }

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    if (this.root.isValid) this.root.destroy();
  }
}

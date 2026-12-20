import {
  Color,
  EventTouch,
  Graphics,
  Label,
  Node,
  UITransform,
  Vec3,
} from "cc";
import type { CameraViewport } from "../../application/world/WorldNavigation";

const OVERLAY_COLOR = new Color(0, 0, 0, 155);
const PANEL_FILL = new Color(12, 24, 36, 252);
const PANEL_STROKE = new Color(92, 154, 186, 255);
const DEFAULT_BUTTON_FILL = new Color(28, 66, 82, 255);
const DEFAULT_BUTTON_STROKE = new Color(130, 210, 240, 255);
const DEFAULT_TEXT = new Color(240, 244, 248, 255);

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
  ) {
    this.width = Math.min(Math.max(viewport.width - 24, 320), 1260);
    this.height = Math.min(Math.max(viewport.height - 16, 300), 704);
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
    overlay.fillColor = OVERLAY_COLOR;
    overlay.rect(-viewport.width / 2, -viewport.height / 2, viewport.width, viewport.height);
    overlay.fill();
    dimmer.on(Node.EventType.TOUCH_START, this.swallow, this);
    dimmer.on(Node.EventType.TOUCH_MOVE, this.swallow, this);
    dimmer.on(Node.EventType.TOUCH_END, this.swallow, this);
    dimmer.on(Node.EventType.TOUCH_CANCEL, this.swallow, this);

    const panel = new Node("ShopModalPanel");
    panel.layer = parent.layer;
    panel.parent = root;
    panel.addComponent(UITransform).setContentSize(this.width, this.height);
    const graphics = panel.addComponent(Graphics);
    graphics.lineWidth = 3;
    graphics.fillColor = PANEL_FILL;
    graphics.strokeColor = PANEL_STROKE;
    graphics.roundRect(-this.width / 2, -this.height / 2, this.width, this.height, 18);
    graphics.fill();
    graphics.stroke();
    this.panel = panel;
    this.titleLabel = this.createLabel(panel, "ModalTitle", title, 30, 0, this.height / 2 - 38, DEFAULT_TEXT, this.width - 220, 48);
    this.createButton(panel, {
      // 避开微信小游戏右上角系统胶囊（胶囊覆盖最右侧约150设计像素），
      // 保证统一关闭按钮在手机上始终可点；H5/桌面仍位于面板右上角。
      x: this.width / 2 - 190, y: this.height / 2 - 38, width: 120, height: 48,
      text: "关闭", onClick: onClose, fontSize: 22,
    });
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
    const fontSize = spec.fontSize ?? 22;
    const label = this.createLabel(
      node, "ButtonLabel", spec.text, fontSize, 0, 0,
      disabled ? new Color(118, 138, 152, 255) : (spec.textColor ?? DEFAULT_TEXT),
      spec.width - 8, spec.height - 4, Label.HorizontalAlign.CENTER,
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

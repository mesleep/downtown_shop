import { Color, Label, Node, Sprite, SpriteFrame, UITransform, Vec2 } from "cc";
import type { CameraViewport } from "../../application/world/WorldNavigation";
import { PixelArtLibrary } from "../art/PixelArtLibrary";
import { ModalController, type ModalLayoutOptions } from "../ui/ModalController";

/** 存档/开始界面的纯表现数据；不持有或修改任何业务状态。 */
export interface SaveMenuParagraph {
  readonly text: string;
  readonly size?: number;
  readonly tone?: "normal" | "muted" | "warn" | "good";
}

export interface SaveMenuButton {
  readonly id: string;
  readonly label: string;
  readonly primary?: boolean;
}

export interface SaveMenuState {
  readonly title: string;
  readonly paragraphs: readonly SaveMenuParagraph[];
  readonly buttons: readonly SaveMenuButton[];
  readonly showClose: boolean;
}

export type SaveMenuActionHandler = (actionId: string) => void;

const TEXT = new Color(255, 247, 226, 255);
const MUTED = new Color(214, 205, 186, 255);
const WARN = new Color(255, 180, 130, 255);
const GOOD = new Color(170, 236, 178, 255);
const ROW_FILL = new Color(78, 61, 46, 255);
const ROW_STROKE = new Color(232, 190, 122, 255);
const PRIMARY_FILL = new Color(66, 110, 83, 255);
const PRIMARY_STROKE = new Color(214, 238, 168, 255);
const BRAND_TEXT = new Color(255, 244, 213, 255);
const BRAND_OUTLINE = new Color(52, 35, 25, 255);

/** 估算自适应换行高度：中日韩全角约 1 个字号，ASCII 约 0.56 个字号（比真实测量偏保守，避免裁切）。 */
function estimateTextHeight(text: string, fontSize: number, width: number): number {
  const lineHeight = Math.round(fontSize * 1.36);
  let lines = 0;
  for (const rawLine of text.split("\n")) {
    let lineWidth = 0;
    for (const character of rawLine) {
      lineWidth += character.charCodeAt(0) > 0x2e7f ? fontSize : fontSize * 0.57;
    }
    lines += Math.max(1, Math.ceil(lineWidth / Math.max(80, width)));
  }
  return Math.max(30, lines * lineHeight + 8);
}

/**
 * TASK-012A 的开始菜单与游戏内存档菜单，TASK-009A/D 叠加像素标题页背景。
 * 仅渲染主机/存档层给出的已校验状态，所有动作经回调交给 GameBootstrap；
 * 标题页资源缺失或窄屏时自动回到全幅弹窗适配。
 */
export class SaveMenuView {
  private modal: ModalController | null = null;
  private state: SaveMenuState | null = null;
  private onAction: SaveMenuActionHandler | null = null;
  private modalVariant: "default" | "title" | null = null;
  private titleBackdrop: Node | null = null;
  private brandLabel: Label | null = null;
  private subtitleLabel: Label | null = null;

  public constructor(
    private readonly parent: Node,
    private readonly viewport: CameraViewport,
  ) {}

  public isOpen(): boolean {
    return this.modal !== null;
  }

  public show(state: SaveMenuState, onAction: SaveMenuActionHandler, onClose: () => void): void {
    this.state = state;
    this.onAction = onAction;
    const titleFrame = this.resolveTitleFrame(state);
    if (this.modal !== null && this.modalVariant !== (titleFrame !== null ? "title" : "default")) {
      this.modal.destroy();
      this.modal = null;
    }
    this.syncTitleBackdrop(titleFrame);
    if (this.modal === null) {
      let layout: ModalLayoutOptions | undefined;
      if (titleFrame !== null) {
        const width = Math.min(600, Math.max(340, this.viewport.width - 48));
        const height = Math.min(660, Math.max(360, this.viewport.height - 48));
        const leftMargin = Math.max(18, Math.min(28, Math.floor((this.viewport.width - width) / 2)));
        layout = {
          width,
          height,
          offsetX: -this.viewport.width / 2 + leftMargin + width / 2,
          overlayAlpha: 24,
        };
        this.modalVariant = "title";
      } else {
        this.modalVariant = "default";
      }
      this.modal = new ModalController(this.parent, this.viewport, state.title, () => {
        if (this.state?.showClose === true) onClose();
      }, undefined, layout);
      const closeButton = this.modal.panel.getChildByName("Button_关闭");
      if (closeButton !== null) closeButton.active = state.showClose;
      this.render();
      this.raiseToFront();
      return;
    }
    this.modal.setTitle(state.title);
    const closeButton = this.modal.panel.getChildByName("Button_关闭");
    if (closeButton !== null) closeButton.active = state.showClose;
    this.render();
    this.raiseToFront();
  }

  public update(state: SaveMenuState): void {
    this.state = state;
    if (this.modal === null) return;
    this.modal.setTitle(state.title);
    const closeButton = this.modal.panel.getChildByName("Button_关闭");
    if (closeButton !== null) closeButton.active = state.showClose;
    this.render();
    this.raiseToFront();
  }

  public hide(): void {
    this.modal?.destroy();
    this.modal = null;
    this.modalVariant = null;
    this.removeTitleBackdrop();
    this.state = null;
    this.onAction = null;
  }

  private resolveTitleFrame(state: SaveMenuState): SpriteFrame | null {
    if (!state.title.startsWith("小城有间店")) return null;
    if (this.viewport.width < 920 || this.viewport.height < 480) return null;
    return PixelArtLibrary.getCurrent()?.getUi("title_bg") ?? null;
  }

  /** 开始/标题状态（含确认覆盖新游戏）显示整屏像素街景；游戏内存档恢复原世界画面。 */
  private syncTitleBackdrop(frame: SpriteFrame | null): void {
    if (frame === null) {
      this.removeTitleBackdrop();
      return;
    }
    if (this.titleBackdrop === null) {
      const node = new Node("TitlePixelBackdrop");
      node.layer = this.parent.layer;
      node.parent = this.parent;
      node.addComponent(UITransform).setContentSize(this.viewport.width, this.viewport.height);
      node.setPosition(0, 0, 0);
      const sprite = node.addComponent(Sprite);
      sprite.sizeMode = Sprite.SizeMode.CUSTOM;
      sprite.type = Sprite.Type.SIMPLE;
      this.titleBackdrop = node;
    }
    const sprite = this.titleBackdrop.getComponent(Sprite);
    if (sprite !== null) sprite.spriteFrame = frame;
    this.titleBackdrop.getComponent(UITransform)?.setContentSize(this.viewport.width, this.viewport.height);
    this.titleBackdrop.active = true;
    // 标题页把品牌字放在右侧露出的街景上方（左侧由菜单面板占据）。
    const width = this.modal?.width ?? Math.min(600, Math.max(340, this.viewport.width - 48));
    const height = this.modal?.height ?? Math.min(660, Math.max(360, this.viewport.height - 48));
    const leftMargin = Math.max(18, Math.min(28, Math.floor((this.viewport.width - width) / 2)));
    const panelRight = -this.viewport.width / 2 + leftMargin + width;
    const rightCenter = (panelRight + this.viewport.width / 2) / 2;
    this.ensureBrand(rightCenter, Math.min(height / 2 - 96, this.viewport.height / 2 - 110));
    this.titleBackdrop.setSiblingIndex(this.parent.children.length - 1);
    if (this.modal !== null) this.modal.root.setSiblingIndex(this.parent.children.length - 1);
  }

  private ensureBrand(x: number, y: number): void {
    if (this.titleBackdrop === null) return;
    if (this.brandLabel === null) {
      const brandNode = new Node("TitleBrand");
      brandNode.layer = this.parent.layer;
      brandNode.parent = this.titleBackdrop;
      brandNode.addComponent(UITransform).setContentSize(460, 78);
      const brand = brandNode.addComponent(Label);
      brand.string = "小城有间店";
      brand.fontSize = 52;
      brand.lineHeight = 64;
      brand.color = BRAND_TEXT;
      brand.horizontalAlign = Label.HorizontalAlign.CENTER;
      brand.verticalAlign = Label.VerticalAlign.CENTER;
      brand.useSystemFont = true;
      brand.fontFamily = "Arial";
      brand.enableOutline = true;
      brand.outlineColor = BRAND_OUTLINE;
      brand.outlineWidth = 4;
      brand.enableShadow = true;
      brand.shadowColor = new Color(40, 25, 15, 180);
      brand.shadowOffset = new Vec2(3, -3);
      this.brandLabel = brand;

      const subNode = new Node("TitleSubtitle");
      subNode.layer = this.parent.layer;
      subNode.parent = this.titleBackdrop;
      subNode.addComponent(UITransform).setContentSize(440, 38);
      const sub = subNode.addComponent(Label);
      sub.string = "温暖的县城 · 慢慢经营的日子";
      sub.fontSize = 21;
      sub.lineHeight = 28;
      sub.color = BRAND_TEXT;
      sub.horizontalAlign = Label.HorizontalAlign.CENTER;
      sub.verticalAlign = Label.VerticalAlign.CENTER;
      sub.useSystemFont = true;
      sub.fontFamily = "Arial";
      sub.enableOutline = true;
      sub.outlineColor = BRAND_OUTLINE;
      sub.outlineWidth = 3;
      this.subtitleLabel = sub;
    }
    this.brandLabel.node.setPosition(x, y, 0);
    this.subtitleLabel?.node.setPosition(x, y - 52, 0);
  }

  private removeTitleBackdrop(): void {
    if (this.titleBackdrop !== null && this.titleBackdrop.isValid) this.titleBackdrop.destroy();
    this.titleBackdrop = null;
    this.brandLabel = null;
    this.subtitleLabel = null;
  }

  /**
   * 存档菜单与经营弹窗都是 Canvas 根下的全屏 Modal；本菜单在经营弹窗之后创建/刷新时
   * 必须保持在兄弟节点最后，才能盖住弹窗遮罩并接收触摸。只调整自己的 root，
   * 不销毁/隐藏/改写经营弹窗节点，关闭后原弹窗自然仍在最上层可见。
   */
  private raiseToFront(): void {
    const root = this.modal?.root;
    if (root !== undefined && root.isValid && root.parent === this.parent) {
      if (this.titleBackdrop !== null && this.titleBackdrop.isValid) {
        this.titleBackdrop.setSiblingIndex(this.parent.children.length - 1);
      }
      root.setSiblingIndex(this.parent.children.length - 1);
    }
  }

  private render(): void {
    const modal = this.modal;
    const state = this.state;
    if (modal === null || state === null) return;
    modal.clearBody();
    const w = modal.width;
    const h = modal.height;
    const usableWidth = w - (this.modalVariant === "title" ? 76 : 112);
    let y = h / 2 - 108;
    for (let i = 0; i < state.paragraphs.length; i += 1) {
      const p = state.paragraphs[i]!;
      const size = p.size ?? 21;
      const height = estimateTextHeight(p.text, size, usableWidth);
      const color = p.tone === "warn" ? WARN : p.tone === "good" ? GOOD : p.tone === "muted" ? MUTED : TEXT;
      modal.addLabel(`SaveMenuLine${i}`, p.text, size, 0, y - height / 2, usableWidth, height, color,
        1, true);
      y -= height + 13;
    }
    const buttons = state.buttons;
    if (buttons.length === 0) return;
    const gap = buttons.length >= 3 ? 10 : 16;
    const available = w - (this.modalVariant === "title" ? 64 : 120) - gap * (buttons.length - 1);
    const maxW = Math.min(250, Math.max(96, Math.floor(available / buttons.length)));
    const total = maxW * buttons.length + gap * (buttons.length - 1);
    const startX = -total / 2 + maxW / 2;
    const buttonY = -h / 2 + 70;
    buttons.forEach((button, index) => {
      modal.addButton({
        x: startX + index * (maxW + gap), y: buttonY, width: maxW, height: 52, text: button.label,
        fontSize: buttons.length >= 3 ? 17 : 19, fill: button.primary === true ? PRIMARY_FILL : ROW_FILL,
        stroke: button.primary === true ? PRIMARY_STROKE : ROW_STROKE, textColor: TEXT,
        onClick: () => { if (this.modal !== null) this.onAction?.(button.id); },
      });
    });
  }
}

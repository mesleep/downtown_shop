import { Color } from "cc";
import type { CameraViewport } from "../../application/world/WorldNavigation";
import { ModalController } from "../ui/ModalController";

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

const TEXT = new Color(235, 242, 248, 255);
const MUTED = new Color(166, 188, 204, 255);
const WARN = new Color(255, 180, 130, 255);
const GOOD = new Color(140, 235, 170, 255);
const ROW_FILL = new Color(22, 43, 58, 235);
const ROW_STROKE = new Color(65, 108, 131, 255);
const PRIMARY_FILL = new Color(36, 104, 86, 255);
const PRIMARY_STROKE = new Color(150, 235, 190, 255);

/**
 * TASK-012A 的开始菜单与游戏内存档菜单。仅渲染主机/存档层给出的已校验状态，
 * 所有动作（继续、新游戏、保存、确认覆盖等）经回调交给 GameBootstrap。
 */
export class SaveMenuView {
  private modal: ModalController | null = null;
  private state: SaveMenuState | null = null;
  private onAction: SaveMenuActionHandler | null = null;

  public constructor(
    private readonly parent: import("cc").Node,
    private readonly viewport: CameraViewport,
  ) {}

  public isOpen(): boolean {
    return this.modal !== null;
  }

  public show(state: SaveMenuState, onAction: SaveMenuActionHandler, onClose: () => void): void {
    this.state = state;
    this.onAction = onAction;
    if (this.modal === null) {
      this.modal = new ModalController(this.parent, this.viewport, state.title, () => {
        if (this.state?.showClose === true) onClose();
      });
      const closeButton = this.modal.panel.getChildByName("Button_关闭");
      if (closeButton !== null) closeButton.active = state.showClose;
      this.render();
      return;
    }
    this.modal.setTitle(state.title);
    const closeButton = this.modal.panel.getChildByName("Button_关闭");
    if (closeButton !== null) closeButton.active = state.showClose;
    this.render();
  }

  public update(state: SaveMenuState): void {
    this.state = state;
    if (this.modal === null) return;
    this.modal.setTitle(state.title);
    const closeButton = this.modal.panel.getChildByName("Button_关闭");
    if (closeButton !== null) closeButton.active = state.showClose;
    this.render();
  }

  public hide(): void {
    this.modal?.destroy();
    this.modal = null;
    this.state = null;
    this.onAction = null;
  }

  private render(): void {
    const modal = this.modal;
    const state = this.state;
    if (modal === null || state === null) return;
    modal.clearBody();
    const w = modal.width;
    const h = modal.height;
    let y = h / 2 - 108;
    for (let i = 0; i < state.paragraphs.length; i += 1) {
      const p = state.paragraphs[i]!;
      const size = p.size ?? 22;
      const longLine = p.text.length > 35 || p.text.includes("\n");
      const height = longLine ? Math.max(54, Math.ceil(p.text.length / 31) * Math.round(size * 1.35)) : Math.round(size * 1.5);
      const color = p.tone === "warn" ? WARN : p.tone === "good" ? GOOD : p.tone === "muted" ? MUTED : TEXT;
      modal.addLabel(`SaveMenuLine${i}`, p.text, size, 0, y - height / 2, w - 150, height, color,
        1, true);
      y -= height + 16;
    }
    const buttons = state.buttons;
    if (buttons.length === 0) return;
    const gap = 16;
    const maxW = Math.min(250, Math.floor((w - 120 - gap * (buttons.length - 1)) / buttons.length));
    const total = maxW * buttons.length + gap * (buttons.length - 1);
    const startX = -total / 2 + maxW / 2;
    const buttonY = -h / 2 + 78;
    buttons.forEach((button, index) => {
      modal.addButton({
        x: startX + index * (maxW + gap), y: buttonY, width: maxW, height: 52, text: button.label,
        fontSize: 19, fill: button.primary === true ? PRIMARY_FILL : ROW_FILL,
        stroke: button.primary === true ? PRIMARY_STROKE : ROW_STROKE, textColor: TEXT,
        onClick: () => { if (this.modal !== null) this.onAction?.(button.id); },
      });
    });
  }
}

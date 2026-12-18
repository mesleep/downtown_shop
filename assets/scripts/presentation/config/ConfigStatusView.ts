import {
  Color,
  Graphics,
  Label,
  Node,
  UITransform,
} from "cc";
import type { CameraViewport } from "../../application/world/WorldNavigation";

const PANEL_FILL = new Color(8, 16, 26, 248);
const TEXT_COLOR = new Color(235, 240, 245, 255);
const ERROR_COLOR = new Color(255, 190, 170, 255);
const BUTTON_FILL = new Color(24, 58, 72, 245);
const BUTTON_STROKE = new Color(140, 220, 255, 255);

/**
 * 配置加载期间的临时状态视图：加载完成前不启动游戏时钟；失败时显示可读错误并可安全重试。
 * 仅在当前场景有效，不进入业务状态。
 */
export class ConfigStatusView {
  private readonly root: Node;
  private readonly label: Label;
  private readonly panelWidth: number;
  private readonly panelHeight: number;
  private retryNode: Node | null = null;
  private onRetry: (() => void) | null = null;

  public constructor(parent: Node, viewport: CameraViewport, message: string, isError: boolean) {
    this.panelWidth = Math.min(viewport.width - 80, 980);
    this.panelHeight = isError ? 300 : 140;
    const root = new Node("ConfigStatusView");
    root.layer = parent.layer;
    root.parent = parent;
    root.addComponent(UITransform);
    root.setSiblingIndex(parent.children.length - 1);
    this.root = root;

    const background = root.addComponent(Graphics);
    background.fillColor = PANEL_FILL;
    background.roundRect(-this.panelWidth / 2, -this.panelHeight / 2, this.panelWidth, this.panelHeight, 18);
    background.fill();

    const labelNode = new Node("ConfigStatusLabel");
    labelNode.layer = parent.layer;
    labelNode.parent = root;
    const transform = labelNode.addComponent(UITransform);
    transform.setContentSize(this.panelWidth - 60, this.panelHeight - (isError ? 120 : 50));
    labelNode.setPosition(0, isError ? 24 : 0, 0);
    const label = labelNode.addComponent(Label);
    label.string = message;
    label.fontSize = isError ? 22 : 30;
    label.lineHeight = isError ? 30 : 38;
    label.color = isError ? ERROR_COLOR : TEXT_COLOR;
    label.horizontalAlign = Label.HorizontalAlign.CENTER;
    label.verticalAlign = Label.VerticalAlign.CENTER;
    label.useSystemFont = true;
    label.fontFamily = "Arial";
    label.enableWrapText = true;
    label.overflow = Label.Overflow.CLAMP;
    this.label = label;
  }

  public setMessage(message: string, isError: boolean): void {
    this.label.string = message;
    this.label.color = isError ? ERROR_COLOR : TEXT_COLOR;
  }

  public showRetry(onRetry: () => void): void {
    this.onRetry = onRetry;
    if (this.retryNode !== null) {
      return;
    }
    const button = new Node("RetryConfigButton");
    button.layer = this.root.layer;
    button.parent = this.root;
    const transform = button.addComponent(UITransform);
    transform.setContentSize(260, 58);
    button.setPosition(0, -this.panelHeight / 2 + 50, 0);
    const graphics = button.addComponent(Graphics);
    graphics.lineWidth = 3;
    graphics.fillColor = BUTTON_FILL;
    graphics.strokeColor = BUTTON_STROKE;
    graphics.roundRect(-130, -29, 260, 58, 14);
    graphics.fill();
    graphics.stroke();
    const labelNode = new Node("RetryLabel");
    labelNode.layer = this.root.layer;
    labelNode.parent = button;
    labelNode.addComponent(UITransform).setContentSize(240, 44);
    const label = labelNode.addComponent(Label);
    label.string = "重试加载配置";
    label.fontSize = 26;
    label.lineHeight = 32;
    label.color = TEXT_COLOR;
    label.horizontalAlign = Label.HorizontalAlign.CENTER;
    label.verticalAlign = Label.VerticalAlign.CENTER;
    label.useSystemFont = true;
    label.fontFamily = "Arial";
    label.overflow = Label.Overflow.CLAMP;
    button.on(Node.EventType.TOUCH_END, () => {
      this.onRetry?.();
    });
    this.retryNode = button;
  }

  public destroy(): void {
    if (this.root.isValid) {
      this.root.destroy();
    }
    this.retryNode = null;
    this.onRetry = null;
  }
}

import {
  Color,
  Component,
  Graphics,
  Label,
  Node,
  UITransform,
  _decorator,
} from "cc";
import type { JoystickInputState } from "../../application/world/PlayerInput";

const { ccclass } = _decorator;

const BUTTON_FILL = new Color(24, 58, 72, 220);
const BUTTON_STROKE = new Color(140, 220, 255, 255);
const BUTTON_TEXT = new Color(205, 245, 255, 255);

/**
 * 右下角触摸交互按钮：按下时只入队一次交互，与键盘 E 共用 PlayerInput。
 */
@ccclass("VirtualInteractButton")
export class VirtualInteractButton extends Component {
  private state: JoystickInputState | null = null;

  public bind(state: JoystickInputState): void {
    this.state = state;
    const transform = this.node.getComponent(UITransform) ?? this.node.addComponent(UITransform);
    transform.setContentSize(190, 76);
    const graphics = this.node.getComponent(Graphics) ?? this.node.addComponent(Graphics);
    graphics.lineWidth = 4;
    graphics.fillColor = BUTTON_FILL;
    graphics.strokeColor = BUTTON_STROKE;
    graphics.roundRect(-95, -38, 190, 76, 18);
    graphics.fill();
    graphics.stroke();

    const labelNode = new Node("InteractLabel");
    labelNode.layer = this.node.layer;
    labelNode.parent = this.node;
    const labelTransform = labelNode.addComponent(UITransform);
    labelTransform.setContentSize(170, 50);
    const label = labelNode.addComponent(Label);
    label.string = "交互 E";
    label.fontSize = 28;
    label.lineHeight = 34;
    label.color = BUTTON_TEXT;
    label.horizontalAlign = Label.HorizontalAlign.CENTER;
    label.verticalAlign = Label.VerticalAlign.CENTER;
    label.useSystemFont = true;
    label.fontFamily = "Arial";
    label.enableWrapText = false;
    label.overflow = Label.Overflow.CLAMP;
    labelNode.setPosition(0, 0, 0);

    this.node.on(Node.EventType.TOUCH_END, this.handleTouchEnd, this);
  }

  protected onDestroy(): void {
    this.node.off(Node.EventType.TOUCH_END, this.handleTouchEnd, this);
    this.state = null;
  }

  private handleTouchEnd(): void {
    this.state?.queueInteract();
  }
}

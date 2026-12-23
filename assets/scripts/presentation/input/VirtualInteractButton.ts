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
import {
  buildInteractButtonLayers,
  INTERACT_LABEL_FONT_SIZE,
  INTERACT_LABEL_HEIGHT,
  INTERACT_LABEL_LINE_HEIGHT,
  INTERACT_LABEL_TEXT,
  INTERACT_LABEL_WIDTH,
  INTERACT_TOUCH_HEIGHT,
  INTERACT_TOUCH_WIDTH,
  PIXEL_CONTROL_COLORS,
} from "./PixelControlArt";
import { paintPixelControlLayers } from "./PixelControlPainter";

const { ccclass } = _decorator;

/**
 * 右下角触摸交互按钮：按下时只入队一次交互，与键盘 E 共用 PlayerInput。
 *
 * TASK-009F：外观改为暖木/金边像素键帽 + 深墨切角描边；“交互 E”为奶油色并加深墨外描边。
 * 触摸区域（190×76）、TOUCH_END 入队语义、Label 尺寸与公开 API bind(state) 保持不变。
 */
@ccclass("VirtualInteractButton")
export class VirtualInteractButton extends Component {
  private state: JoystickInputState | null = null;

  public bind(state: JoystickInputState): void {
    this.state = state;
    const transform = this.node.getComponent(UITransform) ?? this.node.addComponent(UITransform);
    transform.setContentSize(INTERACT_TOUCH_WIDTH, INTERACT_TOUCH_HEIGHT);
    const graphics = this.node.getComponent(Graphics) ?? this.node.addComponent(Graphics);
    paintPixelControlLayers(graphics, buildInteractButtonLayers());

    const labelNode = new Node("InteractLabel");
    labelNode.layer = this.node.layer;
    labelNode.parent = this.node;
    const labelTransform = labelNode.addComponent(UITransform);
    labelTransform.setContentSize(INTERACT_LABEL_WIDTH, INTERACT_LABEL_HEIGHT);
    const label = labelNode.addComponent(Label);
    label.string = INTERACT_LABEL_TEXT;
    label.fontSize = INTERACT_LABEL_FONT_SIZE;
    label.lineHeight = INTERACT_LABEL_LINE_HEIGHT;
    label.color = new Color(...PIXEL_CONTROL_COLORS.cream);
    label.enableOutline = true;
    label.outlineColor = new Color(...PIXEL_CONTROL_COLORS.ink);
    label.outlineWidth = 2;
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

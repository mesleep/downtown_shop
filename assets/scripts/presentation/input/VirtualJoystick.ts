import {
  Component,
  EventTouch,
  Graphics,
  Node,
  UITransform,
  _decorator,
} from "cc";
import type { JoystickInputState } from "../../application/world/PlayerInput";
import {
  buildJoystickBaseLayers,
  buildJoystickKnobLayers,
  JOYSTICK_KNOB_SIZE,
  JOYSTICK_RADIUS,
  JOYSTICK_TOUCH_SIZE,
  joystickVectorFromTouch,
} from "./PixelControlArt";
import { paintPixelControlLayers } from "./PixelControlPainter";

const { ccclass } = _decorator;

/**
 * 左下角触摸摇杆：仅把触摸向量写入统一 JoystickInputState。
 * 触摸结束/取消/清理时归零，和角色移动逻辑完全分离。
 *
 * TASK-009F：外观改为暖木底 + 深墨切角描边 + 金环 + 金色像素旋钮（见 PixelControlArt）；
 * 触摸区域（190×190）、半径 68、旋钮行程、事件绑定与公开 API 均保持不变。
 */
@ccclass("VirtualJoystick")
export class VirtualJoystick extends Component {
  private state: JoystickInputState | null = null;
  private knob: Node | null = null;
  private touchStart: { x: number; y: number } | null = null;
  private readonly radius = JOYSTICK_RADIUS;

  public bind(state: JoystickInputState): void {
    this.state = state;
    const transform = this.node.getComponent(UITransform) ?? this.node.addComponent(UITransform);
    transform.setContentSize(JOYSTICK_TOUCH_SIZE, JOYSTICK_TOUCH_SIZE);
    const graphics = this.node.getComponent(Graphics) ?? this.node.addComponent(Graphics);
    paintPixelControlLayers(graphics, buildJoystickBaseLayers());

    const knobNode = new Node("Knob");
    knobNode.layer = this.node.layer;
    knobNode.parent = this.node;
    const knobTransform = knobNode.addComponent(UITransform);
    knobTransform.setContentSize(JOYSTICK_KNOB_SIZE, JOYSTICK_KNOB_SIZE);
    const knobGraphics = knobNode.addComponent(Graphics);
    paintPixelControlLayers(knobGraphics, buildJoystickKnobLayers());
    this.knob = knobNode;

    this.node.on(Node.EventType.TOUCH_START, this.handleTouchStart, this);
    this.node.on(Node.EventType.TOUCH_MOVE, this.handleTouchMove, this);
    this.node.on(Node.EventType.TOUCH_END, this.handleTouchEnd, this);
    this.node.on(Node.EventType.TOUCH_CANCEL, this.handleTouchEnd, this);
  }

  public reset(): void {
    this.touchStart = null;
    this.state?.setVector(0, 0);
    if (this.knob !== null && this.knob.isValid) {
      this.knob.setPosition(0, 0, 0);
    }
  }

  protected onDestroy(): void {
    this.node.off(Node.EventType.TOUCH_START, this.handleTouchStart, this);
    this.node.off(Node.EventType.TOUCH_MOVE, this.handleTouchMove, this);
    this.node.off(Node.EventType.TOUCH_END, this.handleTouchEnd, this);
    this.node.off(Node.EventType.TOUCH_CANCEL, this.handleTouchEnd, this);
    // 场景卸载时子节点可能已被销毁，不再操作已失效的旋钮节点。
    this.state?.setVector(0, 0);
    this.touchStart = null;
    this.knob = null;
    this.state = null;
  }

  private handleTouchStart(event: EventTouch): void {
    const location = event.getUILocation();
    this.touchStart = { x: location.x, y: location.y };
    this.applyTouchVector(location.x, location.y);
  }

  private handleTouchMove(event: EventTouch): void {
    const location = event.getUILocation();
    this.applyTouchVector(location.x, location.y);
  }

  private handleTouchEnd(): void {
    this.reset();
  }

  private applyTouchVector(x: number, y: number): void {
    if (this.touchStart === null || this.state === null) {
      return;
    }
    const vector = joystickVectorFromTouch(this.touchStart.x, this.touchStart.y, x, y, this.radius);
    this.state.setVector(vector.x, vector.y);
    if (this.knob !== null && this.knob.isValid) {
      this.knob.setPosition(vector.x * this.radius, vector.y * this.radius, 0);
    }
  }
}

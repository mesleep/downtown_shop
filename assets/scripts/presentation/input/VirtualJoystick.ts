import {
  Color,
  Component,
  EventTouch,
  Graphics,
  Node,
  UITransform,
  _decorator,
} from "cc";
import type { JoystickInputState } from "../../application/world/PlayerInput";

const { ccclass } = _decorator;

const RING_FILL = new Color(18, 28, 40, 170);
const RING_STROKE = new Color(140, 220, 255, 230);
const KNOB_FILL = new Color(140, 220, 255, 245);

/**
 * 左下角触摸摇杆：仅把触摸向量写入统一 JoystickInputState。
 * 触摸结束/取消/清理时归零，和角色移动逻辑完全分离。
 */
@ccclass("VirtualJoystick")
export class VirtualJoystick extends Component {
  private state: JoystickInputState | null = null;
  private knob: Node | null = null;
  private touchStart: { x: number; y: number } | null = null;
  private readonly radius = 68;

  public bind(state: JoystickInputState): void {
    this.state = state;
    const transform = this.node.getComponent(UITransform) ?? this.node.addComponent(UITransform);
    transform.setContentSize(190, 190);
    const graphics = this.node.getComponent(Graphics) ?? this.node.addComponent(Graphics);
    graphics.lineWidth = 4;
    graphics.fillColor = RING_FILL;
    graphics.strokeColor = RING_STROKE;
    graphics.circle(0, 0, 78);
    graphics.fill();
    graphics.stroke();

    const knobNode = new Node("Knob");
    knobNode.layer = this.node.layer;
    knobNode.parent = this.node;
    const knobTransform = knobNode.addComponent(UITransform);
    knobTransform.setContentSize(56, 56);
    const knobGraphics = knobNode.addComponent(Graphics);
    knobGraphics.fillColor = KNOB_FILL;
    knobGraphics.circle(0, 0, 28);
    knobGraphics.fill();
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
    let dx = (x - this.touchStart.x) / this.radius;
    let dy = (y - this.touchStart.y) / this.radius;
    const magnitude = Math.hypot(dx, dy);
    if (magnitude > 1) {
      dx /= magnitude;
      dy /= magnitude;
    }
    this.state.setVector(dx, dy);
    if (this.knob !== null && this.knob.isValid) {
      this.knob.setPosition(dx * this.radius, dy * this.radius, 0);
    }
  }
}

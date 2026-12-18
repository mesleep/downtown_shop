import { Color, Graphics, Label, Node, UITransform } from "cc";
import type { EmployeeTask } from "../../domain/employee/Employee";

const NEXT_TASKS: readonly EmployeeTask[] = ["cashier", "restock", "consultation", "idle"];
const TASK_TEXT: Readonly<Record<EmployeeTask, string>> = { cashier: "收银", restock: "补货", idle: "待命", consultation: "咨询" };
/**
 * TASK-008 极简员工任务选择入口：只转发玩家选择并显示在岗/任务，不直接执行收银或补货。
 * 触摸在 收银 → 补货 → 待命 间切换；正式入口随 HUD 存在，详细状态仍归debug。
 */
export class EmployeeControlView {
  private readonly root: Node;
  private readonly label: Label;
  private destroyed = false;
  public constructor(parent: Node, width: number, height: number, private readonly onCycle: () => EmployeeTask) {
    this.root = new Node("EmployeeControl"); this.root.layer = parent.layer; this.root.parent = parent;
    this.root.addComponent(UITransform).setContentSize(210, 44);
    // 在微信小屏也避开右侧系统胶囊；与顾客调试按钮错开而不遮挡地图中心。
    this.root.setPosition(width / 2 - 250, height / 2 - 164, 0);
    const g = this.root.addComponent(Graphics);
    g.fillColor = new Color(30, 54, 70, 242); g.strokeColor = new Color(140, 205, 225, 255); g.lineWidth = 2;
    g.roundRect(-105, -22, 210, 44, 12); g.fill(); g.stroke();
    const textNode = new Node("EmployeeControlLabel"); textNode.layer = parent.layer; textNode.parent = this.root;
    textNode.addComponent(UITransform).setContentSize(200, 34);
    this.label = textNode.addComponent(Label); this.label.fontSize = 17; this.label.lineHeight = 22;
    this.label.color = new Color(225, 242, 248, 255); this.label.horizontalAlign = Label.HorizontalAlign.CENTER;
    this.label.verticalAlign = Label.VerticalAlign.CENTER; this.label.useSystemFont = true; this.label.fontFamily = "Arial";
    this.label.overflow = Label.Overflow.NONE; this.label.string = "店员：收银";
    this.root.on(Node.EventType.TOUCH_END, () => { if (this.destroyed) return; this.onCycle(); this.refresh(); });
  }
  public refresh(display?: { readonly task: EmployeeTask; readonly onDuty: boolean; readonly stationedAtCheckout: boolean }): void {
    if (this.destroyed) return;
    if (display !== undefined) {
      this.label.string = `店员：${TASK_TEXT[display.task]}${display.onDuty ? (display.stationedAtCheckout ? " · 收银台" : " · 在岗") : " · 下班"}`;
      this.label.color = display.onDuty ? new Color(225, 242, 248, 255) : new Color(155, 170, 180, 255);
    }
  }
  public static nextTask(task: EmployeeTask): EmployeeTask {
    const index = NEXT_TASKS.indexOf(task);
    return NEXT_TASKS[(index + 1) % NEXT_TASKS.length]!;
  }
  public destroy(): void { if (this.destroyed) return; this.destroyed = true; if (this.root.isValid) this.root.destroy(); }
}

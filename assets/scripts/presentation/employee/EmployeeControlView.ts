import { Color, Graphics, Label, Node, UITransform } from "cc";
import type { EmployeeTask } from "../../domain/employee/Employee";

const NEXT_TASKS: readonly EmployeeTask[] = ["cashier", "restock", "consultation", "idle"];
const TASK_TEXT: Readonly<Record<EmployeeTask, string>> = { cashier: "收银", restock: "补货", idle: "待命", consultation: "咨询", cook:"制作" };
/**
 * TASK-008 极简员工任务选择入口：只转发玩家选择并显示在岗/任务，不直接执行收银或补货。
 * 点击展开，再选择岗位；正式入口随 HUD 存在，详细状态仍归debug。
 */
export class EmployeeControlView {
  private readonly root: Node;
  private readonly label: Label;
  private readonly choices: Node[] = [];
  private destroyed = false;
  private soloEmpty = false;
  public constructor(parent: Node, width: number, height: number, private readonly select: (task: EmployeeTask) => EmployeeTask, private readonly openRecruitment?:()=>void) {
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
    this.label.overflow = Label.Overflow.SHRINK; this.label.string = "店员：收银";
    const close = () => this.choices.forEach(n => { n.active = false; });
    NEXT_TASKS.forEach((task, index) => {
      const button = new Node("Assign-" + task);
      button.layer = parent.layer; button.parent = this.root;
      button.addComponent(UITransform).setContentSize(210, 46);
      button.setPosition(0, -50 * (index + 1));
      const bg = button.addComponent(Graphics);
      bg.fillColor = new Color(30, 54, 70, 255);
      bg.roundRect(-105, -23, 210, 46, 8); bg.fill();
      const caption = new Node("TaskCaption"); caption.layer = parent.layer; caption.parent = button;
      const label = caption.addComponent(Label); label.fontSize = 19; label.lineHeight = 26;
      label.string = "安排" + TASK_TEXT[task];
      button.on(Node.EventType.TOUCH_END, (event: { propagationStopped: boolean }) => {
        event.propagationStopped = true; close();
        if (!this.destroyed) this.select(task);
      });
      button.active = false; this.choices.push(button);
    });
    this.root.on(Node.EventType.TOUCH_END, (event:{propagationStopped:boolean}) => {
      if(this.soloEmpty){event.propagationStopped=true;this.openRecruitment?.();return;}
      const open = !this.choices[0]?.active;
      this.choices.forEach(n => { n.active = open; });
    });
  }
  public refresh(display?: { readonly task: EmployeeTask; readonly onDuty: boolean; readonly stationedAtCheckout: boolean; trust?:number; leave?:number; work?: {readonly statusLabel:string} }, visible = true): void {
    if (this.destroyed) return;
    this.root.active = visible;
    if (!visible) this.choices.forEach(n => { n.active = false; });
    if (display !== undefined) {
      this.soloEmpty=false;
      this.label.string = display.leave ? `请假中 · 余${display.leave}分 · 信任${display.trust} ▾` : `店员：${TASK_TEXT[display.task]}${display.onDuty ? (display.work ? " · "+display.work.statusLabel : display.stationedAtCheckout ? " · 收银台" : " · 在岗") : " · 下班"}${display.trust ? " · 信任"+display.trust : ""} ▾`;
      this.label.color = display.onDuty ? new Color(225, 242, 248, 255) : new Color(155, 170, 180, 255);
    }
  }
  public refreshScheduled(label:string,visible:boolean):void{
    if(this.destroyed)return;this.soloEmpty=true;this.root.active=visible;
    this.choices.forEach(n=>{n.active=false;});this.label.string=label;this.label.color=new Color(225,242,248,255);
  }
  public refreshSoloEmpty(visible:boolean):void{
    if(this.destroyed)return;this.soloEmpty=true;this.root.active=visible;
    this.choices.forEach(n=>{n.active=false;});this.label.string="当前0员工 · 招聘";this.label.color=new Color(225,242,248,255);
  }
  public static nextTask(task: EmployeeTask): EmployeeTask {
    const index = NEXT_TASKS.indexOf(task);
    return NEXT_TASKS[(index + 1) % NEXT_TASKS.length]!;
  }
  public destroy(): void { if (this.destroyed) return; this.destroyed = true; if (this.root.isValid) this.root.destroy(); }
}

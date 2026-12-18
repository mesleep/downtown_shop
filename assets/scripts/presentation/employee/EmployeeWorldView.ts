import { Color, Graphics, Label, Node, UITransform } from "cc";
import type { EmployeeTask } from "../../domain/employee/Employee";

const TASK_LABEL: Readonly<Record<EmployeeTask, string>> = { idle: "待命", cashier: "收银", restock: "补货", consultation: "咨询" };
/** TASK-008 员工留店灰盒表现：只读在岗/任务状态，占位显示在收银台后侧；不参与路径或交易。 */
export class EmployeeWorldView {
  private readonly node: Node; private readonly marker: Label; private destroyed = false;
  public constructor(parent: Node) {
    this.node = new Node("Employee_placeholder"); this.node.layer = parent.layer; this.node.parent = parent;
    this.node.addComponent(UITransform); this.node.setPosition(755, 210, 0);
    const body = this.node.addComponent(Graphics); body.fillColor = new Color(235, 170, 95, 255); body.strokeColor = new Color(70, 45, 25, 255); body.lineWidth = 2;
    body.circle(0, 0, 16); body.fill(); body.stroke();
    const markerNode = new Node("Marker"); markerNode.layer = parent.layer; markerNode.parent = this.node;
    markerNode.addComponent(UITransform).setContentSize(120, 24); markerNode.setPosition(0, -32, 0);
    this.marker = markerNode.addComponent(Label); this.marker.fontSize = 15; this.marker.lineHeight = 20; this.marker.useSystemFont = true; this.marker.fontFamily = "Arial";
    this.marker.horizontalAlign = Label.HorizontalAlign.CENTER; this.marker.verticalAlign = Label.VerticalAlign.CENTER;
    this.marker.overflow = Label.Overflow.SHRINK; this.marker.color = new Color(255, 225, 180, 255); this.marker.string = "店员";
  }
  public sync(display: { readonly task: EmployeeTask; readonly onDuty: boolean; readonly stationedAtCheckout: boolean }): void {
    if (this.destroyed) return;
    this.node.active = display.onDuty;
    this.marker.string = `店员·${TASK_LABEL[display.task]}${display.stationedAtCheckout ? "·在台" : ""}`;
  }
  public destroy(): void { if (this.destroyed) return; this.destroyed = true; if (this.node.isValid) this.node.destroy(); }
}

import { Color, Graphics, Label, Node, UITransform } from "cc";
import type { CustomerStoreSimulation, StoreCustomerStatus } from "../../domain/customer/CustomerStoreSimulation";

const NODE_COLOR = new Color(110, 205, 235, 255);
const BODY_COLORS: Readonly<Record<string, Color>> = {
  customer_student: new Color(105, 195, 235, 255),
  customer_resident: new Color(245, 170, 105, 255),
  customer_office_worker: new Color(165, 150, 235, 255),
  customer_frugal_resident: new Color(135, 210, 155, 255),
};
const STATUS_LABEL: Readonly<Record<StoreCustomerStatus, string>> = {
  walking_to_browse: "逛", browsing: "逛", walking_to_shelf: "选购", selecting: "选购",
  waiting_for_queue: "候账", walking_to_queue: "排队", queued: "排队", leaving: "离店",
};
const STATUS_COLOR: Readonly<Record<StoreCustomerStatus, Color>> = {
  walking_to_browse: new Color(145, 215, 240, 255), browsing: new Color(145, 215, 240, 255),
  walking_to_shelf: new Color(255, 220, 135, 255), selecting: new Color(255, 220, 135, 255),
  waiting_for_queue: new Color(240, 170, 110, 255), walking_to_queue: new Color(165, 235, 185, 255),
  queued: new Color(165, 235, 185, 255), leaving: new Color(195, 170, 185, 255),
};

/** TASK-007B 灰盒顾客表现：只读取逻辑模拟的位置/状态，不推进时间、不消费随机数、不决定交易。 */
export class CustomerWorldView {
  private readonly nodes = new Map<string, Node>();
  private destroyed = false;
  public constructor(private readonly parent: Node, private readonly simulation: CustomerStoreSimulation) {}

  public sync(): void {
    if (this.destroyed) return;
    const seen = new Set<string>();
    for (const customer of this.simulation.getActiveCustomers()) {
      const position = this.simulation.getCustomerLocation(customer.id);
      if (position === null) continue;
      seen.add(customer.id);
      let node = this.nodes.get(customer.id);
      if (node === undefined) {
        node = new Node(`Customer_${customer.id}`); node.layer = this.parent.layer; node.parent = this.parent;
        node.addComponent(UITransform);
        const body = node.addComponent(Graphics);
        body.fillColor = BODY_COLORS[customer.archetypeId] ?? NODE_COLOR;
        body.circle(0, 0, 15); body.fill();
        const markerNode = new Node("Marker"); markerNode.layer = this.parent.layer; markerNode.parent = node;
        markerNode.addComponent(UITransform).setContentSize(80, 24); markerNode.setPosition(0, -31, 0);
        const label = markerNode.addComponent(Label);
        label.fontSize = 16; label.lineHeight = 20; label.useSystemFont = true; label.fontFamily = "Arial";
        label.horizontalAlign = Label.HorizontalAlign.CENTER; label.verticalAlign = Label.VerticalAlign.CENTER;
        label.overflow = Label.Overflow.NONE;
        this.nodes.set(customer.id, node);
      }
      node.setPosition(position.x, position.y, 0);
      const marker = node.getChildByName("Marker")?.getComponent(Label) ?? null;
      if (marker !== null) { marker.string = STATUS_LABEL[customer.status]; marker.color = STATUS_COLOR[customer.status]; }
    }
    for (const [id, node] of [...this.nodes]) {
      if (seen.has(id)) continue;
      if (node.isValid) node.destroy();
      this.nodes.delete(id);
    }
  }

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    for (const node of this.nodes.values()) if (node.isValid) node.destroy();
    this.nodes.clear();
  }
}

import { Color, Graphics, Label, Node, Sprite, UITransform } from "cc";
import type { CustomerStoreSimulation, StoreCustomerStatus } from "../../domain/customer/CustomerStoreSimulation";
import {
  PIXEL_ART_CELL_HEIGHT,
  PIXEL_ART_CELL_WIDTH,
  type PixelArtLibrary,
} from "../art/PixelArtLibrary";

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
  walking_to_browse: new Color(205, 232, 255, 255), browsing: new Color(205, 232, 255, 255),
  walking_to_shelf: new Color(255, 226, 155, 255), selecting: new Color(255, 226, 155, 255),
  waiting_for_queue: new Color(255, 186, 128, 255), walking_to_queue: new Color(185, 238, 190, 255),
  queued: new Color(185, 238, 190, 255), leaving: new Color(224, 206, 212, 255),
};
const LABEL_OUTLINE = new Color(44, 34, 28, 255);

/** 像素顾客表现：只读取逻辑模拟的位置/状态，不推进时间、不消费随机、不决定交易。 */
export class CustomerWorldView {
  private readonly nodes = new Map<string, Node>();
  private readonly lastPositions = new Map<string, { x: number; y: number; column: number; row: 0 | 1 }>();
  private destroyed = false;
  public constructor(
    private readonly parent: Node,
    private readonly simulation: CustomerStoreSimulation,
    private readonly art: PixelArtLibrary | null = null,
  ) {}

  public sync(): void {
    if (this.destroyed) return;
    const seen = new Set<string>();
    for (const customer of this.simulation.getActiveCustomers()) {
      const position = this.simulation.getCustomerLocation(customer.id);
      if (position === null) continue;
      seen.add(customer.id);
      let node = this.nodes.get(customer.id);
      const hasSheet = this.art?.getCharacterSheet(customer.archetypeId) !== null && this.art !== null;
      if (node === undefined) {
        node = new Node(`Customer_${customer.id}`); node.layer = this.parent.layer; node.parent = this.parent;
        node.addComponent(UITransform);
        if (this.art !== null && hasSheet) {
          const spriteNode = new Node("BodySprite"); spriteNode.layer = this.parent.layer; spriteNode.parent = node;
          spriteNode.addComponent(UITransform).setContentSize(PIXEL_ART_CELL_WIDTH, PIXEL_ART_CELL_HEIGHT);
          spriteNode.setPosition(0, PIXEL_ART_CELL_HEIGHT / 2 - 4, 0);
          const sprite = spriteNode.addComponent(Sprite);
          sprite.sizeMode = Sprite.SizeMode.CUSTOM;
          sprite.type = Sprite.Type.SIMPLE;
          sprite.spriteFrame = this.art.getCharacterCell(customer.archetypeId, 0, 0);
        } else {
          const body = node.addComponent(Graphics);
          body.fillColor = BODY_COLORS[customer.archetypeId] ?? NODE_COLOR;
          body.circle(0, 0, 15); body.fill();
        }
        const markerNode = new Node("Marker"); markerNode.layer = this.parent.layer; markerNode.parent = node;
        markerNode.addComponent(UITransform).setContentSize(80, 24); markerNode.setPosition(0, -24, 0);
        const label = markerNode.addComponent(Label);
        label.fontSize = 16; label.lineHeight = 20; label.useSystemFont = true; label.fontFamily = "Arial";
        label.horizontalAlign = Label.HorizontalAlign.CENTER; label.verticalAlign = Label.VerticalAlign.CENTER;
        label.overflow = Label.Overflow.NONE;
        label.enableOutline = true; label.outlineColor = LABEL_OUTLINE; label.outlineWidth = 2;
        this.nodes.set(customer.id, node);
        this.lastPositions.set(customer.id, { x: position.x, y: position.y, column: 0, row: 0 });
      }
      const previous = this.lastPositions.get(customer.id) ?? { x: position.x, y: position.y, column: 0, row: 0 };
      const dx = position.x - previous.x;
      const dy = position.y - previous.y;
      const moved = Math.abs(dx) + Math.abs(dy) > 0.08;
      const column = moved ? directionColumn(dx, dy) : previous.column;
      const row: 0 | 1 = moved ? 1 : 0;
      node.setPosition(position.x, position.y, 0);
      this.lastPositions.set(customer.id, { x: position.x, y: position.y, column, row });
      if (this.art !== null && hasSheet) {
        const sprite = node.getChildByName("BodySprite")?.getComponent(Sprite) ?? null;
        if (sprite !== null && (previous.column !== column || previous.row !== row || moved)) {
          const frame = this.art.getCharacterCell(customer.archetypeId, column, row);
          if (frame !== null) sprite.spriteFrame = frame;
        }
      }
      const marker = node.getChildByName("Marker")?.getComponent(Label) ?? null;
      if (marker !== null) { marker.string = STATUS_LABEL[customer.status]; marker.color = STATUS_COLOR[customer.status]; }
    }
    this.nodes.forEach((node, id) => {
      if (seen.has(id)) return;
      if (node.isValid) node.destroy();
      this.nodes.delete(id);
      this.lastPositions.delete(id);
    });
  }

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.nodes.forEach((node) => { if (node.isValid) node.destroy(); });
    this.nodes.clear();
    this.lastPositions.clear();
  }
}

/** 屏幕坐标(世界y向上)下的八方向列：0 down,1 down_left,2 left,3 up_left,4 up,5 up_right,6 right,7 down_right。 */
function directionColumn(dx: number, dy: number): number {
  if (Math.abs(dx) < 0.05 && Math.abs(dy) < 0.05) return 0;
  const angle = Math.atan2(dy, dx) * 180 / Math.PI;
  return ((Math.round((-angle - 90) / 45) % 8) + 8) % 8;
}

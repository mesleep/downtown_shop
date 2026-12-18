import { Color, Graphics, Label, Node, UITransform } from "cc";
import type { CustomerSimulation } from "../../domain/customer/CustomerSimulation";
import type { CustomerStoreSimulation } from "../../domain/customer/CustomerStoreSimulation";

const STATUS_TEXT: Readonly<Record<string, string>> = {
  entering: "刚进店", browsing: "浏览中", ready_to_order: "准备购买", leaving: "离店中",
  walking_to_browse: "走向货架区", walking_to_shelf: "前往选购", selecting: "到架确认",
  waiting_for_queue: "候补等待", walking_to_queue: "前往收银", queued: "排队中",
};
const REASON_TEXT: Readonly<Record<string, string>> = {
  out_of_stock: "商品缺货", price_too_high: "价格过高", budget_insufficient: "预算不足",
  no_matching_items: "无匹配商品", patience_exhausted: "等待过久",
  queue_timeout: "排队超时",
};

/** 只读顾客调试面板：默认折叠为一个按钮，不写顾客/经济/会话状态。 */
export class CustomerDebugView {
  private readonly root: Node;
  private readonly toggle: Node;
  private readonly panel: Node;
  private readonly canvas: Graphics;
  private readonly toggleLabel: Label;
  private readonly title: Label;
  private readonly body: Label;
  private expanded = false;
  private destroyed = false;
  private readonly x: number;
  private readonly y: number;
  private readonly width = 480;
  private readonly height = 390;
  private readonly panelX: number;

  public constructor(parent: Node, width: number, height: number) {
    this.x = width / 2 - 118;
    this.y = height / 2 - 112;
    this.panelX = -width / 2 + this.width / 2 + 18;
    this.root = this.makeNode(parent, "CustomerDebugOverlay", width, height);
    this.panel = this.makeNode(this.root, "CustomerDebugPanel", this.width, this.height);
    this.panel.setPosition(this.panelX, this.y - 38, 0);
    this.canvas = this.panel.addComponent(Graphics);
    this.title = this.label(this.panel, "CustomerDebugTitle", "杂货店 · 顾客模拟", 23, 0, this.height / 2 - 30, this.width - 30, 34, new Color(255, 222, 150));
    this.body = this.label(this.panel, "CustomerDebugBody", "", 18, 0, -14, this.width - 34, this.height - 80, new Color(232, 242, 248));
    this.body.horizontalAlign = Label.HorizontalAlign.LEFT;
    this.body.verticalAlign = Label.VerticalAlign.TOP;
    this.body.enableWrapText = true;
    this.toggle = this.makeNode(this.root, "CustomerDebugToggle", 164, 44);
    this.toggle.setPosition(this.x, this.y, 0);
    this.drawButton(this.toggle.addComponent(Graphics));
    this.toggleLabel = this.label(this.toggle, "CustomerDebugToggleLabel", "顾客调试 (C)", 18, 0, 0, 156, 34, new Color(140, 220, 255));
    this.toggle.on(Node.EventType.TOUCH_END, () => {
      this.expanded = !this.expanded;
      this.panel.active = this.expanded;
    });
    this.panel.active = false;
  }

  public toggle(): void {
    if (this.destroyed) return;
    this.expanded = !this.expanded;
    this.panel.active = this.expanded;
  }

  /** 每帧只读刷新；这里的文本不是正式 HUD 常驻经营数值。 */
  public refresh(simulation: CustomerSimulation | CustomerStoreSimulation): void {
    if (this.destroyed || !this.expanded) return;
    const active = simulation.getActiveCustomers();
    const counts: Record<string, number> = {};
    for (const c of active) counts[c.status] = (counts[c.status] ?? 0) + 1;
    const lines: string[] = [
      `运行中  当前顾客 ${active.length}/${simulation.getRegistry().config.spawnRules.maxActiveCustomers}`,
      `浏览 ${counts.browsing ?? 0} · 选购/候补 ${(counts.walking_to_shelf ?? 0) + (counts.selecting ?? 0) + (counts.waiting_for_queue ?? 0)} · 排队 ${(counts.walking_to_queue ?? 0) + (counts.queued ?? 0)} · 离店 ${counts.leaving ?? 0}`,
      "",
    ];
    for (const c of active.slice(0, 6)) {
      const archetype = simulation.getRegistry().getArchetype(c.archetypeId);
      const id = c.id.replace("customer_", "顾客 ");
      const plan = c.plan?.lines.map((l) => `${l.itemId.replace("item_", "")}×${l.quantity} @${(l.quotedUnitPriceCents / 100).toFixed(2)}`).join("、");
      lines.push(`${id} · ${archetype?.displayName ?? c.archetypeId} · ${STATUS_TEXT[c.status] ?? c.status}`);
      lines.push(`  ${plan ?? (c.status === "browsing" ? "正在浏览并形成需求" : c.status === "leaving" ? `原因：${REASON_TEXT[c.leaveReason ?? ""] ?? c.leaveReason}` : "步行中")}`);
    }
    if (active.length === 0) lines.push("当前没有活跃顾客（空货架也可能进店观察）");
    const reason = simulation.getLastLeaveReason();
    lines.push("", `最近离店原因：${reason === null ? "暂无" : REASON_TEXT[reason] ?? reason}`);
    lines.push("当前为顾客排队测试阶段，正式收银将在TASK-007C接入；真实预留经经济核心，不产生销售收入。");
    this.body.string = lines.join("\n");
    this.canvas.clear();
    this.canvas.fillColor = new Color(10, 23, 34, 244);
    this.canvas.strokeColor = new Color(92, 154, 186, 255);
    this.canvas.lineWidth = 2;
    this.canvas.roundRect(-this.width / 2, -this.height / 2, this.width, this.height, 14);
    this.canvas.fill();
    this.canvas.stroke();
  }

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    if (this.root.isValid) this.root.destroy();
  }

  private makeNode(parent: Node, name: string, width: number, height: number): Node {
    const node = new Node(name);
    node.layer = parent.layer;
    node.parent = parent;
    node.addComponent(UITransform).setContentSize(width, height);
    return node;
  }

  private label(parent: Node, name: string, text: string, size: number, x: number, y: number, width: number, height: number, color: Color): Label {
    const node = this.makeNode(parent, name, width, height);
    node.setPosition(x, y, 0);
    const label = node.addComponent(Label);
    label.string = text; label.fontSize = size; label.lineHeight = Math.round(size * 1.3);
    label.color = color; label.horizontalAlign = Label.HorizontalAlign.CENTER;
    label.verticalAlign = Label.VerticalAlign.CENTER; label.overflow = Label.Overflow.CLAMP;
    label.useSystemFont = true; label.enableWrapText = false;
    return label;
  }

  private drawButton(g: Graphics): void {
    g.fillColor = new Color(28, 66, 82, 238); g.strokeColor = new Color(130, 210, 240, 255); g.lineWidth = 2;
    g.roundRect(-82, -22, 164, 44, 12); g.fill(); g.stroke();
  }
}

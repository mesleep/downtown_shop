import { Color, Graphics, Label, Node, UITransform } from "cc";

const PANEL = new Color(23, 48, 68, 252);
const STROKE = new Color(241, 201, 109, 255);
const TEXT = new Color(255, 249, 236, 255);
const MUTED = new Color(233, 255, 245, 255);
const BUTTON = new Color(112, 71, 37, 255);
const BUTTON_STROKE = new Color(215, 168, 102, 255);

/**
 * TASK-009M — shown only when the browser blocks the Event Studio popup (or no window is
 * available): displays the full copyable URL and a one-click copy action. Not a game modal;
 * never pauses simulation or touches save data.
 */
export class EventStudioFallbackView {
  public readonly node: Node;
  private readonly statusLabel: Label;
  private destroyed = false;

  public constructor(private readonly parent: Node, private readonly viewport: { width: number; height: number }, private readonly url: string, private readonly onClose: () => void) {
    this.node = new Node("EventStudioFallback");
    this.node.layer = parent.layer;
    this.node.parent = parent;
    this.node.addComponent(UITransform).setContentSize(viewport.width, viewport.height);
    // Dim layer swallows clicks so gameplay does not react behind the fallback.
    this.node.on(Node.EventType.TOUCH_END, (event: { propagationStopped?: boolean }) => { if (event.propagationStopped !== undefined) event.propagationStopped = true; });
    const w = Math.min(600, Math.max(320, viewport.width - 40));
    const h = 210;
    const panel = new Node("EventStudioFallbackPanel");
    panel.layer = this.node.layer;
    panel.parent = this.node;
    panel.addComponent(UITransform).setContentSize(w, h);
    const bg = panel.addComponent(Graphics);
    bg.fillColor = PANEL;
    bg.strokeColor = STROKE;
    bg.lineWidth = 3;
    bg.roundRect(-w / 2, -h / 2, w, h, 14);
    bg.fill(); bg.stroke();

    const title = this.addLabel(panel, "事件工坊", 24, TEXT, w - 40, 32, 0, h / 2 - 30);
    title.horizontalAlign = Label.HorizontalAlign.CENTER;
    const tip = this.addLabel(panel, "浏览器拦截了新窗口。请复制下方地址在浏览器打开：", 16, MUTED, w - 40, 26, 0, h / 2 - 66);
    tip.horizontalAlign = Label.HorizontalAlign.CENTER;
    const urlLabel = this.addLabel(panel, url, 19, new Color(255, 228, 156, 255), w - 48, 30, 0, h / 2 - 100);
    urlLabel.horizontalAlign = Label.HorizontalAlign.CENTER;
    this.statusLabel = this.addLabel(panel, "", 15, MUTED, w - 40, 22, 0, h / 2 - 130);
    this.statusLabel.horizontalAlign = Label.HorizontalAlign.CENTER;

    this.addButton(panel, "EventStudioCopyUrl", "复制地址", -90, -h / 2 + 34, 150, 38, () => { void this.copyUrl(); });
    this.addButton(panel, "EventStudioFallbackClose", "关闭", 90, -h / 2 + 34, 150, 38, () => this.onClose());
    this.node.setSiblingIndex(parent.children.length - 1);
  }

  private addLabel(parent: Node, text: string, fontSize: number, color: Color, width: number, height: number, x: number, y: number): Label {
    const n = new Node(`Fallback_${text.slice(0, 6)}`);
    n.layer = this.node.layer;
    n.parent = parent;
    n.addComponent(UITransform).setContentSize(width, height);
    n.setPosition(x, y, 0);
    const label = n.addComponent(Label);
    label.string = text;
    label.fontSize = fontSize;
    label.lineHeight = height;
    label.useSystemFont = true;
    label.fontFamily = "Arial";
    label.color = color;
    label.overflow = Label.Overflow.SHRINK;
    label.verticalAlign = Label.VerticalAlign.CENTER;
    return label;
  }

  private addButton(parent: Node, name: string, text: string, x: number, y: number, width: number, height: number, onClick: () => void): void {
    const n = new Node(name);
    n.layer = this.node.layer;
    n.parent = parent;
    n.addComponent(UITransform).setContentSize(width, height);
    n.setPosition(x, y, 0);
    const g = n.addComponent(Graphics);
    g.fillColor = BUTTON;
    g.strokeColor = BUTTON_STROKE;
    g.lineWidth = 2;
    g.roundRect(-width / 2, -height / 2, width, height, 8);
    g.fill(); g.stroke();
    const label = this.addLabel(n, text, 18, TEXT, width - 16, height - 8, 0, 0);
    label.horizontalAlign = Label.HorizontalAlign.CENTER;
    n.on(Node.EventType.TOUCH_END, (event: { propagationStopped?: boolean }) => {
      if (event.propagationStopped !== undefined) event.propagationStopped = true;
      if (!this.destroyed) onClick();
    });
  }

  private async copyUrl(): Promise<void> {
    const url = this.url;
    try {
      const nav = typeof navigator !== "undefined" ? navigator : null;
      if (nav !== null && nav.clipboard !== undefined && typeof nav.clipboard.writeText === "function") {
        await nav.clipboard.writeText(url);
        if (!this.destroyed) this.statusLabel.string = "已复制地址，请在浏览器新标签打开。";
        return;
      }
    } catch { /* fall through to legacy/manual */ }
    try {
      if (typeof document !== "undefined") {
        const area = document.createElement("textarea");
        area.value = url;
        area.style.position = "fixed"; area.style.opacity = "0";
        document.body.appendChild(area); area.select();
        const ok = typeof document.execCommand === "function" && document.execCommand("copy");
        document.body.removeChild(area);
        if (ok) { if (!this.destroyed) this.statusLabel.string = "已复制地址，请在浏览器新标签打开。"; return; }
      }
    } catch { /* manual copy remains available */ }
    if (!this.destroyed) this.statusLabel.string = "复制未成功：请手动选中上方地址复制。";
  }

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    if (this.node.isValid) this.node.destroy();
  }
}

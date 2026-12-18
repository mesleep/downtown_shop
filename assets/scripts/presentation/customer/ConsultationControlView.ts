import { Color, Graphics, Label, Node, UITransform } from "cc";

/** TASK-007D 玩家一次触摸回应一条顾客咨询；回答内容由同一咨询服务和经济/路线数据生成。 */
export class ConsultationControlView {
  private readonly root: Node; private readonly label: Label; private destroyed = false; private lastMessage: string | null = null;
  public constructor(parent: Node, width: number, height: number, private readonly onAnswer: () => string | null) {
    this.root = new Node("ConsultationControl"); this.root.layer = parent.layer; this.root.parent = parent;
    this.root.addComponent(UITransform).setContentSize(360, 44);
    this.root.setPosition(width / 2 - 250, height / 2 - 216, 0);
    const g = this.root.addComponent(Graphics);
    g.fillColor = new Color(52, 46, 32, 242); g.strokeColor = new Color(230, 185, 105, 255); g.lineWidth = 2;
    g.roundRect(-180, -22, 360, 44, 12); g.fill(); g.stroke();
    const textNode = new Node("ConsultationLabel"); textNode.layer = parent.layer; textNode.parent = this.root;
    textNode.addComponent(UITransform).setContentSize(344, 36);
    this.label = textNode.addComponent(Label); this.label.fontSize = 16; this.label.lineHeight = 22;
    this.label.color = new Color(255, 231, 180, 255); this.label.horizontalAlign = Label.HorizontalAlign.CENTER;
    this.label.verticalAlign = Label.VerticalAlign.CENTER; this.label.useSystemFont = true; this.label.fontFamily = "Arial";
    this.label.overflow = Label.Overflow.SHRINK; this.label.string = "顾客咨询：暂无";
    this.root.on(Node.EventType.TOUCH_END, () => {
      if (this.destroyed) return;
      const answer = this.onAnswer();
      if (answer !== null) this.lastMessage = `已答：${answer}`;
      this.label.string = this.lastMessage ?? "顾客咨询：暂无";
    });
  }
  public refresh(pendingCount: number): void {
    if (this.destroyed) return;
    if (pendingCount > 0) { this.lastMessage = null; this.label.string = `顾客咨询 ${pendingCount} 条 · 点击回应`; }
    else if (this.lastMessage === null) this.label.string = "顾客咨询：暂无";
  }
  public destroy(): void { if (this.destroyed) return; this.destroyed = true; if (this.root.isValid) this.root.destroy(); }
}

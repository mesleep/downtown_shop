import { Color, Graphics, Label, Node, UITransform } from "cc";

/** FIX-01：右上角只保留一个紧凑咨询入口；点击后再展开顾客的具体问题。 */
export interface PendingConsultationView {
  readonly customerId: string;
  readonly questionText: string;
}

export class ConsultationControlView {
  private readonly root: Node;
  private readonly label: Label;
  private readonly panel: Node;
  private readonly panelTitle: Label;
  private readonly lines: Label[] = [];
  private readonly feedback: Label;
  private readonly answerButton: Node;
  private pendingCount = 0;
  private expanded = false;
  private destroyed = false;
  private lastMessage: string | null = null;

  public constructor(
    parent: Node,
    width: number,
    height: number,
    private readonly onAnswer: () => string | null,
    private readonly getPending?: () => readonly PendingConsultationView[],
  ) {
    this.root = new Node("ConsultationControl");
    this.root.layer = parent.layer;
    this.root.parent = parent;
    this.root.addComponent(UITransform).setContentSize(124, 36);
    // 与“顾客调试 (C)”同一行、位于其左侧；不再占用货架标题上方的宽横条。
    this.root.setPosition(width / 2 - 282, height / 2 - 112, 0);
    const button = this.root.addComponent(Graphics);
    button.fillColor = new Color(52, 46, 32, 242);
    button.strokeColor = new Color(230, 185, 105, 255);
    button.lineWidth = 2;
    button.roundRect(-62, -18, 124, 36, 12);
    button.fill();
    button.stroke();
    const labelNode = new Node("ConsultationLabel");
    labelNode.layer = parent.layer;
    labelNode.parent = this.root;
    labelNode.addComponent(UITransform).setContentSize(116, 30);
    this.label = labelNode.addComponent(Label);
    this.label.fontSize = 17;
    this.label.lineHeight = 22;
    this.label.color = new Color(255, 231, 180, 255);
    this.label.horizontalAlign = Label.HorizontalAlign.CENTER;
    this.label.verticalAlign = Label.VerticalAlign.CENTER;
    this.label.useSystemFont = true;
    this.label.fontFamily = "Arial";
    this.label.overflow = Label.Overflow.SHRINK;
    this.label.string = "咨询 0";
    this.root.on(Node.EventType.TOUCH_END, () => {
      if (this.destroyed || this.pendingCount <= 0) return;
      this.expanded = !this.expanded;
      this.renderPanel();
    });

    this.panel = new Node("ConsultationPanel");
    this.panel.layer = parent.layer;
    this.panel.parent = parent;
    const panelW = 500;
    const panelH = 244;
    this.panel.addComponent(UITransform).setContentSize(panelW, panelH);
    this.panel.setPosition(width / 2 - 24 - panelW / 2, height / 2 - 112 - 34 - panelH / 2, 0);
    const background = this.panel.addComponent(Graphics);
    background.fillColor = new Color(28, 27, 22, 250);
    background.strokeColor = new Color(230, 185, 105, 255);
    background.lineWidth = 2;
    background.roundRect(-panelW / 2, -panelH / 2, panelW, panelH, 14);
    background.fill();
    background.stroke();
    this.panelTitle = this.makeLabel(this.panel, "ConsultationPanelTitle", "", 19, 100, panelW - 40, 28, new Color(255, 222, 150, 255));
    for (let index = 0; index < 3; index += 1) {
      this.lines.push(this.makeLabel(this.panel, `ConsultationLine_${index}`, "", 16, 66 - index * 28, panelW - 56, 26, new Color(240, 244, 248, 255)));
    }
    this.feedback = this.makeLabel(this.panel, "ConsultationFeedback", "", 15, -26, panelW - 50, 26, new Color(170, 225, 190, 255));
    this.answerButton = new Node("ConsultationAnswerButton");
    this.answerButton.layer = parent.layer;
    this.answerButton.parent = this.panel;
    this.answerButton.addComponent(UITransform).setContentSize(260, 36);
    this.answerButton.setPosition(0, -86, 0);
    const answerGraphics = this.answerButton.addComponent(Graphics);
    answerGraphics.fillColor = new Color(36, 104, 86, 255);
    answerGraphics.strokeColor = new Color(150, 235, 190, 255);
    answerGraphics.lineWidth = 2;
    answerGraphics.roundRect(-130, -18, 260, 36, 10);
    answerGraphics.fill();
    answerGraphics.stroke();
    const answerText = this.makeLabel(this.answerButton, "ConsultationAnswerLabel", "回应最早一条", 17, 0, 250, 30, new Color(225, 248, 235, 255));
    answerText.node.setPosition(0, 0, 0);
    this.answerButton.on(Node.EventType.TOUCH_END, () => this.handleAnswer());
    this.root.active = false;
    this.panel.active = false;
  }

  private makeLabel(parent: Node, name: string, text: string, fontSize: number, y: number, width: number, height: number, color: Color): Label {
    const node = new Node(name);
    node.layer = parent.layer;
    node.parent = parent;
    node.addComponent(UITransform).setContentSize(width, height);
    node.setPosition(0, y, 0);
    const label = node.addComponent(Label);
    label.string = text;
    label.fontSize = fontSize;
    label.lineHeight = Math.round(fontSize * 1.25);
    label.color = color;
    label.horizontalAlign = Label.HorizontalAlign.CENTER;
    label.verticalAlign = Label.VerticalAlign.CENTER;
    label.useSystemFont = true;
    label.fontFamily = "Arial";
    label.overflow = Label.Overflow.SHRINK;
    return label;
  }

  private renderPanel(): void {
    this.panel.active = this.expanded && this.pendingCount > 0;
    if (!this.panel.active) return;
    const pending = this.getPending?.() ?? [];
    this.panelTitle.string = `待回应咨询 ${pending.length} 条`;
    for (let index = 0; index < this.lines.length; index += 1) {
      const item = pending[index];
      this.lines[index]!.string = item === undefined ? "" : `${index + 1}. ${item.questionText}`;
    }
    this.feedback.string = this.lastMessage ?? (pending.length > this.lines.length ? `另有 ${pending.length - this.lines.length} 条，可逐条回应。` : "答复可延长顾客浏览或等待时间，不保证成交。");
    this.answerButton.active = pending.length > 0;
  }

  private handleAnswer(): void {
    if (this.destroyed) return;
    const answer = this.onAnswer();
    if (answer === null) {
      this.lastMessage = "当前没有待回应咨询。";
    } else {
      this.lastMessage = `已答：${answer}`;
      this.pendingCount = Math.max(0, this.pendingCount - 1);
    }
    if (this.getPending !== undefined) this.pendingCount = this.getPending().length;
    this.root.active = this.pendingCount > 0;
    this.label.string = `咨询 ${this.pendingCount}`;
    if (this.pendingCount <= 0) {
      this.expanded = false;
      this.panel.active = false;
      return;
    }
    this.renderPanel();
  }

  /** Bootstrap 每帧传入最新待答数量；零条时隐藏整个入口，不留空白区域。 */
  public refresh(pendingCount: number): void {
    if (this.destroyed) return;
    this.pendingCount = Math.max(0, pendingCount);
    this.root.active = this.pendingCount > 0;
    this.label.string = `咨询 ${this.pendingCount}`;
    if (this.pendingCount <= 0) {
      this.expanded = false;
      this.panel.active = false;
      this.lastMessage = null;
      return;
    }
    if (this.expanded) this.renderPanel();
    else this.panel.active = false;
  }

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    if (this.root.isValid) this.root.destroy();
    if (this.panel.isValid) this.panel.destroy();
  }
}

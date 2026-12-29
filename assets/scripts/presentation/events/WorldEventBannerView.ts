import { Color, Graphics, Label, Node, Sprite, UITransform } from "cc";
import type { ActiveWorldEventView } from "../../application/events/WorldEventRuntime";
import type { CameraViewport } from "../../application/world/WorldNavigation";
import type { PixelArtLibrary } from "../art/PixelArtLibrary";

const BG = new Color(38, 45, 43, 238);
const BORDER = new Color(240, 202, 132, 255);
const ACCENT = new Color(210, 116, 86, 255);
const TEXT = new Color(255, 247, 226, 255);
const GOLD = new Color(255, 218, 150, 255);

function formatRemaining(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  const days = Math.floor(m / 1440);
  const hours = Math.floor((m % 1440) / 60);
  const mins = m % 60;
  if (days > 0) return hours > 0 ? `剩${days}天${hours}时` : `剩${days}天`;
  if (hours > 0) return mins > 0 ? `剩${hours}时${mins}分` : `剩${hours}小时`;
  return `剩${mins}分钟`;
}

/**
 * TASK-009C/D 活动世界事件横幅：位于顶部状态栏下方，展示当前生效事件、像素图标与剩余时间。
 * 纯表现层，读取 WorldEventRuntime.getActiveEventViews()；不消费随机、不改事件/时间/存档。
 */
export class WorldEventBannerView {
  private readonly root: Node;
  private readonly art: PixelArtLibrary | null;
  private readonly viewport: CameraViewport;
  private lastSignature = "";
  private readonly container: Node;

  public constructor(parent: Node, viewport: CameraViewport, art: PixelArtLibrary | null = null) {
    this.art = art;
    this.viewport = viewport;
    const root = new Node("WorldEventBanner");
    root.layer = parent.layer;
    root.parent = parent;
    root.addComponent(UITransform).setContentSize(viewport.width, 48);
    const barHeight = Math.max(44, Math.min(58, Math.round(viewport.height * 0.072)));
    root.setPosition(0, viewport.height / 2 - 6 - barHeight - 30, 0);
    this.root = root;
    this.container = new Node("EventChips");
    this.container.layer = parent.layer;
    this.container.parent = root;
    this.container.addComponent(UITransform).setContentSize(viewport.width, 48);
  }

  public refresh(events: readonly ActiveWorldEventView[]): void {
    const shown = events.slice(0, 3);
    const more = Math.max(0, events.length - shown.length);
    const signature = `${shown.map((event) => `${event.eventId}:${event.name}:${event.icon ?? ""}:${formatRemaining(event.remainingMinutes)}`).join("|")}#${more}`;
    if (signature === this.lastSignature) return;
    this.lastSignature = signature;
    this.root.active = events.length > 0;
    for (const child of [...this.container.children]) {
      if (child.isValid) child.destroy();
    }
    if (events.length === 0) return;
    const labels = shown.map((event) => `${event.name} · ${formatRemaining(event.remainingMinutes)}`);
    const widths = labels.map((label) => Math.min(385, Math.max(192, 66 + label.length * 16)));
    const moreWidth = more > 0 ? 64 : 0;
    const gap = 10;
    const totalWidth = widths.reduce((sum, width) => sum + width, 0) + gap * Math.max(0, shown.length - 1) + (more > 0 ? gap + moreWidth : 0);
    let x = -totalWidth / 2;
    shown.forEach((event, index) => {
      const width = widths[index]!;
      const chip = new Node(`EventChip_${event.eventId}`);
      chip.layer = this.root.layer;
      chip.parent = this.container;
      chip.addComponent(UITransform).setContentSize(width, 38);
      chip.setPosition(x + width / 2, 0, 0);
      const g = chip.addComponent(Graphics);
      g.fillColor = BG;
      g.strokeColor = BORDER;
      g.lineWidth = 2;
      g.roundRect(-width / 2, -19, width, 38, 8);
      g.fill();
      g.stroke();
      g.fillColor = ACCENT;
      g.roundRect(-width / 2 + 6, -13, 4, 26, 2);
      g.fill();
      let textX = -width / 2 + 20;
      if (event.icon !== null) {
        const iconFrame = this.art?.getIcon(event.icon) ?? null;
        if (iconFrame !== null) {
          const iconNode = new Node("Icon");
          iconNode.layer = chip.layer;
          iconNode.parent = chip;
          iconNode.addComponent(UITransform).setContentSize(26, 26);
          iconNode.setPosition(-width / 2 + 34, 0, 0);
          const sprite = iconNode.addComponent(Sprite);
          sprite.sizeMode = Sprite.SizeMode.CUSTOM;
          sprite.type = Sprite.Type.SIMPLE;
          sprite.spriteFrame = iconFrame;
          textX = -width / 2 + 54;
        }
      }
      const node = new Node("Label");
      node.layer = chip.layer;
      node.parent = chip;
      const labelWidth = width - (textX + width / 2) - 10;
      node.addComponent(UITransform).setContentSize(labelWidth, 32);
      node.setPosition(textX + labelWidth / 2, 0, 0);
      const label = node.addComponent(Label);
      label.string = labels[index]!;
      label.fontSize = 18;
      label.lineHeight = 24;
      label.color = index === 0 ? TEXT : GOLD;
      label.horizontalAlign = Label.HorizontalAlign.LEFT;
      label.verticalAlign = Label.VerticalAlign.CENTER;
      label.useSystemFont = true;
      label.fontFamily = "Arial";
      label.overflow = Label.Overflow.SHRINK;
      x += width + gap;
    });
    if (more > 0) {
      const chip = new Node("EventMore");
      chip.layer = this.root.layer;
      chip.parent = this.container;
      chip.addComponent(UITransform).setContentSize(moreWidth, 38);
      chip.setPosition(x + moreWidth / 2, 0, 0);
      const g = chip.addComponent(Graphics);
      g.fillColor = BG; g.strokeColor = BORDER; g.lineWidth = 2;
      g.roundRect(-moreWidth / 2, -19, moreWidth, 38, 8); g.fill(); g.stroke();
      const labelNode = new Node("Label");
      labelNode.layer = chip.layer;
      labelNode.parent = chip;
      labelNode.addComponent(UITransform).setContentSize(moreWidth, 32);
      const label = labelNode.addComponent(Label);
      label.string = `+${more}`;
      label.fontSize = 18;
      label.color = GOLD;
      label.horizontalAlign = Label.HorizontalAlign.CENTER;
      label.verticalAlign = Label.VerticalAlign.CENTER;
      label.useSystemFont = true;
      label.fontFamily = "Arial";
    }
  }

  public destroy(): void {
    if (this.root.isValid) this.root.destroy();
  }
}

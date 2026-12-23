import { Color, Graphics, Label, Node, Sprite, UITransform } from "cc";
import type { EmployeeTask } from "../../domain/employee/Employee";
import { PIXEL_ART_CELL_HEIGHT, PIXEL_ART_CELL_WIDTH, type PixelArtLibrary } from "../art/PixelArtLibrary";
import { CharacterAnimationController } from "../animation/CharacterAnimationController";
import { resolveWalkCycle } from "../animation/WalkCycle";

const TASK_LABEL: Readonly<Record<EmployeeTask, string>> = { idle: "待命", cashier: "收银", restock: "补货", consultation: "咨询" };
const LABEL_COLOR = new Color(255, 236, 190, 255);
const LABEL_OUTLINE = new Color(44, 34, 28, 255);

/** TASK-008/009D 员工留店表现：像素店员精灵（待命/收银/补货/咨询只读状态），不参与路径或交易。 */
export class EmployeeWorldView {
  private readonly node: Node;
  private readonly marker: Label;
  private readonly sprite: Sprite | null = null;
  /** Reuses the unified controller; employee has no logical movement, so it only ever shows idle. */
  private readonly animator: CharacterAnimationController | null;
  private poseKey = "";
  private destroyed = false;

  public constructor(parent: Node, private readonly art: PixelArtLibrary | null = null) {
    this.node = new Node("Employee"); this.node.layer = parent.layer; this.node.parent = parent;
    this.node.addComponent(UITransform); this.node.setPosition(755, 210, 0);
    const sheet = art?.getCharacterSheet("employee") ?? null;
    if (art !== null && sheet !== null) {
      const spriteNode = new Node("BodySprite"); spriteNode.layer = parent.layer; spriteNode.parent = this.node;
      spriteNode.addComponent(UITransform).setContentSize(PIXEL_ART_CELL_WIDTH, PIXEL_ART_CELL_HEIGHT);
      spriteNode.setPosition(0, PIXEL_ART_CELL_HEIGHT / 2 - 4, 0);
      const sprite = spriteNode.addComponent(Sprite);
      sprite.sizeMode = Sprite.SizeMode.CUSTOM;
      sprite.type = Sprite.Type.SIMPLE;
      sprite.spriteFrame = art.getCharacterCell("employee", 0, 0);
      this.sprite = sprite;
      const rows = art.getCharacterSheetLayout("employee")?.rows ?? 1;
      this.animator = new CharacterAnimationController(resolveWalkCycle(rows));
    } else {
      this.animator = null;
      const body = this.node.addComponent(Graphics); body.fillColor = new Color(235, 170, 95, 255); body.strokeColor = new Color(70, 45, 25, 255); body.lineWidth = 2;
      body.circle(0, 0, 16); body.fill(); body.stroke();
    }
    const markerNode = new Node("Marker"); markerNode.layer = parent.layer; markerNode.parent = this.node;
    markerNode.addComponent(UITransform).setContentSize(150, 24); markerNode.setPosition(0, -25, 0);
    this.marker = markerNode.addComponent(Label); this.marker.fontSize = 15; this.marker.lineHeight = 20; this.marker.useSystemFont = true; this.marker.fontFamily = "Arial";
    this.marker.horizontalAlign = Label.HorizontalAlign.CENTER; this.marker.verticalAlign = Label.VerticalAlign.CENTER;
    this.marker.overflow = Label.Overflow.SHRINK; this.marker.color = LABEL_COLOR; this.marker.string = "店员";
    this.marker.enableOutline = true; this.marker.outlineColor = LABEL_OUTLINE; this.marker.outlineWidth = 2;
  }

  /**
   * @param deltaSeconds real frame delta (idle time never accumulates into a walk).
   * Employee presentation has no logical displacement; per TASK-009E we do not fabricate movement,
   * but still route the idle pose through the same CharacterAnimationController / sheet layout.
   */
  public sync(
    display: { readonly task: EmployeeTask; readonly onDuty: boolean; readonly stationedAtCheckout: boolean },
    deltaSeconds = 0,
  ): void {
    if (this.destroyed) return;
    this.node.active = display.onDuty;
    this.marker.string = `店员·${TASK_LABEL[display.task]}${display.stationedAtCheckout ? "·在台" : ""}`;
    if (this.sprite !== null && this.animator !== null) {
      const pose = this.animator.update(0, false, deltaSeconds, 0);
      const poseKey = `${pose.column}:${pose.row}`;
      if (poseKey !== this.poseKey) {
        this.poseKey = poseKey;
        this.sprite.spriteFrame = this.art?.getCharacterCell("employee", pose.column, pose.row) ?? this.sprite.spriteFrame;
      }
    }
  }

  public destroy(): void { if (this.destroyed) return; this.destroyed = true; if (this.node.isValid) this.node.destroy(); }
}

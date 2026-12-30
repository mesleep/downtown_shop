import { Color, Graphics, Label, Node, Sprite, UITransform } from "cc";
import type { RegionDefinition } from "../../domain/world/RegionDefinition";
import type { EmployeeTask } from "../../domain/employee/Employee";
import { PIXEL_ART_CELL_HEIGHT, PIXEL_ART_CELL_WIDTH, type PixelArtLibrary } from "../art/PixelArtLibrary";
import { CharacterAnimationController } from "../animation/CharacterAnimationController";
import { resolveWalkCycle } from "../animation/WalkCycle";
import { isShopIsoRoot, viewPoint, setIsoActorFoot, SHOP_ISO_ACTOR_SCALE } from "../world/ShopIsoProjection";
import { applyWorldDepthOrder } from "../world/WorldDepthOrder";

const TASK_LABEL: Readonly<Record<EmployeeTask, string>> = { idle: "待命", cashier: "收银", restock: "补货", consultation: "咨询" };
const LABEL_COLOR = new Color(255, 236, 190, 255);
const LABEL_OUTLINE = new Color(44, 34, 28, 255);
const EMPLOYEE_NODE_X = 755;
const EMPLOYEE_NODE_Y = 210;
const EMPLOYEE_MARKER_OFFSET_Y = -25;

/** TASK-008/009D 员工留店表现：像素店员精灵（待命/收银/补货/咨询只读状态），不参与路径或交易。 */
export class EmployeeWorldView {
  private readonly node: Node;
  /** TASK-009F：员工名牌独立放在 root 标签层（在所有角色之上），不随员工节点被其它角色盖住。 */
  private readonly markerNode: Node;
  private readonly marker: Label;
  private readonly sprite: Sprite | null = null;
  /** Reuses the unified controller; employee has no logical movement, so it only ever shows idle. */
  private readonly animator: CharacterAnimationController | null;
  private poseKey = "";
  private destroyed = false;

  public constructor(parent: Node, private readonly art: PixelArtLibrary | null = null) {
    this.node = new Node("Employee"); this.node.layer = parent.layer; this.node.parent = parent;
    this.node.addComponent(UITransform);
    const foot=viewPoint(parent,EMPLOYEE_NODE_X,EMPLOYEE_NODE_Y);
    this.node.setPosition(foot.x,foot.y,0);
    if(isShopIsoRoot(parent)){this.node.setScale(SHOP_ISO_ACTOR_SCALE,SHOP_ISO_ACTOR_SCALE,1);setIsoActorFoot(this.node,EMPLOYEE_NODE_X,EMPLOYEE_NODE_Y);}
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
    const markerNode = new Node("EmployeeLabel"); markerNode.layer = parent.layer; markerNode.parent = parent;
    markerNode.addComponent(UITransform).setContentSize(150, 24);
    if(isShopIsoRoot(parent))markerNode.setPosition(foot.x,foot.y+PIXEL_ART_CELL_HEIGHT*SHOP_ISO_ACTOR_SCALE+6,0);
    else markerNode.setPosition(EMPLOYEE_NODE_X, EMPLOYEE_NODE_Y + EMPLOYEE_MARKER_OFFSET_Y, 0);
    this.markerNode = markerNode;
    this.marker = markerNode.addComponent(Label); this.marker.fontSize = 15; this.marker.lineHeight = 20; this.marker.useSystemFont = true; this.marker.fontFamily = "Arial";
    this.marker.horizontalAlign = Label.HorizontalAlign.CENTER; this.marker.verticalAlign = Label.VerticalAlign.CENTER;
    this.marker.overflow = Label.Overflow.SHRINK; this.marker.color = LABEL_COLOR; this.marker.string = "店员";
    this.marker.enableOutline = true; this.marker.outlineColor = LABEL_OUTLINE; this.marker.outlineWidth = 2;
    // 初始顺序：底图 → 角色 → 标签（WorldDepthOrder 契约）。
    applyWorldDepthOrder(parent.children);
  }

  public setCounterRegion(region:RegionDefinition):void {
    const counter=region.obstacles.find(o=>o.kind==="counter");
    if(!counter)return;
    const x=counter.x+counter.width/2,y=counter.y+counter.height+30;
    const parent=this.node.parent;
    const foot=viewPoint(parent,x,y);
    this.node.setPosition(foot.x,foot.y,0);
    if(isShopIsoRoot(parent)){
      setIsoActorFoot(this.node,x,y);
      this.markerNode.setPosition(foot.x,foot.y+PIXEL_ART_CELL_HEIGHT*SHOP_ISO_ACTOR_SCALE+6,0);
    }else this.markerNode.setPosition(x,y+EMPLOYEE_MARKER_OFFSET_Y,0);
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
    this.markerNode.active = display.onDuty;
    this.marker.string = `店员·${TASK_LABEL[display.task]}${display.stationedAtCheckout ? "·在台" : ""}`;
    if (this.sprite !== null && this.animator !== null) {
      const pose = this.animator.update(0, false, deltaSeconds, 0);
      const poseKey = `${pose.column}:${pose.row}`;
      if (poseKey !== this.poseKey) {
        this.poseKey = poseKey;
        this.sprite.spriteFrame = this.art?.getCharacterCell("employee", pose.column, pose.row) ?? this.sprite.spriteFrame;
      }
    }
    // 员工始终原地，但激活/位置变化后仍重排一次（只在不一致时 setSiblingIndex，开销可忽略）。
    applyWorldDepthOrder(this.node.parent?.children ?? []);
  }

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    if (this.node.isValid) this.node.destroy();
    if (this.markerNode.isValid) this.markerNode.destroy();
  }
}

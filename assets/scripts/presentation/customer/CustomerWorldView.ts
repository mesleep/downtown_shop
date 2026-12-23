import { Color, Graphics, Label, Node, Sprite, UITransform } from "cc";
import type { CustomerStoreSimulation, StoreCustomerStatus } from "../../domain/customer/CustomerStoreSimulation";
import {
  PIXEL_ART_CELL_HEIGHT,
  PIXEL_ART_CELL_WIDTH,
  type PixelArtLibrary,
} from "../art/PixelArtLibrary";
import { CharacterAnimationController } from "../animation/CharacterAnimationController";
import { resolveCharacterWalkCycle } from "../animation/CharacterSpriteRegistry";
import { CustomerVisualGlide } from "../animation/CustomerVisualGlide";
import { applyWorldDepthOrder } from "../world/WorldDepthOrder";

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
  /** TASK-009F：顾客状态名牌独立放在 root 标签层（在所有角色之上），随顾客位置同步。 */
  private readonly markers = new Map<string, Node>();
  private readonly lastPositions = new Map<string, { x: number; y: number; column: number }>();
  private readonly visualGlides = new Map<string, CustomerVisualGlide>();
  private readonly animators = new Map<string, CharacterAnimationController>();
  private readonly poseKeys = new Map<string, string>();
  private destroyed = false;
  public constructor(
    private readonly parent: Node,
    private readonly simulation: CustomerStoreSimulation,
    private readonly art: PixelArtLibrary | null = null,
  ) {}

  /**
   * @param deltaSeconds real frame delta; omitted for initial/paused frames so animation stays idle/frozen.
   * TASK-009E: animation is driven by actual displacement, never by input/key state.
   */
  public sync(deltaSeconds = 0): void {
    if (this.destroyed) return;
    const seen = new Set<string>();
    for (const customer of this.simulation.getActiveCustomers()) {
      const position = this.simulation.getCustomerLocation(customer.id);
      if (position === null) continue;
      seen.add(customer.id);
      let node = this.nodes.get(customer.id);
      const hasSheet = this.art !== null && this.art.getCharacterSheet(customer.archetypeId) !== null;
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
        const markerNode = new Node(`CustomerLabel_${customer.id}`); markerNode.layer = this.parent.layer; markerNode.parent = this.parent;
        markerNode.addComponent(UITransform).setContentSize(80, 24); markerNode.setPosition(position.x, position.y - 24, 0);
        const label = markerNode.addComponent(Label);
        label.fontSize = 16; label.lineHeight = 20; label.useSystemFont = true; label.fontFamily = "Arial";
        label.horizontalAlign = Label.HorizontalAlign.CENTER; label.verticalAlign = Label.VerticalAlign.CENTER;
        label.overflow = Label.Overflow.NONE;
        label.enableOutline = true; label.outlineColor = LABEL_OUTLINE; label.outlineWidth = 2;
        this.nodes.set(customer.id, node);
        this.markers.set(customer.id, markerNode);
        this.lastPositions.set(customer.id, { x: position.x, y: position.y, column: 0 });
        this.visualGlides.set(customer.id, new CustomerVisualGlide(position.x, position.y));
      }
      const previous = this.lastPositions.get(customer.id) ?? { x: position.x, y: position.y, column: 0 };
      const dx = position.x - previous.x;
      const dy = position.y - previous.y;
      const logicalDistance = Math.hypot(dx, dy);
      const logicalMoved = logicalDistance > 0.05;
      let glide = this.visualGlides.get(customer.id);
      if (glide === undefined) {
        glide = new CustomerVisualGlide(previous.x, previous.y);
        this.visualGlides.set(customer.id, glide);
      }
      // Presentation-only easing toward the latest logical point; visible deltas drive the walk
      // cycle, and teleports snap + reset instead of playing a fake walk. Logical state untouched.
      const step = glide.stepTo(position.x, position.y, deltaSeconds);
      const visualDx = step.dx; const visualDy = step.dy; const visualDistance = step.distance;
      const moved = visualDistance > 0.02;
      // Direction from the real logical step (so diagonals/turns are exact); between minute ticks
      // keep the last facing; if only a visual glide remains, derive from the visible displacement.
      const column = logicalMoved && !step.snapped
        ? directionColumn(dx, dy)
        : visualDistance > 0.05
          ? directionColumn(visualDx, visualDy)
          : previous.column;
      node.setPosition(step.x, step.y, 0);
      // 名牌与旧版相对偏移一致（脚底下方 24px），但位于独立标签层，不会被任何角色遮挡。
      this.markers.get(customer.id)?.setPosition(step.x, step.y - 24, 0);
      this.lastPositions.set(customer.id, { x: position.x, y: position.y, column });
      if (this.art !== null && hasSheet) {
        let animator = this.animators.get(customer.id);
        if (animator === undefined) {
          const rows = this.art.getCharacterSheetLayout(customer.archetypeId)?.rows ?? 1;
          // Stable per-customer phase from the id (no gameplay RNG), keeps walkers out of lockstep.
          const spec = resolveCharacterWalkCycle(customer.archetypeId as "customer_student", rows, customer.id);
          animator = new CharacterAnimationController(spec);
          this.animators.set(customer.id, animator);
        }
        const pose = animator.update(column, moved, deltaSeconds, step.snapped ? Math.max(visualDistance, 121) : visualDistance);
        const poseKey = `${pose.column}:${pose.row}`;
        const sprite = node.getChildByName("BodySprite")?.getComponent(Sprite) ?? null;
        if (sprite !== null && this.poseKeys.get(customer.id) !== poseKey) {
          const frame = this.art.getCharacterCell(customer.archetypeId, pose.column, pose.row);
          if (frame !== null) sprite.spriteFrame = frame;
          this.poseKeys.set(customer.id, poseKey);
        }
      }
      const marker = this.markers.get(customer.id)?.getComponent(Label) ?? null;
      if (marker !== null) { marker.string = STATUS_LABEL[customer.status]; marker.color = STATUS_COLOR[customer.status]; }
    }
    this.nodes.forEach((node, id) => {
      if (seen.has(id)) return;
      if (node.isValid) node.destroy();
      const marker = this.markers.get(id);
      if (marker !== undefined && marker.isValid) marker.destroy();
      this.nodes.delete(id);
      this.markers.delete(id);
      this.lastPositions.delete(id);
      this.visualGlides.delete(id);
      this.animators.delete(id);
      this.poseKeys.delete(id);
    });
    // TASK-009F：场景底图 < 角色（按 y 排序，高 y 在后）< 所有标签（场景/玩家/员工/顾客名牌）。
    applyWorldDepthOrder(this.parent.children);
  }

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.nodes.forEach((node) => { if (node.isValid) node.destroy(); });
    this.markers.forEach((marker) => { if (marker.isValid) marker.destroy(); });
    this.nodes.clear();
    this.markers.clear();
    this.lastPositions.clear();
    this.visualGlides.clear();
    this.animators.clear();
    this.poseKeys.clear();
  }
}

/** 屏幕坐标(世界y向上)下的八方向列：0 down,1 down_left,2 left,3 up_left,4 up,5 up_right,6 right,7 down_right。 */
function directionColumn(dx: number, dy: number): number {
  if (Math.abs(dx) < 0.05 && Math.abs(dy) < 0.05) return 0;
  const angle = Math.atan2(dy, dx) * 180 / Math.PI;
  return ((Math.round((-angle - 90) / 45) % 8) + 8) % 8;
}

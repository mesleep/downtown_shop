import { Color, Graphics, Node, Sprite, UITransform } from "cc";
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
import { CustomerStatusMarker } from "./CustomerStatusMarker";

const NODE_COLOR = new Color(110, 205, 235, 255);
const BODY_COLORS: Readonly<Record<string, Color>> = {
  customer_student: new Color(105, 195, 235, 255),
  customer_resident: new Color(245, 170, 105, 255),
  customer_office_worker: new Color(165, 150, 235, 255),
  customer_frugal_resident: new Color(135, 210, 155, 255),
};
// TASK-009H：脚底/脚底下方状态文字（逛/选购/候账/排队/离店）已全部移除，
// 改为头顶独立美术图标（CustomerStatusMarker），不再出现任何顾客状态 Label/文字。

/** 像素顾客表现：只读取逻辑模拟的位置/状态，不推进时间、不消费随机、不决定交易。 */
export class CustomerWorldView {
  private readonly nodes = new Map<string, Node>();
  /** TASK-009H：顾客状态图标独立放在 root 标签层（在所有角色之上），随可见 glide 位置同步。 */
  private readonly markers = new Map<string, CustomerStatusMarker>();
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
        this.nodes.set(customer.id, node);
        this.markers.set(customer.id, new CustomerStatusMarker(this.parent, this.art, customer.id));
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
      // TASK-009H：头顶美术图标（无文字/无气泡底），随 glide 可见位置同步；位置/淡入由 marker 管理。
      this.markers.get(customer.id)?.sync(customer.status, step.x, step.y, deltaSeconds);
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
    }
    this.nodes.forEach((node, id) => {
      if (seen.has(id)) return;
      if (node.isValid) node.destroy();
      const marker = this.markers.get(id);
      if (marker !== undefined) marker.destroy();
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
    this.markers.forEach((marker) => marker.destroy());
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

import {isFlexibleBackroom} from "../../domain/layout/FlexibleBackroomProfile";
import { CONTROLLED_REST_CHAIR,isControlledBackroomRest } from "../../domain/layout/BackroomRestControlledProfile";
import type { BackroomRestValidated } from "../../domain/layout/BackroomRestFacilityPrototype";
import { BACKROOM_FIXED_RACKS,BACKROOM_FIXED_ZONING,isControlledBackroom } from "../../domain/layout/BackroomControlledProfile";
import { deriveBackroomPartition } from "../../domain/layout/BackroomGeometryPrototype";
import { Color, Graphics, Label, Node, Sprite, UITransform } from "cc";
import type { StoreLayoutDefinition } from "../../domain/layout/StoreLayoutTypes";
import { addIsoProp, isoGroundRect, shopPropHeight } from "./ShopIsoArt";
import { resolvePreparedFoodSpace, type PreparedFoodSpace } from "../../application/prepared-food/PreparedFoodSpace";
import type { StoreLayoutSnapshot } from "../../domain/layout/StoreLayoutTypes";
import { isShopIsoRoot, projectShopPoint } from "./ShopIsoProjection";
import type { RegionDefinition } from "../../domain/world/RegionDefinition";
import type { PixelArtLibrary } from "../art/PixelArtLibrary";
import {
  TOWN_ART,
  TOWN_FACADE_SLOTS,
  TOWN_FRONTAGE_CATALOG,
  doorVisualRect,
  facadeSlotArtKey,
  frontageCatalogEntry,
  frontageModuleRect,
  resolveTownExteriorRenderState,
  townExteriorRenderSignature,
  type TownExteriorRenderState,
  type TownRect,
} from "./TownArtLayout";
import { applyWorldDepthOrder } from "./WorldDepthOrder";
import { resolveShopInteriorRenderState, type ShopInteriorModuleVisual, type ShopInteriorRenderState } from "./ShopInteriorArtLayout";

const TOWN_BASE_PREFIX = "TownBase_";
const TOWN_UPPER_PREFIX = "TownUpper_";
const TOWN_PROP_PREFIX = "TownProp_";
const INK = new Color(23, 48, 68, 255);
const GOLD = new Color(241, 201, 109, 255);
const CREAM = new Color(244, 231, 199, 255);
const BRICK = new Color(155, 88, 62, 255);
const WOOD = new Color(112, 71, 37, 255);
const DARK_WOOD = new Color(73, 47, 32, 255);
const TEAL = new Color(35, 92, 94, 255);
const LEAF = new Color(80, 141, 88, 255);

interface TownDoorLite {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly facing: "up" | "down" | "left" | "right";
  readonly artId?: string;
  readonly prompt?: string;
  readonly displayName?: string;
  readonly targetRegionId?: string;
  readonly targetSpawnId?: string;
  readonly interactionRadius?: number;
}

/**
 * TASK-012C/D — runtime town rendering overlay (presentation only, world-space under WorldView.root).
 * - Street: self-shop facade base + customizable facade overlays + wholesale storefront + frontage props
 *   (TownProp_* sorted with characters) + real door highlight/small context prompt.
 * - Interiors: real return door overlay at the door position (shop / market).
 * - Never reads/writes gameplay state; layout snapshot only decides which exterior sprite to show.
 * - Missing sprites fall back to programmatic pixel blocks/labels so the map remains playable.
 */
export class TownPresentationView {
  private readonly nodes: Node[] = [];
  private readonly highlightNode: Node;
  private readonly highlightGraphics: Graphics;
  private readonly promptNode: Node;
  private readonly promptGraphics: Graphics;
  private readonly promptLabel: Label;
  private currentRegion: RegionDefinition | null = null;
  private currentSignature = "";
  private currentNearbyDoor: string | null = null;
  private destroyed = false;

  public constructor(
    private readonly parent: Node,
    private readonly art: PixelArtLibrary | null = null,
  ) {
    this.highlightNode = new Node(`${TOWN_UPPER_PREFIX}DoorHighlight`);
    this.highlightNode.layer = parent.layer;
    this.highlightNode.parent = parent;
    this.highlightNode.addComponent(UITransform);
    this.highlightGraphics = this.highlightNode.addComponent(Graphics);
    this.highlightNode.active = false;

    this.promptNode = new Node(`${TOWN_UPPER_PREFIX}DoorPrompt`);
    this.promptNode.layer = parent.layer;
    this.promptNode.parent = parent;
    this.promptNode.addComponent(UITransform).setContentSize(260, 34);
    this.promptGraphics = this.promptNode.addComponent(Graphics);
    const labelNode = new Node("TownDoorPromptLabel");
    labelNode.layer = parent.layer;
    labelNode.parent = this.promptNode;
    labelNode.addComponent(UITransform).setContentSize(250, 26);
    this.promptLabel = labelNode.addComponent(Label);
    this.promptLabel.fontSize = 17;
    this.promptLabel.lineHeight = 24;
    this.promptLabel.useSystemFont = true;
    this.promptLabel.fontFamily = "Arial";
    this.promptLabel.color = new Color(255, 249, 236, 255);
    this.promptLabel.horizontalAlign = Label.HorizontalAlign.CENTER;
    this.promptLabel.verticalAlign = Label.VerticalAlign.CENTER;
    this.promptLabel.overflow = Label.Overflow.SHRINK;
    this.promptLabel.enableOutline = false;
    this.promptNode.active = false;
  }

  /**
   * @param nearbyDoorId door currently within interaction range (for highlight/small prompt)
   * @param layoutSnapshot runtime.storeLayout renderable snapshot (committed or draft preview)
   */
  private checkoutDeviceRendered=false;
  public isCheckoutDeviceRendered():boolean{return this.checkoutDeviceRendered;}
  public sync(
    region: RegionDefinition,
    nearbyDoorId: string | null,
    layoutSnapshot: unknown,
    invalidInstanceIds: ReadonlySet<string> = new Set<string>(),
    layoutDefinition?: StoreLayoutDefinition,
    checkoutDeviceInstalled=false,
    restSpace:BackroomRestValidated|null=null,
  ): void {
    if (this.destroyed || !this.parent.isValid) return;
    const state = resolveTownExteriorRenderState(layoutSnapshot);
    // TASK-011E：室内模块（shops_floor）独立解析；切场景/草稿预览变化时与外部状态一同驱动重建。
    const interiorState = region.id === "scene_shop" ? resolveShopInteriorRenderState(layoutSnapshot, layoutDefinition) : null;
    const invalidSignature = Array.from(invalidInstanceIds).sort().join(",");
    // 封闭区属于正式有效区域，纯扩建不会改变模块签名；必须在确认后驱动画面重建。
    const closedAreaSignature = region.obstacles
      .filter((obstacle) => obstacle.id.startsWith("closed_"))
      .map(({ id, x, y, width, height }) => `${id}:${x},${y},${width},${height}`)
      .sort().join(";");
    const signature = `${region.id}|${townExteriorRenderSignature(state)}|${interiorState?.signature ?? ""}|${invalidSignature}|${closedAreaSignature}|${checkoutDeviceInstalled?"qr-installed":""}|${restSpace?.restFacilities.map(f=>f.instance.id).join(",")??""}|${JSON.stringify(layoutDefinition?.flexibleBackroomPlan??null)}`;
    if (this.currentRegion?.id !== region.id || signature !== this.currentSignature) {
      // Derive visible service and seating markers only on layout/region rebuild, never per frame.
      const foodSpace = region.id==="scene_shop" && layoutDefinition?.preparedFoodMode==="food-v1"
        && interiorState?.modules.some(m=>m.catalogId.includes("_hot_food")||m.catalogId.startsWith("deco_dining_"))
        ? resolvePreparedFoodSpace(layoutSnapshot as StoreLayoutSnapshot, layoutDefinition) : undefined;
      this.rebuild(region, state, invalidInstanceIds, interiorState, foodSpace,checkoutDeviceInstalled,layoutDefinition,restSpace);
      this.currentRegion = region;
      this.currentSignature = signature;
    }
    this.currentNearbyDoor = nearbyDoorId;
    this.updateDoorGuidance(region, nearbyDoorId);
    applyWorldDepthOrder(this.parent.children);
  }

  public get nearbyDoorId(): string | null {
    return this.currentNearbyDoor;
  }

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    for (const node of this.nodes) if (node.isValid) node.destroy();
    this.nodes.length = 0;
    if (this.highlightNode.isValid) this.highlightNode.destroy();
    if (this.promptNode.isValid) this.promptNode.destroy();
  }

  private doorsOf(region: RegionDefinition): readonly TownDoorLite[] {
    return ((region as unknown as { doors?: readonly TownDoorLite[] }).doors ?? []) as readonly TownDoorLite[];
  }

  private addNode(node: Node): Node {
    this.nodes.push(node);
    return node;
  }

  private addSprite(name: string, artKey: string, rect: TownRect, fallback: (g: Graphics, rect: TownRect, labelNode: Node) => void, parent: Node = this.parent, offsetToCenter = true): Node {
    const node = this.addNode(new Node(name));
    node.layer = this.parent.layer;
    node.parent = parent;
    node.addComponent(UITransform).setContentSize(rect.width, rect.height);
    if (offsetToCenter) node.setPosition(rect.x + rect.width / 2, rect.y + rect.height / 2, 0);
    const frame = this.art?.getTownSprite(artKey) ?? null;
    if (frame !== null) {
      const sprite = node.addComponent(Sprite);
      sprite.sizeMode = Sprite.SizeMode.CUSTOM;
      sprite.type = Sprite.Type.SIMPLE;
      sprite.spriteFrame = frame;
      return node;
    }
    const g = node.addComponent(Graphics);
    fallback(g, rect, node);
    return node;
  }

  private rebuild(
    region: RegionDefinition,
    state: TownExteriorRenderState,
    invalidInstanceIds: ReadonlySet<string> = new Set<string>(),
    interiorState: ShopInteriorRenderState | null = null,
    foodSpace?: PreparedFoodSpace,
    checkoutDeviceInstalled=false,
    layoutDefinition?:StoreLayoutDefinition,
    restSpace:BackroomRestValidated|null=null,
  ): void {
    for (const node of this.nodes) if (node.isValid) node.destroy();
    this.nodes.length = 0;
    this.checkoutDeviceRendered=false;
    if (region.id === "scene_old_street") this.buildStreet(region, state, invalidInstanceIds);
    else if (region.id === "scene_shop") {
      if (isShopIsoRoot(this.parent)) this.buildIsoInterior(region, interiorState, invalidInstanceIds, foodSpace,checkoutDeviceInstalled,layoutDefinition,restSpace);
      else {
        this.buildInteriorLayout(region, interiorState, invalidInstanceIds);
        this.buildInteriorDoor(region, "shop_to_street", TOWN_ART.returnShop, "wood");
      }
    }
    else if (region.id === "scene_market") this.buildInteriorDoor(region, "market_to_street", TOWN_ART.returnMarket, "shutter");
    // Keep overlay guidance nodes last so they render above the rebuilt layers.
    this.highlightNode.setSiblingIndex(this.parent.children.length - 1);
    this.promptNode.setSiblingIndex(this.parent.children.length - 1);
    applyWorldDepthOrder(this.parent.children);
  }

  private buildStreet(region: RegionDefinition, state: TownExteriorRenderState, invalidInstanceIds: ReadonlySet<string> = new Set<string>()): void {
    // --- storefront bases (background layer, behind characters) ---
    this.addSprite(`${TOWN_BASE_PREFIX}ShopFacade`, TOWN_ART.shopBase, { x: 544, y: 896, width: 320, height: 192 }, (g, r) => {
      g.fillColor = CREAM; g.rect(r.x, r.y, r.width, r.height); g.fill();
      g.fillColor = WOOD; g.rect(r.x, r.y + r.height - 28, r.width, 28); g.fill();
      g.fillColor = TEAL; g.rect(r.x + 16, r.y + 82, 64, 64); g.fill(); g.rect(r.x + 240, r.y + 82, 64, 64); g.fill();
      g.fillColor = DARK_WOOD; g.rect(r.x + 136, r.y, 48, 80); g.fill();
      g.fillColor = WOOD; g.rect(r.x, r.y, r.width, 8); g.fill();
    });
    for (const slotId of ["window_left", "window_right"] as const) {
      const slot = TOWN_FACADE_SLOTS.find((item) => item.slotId === slotId)!;
      const artKey = facadeSlotArtKey(slotId, state.facadeSelections[slotId]);
      if (artKey === null) continue;
      this.addSprite(`${TOWN_BASE_PREFIX}${slotId}`, artKey, slot.rect, (g, r) => {
        g.fillColor = new Color(165, 205, 205, 255); g.rect(r.x + 4, r.y + 4, r.width - 8, r.height - 8); g.fill();
      });
    }
    {
      const matSlot = TOWN_FACADE_SLOTS.find((item) => item.slotId === "door_mat")!;
      const matKey = facadeSlotArtKey("door_mat", state.facadeSelections.door_mat);
      if (matKey !== null) {
        this.addSprite(`${TOWN_BASE_PREFIX}ShopDoorMat`, matKey, matSlot.rect, (g, r) => {
          g.fillColor = TEAL; g.rect(r.x, r.y, r.width, r.height); g.fill();
          g.strokeColor = GOLD; g.lineWidth = 1; g.rect(r.x + 1, r.y + 1, r.width - 2, r.height - 2); g.stroke();
        });
      }
    }
    // Wholesale storefront (whole facade baked in its sprite; door is part of the art).
    const wholesale = this.addSprite(`${TOWN_BASE_PREFIX}Wholesale`, TOWN_ART.wholesale, { x: 1184, y: 416, width: 384, height: 224 }, (g, r) => {
      g.fillColor = new Color(126, 108, 92, 255); g.rect(r.x, r.y, r.width, r.height); g.fill();
      g.fillColor = new Color(86, 68, 58, 255); g.rect(r.x, r.y + r.height - 20, r.width, 20); g.fill();
      g.fillColor = DARK_WOOD; g.rect(r.x + 132, r.y, 64, 80); g.fill();
      g.fillColor = WOOD; g.rect(r.x + 116, r.y + r.height - 58, 160, 30); g.fill();
    });

    this.addSignText(wholesale, "小镇批发部", -17, 54, 136, 30, new Color(30, 68, 63), CREAM);

    // --- facade upper overlays (above characters: door frame, sign, awning, lamp) ---
    this.addSprite(`${TOWN_UPPER_PREFIX}ShopDoor`, TOWN_ART.shopDoor, { x: 680, y: 896, width: 48, height: 80 }, (g, r) => {
      g.fillColor = DARK_WOOD; g.rect(r.x, r.y, r.width, r.height); g.fill();
      g.fillColor = new Color(140, 196, 196, 255); g.rect(r.x + 7, r.y + 34, r.width - 14, r.height - 40); g.fill();
      g.fillColor = GOLD; g.circle(r.x + r.width - 9, r.y + 28, 2.5); g.fill();
    });
    {
      const slot = TOWN_FACADE_SLOTS.find((item) => item.slotId === "signboard")!;
      const artKey = facadeSlotArtKey("signboard", state.facadeSelections.signboard);
      if (artKey !== null) {
        const node = this.addSprite(`${TOWN_UPPER_PREFIX}ShopSign`, artKey, slot.rect, (g, r) => {
          g.fillColor = INK; g.rect(r.x, r.y, r.width, r.height); g.fill();
          g.strokeColor = GOLD; g.lineWidth = 2; g.rect(r.x + 1, r.y + 1, r.width - 2, r.height - 2); g.stroke();
        });
        const light = artKey === TOWN_ART.signLightbox;
        const background = light ? CREAM : artKey === TOWN_ART.signCloth ? new Color(145, 55, 43) : DARK_WOOD;
        this.addSignText(node, "小城杂货", 0, 0, 118, 26, background, light ? INK : GOLD);
      }
    }
    {
      const slot = TOWN_FACADE_SLOTS.find((item) => item.slotId === "awning")!;
      const artKey = facadeSlotArtKey("awning", state.facadeSelections.awning);
      if (artKey !== null) {
        this.addSprite(`${TOWN_UPPER_PREFIX}ShopAwning`, artKey, slot.rect, (g, r) => {
          const stripe = 16;
          for (let i = 0; i < Math.ceil(r.width / stripe); i += 1) {
            g.fillColor = i % 2 === 0 ? new Color(165, 72, 58, 255) : CREAM;
            g.rect(r.x + i * stripe, r.y, Math.min(stripe, r.width - i * stripe), r.height); g.fill();
          }
          g.fillColor = new Color(112, 44, 38, 255); g.rect(r.x, r.y + r.height - 6, r.width, 6); g.fill();
        });
      }
    }
    {
      const slot = TOWN_FACADE_SLOTS.find((item) => item.slotId === "doorlamp")!;
      const artKey = facadeSlotArtKey("doorlamp", state.facadeSelections.doorlamp);
      if (artKey !== null) {
        this.addSprite(`${TOWN_UPPER_PREFIX}ShopLamp`, artKey, slot.rect, (g, r) => {
          g.fillColor = new Color(255, 214, 128, 255); g.circle(r.x + r.width / 2, r.y + r.height / 2, 11); g.fill();
          g.fillColor = new Color(165, 72, 58, 255); g.rect(r.x + r.width / 2 - 7, r.y + r.height - 10, 14, 5); g.fill();
        });
      }
    }

    // --- customizable forecourt props (sorted with characters by y) ---
    for (const module of state.frontageModules) {
      const entry = frontageCatalogEntry(module.catalogId);
      const rect = frontageModuleRect(module);
      if (entry === null || rect === null) continue;
      const propNode = this.addNode(new Node(`${TOWN_PROP_PREFIX}${module.id}`));
      propNode.layer = this.parent.layer;
      propNode.parent = this.parent;
      propNode.addComponent(UITransform).setContentSize(rect.width, rect.height);
      // Sort anchor = footprint bottom-center (same y convention as character foot positions).
      propNode.setPosition(rect.x + rect.width / 2, rect.y, 0);
      const frame = this.art?.getTownSprite(entry.artKey) ?? null;
      if (frame !== null) {
        const child = new Node("Sprite");
        child.layer = this.parent.layer;
        child.parent = propNode;
        child.addComponent(UITransform).setContentSize(rect.width, rect.height);
        child.setPosition(0, rect.height / 2, 0);
        const sprite = child.addComponent(Sprite);
        sprite.sizeMode = Sprite.SizeMode.CUSTOM;
        sprite.type = Sprite.Type.SIMPLE;
        sprite.spriteFrame = frame;
      } else {
        const child = new Node("Fallback");
        child.layer = this.parent.layer;
        child.parent = propNode;
        child.addComponent(UITransform).setContentSize(rect.width, rect.height);
        child.setPosition(0, rect.height / 2, 0);
        const g = child.addComponent(Graphics);
        this.drawFallbackProp(g, rect.width, rect.height, module.catalogId);
      }
      if (invalidInstanceIds.has(module.id)) {
        // TASK-012D：非法预览（挡门净空/越界/重叠）用红色覆盖/描边提示，不落盘。
        const invalidNode = new Node("InvalidPreview");
        invalidNode.layer = this.parent.layer;
        invalidNode.parent = propNode;
        invalidNode.addComponent(UITransform).setContentSize(rect.width, rect.height);
        invalidNode.setPosition(0, rect.height / 2, 0);
        const ig = invalidNode.addComponent(Graphics);
        ig.fillColor = new Color(226, 72, 61, 90);
        ig.strokeColor = new Color(255, 108, 92, 255);
        ig.lineWidth = 2.5;
        ig.roundRect(-rect.width / 2 - 2, -rect.height / 2 - 2, rect.width + 4, rect.height + 4, 5);
        ig.fill();
        ig.stroke();
        ig.strokeColor = new Color(255, 198, 188, 220);
        ig.lineWidth = 1.5;
        ig.moveTo(-rect.width / 2, -rect.height / 2); ig.lineTo(rect.width / 2, rect.height / 2);
        ig.moveTo(-rect.width / 2, rect.height / 2); ig.lineTo(rect.width / 2, -rect.height / 2);
        ig.stroke();
      }
    }
  }

  private addSignText(parent: Node, text: string, x: number, y: number, width: number, height: number, background: Color, ink: Color): void {
    const plate = new Node("SignTextPlate");
    plate.layer = parent.layer;
    plate.parent = parent;
    plate.setPosition(x, y, 0);
    plate.addComponent(UITransform).setContentSize(width, height);
    const g = plate.addComponent(Graphics);
    g.fillColor = background;
    g.rect(-width / 2, -height / 2, width, height);
    g.fill();
    this.addFallbackLabel(plate, text, height - 6, ink, width - 4);
  }

  private addFallbackLabel(node: Node, text: string, size: number, color: Color, width: number): void {
    const labelNode = new Node("FallbackLabel");
    labelNode.layer = this.parent.layer;
    labelNode.parent = node;
    labelNode.addComponent(UITransform).setContentSize(width, size + 8);
    const label = labelNode.addComponent(Label);
    label.string = text;
    label.fontSize = size;
    label.lineHeight = size + 4;
    label.useSystemFont = true;
    label.fontFamily = "Arial";
    label.color = color;
    label.horizontalAlign = Label.HorizontalAlign.CENTER;
    label.verticalAlign = Label.VerticalAlign.CENTER;
    label.overflow = Label.Overflow.SHRINK;
  }

  private drawFallbackProp(g: Graphics, width: number, height: number, catalogId: string): void {
    const left = -width / 2;
    if (catalogId === "ext_bench") {
      g.fillColor = WOOD; g.rect(left, 4, width, 8); g.fill();
      g.fillColor = DARK_WOOD; g.rect(left + 4, 0, 5, 8); g.fill(); g.rect(left + width - 9, 0, 5, 8); g.fill();
      g.fillColor = new Color(170, 112, 68, 255); g.rect(left, 16, width, 7); g.fill();
      return;
    }
    if (catalogId === "ext_bike") {
      g.strokeColor = INK; g.lineWidth = 2.5;
      g.circle(left + 12, 10, 9); g.stroke(); g.circle(left + width - 12, 10, 9); g.stroke();
      g.lineWidth = 2; g.moveTo(left + 12, 10); g.lineTo(left + 24, 24); g.lineTo(left + width - 20, 24); g.lineTo(left + width - 12, 10); g.stroke();
      return;
    }
    if (catalogId === "ext_drink_barrel") {
      g.fillColor = new Color(77, 133, 155, 255); g.roundRect(left + 2, 0, width - 4, height - 4, 5); g.fill();
      g.fillColor = GOLD; g.rect(left + 2, height - 17, width - 4, 5); g.fill();
      return;
    }
    if (catalogId === "ext_menu_board") {
      g.fillColor = DARK_WOOD; g.rect(left + 4, 0, width - 8, height - 2); g.fill();
      g.fillColor = INK; g.rect(left + 7, 12, width - 14, height - 22); g.fill();
      g.fillColor = GOLD; g.rect(left + 10, height - 22, width - 20, 2); g.fill();
      return;
    }
    // potted plant / flower
    g.fillColor = new Color(155, 88, 62, 255); g.roundRect(left + 5, 0, width - 10, 16, 3); g.fill();
    g.fillColor = LEAF; g.circle(left + width / 2 - 5, 24, 10); g.fill(); g.circle(left + width / 2 + 5, 30, 11); g.fill(); g.circle(left + width / 2, 38, 9); g.fill();
    if (catalogId === "ext_pot_flower") {
      g.fillColor = new Color(255, 190, 196, 255); g.circle(left + width / 2 - 4, 36, 4); g.fill(); g.circle(left + width / 2 + 6, 32, 4); g.fill();
    }
  }

  // ---------------------------------------------------------------------------------------------
  // TASK-011B/E — 室内模块化渲染（干净底图 + 货架/装饰按布局快照绘制 + 动态名牌 + 非法红显）
  // ---------------------------------------------------------------------------------------------

  /** Actual hit/collision rectangles, not baked sprite bounds; preview candidate comes from layout draft. */
  private buildIsoInterior(region: RegionDefinition, state: ShopInteriorRenderState | null, invalid: ReadonlySet<string>, foodSpace?:PreparedFoodSpace,checkoutDeviceInstalled=false,definition?:StoreLayoutDefinition,restSpace:BackroomRestValidated|null=null): void {
    const flexible=definition!==undefined&&isFlexibleBackroom(definition),backroom=definition!==undefined&&(isControlledBackroom(definition)||flexible);
    if(backroom&&definition){this.buildBackroom(definition,restSpace);if(flexible)this.buildFlexibleRest(restSpace);else if(isControlledBackroomRest(definition))this.buildRestChair(definition,restSpace);}
    for (const obstacle of region.obstacles) {
      if(backroom&&(obstacle.id.startsWith("warehouse_")||(!flexible&&obstacle.id.startsWith("closed_"))))continue;
      if (obstacle.kind === "counter" || obstacle.kind === "storage") {
        const terminal=obstacle.kind==="counter"&&checkoutDeviceInstalled;
        this.addNode(addIsoProp(this.parent, TOWN_PROP_PREFIX + obstacle.id, obstacle, obstacle.kind, obstacle.id+(terminal?":qr-installed":"")));
        if(terminal)this.checkoutDeviceRendered=true;
        this.addIsoLabel(obstacle.id, obstacle.displayName ?? "", obstacle.x + obstacle.width / 2, obstacle.y + obstacle.height / 2, shopPropHeight(obstacle.kind, obstacle.id) + 10);
      } else if (obstacle.id.startsWith("closed_")) {
        const closed = this.addNode(new Node(TOWN_BASE_PREFIX + obstacle.id));
        closed.layer = this.parent.layer; closed.parent = this.parent;
        isoGroundRect(closed.addComponent(Graphics), obstacle, new Color(96,111,100), new Color(63,72,64), 2);
        this.addIsoLabel(obstacle.id, "待扩建", obstacle.x + obstacle.width / 2, obstacle.y + obstacle.height / 2, 0);
      }
    }
    for (const module of state?.modules ?? []) {
      const node = this.addNode(addIsoProp(this.parent, (module.layer === "floor" ? TOWN_BASE_PREFIX : TOWN_PROP_PREFIX) + module.id, module.rect, module.kind, module.artKey));
      if (invalid.has(module.id)) {
        const red = this.addNode(new Node(TOWN_UPPER_PREFIX + "Invalid_" + module.id));
        red.layer = this.parent.layer; red.parent = this.parent;
        isoGroundRect(red.addComponent(Graphics), module.rect, new Color(210,76,58,90), new Color(255,106,90), 2);
      }
      if (module.kind === "shelf" || module.catalogId.startsWith("deco_dining_")) this.addIsoLabel(module.id, module.displayName, module.rect.x + module.rect.width / 2, module.rect.y + module.rect.height / 2, shopPropHeight(module.kind, module.artKey) + 9);
      void node;
    }
    // Mark real available geometry positions: these are walkable resource slots, not additional solid obstacles.
    for(const seat of foodSpace?.seats??[]){
      const mark=this.addNode(new Node(TOWN_BASE_PREFIX+"DiningSeat_"+seat.id));mark.layer=this.parent.layer;mark.parent=this.parent;
      isoGroundRect(mark.addComponent(Graphics),{x:seat.position.x-12,y:seat.position.y-12,width:24,height:24},
        new Color(97,136,122,155),new Color(62,99,84),1.5);
    }
    for(const station of foodSpace?.stations??[]){
      const ports=[{id:"order",p:station.orderPoint,color:new Color(54,149,122,155)},{id:"pickup",p:station.pickupPoint,color:new Color(234,177,72,180)},{id:"worker",p:station.workerPoint,color:new Color(100,160,220,150)}];
      for(const port of ports){
        const mark=this.addNode(new Node(TOWN_BASE_PREFIX+"FoodPort_"+station.id+"_"+port.id));mark.layer=this.parent.layer;mark.parent=this.parent;
        isoGroundRect(mark.addComponent(Graphics),{x:port.p.x-9,y:port.p.y-9,width:18,height:18},port.color,new Color(55,65,53),1);
      }
    }
    const door = this.doorsOf(region).find(o => o.id === "shop_to_street");
    if (door !== undefined) {
      const threshold = this.addNode(new Node(TOWN_BASE_PREFIX + "IsoDoor"));
      threshold.layer = this.parent.layer; threshold.parent = this.parent;
      // Keep the actual door anchor for interaction; the opening in the south cutaway wall is visual.
      isoGroundRect(threshold.addComponent(Graphics), {x:door.x-door.width/2,y:door.y-door.height/2,width:door.width,height:door.height}, new Color(90,143,115,125), new Color(68,111,91), 2);
      this.addIsoLabel("IsoDoor", "出口", door.x, door.y-32, 0);
    }
  }
  private buildBackroom(definition:StoreLayoutDefinition,space:BackroomRestValidated|null):void {
    const result=deriveBackroomPartition(definition.defaultLayout,definition,definition.flexibleBackroomPlan?.zoning??BACKROOM_FIXED_ZONING);if(!result.ok)return;
    const p=result.partition;
    for(const wall of definition.fixedRegions.filter(r=>r.id.startsWith("prototype_partition_"))){
      // Short cutaway wall on the actual collision footprint, sorted with actors.
      this.addNode(addIsoProp(this.parent,TOWN_PROP_PREFIX+wall.id,wall.rect,"wall",wall.id));
    }
    const threshold=this.addNode(new Node(TOWN_BASE_PREFIX+"BackroomDoor"));threshold.layer=this.parent.layer;threshold.parent=this.parent;
    isoGroundRect(threshold.addComponent(Graphics),p.doorRect,new Color(67,143,121),new Color(42,100,87),2);
    this.addIsoLabel("BackroomDoor","后仓门",p.doorRect.x+p.doorRect.width/2,p.boundaryY+40,0);
    for(const rack of definition.flexibleBackroomPlan?.racks??BACKROOM_FIXED_RACKS){const fixture=definition.fixedRegions.find(r=>r.id===rack.id);if(!fixture)continue;
      this.addNode(addIsoProp(this.parent,TOWN_PROP_PREFIX+fixture.id,fixture.rect,"storage",fixture.id));
      const name=rack.kind==="base40"?"取货架 · 40":rack.kind==="small40"?"小仓架 · 40":"大仓架 · 80";
      this.addIsoLabel(fixture.id,name,fixture.rect.x+fixture.rect.width/2,fixture.rect.y+fixture.rect.height/2,46);
      if(fixture.accessPoint){const a=fixture.accessPoint,mark=this.addNode(new Node(TOWN_BASE_PREFIX+"BackroomLoading"));mark.layer=this.parent.layer;mark.parent=this.parent;
        isoGroundRect(mark.addComponent(Graphics),{x:a.x-18,y:a.y-18,width:36,height:36},new Color(225,182,82,140),new Color(170,118,56),2);
        this.addIsoLabel("BackroomLoading","装箱 E",a.x,a.y,4);
      }
    }
    this.addIsoLabel("BackroomZone","员工后仓 · 顾客止步",p.rearRect.x+p.rearRect.width*.45,p.rearRect.y+p.rearRect.height*.55,0);
  }
  private buildFlexibleRest(space:BackroomRestValidated|null):void{
    for(const f of space?.restFacilities??[]){
      this.addNode(addIsoProp(this.parent,TOWN_PROP_PREFIX+f.instance.id,f.rect,"rest_chair",f.instance.id));
      this.addIsoLabel(f.instance.id,f.catalog.name+" · "+f.catalog.slots+" 位",f.rect.x+f.rect.width/2,f.rect.y+f.rect.height/2,34);
      for(const slot of f.slots){
        const mark=this.addNode(new Node(TOWN_BASE_PREFIX+"RestSlot_"+slot.slotId));mark.layer=this.parent.layer;mark.parent=this.parent;
        isoGroundRect(mark.addComponent(Graphics),{x:slot.position.x-14,y:slot.position.y-14,width:28,height:28},new Color(107,162,130,150),new Color(49,110,83),2);
      }
    }
  }
  private buildRestChair(definition:StoreLayoutDefinition,space:BackroomRestValidated|null):void{
    const f=space?.restFacilities[0],slot=space?.restSlots[0],grid=definition.interiorPlacementGrid;if(!grid)return;
    if(f&&slot){
      this.addNode(addIsoProp(this.parent,TOWN_PROP_PREFIX+f.instance.id,f.rect,"rest_chair",f.instance.id));
      const mark=this.addNode(new Node(TOWN_BASE_PREFIX+"RestChairSlot"));mark.layer=this.parent.layer;mark.parent=this.parent;
      isoGroundRect(mark.addComponent(Graphics),{x:slot.position.x-14,y:slot.position.y-14,width:28,height:28},new Color(107,162,130,150),new Color(49,110,83),2);
      this.addIsoLabel("RestChair","休息椅 · 1 位",f.rect.x+f.rect.width/2,f.rect.y+f.rect.height/2,34);
    }else{
      const c=grid.cellSize,r={x:grid.origin.x+CONTROLLED_REST_CHAIR.col*c,y:grid.origin.y+CONTROLLED_REST_CHAIR.row*c,width:c,height:c};
      const mark=this.addNode(new Node(TOWN_BASE_PREFIX+"RestChairBay"));mark.layer=this.parent.layer;mark.parent=this.parent;
      isoGroundRect(mark.addComponent(Graphics),r,new Color(238,187,92,85),new Color(182,133,63),2);
      this.addIsoLabel("RestChairBay","休息椅预留位",r.x+r.width/2,r.y+r.height/2,0);
    }
  }
  private addIsoLabel(id:string,text:string,x:number,y:number,height:number):void{
    const node=this.addNode(new Node("TownLabel_" + id + "_label"));
    node.layer=this.parent.layer;node.parent=this.parent;node.addComponent(UITransform).setContentSize(180,24);
    const point=projectShopPoint(x,y);node.setPosition(point.x,point.y+height,0);
    const label=node.addComponent(Label);label.string=text;label.fontSize=15;label.lineHeight=18;label.color=CREAM;label.enableOutline=true;label.outlineColor=INK;label.outlineWidth=2;
    label.useSystemFont=true;label.fontFamily="Arial";label.horizontalAlign=Label.HorizontalAlign.CENTER;label.verticalAlign=Label.VerticalAlign.CENTER;
  }

  private buildInteriorLayout(
    region: RegionDefinition,
    state: ShopInteriorRenderState | null,
    invalidInstanceIds: ReadonlySet<string>,
  ): void {
    if (state === null) return;
    const worldWidth = region.gridWidth * region.tileSize;
    const worldHeight = region.gridHeight * region.tileSize;
    const cleanBase = this.art?.getCleanShopBase() ?? null;
    if (cleanBase !== null) {
      // 用无烘焙货架的干净底图覆盖旧场景底图（同一世界坐标，无缩放）；缺图时保留旧底图兜底。
      const baseNode = this.addNode(new Node(`${TOWN_BASE_PREFIX}ShopInteriorBase`));
      baseNode.layer = this.parent.layer;
      baseNode.parent = this.parent;
      baseNode.addComponent(UITransform).setContentSize(worldWidth, worldHeight);
      baseNode.setPosition(worldWidth / 2, worldHeight / 2, 0);
      const baseSprite = baseNode.addComponent(Sprite);
      baseSprite.sizeMode = Sprite.SizeMode.CUSTOM;
      baseSprite.type = Sprite.Type.SIMPLE;
      baseSprite.spriteFrame = cleanBase;
    }
    for (const wall of region.obstacles.filter(o => o.id.startsWith("closed_"))) {
      const node = this.addNode(new Node(TOWN_PROP_PREFIX + wall.id));
      node.layer = this.parent.layer;
      node.parent = this.parent;
      node.setPosition(wall.x, wall.y, 0);
      const g = node.addComponent(Graphics);
      const { width, height } = wall;
      g.fillColor = new Color(42, 53, 57); g.rect(0,0,width,height); g.fill();
      for (let x = 3; x < width; x += 16) {
        g.fillColor = new Color(61, 78, 78); g.rect(x,6,12,height-12); g.fill();
      }
      g.fillColor = new Color(139,87,47); g.rect(0,0,width,9); g.rect(0,height-9,width,9); g.fill();
      g.fillColor = new Color(33,42,44); g.roundRect(12,height/2-19,width-24,38,6); g.fill();
      const title = new Node("ClosedArea"); title.layer = node.layer; title.parent = node;
      title.setPosition(width/2,height/2,0);
      const label = title.addComponent(Label); label.fontSize = 20; label.lineHeight = 25;
      label.color = new Color(255,220,147); label.string = "北区 · 待扩建";
    }
    for (const module of state.modules) {
      if (module.layer === "floor") this.addInteriorFloorModule(module, invalidInstanceIds);
      else this.addInteriorPropModule(module, invalidInstanceIds);
      if (module.kind === "shelf") this.addInteriorShelfLabel(module);
    }
  }

  private addInteriorFloorModule(module: ShopInteriorModuleVisual, invalidInstanceIds: ReadonlySet<string>): void {
    const rect = module.rect;
    const node = this.addNode(new Node(`${TOWN_BASE_PREFIX}${module.id}`));
    node.layer = this.parent.layer;
    node.parent = this.parent;
    node.addComponent(UITransform).setContentSize(rect.width, rect.height);
    node.setPosition(rect.x + rect.width / 2, rect.y + rect.height / 2, 0);
    const frame = this.art?.getShopModuleSprite(module.artKey) ?? null;
    if (frame !== null) {
      const sprite = node.addComponent(Sprite);
      sprite.sizeMode = Sprite.SizeMode.CUSTOM;
      sprite.type = Sprite.Type.SIMPLE;
      sprite.spriteFrame = frame;
    } else {
      this.drawInteriorModuleFallback(node, rect.width, rect.height, module);
    }
    if (invalidInstanceIds.has(module.id)) this.addInvalidInteriorOverlay(node, rect.width, rect.height);
  }

  private addInteriorPropModule(module: ShopInteriorModuleVisual, invalidInstanceIds: ReadonlySet<string>): void {
    const rect = module.rect;
    const propNode = this.addNode(new Node(`${TOWN_PROP_PREFIX}${module.id}`));
    propNode.layer = this.parent.layer;
    propNode.parent = this.parent;
    propNode.addComponent(UITransform).setContentSize(rect.width, rect.height);
    // 与角色相同的脚底锚点：排序 y = 占地底边；贴图中心上移半高。
    propNode.setPosition(rect.x + rect.width / 2, rect.y, 0);
    const child = new Node("Visual");
    child.layer = this.parent.layer;
    child.parent = propNode;
    child.addComponent(UITransform).setContentSize(rect.width, rect.height);
    child.setPosition(0, rect.height / 2, 0);
    const frame = this.art?.getShopModuleSprite(module.artKey) ?? null;
    if (frame !== null) {
      const sprite = child.addComponent(Sprite);
      sprite.sizeMode = Sprite.SizeMode.CUSTOM;
      sprite.type = Sprite.Type.SIMPLE;
      sprite.spriteFrame = frame;
    } else {
      this.drawInteriorModuleFallback(child, rect.width, rect.height, module);
    }
    if (invalidInstanceIds.has(module.id)) this.addInvalidInteriorOverlay(child, rect.width, rect.height);
  }

  private drawInteriorModuleFallback(node: Node, width: number, height: number, module: ShopInteriorModuleVisual): void {
    const g = node.getComponent(Graphics) ?? node.addComponent(Graphics);
    const left = -width / 2;
    const bottom = -height / 2;
    if (module.kind === "shelf") {
      g.fillColor = new Color(112, 71, 37, 255); g.roundRect(left, bottom, width, height, 5); g.fill();
      g.fillColor = new Color(73, 47, 32, 255); g.rect(left + 2, bottom + 2, width - 4, 8); g.fill();
      g.fillColor = new Color(214, 168, 102, 255);
      for (let i = 0; i < 5; i += 1) g.rect(left + 8 + i * Math.max(16, (width - 16) / 5), bottom + 18, 10, 18);
      g.fill();
      return;
    }
    g.fillColor = new Color(43, 146, 120, 255); g.roundRect(left, bottom, width, height, 4); g.fill();
    g.strokeColor = new Color(241, 201, 109, 255); g.lineWidth = 2; g.roundRect(left + 1, bottom + 1, width - 2, height - 2, 4); g.stroke();
  }

  private addInvalidInteriorOverlay(node: Node, width: number, height: number): void {
    const invalid = new Node("InvalidPreview");
    invalid.layer = this.parent.layer;
    invalid.parent = node;
    invalid.addComponent(UITransform).setContentSize(width, height);
    invalid.setPosition(0, 0, 0);
    const ig = invalid.addComponent(Graphics);
    ig.fillColor = new Color(226, 72, 61, 90);
    ig.strokeColor = new Color(255, 108, 92, 255);
    ig.lineWidth = 2.5;
    ig.roundRect(-width / 2 - 2, -height / 2 - 2, width + 4, height + 4, 5);
    ig.fill(); ig.stroke();
    ig.strokeColor = new Color(255, 198, 188, 220);
    ig.lineWidth = 1.5;
    ig.moveTo(-width / 2, -height / 2); ig.lineTo(width / 2, height / 2);
    ig.moveTo(-width / 2, height / 2); ig.lineTo(width / 2, -height / 2);
    ig.stroke();
  }

  private addInteriorShelfLabel(module: ShopInteriorModuleVisual): void {
    const rect = module.rect;
    // 名称以 _label 结尾 → WorldDepthOrder 归入 label 层（在角色与模块之上）。
    const labelNode = this.addNode(new Node(`TownLabel_${module.id}_label`));
    labelNode.layer = this.parent.layer;
    labelNode.parent = this.parent;
    labelNode.addComponent(UITransform).setContentSize(240, 28);
    labelNode.setPosition(rect.x + rect.width / 2, rect.y + rect.height + 14, 0);
    const label = labelNode.addComponent(Label);
    label.string = module.displayName;
    label.fontSize = 20;
    label.lineHeight = 24;
    label.color = new Color(255, 248, 232, 255);
    label.enableOutline = true;
    label.outlineColor = new Color(46, 34, 28, 255);
    label.outlineWidth = 2;
    label.useSystemFont = true;
    label.fontFamily = "Arial";
    label.horizontalAlign = Label.HorizontalAlign.CENTER;
    label.verticalAlign = Label.VerticalAlign.CENTER;
    label.overflow = Label.Overflow.SHRINK;
  }

  private buildInteriorDoor(region: RegionDefinition, doorId: string, artKey: string, fallback: "wood" | "shutter"): void {
    const door = this.doorsOf(region).find((candidate) => candidate.id === doorId);
    if (door === undefined) return;
    const rect = doorVisualRect(door);
    // Return door art is 64×80; anchor bottom at the visual rect bottom, centered horizontally.
    const drawRect: TownRect = { x: rect.x, y: rect.y, width: rect.width, height: Math.max(rect.height, 80) };
    this.addSprite(`${TOWN_UPPER_PREFIX}InteriorDoor_${doorId}`, artKey, drawRect, (g, r) => {
      if (fallback === "shutter") {
        g.fillColor = new Color(119, 129, 135, 255); g.rect(r.x, r.y, r.width, r.height); g.fill();
        g.strokeColor = new Color(72, 84, 92, 255); g.lineWidth = 2;
        for (let y = r.y + 6; y < r.y + r.height - 4; y += 8) { g.moveTo(r.x + 4, y); g.lineTo(r.x + r.width - 4, y); }
        g.stroke();
      } else {
        g.fillColor = WOOD; g.rect(r.x, r.y, r.width, r.height); g.fill();
        g.fillColor = new Color(140, 196, 196, 255); g.rect(r.x + 8, r.y + 36, r.width - 16, r.height - 44); g.fill();
        g.strokeColor = DARK_WOOD; g.lineWidth = 3; g.rect(r.x + 2, r.y + 2, r.width - 4, r.height - 4); g.stroke();
        g.fillColor = GOLD; g.circle(r.x + r.width - 10, r.y + 30, 3); g.fill();
      }
    });
  }

  private updateDoorGuidance(region: RegionDefinition, nearbyDoorId: string | null): void {
    const doors = this.doorsOf(region);
    const door = nearbyDoorId === null ? undefined : doors.find((candidate) => candidate.id === nearbyDoorId);
    if (door === undefined) {
      this.highlightNode.active = false;
      this.promptNode.active = false;
      return;
    }
    const rect = doorVisualRect(door);
    this.highlightNode.active = true;
    const g = this.highlightGraphics;
    g.clear();
    g.fillColor = new Color(255, 221, 130, 34);
    g.strokeColor = GOLD;
    g.lineWidth = 3;
    if (isShopIsoRoot(this.parent)) {
      isoGroundRect(g, {x:door.x-door.width/2,y:door.y-door.height/2,width:door.width,height:door.height},new Color(255,221,130,70),GOLD,2);
    } else {
      g.roundRect(rect.x - 5, rect.y - 5, rect.width + 10, rect.height + 10, 6);
      g.fill(); g.stroke();
    }
    // little approach chevron on the standing point
    g.fillColor = new Color(255, 221, 130, 210);
    const doorPoint = isShopIsoRoot(this.parent) ? projectShopPoint(door.x,door.y) : {x:door.x,y:door.y};
    g.circle(doorPoint.x, doorPoint.y, 5); g.fill();
    g.strokeColor = INK; g.lineWidth = 1.5; g.circle(doorPoint.x, doorPoint.y, 8); g.stroke();

    const promptText = `E  ${door.prompt ?? `进入${door.displayName ?? "店铺"}`}`;
    this.promptLabel.string = promptText;
    const chars = Array.from(promptText).reduce((sum, ch) => sum + (ch.charCodeAt(0) > 0x2e7f ? 17 : 10), 0);
    const width = Math.max(120, Math.min(300, chars + 34));
    const height = 32;
    // Prompt sits on the player/approach side of the threshold (never over the signboard/facade art).
    let px = door.x;
    let py = rect.y + rect.height + 28;
    if (door.facing === "up") { px = door.x; py = door.y - 46; }
    else if (door.facing === "down") { px = door.x; py = door.y + 46; }
    else if (door.facing === "left") { px = door.x + 62; py = door.y; }
    else if (door.facing === "right") { px = door.x - 62; py = door.y; }
    this.promptNode.active = true;
    if(isShopIsoRoot(this.parent)) this.promptNode.setPosition(doorPoint.x,doorPoint.y-36,0);
    else this.promptNode.setPosition(px, py, 0);
    const pg = this.promptGraphics;
    pg.clear();
    pg.fillColor = new Color(23, 48, 68, 240);
    pg.strokeColor = GOLD;
    pg.lineWidth = 2;
    pg.roundRect(-width / 2, -height / 2, width, height, 10);
    pg.fill(); pg.stroke();
    this.promptLabel.node.getComponent(UITransform)?.setContentSize(width - 14, 26);
  }
}

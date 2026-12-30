import {
  Color,
  Graphics,
  Label,
  Node,
  Sprite,
  UITransform,
} from "cc";
import type { PlayerLocomotionState } from "../../application/world/PlayerMotionController";
import type { PlayerLocationSnapshot } from "../../application/world/PlayerLocationState";
import type { StoreLayoutDefinition } from "../../domain/layout/StoreLayoutTypes";
import type { RegionDefinition } from "../../domain/world/RegionDefinition";
import type { Direction, WorldPosition } from "../../domain/world/WorldPosition";
import { CharacterAnimationController } from "../animation/CharacterAnimationController";
import { projectedContact, type PlayerFootContactDirection, type WorldFootContactFrame } from "../animation/PlayerFootContact";
import { resolveWalkCycle } from "../animation/WalkCycle";
import { ACTIVE_PLAYER_GAIT_PROFILE, applyPlayerGaitProfile } from "../animation/PlayerGaitProfile";
import {
  PIXEL_ART_CELL_HEIGHT,
  PIXEL_ART_CELL_WIDTH,
  PIXEL_ART_DIRECTIONS,
  type PixelArtDirection,
  type PixelArtLibrary,
} from "../art/PixelArtLibrary";
import { PLAYER_APPEARANCE } from "../animation/CharacterAppearance";
import { PrototypeCharacterView, prototypeAppearanceEnabled } from "../animation/PrototypeCharacterView";
import { applyWorldDepthOrder } from "./WorldDepthOrder";
import { flagShopIsoRoot, isShopIsoRoot, setIsoActorFoot, viewPoint, shopScreenDirection, screenDirectionForGroundVector, SHOP_ISO_ACTOR_SCALE } from "./ShopIsoProjection";
import { drawIsoFloor } from "./ShopIsoArt";

const FLOOR = new Color(30, 41, 53, 255);
const BORDER = new Color(150, 170, 190, 255);
const EXIT_MARKER = new Color(105, 235, 165, 255);
const INTERACTION_MARKER = new Color(255, 215, 110, 255);
const LABEL_COLOR = new Color(255, 248, 232, 255);
const LABEL_OUTLINE = new Color(46, 34, 28, 255);
const PLAYER_COLOR = new Color(255, 214, 102, 255);
const PLAYER_TEXT = new Color(24, 30, 38, 255);

function obstacleColor(kind: string): Color {
  switch (kind) {
    case "wall": return new Color(96, 107, 122, 255);
    case "shelf": return new Color(162, 112, 68, 255);
    case "counter": return new Color(56, 140, 150, 255);
    case "storage": return new Color(76, 103, 168, 255);
    case "building": return new Color(76, 83, 98, 255);
    case "stall": return new Color(70, 135, 98, 255);
    case "supplier": return new Color(190, 150, 55, 255);
    default: return new Color(110, 115, 125, 255);
  }
}

function facingColumn(facing: Direction): number {
  const index = PIXEL_ART_DIRECTIONS.indexOf(facing as PixelArtDirection);
  return index >= 0 ? index : 0;
}

/**
 * 世界表现层（TASK-009A/D）。
 *
 * 有 PixelArtLibrary 时：整张原创像素场景图（1:1 world 像素）作底 + 8 方向 2 帧玩家精灵，
 * 仍用 RegionDefinition 的障碍/出口/交互点生成文字标签，不改变任何导航/碰撞/经营逻辑。
 * 美术资源缺失或单张加载失败时自动回退到 TASK-001 灰盒 Graphics，核心玩法不受影响。
 */
export class WorldView {
  public readonly root: Node;
  private readonly playerNode: Node;
  private readonly indicator: Graphics;
  private readonly art: PixelArtLibrary | null;
  private readonly playerPrototype: PrototypeCharacterView | null = null;
  private readonly playerSprite: Sprite | null;
  private readonly playerAnimator: CharacterAnimationController | null;
  private readonly playerRoot: Node;
  /** TASK-009F：“你”名牌提升到 root 标签层，随玩家位置更新，保证始终画在所有角色之上。 */
  private readonly playerLabel: Node;
  private lastPlayerX = 0;
  private lastPlayerY = 0;
  private playerCellKey = "";
  private lastIsoFacing: Direction | null = null;
  /** TASK-015B：只读诊断用的最近一次玩家步态 pose（不参与游戏逻辑/存档）。 */
  private lastPlayerPose: ReturnType<CharacterAnimationController["update"]> | null = null;

  public constructor(parent: Node, region: RegionDefinition, initialLocation: PlayerLocationSnapshot, art: PixelArtLibrary | null = null, layoutDefinition?:StoreLayoutDefinition) {
    this.art = art;
    const root = new Node("WorldView");
    root.layer = parent.layer;
    root.parent = parent;
    root.addComponent(UITransform);
    this.root = root;
    if (region.id === "scene_shop") flagShopIsoRoot(root);

    const width = region.gridWidth * region.tileSize;
    const height = region.gridHeight * region.tileSize;
    const sceneFrame = art?.getScene(region.id) ?? null;
    if (isShopIsoRoot(root)) {
      drawIsoFloor(this.createGraphicsNode("MapGraphics", root), region, layoutDefinition);
    } else if (sceneFrame !== null && art !== null) {
      const background = new Node("PixelSceneBackground");
      background.layer = root.layer;
      background.parent = root;
      background.addComponent(UITransform).setContentSize(width, height);
      background.setPosition(width / 2, height / 2, 0);
      const backgroundSprite = background.addComponent(Sprite);
      backgroundSprite.sizeMode = Sprite.SizeMode.CUSTOM;
      backgroundSprite.type = Sprite.Type.SIMPLE;
      backgroundSprite.spriteFrame = sceneFrame;
    } else {
      const graphics = this.createGraphicsNode("MapGraphics", root);
      this.drawRegion(graphics, region);
    }
    if (!isShopIsoRoot(root)) this.createLabels(region);

    const playerNode = new Node("Player");
    playerNode.layer = root.layer;
    playerNode.parent = root;
    playerNode.addComponent(UITransform);
    if (isShopIsoRoot(root)) playerNode.setScale(SHOP_ISO_ACTOR_SCALE, SHOP_ISO_ACTOR_SCALE, 1);
    const playerSheet = art?.getCharacterSheet("player") ?? null;
    if (prototypeAppearanceEnabled()) {
      this.playerPrototype = new PrototypeCharacterView(playerNode, PLAYER_APPEARANCE);
      this.playerSprite = null;
      this.playerAnimator = new CharacterAnimationController(applyPlayerGaitProfile(resolveWalkCycle(9, 0, ACTIVE_PLAYER_GAIT_PROFILE.walkCycleDistancePx)));
    } else if (art !== null && playerSheet !== null) {
      const spriteNode = new Node("PlayerSprite");
      spriteNode.layer = root.layer;
      spriteNode.parent = playerNode;
      spriteNode.addComponent(UITransform).setContentSize(PIXEL_ART_CELL_WIDTH, PIXEL_ART_CELL_HEIGHT);
      // 图集锚点/脚底对齐：节点位置=世界落点(脚底)，贴图中心向上半格。
      spriteNode.setPosition(0, PIXEL_ART_CELL_HEIGHT / 2 - 4, 0);
      const sprite = spriteNode.addComponent(Sprite);
      sprite.sizeMode = Sprite.SizeMode.CUSTOM;
      sprite.type = Sprite.Type.SIMPLE;
      sprite.spriteFrame = art.getCharacterCell("player", 0, 0);
      this.playerSprite = sprite;
      const playerRows = art.getCharacterSheetLayout("player")?.rows ?? 1;
      // TASK-009E: 5-row sheets → walk rows 1..4 at 8 FPS; player has no phase offset.
      // TASK-015F-9：保留 F 150px/s · 10fps · 8帧整周期（1.25次左右摆/秒 · 2.5步/秒）；已按 GPT 架构师裁定完整撤回 015F-8 独立头摆（恢复 015F-3 v2 斜向原始素材）；旧配置仅在 PlayerGaitProfile 开发回退。
      this.playerAnimator = new CharacterAnimationController(applyPlayerGaitProfile(resolveWalkCycle(playerRows, 0, ACTIVE_PLAYER_GAIT_PROFILE.walkCycleDistancePx)));
    } else {
      this.playerSprite = null;
      this.playerAnimator = null;
      const body = playerNode.addComponent(Graphics);
      body.fillColor = PLAYER_COLOR;
      body.circle(0, 0, 16);
      body.fill();
    }
    const indicatorNode = new Node("FacingIndicator");
    indicatorNode.layer = root.layer;
    indicatorNode.parent = playerNode;
    indicatorNode.addComponent(UITransform);
    this.indicator = indicatorNode.addComponent(Graphics);
    const labelNode = new Node("PlayerLabel");
    // TASK-009F：不再作为 Player 子节点（否则会被后画的员工/顾客盖住），改由 updatePlayer 同步位置，
    // 并归入 WorldDepthOrder 的 label 层（在全部角色之上）。
    labelNode.layer = root.layer;
    labelNode.parent = root;
    labelNode.addComponent(UITransform);
    const label = labelNode.addComponent(Label);
    label.string = "你";
    label.fontSize = 18;
    label.lineHeight = 22;
    label.color = this.playerSprite === null && this.playerPrototype === null ? PLAYER_TEXT : LABEL_COLOR;
    label.horizontalAlign = Label.HorizontalAlign.CENTER;
    label.verticalAlign = Label.VerticalAlign.CENTER;
    label.useSystemFont = true;
    label.fontFamily = "Arial";
    label.overflow = Label.Overflow.NONE;
    if (this.playerSprite !== null || this.playerPrototype !== null) {
      label.enableOutline = true;
      label.outlineColor = LABEL_OUTLINE;
      label.outlineWidth = 2;
      this.indicator.node.active = false;
    }
    this.playerLabel = labelNode;
    this.playerRoot = playerNode;
    this.lastPlayerX = initialLocation.position.x;
    this.lastPlayerY = initialLocation.position.y;
    this.updatePlayer(initialLocation.position, initialLocation.facing, 0);
    // 初始顺序：底图 → 玩家 → 场景标签（WorldDepthOrder 契约）。
    applyWorldDepthOrder(this.root.children);
  }

  public get usesPixelArt(): boolean {
    return this.playerSprite !== null;
  }

  /** TASK-015B：只读步态诊断（移动帧/相位/是否真实位移驱动；不写存档）。 */
  public getPlayerAnimationDebugState(): (ReturnType<CharacterAnimationController["update"]> & { cellKey: string }) | null {
    return this.lastPlayerPose === null ? null : { ...this.lastPlayerPose, cellKey: this.playerCellKey };
  }

  /**
   * TASK-015F-3：当前帧脚部接触调试（八方向 col0..7 均返回显式方向表；镜像方向已按相位偏移+换脚重标）。
   * 旧注：TASK-015F-1 v2：当前帧脚部接触调试（仅 015F 原型右向 col6 / prototype-mirror col2 有意义；
   * 其它方向暂为占位，返回 null，避免把占位方向误当正式接触数据）。
   */
  public getPlayerFootContactDebugState(): WorldFootContactFrame | null {
    if (this.lastPlayerPose === null || this.playerPrototype !== null) return null;
    // TASK-015F-3：八方向显式接触表（col2 已改为正式左向表；不再用 mirrored 参数）。
    const directionByColumn: Record<number, PlayerFootContactDirection> = {
      0: "down", 1: "down_left", 2: "left", 3: "up_left",
      4: "up", 5: "up_right", 6: "right", 7: "down_right",
    };
    const direction = directionByColumn[this.lastPlayerPose.column];
    if (direction === undefined) return null;
    return projectedContact(direction, this.lastPlayerPose.row, { x: this.lastPlayerX, y: this.lastPlayerY });
  }

  public updatePlayer(position: WorldPosition, facing: Direction, deltaSeconds = 0): void {
    const dx = position.x - this.lastPlayerX;
    const dy = position.y - this.lastPlayerY;
    const displacement = Math.hypot(dx, dy);
    const moved = displacement > 0.01;
    const visual = viewPoint(this.root, position.x, position.y);
    this.playerRoot.setPosition(visual.x, visual.y, 0);
    if (isShopIsoRoot(this.root)) setIsoActorFoot(this.playerRoot, position.x, position.y);
    const displayedFacing = isShopIsoRoot(this.root) ? (moved ? screenDirectionForGroundVector(dx,dy) : this.lastIsoFacing ?? shopScreenDirection(facing)) : facing;
    if(isShopIsoRoot(this.root))this.lastIsoFacing=displayedFacing;
    if (isShopIsoRoot(this.root)) applyWorldDepthOrder(this.root.children);
    // 名牌在 root 标签层，位置 = 玩家落点 + 旧版相对偏移（像素：脚底上方 82；灰盒：同落点）。
    if (isShopIsoRoot(this.root)) this.playerLabel.setPosition(visual.x, visual.y + this.playerLabelOffset() * SHOP_ISO_ACTOR_SCALE, 0);
    else this.playerLabel.setPosition(position.x, position.y + this.playerLabelOffset(), 0);
    this.lastPlayerX = position.x;
    this.lastPlayerY = position.y;

    if ((this.playerPrototype !== null || (this.playerSprite !== null && this.art !== null)) && this.playerAnimator !== null) {
      // TASK-009E：按实际位移/帧时间推进行走循环；撞墙/停步立即 idle；转向保留步态相位。
      const pose = this.playerAnimator.update(facingColumn(displayedFacing), moved, deltaSeconds, displacement);
      this.lastPlayerPose = pose;
      if (this.playerPrototype !== null) { this.playerPrototype.update(pose); this.playerCellKey = `prototype:${pose.column}:${pose.row}`; }
      else this.applyPlayerCell(pose.column, pose.row);
      return;
    }

    this.indicator.clear();
    this.indicator.lineWidth = 5;
    this.indicator.strokeColor = PLAYER_COLOR;
    const dirX = displayedFacing.includes("right") ? 1 : displayedFacing.includes("left") ? -1 : 0;
    const dirY = displayedFacing.includes("up") ? 1 : displayedFacing.includes("down") ? -1 : 0;
    this.indicator.moveTo(dirX * 17, dirY * 17);
    this.indicator.lineTo(dirX * 32, dirY * 32);
    this.indicator.stroke();
  }

  /**
   * TASK-015H：生产路径——用运动结果驱动表现（renderPosition + 显式 locomotion/stepDistance/alpha）。
   * 零子步渲染帧由 locomotion 保留 moving/braking 且 stepDistance=0，动画控制器保持当前步态帧；
   * 不再用“本渲染帧位移>0.01”判断是否停止。传送/暂停等显式 reset 由 presentationReset 传入。
   */
  public updatePlayerMotion(sample: {
    readonly position: WorldPosition;
    readonly facing: Direction;
    readonly deltaSeconds: number;
    readonly locomotion: PlayerLocomotionState;
    readonly stepDistance: number;
    readonly lastSubstepDistance: number;
    readonly interpolationAlpha: number;
    readonly presentationReset: boolean;
  }): void {
    const visual = viewPoint(this.root, sample.position.x, sample.position.y);
    this.playerRoot.setPosition(visual.x, visual.y, 0);
    if (isShopIsoRoot(this.root)) setIsoActorFoot(this.playerRoot,sample.position.x,sample.position.y);
    const dx=sample.position.x-this.lastPlayerX,dy=sample.position.y-this.lastPlayerY;
    const displayedFacing = isShopIsoRoot(this.root) ?
      (!sample.presentationReset && Math.hypot(dx,dy)>.01 ? screenDirectionForGroundVector(dx,dy) : this.lastIsoFacing??shopScreenDirection(sample.facing)) : sample.facing;
    if(isShopIsoRoot(this.root))this.lastIsoFacing=displayedFacing;
    if (isShopIsoRoot(this.root)) applyWorldDepthOrder(this.root.children);
    this.playerLabel.setPosition(
      visual.x,
      visual.y + this.playerLabelOffset() * (isShopIsoRoot(this.root) ? SHOP_ISO_ACTOR_SCALE : 1),
      0,
    );
    this.lastPlayerX = sample.position.x;
    this.lastPlayerY = sample.position.y;

    if ((this.playerPrototype !== null || (this.playerSprite !== null && this.art !== null)) && this.playerAnimator !== null) {
      const pose = this.playerAnimator.updateMotion({
        column: facingColumn(displayedFacing),
        deltaSeconds: sample.deltaSeconds,
        locomotion: sample.locomotion,
        stepDistance: sample.stepDistance,
        lastSubstepDistance: sample.lastSubstepDistance,
        interpolationAlpha: sample.interpolationAlpha,
        reset: sample.presentationReset,
      });
      this.lastPlayerPose = pose;
      if (this.playerPrototype !== null) { this.playerPrototype.update(pose); this.playerCellKey = `prototype:${pose.column}:${pose.row}`; }
      else this.applyPlayerCell(pose.column, pose.row);
      return;
    }

    this.indicator.clear();
    this.indicator.lineWidth = 5;
    this.indicator.strokeColor = PLAYER_COLOR;
    const dirX = displayedFacing.includes("right") ? 1 : displayedFacing.includes("left") ? -1 : 0;
    const dirY = displayedFacing.includes("up") ? 1 : displayedFacing.includes("down") ? -1 : 0;
    this.indicator.moveTo(dirX * 17, dirY * 17);
    this.indicator.lineTo(dirX * 32, dirY * 32);
    this.indicator.stroke();
  }

  private playerLabelOffset(): number {
    return this.playerPrototype !== null ? this.playerPrototype.profile.height + 10 : this.playerSprite !== null ? PIXEL_ART_CELL_HEIGHT + 10 : 0;
  }

  private applyPlayerCell(column: number, row: number): void {
    if (this.playerSprite === null || this.art === null) return;
    const key = `${column}:${row}`;
    if (key === this.playerCellKey) return;
    const frame = this.art.getCharacterCell("player", column, row);
    if (frame === null) return;
    this.playerCellKey = key;
    this.playerSprite.spriteFrame = frame;
  }

  private createGraphicsNode(name: string, parent: Node): Graphics {
    const node = new Node(name);
    node.layer = parent.layer;
    node.parent = parent;
    node.addComponent(UITransform);
    return node.addComponent(Graphics);
  }

  private drawRegion(graphics: Graphics, region: RegionDefinition): void {
    const width = region.gridWidth * region.tileSize;
    const height = region.gridHeight * region.tileSize;
    graphics.clear();
    graphics.fillColor = FLOOR;
    graphics.rect(0, 0, width, height);
    graphics.fill();

    for (const obstacle of region.obstacles) {
      graphics.fillColor = obstacleColor(obstacle.kind);
      graphics.rect(obstacle.x, obstacle.y, obstacle.width, obstacle.height);
      graphics.fill();
    }
    for (const exit of region.exits) {
      graphics.fillColor = EXIT_MARKER;
      graphics.circle(exit.position.x, exit.position.y, 17);
      graphics.fill();
    }
    for (const interaction of region.interactions) {
      graphics.fillColor = INTERACTION_MARKER;
      graphics.circle(interaction.position.x, interaction.position.y, 11);
      graphics.fill();
    }
    graphics.lineWidth = 5;
    graphics.strokeColor = BORDER;
    graphics.rect(2.5, 2.5, width - 5, height - 5);
    graphics.stroke();
  }

  private createLabels(region: RegionDefinition): void {
    const doorIds = new Set(((region as unknown as { doors?: readonly { id: string }[] }).doors ?? []).map((door) => door.id));
    for (const obstacle of region.obstacles) {
      // TASK-012C：自店/批发部用街景运行时立面与招牌表达，不再叠一个悬空建筑名标签。
      if (obstacle.id === "shop_building" || obstacle.id === "wholesale_building") continue;
      // TASK-011E：店内货架名牌随布局移动/旋转/预览，由 TownPresentationView 动态绘制；此处不画静态旧标签。
      if (region.id === "scene_shop" && obstacle.kind === "shelf") continue;
      if (obstacle.displayName !== undefined) {
        const artLoaded = this.art !== null && this.art.getScene(region.id) !== null;
        // 像素场景下标签放在物体上方；收银台例外放在柜台前沿下方，避免被身后的员工名牌压住。
        const y = !artLoaded
          ? obstacle.y + obstacle.height / 2
          : obstacle.kind === "counter"
            ? obstacle.y - 16
            : obstacle.y + obstacle.height + 12;
        this.createLabel(`${obstacle.id}_label`, obstacle.displayName, obstacle.x + obstacle.width / 2, y, 20);
      }
    }
    for (const exit of region.exits) {
      // TASK-012B：真实门对象替代屏幕边缘“→ 目的地”文字；门附近由 TownPresentationView 显示小提示/高亮。
      if (doorIds.has(exit.id)) continue;
      this.createLabel(`${exit.id}_label`, `→ ${exit.displayName}`, exit.position.x, exit.position.y + 32, 20);
    }
    for (const interaction of region.interactions) {
      if (interaction.type === "notice_board") {
        // TASK-012A：公告栏同时是固定障碍物（notice_board_label 已贴在木框上方）；
        // 不再为交互点另画一份“老街公告栏”，避免同屏出现两块同名标签。
        if (region.obstacles.some((obstacle) => obstacle.kind === "notice_board")) continue;
        const boardLabelY = this.art !== null && this.art.getScene(region.id) !== null
          ? interaction.position.y - 48
          : interaction.position.y + 26;
        this.createLabel(`${interaction.id}_label`, interaction.displayName, interaction.position.x, boardLabelY, 18);
      }
    }
  }

  private createLabel(name: string, text: string, x: number, y: number, fontSize: number): void {
    const node = new Node(name);
    node.layer = this.root.layer;
    node.parent = this.root;
    node.addComponent(UITransform);
    const label = node.addComponent(Label);
    label.string = text;
    label.fontSize = fontSize;
    label.lineHeight = Math.round(fontSize * 1.25);
    label.color = LABEL_COLOR;
    label.horizontalAlign = Label.HorizontalAlign.CENTER;
    label.verticalAlign = Label.VerticalAlign.CENTER;
    label.useSystemFont = true;
    label.fontFamily = "Arial";
    label.overflow = Label.Overflow.NONE;
    label.enableOutline = true;
    label.outlineColor = LABEL_OUTLINE;
    label.outlineWidth = 2;
    node.setPosition(x, y, 0);
  }
}

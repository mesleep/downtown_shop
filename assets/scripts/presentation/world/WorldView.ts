import {
  Color,
  Graphics,
  Label,
  Node,
  UITransform,
} from "cc";
import type { PlayerLocationSnapshot } from "../../application/world/PlayerLocationState";
import type { RegionDefinition } from "../../domain/world/RegionDefinition";
import type { Direction, WorldPosition } from "../../domain/world/WorldPosition";

const FLOOR = new Color(30, 41, 53, 255);
const BORDER = new Color(150, 170, 190, 255);
const EXIT_MARKER = new Color(105, 235, 165, 255);
const INTERACTION_MARKER = new Color(255, 215, 110, 255);
const LABEL_COLOR = new Color(235, 240, 245, 255);
const PLAYER_COLOR = new Color(255, 214, 102, 255);
const PLAYER_TEXT = new Color(24, 30, 38, 255);

function obstacleColor(kind: string): Color {
  switch (kind) {
    case "wall":
      return new Color(96, 107, 122, 255);
    case "shelf":
      return new Color(162, 112, 68, 255);
    case "counter":
      return new Color(56, 140, 150, 255);
    case "storage":
      return new Color(76, 103, 168, 255);
    case "building":
      return new Color(76, 83, 98, 255);
    case "stall":
      return new Color(70, 135, 98, 255);
    case "supplier":
      return new Color(190, 150, 55, 255);
    default:
      return new Color(110, 115, 125, 255);
  }
}

/**
 * 灰盒世界表现：用 Graphics 画出区域地面、障碍、出口、交互点与玩家。
 * 所有内容从 RegionDefinition 数据构建；不拥有时钟或会话，也不消费随机数。
 */
export class WorldView {
  public readonly root: Node;
  private readonly playerNode: Node;
  private readonly indicator: Graphics;

  public constructor(parent: Node, region: RegionDefinition, initialLocation: PlayerLocationSnapshot) {
    const root = new Node("WorldView");
    root.layer = parent.layer;
    root.parent = parent;
    root.addComponent(UITransform);
    this.root = root;

    const graphics = this.createGraphicsNode("MapGraphics", root);
    this.drawRegion(graphics, region);
    this.createLabels(region);

    const playerNode = new Node("Player");
    playerNode.layer = root.layer;
    playerNode.parent = root;
    playerNode.addComponent(UITransform);
    const body = playerNode.addComponent(Graphics);
    body.fillColor = PLAYER_COLOR;
    body.circle(0, 0, 16);
    body.fill();
    const labelNode = new Node("PlayerLabel");
    labelNode.layer = root.layer;
    labelNode.parent = playerNode;
    labelNode.addComponent(UITransform);
    const label = labelNode.addComponent(Label);
    label.string = "你";
    label.fontSize = 18;
    label.lineHeight = 22;
    label.color = PLAYER_TEXT;
    label.horizontalAlign = Label.HorizontalAlign.CENTER;
    label.verticalAlign = Label.VerticalAlign.CENTER;
    label.useSystemFont = true;
    label.fontFamily = "Arial";
    label.overflow = Label.Overflow.NONE;

    const indicatorNode = new Node("FacingIndicator");
    indicatorNode.layer = root.layer;
    indicatorNode.parent = playerNode;
    indicatorNode.addComponent(UITransform);
    this.indicator = indicatorNode.addComponent(Graphics);
    this.playerNode = playerNode;
    this.updatePlayer(initialLocation.position, initialLocation.facing);
  }

  public updatePlayer(position: WorldPosition, facing: Direction): void {
    this.playerNode.setPosition(position.x, position.y, 0);
    this.indicator.clear();
    this.indicator.lineWidth = 5;
    this.indicator.strokeColor = PLAYER_COLOR;
    const dx = facing.includes("right") ? 1 : facing.includes("left") ? -1 : 0;
    const dy = facing.includes("up") ? 1 : facing.includes("down") ? -1 : 0;
    this.indicator.moveTo(dx * 17, dy * 17);
    this.indicator.lineTo(dx * 32, dy * 32);
    this.indicator.stroke();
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
    for (const obstacle of region.obstacles) {
      if (obstacle.displayName !== undefined) {
        this.createLabel(
          `${obstacle.id}_label`,
          obstacle.displayName,
          obstacle.x + obstacle.width / 2,
          obstacle.y + obstacle.height / 2,
          20,
        );
      }
    }
    for (const exit of region.exits) {
      this.createLabel(
        `${exit.id}_label`,
        `→ ${exit.displayName}`,
        exit.position.x,
        exit.position.y + 32,
        20,
      );
    }
    for (const interaction of region.interactions) {
      // 货架/柜台/采购点的名称已由对应障碍显示；只有公告栏这类无实体障碍的目标单独标注。
      if (interaction.type === "notice_board") {
        this.createLabel(
          `${interaction.id}_label`,
          interaction.displayName,
          interaction.position.x,
          interaction.position.y + 26,
          18,
        );
      }
    }
  }

  private createLabel(
    name: string,
    text: string,
    x: number,
    y: number,
    fontSize: number,
  ): void {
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
    node.setPosition(x, y, 0);
  }
}

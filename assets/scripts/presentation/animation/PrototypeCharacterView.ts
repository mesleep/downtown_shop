import { Color, Graphics, Node, UITransform } from "cc";
import { buildCharacterGeometry, isPrototypeAppearance, type AppearanceProfile, type GeometryPose } from "./CharacterAppearance";

export function prototypeAppearanceEnabled(): boolean {
  return typeof window !== "undefined" && isPrototypeAppearance(window.location?.search ?? "");
}
function colorFromHex(hex: string): Color {
  return new Color(parseInt(hex.slice(1, 3),16),parseInt(hex.slice(3,5),16),parseInt(hex.slice(5,7),16),255);
}

/** Child origin coincides exactly with the existing actor's foot. Owns no position or motion. */
export class PrototypeCharacterView {
  public readonly node: Node;
  private readonly graphics: Graphics;
  private poseKey = "";
  public constructor(parent: Node, public readonly profile: AppearanceProfile) {
    this.node = new Node("PrototypeBody_" + profile.id);
    this.node.layer = parent.layer; this.node.parent = parent;
    this.node.addComponent(UITransform).setContentSize(48,72);
    this.graphics = this.node.addComponent(Graphics);
    this.update({column:0,moving:false,phaseCycles:0});
  }
  public update(pose: GeometryPose): void {
    const phaseCycles = Math.round(pose.phaseCycles*48)/48;
    const key = `${pose.column}:${pose.moving}:${phaseCycles}:${Boolean(pose.carrying)}`;
    if (key === this.poseKey) return;
    this.poseKey = key;
    const g=this.graphics; g.clear();
    for(const shape of buildCharacterGeometry(this.profile,{...pose,phaseCycles}).shapes){
      g.fillColor=colorFromHex(shape.color);
      if(shape.type==="ellipse")g.ellipse(shape.x,shape.y,shape.rx,shape.ry);
      else {
        const first = shape.points[0]; if(!first)continue;
        g.moveTo(first[0],first[1]);
        for(const point of shape.points.slice(1))g.lineTo(point[0],point[1]);
        g.close();
      }
      g.fill();
    }
  }
}

/** TASK-028 — motion's normalized screen-plane metric; pure math, no presentation/platform dependency.
 * Ground is authoritative for physics, position and saves. Shop iso control units are projected
 * screen design pixels divided by SHOP_ISO_SCALE; this keeps the original 160 motion tuning.
 */
import type { WorldPosition } from "../../domain/world/WorldPosition";

export type PlayerControlSpace = "ground" | "shop-iso";

/** The exact linear map behind 2:1 isometric shop presentation (before uniform display scale). */
export function groundToControl(space: PlayerControlSpace, point: WorldPosition): WorldPosition {
  return space === "shop-iso" ? { x: point.x + point.y, y: (point.y - point.x) / 2 } : { x: point.x, y: point.y };
}

export function controlToGround(space: PlayerControlSpace, point: WorldPosition): WorldPosition {
  return space === "shop-iso" ? { x: point.x / 2 - point.y, y: point.x / 2 + point.y } : { x: point.x, y: point.y };
}

/** A real ground path segment measured in the active control coordinate metric. */
export function controlPathLength(space: PlayerControlSpace, dx: number, dy: number): number {
  const v = groundToControl(space, { x: dx, y: dy });
  return Math.hypot(v.x, v.y);
}

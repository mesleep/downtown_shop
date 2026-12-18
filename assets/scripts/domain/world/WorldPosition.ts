export interface WorldPosition {
  readonly x: number;
  readonly y: number;
}

export type Direction = "up" | "down" | "left" | "right" | "up_left" | "up_right" | "down_left" | "down_right";

export function copyWorldPosition(position: WorldPosition): WorldPosition {
  return { x: position.x, y: position.y };
}

export function isFiniteWorldPosition(position: WorldPosition): boolean {
  return Number.isFinite(position.x) && Number.isFinite(position.y);
}

export function distanceBetween(a: WorldPosition, b: WorldPosition): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function distanceSquaredBetween(a: WorldPosition, b: WorldPosition): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return dx * dx + dy * dy;
}

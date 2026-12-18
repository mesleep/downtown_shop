import {
  copyWorldPosition,
  type Direction,
  type WorldPosition,
} from "../../domain/world/WorldPosition";

export interface PlayerLocationSnapshot {
  readonly regionId: string;
  readonly position: WorldPosition;
  readonly facing: Direction;
}

const DIRECTIONS: readonly Direction[] = [
  "up", "down", "left", "right", "up_left", "up_right", "down_left", "down_right",
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * 可序列化的玩家逻辑位置；Cocos Node 只是表现，不进入这里。
 */
export class PlayerLocationState {
  private regionId: string;
  private position: WorldPosition;
  private facing: Direction;

  public constructor(initial: PlayerLocationSnapshot) {
    const validated = PlayerLocationState.validateSnapshot(initial);
    this.regionId = validated.regionId;
    this.position = validated.position;
    this.facing = validated.facing;
  }

  public static fromSnapshot(snapshot: unknown): PlayerLocationState {
    return new PlayerLocationState(PlayerLocationState.validateSnapshot(snapshot));
  }

  public getRegionId(): string {
    return this.regionId;
  }

  public getPosition(): WorldPosition {
    return copyWorldPosition(this.position);
  }

  public getFacing(): Direction {
    return this.facing;
  }

  public toSnapshot(): PlayerLocationSnapshot {
    return {
      regionId: this.regionId,
      position: copyWorldPosition(this.position),
      facing: this.facing,
    };
  }

  public setPosition(position: WorldPosition): void {
    if (!Number.isFinite(position.x) || !Number.isFinite(position.y)) {
      throw new Error("Player position must be finite.");
    }
    this.position = copyWorldPosition(position);
  }

  public setFacing(facing: Direction): void {
    this.facing = facing;
  }

  public enterRegion(regionId: string, position: WorldPosition): void {
    if (regionId.trim().length === 0) {
      throw new Error("Region id must be non-empty.");
    }
    this.regionId = regionId;
    this.setPosition(position);
  }

  public restore(snapshot: PlayerLocationSnapshot): void {
    const validated = PlayerLocationState.validateSnapshot(snapshot);
    this.regionId = validated.regionId;
    this.position = validated.position;
    this.facing = validated.facing;
  }

  private static validateSnapshot(snapshot: unknown): PlayerLocationSnapshot {
    if (!isRecord(snapshot)) {
      throw new Error("Player location snapshot must be an object.");
    }
    if (typeof snapshot.regionId !== "string" || snapshot.regionId.trim().length === 0) {
      throw new Error("Player location regionId must be a non-empty string.");
    }
    const position = snapshot.position;
    if (
      !isRecord(position) ||
      typeof position.x !== "number" ||
      typeof position.y !== "number" ||
      !Number.isFinite(position.x) ||
      !Number.isFinite(position.y)
    ) {
      throw new Error("Player location position must have finite x/y.");
    }
    if (typeof snapshot.facing !== "string" || !(DIRECTIONS as readonly string[]).includes(snapshot.facing)) {
      throw new Error("Player location facing is invalid.");
    }
    return {
      regionId: snapshot.regionId,
      position: { x: position.x, y: position.y },
      facing: snapshot.facing as Direction,
    };
  }
}

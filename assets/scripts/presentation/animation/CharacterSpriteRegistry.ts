import { CHARACTER_CUSTOMER_WALK_CYCLE_DISTANCE_PX, CHARACTER_PLAYER_WALK_CYCLE_DISTANCE_PX, resolveWalkCycle, walkCycleDurationSeconds, type WalkCycleSpec } from "./WalkCycle";
import { ACTIVE_PLAYER_GAIT_PROFILE, applyPlayerGaitProfile } from "./PlayerGaitProfile";

/**
 * TASK-009E — presentation registry for the six animated character sheets.
 * No engine imports and no gameplay state: safe for pure unit tests and reused by world views.
 */
export const ANIMATED_CHARACTER_KEYS = [
  "player",
  "employee",
  "customer_student",
  "customer_resident",
  "customer_office_worker",
  "customer_frugal_resident",
] as const;
export type AnimatedCharacterKey = (typeof ANIMATED_CHARACTER_KEYS)[number];

export interface CharacterSheetDescriptor {
  readonly key: AnimatedCharacterKey;
  readonly expectedColumns: number;
  readonly expectedRows: number;
  readonly cellWidth: number;
  readonly cellHeight: number;
  readonly sheetWidth: number;
  readonly sheetHeight: number;
}

export const CHARACTER_SHEET_DESCRIPTOR: Readonly<Record<AnimatedCharacterKey, CharacterSheetDescriptor>> = {
  player: { key: "player", expectedColumns: 8, expectedRows: 9, cellWidth: 48, cellHeight: 72, sheetWidth: 384, sheetHeight: 648 },
  employee: { key: "employee", expectedColumns: 8, expectedRows: 5, cellWidth: 48, cellHeight: 72, sheetWidth: 384, sheetHeight: 360 },
  customer_student: { key: "customer_student", expectedColumns: 8, expectedRows: 5, cellWidth: 48, cellHeight: 72, sheetWidth: 384, sheetHeight: 360 },
  customer_resident: { key: "customer_resident", expectedColumns: 8, expectedRows: 5, cellWidth: 48, cellHeight: 72, sheetWidth: 384, sheetHeight: 360 },
  customer_office_worker: { key: "customer_office_worker", expectedColumns: 8, expectedRows: 5, cellWidth: 48, cellHeight: 72, sheetWidth: 384, sheetHeight: 360 },
  customer_frugal_resident: { key: "customer_frugal_resident", expectedColumns: 8, expectedRows: 5, cellWidth: 48, cellHeight: 72, sheetWidth: 384, sheetHeight: 360 },
};

/** FNV-1a 32-bit stable hash (not the gameplay RNG); identical id → identical phase every reload. */
function stableHash(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

/** Stable per-customer phase offset in [0, cycle); no Math.random / Session RNG consumption. */
export function characterPhaseOffsetSeconds(customerId: string, totalRows: number): number {
  const cycle = walkCycleDurationSeconds(resolveWalkCycle(totalRows));
  if (cycle <= 0) return 0;
  return ((stableHash(customerId) % 10_000) / 10_000) * cycle;
}

/** Resolve the walk cycle for a character; customers receive deterministic independent offsets. */
export function resolveCharacterWalkCycle(
  key: AnimatedCharacterKey,
  totalRows: number,
  customerId?: string,
): WalkCycleSpec {
  const offset = key.startsWith("customer_") && customerId !== undefined
    ? characterPhaseOffsetSeconds(customerId, totalRows)
    : 0;
  // TASK-015F：只升级主角（9 行、8 帧真实步态）；顾客/员工恢复 015I 之前的 5 行 4 帧旧步态。
  // TASK-015F-5：生产主角 = 120px/s/14fps/4帧校准周期（行[2,4,6,8], C=34.2857）；员工保留旧64/C64；顾客56/C56。
  if (key === "player") {
    return applyPlayerGaitProfile(resolveWalkCycle(totalRows, offset, ACTIVE_PLAYER_GAIT_PROFILE.walkCycleDistancePx));
  }
  const distance = key.startsWith("customer_")
    ? CHARACTER_CUSTOMER_WALK_CYCLE_DISTANCE_PX
    : CHARACTER_PLAYER_WALK_CYCLE_DISTANCE_PX;
  return resolveWalkCycle(totalRows, offset, distance);
}

export function characterSpecForKey(key: AnimatedCharacterKey): WalkCycleSpec {
  return resolveCharacterWalkCycle(key, CHARACTER_SHEET_DESCRIPTOR[key].expectedRows);
}

import type { MoveIntent } from "../../../assets/scripts/application/world/PlayerInput";
import type { MovePlayerResult, WorldNavigation } from "../../../assets/scripts/application/world/WorldNavigation";

/** Simulate real frames (fixed dt) pressing `intent`; returns last frame result. */
export function drivePlayer(
  navigation: WorldNavigation,
  intent: MoveIntent,
  seconds: number,
  deltaSeconds = 1 / 60,
): MovePlayerResult {
  const frames = Math.max(0, Math.round(seconds / deltaSeconds));
  let last = navigation.movePlayer(intent, 0);
  for (let i = 0; i < frames; i += 1) last = navigation.movePlayer(intent, deltaSeconds);
  return last;
}

/** Press intent until blocked & stationary for several frames; returns all frames and the last result. */
export function driveUntilBlocked(
  navigation: WorldNavigation,
  intent: MoveIntent,
  maxSeconds = 12,
  deltaSeconds = 1 / 30,
): { last: MovePlayerResult; frames: number; stableFrames: number } {
  let last = navigation.movePlayer(intent, 0);
  let stableFrames = 0;
  let frames = 0;
  const maxFrames = Math.ceil(maxSeconds / deltaSeconds);
  while (frames < maxFrames) {
    last = navigation.movePlayer(intent, deltaSeconds);
    frames += 1;
    if (last.blocked && last.movedDistance < 0.02) stableFrames += 1;
    else stableFrames = 0;
    if (stableFrames >= 4) break;
  }
  return { last, frames, stableFrames };
}

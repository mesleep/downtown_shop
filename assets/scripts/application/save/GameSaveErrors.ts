/**
 * Unified save validation failures. Codes are stable identifiers for tests and UI;
 * the path points at the offending field and the message explains the refusal.
 */
export type GameSaveValidationErrorCode =
  | "INVALID_SAVE_ROOT"
  | "UNSUPPORTED_SAVE_SCHEMA_VERSION"
  | "SAVE_CONTENT_VERSION_MISMATCH"
  | "SAVE_CONFIG_FINGERPRINT_MISMATCH"
  | "INVALID_SAVE_TIMESTAMP"
  | "INVALID_UI_SEQUENCES"
  | "INVALID_SAVE_SECTION"
  | "SAVE_CROSS_DOMAIN_INCONSISTENT"
  | "SAVE_RESTORE_INVARIANT_FAILED";

export class GameSaveValidationError extends Error {
  public constructor(
    public readonly code: GameSaveValidationErrorCode,
    public readonly path: string,
    public readonly detail: string,
  ) {
    super(`${code} at ${path}: ${detail}`);
    this.name = "GameSaveValidationError";
  }
}

/**
 * Minimal synchronous key/value port for the single official save slot. Pure logic and
 * tests use in-memory implementations; only CocosSaveStorage touches `sys.localStorage`.
 * Implementations may throw on quota/permission errors; SaveSlotStore handles that and
 * never partially commits a new main slot.
 */
export interface SaveStoragePort {
  /** Returns the stored string, or null when the key is absent. */
  read(key: string): string | null;
  /** Must write the complete value or throw; callers treat a throw as "not written". */
  write(key: string, value: string): void;
  remove(key: string): void;
}

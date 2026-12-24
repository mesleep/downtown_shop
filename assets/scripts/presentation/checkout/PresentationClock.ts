/**
 * TASK-009L — read-only presentation clock for continuous checkout progress.
 *
 * The domain advances checkout state only once per 625ms game minute (progressBps steps).
 * This adapter reads the already-authoritative WorldClock remainder (accumulatedMilliseconds)
 * and derives a smooth effective minute; it never changes CheckoutService, save data or RNG.
 */
export interface PresentationClockSource {
  getAccumulatedMilliseconds(): number;
  getRealMillisecondsPerGameMinute(): number;
}

export function clampPresentationFraction(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

export class PresentationClock {
  public constructor(private readonly source: PresentationClockSource) {}

  /** Fraction of the current game minute already elapsed, in [0,1). Frozen when clock is paused. */
  public getFractionalGameMinute(): number {
    const accumulated = this.source.getAccumulatedMilliseconds();
    const perMinute = this.source.getRealMillisecondsPerGameMinute();
    if (!Number.isFinite(accumulated) || !Number.isFinite(perMinute) || perMinute <= 0) return 0;
    return clampPresentationFraction(accumulated / perMinute);
  }

  /** Integer minute + fractional progress inside that minute. */
  public getEffectiveMinute(currentMinute: number): number {
    const base = Number.isFinite(currentMinute) ? currentMinute : 0;
    return base + this.getFractionalGameMinute();
  }
}

export interface ContinuousCheckoutProgressInput {
  readonly currentMinute: number;
  readonly accumulatedMilliseconds: number;
  readonly realMillisecondsPerGameMinute: number;
  readonly startedAtMinute: number;
  readonly completesAtMinute: number;
}

/**
 * effectiveMinute = currentMinute + accumulatedMilliseconds / realMillisecondsPerGameMinute
 * progress = clamp((effectiveMinute - startedAtMinute) / (completesAtMinute - startedAtMinute), 0, 1)
 * Returns null when inputs are unusable so callers can fall back to progressBps.
 * totalMinutes <= 0 means the service should already be complete → 1 (no divide by zero).
 */
export function resolveContinuousCheckoutProgress(input: ContinuousCheckoutProgressInput): number | null {
  if (!Number.isFinite(input.currentMinute) || !Number.isFinite(input.startedAtMinute) || !Number.isFinite(input.completesAtMinute)) return null;
  if (!Number.isFinite(input.accumulatedMilliseconds) || !Number.isFinite(input.realMillisecondsPerGameMinute) || input.realMillisecondsPerGameMinute <= 0) return null;
  const remainder = clampPresentationFraction(input.accumulatedMilliseconds / input.realMillisecondsPerGameMinute);
  const effectiveMinute = input.currentMinute + remainder;
  const total = input.completesAtMinute - input.startedAtMinute;
  if (total <= 0) return 1;
  return clampPresentationFraction((effectiveMinute - input.startedAtMinute) / total);
}

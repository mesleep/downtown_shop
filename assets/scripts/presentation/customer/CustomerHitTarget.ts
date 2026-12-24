/**
 * TASK-009K — pure customer click/touch hit zones in UI coordinates (bottom-left, y up).
 * Body (feet −6 … +108) and the 24×24 head-status icon (centre foot+86) are one tall target
 * at least 48×114px, so tapping either the customer or the icon opens the same intent card.
 * Zones are wider than the 44×44 minimum on both axes and never depend on frame order.
 */
export interface CustomerIntentHitZone {
  readonly customerId: string;
  /** Customer foot position in UI coordinates (bottom-left origin, y up). */
  readonly footX: number;
  readonly footY: number;
}

export interface CustomerIntentHitRect {
  readonly left: number;
  readonly right: number;
  readonly bottom: number;
  readonly top: number;
}

export const CUSTOMER_INTENT_HIT_HALF_WIDTH_PX = 24;
/** A little below the feet to cover the full sprite. */
export const CUSTOMER_INTENT_HIT_BOTTOM_OFFSET_PX = -6;
/** Status icon spans foot+74…foot+98; extend to +108 for fingertip padding. */
export const CUSTOMER_INTENT_HIT_TOP_OFFSET_PX = 108;

export function customerIntentHitRect(zone: CustomerIntentHitZone): CustomerIntentHitRect {
  return {
    left: zone.footX - CUSTOMER_INTENT_HIT_HALF_WIDTH_PX,
    right: zone.footX + CUSTOMER_INTENT_HIT_HALF_WIDTH_PX,
    bottom: zone.footY + CUSTOMER_INTENT_HIT_BOTTOM_OFFSET_PX,
    top: zone.footY + CUSTOMER_INTENT_HIT_TOP_OFFSET_PX,
  };
}

function rectDistanceSquared(rect: CustomerIntentHitRect, x: number, y: number): number {
  const dx = x < rect.left ? rect.left - x : x > rect.right ? x - rect.right : 0;
  const dy = y < rect.bottom ? rect.bottom - y : y > rect.top ? y - rect.top : 0;
  return dx * dx + dy * dy;
}

/**
 * Return the customer whose body/icon hit zone contains (x,y), choosing the closest zone
 * when several overlap and the lexicographically smallest id on exact ties (deterministic).
 */
export function hitTestCustomerIntents(
  zones: readonly CustomerIntentHitZone[],
  x: number,
  y: number,
): string | null {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  let best: { id: string; distance: number; centerDistance: number } | null = null;
  for (const zone of zones) {
    if (!Number.isFinite(zone.footX) || !Number.isFinite(zone.footY)) continue;
    const rect = customerIntentHitRect(zone);
    const distance = rectDistanceSquared(rect, x, y);
    if (distance > 0) continue;
    const centerDistance = (x - zone.footX) ** 2 + (y - (zone.footY + 50)) ** 2;
    if (best === null || centerDistance < best.centerDistance - 1e-9
      || (Math.abs(centerDistance - best.centerDistance) <= 1e-9 && zone.customerId < best.id)) {
      best = { id: zone.customerId, distance, centerDistance };
    }
  }
  return best?.id ?? null;
}

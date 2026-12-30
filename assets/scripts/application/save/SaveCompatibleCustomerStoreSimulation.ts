import {
  CustomerStoreSimulation,
  type StoreCustomerRecord,
  type StoreCustomerSnapshot,
} from "../../domain/customer/CustomerStoreSimulation";

const SYNTHETIC_LEAVING_REASON = "service_interrupted" as const;

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Compatibility adapter for two concrete gaps in `CustomerStoreSimulation.restoreSnapshot`
 * (owned by another concurrent change; kept untouched here):
 * 1. A customer released by a completed checkout (`releaseServedCustomer`) has
 *    `status: "leaving"` and `leaveReason: null` (served, not interrupted), while the base
 *    restore requires every leaving record to carry a non-null reason.
 * 2. The base restore validates each active customer's order against `this.queue` (the live
 *    queue) instead of the `tempQueue` it just restored from the snapshot. On a fresh
 *    simulation instance with any queued customer this always reports `orderNotQueued`.
 *    Priming the live queue from the snapshot before calling the base validator fixes that
 *    and is rolled back if the base validation fails.
 *
 * The adapter only bridges that representation during restore/export:
 * - restoreSnapshot sanitizes `leaving + orderId:null + leaveReason:null` records to a
 *   temporary valid reason so the base validator can run, remembering their IDs;
 * - exportSnapshot and getActiveCustomers map those IDs back to the exact saved `null`.
 * Once the base restore handles served departures and tempQueue directly, this adapter
 * becomes a harmless pass-through.
 */
export class SaveCompatibleCustomerStoreSimulation extends CustomerStoreSimulation {
  private nulledLeaveReasonIds = new Set<string>();

  public override restoreSnapshot(raw: unknown): void {
    const nulledIds = new Set<string>();
    let sanitized: unknown = raw;
    if (isPlainRecord(raw) && Array.isArray(raw.active)) {
      const active = raw.active.map((value: unknown) => {
        if (!isPlainRecord(value)) return value;
        if (raw.schemaVersion!==3 && raw.schemaVersion!==4 && value.status === "leaving" && value.orderId === null && value.leaveReason === null && typeof value.id === "string") {
          nulledIds.add(value.id);
          return { ...value, leaveReason: SYNTHETIC_LEAVING_REASON };
        }
        return value;
      });
      if (nulledIds.size > 0) sanitized = { ...raw, active };
    }
    const liveQueue = this.getCheckoutQueue();
    const previousQueue = liveQueue.exportSnapshot();
    let primed = false;
    if (isPlainRecord(raw) && isPlainRecord(raw.queue)) {
      try {
        liveQueue.restoreSnapshot(raw.queue);
        primed = true;
      } catch {
        // The base restore reports the canonical queue error itself.
      }
    }
    try {
      super.restoreSnapshot(sanitized);
      this.nulledLeaveReasonIds = nulledIds;
    } catch (error: unknown) {
      if (primed) {
        try {
          liveQueue.restoreSnapshot(previousQueue);
        } catch {
          // Previous queue was produced by exportSnapshot of a valid queue; this is unreachable.
        }
      }
      throw error;
    }
  }

  public override getActiveCustomers(): readonly StoreCustomerRecord[] {
    const customers = super.getActiveCustomers();
    if (this.nulledLeaveReasonIds.size === 0) return customers;
    return customers.map((customer) => this.hideSyntheticReason(customer));
  }

  public override exportSnapshot(): StoreCustomerSnapshot {
    const snapshot = super.exportSnapshot();
    if (this.nulledLeaveReasonIds.size === 0) return snapshot;
    return { ...snapshot, active: snapshot.active.map((customer) => this.hideSyntheticReason(customer)) };
  }

  private hideSyntheticReason(customer: StoreCustomerRecord): StoreCustomerRecord {
    if (customer.leaveReason !== SYNTHETIC_LEAVING_REASON || !this.nulledLeaveReasonIds.has(customer.id)) return customer;
    return Object.freeze({ ...customer, leaveReason: null });
  }
}

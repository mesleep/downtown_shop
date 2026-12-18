/** TASK-007B 单一收银台 FIFO 队列；只保存顾客ID与移动/到达状态，不保存库存或订单。 */
export interface CustomerQueueEntry {
  readonly customerId: string;
  readonly arrival: "walking" | "arrived";
  readonly joinedAtMinute: number;
}
export interface CustomerQueueSnapshot { readonly schemaVersion: 1; readonly capacity: number; readonly entries: readonly CustomerQueueEntry[]; }

export class CustomerCheckoutQueue {
  private entries: CustomerQueueEntry[] = [];
  public constructor(public readonly capacity: number, public readonly queuePointIds: readonly string[]) {
    if (!Number.isSafeInteger(capacity) || capacity <= 0 || queuePointIds.length < capacity
      || new Set(queuePointIds).size !== queuePointIds.length) throw new Error("CUSTOMER_QUEUE_INVALID_CONFIG");
  }
  public getEntries(): readonly CustomerQueueEntry[] { return this.entries.map((e) => Object.freeze({ ...e })); }
  public get length(): number { return this.entries.length; }
  public isFull(): boolean { return this.entries.length >= this.capacity; }
  public indexOf(customerId: string): number { return this.entries.findIndex((e) => e.customerId === customerId); }
  public getPosition(customerId: string): number { return this.indexOf(customerId); }
  public getEntry(customerId: string): CustomerQueueEntry | null { const e = this.entries.find((x) => x.customerId === customerId); return e ? { ...e } : null; }
  public getQueuePointId(customerId: string): string | null { const index = this.indexOf(customerId); return index < 0 ? null : this.queuePointIds[index]!; }
  /** 追加到队尾；重复加入幂等返回原位置。 */
  public join(customerId: string, minute: number): number {
    if (customerId.trim() === "" || !Number.isSafeInteger(minute) || minute < 0) throw new Error("CUSTOMER_QUEUE_INVALID_JOIN");
    const existing = this.indexOf(customerId);
    if (existing >= 0) return existing;
    if (this.isFull()) return -1;
    this.entries.push({ customerId, arrival: "walking", joinedAtMinute: minute });
    return this.entries.length - 1;
  }
  public markArrived(customerId: string): boolean {
    const index = this.indexOf(customerId);
    if (index < 0) return false;
    this.entries[index] = { ...this.entries[index]!, arrival: "arrived" };
    return true;
  }
  /** 只有队首且实际到达者可被服务。 */
  public getServiceableHead(): CustomerQueueEntry | null {
    const head = this.entries[0];
    return head !== undefined && head.arrival === "arrived" ? { ...head } : null;
  }
  public leave(customerId: string): boolean {
    const index = this.indexOf(customerId);
    if (index < 0) return false;
    this.entries.splice(index, 1);
    return true;
  }
  public clear(): void { this.entries = []; }
  public exportSnapshot(): CustomerQueueSnapshot {
    return { schemaVersion: 1, capacity: this.capacity, entries: this.entries.map((e) => ({ ...e })) };
  }
  public restoreSnapshot(raw: unknown): void {
    const fail = (detail: string): never => { throw new Error(`INVALID_CUSTOMER_QUEUE_SNAPSHOT:${detail}`); };
    if (typeof raw !== "object" || raw === null || Array.isArray(raw)) fail("root");
    const s = raw as Record<string, unknown>;
    if (s.schemaVersion !== 1 || s.capacity !== this.capacity || !Array.isArray(s.entries)) fail("header");
    const rawEntries = s.entries as unknown[];
    if (rawEntries.length > this.capacity) fail("capacity");
    const ids = new Set<string>(); const entries: CustomerQueueEntry[] = [];
    for (const value of rawEntries) {
      if (typeof value !== "object" || value === null || Array.isArray(value)) fail("entry");
      const e = value as Record<string, unknown>;
      if (typeof e.customerId !== "string" || !/^customer_\d{6}$/.test(e.customerId) || ids.has(e.customerId)) fail("customerId");
      if (e.arrival !== "walking" && e.arrival !== "arrived") fail("arrival");
      if (!Number.isSafeInteger(e.joinedAtMinute) || (e.joinedAtMinute as number) < 0) fail("joinedAt");
      const customerId = e.customerId as string; const arrival = e.arrival as "walking" | "arrived";
      ids.add(customerId); entries.push({ customerId, arrival, joinedAtMinute: e.joinedAtMinute as number });
    }
    this.entries = entries;
  }
}

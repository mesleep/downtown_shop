import { EconomyError, requirePositiveInteger } from "../economy/EconomyError";
import { addCents, assertMoneyCents, subtractCents, type MoneyCents } from "../economy/Money";
import {
  calculateCostOutCents,
  type InventoryContainerKind,
  type InventoryRecord,
} from "./InventoryRecord";

function freezeRecord(record: InventoryRecord): InventoryRecord {
  return Object.freeze({ ...record });
}

/**
 * 一个仓库或货架容器。数量、预留、成本只能通过本类原语修改；
 * 上层在克隆的临时状态上执行后一次性提交，因此这里不需要持久化锁。
 */
export class InventoryContainer {
  private readonly records = new Map<string, InventoryRecord>();
  private readonly capacity: number;

  public constructor(
    public readonly containerId: string,
    public readonly kind: InventoryContainerKind,
    capacity: number,
  ) {
    this.capacity = requirePositiveInteger(capacity, "容器容量", "INVALID_CAPACITY");
  }

  public static fromRecords(
    containerId: string,
    kind: InventoryContainerKind,
    capacity: number,
    records: readonly InventoryRecord[],
  ): InventoryContainer {
    const container = new InventoryContainer(containerId, kind, capacity);
    for (const record of records) {
      container.records.set(record.itemId, freezeRecord(record));
    }
    return container;
  }

  public getCapacity(): number {
    return this.capacity;
  }

  public getRecords(): readonly InventoryRecord[] {
    return Object.freeze(Array.from(this.records.values(), freezeRecord));
  }

  public getRecord(itemId: string): InventoryRecord | null {
    const record = this.records.get(itemId);
    return record === undefined ? null : record;
  }

  public getQuantity(itemId: string): number {
    return this.records.get(itemId)?.quantity ?? 0;
  }

  public getReservedQuantity(itemId: string): number {
    return this.records.get(itemId)?.reservedQuantity ?? 0;
  }

  public getAvailableQuantity(itemId: string): number {
    const record = this.records.get(itemId);
    return record === undefined ? 0 : record.quantity - record.reservedQuantity;
  }

  public getTotalQuantity(): number {
    let total = 0;
    for (const record of this.records.values()) {
      total += record.quantity;
      if (!Number.isSafeInteger(total)) {
        throw new EconomyError("QUANTITY_OVERFLOW", "容器库存合计超出安全整数范围。");
      }
    }
    return total;
  }

  public getTotalCostCents(): MoneyCents {
    let total: MoneyCents = 0;
    for (const record of this.records.values()) {
      total = addCents(total, record.totalCostCents);
    }
    return total;
  }

  public getRemainingCapacity(): number {
    return this.capacity - this.getTotalQuantity();
  }

  /** 入库/转移到本容器：成本由调用方提供并原样计入，不改变数量×成本的守恒。 */
  public addStock(itemId: string, quantity: number, totalCostCents: MoneyCents): void {
    requirePositiveInteger(quantity, "入库数量");
    assertMoneyCents(totalCostCents, "入库总成本");
    if (quantity > this.getRemainingCapacity()) {
      throw new EconomyError("CAPACITY_EXCEEDED", `容器 ${this.containerId} 容量不足。`);
    }
    const existing = this.records.get(itemId);
    const nextQuantity = (existing?.quantity ?? 0) + quantity;
    if (!Number.isSafeInteger(nextQuantity)) {
      throw new EconomyError("QUANTITY_OVERFLOW", "库存数量超出安全整数范围。");
    }
    const nextCost = addCents(existing?.totalCostCents ?? 0, totalCostCents);
    this.records.set(itemId, freezeRecord({
      itemId,
      containerId: this.containerId,
      quantity: nextQuantity,
      reservedQuantity: existing?.reservedQuantity ?? 0,
      totalCostCents: nextCost,
    }));
  }

  /** 移出未预留库存并返回随货成本；不会移动任何 reservedQuantity。 */
  public removeAvailable(itemId: string, quantity: number): MoneyCents {
    requirePositiveInteger(quantity, "出库数量");
    const existing = this.records.get(itemId);
    if (existing === undefined || existing.quantity - existing.reservedQuantity < quantity) {
      throw new EconomyError("INSUFFICIENT_AVAILABLE_STOCK", `容器 ${this.containerId} 的商品 ${itemId} 可用库存不足。`);
    }
    const costOut = calculateCostOutCents(existing.totalCostCents, existing.quantity, quantity);
    const nextQuantity = existing.quantity - quantity;
    const nextReserved = existing.reservedQuantity;
    const nextCost = subtractCents(existing.totalCostCents, costOut);
    if (nextQuantity === 0) {
      if (nextReserved !== 0 || nextCost !== 0) {
        throw new EconomyError("INVENTORY_INVARIANT", "清空库存时仍有预留或剩余成本。");
      }
      this.records.delete(itemId);
    } else {
      this.records.set(itemId, freezeRecord({
        ...existing,
        quantity: nextQuantity,
        reservedQuantity: nextReserved,
        totalCostCents: nextCost,
      }));
    }
    return costOut;
  }

  public reserve(itemId: string, quantity: number): void {
    requirePositiveInteger(quantity, "预留数量");
    const existing = this.records.get(itemId);
    if (existing === undefined || existing.quantity - existing.reservedQuantity < quantity) {
      throw new EconomyError("INSUFFICIENT_AVAILABLE_STOCK", `容器 ${this.containerId} 的商品 ${itemId} 可用库存不足，无法预留。`);
    }
    this.records.set(itemId, freezeRecord({
      ...existing,
      reservedQuantity: existing.reservedQuantity + quantity,
    }));
  }

  public releaseReservation(itemId: string, quantity: number): void {
    requirePositiveInteger(quantity, "释放预留数量");
    const existing = this.records.get(itemId);
    if (existing === undefined || existing.reservedQuantity < quantity) {
      throw new EconomyError("RESERVATION_MISMATCH", `容器 ${this.containerId} 的商品 ${itemId} 预留量不足。`);
    }
    this.records.set(itemId, freezeRecord({
      ...existing,
      reservedQuantity: existing.reservedQuantity - quantity,
    }));
  }

  /** 完成销售：同时扣实际数量与预留，返回本次售出的实际成本。 */
  public consumeReserved(itemId: string, quantity: number): MoneyCents {
    requirePositiveInteger(quantity, "销售数量");
    const existing = this.records.get(itemId);
    if (existing === undefined || existing.reservedQuantity < quantity || existing.quantity < quantity) {
      throw new EconomyError("RESERVATION_MISMATCH", `容器 ${this.containerId} 的商品 ${itemId} 预留量不足，无法结算。`);
    }
    const costOut = calculateCostOutCents(existing.totalCostCents, existing.quantity, quantity);
    const nextQuantity = existing.quantity - quantity;
    const nextReserved = existing.reservedQuantity - quantity;
    const nextCost = subtractCents(existing.totalCostCents, costOut);
    if (nextQuantity === 0) {
      if (nextReserved !== 0 || nextCost !== 0) {
        throw new EconomyError("INVENTORY_INVARIANT", "最后一件商品售出后成本/预留未结清。");
      }
      this.records.delete(itemId);
    } else {
      this.records.set(itemId, freezeRecord({
        ...existing,
        quantity: nextQuantity,
        reservedQuantity: nextReserved,
        totalCostCents: nextCost,
      }));
    }
    return costOut;
  }

  public clone(): InventoryContainer {
    const copy = new InventoryContainer(this.containerId, this.kind, this.capacity);
    for (const [itemId, record] of this.records) {
      copy.records.set(itemId, freezeRecord(record));
    }
    return copy;
  }
}

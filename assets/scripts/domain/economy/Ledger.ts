import { EconomyError, requireNonEmptyString } from "./EconomyError";
import type { MoneyCents } from "./Money";
import { copyGameTime, type GameTime } from "../time/GameTime";

export type LedgerEntryType = "purchase" | "sale" | "expense" | "upgrade" | "layout" | "food_waste" | "equipment_purchase";

export interface LedgerEntry {
  readonly entryId: string;
  readonly transactionId: string;
  readonly shopId: string;
  readonly gameTime: GameTime;
  readonly type: LedgerEntryType;
  readonly cashDeltaCents: MoneyCents;
  readonly revenueCents: MoneyCents;
  readonly costOfGoodsSoldCents: MoneyCents;
  readonly operatingExpenseCents: MoneyCents;
}

function freezeEntry(entry: LedgerEntry): LedgerEntry {
  // 固定字段顺序，保证账本对象经 JSON 往返后的序列化也稳定。
  return Object.freeze({
    entryId: entry.entryId,
    transactionId: entry.transactionId,
    shopId: entry.shopId,
    gameTime: Object.freeze(copyGameTime(entry.gameTime)),
    type: entry.type,
    cashDeltaCents: entry.cashDeltaCents,
    revenueCents: entry.revenueCents,
    costOfGoodsSoldCents: entry.costOfGoodsSoldCents,
    operatingExpenseCents: entry.operatingExpenseCents,
  });
}

/** 只追加的现金/经营结果账本；库存转移与改价不产生账本记录。 */
export class Ledger {
  private readonly entries: LedgerEntry[] = [];
  private readonly entryIds = new Set<string>();

  private saleCount = 0;

  public getSaleCount(): number { return this.saleCount; }

  public append(entry: LedgerEntry): void {
    requireNonEmptyString(entry.entryId, "账本 entryId");
    requireNonEmptyString(entry.transactionId, "账本 transactionId");
    if (this.entryIds.has(entry.entryId)) {
      throw new EconomyError("DUPLICATE_LEDGER_ENTRY", `账本记录 ID 重复：${entry.entryId}。`);
    }
    this.entryIds.add(entry.entryId);
    this.entries.push(freezeEntry(entry));
    if (entry.type === "sale") this.saleCount += 1;
  }

  public getEntries(): readonly LedgerEntry[] {
    return Object.freeze(this.entries.slice());
  }

  public clone(): Ledger {
    const copy = new Ledger();
    // 记录和时间戳均已冻结。克隆只隔离容器，保留交易回滚边界。
    for (const entry of this.entries) {
      copy.entries.push(entry);
      copy.entryIds.add(entry.entryId);
    }
    copy.saleCount = this.saleCount;
    return copy;
  }
}

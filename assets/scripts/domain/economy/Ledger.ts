import { EconomyError, requireNonEmptyString } from "./EconomyError";
import type { MoneyCents } from "./Money";
import { copyGameTime, type GameTime } from "../time/GameTime";

export type LedgerEntryType = "purchase" | "sale" | "expense" | "upgrade";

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

  public append(entry: LedgerEntry): void {
    requireNonEmptyString(entry.entryId, "账本 entryId");
    requireNonEmptyString(entry.transactionId, "账本 transactionId");
    if (this.entryIds.has(entry.entryId)) {
      throw new EconomyError("DUPLICATE_LEDGER_ENTRY", `账本记录 ID 重复：${entry.entryId}。`);
    }
    this.entryIds.add(entry.entryId);
    this.entries.push(freezeEntry(entry));
  }

  public getEntries(): readonly LedgerEntry[] {
    return Object.freeze(this.entries.map((entry) => freezeEntry(entry)));
  }

  public clone(): Ledger {
    const copy = new Ledger();
    for (const entry of this.entries) {
      copy.append(entry);
    }
    return copy;
  }
}

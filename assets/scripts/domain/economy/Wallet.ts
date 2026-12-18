import { EconomyError } from "./EconomyError";
import { addCents, assertMoneyCents, subtractCents, type MoneyCents } from "./Money";

/** 门店钱包只保存非负整数分；入账/出账是内部原语，外部只能通过用例事务修改。 */
export class Wallet {
  private balanceCents: MoneyCents;

  public constructor(initialBalanceCents: MoneyCents) {
    assertMoneyCents(initialBalanceCents, "钱包余额");
    this.balanceCents = initialBalanceCents;
  }

  public getBalanceCents(): MoneyCents {
    return this.balanceCents;
  }

  public credit(amountCents: MoneyCents): void {
    assertMoneyCents(amountCents, "入账金额");
    const next = addCents(this.balanceCents, amountCents);
    if (next < 0) {
      throw new EconomyError("MONEY_OVERFLOW", "钱包余额异常。");
    }
    this.balanceCents = next;
  }

  public debit(amountCents: MoneyCents): void {
    assertMoneyCents(amountCents, "支出金额");
    if (amountCents > this.balanceCents) {
      throw new EconomyError("INSUFFICIENT_FUNDS", "钱包余额不足。");
    }
    this.balanceCents = subtractCents(this.balanceCents, amountCents);
  }

  public clone(): Wallet {
    return new Wallet(this.balanceCents);
  }
}

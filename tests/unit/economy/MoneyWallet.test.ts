import { describe, expect, it } from "vitest";
import { EconomyError } from "../../../assets/scripts/domain/economy/EconomyError";
import {
  addCents,
  assertMoneyCents,
  isValidMoneyCents,
  multiplyCents,
  subtractCents,
} from "../../../assets/scripts/domain/economy/Money";
import { Wallet } from "../../../assets/scripts/domain/economy/Wallet";
import { createEconomy, SHOP_ID } from "../../fixtures/economy/EconomyFixture";

function expectCode(action: () => unknown, code: string): void {
  try {
    action();
  } catch (error: unknown) {
    expect(error).toBeInstanceOf(EconomyError);
    expect((error as EconomyError).code).toBe(code);
    return;
  }
  throw new Error(`Expected EconomyError ${code}`);
}

describe("TASK-005 E01/E02 货币、钱包与初始资金", () => {
  it("E01 初始资金读取 balance 的300000分，初始库存0，门店/设备来自 shops 配置", () => {
    const economy = createEconomy();
    expect(economy.shopId).toBe(SHOP_ID);
    expect(economy.getWalletBalanceCents()).toBe(300000);
    expect(economy.getTotalInventoryQuantity()).toBe(0);
    expect(economy.getInventoryValueCents()).toBe(0);
    expect(economy.getShopLevel()).toBe(1);
    expect(economy.getEquipmentIds()).toEqual(["equipment_basic_checkout"]);
    expect(economy.getRetailPrice("item_bottled_water")).toBe(150);
    expect(economy.getLedgerEntries()).toHaveLength(0);
  });

  it("E02 货币只接受非负安全整数分，NaN/Infinity/小数/负数/字符串/超安全整数全部拒绝", () => {
    const illegal: unknown[] = [
      Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, 1.5, -1, "110", null, undefined,
      Number.MAX_SAFE_INTEGER + 1,
    ];
    for (const value of illegal) {
      expect(isValidMoneyCents(value), String(value)).toBe(false);
      expectCode(() => assertMoneyCents(value), "INVALID_MONEY");
    }
    expect(isValidMoneyCents(0)).toBe(true);
    expect(isValidMoneyCents(Number.MAX_SAFE_INTEGER)).toBe(true);
  });

  it("E02 加法/乘法溢出拒绝，不返回近似值或 -Infinity", () => {
    expect(addCents(110, 150)).toBe(260);
    expect(subtractCents(300, 150)).toBe(150);
    expect(subtractCents(150, 300)).toBe(-150);
    expectCode(() => addCents(Number.MAX_SAFE_INTEGER, 1), "MONEY_OVERFLOW");
    expectCode(() => subtractCents(-Number.MAX_SAFE_INTEGER, 1), "MONEY_OVERFLOW");
    expect(multiplyCents(110, 10)).toBe(1100);
    expectCode(() => multiplyCents(Number.MAX_SAFE_INTEGER, 2), "MONEY_OVERFLOW");
    expectCode(() => multiplyCents(110, 1.5), "INVALID_QUANTITY");
    expectCode(() => multiplyCents(110, -1), "INVALID_QUANTITY");
  });

  it("E02 钱包不得为负；非法入账/透支失败且原余额不变，入账溢出拒绝", () => {
    const wallet = new Wallet(300000);
    wallet.debit(1100);
    expect(wallet.getBalanceCents()).toBe(298900);
    wallet.credit(600);
    expect(wallet.getBalanceCents()).toBe(299500);
    expectCode(() => wallet.debit(299501), "INSUFFICIENT_FUNDS");
    expect(wallet.getBalanceCents()).toBe(299500);
    for (const illegal of [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expectCode(() => wallet.debit(illegal), "INVALID_MONEY");
      expectCode(() => wallet.credit(illegal), "INVALID_MONEY");
    }
    const huge = new Wallet(Number.MAX_SAFE_INTEGER);
    expectCode(() => huge.credit(1), "MONEY_OVERFLOW");
    expect(huge.getBalanceCents()).toBe(Number.MAX_SAFE_INTEGER);
    expectCode(() => new Wallet(-1), "INVALID_MONEY");
    const clone = wallet.clone();
    clone.debit(100);
    expect(wallet.getBalanceCents()).toBe(299500);
    expect(clone.getBalanceCents()).toBe(299400);
  });
});

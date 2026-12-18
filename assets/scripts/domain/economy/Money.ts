import {
  EconomyError,
  isNonNegativeSafeInteger,
  isPositiveSafeInteger,
  requireNonEmptyString,
} from "./EconomyError";

/** 所有金额均为整数分；不使用浮点元或字符串金额参与计算。 */
export type MoneyCents = number;

const MAX_SAFE = Number.MAX_SAFE_INTEGER;
const MAX_SAFE_BIGINT = BigInt(Number.MAX_SAFE_INTEGER);

export function isValidMoneyCents(value: unknown): value is MoneyCents {
  return isNonNegativeSafeInteger(value);
}

export function isValidSignedCents(value: unknown): value is MoneyCents {
  return typeof value === "number" && Number.isSafeInteger(value);
}

export function assertMoneyCents(value: unknown, label = "金额"): asserts value is MoneyCents {
  if (!isValidMoneyCents(value)) {
    throw new EconomyError("INVALID_MONEY", `${label}必须是非负安全整数分。`);
  }
}

export function assertPositivePriceCents(value: unknown, label = "售价"): asserts value is MoneyCents {
  if (!isPositiveSafeInteger(value)) {
    throw new EconomyError("INVALID_PRICE", `${label}必须是正安全整数分。`);
  }
}

export function assertSignedCents(value: unknown, label = "现金变化"): asserts value is MoneyCents {
  if (!isValidSignedCents(value)) {
    throw new EconomyError("INVALID_MONEY", `${label}必须是安全整数分。`);
  }
}

/** 加两个有符号安全整数分；溢出时拒绝而不是丢精度。 */
export function addCents(left: MoneyCents, right: MoneyCents): MoneyCents {
  assertSignedCents(left, "左操作数");
  assertSignedCents(right, "右操作数");
  const result = BigInt(left) + BigInt(right);
  if (result > MAX_SAFE_BIGINT || result < -MAX_SAFE_BIGINT) {
    throw new EconomyError("MONEY_OVERFLOW", "金额加法超出安全整数范围。");
  }
  return Number(result);
}

export function subtractCents(left: MoneyCents, right: MoneyCents): MoneyCents {
  assertSignedCents(left, "左操作数");
  assertSignedCents(right, "右操作数");
  const result = BigInt(left) - BigInt(right);
  if (result > MAX_SAFE_BIGINT || result < -MAX_SAFE_BIGINT) {
    throw new EconomyError("MONEY_OVERFLOW", "金额减法超出安全整数范围。");
  }
  return Number(result);
}

/** 单价 × 非负整数数量；用 BigInt 中间值保证溢出在任何状态修改前被拒绝。 */
export function multiplyCents(unitCents: MoneyCents, quantity: number): MoneyCents {
  assertMoneyCents(unitCents, "单价");
  if (!isNonNegativeSafeInteger(quantity)) {
    throw new EconomyError("INVALID_QUANTITY", "数量必须是非负安全整数。");
  }
  const result = BigInt(unitCents) * BigInt(quantity);
  if (result > MAX_SAFE_BIGINT) {
    throw new EconomyError("MONEY_OVERFLOW", "金额乘法超出安全整数范围。");
  }
  return Number(result);
}

export function sumCents(values: readonly MoneyCents[]): MoneyCents {
  let total: MoneyCents = 0;
  for (const value of values) {
    assertMoneyCents(value, "金额");
    total = addCents(total, value);
    if (total > MAX_SAFE) {
      throw new EconomyError("MONEY_OVERFLOW", "金额合计超出安全整数范围。");
    }
  }
  return total;
}

export function negateCents(value: MoneyCents): MoneyCents {
  assertSignedCents(value, "金额");
  return value === 0 ? 0 : -value;
}

export function requireIdentifier(value: unknown, label: string): string {
  return requireNonEmptyString(value, label);
}

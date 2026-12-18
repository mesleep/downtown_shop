/** 经营核心的可预期失败：调用方可用 code 分支，失败不携带部分提交。 */
export class EconomyError extends Error {
  public constructor(
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "EconomyError";
  }
}

export function isNonNegativeSafeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

export function isPositiveSafeInteger(value: unknown): value is number {
  return isNonNegativeSafeInteger(value) && value > 0;
}

export function requireNonNegativeInteger(value: unknown, label: string, code = "INVALID_QUANTITY"): number {
  if (!isNonNegativeSafeInteger(value)) {
    throw new EconomyError(code, `${label}必须是非负安全整数。`);
  }
  return value;
}

export function requirePositiveInteger(value: unknown, label: string, code = "INVALID_QUANTITY"): number {
  if (!isPositiveSafeInteger(value)) {
    throw new EconomyError(code, `${label}必须是正安全整数。`);
  }
  return value;
}

export function requireNonEmptyString(value: unknown, label: string, code = "INVALID_IDENTIFIER"): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new EconomyError(code, `${label}必须是非空字符串。`);
  }
  return value;
}

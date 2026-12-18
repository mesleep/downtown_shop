export const XORSHIFT32_ALGORITHM = "xorshift32-v1" as const;

export type RandomAlgorithm = typeof XORSHIFT32_ALGORITHM;

export interface RandomState {
  readonly algorithm: RandomAlgorithm;
  readonly state: number;
}

export interface DeterministicRandom {
  nextUint32(): number;
  nextFloat(): number;
  snapshot(): RandomState;
}

export type RandomErrorCode =
  | "INVALID_SEED"
  | "ZERO_SEED"
  | "INVALID_RANDOM_STATE"
  | "UNSUPPORTED_RANDOM_ALGORITHM";

export class RandomError extends Error {
  public constructor(
    public readonly code: RandomErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "RandomError";
  }
}

const UINT32_RANGE = 0xffffffff;
const UINT32_DENOMINATOR = 0x100000000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isUint32(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= UINT32_RANGE;
}

/**
 * xorshift32-v1：固定 32 位无符号状态与移位参数，输出序列属于持久化语义的一部分。
 * 修改算法必须使用新版本名并保留旧版本的恢复/测试向量。
 */
export class XorShift32Random implements DeterministicRandom {
  private state: number;

  private constructor(state: number) {
    this.state = state;
  }

  public static fromSeed(seed: number): XorShift32Random {
    if (!isUint32(seed)) {
      throw new RandomError("INVALID_SEED", "Seed must be an unsigned 32-bit integer.");
    }
    if (seed === 0) {
      throw new RandomError("ZERO_SEED", "Zero is not a valid xorshift32 seed.");
    }
    return new XorShift32Random(seed);
  }

  public static fromSnapshot(snapshot: unknown): XorShift32Random {
    if (!isRecord(snapshot)) {
      throw new RandomError("INVALID_RANDOM_STATE", "Random state must be an object.");
    }
    if (typeof snapshot.algorithm !== "string") {
      throw new RandomError("INVALID_RANDOM_STATE", "Random state must name its algorithm.");
    }
    if (snapshot.algorithm !== XORSHIFT32_ALGORITHM) {
      throw new RandomError(
        "UNSUPPORTED_RANDOM_ALGORITHM",
        `Unsupported random algorithm: ${snapshot.algorithm}.`,
      );
    }
    if (!isUint32(snapshot.state) || snapshot.state === 0) {
      throw new RandomError(
        "INVALID_RANDOM_STATE",
        "xorshift32-v1 state must be an unsigned 32-bit integer in 1..4294967295.",
      );
    }
    return new XorShift32Random(snapshot.state);
  }

  public nextUint32(): number {
    let value = this.state;
    value ^= value << 13;
    value >>>= 0;
    value ^= value >>> 17;
    value ^= value << 5;
    value >>>= 0;
    this.state = value;
    return value;
  }

  public nextFloat(): number {
    return this.nextUint32() / UINT32_DENOMINATOR;
  }

  public snapshot(): RandomState {
    return { algorithm: XORSHIFT32_ALGORITHM, state: this.state };
  }
}

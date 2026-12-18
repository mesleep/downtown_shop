import { describe, expect, it } from "vitest";
import {
  RandomError,
  XorShift32Random,
  type RandomState,
} from "../../../assets/scripts/domain/random/DeterministicRandom";

function expectRandomError(action: () => void, code: RandomError["code"]): void {
  try {
    action();
  } catch (error: unknown) {
    expect(error).toBeInstanceOf(RandomError);
    expect((error as RandomError).code).toBe(code);
    return;
  }
  throw new Error("Expected RandomError");
}

function drawUint32(random: XorShift32Random, count: number): number[] {
  const values: number[] = [];
  for (let index = 0; index < count; index += 1) {
    values.push(random.nextUint32());
  }
  return values;
}

describe("xorshift32-v1 deterministic random", () => {
  it("固定种子输出向量被钉住，防止无意修改随机算法", () => {
    expect(drawUint32(XorShift32Random.fromSeed(1), 8)).toEqual([
      270369, 67634689, 2647435461, 307599695, 2398689233, 745495504, 632435482, 435756210,
    ]);
    expect(drawUint32(XorShift32Random.fromSeed(0x12345678), 8)).toEqual([
      2274908837, 358294691, 1210119364, 2176035992, 1882851208, 698933837, 2311737117,
      3306712617,
    ]);
  });

  it("T12 同一种子产生完全相同的序列", () => {
    const first = XorShift32Random.fromSeed(0x12345678);
    const second = XorShift32Random.fromSeed(0x12345678);
    expect(drawUint32(first, 32)).toEqual(drawUint32(second, 32));
    expect(first.snapshot()).toEqual(second.snapshot());
  });

  it("T13 不同种子产生不同的测试序列", () => {
    const first = drawUint32(XorShift32Random.fromSeed(1), 8);
    const second = drawUint32(XorShift32Random.fromSeed(2), 8);
    expect(first).not.toEqual(second);
  });

  it("T14 保存并恢复随机状态后后续序列完全相同", () => {
    const original = XorShift32Random.fromSeed(0x12345678);
    drawUint32(original, 3);
    const saved = original.snapshot();
    expect(saved.algorithm).toBe("xorshift32-v1");
    const originalTail = drawUint32(original, 8);

    const restored = XorShift32Random.fromSnapshot(JSON.parse(JSON.stringify(saved)) as RandomState);
    expect(drawUint32(restored, 8)).toEqual(originalTail);
  });

  it("nextFloat 位于 [0, 1)，且与 nextUint32 的固定向量一致", () => {
    const integerRandom = XorShift32Random.fromSeed(1);
    const floatRandom = XorShift32Random.fromSeed(1);
    for (let index = 0; index < 1000; index += 1) {
      const expected = integerRandom.nextUint32() / 0x100000000;
      const actual = floatRandom.nextFloat();
      expect(actual).toBeGreaterThanOrEqual(0);
      expect(actual).toBeLessThan(1);
      expect(actual).toBe(expected);
    }
  });

  it("读取快照不消耗随机序列，外部修改快照不影响内部状态", () => {
    const random = XorShift32Random.fromSeed(0x12345678);
    drawUint32(random, 2);
    const snapshot = random.snapshot();
    (snapshot as { state: number }).state = 0;
    const next = random.nextUint32();
    expect(next).toBeGreaterThan(0);
    expect(next).toBe(1210119364);
    const fresh = XorShift32Random.fromSnapshot({ algorithm: "xorshift32-v1", state: 0x12345678 });
    expect(drawUint32(fresh, 3)).toEqual([
      2274908837, 358294691, 1210119364,
    ]);
  });

  it("拒绝非法种子和零种子", () => {
    expectRandomError(() => XorShift32Random.fromSeed(0), "ZERO_SEED");
    for (const seed of [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 0x100000000]) {
      expectRandomError(() => XorShift32Random.fromSeed(seed), "INVALID_SEED");
    }
  });

  it("拒绝非法随机状态和不支持的算法版本", () => {
    for (const snapshot of [
      null,
      [],
      {},
      { algorithm: "xorshift32-v1", state: 0 },
      { algorithm: "xorshift32-v1", state: -1 },
      { algorithm: "xorshift32-v1", state: 1.5 },
      { algorithm: "xorshift32-v1", state: 0x100000000 },
      { algorithm: "xorshift32-v1", state: "1" },
    ]) {
      expectRandomError(() => XorShift32Random.fromSnapshot(snapshot), "INVALID_RANDOM_STATE");
    }
    expectRandomError(
      () => XorShift32Random.fromSnapshot({ algorithm: "xorshift64-v2", state: 1 }),
      "UNSUPPORTED_RANDOM_ALGORITHM",
    );
  });
});

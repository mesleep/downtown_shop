import { describe, expect, it } from "vitest";
import { CustomerCheckoutQueue } from "../../../assets/scripts/domain/customer/CustomerCheckoutQueue";

describe("TASK-007B CB11–CB15 收银 FIFO 队列", () => {
  it("容量3、按加入顺序分配位置，前往中也占位，仅实际到达队首可服务", () => {
    const q = new CustomerCheckoutQueue(3, ["q1", "q2", "q3"]);
    expect(q.join("customer_000001", 10)).toBe(0);
    expect(q.join("customer_000002", 10)).toBe(1);
    expect(q.join("customer_000003", 11)).toBe(2);
    expect(q.isFull()).toBe(true);
    expect(q.join("customer_000004", 12)).toBe(-1);
    expect(q.join("customer_000002", 12)).toBe(1);
    expect(q.getEntries().map((e) => e.customerId)).toEqual(["customer_000001", "customer_000002", "customer_000003"]);
    expect(q.getQueuePointId("customer_000003")).toBe("q3");
    expect(q.getServiceableHead()).toBeNull();
    expect(q.markArrived("customer_000002")).toBe(true);
    expect(q.getServiceableHead()).toBeNull();
    expect(q.markArrived("customer_000001")).toBe(true);
    expect(q.getServiceableHead()).toMatchObject({ customerId: "customer_000001", arrival: "arrived" });
  });
  it("队首离开后其他人前移释放名额；快照恢复顺序，重复/非法快照拒绝", () => {
    const q = new CustomerCheckoutQueue(3, ["q1", "q2", "q3"]);
    q.join("customer_000001", 10); q.join("customer_000002", 11); q.join("customer_000003", 12);
    q.markArrived("customer_000001");
    expect(q.leave("customer_000001")).toBe(true);
    expect(q.getEntries().map((e) => [e.customerId, q.getQueuePointId(e.customerId)])).toEqual([["customer_000002", "q1"], ["customer_000003", "q2"]]);
    expect(q.join("customer_000004", 15)).toBe(2);
    const snap = JSON.parse(JSON.stringify(q.exportSnapshot()));
    const restored = new CustomerCheckoutQueue(3, ["q1", "q2", "q3"]); restored.restoreSnapshot(snap);
    expect(restored.exportSnapshot()).toEqual(q.exportSnapshot());
    expect(restored.leave("customer_000003")).toBe(true);
    expect(restored.getEntries().map((e) => e.customerId)).toEqual(["customer_000002", "customer_000004"]);
    const beforeInvalid = JSON.parse(JSON.stringify(restored.exportSnapshot()));
    const dup = JSON.parse(JSON.stringify(snap)); dup.entries[1].customerId = dup.entries[0].customerId; expect(() => restored.restoreSnapshot(dup)).toThrow();
    const tooMany = JSON.parse(JSON.stringify(snap)); tooMany.entries.push({ ...tooMany.entries[0], customerId: "customer_000005" }); expect(() => restored.restoreSnapshot(tooMany)).toThrow();
    const bad = JSON.parse(JSON.stringify(snap)); bad.entries[0].customerId = "x"; expect(() => restored.restoreSnapshot(bad)).toThrow();
    expect(restored.exportSnapshot()).toEqual(beforeInvalid); // 非法恢复不修改原队列
  });
});

import { describe, expect, it } from "vitest";
import { EmployeeEndurance, migrateStaminaBpsToUnits, type ActualActivity, type RestSlotEvidence } from "../../../assets/scripts/domain/employee/EmployeeEndurance";
const profile = (capacityUnits = 10000, restRecoveryMultiplierBps = 10000) => ({ employeeId: "employee_test", profileRevision: "v1", capacityUnits, restRecoveryMultiplierBps });
const work = (kind: "walking" | "carrying" | "cashier" | "cooking" = "cashier"): ActualActivity => ({
  kind, role: kind === "cooking" ? "cook" : kind === "carrying" ? "restock" : "cashier",
});
describe("TASK-039C1 真实体力、休息和负荷政策", () => {
  it("容量差异、真实观测最大负荷、闲置不回血；每分钟恰好一次且不补造漏分钟", () => {
    const a = new EmployeeEndurance(profile(10000), 0);
    const b = new EmployeeEndurance(profile(12000), 0);
    for (let m = 1; m <= 300; m++) {
      a.recordMinute(m, [work("cashier"), work("cooking")], 70);
      b.recordMinute(m, [work("cashier"), work("cooking")], 70);
    }
    expect(a.getView()).toMatchObject({ staminaUnits: 2200, forcedRest: true, phase: "draining", workload: { activeMinutes: 300, loadUnits: 7800, roleMinutes: { cook: 300 }, actualSwitches: 0 } });
    expect(b.getView()).toMatchObject({ staminaUnits: 4200, forcedRest: false, phase: "available" });
    expect(a.canStartWork(1)).toBe(false);
    expect(b.canStartWork(3400)).toBe(false);
    for (let m = 301; m <= 310; m++) a.recordMinute(m, [{ kind: "idle" }], 70);
    expect(a.getView().staminaUnits).toBe(2200);
    const snap = a.exportSnapshot();
    expect(a.recordMinute(310, [work()], 70)).toEqual({ processed: false, settlement: null });
    expect(() => a.recordMinute(312, [], 70)).toThrow("NONCONTIGUOUS");
    expect(a.exportSnapshot()).toEqual(snap);
  });
  it("安全边界与强制休息：原地恢复慢，15分钟及70%均需满足，工作不能在休息偷跑", () => {
    const a = new EmployeeEndurance(profile(), 0, undefined, 2400);
    expect(a.getView()).toMatchObject({ phase: "draining", forcedRest: true });
    expect(a.resume()).toBe(false);
    a.recordMinute(1, [work()], 70); // real in-flight service may finish
    expect(a.enterRestAtSafeBoundary()).toBe(true);
    expect(a.getView().phase).toBe("resting_here");
    expect(() => a.recordMinute(2, [work()], 70)).toThrow("CONFLICTING");
    for (let m = 2; m <= 16; m++) a.recordMinute(m, [], 70);
    expect(a.getView()).toMatchObject({ staminaUnits: 3582, restMinutes: 15, canResume: false });
    while (!a.getView().canResume) a.recordMinute(a.exportSnapshot().lastActivityMinute + 1, [], 70);
    expect(a.getView().staminaUnits).toBeGreaterThanOrEqual(7000);
    expect(a.resume()).toBe(true);
    expect(a.getView()).toMatchObject({ phase: "available", forcedRest: false, restMinutes: 0 });
    const full = new EmployeeEndurance(profile(), 0);
    full.requestRest(); full.enterRestAtSafeBoundary();
    for (let m = 1; m < 15; m++) full.recordMinute(m, [], 70);
    expect(full.resume()).toBe(false);
    full.recordMinute(15, [], 70);
    expect(full.resume()).toBe(true);
  });
  it("独占可达设施实际到位后才恢复；行走不恢复，失效原地降级；没有凭空设施", () => {
    let slot: RestSlotEvidence | null = { slotId: "chair:1", claimed: true, reachable: true, atSlot: false, recoveryUnitsPerMinute: 180 };
    const a = new EmployeeEndurance(profile(), 0, { getRestSlot(id, slotId) {
      expect(id).toBe("employee_test"); return slot?.slotId === slotId ? slot : null;
    } }, 2400);
    expect(a.enterRestAtSafeBoundary("chair:1")).toBe(true);
    expect(a.getView().phase).toBe("to_rest");
    expect(a.arriveAtFacility("chair:1")).toBe(false);
    a.recordMinute(1, [{ kind: "rest_travel" }], 70);
    expect(a.getView()).toMatchObject({ staminaUnits: 2386, restMinutes: 0 });
    slot = { ...slot!, atSlot: true };
    expect(a.arriveAtFacility("chair:1")).toBe(true);
    a.recordMinute(2, [], 70);
    expect(a.getView()).toMatchObject({ staminaUnits: 2566, restMinutes: 1 });
    slot = null;
    a.recordMinute(3, [], 70);
    expect(a.getView()).toMatchObject({ staminaUnits: 2646, restMinutes: 2, phase: "resting_here", slotId: null });
    const imaginary = new EmployeeEndurance(profile(), 0, undefined, 2000);
    imaginary.enterRestAtSafeBoundary("fake-seat");
    expect(imaginary.getView().phase).toBe("resting_here");
    const faster = new EmployeeEndurance(profile(10000, 15000), 0, undefined, 2000);
    faster.enterRestAtSafeBoundary(); faster.recordMinute(1, [], 70);
    expect(faster.getView().staminaUnits).toBe(2120);
    faster.recordMinute(2, [{ kind: "off_shift" }], 70);
    expect(faster.getView().staminaUnits).toBe(2168);
  });
  it("真实连续过载且实际切岗才惩罚：日结一次，空闲不会产生负担，正常日重置", () => {
    const a = new EmployeeEndurance(profile(10000), 0);
    let settlement: ReturnType<typeof a.recordMinute>["settlement"] = null;
    for (let m = 1; m <= 5760; m++) {
      const within = m % 1440;
      if (a.getView().phase === "draining") a.enterRestAtSafeBoundary();
      if (a.getView().canResume) a.resume();
      const active = within > 0 && within <= 220 && m < 4320 && a.getView().phase === "available";
      const actual = active ? [work(Math.floor(within / 10) % 2 === 0 ? "cashier" : "carrying")] : [{ kind: within > 220 ? "off_shift" : "idle" } as const];
      const result = a.recordMinute(m, actual, 40);
      if (within === 0) {
        settlement = result.settlement;
        const dayIndex = Math.floor(m / 1440) - 1;
        if (dayIndex < 3) expect(settlement).toMatchObject({ dayIndex, overloaded: true, motivationDelta: [-1,-3,-6][dayIndex], consecutiveOverloadDays: dayIndex+1, workloadResignationRisk: dayIndex === 2 });
        else expect(settlement).toMatchObject({ dayIndex, overloaded: false, motivationDelta: 0, consecutiveOverloadDays: 0 });
        expect(a.recordMinute(m, [], 40)).toEqual({ processed: false, settlement: null });
      }
    }
    expect(a.getView().consecutiveOverloadDays).toBe(0);
    const idle = new EmployeeEndurance(profile(), 0, undefined, 5000);
    for (let m = 1; m <= 1440; m++) settlement = idle.recordMinute(m, [], 30).settlement;
    expect(settlement).toMatchObject({ overloaded: false, motivationDelta: 0, workloadResignationRisk: false });
    expect(idle.getView().staminaUnits).toBe(5000);
  });
  it("只做同一岗位若实际负荷过大也会过载，合理休息未篡改工作分钟", () => {
    const a = new EmployeeEndurance(profile(3000), 0);
    let settlement: ReturnType<typeof a.recordMinute>["settlement"] = null;
    for (let m = 1; m <= 1440; m++) {
      if (a.getView().phase === "draining") a.enterRestAtSafeBoundary();
      if (a.getView().canResume) a.resume();
      settlement = a.recordMinute(m, a.getView().phase === "available" && m < 1100 ? [work("cooking")] : [], 70).settlement;
      if (m === 1439) expect(a.getView().workload).toMatchObject({ actualSwitches: 0 });
    }
    expect(settlement).toMatchObject({ dayIndex: 0, overloaded: true, motivationDelta: -1 });
  });
  it("旧bps迁移、真实快照恢复和篡改拒绝；跨日后恢复不重复日结", () => {
    expect(migrateStaminaBpsToUnits(4321, 12000)).toBe(5185);
    expect(() => migrateStaminaBpsToUnits(10001, 12000)).toThrow();
    const a = new EmployeeEndurance(profile(), 1438, undefined, 2400);
    a.enterRestAtSafeBoundary(); a.recordMinute(1439, [], 70);
    expect(a.recordMinute(1440, [], 70).settlement?.dayIndex).toBe(0);
    const snap = JSON.parse(JSON.stringify(a.exportSnapshot()));
    const b = new EmployeeEndurance(profile(), 0);
    expect(() => new EmployeeEndurance(profile(12000), 0).restoreSnapshot(snap)).toThrow("ENDURANCE_INVALID_SNAPSHOT");
    b.restoreSnapshot(snap);
    expect(b.exportSnapshot()).toEqual(snap);
    expect(b.recordMinute(1440, [], 70)).toEqual({ processed: false, settlement: null });
    expect(b.recordMinute(1441, [], 70)).toEqual(a.recordMinute(1441, [], 70));
    expect(b.exportSnapshot()).toEqual(a.exportSnapshot());
    for (const patch of [{ staminaUnits: -1 }, { profileRevision: "other" }, { employeeId: "different" }, { slotId: "fake" },
      { forcedRest: false, staminaUnits: 2000 }, { lastSettledLoadDay: -1 }, { restMinutes: 500 }, { phase: "available" }]) {
      const before = b.exportSnapshot();
      expect(() => b.restoreSnapshot({ ...before, ...patch })).toThrow("ENDURANCE_INVALID_SNAPSHOT");
      expect(b.exportSnapshot()).toEqual(before);
    }
    const before = b.exportSnapshot();
    expect(() => b.restoreSnapshot({ ...before, daily: { ...before.daily, activeMinutes: 1 } })).toThrow();
    expect(b.exportSnapshot()).toEqual(before);
  });
});

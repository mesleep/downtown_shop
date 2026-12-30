/** TASK-039C1. Standalone, deterministic employee endurance policy. Executor observations, not assigned tasks, consume energy. */
export const ENDURANCE_POLICY_VERSION = 1 as const;
export type ActualWorkRole = "cashier" | "restock" | "consultation" | "cook" | "service";
export type ActualWorkKind = "walking" | "carrying" | "loading" | "shelving" | "cashier" | "cooking" | "consulting" | "service" | "procurement_walk" | "procurement_carry" | "procurement_process" | "procurement_receive";
export type ActualActivity = { readonly kind: ActualWorkKind; readonly role: ActualWorkRole }
  | { readonly kind: "idle" | "off_shift" | "rest_travel" };
export interface EnduranceProfile {
  readonly employeeId: string;
  readonly profileRevision: string;
  readonly capacityUnits: number;
  readonly restRecoveryMultiplierBps: number;
}
/** Authoritative adapter verifies committed geometry, a reachable exclusive lease owned by employeeId, and actual feet at the slot. */
export interface RestSlotEvidence {
  readonly slotId: string;
  readonly claimed: boolean;
  readonly reachable: boolean;
  readonly atSlot: boolean;
  readonly recoveryUnitsPerMinute: 120 | 180 | 220;
}
export interface EnduranceRestSlotPort {
  getRestSlot(employeeId: string, slotId: string): RestSlotEvidence | null;
}
export type EndurancePhase = "available" | "draining" | "to_rest" | "resting_here" | "resting_facility";
export interface DailyWorkload {
  readonly dayIndex: number;
  readonly activeMinutes: number;
  readonly loadUnits: number;
  readonly roleMinutes: Readonly<Record<ActualWorkRole, number>>;
  readonly actualSwitches: number;
  readonly restMinutes: number;
  readonly lastWorkRole: ActualWorkRole | null;
}
export interface DailyWorkloadSettlement {
  readonly dayIndex: number;
  readonly overloaded: boolean;
  readonly consecutiveOverloadDays: number;
  readonly motivationDelta: number;
  readonly workloadResignationRisk: boolean;
}
export interface EnduranceSnapshot {
  readonly schemaVersion: typeof ENDURANCE_POLICY_VERSION;
  readonly employeeId: string;
  readonly profileRevision: string;
  readonly profileFingerprint: string;
  readonly staminaUnits: number;
  readonly startedAtMinute: number;
  readonly lastActivityMinute: number;
  readonly phase: EndurancePhase;
  readonly forcedRest: boolean;
  readonly restMinutes: number;
  readonly slotId: string | null;
  readonly daily: DailyWorkload;
  readonly consecutiveOverloadDays: number;
  readonly lastSettledLoadDay: number;
}
export interface EnduranceView {
  readonly staminaUnits: number;
  readonly capacityUnits: number;
  readonly staminaBps: number;
  readonly phase: EndurancePhase;
  readonly forcedRest: boolean;
  readonly warning: boolean;
  readonly reserveExhausted: boolean;
  readonly restMinutes: number;
  readonly slotId: string | null;
  readonly canResume: boolean;
  readonly workload: DailyWorkload;
  readonly consecutiveOverloadDays: number;
}
export interface MinuteResult { readonly processed: boolean; readonly settlement: DailyWorkloadSettlement | null }

const ROLES: readonly ActualWorkRole[] = ["cashier", "restock", "consultation", "cook", "service"];
const EFFORT: Readonly<Record<ActualWorkKind, number>> = {
  walking: 14, carrying: 24, loading: 24, shelving: 24, cashier: 18, cooking: 26, consulting: 16, service: 16, procurement_walk:14, procurement_carry:24, procurement_process:16, procurement_receive:24,
};
const PHASES: readonly EndurancePhase[] = ["available", "draining", "to_rest", "resting_here", "resting_facility"];
const MINUTES_PER_DAY = 1440;
const integer = (v: unknown, min: number, max = Number.MAX_SAFE_INTEGER): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= min && v <= max;
const validId = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.trim() === v;
const exact = (v: unknown, keys: readonly string[]): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v) && Object.keys(v).length === keys.length && keys.every(k => Object.prototype.hasOwnProperty.call(v, k));
const fingerprint = (p: EnduranceProfile) => JSON.stringify([p.profileRevision, p.capacityUnits, p.restRecoveryMultiplierBps]);
const day = (minute: number) => Math.floor(minute / MINUTES_PER_DAY);
const emptyDaily = (dayIndex: number): DailyWorkload => ({ dayIndex, activeMinutes: 0, loadUnits: 0,
  roleMinutes: { cashier: 0, restock: 0, consultation: 0, cook: 0, service: 0 }, actualSwitches: 0, restMinutes: 0, lastWorkRole: null });
function validateProfile(p: EnduranceProfile): void {
  if (!validId(p.employeeId) || !validId(p.profileRevision) || !integer(p.capacityUnits, 1000, 100000) ||
      !integer(p.restRecoveryMultiplierBps, 5000, 20000)) throw Error("ENDURANCE_INVALID_PROFILE");
}
export function migrateStaminaBpsToUnits(staminaBps: number, capacityUnits: number): number {
  if (!integer(staminaBps, 0, 10000) || !integer(capacityUnits, 1000, 100000)) throw Error("ENDURANCE_INVALID_MIGRATION");
  return Math.round(staminaBps * capacityUnits / 10000);
}
function activityEffort(a: ActualActivity): number {
  if (a.kind === "idle" || a.kind === "off_shift" || a.kind === "rest_travel") return 0;
  if (!("role" in a) || !ROLES.includes(a.role) || !Object.prototype.hasOwnProperty.call(EFFORT, a.kind)) throw Error("ENDURANCE_INVALID_ACTIVITY");
  const expectedRole = a.kind.startsWith("procurement_")?"service":a.kind === "carrying" || a.kind === "loading" || a.kind === "shelving" ? "restock"
    : a.kind === "cooking" ? "cook" : a.kind === "consulting" ? "consultation" : a.kind === "walking" ? a.role : a.kind;
  if (a.role !== expectedRole) throw Error("ENDURANCE_INVALID_ACTIVITY_ROLE");
  return EFFORT[a.kind];
}
function copyDaily(d: DailyWorkload): DailyWorkload { return { ...d, roleMinutes: { ...d.roleMinutes } }; }

export class EmployeeEndurance {
  private state: EnduranceSnapshot;
  private readonly profile: EnduranceProfile;
  public constructor(profile: EnduranceProfile, startMinute: number, private readonly slots?: EnduranceRestSlotPort, initialUnits = profile.capacityUnits) {
    validateProfile(profile);
    if (!integer(startMinute, 0) || !integer(initialUnits, 0, profile.capacityUnits)) throw Error("ENDURANCE_INVALID_START");
    this.profile = { ...profile };
    const forcedRest = initialUnits * 4 < profile.capacityUnits;
    this.state = { schemaVersion: ENDURANCE_POLICY_VERSION, employeeId: profile.employeeId, profileRevision: profile.profileRevision, profileFingerprint: fingerprint(profile),
      staminaUnits: initialUnits, startedAtMinute: startMinute, lastActivityMinute: startMinute, phase: forcedRest ? "draining" : "available",
      forcedRest, restMinutes: 0, slotId: null, daily: emptyDaily(day(startMinute)), consecutiveOverloadDays: 0, lastSettledLoadDay: day(startMinute) - 1 };
  }
  private patch(p: Partial<EnduranceSnapshot>): void { this.state = { ...this.state, ...p }; }
  private evidence(slotId: string): RestSlotEvidence | null {
    const e = this.slots?.getRestSlot(this.profile.employeeId, slotId);
    return e && e.slotId === slotId && e.claimed === true && e.reachable === true && typeof e.atSlot === "boolean" &&
      (e.recoveryUnitsPerMinute === 120 || e.recoveryUnitsPerMinute === 180 || e.recoveryUnitsPerMinute === 220) ? e : null;
  }
  public getView(): EnduranceView {
    const s = this.state, capacity = this.profile.capacityUnits;
    return { staminaUnits: s.staminaUnits, capacityUnits: capacity, staminaBps: Math.round(s.staminaUnits * 10000 / capacity),
      phase: s.phase, forcedRest: s.forcedRest, warning: s.staminaUnits * 100 < capacity * 35,
      reserveExhausted: s.staminaUnits * 10 <= capacity, restMinutes: s.restMinutes, slotId: s.slotId,
      canResume: this.canResume(), workload: copyDaily(s.daily), consecutiveOverloadDays: s.consecutiveOverloadDays };
  }
  /** Before starting a new operation: estimate actual worst-case cost, not the configured role. */
  public canStartWork(estimatedUnits: number): boolean {
    return integer(estimatedUnits, 0) && this.state.phase === "available" && (this.state.staminaUnits - estimatedUnits) * 10 >= this.profile.capacityUnits;
  }
  public requestRest(): boolean {
    if (this.state.phase === "draining") return true;
    if (this.state.phase !== "available") return false;
    this.patch({ phase: "draining" }); return true;
  }
  /** Caller confirms all real in-flight resources were safely released. */
  public enterRestAtSafeBoundary(slotId?: string): boolean {
    if (this.state.phase !== "draining") return false;
    const e = slotId && validId(slotId) ? this.evidence(slotId) : null;
    this.patch({ phase: e ? e.atSlot ? "resting_facility" : "to_rest" : "resting_here", slotId: e ? e.slotId : null, restMinutes: 0 });
    return true;
  }
  public arriveAtFacility(slotId: string): boolean {
    if (this.state.phase !== "to_rest" || this.state.slotId !== slotId || !this.evidence(slotId)?.atSlot) return false;
    this.patch({ phase: "resting_facility" }); return true;
  }
  /** Lease owners can explicitly release an unreachable/removed slot; actual location is unchanged. */
  public abandonFacility(): boolean {
    if (this.state.phase !== "to_rest" && this.state.phase !== "resting_facility") return false;
    this.patch({ phase: "resting_here", slotId: null }); return true;
  }
  private canResume(): boolean {
    return (this.state.phase === "resting_here" || this.state.phase === "resting_facility") &&
      this.state.restMinutes >= 15 && this.state.staminaUnits * 10 >= this.profile.capacityUnits * 7;
  }
  public resume(): boolean {
    if (!this.canResume()) return false;
    this.patch({ phase: "available", forcedRest: false, restMinutes: 0, slotId: null }); return true;
  }
  private settle(daily: DailyWorkload, motivation: number): DailyWorkloadSettlement {
    const overloaded = daily.activeMinutes >= 240 && daily.loadUnits * 10 >= this.profile.capacityUnits * 12
      || daily.activeMinutes >= 180 && daily.actualSwitches >= 8;
    const consecutiveOverloadDays = overloaded ? this.state.consecutiveOverloadDays + 1 : 0;
    const motivationDelta = !overloaded ? 0 : consecutiveOverloadDays === 1 ? -1 : consecutiveOverloadDays === 2 ? -3 : -6;
    return { dayIndex: daily.dayIndex, overloaded, consecutiveOverloadDays, motivationDelta,
      workloadResignationRisk: consecutiveOverloadDays >= 3 && motivation + motivationDelta <= 35 };
  }
  /** One real minute. A return settlement must be applied atomically by the owner of employee motivation with this saved state. */
  public recordMinute(minute: number, activities: readonly ActualActivity[], motivation: number): MinuteResult {
    if (!integer(minute, 0) || !integer(motivation, 0, 100)) throw Error("ENDURANCE_INVALID_MINUTE");
    if (minute <= this.state.lastActivityMinute) return { processed: false, settlement: null };
    if (minute !== this.state.lastActivityMinute + 1) throw Error("ENDURANCE_NONCONTIGUOUS_MINUTE");
    const ranked = activities.map(a => ({ a, effort: activityEffort(a) })).sort((a, b) => b.effort - a.effort ||
      ("role" in a.a && "role" in b.a ? ROLES.indexOf(a.a.role) - ROLES.indexOf(b.a.role) : 0));
    const work = ranked.find(x => x.effort > 0);
    const offShift = activities.some(a => a.kind === "off_shift");
    const travelling = activities.some(a => a.kind === "rest_travel");
    const s = this.state;
    if ((offShift && (work || travelling)) || (travelling && (work || s.phase !== "to_rest")) ||
      (work && s.phase !== "available" && s.phase !== "draining")) throw Error("ENDURANCE_CONFLICTING_ACTIVITY");

    if (work && work.effort > s.staminaUnits) throw Error("ENDURANCE_RESERVE_EXHAUSTED");
    const settlement = day(minute) !== s.daily.dayIndex ? this.settle(s.daily, motivation) : null;
    let daily = settlement ? emptyDaily(day(minute)) : copyDaily(s.daily);
    let phase = s.phase, slotId = s.slotId, forcedRest = s.forcedRest, restMinutes = s.restMinutes, units = s.staminaUnits;
    let recovery = 0;
    let actualRest = false;
    if (work && "role" in work.a) {
      units -= work.effort;
      daily = { ...daily, activeMinutes: daily.activeMinutes + 1, loadUnits: daily.loadUnits + work.effort,
        roleMinutes: { ...daily.roleMinutes, [work.a.role]: daily.roleMinutes[work.a.role] + 1 },
        actualSwitches: daily.actualSwitches + (daily.lastWorkRole !== null && daily.lastWorkRole !== work.a.role ? 1 : 0),
        lastWorkRole: work.a.role };
    } else if (offShift) {
      recovery = 32;
      // Off-shift is genuine time, but not an on-site rest lease or in-shift rest counter.
      if (phase === "to_rest" || phase === "resting_facility") { phase = "resting_here"; slotId = null; }
      if (phase === "resting_here") restMinutes += 1;
    } else if (phase === "to_rest") {
      if (slotId === null || !this.evidence(slotId)) { phase = "resting_here"; slotId = null; }
      if (travelling) units -= EFFORT.walking;
      // Travelling or waiting for arrival gives no recovery; loss of slot begins fallback next minute.
    } else if (phase === "resting_facility") {
      const evidence = slotId === null ? null : this.evidence(slotId);
      if (!evidence?.atSlot) { phase = "resting_here"; slotId = null; }
      recovery = evidence?.atSlot ? evidence.recoveryUnitsPerMinute : 80;
      actualRest = true;
    } else if (phase === "resting_here") {
      recovery = 80; actualRest = true;
    }
    if (recovery > 0) units += Math.round(recovery * this.profile.restRecoveryMultiplierBps / 10000);
    if (actualRest) { restMinutes += 1; daily = { ...daily, restMinutes: daily.restMinutes + 1 }; }
    units = Math.max(0, Math.min(this.profile.capacityUnits, units));
    if (units * 4 < this.profile.capacityUnits) { forcedRest = true; if (phase === "available") phase = "draining"; }
    this.patch({ staminaUnits: units, phase, slotId, forcedRest, restMinutes, daily, lastActivityMinute: minute,
      ...(settlement ? { lastSettledLoadDay: settlement.dayIndex, consecutiveOverloadDays: settlement.consecutiveOverloadDays } : {}) });
    return { processed: true, settlement };
  }
  public exportSnapshot(): EnduranceSnapshot { return { ...this.state, daily: copyDaily(this.state.daily) }; }
  public restoreSnapshot(raw: unknown): void {
    const invalid = () => { throw Error("ENDURANCE_INVALID_SNAPSHOT"); };
    if (!exact(raw, ["schemaVersion","employeeId","profileRevision","profileFingerprint","staminaUnits","startedAtMinute","lastActivityMinute","phase","forcedRest","restMinutes","slotId","daily","consecutiveOverloadDays","lastSettledLoadDay"])) return invalid();
    const s = raw as unknown as EnduranceSnapshot;
    if (s.schemaVersion !== ENDURANCE_POLICY_VERSION || s.employeeId !== this.profile.employeeId || s.profileRevision !== this.profile.profileRevision || s.profileFingerprint !== fingerprint(this.profile)
      || !integer(s.staminaUnits, 0, this.profile.capacityUnits) || !integer(s.startedAtMinute, 0) || !integer(s.lastActivityMinute, s.startedAtMinute)
      || !PHASES.includes(s.phase) || typeof s.forcedRest !== "boolean" || !integer(s.restMinutes, 0, s.lastActivityMinute - s.startedAtMinute)
      || !integer(s.consecutiveOverloadDays, 0, day(s.lastActivityMinute) - day(s.startedAtMinute))
      || s.lastSettledLoadDay !== day(s.lastActivityMinute) - 1) return invalid();
    const resting = s.phase === "resting_here" || s.phase === "resting_facility";
    if ((s.phase === "to_rest" || s.phase === "resting_facility") ? !validId(s.slotId) : s.slotId !== null) return invalid();
    if ((!resting && s.restMinutes !== 0) || (s.phase === "available" && s.forcedRest) || (s.staminaUnits * 4 < this.profile.capacityUnits && !s.forcedRest)) return invalid();
    if (!exact(s.daily, ["dayIndex","activeMinutes","loadUnits","roleMinutes","actualSwitches","restMinutes","lastWorkRole"])) return invalid();
    const d = s.daily, availableMinutes = Math.min(s.lastActivityMinute - s.startedAtMinute, s.lastActivityMinute % MINUTES_PER_DAY + 1);
    if (d.dayIndex !== day(s.lastActivityMinute) || !integer(d.activeMinutes, 0, availableMinutes) || !integer(d.restMinutes, 0, availableMinutes - d.activeMinutes)
      || !integer(d.loadUnits, d.activeMinutes * 14, d.activeMinutes * 26)
      || !integer(d.actualSwitches, 0, Math.max(0, d.activeMinutes - 1))
      || !exact(d.roleMinutes, ROLES) || !ROLES.every(r => integer(d.roleMinutes[r], 0, d.activeMinutes))
      || ROLES.reduce((sum,r) => sum + d.roleMinutes[r],0) !== d.activeMinutes
      || d.actualSwitches > 2 * (d.activeMinutes - Math.max(...ROLES.map(r => d.roleMinutes[r])))
      || (d.activeMinutes === 0 ? d.lastWorkRole !== null : d.lastWorkRole === null || !ROLES.includes(d.lastWorkRole) || d.roleMinutes[d.lastWorkRole] === 0)) return invalid();
    this.state = { ...s, daily: copyDaily(d) };
  }
}

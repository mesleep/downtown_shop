import { describe, expect, it } from "vitest";
import {
  CheckoutProgressAnimation,
  CHECKOUT_PROGRESS_COMPLETION_HOLD_SECONDS,
  CHECKOUT_PROGRESS_GOLD_THRESHOLD,
} from "../../../assets/scripts/presentation/checkout/CheckoutProgressModel";
import {
  PresentationClock,
  resolveContinuousCheckoutProgress,
} from "../../../assets/scripts/presentation/checkout/PresentationClock";

describe("TASK-009L 连续收银进度：表现层时钟与公式", () => {
  it("effectiveMinute = currentMinute + accumulatedMs/realMsPerMinute；0→100% 线性 7.5s", () => {
    const base = { realMillisecondsPerGameMinute: 625, startedAtMinute: 568, completesAtMinute: 580 };
    expect(resolveContinuousCheckoutProgress({ ...base, currentMinute: 568, accumulatedMilliseconds: 0 })).toBe(0);
    expect(resolveContinuousCheckoutProgress({ ...base, currentMinute: 568, accumulatedMilliseconds: 312.5 })).toBeCloseTo(0.5 / 12, 10);
    expect(resolveContinuousCheckoutProgress({ ...base, currentMinute: 569, accumulatedMilliseconds: 0 })).toBeCloseTo(1 / 12, 10);
    expect(resolveContinuousCheckoutProgress({ ...base, currentMinute: 569, accumulatedMilliseconds: 624 })).toBeCloseTo((1 + 624 / 625) / 12, 10);
    expect(resolveContinuousCheckoutProgress({ ...base, currentMinute: 578, accumulatedMilliseconds: 0 })).toBeCloseTo(10 / 12, 10); // 83.33% → gold
    expect(resolveContinuousCheckoutProgress({ ...base, currentMinute: 579, accumulatedMilliseconds: 624 })).toBeLessThan(1);
    expect(resolveContinuousCheckoutProgress({ ...base, currentMinute: 579, accumulatedMilliseconds: 624 })).toBeGreaterThan(0.999);
    expect(resolveContinuousCheckoutProgress({ ...base, currentMinute: 580, accumulatedMilliseconds: 0 })).toBe(1);
    // Clamped outside the service window.
    expect(resolveContinuousCheckoutProgress({ ...base, currentMinute: 500, accumulatedMilliseconds: 0 })).toBe(0);
    expect(resolveContinuousCheckoutProgress({ ...base, currentMinute: 600, accumulatedMilliseconds: 0 })).toBe(1);
  });

  it("totalMinutes≤0 直接完成；无效输入返回 null 由调用方回退领域值", () => {
    expect(resolveContinuousCheckoutProgress({ currentMinute: 568, accumulatedMilliseconds: 0, realMillisecondsPerGameMinute: 625, startedAtMinute: 568, completesAtMinute: 568 })).toBe(1);
    expect(resolveContinuousCheckoutProgress({ currentMinute: 568, accumulatedMilliseconds: 0, realMillisecondsPerGameMinute: 625, startedAtMinute: 570, completesAtMinute: 568 })).toBe(1);
    expect(resolveContinuousCheckoutProgress({ currentMinute: Number.NaN, accumulatedMilliseconds: 0, realMillisecondsPerGameMinute: 625, startedAtMinute: 568, completesAtMinute: 580 })).toBeNull();
    expect(resolveContinuousCheckoutProgress({ currentMinute: 568, accumulatedMilliseconds: 0, realMillisecondsPerGameMinute: 0, startedAtMinute: 568, completesAtMinute: 580 })).toBeNull();
    expect(resolveContinuousCheckoutProgress({ currentMinute: 568, accumulatedMilliseconds: Number.NaN, realMillisecondsPerGameMinute: 625, startedAtMinute: 568, completesAtMinute: 580 })).toBeNull();
  });

  it("PresentationClock 只读时钟余数；越界/无效夹在 [0,1)", () => {
    let acc = 0; let per = 625;
    const clock = new PresentationClock({ getAccumulatedMilliseconds: () => acc, getRealMillisecondsPerGameMinute: () => per });
    expect(clock.getFractionalGameMinute()).toBe(0);
    acc = 312.5; expect(clock.getFractionalGameMinute()).toBe(0.5);
    expect(clock.getEffectiveMinute(572)).toBe(572.5);
    acc = 624; expect(clock.getFractionalGameMinute()).toBeCloseTo(0.9984, 6);
    acc = -20; expect(clock.getFractionalGameMinute()).toBe(0);
    acc = 9999; expect(clock.getFractionalGameMinute()).toBe(1); // clamp defensive; clock remainder contract is < perMinute
    per = 0; expect(clock.getFractionalGameMinute()).toBe(0);
  });
});

describe("TASK-009L 连续进度动画（60fps：无阶梯、无停滞平台、完成后金条保持）", () => {
  it("逐帧跟随连续时钟：每帧进度都增长，不再出现约 0.3s 平台；80% 转金；完成满条金闪 180ms 后收起", () => {
    const anim = new CheckoutProgressAnimation(0);
    const realMsPerMinute = 625;
    const startedAtMinute = 568;
    const completesAtMinute = 580;
    const dt = 1 / 60;
    let remainder = 0;
    let totalMs = 0;
    const busyFrames: { progress: number; gold: boolean; expected: number; source: string | undefined }[] = [];
    for (let frame = 0; frame < 520; frame += 1) {
      const pending = remainder + dt * 1000;
      const whole = Math.floor(pending);
      remainder = pending - whole;
      totalMs += whole;
      const minute = Math.floor(totalMs / realMsPerMinute);
      const accumulated = totalMs - minute * realMsPerMinute;
      const currentMinute = startedAtMinute + minute;
      if (currentMinute >= completesAtMinute) break;
      const continuous = resolveContinuousCheckoutProgress({
        currentMinute,
        accumulatedMilliseconds: accumulated,
        realMillisecondsPerGameMinute: realMsPerMinute,
        startedAtMinute,
        completesAtMinute,
      });
      const domainBps = Math.round(continuous! * 10000);
      const pose = anim.sync({ busy: true, progressBps: domainBps, completedCount: 0, continuousProgress: continuous }, dt, false);
      busyFrames.push({ progress: pose.progress, gold: pose.gold, expected: continuous!, source: pose.progressSource });
    }
    // 12 minutes × 625ms = 7.5s → ~450 frames of busy service.
    expect(busyFrames.length).toBeGreaterThan(440);
    expect(busyFrames.length).toBeLessThan(460);
    let strictlyIncreasing = 0;
    let stagnant = 0;
    let maxStep = 0;
    for (let i = 1; i < busyFrames.length; i += 1) {
      const delta = busyFrames[i]!.progress - busyFrames[i - 1]!.progress;
      if (delta > 0.0005) strictlyIncreasing += 1;
      if (delta < 0.00005) stagnant += 1; // 10× tighter than the old ~0.3s (18 frame) flat plateau
      maxStep = Math.max(maxStep, delta);
      expect(busyFrames[i]!.progress).toBeGreaterThanOrEqual(busyFrames[i - 1]!.progress);
    }
    expect(stagnant).toBe(0);
    expect(strictlyIncreasing).toBeGreaterThan(busyFrames.length * 0.98);
    expect(maxStep).toBeLessThan(0.005); // no per-tick jump (~0.0022/frame at 60fps)
    for (const s of busyFrames) {
      expect(s.source).toBe("continuous");
      expect(s.progress).toBeCloseTo(s.expected, 10);
      expect(s.gold).toBe(s.progress >= CHECKOUT_PROGRESS_GOLD_THRESHOLD);
    }
    const firstGold = busyFrames.find((s) => s.gold)!;
    expect(firstGold.progress).toBeGreaterThanOrEqual(0.8);
    expect(firstGold.progress).toBeLessThan(0.81);
    expect(busyFrames[busyFrames.length - 1]!.progress).toBeGreaterThan(0.98);

    // Completion: busy=false + completedCount incremented → forced full gold + flash hold 180ms.
    const completedPose = anim.sync({ busy: false, progressBps: 0, completedCount: 1 }, dt, false);
    expect(completedPose).toMatchObject({ visible: true, progress: 1, gold: true });
    const holdFrames = Math.ceil(CHECKOUT_PROGRESS_COMPLETION_HOLD_SECONDS / dt);
    let maxFlash = 0; let visibleHoldFrames = 1;
    for (let i = 0; i < holdFrames + 5; i += 1) {
      const p = anim.sync({ busy: false, progressBps: 0, completedCount: 1 }, dt, false);
      if (p.visible) { visibleHoldFrames += 1; maxFlash = Math.max(maxFlash, p.flash); expect(p.progress).toBe(1); expect(p.gold).toBe(true); }
    }
    expect(maxFlash).toBeGreaterThan(0.8);
    // The completion frame itself is the first visible hold frame (dt consumed on entry), so
    // 180ms at 60fps yields 10–11 visible frames before hiding.
    expect(visibleHoldFrames).toBeGreaterThanOrEqual(holdFrames - 1);
    expect(visibleHoldFrames).toBeLessThanOrEqual(holdFrames + 1);
    expect(anim.pose.visible).toBe(false);
    // No replay afterwards.
    expect(anim.sync({ busy: false, progressBps: 0, completedCount: 1 }, dt, false).visible).toBe(false);
  });

  it("暂停冻结当前值（即使时钟输入有效），恢复后连续继续；不把暂停时长补算成跳变", () => {
    const anim = new CheckoutProgressAnimation(0);
    const clockValues = [0, 100, 200, 300];
    let pose = anim.pose;
    for (const acc of clockValues) {
      const c = resolveContinuousCheckoutProgress({ currentMinute: 570, accumulatedMilliseconds: acc, realMillisecondsPerGameMinute: 625, startedAtMinute: 568, completesAtMinute: 580 })!;
      pose = anim.sync({ busy: true, progressBps: Math.round(c * 10000), completedCount: 0, continuousProgress: c }, 1 / 60, false);
    }
    const beforePause = pose.progress;
    expect(beforePause).toBeCloseTo((2 + 300 / 625) / 12, 10);
    for (const acc of [400, 500, 624]) {
      const c = resolveContinuousCheckoutProgress({ currentMinute: 570, accumulatedMilliseconds: acc, realMillisecondsPerGameMinute: 625, startedAtMinute: 568, completesAtMinute: 580 })!;
      const paused = anim.sync({ busy: true, progressBps: Math.round(c * 10000), completedCount: 0, continuousProgress: c }, 1 / 60, true);
      expect(paused.progress).toBe(beforePause);
      expect(paused.gold).toBe(false);
    }
    const resumed = anim.sync({ busy: true, progressBps: 2001, completedCount: 0, continuousProgress: (2 + 301 / 625) / 12 }, 1 / 60, false);
    expect(resumed.progress).toBeCloseTo((2 + 301 / 625) / 12, 10);
    expect(resumed.progress - beforePause).toBeLessThan(0.005);
  });

  it("读档/中途进入已有收银：首帧即初始化到当前连续进度，不重播 0→当前；之后继续平滑", () => {
    const anim = new CheckoutProgressAnimation(3); // baseline completed count (no completion event)
    const mid = (5 + 0.5) / 12; // minute 573.5
    const first = anim.sync({ busy: true, progressBps: Math.round(mid * 10000), completedCount: 3, continuousProgress: mid }, 1 / 60, false);
    expect(first.progress).toBeCloseTo(mid, 10);
    expect(first.gold).toBe(false);
    const next = anim.sync({ busy: true, progressBps: Math.round((mid + 1 / 60 / 7.5) * 10000), completedCount: 3, continuousProgress: mid + 1 / 60 / 7.5 }, 1 / 60, false);
    expect(next.progress).toBeGreaterThan(first.progress);
    expect(next.progress).toBeLessThan(first.progress + 0.005);
  });

  it("连续值合法领先领域一整个 tick 不纠偏；异常落后>1% 才用领域值纠偏；旧路径保留", () => {
    // 12-minute checkout: domain progressBps=2500 (25%), continuous 33.3% is a legitimate lead
    // (domain only updates at minute boundaries); must stay continuous, not snap back to 25%.
    const ahead = new CheckoutProgressAnimation(0);
    const legitAhead = ahead.sync({ busy: true, progressBps: 2500, completedCount: 0, continuousProgress: 1 / 3 }, 1 / 60, false);
    expect(legitAhead.progressSource).toBe("continuous");
    expect(legitAhead.progress).toBeCloseTo(1 / 3, 10);
    const ahead2 = ahead.sync({ busy: true, progressBps: 2500, completedCount: 0, continuousProgress: 1 / 3 + 0.001 }, 1 / 60, false);
    expect(ahead2.progressSource).toBe("continuous");
    expect(ahead2.progress).toBeCloseTo(1 / 3 + 0.001, 10);
    // Abnormal: continuous lags >1% behind authoritative domain progress → correct to domain.
    const anim = new CheckoutProgressAnimation(0);
    const corrected = anim.sync({ busy: true, progressBps: 2500, completedCount: 0, continuousProgress: 0.20 }, 1 / 60, false);
    expect(corrected.progressSource).toBe("domain");
    expect(corrected.progress).toBeCloseTo(0.25, 8);
    // Tiny quantization lag <=1% stays on the continuous path.
    const tinyLag = new CheckoutProgressAnimation(0);
    const tiny = tinyLag.sync({ busy: true, progressBps: 2500, completedCount: 0, continuousProgress: 0.246 }, 1 / 60, false);
    expect(tiny.progressSource).toBe("continuous");
    expect(tiny.progress).toBeCloseTo(0.246, 8);
    // Legacy callers (no continuous field) still ease toward progressBps and never jump instantly.
    const legacy = new CheckoutProgressAnimation(0);
    const first = legacy.sync({ busy: true, progressBps: 1000, completedCount: 0 }, 1 / 60, false);
    expect(first.progressSource).toBe("legacy");
    expect(first.progress).toBeGreaterThan(0);
    expect(first.progress).toBeLessThan(0.1);
    for (let i = 0; i < 6; i += 1) legacy.sync({ busy: true, progressBps: 1000, completedCount: 0 }, 1 / 60, false);
    const reached = legacy.sync({ busy: true, progressBps: 1000, completedCount: 0 }, 1 / 60, false);
    expect(reached.progress).toBeGreaterThan(0.08);
    expect(reached.progress).toBeLessThan(0.1);
    for (let i = 0; i < 30; i += 1) legacy.sync({ busy: true, progressBps: 1000, completedCount: 0 }, 1 / 60, false);
    expect(legacy.pose.progress).toBeCloseTo(0.1, 4);
  });
});

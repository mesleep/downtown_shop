import { describe, expect, it } from "vitest";
import { migrateGameSaveV1ToV2 } from "../../../assets/scripts/application/save/GameSaveMigrations";

function legacy(minute = 579): Record<string, unknown> {
  return { schemaVersion: 1, saveId: "legacy-1", session: { clock: { time: { dayIndex: 2, minuteOfDay: minute } } }, sample: { keep: true } };
}

describe("TASK-009C 独立可重复 v1→v2 迁移函数", () => {
  it("只增加 v2 worldEvents 空状态并保留全部旧 section；不重放/不抽随机", () => {
    const input = legacy(); const before = JSON.stringify(input);
    const migrated = migrateGameSaveV1ToV2(input);
    expect(input).toEqual(JSON.parse(before)); // 不修改入参
    expect(migrated).toMatchObject({ schemaVersion: 2, saveId: "legacy-1", sample: { keep: true } });
    expect(migrated.worldEvents).toEqual({ schemaVersion: 1, lastProcessedMinute: 2 * 1440 + 579, eventSequence: 0, activeEvents: [], firedOccurrences: [], cooldowns: [], history: [] });
    expect(before).toBe(JSON.stringify(input));
  });
  it("对相同输入可重复执行结果一致；对 v2 输入幂等（原样复制）", () => {
    const first = migrateGameSaveV1ToV2(legacy(12)); const second = migrateGameSaveV1ToV2(legacy(12));
    expect(second).toEqual(first);
    const v2 = { schemaVersion: 2, worldEvents: { marker: 1 } };
    expect(migrateGameSaveV1ToV2(v2)).toEqual(v2);
  });
  it("损坏 session 时间时迁移为安全空状态但随后仍会被 v2 validator 拒绝（不猜测业务语义）", () => {
    const migrated = migrateGameSaveV1ToV2({ schemaVersion: 1, session: { clock: { time: { dayIndex: -1, minuteOfDay: 9999 } } } });
    expect(migrated).toMatchObject({ schemaVersion: 2 });
    expect((migrated.worldEvents as { lastProcessedMinute: number }).lastProcessedMinute).toBe(0);
  });
});

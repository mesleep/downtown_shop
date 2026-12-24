import { describe, expect, it } from "vitest";
import {
  AUDIO_BGM,
  AUDIO_EVENT_DEFINITIONS,
  AUDIO_EVENT_NAMES,
  AUDIO_SETTINGS_STORAGE_KEY,
  AUDIO_SFX_DEFINITIONS,
  AUDIO_SFX_MAX_CONCURRENT,
  AUDIO_SFX_POOL_SIZE,
  resolveAudioEvent,
  type AudioEventName,
  type AudioSfxId,
} from "../../../assets/scripts/audio/AudioManifest";

describe("TASK-014B 音频清单/事件映射（GPT 6.2 Sol 规格首版）", () => {
  it("1 首共用主 BGM + 8 个核心 SFX，id 唯一且路径在 audio/bgm|sfx 下", () => {
    expect(AUDIO_BGM).toMatchObject({ id: "bgm_town_shop", resourcePath: "audio/bgm/bgm_town_shop_v1", loop: true });
    const ids = Object.keys(AUDIO_SFX_DEFINITIONS);
    expect(ids).toHaveLength(8);
    expect(new Set(ids).size).toBe(8);
    for (const [id, def] of Object.entries(AUDIO_SFX_DEFINITIONS)) {
      expect(def.id, id).toBe(id);
      expect(def.resourcePath.startsWith("audio/sfx/")).toBe(true);
      expect(def.priority).toBeGreaterThanOrEqual(1);
      expect(def.durationMs).toBeGreaterThan(0);
      expect(def.volumeScale).toBeGreaterThan(0);
      expect(def.volumeScale).toBeLessThanOrEqual(1);
      expect(def.cooldownMs).toBeGreaterThan(0);
    }
    expect(AUDIO_SFX_MAX_CONCURRENT).toBe(6);
    expect(AUDIO_SFX_POOL_SIZE).toBe(8);
    expect(AUDIO_SFX_POOL_SIZE).toBeGreaterThanOrEqual(AUDIO_SFX_MAX_CONCURRENT);
    expect(AUDIO_SETTINGS_STORAGE_KEY).toBe("xiaocheng_audio_settings_v1");
  });

  it("8 个表现层事件各自映射唯一核心 SFX，优先级与冷却符合规格", () => {
    expect([...AUDIO_EVENT_NAMES].sort()).toEqual([
      "checkout.complete", "door.enter", "purchase.complete", "restock.complete",
      "ui.blocked", "ui.cancel", "ui.click", "ui.confirm",
    ]);
    const mapped = AUDIO_EVENT_NAMES.map((name) => AUDIO_EVENT_DEFINITIONS[name].sfxId);
    expect(new Set(mapped).size).toBe(8);
    expect(new Set(mapped)).toEqual(new Set(Object.keys(AUDIO_SFX_DEFINITIONS)));
    const expected: Record<AudioEventName, { sfxId: AudioSfxId; priority: number; cooldownMs: number }> = {
      "ui.click": { sfxId: "ui_click", priority: 1, cooldownMs: 80 },
      "ui.confirm": { sfxId: "ui_confirm", priority: 3, cooldownMs: 120 },
      "ui.cancel": { sfxId: "ui_cancel", priority: 2, cooldownMs: 100 },
      "door.enter": { sfxId: "door_enter", priority: 4, cooldownMs: 500 },
      "checkout.complete": { sfxId: "cash_coin", priority: 6, cooldownMs: 250 },
      "purchase.complete": { sfxId: "purchase_done", priority: 5, cooldownMs: 200 },
      "restock.complete": { sfxId: "restock_done", priority: 5, cooldownMs: 250 },
      "ui.blocked": { sfxId: "ui_error", priority: 2, cooldownMs: 300 },
    };
    for (const name of AUDIO_EVENT_NAMES) {
      expect(AUDIO_EVENT_DEFINITIONS[name], name).toMatchObject({ event: name, ...expected[name] });
      expect(resolveAudioEvent(name)).toBe(AUDIO_EVENT_DEFINITIONS[name]);
    }
  });

  it("关键事件优先级高于普通 UI 点击（收银最高、采购/补货/进入/确认次之）", () => {
    const p = (e: AudioEventName) => AUDIO_EVENT_DEFINITIONS[e].priority;
    expect(p("checkout.complete")).toBeGreaterThan(p("purchase.complete"));
    expect(p("purchase.complete")).toBeGreaterThan(p("door.enter"));
    expect(p("door.enter")).toBeGreaterThan(p("ui.confirm"));
    expect(p("ui.confirm")).toBeGreaterThan(p("ui.click"));
    expect(p("ui.blocked")).toBeGreaterThan(p("ui.click"));
  });

  it("清单里的冷却与优先级和 SFX 定义一致（单一事实来源）", () => {
    for (const name of AUDIO_EVENT_NAMES) {
      const ev = AUDIO_EVENT_DEFINITIONS[name];
      const sfx = AUDIO_SFX_DEFINITIONS[ev.sfxId];
      expect(sfx.priority, name).toBe(ev.priority);
      expect(sfx.cooldownMs, name).toBe(ev.cooldownMs);
    }
  });
});

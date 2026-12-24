import { describe, expect, it } from "vitest";
import {
  DEFAULT_AUDIO_SETTINGS,
  applyAudioSettingsPatch,
  createAudioSettingsPort,
  loadAudioSettings,
  parseAudioSettings,
  sanitizeAudioSettings,
  saveAudioSettings,
  serializeAudioSettings,
  type AudioSettings,
  type AudioSettingsPort,
} from "../../../assets/scripts/audio/AudioSettings";
import { AUDIO_SETTINGS_STORAGE_KEY } from "../../../assets/scripts/audio/AudioManifest";

class MemoryStorage {
  public readonly map = new Map<string, string>();
  public failWrite = false;
  public getItem(key: string): string | null { return this.map.get(key) ?? null; }
  public setItem(key: string, value: string): void {
    if (this.failWrite) throw new Error("quota exceeded");
    this.map.set(key, value);
  }
}

describe("TASK-014A 音频设置（localStorage，不进存档/经营状态）", () => {
  it("默认开启、音量归一化并在可听范围（BGM 0.40 / SFX 0.70）", () => {
    expect(DEFAULT_AUDIO_SETTINGS).toEqual({ enabled: true, musicVolume: 0.40, sfxVolume: 0.70 });
    expect(parseAudioSettings(null)).toEqual(DEFAULT_AUDIO_SETTINGS);
    expect(parseAudioSettings("")).toEqual(DEFAULT_AUDIO_SETTINGS);
    expect(loadAudioSettings(null)).toEqual(DEFAULT_AUDIO_SETTINGS);
  });

  it("损坏 JSON / 非对象 / 非有限值回退默认；音量裁剪 0..1；enabled 必须 boolean", () => {
    expect(parseAudioSettings("{broken")).toEqual(DEFAULT_AUDIO_SETTINGS);
    expect(parseAudioSettings("null")).toEqual(DEFAULT_AUDIO_SETTINGS);
    expect(parseAudioSettings("[]")).toEqual(DEFAULT_AUDIO_SETTINGS);
    expect(parseAudioSettings(JSON.stringify({ enabled: "no", musicVolume: "loud", sfxVolume: -3 }))).toEqual({ enabled: true, musicVolume: 0.40, sfxVolume: 0 });
    expect(parseAudioSettings(JSON.stringify({ enabled: false, musicVolume: 5, sfxVolume: 0.25 }))).toEqual({ enabled: false, musicVolume: 1, sfxVolume: 0.25 });
    expect(sanitizeAudioSettings({ enabled: false, musicVolume: Number.NaN, sfxVolume: Number.POSITIVE_INFINITY })).toEqual({ enabled: false, musicVolume: 0.40, sfxVolume: 0.70 });
    expect(sanitizeAudioSettings(undefined)).toEqual(DEFAULT_AUDIO_SETTINGS);
  });

  it("序列化只含 enabled/musicVolume/sfxVolume，未知字段被丢弃；round-trip 幂等", () => {
    const serialized = serializeAudioSettings({ enabled: false, musicVolume: 0.3, sfxVolume: 0.8, extra: "x" } as unknown as AudioSettings);
    expect(JSON.parse(serialized)).toEqual({ enabled: false, musicVolume: 0.3, sfxVolume: 0.8 });
    expect(parseAudioSettings(serialized)).toEqual({ enabled: false, musicVolume: 0.3, sfxVolume: 0.8 });
    expect(serializeAudioSettings(parseAudioSettings(serialized))).toBe(serialized);
  });

  it("保存/读取走 xiaocheng_audio_settings_v1；写失败静默不抛；内存 port 注入", () => {
    const storage = new MemoryStorage();
    const port = createAudioSettingsPort(storage);
    expect(port).not.toBeNull();
    expect(saveAudioSettings(port, { enabled: false, musicVolume: 0.2, sfxVolume: 0.5 })).toBe(true);
    expect(storage.map.get(AUDIO_SETTINGS_STORAGE_KEY)).toBe('{"enabled":false,"musicVolume":0.2,"sfxVolume":0.5}');
    expect(loadAudioSettings(port)).toEqual({ enabled: false, musicVolume: 0.2, sfxVolume: 0.5 });
    storage.failWrite = true;
    expect(saveAudioSettings(port, { enabled: true, musicVolume: 0.4, sfxVolume: 0.7 })).toBe(false);
    expect(loadAudioSettings(port)).toEqual({ enabled: false, musicVolume: 0.2, sfxVolume: 0.5 });
    expect(createAudioSettingsPort(undefined)).toBeNull();
    expect(loadAudioSettings(null)).toEqual(DEFAULT_AUDIO_SETTINGS);
    expect(saveAudioSettings(null, DEFAULT_AUDIO_SETTINGS)).toBe(false);
    const throwing: AudioSettingsPort = { read: () => { throw new Error("denied"); }, write: () => { throw new Error("denied"); } };
    expect(loadAudioSettings(throwing)).toEqual(DEFAULT_AUDIO_SETTINGS);
    expect(saveAudioSettings(throwing, DEFAULT_AUDIO_SETTINGS)).toBe(false);
  });

  it("patch 幂等裁剪且不改变原对象", () => {
    const base: AudioSettings = { enabled: true, musicVolume: 0.4, sfxVolume: 0.7 };
    const next = applyAudioSettingsPatch(base, { enabled: false, musicVolume: 0.9 });
    expect(next).toEqual({ enabled: false, musicVolume: 0.9, sfxVolume: 0.7 });
    expect(base).toEqual({ enabled: true, musicVolume: 0.4, sfxVolume: 0.7 });
    expect(applyAudioSettingsPatch(next, { sfxVolume: -1 })).toEqual({ enabled: false, musicVolume: 0.9, sfxVolume: 0 });
  });
});

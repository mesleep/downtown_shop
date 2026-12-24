import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  AUDIO_BGM,
  AUDIO_EVENT_NAMES,
  AUDIO_EVENT_DEFINITIONS,
  AUDIO_SFX_DEFINITIONS,
} from "../../../assets/scripts/audio/AudioManifest";

const ROOT = resolve(__dirname, "../../..");
const RES = resolve(ROOT, "assets/resources");
const STAGING = resolve(ROOT, "art-source/audio-v1");

interface WavInfo { sampleRate: number; channels: number; bits: number; frames: number; duration: number; peakDbfs: number; rmsDbfs: number; path: string; bytes: number }
function readWav(relativeResourcePath: string): WavInfo {
  const path = resolve(RES, `${relativeResourcePath}.wav`);
  const buffer = readFileSync(path);
  expect(buffer.toString("ascii", 0, 4), `${relativeResourcePath} RIFF`).toBe("RIFF");
  expect(buffer.toString("ascii", 8, 12), `${relativeResourcePath} WAVE`).toBe("WAVE");
  let offset = 12;
  let fmt: { channels: number; sampleRate: number; bits: number } | null = null;
  let data: Buffer | null = null;
  while (offset + 8 <= buffer.length) {
    const id = buffer.toString("ascii", offset, offset + 4);
    const size = buffer.readUInt32LE(offset + 4);
    const body = buffer.subarray(offset + 8, offset + 8 + size);
    if (id === "fmt ") {
      expect(body.readUInt16LE(0), "PCM format").toBe(1);
      fmt = { channels: body.readUInt16LE(2), sampleRate: body.readUInt32LE(4), bits: body.readUInt16LE(14) };
    } else if (id === "data") {
      data = body;
    }
    offset += 8 + size + (size % 2);
  }
  expect(fmt, `${relativeResourcePath} fmt chunk`).not.toBeNull();
  expect(data, `${relativeResourcePath} data chunk`).not.toBeNull();
  const f = fmt!;
  expect(f.bits).toBe(16);
  const frames = data!.length / 2 / f.channels;
  let peak = 0;
  let sumSquares = 0;
  const count = data!.length / 2;
  for (let i = 0; i < count; i += 1) {
    const value = data!.readInt16LE(i * 2) / 32768;
    const abs = Math.abs(value);
    if (abs > peak) peak = abs;
    sumSquares += value * value;
  }
  return {
    ...f, frames, duration: frames / f.sampleRate, path,
    peakDbfs: 20 * Math.log10(Math.max(peak, 1e-12)),
    rmsDbfs: 20 * Math.log10(Math.max(Math.sqrt(sumSquares / Math.max(1, count)), 1e-12)),
    bytes: buffer.length,
  };
}

describe("TASK-014B 音频资源 QA（ChatGPT 生成 → 离线规范化 runtime WAV）", () => {
  it("runtime 共 1 BGM + 8 SFX：22.05kHz / mono / 16-bit，总大小 < 2MB", () => {
    const bgm = readWav(AUDIO_BGM.resourcePath);
    expect(bgm.sampleRate).toBe(22050);
    expect(bgm.channels).toBe(1);
    expect(bgm.bits).toBe(16);
    expect(bgm.duration).toBeGreaterThanOrEqual(31.0);
    expect(bgm.duration).toBeLessThanOrEqual(32.0);
    expect(bgm.peakDbfs).toBeLessThanOrEqual(-1.5);
    expect(bgm.rmsDbfs).toBeGreaterThanOrEqual(-20);
    let total = bgm.bytes;
    for (const def of Object.values(AUDIO_SFX_DEFINITIONS)) {
      const info = readWav(def.resourcePath);
      expect(info.sampleRate, def.id).toBe(22050);
      expect(info.channels, def.id).toBe(1);
      expect(info.bits, def.id).toBe(16);
      expect(info.duration, def.id).toBeGreaterThan(0.15);
      expect(info.duration, def.id).toBeLessThanOrEqual(0.85);
      expect(info.duration, def.id).toBeCloseTo(def.durationMs / 1000, 1);
      expect(info.peakDbfs, def.id).toBeLessThanOrEqual(-5.5);
      expect(info.peakDbfs, def.id).toBeGreaterThanOrEqual(-8.5);
      total += info.bytes;
    }
    expect(total).toBeLessThanOrEqual(2 * 1024 * 1024);
    expect(total).toBeGreaterThan(1.2 * 1024 * 1024);
  });

  it("BGM 首尾接缝连续（交叉淡化循环）且源素材为 GPT 生成 v2（+4dB 后验收）", () => {
    const bgm = readWav(AUDIO_BGM.resourcePath);
    const data = readFileSync(bgm.path);
    // PCM data chunk starts after canonical 44-byte header for our writer.
    const pcm = data.subarray(44);
    const first = pcm.readInt16LE(0);
    const last = pcm.readInt16LE(pcm.length - 2);
    const seam = Math.abs(first - last) / 32768;
    let adjacentStepSum = 0;
    let adjacentCount = 0;
    for (let i = 1; i < 4000; i += 1) {
      adjacentStepSum += Math.abs(pcm.readInt16LE(i * 2) - pcm.readInt16LE((i - 1) * 2)) / 32768;
      adjacentCount += 1;
    }
    const typicalStep = adjacentStepSum / adjacentCount;
    expect(seam).toBeLessThanOrEqual(Math.max(typicalStep * 4, 0.002));
    const qa = JSON.parse(readFileSync(resolve(STAGING, "qa-report.json"), "utf8"));
    expect(qa.checks.allOk).toBe(true);
    expect(qa.checks.bgmSeamOk).toBe(true);
    expect(qa.checks.all8SfxPresent).toBe(true);
    expect(qa.checks.runtimeUnder2MB).toBe(true);
    expect(qa.checks.noClipping).toBe(true);
    expect(qa.runtimeTotalBytes).toBeLessThanOrEqual(2 * 1024 * 1024);
  });

  it("GPT 原始草稿与生成记录保留在 art-source/audio-v1（可复现转换）；QA 源/运行时 sha 有效", () => {
    const qa = JSON.parse(readFileSync(resolve(STAGING, "qa-report.json"), "utf8"));
    expect(qa.source).toContain("ChatGPT");
    const expectedSources = [
      "bgm_town_shop_v2.wav", "sfx_ui_click_v1.wav", "sfx_ui_confirm_v1.wav", "sfx_ui_cancel_v1.wav",
      "sfx_door_enter_v1.wav", "sfx_cash_coin_v2.wav", "sfx_purchase_done_v1.wav", "sfx_restock_done_v1.wav", "sfx_ui_error_v1.wav",
    ];
    for (const file of expectedSources) expect(existsSync(resolve(STAGING, "gpt-downloads", file)), file).toBe(true);
    expect(existsSync(resolve(STAGING, "build_runtime_audio.py"))).toBe(true);
    expect(existsSync(resolve(STAGING, "qa-report.json"))).toBe(true);
    expect(qa.items).toHaveLength(9);
    for (const item of qa.items) {
      expect(item.runtimeSha256).toMatch(/^[0-9a-f]{64}$/);
      expect(existsSync(resolve(RES, item.runtime)), item.runtime).toBe(true);
    }
  });

  it("表现层音频接线静态核对：常驻根节点/手势解锁/HUD 声音开关/8 事件全部有接入点，不写随机/存档", () => {
    const manager = readFileSync(resolve(ROOT, "assets/scripts/audio/AudioManager.ts"), "utf8");
    expect(manager).toContain("director.addPersistRootNode(root)");
    expect(manager).toContain('addEventListener("pointerdown"');
    expect(manager).toContain('addEventListener("touchstart"');
    expect(manager).toContain('addEventListener("keydown"');
    expect(manager).toContain("visibilitychange");
    expect(manager).toContain("resources.load(path, AudioClip");
    expect(manager).toContain("AudioSource");
    expect(manager).not.toContain("Math.random");
    const bootstrap = readFileSync(resolve(ROOT, "assets/scripts/bootstrap/GameBootstrap.ts"), "utf8");
    for (const marker of ["bindSoundToggle", "toggleAudioEnabled", "emitSpecialAudio(\"door.enter\")", "checkout.complete", "getAudioDebugState"]) {
      expect(bootstrap, marker).toContain(marker);
    }
    const controller = readFileSync(resolve(ROOT, "assets/scripts/presentation/shop/ShopUiController.ts"), "utf8");
    for (const event of ["purchase.complete", "restock.complete", "ui.blocked", "ui.click", "ui.cancel"]) {
      expect(controller, event).toContain(`emitAudio("${event}")`);
    }
    const editor = readFileSync(resolve(ROOT, "assets/scripts/presentation/tools/ExteriorEditorView.ts"), "utf8");
    for (const event of ["ui.confirm", "ui.cancel", "ui.blocked", "ui.click"]) expect(editor, event).toContain(`emitUiEvent("${event}")`);
    const hud = readFileSync(resolve(ROOT, "assets/scripts/presentation/debug/ClockDebugView.ts"), "utf8");
    expect(hud).toContain('"HudSoundToggle"');
    expect(hud).toContain('enabled ? "♪ 开" : "♪ 关"');
    // audio settings must not have been added to unified save schema; all 8 events mapped.
    const manifest = readFileSync(resolve(ROOT, "assets/scripts/audio/AudioManifest.ts"), "utf8");
    for (const event of AUDIO_EVENT_NAMES) expect(manifest).toContain(`"${event}"`);
    expect(AUDIO_EVENT_DEFINITIONS["checkout.complete"].sfxId).toBe("cash_coin");
    expect(readFileSync(resolve(ROOT, "assets/scripts/application/save/GameSaveSnapshot.ts"), "utf8")).not.toContain("audio");
  });
});

import { describe, expect, it } from "vitest";
import {
  EVENT_STUDIO_DEFAULT_URL,
  detectEventStudioEnvironment,
  openEventStudioInBrowser,
  resolveEventStudioEntry,
} from "../../../assets/scripts/presentation/tools/EventStudioEntry";

describe("TASK-009M 事件工坊可发现入口（H5 开发预览限定）", () => {
  it("H5 localhost/127.0.0.1 开发预览显示入口并指向 7459", () => {
    for (const hostname of ["127.0.0.1", "localhost", "::1"]) {
      const entry = resolveEventStudioEntry({ isH5: true, isWeChatMiniGame: false, hostname, search: "" });
      expect(entry).toEqual({ available: true, url: EVENT_STUDIO_DEFAULT_URL, reason: "ok" });
      expect(entry.url).toBe("http://127.0.0.1:7459/");
    }
  });
  it("微信小游戏、非 H5（原生/构建环境）隐藏，且不返回 localhost URL", () => {
    const wechat = resolveEventStudioEntry({ isH5: true, isWeChatMiniGame: true, hostname: "127.0.0.1", search: "" });
    expect(wechat).toEqual({ available: false, url: null, reason: "wechat_minigame" });
    const native = resolveEventStudioEntry({ isH5: false, isWeChatMiniGame: false, hostname: "", search: "" });
    expect(native).toEqual({ available: false, url: null, reason: "non_h5" });
    // 非 H5 即使带强制参数或主机名 localhost 也不露出。
    expect(resolveEventStudioEntry({ isH5: false, isWeChatMiniGame: false, hostname: "127.0.0.1", search: "?eventStudio=1" }).available).toBe(false);
    expect(resolveEventStudioEntry({ isH5: true, isWeChatMiniGame: true, hostname: "127.0.0.1", search: "?eventStudio=1" }).available).toBe(false);
  });
  it("非开发域名默认隐藏；?eventStudio=1 可显式开启；?eventStudio=0 始终隐藏", () => {
    expect(resolveEventStudioEntry({ isH5: true, isWeChatMiniGame: false, hostname: "shop.example.com", search: "" }))
      .toEqual({ available: false, url: null, reason: "not_dev" });
    expect(resolveEventStudioEntry({ isH5: true, isWeChatMiniGame: false, hostname: "shop.example.com", search: "?eventStudio=1&pixelStyle=coarse" }).available).toBe(true);
    expect(resolveEventStudioEntry({ isH5: true, isWeChatMiniGame: false, hostname: "127.0.0.1", search: "?eventStudio=0" }))
      .toEqual({ available: false, url: null, reason: "disabled_by_query" });
  });
  it("detectEventStudioEnvironment 识别浏览器 H5、微信开发者工具/小游戏与 Node 非 H5", () => {
    const h5 = detectEventStudioEnvironment({ window: { document: {}, location: { protocol: "http:", hostname: "127.0.0.1", search: "?x=1" }, navigator: { userAgent: "Mozilla/5.0 Chrome/140" } } });
    expect(h5).toEqual({ port: "", isH5: true, isWeChatMiniGame: false, hostname: "127.0.0.1", search: "?x=1" });
    expect(resolveEventStudioEntry(h5).available).toBe(true);
    const wxDevtools = detectEventStudioEnvironment({ window: { document: {}, location: { protocol: "http:", hostname: "127.0.0.1", search: "" }, navigator: { userAgent: "Mozilla/5.0 wechatdevtools/1.06" } }, wx: { getSystemInfoSync() { return {}; } } });
    expect(wxDevtools.isWeChatMiniGame).toBe(true);
    expect(resolveEventStudioEntry(wxDevtools).available).toBe(false);
    const nodeEnv = detectEventStudioEnvironment({});
    expect(nodeEnv.isH5).toBe(false);
    expect(resolveEventStudioEntry(nodeEnv).available).toBe(false);
  });
  it("打开计划：成功返回 opened=true；弹窗被拦截或无效窗口返回 opened=false 供显示可复制 URL", () => {
    const calls: string[] = [];
    const opened = openEventStudioInBrowser(EVENT_STUDIO_DEFAULT_URL, { open: (url: string, target: string) => { calls.push(`${target}:${url}`); return {}; } });
    expect(opened).toEqual({ opened: true, url: "http://127.0.0.1:7459/" });
    expect(calls).toEqual(["_blank:http://127.0.0.1:7459/"]);
    const blocked = openEventStudioInBrowser(EVENT_STUDIO_DEFAULT_URL, { open: () => null });
    expect(blocked).toEqual({ opened: false, url: "http://127.0.0.1:7459/" });
    const throws = openEventStudioInBrowser(EVENT_STUDIO_DEFAULT_URL, { open: () => { throw new Error("blocked"); } });
    expect(throws.opened).toBe(false);
    expect(throws.url).toContain("7459");
    expect(openEventStudioInBrowser(undefined, undefined).opened).toBe(false);
  });
});

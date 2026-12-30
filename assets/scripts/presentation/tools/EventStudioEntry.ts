/**
 * TASK-009M — discoverability for the existing standalone Event Studio.
 *
 * Event Studio is the independent static H5 authoring tool in `tools/event-studio/`
 * (`npm run event-studio` serves it on http://127.0.0.1:7459/). This module only decides
 * whether the game may expose an entry (H5 development preview only) and how to open it.
 * - WeChat mini-game / non-H5 builds: hidden, never attempts to open localhost.
 * - `?eventStudio=0` force hides; `?eventStudio=1` force enables on H5 (non-WeChat).
 * - Pure detection accepts an injected root for tests; no business state, no save/RNG.
 */
export const EVENT_STUDIO_DEFAULT_URL = "http://127.0.0.1:7459/";

export interface EventStudioEnvironment {
  readonly isH5: boolean;
  readonly isWeChatMiniGame: boolean;
  readonly hostname: string;
  readonly search: string;
  readonly port?: string;
}

export type EventStudioEntryReason = "ok" | "non_h5" | "wechat_minigame" | "not_dev" | "disabled_by_query";

export interface EventStudioEntryResolution {
  readonly available: boolean;
  readonly url: string | null;
  readonly reason: EventStudioEntryReason;
}

const DEV_HOSTNAMES = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

/** Inspect the current browser-like global without assuming DOM types in core/native builds. */
export function detectEventStudioEnvironment(root: unknown = globalThis): EventStudioEnvironment {
  const record = typeof root === "object" && root !== null ? root as Record<string, unknown> : {};
  const win = (record.window ?? record) as Record<string, unknown>;
  const loc = win.location as { protocol?: unknown; hostname?: unknown; port?: string; search?: unknown } | undefined;
  const nav = win.navigator as { userAgent?: unknown } | undefined;
  const ua = typeof nav?.userAgent === "string" ? nav.userAgent : "";
  const wx = (record.wx ?? win.wx) as { getSystemInfoSync?: unknown } | undefined;
  const protocol = typeof loc?.protocol === "string" ? loc.protocol : "";
  const hasDocument = typeof win.document === "object" && win.document !== null;
  const isH5 = hasDocument && (protocol === "http:" || protocol === "https:");
  const isWeChatMiniGame = typeof wx?.getSystemInfoSync === "function"
    || win.__wxjs_environment === "miniprogram"
    || /wechatdevtools|miniprogram/i.test(ua);
  return {
    isH5,
    isWeChatMiniGame,
    hostname: typeof loc?.hostname === "string" ? loc.hostname : "",
    port: loc?.port ?? "",
    search: typeof loc?.search === "string" ? loc.search : "",
  };
}

/** H5 development preview only (loopback host) unless the URL explicitly overrides. */
export function resolveEventStudioEntry(env: EventStudioEnvironment): EventStudioEntryResolution {
  if (!env.isH5) return { available: false, url: null, reason: "non_h5" };
  if (env.isWeChatMiniGame) return { available: false, url: null, reason: "wechat_minigame" };
  const params = new URLSearchParams(env.search.startsWith("?") ? env.search.slice(1) : env.search);
  const override = params.get("eventStudio");
  if (override === "0") return { available: false, url: null, reason: "disabled_by_query" };
  const forced = override === "1";
  if (!forced && !DEV_HOSTNAMES.has(env.hostname.toLowerCase())) {
    return { available: false, url: null, reason: "not_dev" };
  }
  return { available: true, url: env.port === "18037" || env.port === "18038" ? "http://127.0.0.1:18037/studio-036/?storyGame=http%3A%2F%2F127.0.0.1%3A18038%2Ftown-shop-037%2F#story" : env.port === "18024" || env.port === "18025" ? "http://127.0.0.1:18024/studio-024/" : EVENT_STUDIO_DEFAULT_URL, reason: "ok" };
}

export function shouldShowEventStudioEntry(root: unknown = globalThis): boolean {
  return resolveEventStudioEntry(detectEventStudioEnvironment(root)).available;
}

export interface EventStudioOpenResult {
  readonly opened: boolean;
  readonly url: string;
}

/**
 * Open Event Studio in a new browser tab during a user gesture. Returns opened=false when the
 * browser blocks the popup (caller then shows a visible copyable URL); no navigation of the game.
 */
export function openEventStudioInBrowser(
  url: string = EVENT_STUDIO_DEFAULT_URL,
  win: { open?: (url: string, target: string) => unknown } | undefined = (globalThis as { window?: { open?: (url: string, target: string) => unknown } }).window,
): EventStudioOpenResult {
  if (win === undefined || typeof win.open !== "function") return { opened: false, url };
  try {
    const opened = win.open(url, "_blank");
    if (opened !== null && opened !== undefined) {
      // Sever the opener without passing `noopener` to window.open (Chrome returns null for that,
      // which would look like a popup-block and incorrectly show the manual fallback).
      try { (opened as { opener?: unknown }).opener = null; } catch { /* cross-origin window: harmless */ }
      return { opened: true, url };
    }
  } catch {
    // Fall through to the copyable-URL fallback.
  }
  return { opened: false, url };
}

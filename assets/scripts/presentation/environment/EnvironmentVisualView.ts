import { isShopIsoRoot } from "../world/ShopIsoProjection";
import { Color, Graphics, Node, resources, Sprite, SpriteFrame, UITransform } from "cc";
import { PixelArtLibrary } from "../art/PixelArtLibrary";
import { DEFAULT_PIXEL_ART_STYLE, resolveArtPathForStyle, type PixelArtStyle } from "../art/PixelStyleRegistry";
import {
  environmentPatchBudget,
  environmentParticleUnit,
  type EnvironmentParticleSpec,
  type EnvironmentRgba,
  type EnvironmentSeason,
  type EnvironmentVisualState,
} from "./WorldEnvironment";

/**
 * TASK-010B — presentation-only seasonal + day/night + weather renderer.
 *
 * Layers:
 *  - `WorldEnvironmentOverlay` (child of Canvas, immediately above WorldView, below HUD):
 *    full-screen ambient/time-of-day and weather color washes + deterministic pixel particles.
 *  - `SeasonDecorationLayer` (child of WorldView root at index 1: above scene background, below
 *    labels/characters): reusable seasonal ground patches (new pixel-v3 art when imported, with a
 *    lightweight Graphics fallback), placed deterministically around map borders.
 *  - Subtle seasonal Sprite tint on the existing PixelSceneBackground (never modifies the asset).
 *
 * No gameplay state, save fields, timers or RNG are touched; all positioning uses the pure
 * cosmetic hash from WorldEnvironment. Callers pass dt=0 while paused/hidden to freeze drift.
 */
const SEASON_PATCH_NAMES: Readonly<Record<EnvironmentSeason, string>> = {
  spring: "season_spring_patch", summer: "season_summer_patch", autumn: "season_autumn_patch", winter: "season_winter_patch",
};
const PATCH_LOAD_ATTEMPTS = 5;
const PATCH_RETRY_MS = 120;

function css(color: EnvironmentRgba): Color {
  return new Color(color.r, color.g, color.b, color.a);
}

function patchPositions(width: number, height: number, seed: number, budget: number): Array<{ x: number; y: number }> {
  const base = [
    [0.07, 0.08], [0.92, 0.085], [0.06, 0.90], [0.93, 0.90],
    [0.045, 0.42], [0.95, 0.47], [0.25, 0.055], [0.73, 0.055],
  ].slice(0, Math.max(0, budget));
  return base.map(([fx, fy], i) => ({
    x: Math.round(((fx ?? 0.5) * width) + (environmentParticleUnit(seed, i) - 0.5) * 36),
    y: Math.round(((fy ?? 0.5) * height) + (environmentParticleUnit(seed, i + 20) - 0.5) * 24),
  }));
}

export class EnvironmentVisualView {
  public readonly root: Node;
  private readonly overlay: Graphics;
  private readonly patchLayer: Node;
  private readonly patchGraphics: Graphics;
  private readonly patchFrames = new Map<string, SpriteFrame>();
  private readonly patchNodes: Node[] = [];
  private readonly viewport: { readonly width: number; readonly height: number };
  private readonly worldRoot: Node;
  /** TASK-009I: season patches follow the active world pixel style (coarse by default); particles stay detailed. */
  private readonly pixelStyle: PixelArtStyle;
  private timeSeconds = 0;
  private lastState: EnvironmentVisualState | null = null;
  private lastPatchKey: EnvironmentSeason | null = null;
  private lastPatchBudget = -1;
  private sceneTintApplied = false;
  private destroyed = false;

  public constructor(parent: Node, viewport: { readonly width: number; readonly height: number }, worldRoot: Node) {
    this.viewport = { width: Math.max(1, viewport.width), height: Math.max(1, viewport.height) };
    this.worldRoot = worldRoot;
    this.pixelStyle = PixelArtLibrary.getCurrent()?.style ?? DEFAULT_PIXEL_ART_STYLE;
    const root = new Node("WorldEnvironmentOverlay");
    root.layer = parent.layer; root.parent = parent;
    root.addComponent(UITransform).setContentSize(this.viewport.width, this.viewport.height);
    // Immediately above the world (index 0), below HUD/modals appended afterwards.
    root.setSiblingIndex(Math.min(1, parent.children.length - 1));
    this.root = root;
    this.overlay = root.addComponent(Graphics);

    const patchLayer = new Node("SeasonDecorationLayer");
    patchLayer.layer = worldRoot.layer; patchLayer.parent = worldRoot;
    patchLayer.addComponent(UITransform);
    // Above the scene background (index 0), below labels/characters/player.
    patchLayer.setSiblingIndex(Math.min(1, worldRoot.children.length - 1));
    this.patchLayer = patchLayer;
    this.patchGraphics = patchLayer.addComponent(Graphics);

    for (const name of Object.values(SEASON_PATCH_NAMES)) void this.loadPatchFrame(name);
  }

  private async loadPatchFrame(name: string): Promise<void> {
    const detailedPath = `art/environment/seasons/${name}`;
    const path = `${resolveArtPathForStyle(detailedPath, this.pixelStyle)}/spriteFrame`;
    for (let attempt = 0; attempt < PATCH_LOAD_ATTEMPTS; attempt += 1) {
      if (this.destroyed) return;
      const frame = await new Promise<SpriteFrame | null>((resolve) => {
        resources.load(path, SpriteFrame, (error, asset) => {
          resolve(error !== null && error !== undefined ? null : asset ?? null);
        });
      });
      if (frame !== null) {
        if (this.destroyed) return;
        this.patchFrames.set(name, frame);
        if (!isShopIsoRoot(this.worldRoot) && this.lastState !== null && this.lastPatchKey === this.lastState.patchKey) {
          this.rebuildPatches(this.lastState);
          this.drawPatchFallbackOrSprites(this.lastState);
        }
        return;
      }
      await new Promise<void>((resolve) => setTimeout(resolve, PATCH_RETRY_MS));
    }
  }

  /** Advance cosmetic drift and repaint from the resolved state. dt=0 when paused/menu. */
  public refresh(state: EnvironmentVisualState, deltaSeconds: number, regionId?: string | null): void {
    if (this.destroyed) return;
    const dt = Number.isFinite(deltaSeconds) && deltaSeconds > 0 ? Math.min(deltaSeconds, 0.1) : 0;
    this.timeSeconds += dt;
    this.lastState = state;
    this.applySceneTint(state);
    const indoorIso=isShopIsoRoot(this.worldRoot);
    if(indoorIso){
      this.clearPatchNodes();this.patchGraphics.clear();this.lastPatchBudget=0;
      this.drawOverlayAndParticles(state);
      return;
    }
    const budget = environmentPatchBudget(regionId);
    if (this.lastPatchKey !== state.patchKey || this.lastPatchBudget !== budget) {
      this.lastPatchKey = state.patchKey; this.lastPatchBudget = budget;
      this.rebuildPatches(state);
      this.drawPatchFallbackOrSprites(state);
    } else if (this.patchNodes.length === 0) {
      this.drawPatchFallbackOrSprites(state);
    }
    this.drawOverlayAndParticles(state);
  }

  private applySceneTint(state: EnvironmentVisualState): void {
    const background = this.worldRoot.getChildByName("PixelSceneBackground")?.getComponent(Sprite) ?? null;
    if (background === null) return;
    const tint = state.sceneTint;
    background.color = new Color(tint.r, tint.g, tint.b, 255);
    this.sceneTintApplied = true;
  }

  private clearPatchNodes(): void {
    for (const node of this.patchNodes.splice(0)) if (node.isValid) node.destroy();
  }

  private rebuildPatches(state: EnvironmentVisualState): void {
    this.clearPatchNodes();
    this.patchGraphics.clear();
    const frame = this.patchFrames.get(SEASON_PATCH_NAMES[state.patchKey]) ?? null;
    if (frame === null) return;
    const background = this.worldRoot.getChildByName("PixelSceneBackground")?.getComponent(UITransform) ?? null;
    const width = background?.contentSize.width ?? 960;
    const height = background?.contentSize.height ?? 704;
    const positions = patchPositions(width, height, 100 + state.seasonIndex * 37, this.lastPatchBudget < 0 ? environmentPatchBudget(null) : this.lastPatchBudget);
    const size = frame.originalSize;
    positions.forEach((pos, i) => {
      const node = new Node(`SeasonPatch_${state.patchKey}_${i}`);
      node.layer = this.patchLayer.layer; node.parent = this.patchLayer;
      node.addComponent(UITransform).setContentSize(size.width, size.height);
      const sprite = node.addComponent(Sprite);
      sprite.sizeMode = Sprite.SizeMode.CUSTOM; sprite.type = Sprite.Type.SIMPLE; sprite.spriteFrame = frame;
      sprite.color = new Color(255, 255, 255, i % 2 === 0 ? 210 : 178);
      node.setPosition(pos.x, pos.y, 0);
      this.patchNodes.push(node);
    });
  }

  private drawPatchFallbackOrSprites(state: EnvironmentVisualState): void {
    if (this.patchNodes.length > 0) return;
    const g = this.patchGraphics;
    g.clear();
    const background = this.worldRoot.getChildByName("PixelSceneBackground")?.getComponent(UITransform) ?? null;
    const width = background?.contentSize.width ?? 960;
    const height = background?.contentSize.height ?? 704;
    const positions = patchPositions(width, height, 100 + state.seasonIndex * 37, this.lastPatchBudget < 0 ? environmentPatchBudget(null) : this.lastPatchBudget);
    const colors: Record<EnvironmentSeason, [Color, Color]> = {
      spring: [new Color(120, 178, 102, 190), new Color(246, 172, 190, 210)],
      summer: [new Color(74, 142, 86, 190), new Color(248, 214, 116, 200)],
      autumn: [new Color(214, 138, 58, 195), new Color(246, 198, 92, 205)],
      winter: [new Color(240, 246, 252, 220), new Color(176, 198, 220, 200)],
    };
    const [base, accent] = colors[state.patchKey];
    positions.forEach((pos, i) => {
      for (let k = 0; k < 6; k += 1) {
        const dx = Math.round((environmentParticleUnit(300 + state.seasonIndex, i * 10 + k) - 0.5) * 40);
        const dy = Math.round((environmentParticleUnit(500 + state.seasonIndex, i * 10 + k) - 0.5) * 14);
        g.fillColor = k % 3 === 0 ? accent : base;
        if (state.patchKey === "winter") {
          g.rect(pos.x + dx - 9, pos.y + dy - 2, 18 + (k % 2) * 6, 4);
        } else if (state.patchKey === "autumn") {
          g.rect(pos.x + dx, pos.y + dy, 5, 3); g.rect(pos.x + dx + 3, pos.y + dy + 2, 3, 2);
        } else {
          g.rect(pos.x + dx, pos.y + dy, 2, 4); g.rect(pos.x + dx - 2, pos.y + dy + 1, 5, 2);
          if (k % 3 === 0) { g.fillColor = accent; g.rect(pos.x + dx + 1, pos.y + dy + 3, 3, 3); }
        }
        g.fill();
      }
    });
  }

  private drawOverlayAndParticles(state: EnvironmentVisualState): void {
    const g = this.overlay; g.clear();
    const w = this.viewport.width; const h = this.viewport.height; const x0 = -w / 2; const y0 = -h / 2;
    // Ambient wash (dawn/day/dusk/night).
    if (state.ambientOverlay.color.a > 0) {
      g.fillColor = css(state.ambientOverlay.color); g.rect(x0, y0, w, h); g.fill();
    }
    // Weather wash.
    if (!isShopIsoRoot(this.worldRoot) && state.weatherOverlay.color.a > 0) {
      g.fillColor = css(state.weatherOverlay.color); g.rect(x0, y0, w, h); g.fill();
    }
    if(isShopIsoRoot(this.worldRoot))return;
    const seedBase = state.seasonIndex * 131 + (state.weather === null ? 0 : state.weather.length * 17 + 7);
    const t = this.timeSeconds;
    for (const spec of state.particles) this.drawParticles(g, spec, state, seedBase, t, w, h);
    if (state.weather === "high_heat") {
      // Soft warm air shimmer bands; purely cosmetic.
      for (let i = 0; i < 4; i += 1) {
        const yy = y0 + ((i * 0.23 + 0.08) * h) + Math.sin(t * 1.6 + i * 1.7) * 8;
        g.fillColor = new Color(255, 236, 186, 14);
        g.rect(x0, yy, w, 10); g.fill();
      }
    }
  }

  private drawParticles(g: Graphics, spec: EnvironmentParticleSpec, state: EnvironmentVisualState, seedBase: number, t: number, w: number, h: number): void {
    const kindSeed = seedBase + spec.kind.charCodeAt(0) * 7;
    const x0 = -w / 2; const y0 = -h / 2;
    for (let i = 0; i < spec.count; i += 1) {
      const px = environmentParticleUnit(kindSeed, i * 3 + 1);
      const py = environmentParticleUnit(kindSeed, i * 3 + 2);
      const pd = environmentParticleUnit(kindSeed, i * 3 + 3);
      const speed = spec.speed * (0.7 + pd * 0.55);
      if (spec.kind === "rain") {
        const span = h + 30;
        const y = y0 + h + 12 - (((t * speed) + py * span) % span);
        const x = x0 + px * w + 4;
        g.strokeColor = new Color(190, 214, 240, state.weather === "heavy_rain" ? 170 : 132);
        g.lineWidth = state.weather === "heavy_rain" ? 2 : 1.6;
        g.moveTo(x, y); g.lineTo(x - 3.5, y - 13 - pd * 6); g.stroke();
        continue;
      }
      const drift = spec.kind === "snow" ? 18 : spec.kind === "leaf" ? 26 : 12;
      const x = x0 + ((((px * w) + Math.sin(t * (0.7 + pd * 0.7) + py * 6.283) * drift) % w) + w) % w;
      const span = h + 40;
      const y = y0 + h + 16 - (((t * speed) + py * span) % span);
      if (spec.kind === "petal") {
        g.fillColor = new Color(255, 188, 204, 225); g.rect(x, y, 4, 2); g.fill();
        g.fillColor = new Color(255, 235, 240, 225); g.rect(x + 1, y + 2, 3, 2); g.fill();
      } else if (spec.kind === "pollen") {
        const a = 150 + Math.round(70 * (0.5 + 0.5 * Math.sin(t * 1.5 + py * 6.28)));
        g.fillColor = new Color(255, 240, 174, a); g.rect(x, y, 2, 2); g.fill();
        g.fillColor = new Color(255, 250, 214, Math.round(a * 0.7)); g.rect(x + 2, y + 1, 2, 1); g.fill();
      } else if (spec.kind === "leaf") {
        g.fillColor = new Color(242, 174, 68, 235); g.rect(x, y, 4, 3); g.fill();
        g.fillColor = new Color(206, 122, 52, 235); g.rect(x + 3, y + 1, 3, 2); g.fill();
        g.fillColor = new Color(122, 82, 44, 210); g.rect(x - 2, y + 1, 3, 1); g.fill();
      } else if (spec.kind === "snow") {
        g.fillColor = new Color(244, 250, 255, 235); g.rect(x, y, 3, 3); g.fill();
        g.fillColor = new Color(212, 232, 252, 220); g.rect(x - 2, y + 1, 2, 1); g.fill(); g.rect(x + 3, y + 1, 2, 1); g.fill();
      }
    }
  }

  /** Visible for tests/QA: current tint / patch layer names. */
  public get debugState(): { readonly season: EnvironmentSeason | null; readonly patchSprites: number; readonly hasTint: boolean } {
    return { season: this.lastPatchKey, patchSprites: this.patchNodes.length, hasTint: this.sceneTintApplied };
  }

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.clearPatchNodes();
    this.patchFrames.clear();
    if (this.root.isValid) this.root.destroy();
    if (this.patchLayer.isValid) this.patchLayer.destroy();
  }
}

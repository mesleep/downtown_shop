# TASK-011E · Interior modular art — clean shop base + 9 movable sprites

**Status:** asset pack delivered and QA-passed (**184/184** checks, 0 failed). Lead/Creator imported the PNGs at 2026-12-25 03:05:42, which created the 10 `.meta` files that now sit next to them (9 module metas + `scene_shop_clean.png.meta`); those metas are **preserved** and must be kept. This pack does not touch TS/config/runtime and does not write `.meta` files.

- **Style:** coarse 2px — every sprite is authored on a half-resolution coarse canvas and upscaled 2× nearest, so all runtime 2×2 blocks are uniform. 16px layout grid (sprite size = footprint cells × 16). Warm honey wood / deep teal / gold / brick / leaf-green palette shared with `art-source/pixel-v1/palette.py` and the shop interior.
- **Baked scene untouched:** `assets/resources/art/coarse/environment/scene_shop.png` sha256 `f5431c2f1e29827c…` (before and after every run); detailed source `assets/resources/art/environment/scene_shop.png` sha256 `42584aebae1e6b8b…` untouched too.
- **Reproduce offline (bundled Python, Pillow/numpy only):**

```bash
cd /Users/a1-6/aiworkplace/downtown_shop
PYTHONDONTWRITEBYTECODE=1 /Users/a1-6/.dsh/dsh-runtimes/dsh-primary-runtime/dependencies/python/bin/python3 \
  art-source/interior-modular/build_interior_assets.py
```

The script is deterministic (no timestamps in outputs, no RNG of its own; re-running with the Creator metas present is safe). Two consecutive runs produced **byte-identical** output across all 19 generated non-meta files (10 runtime PNGs, 6 previews, `manifest.json`, `qa-report.json`, generator script). See `qa-report.json → summary` for the final 184/184 result.

---

## 1. Deliverables

| Path | What | Size / sha256 (prefix) |
|---|---|---|
| `art-source/interior-modular/build_interior_assets.py` | Reproducible generator: clean base + 9 sprites + QA + manifest + previews | 86,417 B |
| `art-source/interior-modular/qa-report.json` | QA report, clean-base metrics, extraction/alpha diagnostics | **184 checks, 184 passed, 0 failed** |
| `art-source/interior-modular/manifest.json` | Machine-readable asset list, dimensions, footprints, source mapping, sha256 | 13,510 B |
| `art-source/interior-modular/preview/contact-sheet.png` | Visual QA sheet: clean base, before/after band, shelves, 6 decos, sample composite, QA summary | 1880×1874 |
| `art-source/interior-modular/preview/clean-base.png` | Clean base 1:1 | 960×704 |
| `art-source/interior-modular/preview/clean-base-comparison.png` | Shelf-band before/after, 1:1 | 900×466 |
| `art-source/interior-modular/preview/default-layout-composite.png` | Clean base + 3 shelves at default footprints only | 960×704 |
| `art-source/interior-modular/preview/sample-decorated-shop.png` | Clean base + 3 shelves + 6 sample deco placements (preview-only arrangement) | 960×704 |
| `art-source/interior-modular/preview/deco-on-floor-4x.png` | 6 decos at 4× over real clean-floor patches (transparent edges over wood) | 1440×480 |
| `assets/resources/art/coarse/environment/scene_shop_clean.png` | **Runtime clean base** | 960×704 RGBA, 88,894 B, sha256 `e7a654d829cf29d8…` |
| `assets/resources/art/coarse/shop_modules/*.png` | **9 runtime RGBA sprites** (table below) | see below |

No other files were edited. `assets/resources/art/coarse/shop_modules/` contains the 9 PNGs + Creator-generated `.meta` files; `art-source/interior-modular/` contains no `__pycache__`.

### Runtime sprites

| File | Dimensions | Footprint cells | Bytes | Visible px | Transparent px | Semi px | sha256 prefix |
|---|---|---|---|---|---|---|---|
| `shelf_snacks.png` | 208×64 | 13×4 | 4,742 | 13,048 | 264 | 848 | `7311c6a4423d` |
| `shelf_daily.png` | 224×64 | 14×4 | 4,847 | 14,072 | 264 | 912 | `a26d6146bcbf` |
| `shelf_stationery.png` | 160×64 | 10×4 | 3,806 | 9,616 | 624 | 656 | `71a9766945f9` |
| `deco_plant.png` | 32×32 | 2×2 | 527 | 700 | 324 | 16 | `f86922dd38c8` |
| `deco_warm_lamp.png` | 16×16 | 1×1 | 270 | 160 | 96 | 40 | `0140fbe57454` |
| `deco_flower_stand.png` | 32×32 | 2×2 | 601 | 700 | 324 | 8 | `3e5c8db79fda` |
| `deco_signboard.png` | 64×16 | 4×1 | 449 | 944 | 80 | 0 | `15d9ebd173b5` |
| `deco_rug.png` | 64×48 | 4×3 | 898 | 2,680 | 392 | 16 | `89721046b0dd` |
| `deco_drink_display.png` | 32×48 | 2×3 | 928 | 1,456 | 80 | 0 | `33693fb7ce10` |

All 9 are RGBA, 2×2-block uniform, have transparent corners and `alpha=0 ⇒ RGB=0`. All non-shelf rows are transparent beyond the drawn silhouette (sign-board 7.8%, drink stand 5.2%, rug 12.8%, plant/flower 31.6%, lamp 37.5% transparent); the two hard-alpha decos (signboard, drink display) have fully opaque art pixels and transparent corners/silhouette gaps.

---

## 2. Clean base (`scene_shop_clean.png`, 960×704)

The 3 baked movable racks are removed together with their baked contact shadows. Coordinates in the task/`locations.json` are **world y-up**; PIL images are **top-down**, so `image_y = 704 − (world_y + height)`:

| Rack | world rect (y-up) | image rect (PIL) | removal rect (PIL) | changed px |
|---|---|---|---|---|
| `shelf_snacks` | 140,420,220×60 | 140,224,220×60 | 132,222,238×76 | 15,504 |
| `shelf_daily` | 480,420,220×60 | 480,224,220×60 | 472,222,238×76 | 15,508 |
| `shelf_stationery` | 760,420,150×60 | 760,224,150×60 | 752,222,168×76 | 10,620 |

- **Hidden-floor recovery:** the baked coarse scene is exactly the premultiplied 2×2 downsample of the original detailed scene (verified: 100% of coarse blocks equal). The original deterministic renderer (`art-source/pixel-v1/scene_shop.py`, fixed seed 706, read-only) is replayed with the three `_shelf` calls redirected to a throw-away canvas (same RNG stream) and their shelf contact shadows skipped. That yields the original hidden floor, planks/seams, dappled window light, right-edge dither and lamp glows without any cloning or invented texture.
- **Merge:** only the 3 removal rects are copied from that shelf-less reference into the existing baked coarse scene. Everything else keeps the baked pixels bit-for-bit. 41,632 pixels changed in total; **0 changed pixels outside the removal rects**. 20 stray replay differences exist at `x470..491, y630..631` (entrance mat top edge, far from all racks) and were intentionally **not** applied.
- **QA evidence:** RGBA reload equals memory; alpha=255 everywhere; all 2×2 blocks uniform; cool shelf-ink pixels inside removal rects **1396 / 1396 / 1200 → 0 / 0 / 0**; mean luma 121.3/129.6/122.6 → 168.3/164.5/165.9 (open-floor reference 168.68). Seam continuity (boundary mean |Δluma| ÷ nearby natural adjacent-step): snacks 2.91/3.46 = 0.84, daily 2.51/3.39 = 0.74, stationery 5.60/3.77 = 1.48 (right-edge dither area). Preserved zones (changed px = 0): top wall & hanging decor, top wall lights/plants, checkout counter, storage rack, entrance mat/door, bottom wall plants & sign.
- Clean base is opaque RGBA (same as the baked scene); `clean-base-comparison.png` and the contact sheet show the before/after band at 1:1. No shelf ghost or seam is visible.

---

## 3. Shelf extraction (original racks, alpha-matted)

Each shelf sprite is built from the **original baked rack art** at `imageRect` above:

- Coarse body = the exact 30-coarse-row `_shelf` body (opaque body pixels are copied from the baked coarse scene; nothing is redrawn).
- **Rounded outer corners:** per-cell coverage `a` is measured from the original detailed 2×2 sub-pixels (baked vs shelf-less reference) in the 3×3 corner zones; the foreground colour is un-mixed with `F = (O − (1−a)·B) / a` (`O` = baked coarse pixel, `B` = recovered clean floor). Coverage values {0.25, 0.5, 0.75, 1.0} → alpha {64, 128, 191, 255}; 10 partial coarse cells per sprite. Interior cells are always opaque.
- **Canvas fit:** `shelf_snacks` body 110→102 coarse px by center-sampled nearest (≈5.5% horizontal squeeze, 1 coarse transparent margin each side; body target 102×30); `shelf_daily` body native 110 coarse (+1 coarse margin each side = 112); `shelf_stationery` body native 75 coarse (margins 2/3 coarse = 80). Canvas 32 coarse rows = 30 body rows + 2 contact-shadow rows.
- **Contact shadow:** a new warm translucent 2-row strip under the body, inside the footprint (alpha 78/52 then 36/22, RGB 46,33,25). The larger baked floor shadow was removed from the clean base and is not carried by the sprite.
- **Default placements** (from `default-store-layout.json` grid 9,26 / 30,26 / 47,26; `default-layout-composite.png`): image rects `(144,224,208×64)`, `(480,224,224×64)`, `(752,224,160×64)` — matches the Lead-specified default footprints.
- **QA:** opaque body pixels equal the extracted/resampled source exactly; partial-corner counts 10 per shelf; semi-transparent pixel counts = corner (40) + shadow pixels ×4 (snacks 202→808+40=848; daily 218→872+40=912; stationery 154→616+40=656). Visible mean RGB of `shelf_snacks` is dark shelf art (≈125,104,82), not floor.

---

## 4. Decoration modules (hand-authored coarse pixel art)

All are original Pillow-drawn/ASCII-map coarse art, upscaled 2× nearest; no copied or external artwork.

| Module | Design |
|---|---|
| `deco_plant` | Lush round green plant with layered leaf highlights, tiny cream/pink buds, terracotta pot with a glazed teal band + warm ground shadow at the base. |
| `deco_warm_lamp` | Small amber/gold glowing shade (gold highlight, amber rim), brass stem, teal pedestal base, soft warm glow halo (alpha 82/118) around the shade. |
| `deco_flower_stand` | Wooden bench-style flower stand (top board + legs + stretcher, grain/highlights), terracotta pot (left) and teal-glazed pot (right) holding pink and cream 4-petal/3-petal blossoms with gold centres and green leaves/stems. |
| `deco_signboard` | Horizontal wooden shop sign: ink outline, wood highlight frame with gold studs, gold border, deep-teal face with cream/gold diamond lozenge emblem flanked by two small diamonds and gold end dots; cut-corner silhouette. |
| `deco_rug` | 56×44 px woven rug inside 64×48: ink/teal outline, two-tone gold band with woven shading, cream inner line, dark-teal woven field, gold/cream/teal central lozenge medallion with rose core, four corner diamonds, cream/gold tassel fringe on both short ends, soft-alpha rounded body corners (alpha 130). |
| `deco_drink_display` | Teal/cream striped scalloped awning with gold trim over a wooden/teal two-tier rack: green + blue bottles and an orange juice carton on the upper shelf, four coloured cans on the lower shelf, wood shelf boards/top rail, teal base with gold diamond emblem, dark wood feet, full ink outline. |

**Alpha / fringe QA (semi-transparent pixels only; composited source-over over the real clean floor and a cream tile):**

| Module | semi px | min semi RGB luma | min composite luma on wood | on cream | transparent ratio |
|---|---|---|---|---|---|
| `deco_plant` | 16 (4 warm shadow cells) | 36.25 | 123.91 | 164.46 | 31.6% |
| `deco_warm_lamp` | 40 (warm glow halo) | 223.46 | 163.03 | 234.14 | 37.5% |
| `deco_flower_stand` | 8 (2 shadow cells) | 36.25 | 146.18 | 197.24 | 31.6% |
| `deco_rug` | 16 (4 soft corner cells) | 56.78 | 108.33 | 147.80 | 12.8% |
| `deco_signboard` | 0 (hard alpha) | n/a | n/a | n/a | 7.8% |
| `deco_drink_display` | 0 (hard alpha) | n/a | n/a | n/a | 5.2% |

Semi-transparent pixels are warm contact shadow (48,34,24 / 46,33,25 at alpha 22–96), warm lamp glow (255,222,145 / 255,224,150 at alpha 82–118) or soft-alpha ink corners — never near-black RGB; `alpha=0 ⇒ RGB=0`; all four canvas corners are transparent. Hence straight (un-premultiplied) RGBA composites cleanly over the honey-wood floor without a black fringe. See `deco-on-floor-4x.png` and the 4× checker tiles on `contact-sheet.png`; the sample composite shows them on the actual floor.

Sample deco positions in `sample-decorated-shop.png` / contact sheet (preview-only, not a runtime layout): plant (64,368), warm lamp (592,528), flower stand (336,576), rug (400,576), signboard (704,420), drink display (560,592). The default layout config currently only contains the 3 interior shelves + exterior modules; the 6 deco modules are available for the editor to place.

---

## 5. QA report, determinism and meta handling

- **Final result: 184 / 184 checks passed** (`qa-report.json → summary`; exit code 0; contact-sheet footer also shows 184/184). Group counts: `deco` 78, `shelf` 38, `clean` 34, `preview` 12, `shelf_or_deco` 9, `safety` 5, `determinism` 4, `source` 2, `modules` 2.
- Covered: source dimensions/consistency, clean-base dimensions/mode/opacity/2×2 blocks/exact-reload, 0 changed pixels outside removal rects, clean-reference stray diffs far from removal rects, desktop-ink removal, floor-luma match, seam continuity, 6 preserved zones, original/detailed scene sha256 unchanged, exact 9 module names + sizes + RGBA + 2×2 blocks + transparency + visible pixels + `alpha=0` RGB cleared + transparent canvas corners, per-shelf extraction match/native-resolution/corner coverage/semi counts/contact shadow, per-deco transparent background/no-black-semi-RGB/no-black-fringe-on-wood-and-cream/straight-alpha, preview existence + valid PNG, no random/clock imports, no wall-clock/numpy-random usage, and generator-created-no-meta snapshots.
- **Contact sheet count:** previews are re-rendered after all QA checks are registered, so the footer count (184/184) matches `qa-report.json`. No preview PNG contains baked transparency checkers.
- **Meta files:** the generator writes PNGs only and snapshots the target dirs before/after each run; `qa-report.json → metaFiles.generatedByThisRun` is empty. The 9 module `.meta` files and `scene_shop_clean.png.meta` present now were created by Lead/Creator import at 03:05:42 and are retained; QA accepts metas only when they match one of the expected PNG names and doesn't edit them. `scene_shop.png.meta` is untouched. Do not delete the Creator metas.
- **Determinism:** import graph is checked via AST (no `random`/`time`/`datetime`/`secrets`/`uuid` imports; no numpy.random, no clock reads); outputs contain no timestamp fields. Re-running produced byte-identical bytes for all 19 non-meta files.
- **Runtime/hand-off:** no TypeScript, config, scene, `.meta` or existing art files were modified by this pack. `art-source/pixel-v1` is read only for the hidden-floor replay. Creator/Lead handles `.meta` import and any runtime rendering/screenshots.

### Known limits / notes

- `shelf_snacks` is squeezed horizontally by ≈5.5% (110→102 coarse px body) to fit its 13×16 = 208px footprint; `shelf_daily` and `shelf_stationery` keep native body pixels. All three preserve the original product art and frame.
- Shelf sprites carry a new 2-row contact shadow inside their footprint; the wider original baked floor shadows are not reproduced.
- The 6 deco sprites are single canonical (upright) orientations; rotating them by 90°/180°/270° is the runtime's responsibility.
- Clean-base recovery depends on the repo's deterministic `art-source/pixel-v1/scene_shop.py` (seed 706, read-only) still being present; if that source changes, the script replays it but the clean reference could drift (the script then flags any replay diffs outside the removal rects and still leaves the baked pixels in place).
- No H5/Cocos rendering or H5 screenshots were produced by the art agent; visual QA here is the generated previews inspected at native/nearest zoom (H5/import evidence is Lead/Creator's).
- `README.md` is hand-written documentation, not a generated artefact.

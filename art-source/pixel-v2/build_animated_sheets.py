#!/usr/bin/env python3
"""TASK-009E — build 48x72 8-direction x 5-row (idle + 4 walk) PNG sheets.

Inputs (Codex architect generated, stored unmodified under architect-candidates/):
  - candidate-01..03.png: 1295x1214, RGBA, 8 cols x 5 rows (player, employee, customer_student);
  - combined-01.png: 2172x724 wide image with three 7-col x 5-row character groups
    (resident, office_worker, frugal_resident); combined-02.png is the labelled backup reference.
    The combined generation supplied only 7 direction columns (missing up_right); the build
    mirrors the existing up_left back-view column horizontally to reconstruct up_right (no frame
    is duplicated within a direction; bag is hidden in this back view, so no item-hand swap).
Output: 384x360 RGBA nearest-neighbor pixel sheets, 48x72 cells, transparent background,
        feet anchored at x=24 / bottom row y=69 (existing project anchor), binary alpha.
No generation/download at runtime; this script is reproducible offline using Pillow+numpy.
"""
from __future__ import annotations
import argparse, json, math, os
from collections import deque
from pathlib import Path
from PIL import Image, ImageDraw
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
CAND = ROOT / "art-source/pixel-v2/architect-candidates"
OUT = ROOT / "assets/resources/art/characters"
PREVIEW = ROOT / "art-source/pixel-v2/preview"
CELL_W, CELL_H = 48, 72
COLS, ROWS = 8, 5
ANCHOR_X, BASELINE_Y = 24, 69       # bottom opaque row y=69 (existing v1 anchor/baseline)
TARGET_HEIGHT = 66                  # opaque character height (existing v1 ~66-67px)
MAX_WIDTH = 41                      # keep within 48px cell with >=3px transparent margins
ALPHA_THRESHOLD = 128

ROLE_FILES = {
    "player": "candidate-01.png",
    "employee": "candidate-02.png",
    "customer_student": "candidate-03.png",
}
COMBINED_FILE = "combined-01.png"
COMBINED_ROLE_GROUPS = {
    "customer_resident": 0,
    "customer_office_worker": 1,
    "customer_frugal_resident": 2,
}
COMBINED_SOURCE_COLS = 7
# 8 standard columns: down, down_left, left, up_left, up, up_right, right, down_right.
# Combined candidates have 7 columns: down, down_left, left, up_left, up, right, down_right
# (the back-right / up_right column was omitted by the generator), so target up_right is mirrored.
COMBINED_COLUMN_MAP = [(0, False), (1, False), (2, False), (3, False), (4, False), (3, True), (5, False), (6, False)]

def runs(mask: np.ndarray):
    out = []; start = None
    for i, v in enumerate(mask):
        if v and start is None: start = i
        if not v and start is not None:
            out.append((start, i - 1)); start = None
    if start is not None: out.append((start, len(mask) - 1))
    return out

def clean_mask(alpha: np.ndarray) -> np.ndarray:
    """Binary alpha from soft AI alpha; remove tiny detached specks (keep main component)."""
    m = alpha > ALPHA_THRESHOLD
    h, w = m.shape; seen = np.zeros_like(m, bool); best = None
    for yy in range(h):
        for xx in range(w):
            if not m[yy, xx] or seen[yy, xx]: continue
            q = deque([(yy, xx)]); seen[yy, xx] = True; pts = []
            while q:
                cy, cx = q.popleft(); pts.append((cy, cx))
                for dy in (-1, 0, 1):
                    for dx in (-1, 0, 1):
                        ny, nx = cy + dy, cx + dx
                        if 0 <= ny < h and 0 <= nx < w and m[ny, nx] and not seen[ny, nx]:
                            seen[ny, nx] = True; q.append((ny, nx))
            if best is None or len(pts) > len(best): best = pts
    clean = np.zeros_like(m, bool)
    if best:
        for yy, xx in best: clean[yy, xx] = True
    return clean

def cells_from_bands(rgba: np.ndarray, cb, rb, label: str):
    cells = []
    for r, (y0, y1) in enumerate(rb):
        for c, (x0, x1) in enumerate(cb):
            crop = rgba[y0:y1 + 1, x0:x1 + 1].copy()
            cm = clean_mask(crop[:, :, 3])
            ys, xs = np.where(cm)
            if len(xs) == 0: raise SystemExit(f"{label} cell r{r}c{c} empty")
            bx0, bx1, by0, by1 = int(xs.min()), int(xs.max()), int(ys.min()), int(ys.max())
            sprite = crop[by0:by1 + 1, bx0:bx1 + 1].copy()
            sm = cm[by0:by1 + 1, bx0:bx1 + 1]
            sprite[:, :, 3] = np.where(sm, 255, 0).astype(np.uint8)
            sprite[~sm, :3] = 0
            cells.append({"r": r, "c": c, "sprite": sprite, "w": sprite.shape[1], "h": sprite.shape[0]})
    return cells


def extract_cells(path: Path):
    rgba = np.array(Image.open(path).convert("RGBA"))
    m = rgba[:, :, 3] > ALPHA_THRESHOLD
    cb = runs(m.any(axis=0)); rb = runs(m.any(axis=1))
    if len(cb) != COLS or len(rb) != ROWS:
        raise SystemExit(f"{path.name}: expected {COLS}x{ROWS} grid runs, got {len(cb)}x{len(rb)}")
    return cells_from_bands(rgba, cb, rb, path.name)


def extract_combined_cells(path: Path, group_index: int):
    """Slice one of three character groups (7 source columns x 5 rows) from the wide image."""
    rgba = np.array(Image.open(path).convert("RGBA"))
    h, w = rgba.shape[:2]
    m = rgba[:, :, 3] > ALPHA_THRESHOLD
    rb = runs(m.any(axis=1))
    if len(rb) != ROWS:
        raise SystemExit(f"{path.name}: expected {ROWS} row runs, got {len(rb)} {rb}")
    gx0 = int(round(group_index * w / 3)); gx1 = int(round((group_index + 1) * w / 3))
    cb_local = runs(m[:, gx0:gx1].any(axis=0))
    cb = [(x0 + gx0, x1 + gx0) for x0, x1 in cb_local]
    if len(cb) != COMBINED_SOURCE_COLS:
        raise SystemExit(f"{path.name} group {group_index}: expected {COMBINED_SOURCE_COLS} column runs, got {len(cb)} {cb}")
    seven = cells_from_bands(rgba, cb, rb, f"{path.name} g{group_index}")
    by_key = {(c["r"], c["c"]): c for c in seven}
    expanded = []
    for r in range(ROWS):
        for target_c, (source_c, mirror) in enumerate(COMBINED_COLUMN_MAP):
            src = by_key[(r, source_c)]
            sprite = src["sprite"][:, ::-1, :].copy() if mirror else src["sprite"].copy()
            expanded.append({"r": r, "c": target_c, "sprite": sprite, "w": sprite.shape[1], "h": sprite.shape[0]})
    return expanded

def make_sheet(cells, role: str, debug: bool = False):
    hmax = max(c["h"] for c in cells); wmax = max(c["w"] for c in cells)
    scale = min(TARGET_HEIGHT / hmax, MAX_WIDTH / wmax)
    sheet = Image.new("RGBA", (COLS * CELL_W, ROWS * CELL_H), (0, 0, 0, 0))
    placements = []
    for cell in cells:
        sp = cell["sprite"]; m = sp[:, :, 3] > 0
        h, w = m.shape
        # Head/upper-body centroid x is the horizontal anchor: stable across step/arm poses and
        # keeps side-facing backpacks & extended feet inside the 48px cell without clamping.
        # The vertical anchor is the feet baseline (bottom opaque row), normalised to y=69.
        head_rows = max(2, int(round(h * 0.35)))
        ys, xs = np.where(m[:head_rows, :])
        anchor_local = (float(xs.mean()) if len(xs) else (w - 1) / 2.0)
        th = max(1, int(round(h * scale))); tw = max(1, int(round(w * scale)))
        # nearest-neighbor downsample of RGBA (alpha binary already; trim fringe failsafe)
        im = Image.fromarray(sp, "RGBA").resize((tw, th), Image.Resampling.NEAREST)
        arr = np.array(im)
        # enforce binary alpha again after resize; drop dark edge pixels that are almost transparent
        arr[:, :, 3] = np.where(arr[:, :, 3] > 110, 255, 0).astype(np.uint8)
        arr[arr[:, :, 3] == 0, :3] = 0
        ax_target = ANCHOR_X - 1  # zero-based pixel x
        left = int(round(ax_target - anchor_local * scale))
        top = BASELINE_Y - th + 1
        left = max(0, min(CELL_W - tw, left)); top = max(0, min(CELL_H - th, top))
        cell_im = Image.new("RGBA", (CELL_W, CELL_H), (0, 0, 0, 0))
        cell_im.alpha_composite(Image.fromarray(arr, "RGBA"), (left, top))
        sheet.alpha_composite(cell_im, (cell["c"] * CELL_W, cell["r"] * CELL_H))
        placements.append({"r": cell["r"], "c": cell["c"], "left": left, "top": top, "w": tw, "h": th})
    return sheet, scale, hmax, wmax, placements

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--only", default=""); ap.add_argument("--preview", action="store_true")
    args = ap.parse_args(); PREVIEW.mkdir(parents=True, exist_ok=True)
    report = {}
    targets = []
    for role, fn in ROLE_FILES.items():
        targets.append((role, fn, None))
    for role, gi in COMBINED_ROLE_GROUPS.items():
        targets.append((role, COMBINED_FILE, gi))
    targets = [t for t in targets if not args.only or t[0] == args.only]
    for role, fn, group_index in targets:
        src = CAND / fn
        if group_index is None:
            cells = extract_cells(src)
        else:
            cells = extract_combined_cells(src, group_index)
        sheet, scale, hmax, wmax, placements = make_sheet(cells, role)
        out = OUT / role / "sheet.png"; out.parent.mkdir(parents=True, exist_ok=True)
        sheet.save(out, optimize=True)
        source_dim = [1295, 1214] if group_index is None else [2172, 724]
        report[role] = {"source": fn, "sourceDim": source_dim, "out": str(out.relative_to(ROOT)), "outDim": list(sheet.size), "cells": len(cells), "sourceMax": [int(wmax), int(hmax)], "scale": round(scale, 5), "baselineY": BASELINE_Y, "anchorX": ANCHOR_X}
        if group_index is not None:
            report[role]["candidateGroupIndex"] = group_index
            report[role]["candidateColumns"] = COMBINED_SOURCE_COLS
            report[role]["upRightRepair"] = "mirror(up_left back-view column) — generator supplied 7 columns; 4 distinct walk frames retained; bag hidden in up views"
        print(role, "->", out, sheet.size, "bbox", (wmax, hmax), "scale", round(scale, 4))
        if args.preview:
            # 3x nearest preview with cell grid for QA
            preview = sheet.resize((sheet.width * 3, sheet.height * 3), Image.Resampling.NEAREST)
            bg = Image.new("RGBA", preview.size, (35, 39, 41, 255)); bg.alpha_composite(preview)
            dr = ImageDraw.Draw(bg)
            for c in range(1, COLS): dr.line([(c * CELL_W * 3, 0), (c * CELL_W * 3, bg.height)], fill=(70, 76, 78, 255))
            for r in range(1, ROWS): dr.line([(0, r * CELL_H * 3), (bg.width, r * CELL_H * 3)], fill=(70, 76, 78, 255))
            bg.convert("RGB").save(PREVIEW / f"{role}_animated_x3.png")
    # merge with any existing report so partial runs don't erase info
    rp = PREVIEW / "build-report.json"; existing = {}
    if rp.exists():
        try: existing = json.loads(rp.read_text())
        except Exception: existing = {}
    existing.update(report); rp.write_text(json.dumps(existing, ensure_ascii=False, indent=2) + "\n")

if __name__ == "__main__":
    main()

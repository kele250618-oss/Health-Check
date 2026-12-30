#!/usr/bin/env python3
"""Slice and normalize the 8x8 XiaoXi 64-frame spirit sheet.

Source sheet: frontend/src/assets/mascot/xiaoxi/source/xiaoxi-frames64-sheet.png
Output: frontend/src/assets/mascot/xiaoxi/frames-64/r{row}c{col}.png (64 sq frames)

The generated sheet has 168px empty side gutters, so the actual sprite columns are
x = 168 + col * 126 and rows y = round(row * 756 / 8) .. round((row+1) * 756 / 8).
Every frame is cleaned (alpha matte kept/refined, edge colors bled from inner art to
avoid white sticker halos on dark emerald cards), then scaled by the SAME factor and
bottom-aligned on the SAME contact baseline in a 320x320 transparent canvas.
"""
from __future__ import annotations

from collections import deque
from pathlib import Path
import sys
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]  # frontend/
DEFAULT_SRC = ROOT / "src/assets/mascot/xiaoxi/source/xiaoxi-frames64-sheet.png"
OUT_DIR = ROOT / "src/assets/mascot/xiaoxi/frames-64"
PREVIEW_DIR = ROOT.parent / ".runtime/xiaoxi64-preview"

GRID_LEFT = 168
COL_W = 126
ROWS = 8
COLS = 8
SHEET_H = 756

CANVAS = 320
SCALE = 3.0
CENTER_X = CANVAS / 2
BASELINE_Y = 300  # 93.75% of canvas: foot / contact line shared by all 64 frames

ALPHA_TRIM = 8
ALPHA_BODY = 24
BG_WHITE_MIN = 244
BG_SPREAD_MAX = 16


def cell_bounds(row: int, col: int) -> tuple[int, int, int, int]:
    x0 = GRID_LEFT + col * COL_W
    x1 = x0 + COL_W
    y0 = int(round(row * SHEET_H / ROWS))
    y1 = int(round((row + 1) * SHEET_H / ROWS))
    return x0, y0, x1, y1


def clear_border_white_matte(cell: np.ndarray) -> np.ndarray:
    """Remove any leftover near-white background connected to the cell border.

    The source PNG is already mostly transparent, so this is conservative: only
    border-connected near-white pixels are cleared, preserving white clothes,
    eyes and highlights that are enclosed by line art.
    """
    out = cell.copy()
    rgb = out[..., :3].astype(np.int16)
    alpha = out[..., 3]
    h, w = alpha.shape
    spread = rgb.max(axis=2) - rgb.min(axis=2)
    nearly_transparent = alpha < 18
    border_white = (rgb.min(axis=2) >= BG_WHITE_MIN) & (spread <= BG_SPREAD_MAX)
    passable = nearly_transparent | border_white

    seen = np.zeros((h, w), dtype=bool)
    q: deque[tuple[int, int]] = deque()
    for x in range(w):
        for y in (0, h - 1):
            if passable[y, x] and not seen[y, x]:
                seen[y, x] = True
                q.append((y, x))
    for y in range(h):
        for x in (0, w - 1):
            if passable[y, x] and not seen[y, x]:
                seen[y, x] = True
                q.append((y, x))
    while q:
        y, x = q.popleft()
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            yy, xx = y + dy, x + dx
            if 0 <= yy < h and 0 <= xx < w and not seen[yy, xx] and passable[yy, xx]:
                seen[yy, xx] = True
                q.append((yy, xx))

    # Clear near-white residue connected to the border; keep native soft alpha elsewhere.
    kill = seen & border_white & (alpha > 0)
    out[kill, 3] = 0
    # Very low alpha dust far from the art is treated as transparent noise.
    out[alpha <= 4, 3] = 0
    return out


def connected_components(mask: np.ndarray, diag: bool = True):
    h, w = mask.shape
    seen = np.zeros((h, w), dtype=bool)
    comps: list[list[tuple[int, int]]] = []
    nbrs = ((-1, 0), (1, 0), (0, -1), (0, 1))
    if diag:
        nbrs = nbrs + ((-1, -1), (-1, 1), (1, -1), (1, 1))
    for sy, sx in zip(*np.where(mask)):
        if seen[sy, sx]:
            continue
        seen[sy, sx] = True
        q = deque([(sy, sx)])
        pts = []
        while q:
            y, x = q.popleft()
            pts.append((y, x))
            for dy, dx in nbrs:
                yy, xx = y + dy, x + dx
                if 0 <= yy < h and 0 <= xx < w and mask[yy, xx] and not seen[yy, xx]:
                    seen[yy, xx] = True
                    q.append((yy, xx))
        comps.append(pts)
    return comps


def find_contact_baseline(cell: np.ndarray) -> tuple[int, int, int, int]:
    """Return (bbox, body_bottom_y). bbox covers every visible art/effect pixel;
    body_bottom_y is the lowest pixel of substantial components (character, shadow,
    pillow, blanket) so tiny detached sparkles below don't shift the contact line.
    """
    alpha = cell[..., 3]
    ys, xs = np.where(alpha > ALPHA_TRIM)
    if len(xs) == 0:
        return (0, 0, cell.shape[1] - 1, cell.shape[0] - 1), cell.shape[0] - 1
    x0, x1 = int(xs.min()), int(xs.max())
    y0, y1 = int(ys.min()), int(ys.max())
    comps = connected_components(alpha > ALPHA_BODY, diag=True)
    big = [c for c in comps if len(c) >= 60]
    if not big:
        big = comps
    body_bottom = max(y for comp in big for y, _ in comp)
    return (x0, y0, x1, y1), body_bottom


def bleed_edge_colors(rgb: np.ndarray, alpha: np.ndarray, passes: int = 2) -> np.ndarray:
    """Replace white-matte contaminated fringe RGB with nearest inner opaque color."""
    out = rgb.astype(np.float32).copy()
    h, w = alpha.shape
    known = alpha >= 245
    if not known.any():
        return rgb
    cur = known.copy()
    for _ in range(passes + 2):
        nxt = cur.copy()
        ys, xs = np.where((alpha > 0) & ~cur)
        changed = False
        for y, x in zip(ys, xs):
            cols = []
            for dy in (-1, 0, 1):
                for dx in (-1, 0, 1):
                    if dy == 0 and dx == 0:
                        continue
                    yy, xx = y + dy, x + dx
                    if 0 <= yy < h and 0 <= xx < w and cur[yy, xx]:
                        cols.append(out[yy, xx])
            if cols:
                out[y, x] = np.mean(cols, axis=0)
                nxt[y, x] = True
                changed = True
        cur = nxt
        if not changed:
            break
    return np.clip(np.rint(out), 0, 255).astype(np.uint8)


def resize_premultiplied(rgba: Image.Image, size: tuple[int, int]) -> Image.Image:
    a = np.asarray(rgba).astype(np.float32)
    alpha = a[..., 3:4] / 255.0
    pm_rgb = (a[..., :3] * alpha).astype(np.uint8)
    pm_img = Image.fromarray(np.dstack([pm_rgb, a[..., 3].astype(np.uint8)]), "RGBA")
    resized = pm_img.resize(size, Image.Resampling.LANCZOS)
    r = np.asarray(resized).astype(np.float32)
    ra = r[..., 3:4]
    rgb = np.where(ra > 0, r[..., :3] / np.maximum(ra / 255.0, 1e-6), 0)
    out = np.dstack([np.clip(rgb, 0, 255), ra])
    return Image.fromarray(np.rint(out).astype(np.uint8), "RGBA")


def process_frame(sheet: Image.Image, row: int, col: int) -> tuple[Image.Image, dict]:
    x0, y0, x1, y1 = cell_bounds(row, col)
    cell = np.asarray(sheet.crop((x0, y0, x1, y1)).convert("RGBA")).copy()
    cell = clear_border_white_matte(cell)
    (bx0, by0, bx1, by1), body_bottom = find_contact_baseline(cell)
    # Crop cell to visible content, keeping a tiny transparent halo margin.
    pad = 2
    cx0 = max(0, bx0 - pad)
    cy0 = max(0, by0 - pad)
    cx1 = min(cell.shape[1], bx1 + 1 + pad)
    cy1 = min(cell.shape[0], by1 + 1 + pad)
    content = Image.fromarray(cell[cy0:cy1, cx0:cx1], "RGBA")

    cw, ch = content.size
    dw, dh = max(1, round(cw * SCALE)), max(1, round(ch * SCALE))
    scaled = resize_premultiplied(content, (dw, dh))

    canvas = np.zeros((CANVAS, CANVAS, 4), dtype=np.uint8)
    # Fixed cell center -> canvas center keeps horizontal registration stable across poses.
    content_cx_src = (cx0 + cx1 - 1) / 2.0
    target_cx = CENTER_X + (content_cx_src - (COL_W - 1) / 2.0) * SCALE
    paste_x = int(round(target_cx - dw / 2.0))
    # Keep wide gestures (e.g. chart board) inside the square with a 4px safety margin;
    # only the protruding side shifts, never the shared contact baseline.
    paste_x = max(4, min(paste_x, CANVAS - 4 - dw))
    baseline_local_scaled = (body_bottom - cy0) * (dh / ch)
    paste_y = int(round(BASELINE_Y - baseline_local_scaled))

    arr = np.asarray(scaled).copy()
    # Color-bleed semi-transparent fringe before placement so dark backgrounds see no white halo.
    arr[..., :3] = bleed_edge_colors(arr[..., :3], arr[..., 3], passes=2)
    # Clip if any detached sparkle reaches outside; log for QA.
    sx0, sy0 = max(0, -paste_x), max(0, -paste_y)
    dx0, dy0 = max(0, paste_x), max(0, paste_y)
    wcopy = min(dw - sx0, CANVAS - dx0)
    hcopy = min(dh - sy0, CANVAS - dy0)
    if wcopy > 0 and hcopy > 0:
        sub = arr[sy0:sy0 + hcopy, sx0:sx0 + wcopy]
        dst = canvas[dy0:dy0 + hcopy, dx0:dx0 + wcopy]
        sa = sub[..., 3:4].astype(np.float32) / 255.0
        da = dst[..., 3:4].astype(np.float32) / 255.0
        out_a = sa + da * (1 - sa)
        # both inputs at destination are empty initially; simple over keeps alpha/color exact
        dst[..., :3] = np.where(out_a > 0, (sub[..., :3] * sa + dst[..., :3] * da * (1 - sa)) / np.maximum(out_a, 1e-6), 0).astype(np.uint8)
        dst[..., 3] = np.clip(np.rint(out_a[..., 0] * 255), 0, 255).astype(np.uint8)
    # Transparent pixels get neutral light RGB to keep downstream resizes clean.
    canvas[canvas[..., 3] == 0, :3] = (246, 247, 247)
    info = {
        "row": row, "col": col, "bbox": (bx0, by0, bx1, by1), "body_bottom": body_bottom,
        "paste": (paste_x, paste_y), "paste_size": (dw, dh),
        "clipped": paste_x < 0 or paste_y < 0 or paste_x + dw > CANVAS or paste_y + dh > CANVAS,
    }
    return Image.fromarray(canvas, "RGBA"), info


def main() -> int:
    src = Path(sys.argv[1]) if len(sys.argv) > 1 else DEFAULT_SRC
    if not src.exists():
        print(f"source not found: {src}", file=sys.stderr)
        return 1
    sheet = Image.open(src).convert("RGBA")
    if sheet.size != (1344, 756):
        print(f"unexpected sheet size {sheet.size}, expected 1344x756")
        return 2
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    frames: list[list[Image.Image]] = []
    clipped = []
    for r in range(ROWS):
        row_imgs = []
        for c in range(COLS):
            img, info = process_frame(sheet, r, c)
            out_path = OUT_DIR / f"r{r}c{c}.png"
            img.save(out_path, optimize=True, compress_level=9)
            if info["clipped"]:
                clipped.append(info)
            row_imgs.append(img)
        frames.append(row_imgs)
    print(f"sliced {ROWS * COLS} frames -> {OUT_DIR}")
    print("clipped frames:", len(clipped), clipped[:3])

    # QA contact sheets on light and dark emerald grounds (not shipped in app bundle).
    PREVIEW_DIR.mkdir(parents=True, exist_ok=True)
    for label, bg in [("light", (246, 247, 247)), ("dark", (14, 92, 79))]:
        thumb = 128
        sheet_out = Image.new("RGB", (COLS * thumb, ROWS * thumb), bg)
        for r in range(ROWS):
            for c in range(COLS):
                im = frames[r][c].resize((thumb, thumb), Image.Resampling.LANCZOS)
                sheet_out.paste(im, (c * thumb, r * thumb), im)
        sheet_out.save(PREVIEW_DIR / f"contact-sheet-{label}.png", optimize=True)

    # Alignment QA: body bottom pixel row per frame (large connected components).
    baselines = []
    for r in range(ROWS):
        for c in range(COLS):
            a = np.asarray(frames[r][c])[..., 3]
            comps = connected_components(a > 24, diag=True)
            big = [comp for comp in comps if len(comp) >= 60 * SCALE * SCALE * 0.25] or comps
            baselines.append(max(y for comp in big for y, _ in comp))
    print("baseline rows min/max:", min(baselines), max(baselines), "(target", BASELINE_Y, ")")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

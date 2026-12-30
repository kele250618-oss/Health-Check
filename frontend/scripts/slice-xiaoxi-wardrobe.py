#!/usr/bin/env python3
"""Slice the 4-outfit x 16-action XiaoXi wardrobe sheet into normalized frames.

Original attachment: watermarked_img_17137207357479718810.png (4 rows x 16 cols, 1344x756 RGBA),
copied into the repository as frontend/src/assets/mascot/xiaoxi/source/xiaoxi-wardrobe-sheet.png.
Output:
  frontend/src/assets/mascot/xiaoxi/wardrobe/{sport,casual,study,rest}/f00..f15.webp
  frontend/src/assets/mascot/xiaoxi/wardrobe/{sport,casual,study,rest}/f00..f15.png (fallback)

Pipeline:
  1. Remove the baked neutral-gray floor-shadow ellipse from every cell (kept as a
     separate connected component of neutral bright pixels at the bottom of the cell).
  2. Peel the outer white sticker rim connected to the transparent exterior (max 8 px
     deep flood) while preserving enclosed white clothes / eyes / highlights.
  3. Remove low-alpha dust; keep 8-connected components >= 6 px and assign each whole
     component to its nearest grid cell so arms crossing the 84 px column seams are
     never sliced in half.
  4. Normalize every frame to the SAME foot/contact baseline (y=300 in a 320x320
     transparent canvas, 6.25% bottom and >=6% top safety margins) with one global
     scale factor, premultiplied LANCZOS resampling and edge color bleed so dark
     emerald surfaces show no white halo.
"""
from __future__ import annotations

from collections import deque
from pathlib import Path
import json
import sys
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]  # frontend/
DEFAULT_SRC = ROOT / "src/assets/mascot/xiaoxi/source/xiaoxi-wardrobe-sheet.png"
OUT_DIR = ROOT / "src/assets/mascot/xiaoxi/wardrobe"
PREVIEW_DIR = ROOT.parent / ".runtime/xiaoxi-wardrobe-preview"

ROWS = 4
COLS = 16
CELL_W = 84
CELL_H = 189
PAD = 16

CANVAS = 320
BASELINE_Y = 300  # 93.75%: shared foot/contact line, 20 px (6.25%) bottom safety margin
TOP_SAFETY = 20

ALPHA_TRIM = 8
ALPHA_BODY = 24
DUST_ALPHA = 28

OUTFITS = ["sport", "casual", "study", "rest"]
# Cells whose neutral-bright blobs belong to in-frame props/books/bedding, not floor shadow.
SKIP_SHADOW = {(2, 15), (3, 15)}


# --------------------------------------------------------------------------- helpers
def connected_components(mask: np.ndarray, diag: bool = True):
    """Label-free BFS list of pixel coordinate lists."""
    h, w = mask.shape
    seen = np.zeros((h, w), dtype=bool)
    comps: list[list[tuple[int, int]]] = []
    nbrs = ((-1, 0), (1, 0), (0, -1), (0, 1))
    if diag:
        nbrs = nbrs + ((-1, -1), (-1, 1), (1, -1), (1, 1))
    ys, xs = np.where(mask)
    for sy, sx in zip(ys.tolist(), xs.tolist()):
        if seen[sy, sx]:
            continue
        seen[sy, sx] = True
        q: deque[tuple[int, int]] = deque([(sy, sx)])
        pts: list[tuple[int, int]] = []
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


def dilate_once(mask: np.ndarray) -> np.ndarray:
    out = mask.copy()
    out[1:, :] |= mask[:-1, :]
    out[:-1, :] |= mask[1:, :]
    out[:, 1:] |= mask[:, :-1]
    out[:, :-1] |= mask[:, 1:]
    out[1:, 1:] |= mask[:-1, :-1]
    out[1:, :-1] |= mask[:-1, 1:]
    out[:-1, 1:] |= mask[1:, :-1]
    out[:-1, :-1] |= mask[1:, 1:]
    return out


def remove_floor_shadows(rgba: np.ndarray) -> tuple[np.ndarray, list[dict]]:
    """Clear the baked gray ellipse shadow under each character."""
    out = rgba.copy()
    rgb = out[..., :3].astype(np.int16)
    alpha = out[..., 3]
    chroma = rgb.max(axis=2) - rgb.min(axis=2)
    lum = rgb.mean(axis=2)
    neutral = (alpha >= DUST_ALPHA) & (chroma <= 20) & (lum >= 170)

    removed: list[dict] = []
    for r in range(ROWS):
        for c in range(COLS):
            if (r, c) in SKIP_SHADOW:
                continue
            x0 = max(0, c * CELL_W - 8)
            x1 = min(out.shape[1], (c + 1) * CELL_W + 8)
            y0 = r * CELL_H
            y1 = (r + 1) * CELL_H
            cell_mask = neutral[y0:y1, x0:x1]
            comps = connected_components(cell_mask, diag=True)
            for pts in comps:
                if len(pts) < 120:
                    continue
                ys = [p[0] for p in pts]
                xs = [p[1] for p in pts]
                bx0, bx1 = min(xs) + x0, max(xs) + x0
                by0, by1 = min(ys) + y0, max(ys) + y0
                bw = bx1 - bx0 + 1
                bh = by1 - by0 + 1
                cx = (bx0 + bx1) / 2.0
                # The floor shadow is a wide, flat ellipse in the bottom band of its own cell.
                if bw < 30 or bh > 16 or (bw / bh) < 2.2:
                    continue
                if by1 < 150 or not ((c * CELL_W) <= cx <= ((c + 1) * CELL_W)):
                    continue
                comp_pixels = [(y + y0, x + x0) for y, x in pts]
                for yy, xx in comp_pixels:
                    out[yy, xx, 3] = 0
                # Clear neutral low-alpha fringe pixels directly hugging the removed ellipse.
                hug = set()
                for yy, xx in comp_pixels:
                    for dy in (-1, 0, 1):
                        for dx in (-1, 0, 1):
                            ny, nx = yy + dy, xx + dx
                            if 0 <= ny < out.shape[0] and 0 <= nx < out.shape[1]:
                                hug.add((ny, nx))
                for ny, nx in hug:
                    if out[ny, nx, 3] > 0 and out[ny, nx, 3] < 120 and neutral[ny, nx]:
                        out[ny, nx, 3] = 0
                removed.append(
                    {"cell": [r, c], "bbox": [int(bx0), int(by0), int(bx1), int(by1)], "area": len(pts)}
                )
    return out, removed


def peel_white_sticker_rim(rgba: np.ndarray, max_depth: int = 8) -> tuple[np.ndarray, int]:
    """Flood-peel the outer white sticker outline connected to the transparent exterior."""
    out = rgba.copy()
    rgb = out[..., :3].astype(np.int16)
    alpha = out[..., 3]
    h, w = alpha.shape
    chroma = rgb.max(axis=2) - rgb.min(axis=2)
    lum = rgb.mean(axis=2)
    exterior = alpha < DUST_ALPHA
    # Seed white pixels sitting on the outer border (within 1 px of transparency so the
    # anti-aliased dark matte line does not block the flood).
    white = (alpha >= DUST_ALPHA) & (lum >= 200) & (chroma <= 28)
    near_exterior = dilate_once(exterior)
    seed = white & near_exterior
    depth = np.full((h, w), -1, dtype=np.int16)
    q: deque[tuple[int, int]] = deque()
    for y, x in zip(*np.where(seed)):
        depth[y, x] = 0
        q.append((int(y), int(x)))
    while q:
        y, x = q.popleft()
        d = int(depth[y, x])
        if d >= max_depth:
            continue
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                if dy == 0 and dx == 0:
                    continue
                yy, xx = y + dy, x + dx
                if 0 <= yy < h and 0 <= xx < w and white[yy, xx] and depth[yy, xx] < 0:
                    depth[yy, xx] = d + 1
                    q.append((yy, xx))
    kill = depth >= 0
    out[kill, 3] = 0
    # Also remove low-alpha neutral fringe right outside the peeled outline.
    kill_dil = dilate_once(kill)
    fringe = kill_dil & (alpha > 0) & (alpha < 150) & (chroma <= 30) & (lum >= 150)
    out[fringe, 3] = 0
    return out, int(kill.sum())


def clean_dust_and_assign_cells(rgba: np.ndarray):
    """Keep solid components, assign each whole component to its nearest cell, build padded cells."""
    h, w = rgba.shape[:2]
    alpha = rgba[..., 3]
    solid = alpha >= DUST_ALPHA
    comps = connected_components(solid, diag=True)
    keep = np.zeros((h, w), dtype=bool)
    for pts in comps:
        if len(pts) < 6:
            continue
        for y, x in pts:
            keep[y, x] = True
    # Retain 1 px soft anti-alias fringe around kept solid components only (kills background dust).
    allowed = keep | (dilate_once(keep) & (alpha >= ALPHA_TRIM))
    cleaned = rgba.copy()
    cleaned[~allowed, 3] = 0
    cleaned[cleaned[..., 3] < ALPHA_TRIM, 3] = 0

    # Assign every 8-connected component (using pixels with alpha >= ALPHA_TRIM) to nearest cell center.
    labels_mask = cleaned[..., 3] >= ALPHA_TRIM
    label_comps = connected_components(labels_mask, diag=True)
    cells: list[list[np.ndarray]] = [[np.zeros((CELL_H + 2 * PAD, CELL_W + 2 * PAD, 4), dtype=np.uint8) for _ in range(COLS)] for _ in range(ROWS)]
    for pts in label_comps:
        ys = [p[0] for p in pts]
        xs = [p[1] for p in pts]
        cy = (min(ys) + max(ys)) / 2.0
        cx = (min(xs) + max(xs)) / 2.0
        row = int(min(ROWS - 1, max(0, round(cy / CELL_H - 0.5))))
        col = int(min(COLS - 1, max(0, round(cx / CELL_W - 0.5))))
        for y, x in pts:
            ly = y - row * CELL_H + PAD
            lx = x - col * CELL_W + PAD
            if 0 <= ly < cells[row][col].shape[0] and 0 <= lx < cells[row][col].shape[1]:
                cells[row][col][ly, lx] = cleaned[y, x]
    return cells


def bleed_edge_colors(rgb: np.ndarray, alpha: np.ndarray, passes: int = 2) -> np.ndarray:
    """Replace semi-transparent fringe RGB with nearest inner opaque color (no white halo)."""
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
        for y, x in zip(ys.tolist(), xs.tolist()):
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


def measure_cell(cell: np.ndarray) -> dict:
    alpha = cell[..., 3]
    ys, xs = np.where(alpha >= ALPHA_TRIM)
    if len(xs) == 0:
        return {"bbox": (0, 0, 1, 1), "body_bottom": CELL_H // 2, "cx": CELL_W / 2}
    x0, x1 = int(xs.min()), int(xs.max())
    y0, y1 = int(ys.min()), int(ys.max())
    comps = connected_components(alpha >= ALPHA_BODY, diag=True)
    big = [c for c in comps if len(c) >= 40] or comps
    if big:
        body_bottom = max(y for comp in big for y, _ in comp)
    else:
        body_bottom = y1
    # Horizontal registration anchor: bbox center of substantial art relative to cell center.
    big_xs = [x for comp in big for _, x in comp] or xs.tolist()
    cx = (min(big_xs) + max(big_xs)) / 2.0
    return {"bbox": (x0, y0, x1, y1), "body_bottom": body_bottom, "cx": cx}


def main() -> int:
    src = Path(sys.argv[1]) if len(sys.argv) > 1 else DEFAULT_SRC
    if not src.exists():
        print(f"source not found: {src}", file=sys.stderr)
        return 1
    sheet = Image.open(src).convert("RGBA")
    if sheet.size != (1344, 756):
        print(f"unexpected sheet size {sheet.size}, expected 1344x756", file=sys.stderr)
        return 2
    rgba = np.asarray(sheet).copy()

    rgba, shadows = remove_floor_shadows(rgba)
    rgba, peeled_px = peel_white_sticker_rim(rgba)
    cells = clean_dust_and_assign_cells(rgba)

    stats = [[measure_cell(cells[r][c]) for c in range(COLS)] for r in range(ROWS)]
    max_h = max(s["body_bottom"] - s["bbox"][1] + 1 for row in stats for s in row)
    max_top_extent = max(s["body_bottom"] - s["bbox"][1] for row in stats for s in row)
    scale = (BASELINE_Y - TOP_SAFETY) / float(max_top_extent or 1)
    print(f"global scale: {scale:.4f} (max body height {max_h}px, top safety {TOP_SAFETY}px, baseline {BASELINE_Y}px)")

    # Pre-pass: scale & place all cells.
    rendered: list[list[Image.Image]] = [[None] * COLS for _ in range(ROWS)]  # type: ignore
    report: list[dict] = []
    for r in range(ROWS):
        for c in range(COLS):
            cell = cells[r][c]
            info = stats[r][c]
            bx0, by0, bx1, by1 = info["bbox"]
            alpha = cell[..., 3]
            # Crop to visible content with a 2px transparent halo inside the padded cell.
            cx0 = max(0, bx0 - 2)
            cy0 = max(0, by0 - 2)
            cx1 = min(cell.shape[1], bx1 + 3)
            cy1 = min(cell.shape[0], by1 + 3)
            content = Image.fromarray(cell[cy0:cy1, cx0:cx1], "RGBA")
            cw, ch = content.size
            dw, dh = max(1, round(cw * scale)), max(1, round(ch * scale))
            scaled = resize_premultiplied(content, (dw, dh))
            arr = np.asarray(scaled).copy()
            arr[..., :3] = bleed_edge_colors(arr[..., :3], arr[..., 3], passes=2)

            canvas = np.zeros((CANVAS, CANVAS, 4), dtype=np.uint8)
            # Cell center in local coordinates is PAD + CELL_W/2; anchor horizontal registration
            # to the cell center (not per-frame bbox) so walk cycles do not sway side-to-side.
            cell_center_x = PAD + (CELL_W - 1) / 2.0
            target_cx = CANVAS / 2.0 + (info["cx"] - cell_center_x) * scale
            paste_x = int(round(target_cx - dw / 2.0))
            max_left = int(round(CANVAS * 0.06))
            paste_x = max(max_left, min(paste_x, CANVAS - max_left - dw))
            baseline_local = (info["body_bottom"] - cy0) * (dh / ch)
            paste_y = int(round(BASELINE_Y - baseline_local))

            sx0, sy0 = max(0, -paste_x), max(0, -paste_y)
            dx0, dy0 = max(0, paste_x), max(0, paste_y)
            wcopy = min(dw - sx0, CANVAS - dx0)
            hcopy = min(dh - sy0, CANVAS - dy0)
            clipped = paste_x < 0 or paste_y < 0 or paste_x + dw > CANVAS or paste_y + dh > CANVAS
            if wcopy > 0 and hcopy > 0:
                sub = arr[sy0:sy0 + hcopy, sx0:sx0 + wcopy]
                dst = canvas[dy0:dy0 + hcopy, dx0:dx0 + wcopy]
                sa = sub[..., 3:4].astype(np.float32) / 255.0
                da = dst[..., 3:4].astype(np.float32) / 255.0
                out_a = sa + da * (1 - sa)
                dst[..., :3] = np.where(
                    out_a > 0,
                    (sub[..., :3] * sa + dst[..., :3] * da * (1 - sa)) / np.maximum(out_a, 1e-6),
                    0,
                ).astype(np.uint8)
                dst[..., 3] = np.clip(np.rint(out_a[..., 0] * 255), 0, 255).astype(np.uint8)
            # Neutral light RGB on fully transparent pixels (keeps downstream resampling clean).
            canvas[canvas[..., 3] == 0, :3] = (246, 247, 247)
            img = Image.fromarray(canvas, "RGBA")
            rendered[r][c] = img

            outfit = OUTFITS[r]
            out_dir = OUT_DIR / outfit
            out_dir.mkdir(parents=True, exist_ok=True)
            img.save(out_dir / f"f{c:02d}.webp", "WEBP", quality=92, method=6)
            img.save(out_dir / f"f{c:02d}.png", optimize=True, compress_level=9)
            report.append(
                {
                    "outfit": outfit,
                    "col": c,
                    "file": f"{outfit}/f{c:02d}",
                    "src_bbox": [int(bx0), int(by0), int(bx1), int(by1)],
                    "body_bottom": int(info["body_bottom"]),
                    "paste": [int(paste_x), int(paste_y)],
                    "scaled_size": [int(dw), int(dh)],
                    "clipped": bool(clipped),
                }
            )

    # QA contact sheets on light and dark emerald grounds (runtime preview, never bundled).
    PREVIEW_DIR.mkdir(parents=True, exist_ok=True)
    for label, bg in [("light", (246, 247, 247)), ("dark", (14, 92, 79))]:
        thumb = 128
        out = Image.new("RGB", (COLS * thumb, ROWS * thumb), bg)
        for r in range(ROWS):
            for c in range(COLS):
                im = rendered[r][c].resize((thumb, thumb), Image.Resampling.LANCZOS)
                out.paste(im, (c * thumb, r * thumb), im)
        out.save(PREVIEW_DIR / f"contact-sheet-{label}.png", optimize=True)

    # Zoomed dark-ground strip for outfit row 0 (4 cells) to verify outline cleanliness.
    zoom = Image.new("RGB", (4 * 320, 320), (14, 92, 79))
    for c in range(4):
        zoom.paste(rendered[0][c], (c * 320, 0), rendered[0][c])
    zoom.save(PREVIEW_DIR / "zoom-row0-c0to3-dark.png", optimize=True)

    baselines = []
    for r in range(ROWS):
        for c in range(COLS):
            a = np.asarray(rendered[r][c])[..., 3]
            ys, xs = np.where(a >= ALPHA_BODY)
            baselines.append(int(ys.max()) if len(ys) else -1)

    report_payload = {
        "source": str(src),
        "size": list(sheet.size),
        "scale": scale,
        "canvas": CANVAS,
        "baseline_y": BASELINE_Y,
        "peeled_white_pixels": peeled_px,
        "shadows_removed": shadows,
        "baseline_min": min(baselines),
        "baseline_max": max(baselines),
        "clipped": [item for item in report if item["clipped"]],
        "frames": report,
    }
    (PREVIEW_DIR / "report.json").write_text(json.dumps(report_payload, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"sliced {ROWS * COLS} frames -> {OUT_DIR}")
    print(f"shadows removed: {len(shadows)}; peeled white pixels: {peeled_px}")
    print(f"baseline px min/max: {min(baselines)}/{max(baselines)} (target {BASELINE_Y})")
    print("clipped frames:", len(report_payload["clipped"]))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
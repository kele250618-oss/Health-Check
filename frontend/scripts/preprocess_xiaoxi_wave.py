#!/usr/bin/env python3
"""Slice, cut out, align and outfit-recolor XiaoXi's 8-frame wave sheet.

Source: frontend/src/assets/mascot/xiaoxi/source/xiaoxi-wave-sheet.png
        (1152×864, 4 cols × 2 rows cards; each card 260×380, labels 01–08,
        inner guide line and white card background must be removed)

Outputs per outfit pack (sport/training/review/rest):
- frontend/public/pet/wave/{pack}/f00..f07.{webp,png}   320×320 DOM fallback frames
- frontend/public/pet/wave/{pack}/wave-strip.{webp,png}  1600×200 (8×1, 200×200 cells)
- docs/evidence/xiaoxi-wave-20261230/ QA contact sheets + manifest

Framing convention matches existing XiaoXi wardrobe frames:
- 320×320 transparent canvas, feet contact line y=300, body center x=160;
- one global scale across all 8 frames (no size pulsing between poses);
- outfit compatibility: the source sheet is drawn in sport palette; accent hues
  (teal/green -> brown/blue/purple) and amber irises are remapped to the hue
  palette of each existing outfit while lineart, white hoodie, skin and hair
  shape are preserved.
"""
from __future__ import annotations

from collections import deque
from pathlib import Path
import json

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
FRONTEND = ROOT / "frontend"
SOURCE = FRONTEND / "src/assets/mascot/xiaoxi/source/xiaoxi-wave-sheet.png"
OUT_PUBLIC = FRONTEND / "public/pet/wave"
EVIDENCE = ROOT / "docs/evidence/xiaoxi-wave-20261230"

COLS = 4
ROWS = 2
FRAME_COUNT = 8
CANVAS = 320
CELL = 200
BASELINE_Y = 300
CENTER_X = 160.0
TARGET_HEIGHT = 262.0

# Card borders detected in the 1152×864 source sheet (inclusive card edges).
CARD_COL_X = [(26, 285), (306, 565), (586, 845), (866, 1124)]
CARD_ROW_Y = [(27, 406), (448, 827)]

# Canonical project outfit -> public pack folder + target accent hue (+ eye hue).
OUTFITS = [
    ("sport", "sport", 180.0),
    ("casual", "training", 42.0),
    ("study", "review", 222.0),
    ("rest", "rest", 270.0),
]

NEIGHBORS4 = ((-1, 0), (1, 0), (0, -1), (0, 1))


def flood_outer_white(rgb: np.ndarray) -> np.ndarray:
    """Return mask of near-white pixels connected to the cell boundary."""
    h, w = rgb.shape[:2]
    near_white = rgb.min(axis=2) >= 238
    visited = np.zeros((h, w), dtype=bool)
    queue: deque[tuple[int, int]] = deque()
    for x in range(w):
        for y in (0, h - 1):
            if near_white[y, x] and not visited[y, x]:
                visited[y, x] = True
                queue.append((y, x))
    for y in range(h):
        for x in (0, w - 1):
            if near_white[y, x] and not visited[y, x]:
                visited[y, x] = True
                queue.append((y, x))
    halo = np.zeros((h, w), dtype=bool)
    while queue:
        y, x = queue.popleft()
        halo[y, x] = True
        for dy, dx in NEIGHBORS4:
            yy, xx = y + dy, x + dx
            if 0 <= yy < h and 0 <= xx < w and not visited[yy, xx] and near_white[yy, xx]:
                visited[yy, xx] = True
                queue.append((yy, xx))
    return halo


def remove_ground_line(rgb: np.ndarray) -> None:
    """Whiten the thin light-gray guide line crossing each card behind the feet."""
    h, w = rgb.shape[:2]
    for y in range(h):
        row = rgb[y]
        mx = row.max(axis=1)
        mn = row.min(axis=1)
        gray = (mx - mn <= 14) & (mn >= 130) & (mx <= 235)
        if int(gray.sum()) > w * 0.55:
            row[gray] = 255


def drop_small_islands(rgba: np.ndarray, min_area: int = 10) -> None:
    """Remove isolated card/guide-line specks while keeping wave motion strokes."""
    mask = rgba[..., 3] > 30
    seen = np.zeros_like(mask)
    h, w = mask.shape
    for sy, sx in zip(*np.where(mask)):
        if seen[sy, sx]:
            continue
        seen[sy, sx] = True
        queue: deque[tuple[int, int]] = deque([(sy, sx)])
        pts: list[tuple[int, int]] = []
        while queue:
            y, x = queue.popleft()
            pts.append((y, x))
            for dy in (-1, 0, 1):
                for dx in (-1, 0, 1):
                    if dy == 0 and dx == 0:
                        continue
                    yy, xx = y + dy, x + dx
                    if 0 <= yy < h and 0 <= xx < w and mask[yy, xx] and not seen[yy, xx]:
                        seen[yy, xx] = True
                        queue.append((yy, xx))
        if len(pts) < min_area:
            for py, px in pts:
                rgba[py, px, 3] = 0


def clean_cell(cell: Image.Image) -> np.ndarray:
    rgb = np.array(cell.convert("RGB"), dtype=np.int16)
    remove_ground_line(rgb)
    halo = flood_outer_white(rgb)
    rgba = np.dstack([rgb.astype(np.uint8), np.where(halo, 0, 255).astype(np.uint8)])
    drop_small_islands(rgba)
    return rgba


def rgb_to_hsv(rgb: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Vectorized RGB(0..1) -> HSV(hue 0..360, sat 0..1, val 0..1)."""
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    mx = np.max(rgb, axis=-1)
    mn = np.min(rgb, axis=-1)
    delta = mx - mn
    hue = np.zeros_like(mx)
    safe = delta > 1e-9
    mask_r = safe & (mx == r)
    mask_g = safe & (mx == g) & ~mask_r
    mask_b = safe & (mx == b) & ~mask_r & ~mask_g
    hue[mask_r] = (((g[mask_r] - b[mask_r]) / delta[mask_r]) % 6.0) * 60.0
    hue[mask_g] = (((b[mask_g] - r[mask_g]) / delta[mask_g]) + 2.0) * 60.0
    hue[mask_b] = (((r[mask_b] - g[mask_b]) / delta[mask_b]) + 4.0) * 60.0
    sat = np.where(mx > 1e-9, delta / np.maximum(mx, 1e-9), 0.0)
    return hue, sat, mx


def hsv_to_rgb(hue: np.ndarray, sat: np.ndarray, val: np.ndarray) -> np.ndarray:
    h = (hue % 360.0) / 60.0
    c = val * sat
    x = c * (1.0 - np.abs((h % 2.0) - 1.0))
    m = val - c
    r = np.zeros_like(h)
    g = np.zeros_like(h)
    b = np.zeros_like(h)
    sectors = np.floor(h).astype(int) % 6
    zeros = np.zeros_like(h)
    masks = [
        (sectors == 0, c, x, zeros),
        (sectors == 1, x, c, zeros),
        (sectors == 2, zeros, c, x),
        (sectors == 3, zeros, x, c),
        (sectors == 4, x, zeros, c),
        (sectors == 5, c, zeros, x),
    ]
    for mask, rr, gg, bb in masks:
        r[mask], g[mask], b[mask] = rr[mask], gg[mask], bb[mask]
    return np.stack([r + m, g + m, b + m], axis=-1)


def eye_masks(rgba: np.ndarray) -> np.ndarray:
    """Mask amber iris blobs (and 1px fringe) on the face band, skipping closed-eye frames."""
    rgb = rgba[..., :3].astype(np.float32) / 255.0
    alpha = rgba[..., 3] > 30
    hue, sat, val = rgb_to_hsv(rgb)
    h, w = alpha.shape
    ys = np.arange(h)[:, None]
    cand = alpha & (ys >= 82) & (ys <= 128) & (hue > 5.0) & (hue < 68.0) & (sat > 0.35) & (val < 0.92)
    seen = np.zeros_like(cand)
    keep = np.zeros_like(cand)
    for sy, sx in zip(*np.where(cand)):
        if seen[sy, sx]:
            continue
        seen[sy, sx] = True
        queue = deque([(sy, sx)])
        pts: list[tuple[int, int]] = []
        while queue:
            y, x = queue.popleft()
            pts.append((y, x))
            for dy in (-1, 0, 1):
                for dx in (-1, 0, 1):
                    if dy == 0 and dx == 0:
                        continue
                    yy, xx = y + dy, x + dx
                    if 0 <= yy < h and 0 <= xx < w and cand[yy, xx] and not seen[yy, xx]:
                        seen[yy, xx] = True
                        queue.append((yy, xx))
        if len(pts) >= 20:
            for py, px in pts:
                keep[py, px] = True
    # Include adjacent antialiased iris fringe / pupil edge within the eye band.
    if not keep.any():
        return keep
    expanded = keep.copy()
    for dy in (-2, -1, 0, 1, 2):
        for dx in (-2, -1, 0, 1, 2):
            yy = np.clip(np.arange(h)[:, None] + dy, 0, h - 1)
            xx = np.clip(np.arange(w)[None, :] + dx, 0, w - 1)
            expanded |= keep[yy, xx]
    return expanded & cand | (expanded & (hue > 0.0) & (hue < 72.0) & (sat > 0.18) & (val < 0.95))


def recolor_outfit(rgba: np.ndarray, target_hue: float) -> Image.Image:
    """Shift teal/green outfit accents and amber irises to the target outfit hue."""
    rgb = rgba[..., :3].astype(np.float32) / 255.0
    alpha = rgba[..., 3]
    hue, sat, val = rgb_to_hsv(rgb)
    out_hue = hue.copy()
    out_sat = sat.copy()
    out_val = val.copy()

    # Teal/green garment, headband, leaf clip, hair tips and shoe accents.
    accent = (alpha > 0) & (hue >= 92.0) & (hue <= 206.0) & (sat > 0.055)
    out_hue[accent] = (target_hue + (hue[accent] - 180.0) * 0.36) % 360.0
    out_sat[accent] = np.minimum(1.0, sat[accent] * 1.08)
    out_val[accent] = np.minimum(1.0, val[accent] * 1.015)

    # Irises: the supplied sheet uses amber eyes; remap per outfit for a consistent palette.
    eyes = eye_masks(rgba)
    if eyes.any():
        out_hue[eyes] = target_hue
        out_sat[eyes] = np.clip(sat[eyes] * 1.06, 0.0, 1.0)
        out_val[eyes] = np.clip(val[eyes] * 0.94, 0.0, 1.0)

    new_rgb = np.clip(hsv_to_rgb(out_hue, out_sat, out_val), 0.0, 1.0)
    out = np.dstack([
        np.round(new_rgb * 255.0).astype(np.uint8),
        np.clip(alpha, 0, 255).astype(np.uint8),
    ])
    return Image.fromarray(out, "RGBA")


def place_on_canvas(frame: Image.Image, anchor_x: float, foot_y: float, scale: float) -> Image.Image:
    """Scale a cleaned cell with one global factor and center feet/baseline consistently."""
    sw = max(1, int(round(frame.width * scale)))
    sh = max(1, int(round(frame.height * scale)))
    scaled = frame.resize((sw, sh), Image.LANCZOS)
    dx = int(round(CENTER_X - anchor_x * scale))
    dy = int(round(BASELINE_Y - foot_y * scale))
    canvas = Image.new("RGBA", (CANVAS, CANVAS), (0, 0, 0, 0))
    canvas.alpha_composite(scaled, (dx, dy))
    return canvas


def save_pair(image: Image.Image, base: Path) -> None:
    base.parent.mkdir(parents=True, exist_ok=True)
    image.save(base.with_suffix(".png"), format="PNG", optimize=True, compress_level=9)
    image.save(base.with_suffix(".webp"), format="WEBP", quality=92, method=6)


def build_strip(frames: list[Image.Image]) -> Image.Image:
    strip = Image.new("RGBA", (CELL * FRAME_COUNT, CELL), (0, 0, 0, 0))
    for i, frame in enumerate(frames):
        cell = frame.resize((CELL, CELL), Image.LANCZOS)
        strip.alpha_composite(cell, (i * CELL, 0))
    return strip


def make_preview(rows: list[tuple[str, list[Image.Image]]], background: tuple[int, int, int]) -> Image.Image:
    tile = 176
    sheet = Image.new("RGBA", (tile * FRAME_COUNT, tile * len(rows)), (*background, 255))
    for r, (_outfit, frames) in enumerate(rows):
        for c, frame in enumerate(frames):
            img = frame.resize((tile, tile), Image.LANCZOS)
            sheet.alpha_composite(img, (c * tile, r * tile))
    return sheet.convert("RGB")


def main() -> None:
    if not SOURCE.exists():
        raise FileNotFoundError(SOURCE)
    OUT_PUBLIC.mkdir(parents=True, exist_ok=True)
    EVIDENCE.mkdir(parents=True, exist_ok=True)
    sheet = Image.open(SOURCE).convert("RGB")

    cells: list[Image.Image] = []
    for row in range(ROWS):
        for col in range(COLS):
            x0, x1 = CARD_COL_X[col]
            y0, y1 = CARD_ROW_Y[row]
            cells.append(Image.fromarray(clean_cell(sheet.crop((x0 + 3, y0 + 3, x1 - 2, y1 - 2))), "RGBA"))

    # One global scale + fixed foot anchor (source foot centroid x≈123.5 consistently).
    tops = []
    bottoms = []
    for cell in cells:
        alpha = np.array(cell)[..., 3] > 128
        ys, _ = np.where(alpha)
        tops.append(int(ys.min()))
        bottoms.append(int(ys.max()))
    max_height = max(b - t + 1 for t, b in zip(tops, bottoms))
    scale = TARGET_HEIGHT / max_height
    anchor_x = 123.5
    foot_y = 362.5

    preview_rows: list[tuple[str, list[Image.Image]]] = []
    manifest = {
        "source": str(SOURCE.relative_to(ROOT)).replace("\\", "/"),
        "canvas": CANVAS,
        "cell": CELL,
        "baselineY": BASELINE_Y,
        "centerX": CENTER_X,
        "frameCount": FRAME_COUNT,
        "scale": round(scale, 4),
        "outfits": [],
    }

    for outfit, pack, target_hue in OUTFITS:
        frames: list[Image.Image] = []
        for idx, cell in enumerate(cells):
            tinted = recolor_outfit(np.array(cell), target_hue)
            placed = place_on_canvas(tinted, anchor_x, foot_y, scale)
            frames.append(placed)
            save_pair(placed, OUT_PUBLIC / pack / f"f{idx:02d}")
        strip = build_strip(frames)
        save_pair(strip, OUT_PUBLIC / pack / "wave-strip")
        preview_rows.append((outfit, frames))
        manifest["outfits"].append({
            "outfit": outfit,
            "pack": pack,
            "accentHue": target_hue,
            "frames": FRAME_COUNT,
        })
        print(f"{outfit:6s} -> {pack:8s} frames={FRAME_COUNT} strip={strip.size}")

    make_preview(preview_rows, (246, 248, 247)).save(EVIDENCE / "wave-outfits-light.png", format="PNG", optimize=True)
    make_preview(preview_rows, (12, 54, 46)).save(EVIDENCE / "wave-outfits-dark.png", format="PNG", optimize=True)
    (EVIDENCE / "wave-manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"scale={scale:.4f} anchor_x={anchor_x} foot_y={foot_y} source_height={max_height} target_height={TARGET_HEIGHT}")


if __name__ == "__main__":
    # 旧成女比例招手源图已废弃：统一改由 Q 版 32 姿态图集的 greet 帧重建。
    from preprocess_xiaoxi_wave_q import main as build_q_wave

    build_q_wave()

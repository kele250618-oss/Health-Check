#!/usr/bin/env python3
"""Slice & normalize the 4×6 (24-frame) XiaoXi sprite sheet into grounded PNG frames.

Source: frontend/src/assets/mascot/xiaoxi/source/xiaoxi-frames24-source.webp
        (1152×864, 4 rows × 6 columns, cell 192×216, transparent RGBA + soft ground shadow)

Outputs:
- frontend/src/assets/mascot/xiaoxi/frames/<id>.png     24 × 320×320 transparent PNGs
- frontend/public/static/assistant/pet/xiaoxi-frames24-sheet.png   6×4 atlas (1920×1280)
- docs/evidence/xiaoxi-pet-24frames-20261230/contact-sheet-dark.png  QA contact sheet

Processing per frame:
1. Remove outer white halo: only near-white pixels connected to the transparent
   cell boundary are cleared (inner eye/shirt highlights are enclosed, so kept).
2. Decontaminate translucent edge pixels and add a faint dark-emerald soft edge
   glow behind the character so it never looks like a harsh sticker on dark cards.
3. Keep one global scale across all 24 frames, align the head / upper-torso
   horizontal centroid to x=160 and the opaque foot baseline to y=306 in a
   unified 320×320 canvas → switching frames never causes vertical teleporting
   or left/right jitter.
"""
from __future__ import annotations

from collections import deque
from pathlib import Path
import json

import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parents[2]
FRONTEND = ROOT / "frontend"
SOURCE = FRONTEND / "src/assets/mascot/xiaoxi/source/xiaoxi-frames24-source.webp"
FRAMES_DIR = FRONTEND / "src/assets/mascot/xiaoxi/frames"
SHEET_OUT = FRONTEND / "public/static/assistant/pet/xiaoxi-frames24-sheet.png"
QA_OUT = ROOT / "docs/evidence/xiaoxi-pet-24frames-20261230/contact-sheet-dark.png"
MANIFEST_OUT = ROOT / "docs/evidence/xiaoxi-pet-24frames-20261230/frame-manifest.json"

COLS, ROWS = 6, 4
CANVAS = 320
BASELINE_Y = 306
CENTER_X = 160.0

# Row-major mapping from the 4×6 sheet (row, col) → semantic frame id.
FRAME_IDS = [
    "idle", "walk_a", "walk_b", "walk_c", "run_a", "run_b",
    "happy", "angry", "sad_kneel", "surprised", "doubt", "point_cheer",
    "greet", "note_taking", "report_board", "inspect_lens", "alert_card", "read_book",
    "hydrate", "celebrate", "exhausted", "fall_air", "dizzy", "sleep",
]

NEIGHBORS = ((-1, 0), (1, 0), (0, -1), (0, 1))


def flood_outer_white(rgba: np.ndarray) -> np.ndarray:
    """Return boolean mask of outer near-white halo pixels connected to cell border."""
    h, w = rgba.shape[:2]
    rgb = rgba[..., :3].astype(np.int16)
    alpha = rgba[..., 3]
    near_white = (rgb.min(axis=2) >= 238) & (alpha > 0)
    visited = np.zeros((h, w), dtype=bool)
    q: deque[tuple[int, int]] = deque()
    for x in range(w):
        for y in (0, h - 1):
            if (near_white[y, x] or alpha[y, x] < 8) and not visited[y, x]:
                visited[y, x] = True
                q.append((y, x))
    for y in range(h):
        for x in (0, w - 1):
            if (near_white[y, x] or alpha[y, x] < 8) and not visited[y, x]:
                visited[y, x] = True
                q.append((y, x))
    halo = np.zeros((h, w), dtype=bool)
    while q:
        y, x = q.popleft()
        if near_white[y, x]:
            halo[y, x] = True
        for dy, dx in NEIGHBORS:
            yy, xx = y + dy, x + dx
            if not (0 <= yy < h and 0 <= xx < w) or visited[yy, xx]:
                continue
            # Expand through transparent background or near-white halo (not through dark outline).
            if alpha[yy, xx] < 8 or near_white[yy, xx]:
                visited[yy, xx] = True
                q.append((yy, xx))
    return halo


def clean_frame(cell: Image.Image) -> Image.Image:
    rgba = np.array(cell.convert("RGBA"), dtype=np.uint8)
    halo = flood_outer_white(rgba)
    rgba[halo, 3] = 0

    # Gentle edge decontamination: semi-transparent boundary pixels whose colour is
    # still bright/white get their white matte pulled toward neighbouring solid colour.
    alpha = rgba[..., 3].astype(np.float32)
    rgb = rgba[..., :3].astype(np.float32)
    boundary = (alpha > 0) & (alpha < 245)
    y, x = np.where(boundary)
    for yy, xx in zip(y, x):
        y0, y1 = max(0, yy - 2), min(rgba.shape[0], yy + 3)
        x0, x1 = max(0, xx - 2), min(rgba.shape[1], xx + 3)
        patch_a = alpha[y0:y1, x0:x1]
        solid = patch_a > 245
        if not solid.any():
            continue
        solid_rgb = rgb[y0:y1, x0:x1][solid]
        a = alpha[yy, xx] / 255.0
        # Only touch pixels that are noticeably brighter than the nearby solid outline/body.
        if rgb[yy, xx].min() > 225 and solid_rgb.mean() < rgb[yy, xx].mean() - 12:
            rgb[yy, xx] = rgb[yy, xx] * a + solid_rgb.mean(axis=0) * (1.0 - a)
    rgba[..., :3] = np.clip(rgb, 0, 255).astype(np.uint8)
    return Image.fromarray(rgba, "RGBA")


def largest_component_anchor(rgba: np.ndarray) -> tuple[float, tuple[int, int, int, int], int]:
    """Alpha-weighted head/upper-torso centroid x + opaque bbox of largest component."""
    alpha = rgba[..., 3]
    opaque = alpha > 128
    ys, xs = np.where(opaque)
    if len(ys) == 0:
        raise ValueError("empty frame")
    bbox = (int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1)
    mask = alpha > 32
    h, w = mask.shape
    seen = np.zeros((h, w), dtype=bool)
    comps: list[list[tuple[int, int]]] = []
    for sy, sx in zip(*np.where(mask)):
        if seen[sy, sx]:
            continue
        seen[sy, sx] = True
        q = deque([(sy, sx)])
        pts: list[tuple[int, int]] = []
        while q:
            cy, cx = q.popleft()
            pts.append((cy, cx))
            for dy in (-1, 0, 1):
                for dx in (-1, 0, 1):
                    if dy == 0 and dx == 0:
                        continue
                    yy, xx = cy + dy, cx + dx
                    if 0 <= yy < h and 0 <= xx < w and mask[yy, xx] and not seen[yy, xx]:
                        seen[yy, xx] = True
                        q.append((yy, xx))
        comps.append(pts)
    body = max(comps, key=len)
    by = [p[0] for p in body]
    y0, y1 = min(by), max(by)
    height = y1 - y0 + 1
    region_bottom = y0 + max(8, int(round(height * 0.42)))
    body_set = np.zeros((h, w), dtype=bool)
    for py, px in body:
        body_set[py, px] = True
    region = body_set.copy()
    region[:y0, :] = False
    region[region_bottom:, :] = False
    ry, rx = np.where(region & mask)
    weights = alpha[ry, rx].astype(np.float64)
    cx = float((rx * weights).sum() / max(weights.sum(), 1.0))
    baseline_bottom = int(ys.max()) + 1
    return cx, bbox, baseline_bottom


def main() -> None:
    if not SOURCE.exists():
        raise FileNotFoundError(SOURCE)
    FRAMES_DIR.mkdir(parents=True, exist_ok=True)
    QA_OUT.parent.mkdir(parents=True, exist_ok=True)
    SHEET_OUT.parent.mkdir(parents=True, exist_ok=True)

    sheet = Image.open(SOURCE).convert("RGBA")
    width, height = sheet.size
    cw, ch = width // COLS, height // ROWS
    if (width, height) != (COLS * cw, ROWS * ch):
        raise ValueError(f"unexpected sheet size {sheet.size}")

    cleaned: dict[str, Image.Image] = {}
    anchors: dict[str, dict] = {}
    for idx, fid in enumerate(FRAME_IDS):
        row, col = divmod(idx, COLS)
        cell = sheet.crop((col * cw, row * ch, (col + 1) * cw, (row + 1) * ch))
        cleaned_frame = clean_frame(cell)
        cleaned[fid] = cleaned_frame
        cx, bbox, bottom = largest_component_anchor(np.array(cleaned_frame))
        anchors[fid] = {"row": row, "col": col, "cx": cx, "bbox": bbox, "bottom": bottom}

    max_h = max(m["bbox"][3] - m["bbox"][1] for m in anchors.values())
    max_w = max(m["bbox"][2] - m["bbox"][0] for m in anchors.values())
    scale = min((BASELINE_Y - 10) / max_h, (CANVAS - 24) / max_w, 1.62)

    manifest = []
    sheet_atlas = Image.new("RGBA", (CANVAS * COLS, CANVAS * ROWS), (0, 0, 0, 0))
    for idx, fid in enumerate(FRAME_IDS):
        row, col = divmod(idx, COLS)
        img = cleaned[fid]
        meta = anchors[fid]
        sw, sh = int(round(cw * scale)), int(round(ch * scale))
        scaled = img.resize((sw, sh), Image.LANCZOS)
        # Anchor in scaled coordinates.
        anchor_x = meta["cx"] * scale
        bottom_scaled = meta["bottom"] * scale

        # Soft dark-emerald edge glow behind the subject (never a harsh sticker on dark cards).
        alpha_scaled = scaled.getchannel("A")
        glow_alpha = alpha_scaled.filter(ImageFilter.MaxFilter(3)).filter(ImageFilter.GaussianBlur(1.1))
        glow_alpha = glow_alpha.point(lambda v: int(v * 0.24))
        glow = Image.new("RGBA", scaled.size, (12, 62, 52, 0))
        glow.putalpha(glow_alpha)

        out = Image.new("RGBA", (CANVAS, CANVAS), (0, 0, 0, 0))
        dx = int(round(CENTER_X - anchor_x))
        dy = int(round(BASELINE_Y - bottom_scaled))
        # Keep every visible pixel inside the 320 canvas (4px safe margin).
        src_bbox = meta["bbox"]
        min_dx = 4 - int(round(src_bbox[0] * scale))
        max_dx = CANVAS - 4 - int(round(src_bbox[2] * scale))
        dx = max(min_dx, min(max_dx, dx))
        min_dy = 4 - int(round(src_bbox[1] * scale))
        max_dy = CANVAS - 4 - int(round(src_bbox[3] * scale))
        dy = max(min_dy, min(max_dy, dy))
        out.alpha_composite(glow, (dx, dy))
        out.alpha_composite(scaled, (dx, dy))
        out.save(FRAMES_DIR / f"{fid}.png", format="PNG", optimize=True, compress_level=9)
        sheet_atlas.alpha_composite(out, (col * CANVAS, row * CANVAS))
        # final anchor check
        after_arr = np.array(out)
        after_cx, after_bbox, after_bottom = largest_component_anchor(after_arr)
        manifest.append(
            {
                **meta,
                "id": fid,
                "file": f"frontend/src/assets/mascot/xiaoxi/frames/{fid}.png",
                "canvas": [CANVAS, CANVAS],
                "scale": round(scale, 4),
                "after_cx": round(after_cx, 2),
                "after_bbox": list(after_bbox),
                "after_bottom": after_bottom,
            }
        )

    sheet_atlas.save(SHEET_OUT, format="PNG", optimize=True, compress_level=9)

    # QA contact sheet on dark emerald card background.
    preview = Image.new("RGBA", (CANVAS * COLS, CANVAS * ROWS), (12, 54, 46, 255))
    preview.alpha_composite(sheet_atlas)
    preview.convert("RGB").save(QA_OUT, format="PNG", optimize=True)

    MANIFEST_OUT.write_text(json.dumps({"canvas": CANVAS, "baselineY": BASELINE_Y, "frames": manifest}, ensure_ascii=False, indent=2), encoding="utf-8")

    print(f"processed {len(FRAME_IDS)} frames, global scale={scale:.4f}, canvas={CANVAS}x{CANVAS}, baseline y={BASELINE_Y}")
    print("id           row col  after_cx after_bottom after_bbox")
    for item in manifest:
        print(f"{item['id']:<12} {item['row']:>2} {item['col']:>3}  {item['after_cx']:>8.2f} {item['after_bottom']:>10}  {item['after_bbox']}")


if __name__ == "__main__":
    main()
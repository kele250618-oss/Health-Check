#!/usr/bin/env python3
"""Align XiaoXi 12-frame pet slices on a shared horizontal registration point.

The previous slices shared a foot baseline (y≈307) but not a horizontal anchor:
walk1 / walk2 / run were shifted 6–25px left inside their 320×320 cells, so
alternating walk frames and flipping at patrol turnarounds made the whole body
jitter left-right ("鬼畜摆动").

This script keeps each frame's vertical baseline untouched and shifts every
frame horizontally so the head / upper-torso centroid sits on x = 160 (canvas
center). That makes:
- walk1 ↔ walk2 alternation horizontally stable;
- CSS scaleX(-1) at turnarounds flip around the same body anchor;
- idle ↔ walk / run transitions stay in place.

It also rebuilds the 3×4 atlas xiaoxi-pet-sheet.png from the aligned slices.
Originals are backed up once under .runtime/xiaoxi-pet-frames-backup-20261230/.
"""
from __future__ import annotations

from collections import deque
from pathlib import Path
import shutil

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
PET_DIR = ROOT / "frontend" / "public" / "static" / "assistant" / "pet"
FRAMES_DIR = PET_DIR / "frames"
BACKUP_DIR = ROOT / ".runtime" / "xiaoxi-pet-frames-backup-20261230"
PREVIEW_DIR = ROOT / ".runtime" / "xiaoxi-pet-align"

CANVAS = 320
TARGET_CX = 160.0
SAFE_MARGIN = 4
MAX_SHIFT = 40

FRAME_IDS = [
    "idle", "walk1", "walk2",
    "run", "chat_greet", "ask_doubt",
    "analyze", "point_tip", "hydrate",
    "happy", "exhausted", "sleep",
]


def connected_components(mask: np.ndarray):
    h, w = mask.shape
    seen = np.zeros((h, w), dtype=bool)
    comps: list[list[tuple[int, int]]] = []
    nbrs = ((-1, 0), (1, 0), (0, -1), (0, 1), (-1, -1), (-1, 1), (1, -1), (1, 1))
    for sy, sx in zip(*np.where(mask)):
        if seen[sy, sx]:
            continue
        seen[sy, sx] = True
        q = deque([(sy, sx)])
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


def head_anchor_x(rgba: np.ndarray) -> tuple[float, tuple[int, int, int, int]]:
    """Alpha-weighted x centroid of the head / upper-torso region of the main body."""
    alpha = rgba[..., 3]
    mask = alpha > 32
    ys, xs = np.where(mask)
    bbox = (int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1)
    comps = connected_components(mask)
    body = max(comps, key=len)
    by = [y for y, _ in body]
    y0, y1 = min(by), max(by)
    height = y1 - y0 + 1
    region_top = y0
    region_bottom = y0 + max(8, int(round(height * 0.42)))
    body_set = np.zeros_like(mask, dtype=bool)
    for y, x in body:
        body_set[y, x] = True
    region = body_set.copy()
    region[:region_top, :] = False
    region[region_bottom:, :] = False
    ry, rx = np.where(region & mask)
    weights = alpha[ry, rx].astype(np.float64)
    cx = float((rx * weights).sum() / max(weights.sum(), 1.0))
    return cx, bbox


def shift_horizontal(img: Image.Image, dx: int) -> Image.Image:
    canvas = Image.new("RGBA", (CANVAS, CANVAS), (246, 247, 247, 0))
    canvas.alpha_composite(img, (dx, 0))
    return canvas


def main() -> None:
    BACKUP_DIR.mkdir(parents=True, exist_ok=True)
    PREVIEW_DIR.mkdir(parents=True, exist_ok=True)

    original: dict[str, Image.Image] = {}
    aligned: dict[str, Image.Image] = {}
    rows = []

    for fid in FRAME_IDS:
        src = FRAMES_DIR / f"xiaoxi-pet-{fid}.png"
        if not src.exists():
            raise FileNotFoundError(src)
        backup = BACKUP_DIR / src.name
        if not backup.exists():
            shutil.copy2(src, backup)
        # Always derive from the pristine backup so re-running is idempotent.
        img = Image.open(backup).convert("RGBA")
        original[fid] = img.copy()
        rgba = np.asarray(img)
        cx, bbox = head_anchor_x(rgba)
        dx = int(round(TARGET_CX - cx))
        # Keep the full visible bbox inside the cell with a safe margin.
        dx = max(dx, SAFE_MARGIN - bbox[0])
        dx = min(dx, (CANVAS - SAFE_MARGIN - bbox[2]))
        dx = max(-MAX_SHIFT, min(MAX_SHIFT, dx))
        out = shift_horizontal(img, dx)
        after_cx, after_bbox = head_anchor_x(np.asarray(out))
        out.save(src, format="PNG", optimize=True, compress_level=9)
        aligned[fid] = out
        rows.append((fid, round(cx, 1), dx, round(after_cx, 1), bbox, after_bbox))

    # Rebuild 3 cols × 4 rows atlas in XIAO_XI_PET_FRAME_IDS order.
    atlas = Image.new("RGBA", (CANVAS * 3, CANVAS * 4), (246, 247, 247, 0))
    for idx, fid in enumerate(FRAME_IDS):
        r, c = divmod(idx, 3)
        atlas.alpha_composite(aligned[fid], (c * CANVAS, r * CANVAS))
    atlas_path = PET_DIR / "xiaoxi-pet-sheet.png"
    atlas.save(atlas_path, format="PNG", optimize=True, compress_level=9)

    # Side-by-side QA preview: old row vs aligned row for idle/walk1/walk2/run.
    keys = ["idle", "walk1", "walk2", "run"]
    preview = Image.new("RGB", (CANVAS * len(keys), CANVAS * 2), (246, 247, 247))
    for i, fid in enumerate(keys):
        preview.paste(original[fid], (i * CANVAS, 0), original[fid])
        preview.paste(aligned[fid], (i * CANVAS, CANVAS), aligned[fid])
    preview.save(PREVIEW_DIR / "before-after.png", optimize=True)

    print(f"aligned {len(FRAME_IDS)} frames, rebuilt {atlas_path.name} ({atlas.size[0]}x{atlas.size[1]})")
    print("id       before_cx  dx   after_cx  before_bbox -> after_bbox")
    for fid, before_cx, dx, after_cx, bbox, after_bbox in rows:
        print(f"{fid:<8} {before_cx:>8.1f} {dx:>+4d} {after_cx:>9.1f}  {bbox} -> {after_bbox}")


if __name__ == "__main__":
    main()
#!/usr/bin/env python3
"""Rebuild XiaoXi 8-frame greeting wave assets from the unified Q-version outfit atlases.

The legacy wave sheet used a taller/slimmer ("adult-proportioned") model, so clicking or
hovering the pet swapped to a visibly different character. This builder derives every wave
frame from the same Q-version `greet` pose (atlas index 8, 200x200 cell) of each outfit's
32-pose spritesheet, keeping identical proportions, baseline and outfit palette.

Outputs per pack (sport / training / review / rest):
- frontend/public/pet/wave/{pack}/f00..f07.{webp,png}   320x320 DOM fallback frames
- frontend/public/pet/wave/{pack}/wave-strip.{webp,png}  1600x200 (8x1, 200x200 cells)
"""
from __future__ import annotations

import math
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
FRONTEND = ROOT / "frontend"
OUTFIT_ATLAS = FRONTEND / "public/pet/outfits"
OUT_PUBLIC = FRONTEND / "public/pet/wave"

FRAME_COUNT = 8
CELL = 200
CANVAS = 320
GREET_INDEX = 8
ATLAS_COLS = 8
# Pivot at the feet contact line so the head sways while the feet stay planted.
CELL_PIVOT = (100.0, 194.0)
CANVAS_PIVOT = (160.0, 310.0)
MAX_ANGLE_DEG = 2.6


def frame_transform(i: int) -> tuple[float, float]:
    phase = 2.0 * math.pi * i / FRAME_COUNT
    angle = MAX_ANGLE_DEG * math.sin(phase)
    # gentle settle bounce, scaled from the 200px cell to the 320px canvas
    bob_cell = -1.1 * (0.5 - 0.5 * math.cos(phase))
    return angle, bob_cell


def sway(cell: Image.Image, angle: float, bob_cell: float, pivot: tuple[float, float]) -> Image.Image:
    scale = cell.width / CELL
    pv = (pivot[0] * scale, pivot[1] * scale)
    rotated = cell.rotate(angle, resample=Image.Resampling.BICUBIC, center=pv, expand=False)
    if abs(bob_cell) < 0.01:
        return rotated
    dy = round(bob_cell * scale)
    if dy == 0:
        return rotated
    shifted = Image.new("RGBA", rotated.size, (0, 0, 0, 0))
    shifted.alpha_composite(rotated, (0, dy))
    return shifted


def save_pair(img: Image.Image, base: Path) -> None:
    img.save(base.with_suffix(".png"), optimize=True)
    img.save(base.with_suffix(".webp"), format="WEBP", quality=92, method=6)


def build_pack(pack: str) -> None:
    atlas_path = OUTFIT_ATLAS / pack / "spritesheet_all.png"
    atlas = Image.open(atlas_path).convert("RGBA")
    row, col = divmod(GREET_INDEX, ATLAS_COLS)
    cell = atlas.crop((col * CELL, row * CELL, (col + 1) * CELL, (row + 1) * CELL))
    cell320 = cell.resize((CANVAS, CANVAS), Image.Resampling.LANCZOS)

    out_dir = OUT_PUBLIC / pack
    out_dir.mkdir(parents=True, exist_ok=True)

    strip = Image.new("RGBA", (CELL * FRAME_COUNT, CELL), (0, 0, 0, 0))
    for i in range(FRAME_COUNT):
        angle, bob = frame_transform(i)
        frame_cell = sway(cell, angle, bob, CELL_PIVOT)
        strip.alpha_composite(frame_cell, (i * CELL, 0))
        frame320 = sway(cell320, angle, bob, CANVAS_PIVOT)
        save_pair(frame320, out_dir / f"f{i:02d}")
    save_pair(strip, out_dir / "wave-strip")
    print(f"{pack}: rebuilt {FRAME_COUNT} Q-version wave frames + strip from {atlas_path.name}")


def main() -> None:
    for pack in ("sport", "training", "review", "rest"):
        build_pack(pack)


if __name__ == "__main__":
    main()

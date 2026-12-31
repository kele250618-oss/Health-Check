#!/usr/bin/env python3
"""Slice the Xiao Xi walking/turning asset pack into public runtime assets.

Source: xiaoxi_walk_turn_bump_complete.zip (200x200 RGBA frames, foot baseline y=189).
Outputs (frontend/public/pet/patrol/sport):
  - patrol_sheet.png / patrol_sheet.webp  (13 x 200x200 horizontal sheet)
  - frames/<frameKey>.png / .webp         (individual frames for DOM fallback/debug)
  - manifest.json                          (frame order, anchor, baseline, timings)

Every frame is validated to be 200x200 RGBA with a transparent bottom row and
an opaque foot baseline at y=189.  Frames are copied losslessly; no repainting
or resampling is performed so the original anchor stays exact.
"""

from __future__ import annotations

import argparse
import io
import json
import sys
import zipfile
from pathlib import Path

from PIL import Image

CELL = 200
BASELINE_Y = 189
PACK_VERSION = "4.0.0"

# Canonical sheet column order shared with frontend/src/config/xiaoxiPatrol.ts.
# 1-3 向右散步；4-6 向左散步；
# 7-10 右边界碰边转向左（bump_r_brake → bump_r_pivot → turn_front → turn_l，4 帧连续）；
# 11-13 左边界碰边转向右（bump_l_brake → bump_l_pivot → turn_r；正面 turn_front 复用第 9 格）。
FRAMES: list[tuple[str, str]] = [
    ("walk_r_1", "return_walk_200x200/01_walk_r_1.png"),
    ("walk_r_2", "return_walk_200x200/02_walk_r_2.png"),
    ("walk_r_3", "return_walk_200x200/03_walk_r_3.png"),
    ("walk_l_1", "return_walk_200x200/08_walk_l_1.png"),
    ("walk_l_2", "return_walk_200x200/09_walk_l_2.png"),
    ("walk_l_3", "return_walk_200x200/10_walk_l_3.png"),
    ("bump_r_brake", "return_walk_200x200/04_bump_r_brake.png"),
    ("bump_r_pivot", "return_walk_200x200/05_bump_r_pivot.png"),
    ("turn_front", "return_walk_200x200/06_turn_front.png"),
    ("turn_l", "return_walk_200x200/07_turn_l.png"),
    ("bump_l_brake", "bump_frames_200x200/bump_l_brake.png"),
    ("bump_l_pivot", "bump_frames_200x200/bump_l_pivot.png"),
    ("turn_r", "outward_walk_200x200/07_turn_r.png"),
]

WALK_FRAME_MS = 100

# 行走与边界碰撞转向严格拆分：普通散步每四拍循环 1→2→3→2；bump/turn 帧单独放在 BUMP_TURN_* 状态。
SEQUENCE = {
    "walkRightLoop": [
        {"frame": "walk_r_1", "ms": WALK_FRAME_MS},
        {"frame": "walk_r_2", "ms": WALK_FRAME_MS},
        {"frame": "walk_r_3", "ms": WALK_FRAME_MS},
        {"frame": "walk_r_2", "ms": WALK_FRAME_MS},
    ],
    "turnRightToLeft": [
        {"frame": "bump_r_brake", "ms": 180},
        {"frame": "bump_r_pivot", "ms": 130},
        {"frame": "turn_front", "ms": 110},
        {"frame": "turn_l", "ms": 120},
    ],
    "walkLeftLoop": [
        {"frame": "walk_l_1", "ms": WALK_FRAME_MS},
        {"frame": "walk_l_2", "ms": WALK_FRAME_MS},
        {"frame": "walk_l_3", "ms": WALK_FRAME_MS},
        {"frame": "walk_l_2", "ms": WALK_FRAME_MS},
    ],
    "turnLeftToRight": [
        {"frame": "bump_l_brake", "ms": 180},
        {"frame": "bump_l_pivot", "ms": 130},
        {"frame": "turn_front", "ms": 110},
        {"frame": "turn_r", "ms": 120},
    ],
}

STATES = {
    "IDLE": {"loop": False, "frames": []},
    "WALK_RIGHT": {"loop": True, "frames": SEQUENCE["walkRightLoop"]},
    "WALK_LEFT": {"loop": True, "frames": SEQUENCE["walkLeftLoop"]},
    "BUMP_TURN_RIGHT": {"loop": False, "frames": SEQUENCE["turnRightToLeft"]},
    "BUMP_TURN_LEFT": {"loop": False, "frames": SEQUENCE["turnLeftToRight"]},
}


def validate_frame(name: str, image: Image.Image) -> None:
    if image.size != (CELL, CELL):
        raise ValueError(f"{name}: expected {CELL}x{CELL}, got {image.size}")
    if image.mode != "RGBA":
        raise ValueError(f"{name}: expected RGBA, got {image.mode}")
    alpha = image.getchannel("A")
    bbox = alpha.getbbox()
    if bbox is None:
        raise ValueError(f"{name}: frame is fully transparent")
    if bbox[3] - 1 != BASELINE_Y:
        raise ValueError(f"{name}: foot baseline expected {BASELINE_Y}, got {bbox[3] - 1}")
    # The bottom rows must be transparent so the 189 baseline never touches the cell edge.
    if alpha.crop((0, BASELINE_Y + 1, CELL, CELL)).getbbox() is not None:
        raise ValueError(f"{name}: pixels below baseline {BASELINE_Y}")


def slice_pack(zip_path: Path, out_dir: Path) -> None:
    if not zip_path.is_file():
        raise FileNotFoundError(f"asset zip not found: {zip_path}")
    frames_dir = out_dir / "frames"
    frames_dir.mkdir(parents=True, exist_ok=True)

    sheet = Image.new("RGBA", (CELL * len(FRAMES), CELL), (0, 0, 0, 0))
    with zipfile.ZipFile(zip_path) as archive:
        names = set(archive.namelist())
        for index, (key, member) in enumerate(FRAMES):
            if member not in names:
                raise KeyError(f"missing zip entry {member} for frame {key}")
            image = Image.open(io.BytesIO(archive.read(member))).convert("RGBA")
            validate_frame(key, image)
            sheet.paste(image, (index * CELL, 0))
            image.save(frames_dir / f"{key}.png", "PNG", optimize=True)
            image.save(frames_dir / f"{key}.webp", "WEBP", lossless=True, method=6)

    sheet.save(out_dir / "patrol_sheet.png", "PNG", optimize=True)
    sheet.save(out_dir / "patrol_sheet.webp", "WEBP", lossless=True, method=6)

    manifest = {
        "version": PACK_VERSION,
        "source": zip_path.name,
        "outfit": "sport",
        "cellSize": CELL,
        "columns": len(FRAMES),
        "rows": 1,
        "frameKeys": [key for key, _ in FRAMES],
        "anchor": {"x": 0.5, "y": 1.0},
        "baselineY": BASELINE_Y,
        "walkFrameMs": WALK_FRAME_MS,
        "states": STATES,
        "sequence": SEQUENCE,
    }
    (out_dir / "manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    print(f"sliced {len(FRAMES)} frames -> {out_dir}")
    print(f"sheet: {sheet.width}x{sheet.height} ({out_dir / 'patrol_sheet.webp'})")


def main() -> int:
    frontend_root = Path(__file__).resolve().parents[1]
    repo_root = frontend_root.parent
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--zip",
        type=Path,
        default=Path(r"C:\Users\ASUS\Downloads\xiaoxi_walk_turn_bump_complete.zip"),
    )
    parser.add_argument("--out", type=Path, default=frontend_root / "public/pet/patrol/sport")
    args = parser.parse_args()
    try:
        slice_pack(args.zip, args.out)
    except Exception as exc:  # noqa: BLE001 - CLI friendly error
        print(f"error: {exc}", file=sys.stderr)
        return 1
    print(f"done (repo: {repo_root})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

"""Lead: slice the provided 6-frame 2x3 sprite sheet into grounded, scale-consistent 512x512 PNG frames.

Source: C:/Users/ASUS/Desktop/2ef09836-8d36-4cf2-ac53-4f0053b96ffb.webp (1024x1024 RGBA, 2 rows x 3 cols).
Mapping (as specified):
  row1 col1 idle | row1 col2 walk1 | row1 col3 walk2
  row2 col1 thinking | row2 col2 happy | row2 col3 sleep

Output conventions match existing pet assets:
  - 512x512 transparent canvas
  - common scale across all 6 frames (max content height -> 452px), bottom baseline aligned at y=482 (512-30)
  - horizontal centre aligned
"""
from __future__ import annotations

import shutil
from pathlib import Path

import numpy as np
from PIL import Image

SRC = Path(r"C:\Users\ASUS\Desktop\2ef09836-8d36-4cf2-ac53-4f0053b96ffb.webp")
ROOT = Path(r"C:\Users\ASUS\Desktop\Health Check")
STAGE = ROOT / ".runtime" / "lead-xiaoxi6"
ASSET_DIR = ROOT / "frontend" / "src" / "assets" / "mascot" / "xiaoxi"
FRONT_PET = ROOT / "frontend" / "public" / "static" / "assistant" / "pet"
DESKTOP_PET = ROOT / "desktop" / "public" / "assistant" / "pet"

CANVAS = 512
MARGIN = 30
CONTENT = CANVAS - 2 * MARGIN  # 452

# (semantic name, row, col, public pet filename)
FRAMES = [
    ("idle", 0, 0, "xiaoxi-pet-idle.png"),
    ("walk1", 0, 1, "xiaoxi-pet-walk-a.png"),
    ("walk2", 0, 2, "xiaoxi-pet-walk-b.png"),
    ("thinking", 1, 0, "xiaoxi-pet-remind.png"),
    ("happy", 1, 1, "xiaoxi-pet-happy.png"),
    ("sleep", 1, 2, "xiaoxi-pet-rest.png"),
]


def extract_cell(sheet: Image.Image, row: int, col: int) -> Image.Image:
    w, h = sheet.size
    left, right = col * w // 3, (col + 1) * w // 3
    top, bottom = row * h // 2, (row + 1) * h // 2
    return sheet.crop((left, top, right, bottom)).convert("RGBA")


def trim_alpha(cell: Image.Image, threshold: int = 16) -> Image.Image:
    arr = np.asarray(cell)
    ys, xs = np.nonzero(arr[:, :, 3] > threshold)
    if len(xs) == 0:
        raise ValueError("empty cell")
    # keep 1px safety around content
    x0, x1 = max(0, int(xs.min())), min(arr.shape[1], int(xs.max()) + 1)
    y0, y1 = max(0, int(ys.min())), min(arr.shape[0], int(ys.max()) + 1)
    return cell.crop((x0, y0, x1, y1))


def main() -> None:
    STAGE.mkdir(parents=True, exist_ok=True)
    ASSET_DIR.mkdir(parents=True, exist_ok=True)
    sheet = Image.open(SRC).convert("RGBA")
    print(f"sheet {sheet.size} mode={sheet.mode}")

    trimmed: list[tuple[str, Image.Image]] = []
    for name, row, col, public_name in FRAMES:
        cell = extract_cell(sheet, row, col)
        t = trim_alpha(cell)
        trimmed.append((name, t))
        print(f"{name}: cell={cell.size} trimmed={t.size}")

    # Common scale: tallest frame maps to CONTENT (452); all frames share the same scale.
    max_h = max(t.height for _, t in trimmed)
    max_w = max(t.width for _, t in trimmed)
    scale = min(CONTENT / max_h, CONTENT / max_w)
    print(f"common scale={scale:.4f} (max content {max_w}x{max_h})")

    outputs: list[tuple[str, Image.Image, str]] = []
    for (name, t), (_, _, _, public_name) in zip(trimmed, FRAMES):
        nw, nh = max(1, round(t.width * scale)), max(1, round(t.height * scale))
        resized = t.resize((nw, nh), Image.Resampling.LANCZOS)
        canvas = Image.new("RGBA", (CANVAS, CANVAS), (0, 0, 0, 0))
        x = (CANVAS - nw) // 2
        y = CANVAS - MARGIN - nh
        canvas.alpha_composite(resized, (x, y))
        outputs.append((name, canvas, public_name))
        canvas.save(STAGE / f"{name}.png", optimize=True)
        print(f"{name}: placed {nw}x{nh} at ({x},{y}) bottom={y + nh}")

    # Preview on dark + light checker-ish backgrounds to verify grounding & transparency
    for label, bg in (("dark", (14, 92, 79, 255)), ("light", (246, 247, 247, 255))):
        preview = Image.new("RGBA", (CANVAS * 3, CANVAS * 2), bg)
        for i, (_, canvas, _) in enumerate(outputs):
            preview.alpha_composite(canvas, ((i % 3) * CANVAS, (i // 3) * CANVAS))
        preview.convert("RGB").save(STAGE / f"preview-{label}.png", optimize=True)

    # Copy sheet + save semantic frames into src/assets/mascot/xiaoxi (Vite-hashed asset option)
    shutil.copy2(SRC, ASSET_DIR / "5xpngx4a4072.webp")
    for name, canvas, _ in outputs:
        canvas.save(ASSET_DIR / f"{name}.png", optimize=True)

    # Install to runtime pet folders (same filenames as existing ASSISTANT_PET_ASSETS)
    for folder in (FRONT_PET, DESKTOP_PET):
        folder.mkdir(parents=True, exist_ok=True)
        for _, canvas, public_name in outputs:
            canvas.save(folder / public_name, optimize=True)

    print("installed ->", FRONT_PET, "|", DESKTOP_PET, "|", ASSET_DIR)


if __name__ == "__main__":
    main()

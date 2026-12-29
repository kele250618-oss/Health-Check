#!/usr/bin/env python3
"""小析立绘切图工具：2×2 四态源图 → 512×512 透明 PNG（Web + 桌面端）。

设计目标：
- 支持 2×2 四态合图（左上/右上/左下/右下）或 4 张独立 1:1 图；
- 默认适配浅灰渐变背景 + 贴纸白边源图：从四边自适应泛洪去背，清理旧白边/细线后
  重新生成统一的圆润白色贴纸描边；仍保留 --bg white 纯白底反解模式；
- 同一套缩放系数 + 统一脚底基线，保证四态角色比例一致（道具允许向外扩展）；
- 输出 512×512 RGBA PNG 到 frontend/public/static/assistant 与 desktop/public/assistant；
- 输出深/浅底预览与 metrics.json 供验收。

依赖：Python 3.10+、Pillow、numpy。

用法（在仓库根目录执行）：
    python scripts/process_xiaoxi_sprites.py --source "docs/展示图/小析_Q版桌宠四态.png"
    # 或 4 张独立透明/浅色底图：
    python scripts/process_xiaoxi_sprites.py --source-dir "_work/xiaoxi-sprites"
    # 只输出到临时目录做自检（不覆盖正式素材）：
    python scripts/process_xiaoxi_sprites.py --source "<sheet>" --out-dir ".runtime/xiaoxi-selftest"

默认象限/文件名顺序：idle,happy,remind,rest（左上、右上、左下、右下）。
"""

from __future__ import annotations

import argparse
import json
import shutil
import sys
from collections import deque
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_FRONTEND_OUT = ROOT / "frontend" / "public" / "static" / "assistant"
DEFAULT_DESKTOP_OUT = ROOT / "desktop" / "public" / "assistant"
DEFAULT_PREVIEW_DIR = ROOT / ".runtime" / "xiaoxi-sprites-preview"
DEFAULT_NAMES = ["idle", "happy", "remind", "rest"]

# 纯白底模式：仅移除与四边连通的近白背景（RGB 三通道均 >= 242 且色差很小）。
WHITE_MIN = 242
NEUTRAL_SPREAD_MAX = 14

# 自适应浅色底模式：只从四边连通扩张；逐像素与相邻背景色对比，遇到贴纸轮廓跳跃即停止。
ADAPTIVE_STEP_TOL = 11.0
ADAPTIVE_LUM_MIN = 170.0
ADAPTIVE_CHROMA_MAX = 38.0

CANVAS_SIDE = 512
SAFE_MARGIN_RATIO = 0.06
TRANSPARENT_RGB = (246, 247, 247)  # 与系统浅底接近，避免透明区 RGB 缩放渗边
ALPHA_TRIM_THRESHOLD = 8
IMAGE_SUFFIXES = (".png", ".jpg", ".jpeg", ".webp")

DEFAULT_OUTLINE_PX = 6
DEFAULT_EDGE_CLEANUP_PX = 4
DEFAULT_MIN_COMPONENT_AREA = 150


def flood_background(rgb: np.ndarray) -> np.ndarray:
    """从四边 4-连通泛洪填充纯白/近白背景，只删除与外部相连的区域。"""
    h, w, _ = rgb.shape
    mins = rgb.min(axis=2)
    spread = rgb.max(axis=2) - mins
    candidate = (mins >= WHITE_MIN) & (spread <= NEUTRAL_SPREAD_MAX)
    bg = np.zeros((h, w), dtype=bool)
    q: deque[tuple[int, int]] = deque()

    def try_seed(y: int, x: int) -> None:
        if candidate[y, x] and not bg[y, x]:
            bg[y, x] = True
            q.append((y, x))

    for x in range(w):
        try_seed(0, x)
        try_seed(h - 1, x)
    for y in range(h):
        try_seed(y, 0)
        try_seed(y, w - 1)

    while q:
        y, x = q.popleft()
        if y > 0 and candidate[y - 1, x] and not bg[y - 1, x]:
            bg[y - 1, x] = True
            q.append((y - 1, x))
        if y + 1 < h and candidate[y + 1, x] and not bg[y + 1, x]:
            bg[y + 1, x] = True
            q.append((y + 1, x))
        if x > 0 and candidate[y, x - 1] and not bg[y, x - 1]:
            bg[y, x - 1] = True
            q.append((y, x - 1))
        if x + 1 < w and candidate[y, x + 1] and not bg[y, x + 1]:
            bg[y, x + 1] = True
            q.append((y, x + 1))
    return bg


def adaptive_background_mask(rgb: np.ndarray) -> np.ndarray:
    """浅灰渐变背景自适应去背：从四边出发，允许缓变但遇到明显颜色跳跃（轮廓）停止。"""
    h, w, _ = rgb.shape
    arr = rgb.astype(np.float32)
    lum = arr.mean(axis=2)
    chroma = arr.max(axis=2) - arr.min(axis=2)
    bg_like = (lum >= ADAPTIVE_LUM_MIN) & (chroma <= ADAPTIVE_CHROMA_MAX)
    bg = np.zeros((h, w), dtype=bool)
    q: deque[tuple[int, int]] = deque()

    def seed(y: int, x: int) -> None:
        if bg_like[y, x] and not bg[y, x]:
            bg[y, x] = True
            q.append((y, x))

    for x in range(w):
        seed(0, x)
        seed(h - 1, x)
    for y in range(h):
        seed(y, 0)
        seed(y, w - 1)

    limit = ADAPTIVE_STEP_TOL * ADAPTIVE_STEP_TOL
    while q:
        y, x = q.popleft()
        cur = arr[y, x]
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            yy, xx = y + dy, x + dx
            if yy < 0 or yy >= h or xx < 0 or xx >= w:
                continue
            if bg[yy, xx] or not bg_like[yy, xx]:
                continue
            delta = arr[yy, xx] - cur
            if float(delta[0] * delta[0] + delta[1] * delta[1] + delta[2] * delta[2]) <= limit:
                bg[yy, xx] = True
                q.append((yy, xx))
    return bg


def _disk_offsets(radius: int) -> list[tuple[int, int]]:
    return [
        (dy, dx)
        for dy in range(-radius, radius + 1)
        for dx in range(-radius, radius + 1)
        if dy * dy + dx * dx <= radius * radius
    ]


def _shift_mask(mask: np.ndarray, dy: int, dx: int) -> np.ndarray:
    h, w = mask.shape
    out = np.zeros_like(mask)
    ys0, ys1 = max(0, dy), min(h, h + dy)
    xs0, xs1 = max(0, dx), min(w, w + dx)
    out[ys0:ys1, xs0:xs1] = mask[ys0 - dy : ys1 - dy, xs0 - dx : xs1 - dx]
    return out


def erode_mask(mask: np.ndarray, radius: int) -> np.ndarray:
    out = mask.copy()
    for dy, dx in _disk_offsets(radius):
        if dy == 0 and dx == 0:
            continue
        out &= _shift_mask(mask, dy, dx)
    return out


def dilate_mask(mask: np.ndarray, radius: int) -> np.ndarray:
    out = mask.copy()
    for dy, dx in _disk_offsets(radius):
        if dy == 0 and dx == 0:
            continue
        out |= _shift_mask(mask, dy, dx)
    return out


def filter_components(mask: np.ndarray, min_area: int) -> np.ndarray:
    """仅保留面积 >= min_area 的前景连通域（8 邻域），清除残留白点与孤立噪点。"""
    h, w = mask.shape
    seen = np.zeros((h, w), dtype=bool)
    out = np.zeros((h, w), dtype=bool)
    neighbors = ((-1, 0), (1, 0), (0, -1), (0, 1), (-1, -1), (-1, 1), (1, -1), (1, 1))
    for y in range(h):
        for x in range(w):
            if not mask[y, x] or seen[y, x]:
                continue
            q: deque[tuple[int, int]] = deque([(y, x)])
            seen[y, x] = True
            pts: list[tuple[int, int]] = []
            while q:
                cy, cx = q.popleft()
                pts.append((cy, cx))
                for dy, dx in neighbors:
                    yy, xx = cy + dy, cx + dx
                    if 0 <= yy < h and 0 <= xx < w and mask[yy, xx] and not seen[yy, xx]:
                        seen[yy, xx] = True
                        q.append((yy, xx))
            if len(pts) >= min_area:
                for py, px in pts:
                    out[py, px] = True
    return out


def dilate8(mask: np.ndarray) -> np.ndarray:
    h, w = mask.shape
    padded = np.pad(mask, 1, mode="constant", constant_values=False)
    out = np.zeros_like(mask)
    for dy in range(3):
        for dx in range(3):
            out |= padded[dy : dy + h, dx : dx + w]
    return out


def cutout_white_bg(crop: Image.Image) -> Image.Image:
    """纯白底抠图：泛洪去背 + 1px 边缘反白混合 + 轻微内收羽化，返回 RGBA（未缩放）。"""
    rgb_u8 = np.asarray(crop.convert("RGB"), dtype=np.uint8)
    h, w, _ = rgb_u8.shape
    bg = flood_background(rgb_u8)
    fg = ~bg
    edge = fg & dilate8(bg)
    core = fg & ~edge

    alpha = fg.astype(np.float32)
    out_rgb = rgb_u8.astype(np.float32).copy()

    # 只为紧邻背景的 1px 前景边缘做“白底混合”反解：
    # 取最近 1-4px 内核心前景色 F，按 C = a*F + (1-a)*White 估算 a 并反解去白边。
    for y, x in np.argwhere(edge):
        p = rgb_u8[y, x].astype(np.float32)
        local_colors: list[np.ndarray] = []
        for radius in range(1, 5):
            for dy in range(-radius, radius + 1):
                yy = y + dy
                if yy < 0 or yy >= h:
                    continue
                for dx in range(-radius, radius + 1):
                    if max(abs(dy), abs(dx)) != radius:
                        continue
                    xx = x + dx
                    if 0 <= xx < w and core[yy, xx]:
                        local_colors.append(rgb_u8[yy, xx].astype(np.float32))
            if local_colors:
                break
        if local_colors:
            fg_color = np.mean(np.stack(local_colors, axis=0), axis=0)
        else:
            fg_color = p

        d_c = 255.0 - p
        d_f = 255.0 - fg_color
        denom = float(np.dot(d_f, d_f))
        if denom > 500.0:
            a = float(np.dot(d_c, d_f) / denom)
        else:
            a = 1.0
        a = float(np.clip(a, 0.0, 1.0))
        alpha[y, x] = a

        if a >= 0.16:
            est = (p - (1.0 - a) * 255.0) / a
            if float(est.min()) >= -2.0 and float(est.max()) <= 257.0:
                out_rgb[y, x] = np.clip(est, 0.0, 255.0)
            else:
                out_rgb[y, x] = fg_color
        else:
            out_rgb[y, x] = fg_color

    alpha_u8 = np.clip(np.rint(alpha * 255.0), 0, 255).astype(np.uint8)
    blur = np.asarray(
        Image.fromarray(alpha_u8, mode="L").filter(ImageFilter.GaussianBlur(0.6)),
        dtype=np.float32,
    ) / 255.0
    alpha = np.where(edge, np.minimum(alpha, blur), alpha)
    alpha[alpha < 0.02] = 0.0
    alpha[core] = 1.0

    alpha_u8 = np.clip(np.rint(alpha * 255.0), 0, 255).astype(np.uint8)
    out_rgb[alpha_u8 == 0] = TRANSPARENT_RGB
    rgba = np.dstack([np.clip(np.rint(out_rgb), 0, 255).astype(np.uint8), alpha_u8])
    return Image.fromarray(rgba, mode="RGBA")


def cutout_sticker_bg(
    image: Image.Image,
    outline_px: int = DEFAULT_OUTLINE_PX,
    edge_cleanup_px: int = DEFAULT_EDGE_CLEANUP_PX,
    min_component_area: int = DEFAULT_MIN_COMPONENT_AREA,
) -> Image.Image:
    """浅灰底贴纸抠图：自适应去背 → 内收清除旧白边/杂线 → 连通域过滤 → 重建统一白描边。"""
    rgb = np.asarray(image.convert("RGB"), dtype=np.uint8)
    bg = adaptive_background_mask(rgb)
    raw = ~bg
    core = erode_mask(raw, max(0, edge_cleanup_px))
    core = filter_components(core, max(1, min_component_area))
    if not core.any():
        core = raw
    full = dilate_mask(core, max(0, edge_cleanup_px) + max(0, outline_px))

    rgba = np.zeros((*raw.shape, 4), dtype=np.uint8)
    rgba[..., :3] = 255
    rgba[full, 3] = 255
    rgba[core, :3] = rgb[core]
    rgba[~full, :3] = TRANSPARENT_RGB
    return Image.fromarray(rgba, mode="RGBA")


def cell_to_rgba(
    image: Image.Image,
    force_cutout: bool = False,
    bg_mode: str = "auto",
    outline_px: int = DEFAULT_OUTLINE_PX,
    edge_cleanup_px: int = DEFAULT_EDGE_CLEANUP_PX,
    min_component_area: int = DEFAULT_MIN_COMPONENT_AREA,
) -> Image.Image:
    """把源图单元转为 RGBA：已有透明通道直接使用；否则按 bg_mode 抠图。"""
    if image.mode == "RGBA" and not force_cutout:
        alpha = np.asarray(image.getchannel("A"))
        if alpha.size and int(alpha.min()) < 10:
            arr = np.asarray(image).copy()
            arr[arr[..., 3] == 0, :3] = TRANSPARENT_RGB
            return Image.fromarray(arr, mode="RGBA")
    if bg_mode == "white":
        return cutout_white_bg(image)
    return cutout_sticker_bg(
        image,
        outline_px=outline_px,
        edge_cleanup_px=edge_cleanup_px,
        min_component_area=min_component_area,
    )


def resize_rgba_premultiplied(image: Image.Image, size: tuple[int, int]) -> Image.Image:
    """预乘 alpha 后 LANCZOS 缩放再反预乘，避免透明区颜色渗入边缘形成白边。"""
    arr = np.asarray(image, dtype=np.float32)
    rgb = arr[..., :3]
    a = arr[..., 3] / 255.0
    premul = np.clip(np.rint(rgb * a[..., None]), 0, 255).astype(np.uint8)
    premul_img = Image.fromarray(premul, mode="RGB").resize(size, Image.Resampling.LANCZOS)
    alpha_img = Image.fromarray(arr[..., 3].astype(np.uint8), mode="L").resize(
        size, Image.Resampling.LANCZOS
    )

    p_arr = np.asarray(premul_img, dtype=np.float32)
    a_arr = np.asarray(alpha_img, dtype=np.float32)
    a_norm = a_arr / 255.0
    out_rgb = np.zeros_like(p_arr)
    valid = a_arr > 0
    out_rgb[valid] = p_arr[valid] / np.maximum(a_norm[valid, None], 1e-6)
    out_rgb = np.clip(out_rgb, 0, 255)
    out_rgb[a_arr == 0] = TRANSPARENT_RGB
    rgba = np.dstack([np.rint(out_rgb).astype(np.uint8), a_arr.astype(np.uint8)])
    return Image.fromarray(rgba, mode="RGBA")


def trim_alpha(image: Image.Image) -> tuple[Image.Image, tuple[int, int, int, int]]:
    alpha = np.asarray(image.getchannel("A"))
    ys, xs = np.nonzero(alpha > ALPHA_TRIM_THRESHOLD)
    if len(xs) == 0 or len(ys) == 0:
        raise ValueError("单元内未找到有效前景像素")
    bbox = (int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1)
    return image.crop(bbox), bbox


def load_cells(args: argparse.Namespace, names: list[str]) -> list[tuple[str, Image.Image]]:
    if args.source_dir:
        src_dir = Path(args.source_dir)
        if not src_dir.is_absolute():
            src_dir = ROOT / src_dir
        cells: list[tuple[str, Image.Image]] = []
        for name in names:
            found = next(
                (src_dir / f"{name}{suffix}" for suffix in IMAGE_SUFFIXES if (src_dir / f"{name}{suffix}").exists()),
                None,
            )
            if found is None:
                raise FileNotFoundError(f"{src_dir} 下找不到 {name} 的图片（{', '.join(IMAGE_SUFFIXES)}）")
            cells.append((name, Image.open(found).convert("RGBA")))
        return cells

    if not args.source:
        raise SystemExit("必须提供 --source（2×2 合图）或 --source-dir（4 张独立图）")
    src = Path(args.source)
    if not src.is_absolute():
        src = ROOT / src
    image = Image.open(src).convert("RGB")
    w, h = image.size
    half_w, half_h = w // 2, h // 2
    print(f"source={src} size={w}x{h} quadrant={half_w}x{half_h}")
    coords = [(0, 0), (1, 0), (0, 1), (1, 1)]  # 左上、右上、左下、右下
    if len(names) != len(coords):
        raise SystemExit(f"2×2 合图需要 4 个状态名，收到 {len(names)} 个：{names}")
    cells = []
    for name, (cx, cy) in zip(names, coords):
        left, top = cx * half_w, cy * half_h
        cells.append((name, image.crop((left, top, left + half_w, top + half_h))))
    return cells


def main() -> int:
    parser = argparse.ArgumentParser(description="小析立绘切图（2×2 浅色底源图 → 512×512 透明 PNG）")
    parser.add_argument("--source", help="2×2 合图路径（左上/右上/左下/右下）")
    parser.add_argument("--source-dir", help="4 张独立图目录（按 --names 匹配文件名）")
    parser.add_argument("--names", default=",".join(DEFAULT_NAMES), help="状态名顺序，逗号分隔")
    parser.add_argument("--out-dir", help="仅输出到该目录（自检/预览用，不写正式素材）")
    parser.add_argument("--frontend-out", default=str(DEFAULT_FRONTEND_OUT))
    parser.add_argument("--desktop-out", default=str(DEFAULT_DESKTOP_OUT))
    parser.add_argument("--preview-dir", default=str(DEFAULT_PREVIEW_DIR))
    parser.add_argument("--no-preview", action="store_true", help="不生成黑白底预览图")
    parser.add_argument("--metrics", help="输出 metrics JSON 路径")
    parser.add_argument("--margin", type=float, default=SAFE_MARGIN_RATIO, help="安全边距比例（默认 0.06）")
    parser.add_argument("--align", choices=["bottom", "head"], default="bottom", help="统一对齐基线（默认脚底/底部）")
    parser.add_argument("--force-cutout", action="store_true", help="即使源图带透明通道也按 --bg 模式抠图")
    parser.add_argument(
        "--bg",
        choices=["auto", "adaptive", "white"],
        default="auto",
        help="抠图模式：adaptive/auto 适配浅灰渐变底贴纸图，white 适配纯白底图",
    )
    parser.add_argument("--outline", type=int, default=DEFAULT_OUTLINE_PX, help="自适应模式重建白色贴纸描边宽度（源图像素，默认 6）")
    parser.add_argument("--edge-cleanup", type=int, default=DEFAULT_EDGE_CLEANUP_PX, help="自适应模式旧白边内收清理像素（默认 4）")
    parser.add_argument("--min-component-area", type=int, default=DEFAULT_MIN_COMPONENT_AREA, help="自适应模式保留的最小连通域面积（默认 150）")
    args = parser.parse_args()

    names = [n.strip() for n in args.names.split(",") if n.strip()]
    if not names:
        raise SystemExit("--names 不能为空")

    cells = load_cells(args, names)
    prepared: list[tuple[str, Image.Image, tuple[int, int, int, int]]] = []
    bg_mode = "white" if args.bg == "white" else "adaptive"
    for name, cell in cells:
        rgba = cell_to_rgba(
            cell,
            force_cutout=args.force_cutout,
            bg_mode=bg_mode,
            outline_px=args.outline,
            edge_cleanup_px=args.edge_cleanup,
            min_component_area=args.min_component_area,
        )
        trimmed, bbox = trim_alpha(rgba)
        prepared.append((name, trimmed, bbox))

    # 统一缩放系数：以所有单元中最大的宽/高计算同一 scale，保证四态角色比例一致
    max_w = max(t.width for _, t, _ in prepared)
    max_h = max(t.height for _, t, _ in prepared)
    margin_px = round(CANVAS_SIDE * args.margin)
    available = CANVAS_SIDE - 2 * margin_px
    scale = min(available / max_w, available / max_h)

    out_dir_override = Path(args.out_dir) if args.out_dir else None
    if out_dir_override is not None and not out_dir_override.is_absolute():
        out_dir_override = ROOT / out_dir_override
    frontend_out = Path(args.frontend_out)
    desktop_out = Path(args.desktop_out)
    if out_dir_override is not None:
        out_dir_override.mkdir(parents=True, exist_ok=True)
    else:
        frontend_out.mkdir(parents=True, exist_ok=True)
        desktop_out.mkdir(parents=True, exist_ok=True)

    preview_dir = Path(args.preview_dir)
    if not preview_dir.is_absolute():
        preview_dir = ROOT / preview_dir

    outputs: list[tuple[str, Image.Image]] = []
    metrics: dict[str, object] = {
        "names": names,
        "canvas": CANVAS_SIDE,
        "margin_px": margin_px,
        "bg_mode": bg_mode,
        "outline_px": args.outline,
        "edge_cleanup_px": args.edge_cleanup,
        "common_scale": round(scale, 6),
        "max_source_bbox": {"width": max_w, "height": max_h},
        "align": args.align,
        "items": [],
    }

    for name, trimmed, bbox in prepared:
        new_w = max(1, min(available, round(trimmed.width * scale)))
        new_h = max(1, min(available, round(trimmed.height * scale)))
        resized = resize_rgba_premultiplied(trimmed, (new_w, new_h))

        canvas = Image.new("RGBA", (CANVAS_SIDE, CANVAS_SIDE), (*TRANSPARENT_RGB, 0))
        pos_x = (CANVAS_SIDE - new_w) // 2
        pos_y = margin_px if args.align == "head" else CANVAS_SIDE - margin_px - new_h
        canvas.alpha_composite(resized, (pos_x, pos_y))

        if out_dir_override is not None:
            out_path = out_dir_override / f"xiaoxi-{name}.png"
        else:
            out_path = frontend_out / f"xiaoxi-{name}.png"
        canvas.save(out_path, format="PNG", optimize=True, compress_level=9)
        if out_dir_override is None:
            shutil.copy2(out_path, desktop_out / out_path.name)

        final_alpha = np.asarray(canvas.getchannel("A"))
        transparent = float((final_alpha == 0).mean())
        opaque = float((final_alpha == 255).mean())
        item = {
            "name": name,
            "source_bbox": {"x": bbox[0], "y": bbox[1], "width": bbox[2] - bbox[0], "height": bbox[3] - bbox[1]},
            "trimmed_size": [trimmed.width, trimmed.height],
            "placed_size": [new_w, new_h],
            "position": {"x": pos_x, "y": pos_y},
            "margins": {"left": pos_x, "top": pos_y, "right": CANVAS_SIDE - pos_x - new_w, "bottom": CANVAS_SIDE - pos_y - new_h},
            "transparent_ratio": round(transparent, 4),
            "opaque_ratio": round(opaque, 4),
            "bytes": out_path.stat().st_size,
        }
        metrics["items"].append(item)  # type: ignore[union-attr]
        print(
            f"{name}: bbox={bbox} trimmed={trimmed.size} -> {new_w}x{new_h} pos=({pos_x},{pos_y}) "
            f"transparent={transparent:.3f} opaque={opaque:.3f} bytes={out_path.stat().st_size}"
        )
        outputs.append((name, canvas))

    if not args.no_preview:
        preview_dir.mkdir(parents=True, exist_ok=True)
        cols = 2
        rows = (len(outputs) + cols - 1) // cols
        dark = Image.new("RGB", (CANVAS_SIDE * cols, CANVAS_SIDE * rows), (14, 92, 79))
        light = Image.new("RGB", (CANVAS_SIDE * cols, CANVAS_SIDE * rows), (246, 247, 247))
        for i, (_, canvas) in enumerate(outputs):
            px, py = (i % cols) * CANVAS_SIDE, (i // cols) * CANVAS_SIDE
            dark.paste(canvas, (px, py), canvas)
            light.paste(canvas, (px, py), canvas)
        dark.save(preview_dir / "xiaoxi-cutout-dark-preview.png", optimize=True)
        light.save(preview_dir / "xiaoxi-cutout-light-preview.png", optimize=True)
        metrics["preview_dir"] = str(preview_dir)

    metrics["outputs"] = [str(p) for p in ([out_dir_override] if out_dir_override else [frontend_out, desktop_out])]
    if args.metrics:
        metrics_path = Path(args.metrics)
        if not metrics_path.is_absolute():
            metrics_path = ROOT / metrics_path
        metrics_path.parent.mkdir(parents=True, exist_ok=True)
        metrics_path.write_text(json.dumps(metrics, ensure_ascii=False, indent=2), encoding="utf-8")
        print(f"metrics -> {metrics_path}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
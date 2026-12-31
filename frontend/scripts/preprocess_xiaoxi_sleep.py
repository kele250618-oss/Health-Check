#!/usr/bin/env python3
"""小析桌宠「睡觉模式」雪碧图预处理脚本（PIL + numpy）。

支持两套网格配置（也可用 --cols / --rows / --frames 覆盖）：
1. sport（默认）：运动装 16 帧 4×4，输出到 public/assets/sleep/ 根目录
   输入 xiaoxi_sleep_16frames_src.png（1536×1536，可带近白底或 RGBA 透明底）
   输出 xiaoxi_sleep_sheet.png（1344×1512，336×378 单格）、sleep_0..15.png、manifest.json
2. review：学习服（study → review）20 帧 5×4，输出到 public/assets/sleep/review/
   输入 xiaoxi_sleep_20frames_review_src.png（1120×895 RGBA 真透明 PNG）
   输出 xiaoxi_sleep_review_sheet.png（1120×896，224×224 单格）、review_0..19.png、manifest.json

处理规则：
1. RGBA 真透明源图直接沿用 alpha；近白背景源图从画布四边泛洪去背，并保留被描边包围的内部白色；
2. 统一清理低 alpha 杂点（alpha < 24 归零）、孤立像素与 5×5 内不足 4 像素的微小噪点；
3. 按配置的 cols × rows 固定网格等比切片（支持 895 这类不能整除行数的源高）；
4. 所有帧共用同一全局缩放，逐帧按内容底边对齐同一 baselineY、水平居中于单格中线，
   消除切帧时的上下跳动、穿模与左右抽搐；
5. 构建期自检：尺寸、基线、居中、透明角、低 alpha 杂点、内部白色保留、帧间差异。

帧序（复习装 20 帧，从左到右、从上到下 0..19）：
  第 1 行 0 戴眼镜穿奶白针织马甲站立（拿平板）→ 1 半眯眼扶镜框 → 2 摘下圆眼镜 → 3 手持眼镜犯困 → 4 蹲下将眼镜放在枕头旁
  第 2 行 5 解开奶白针织马甲 → 6 滑下双肩 → 7 脱出马甲露出白衬衫 → 8 双手拿住脱下的马甲 → 9 叠好放在眼镜与枕头旁并打哈欠
  第 3 行 10 抱出薄荷色叠被 → 11 蹲到枕头旁 → 12 展开被子 → 13 盖住双腿 → 14 开心闭眼把被子拉到胸口
  第 4 行 15 向枕头后仰 → 16 躺好闭眼微笑 → 17 轻鼾 z Z → 18 熟睡红脸 z Z → 19 z Z Z 呼气上飘衔接循环
"""

from __future__ import annotations

import argparse
import json
import math
from collections import deque
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np
from PIL import Image

ALPHA_THRESHOLD = 24
BG_MIN_CHANNEL = 228
BG_MAX_CHROMA = 20
BG_FEATHER_FLOOR = 200
OUTER_BAND_PX = 3

DEFAULT_OUT_ROOT = Path(__file__).resolve().parent.parent / 'public' / 'assets' / 'sleep'


@dataclass(frozen=True)
class SleepProfile:
    name: str
    outfit: str
    aliases: tuple[str, ...]
    cols: int
    rows: int
    frame_count: int
    cell_w: int
    cell_h: int
    baseline_y: int
    safe_margin_x: int
    safe_margin_top: int
    sheet_name: str
    file_prefix: str
    out_subdir: str
    default_src: Path
    labels: tuple[str, ...]
    enter_frames: tuple[int, ...]
    enter_frame_ms: int
    loop_frames: tuple[int, ...]
    loop_frame_ms: int
    wake_frame_ms: int
    min_internal_white_pixels: int = 120
    min_adjacent_diff_pixels: int = 200
    min_any_pair_diff_pixels: int = 120
    version: str = '1.0.0'
    extra_manifest: dict = field(default_factory=dict)


PROFILES: dict[str, SleepProfile] = {
    'sport': SleepProfile(
        name='xiaoxi_sleep_16frames_sport',
        outfit='sport',
        aliases=('sport', 'default'),
        cols=4,
        rows=4,
        frame_count=16,
        cell_w=336,
        cell_h=378,
        baseline_y=370,
        safe_margin_x=6,
        safe_margin_top=4,
        sheet_name='xiaoxi_sleep_sheet.png',
        file_prefix='sleep_',
        out_subdir='',
        default_src=Path('C:/Users/ASUS/Desktop/1/xiaoxi_sleep_16frames_src.png'),
        labels=(
            '抱被站立微笑', '半眯眼犯困', '抬手打哈欠', '闭眼哈欠并出现枕头',
            '抱被蹲下', '坐姿展开被子', '坐着盖好腿', '开心闭眼拉被子',
            '往枕头后仰', '躺倒闭眼', '枕好枕头微笑', '熟睡飘出第 1 个 z',
            'z Z 轻吸', '红脸 z Z', 'z Z Z 轻呼', 'Z 变淡上飘衔接循环',
        ),
        enter_frames=tuple(range(0, 12)),
        enter_frame_ms=250,
        loop_frames=(12, 13, 14, 15),
        loop_frame_ms=700,
        wake_frame_ms=140,
        version='2.0.0',
    ),
    'review': SleepProfile(
        name='xiaoxi_sleep_20frames_review',
        outfit='review',
        aliases=('review', 'study'),
        cols=5,
        rows=4,
        frame_count=20,
        cell_w=224,
        cell_h=224,
        baseline_y=220,
        safe_margin_x=4,
        safe_margin_top=4,
        sheet_name='xiaoxi_sleep_review_sheet.png',
        file_prefix='review_',
        out_subdir='review',
        default_src=Path('C:/Users/ASUS/Desktop/1/xiaoxi_sleep_20frames_review_src.png'),
        labels=(
            '戴眼镜穿奶白针织马甲站立（拿平板）', '半眯眼扶镜框', '摘下圆眼镜', '手持眼镜犯困', '蹲下将眼镜放在枕头旁',
            '解开奶白针织马甲', '滑下双肩', '脱出马甲露出白衬衫', '双手拿住脱下的马甲', '叠好放在眼镜与枕头旁并打哈欠',
            '抱出薄荷色叠被', '蹲到枕头旁', '展开被子', '盖住双腿', '开心闭眼把被子拉到胸口',
            '向枕头后仰', '躺好闭眼微笑', '轻鼾 z Z', '熟睡红脸 z Z', 'z Z Z 呼气上飘衔接循环',
        ),
        enter_frames=tuple(range(0, 17)),
        enter_frame_ms=240,
        loop_frames=(17, 18, 19),
        loop_frame_ms=720,
        wake_frame_ms=100,
        min_internal_white_pixels=80,
        min_adjacent_diff_pixels=90,
        min_any_pair_diff_pixels=55,
        version='1.0.0',
        extra_manifest={
            'outfitAliases': ['review', 'study'],
            'canonicalOutfitMap': {'study': 'review', 'review': 'review'},
            'wakeFromCurrentFrame': True,
        },
    ),
}


def resolve_profile(name: str | None, cols: int | None, rows: int | None, frames: int | None) -> SleepProfile:
    """解析配置名；若未显式指定 profile 但给出 5×4/20 网格，自动命中 review。"""
    key = (name or '').strip().lower()
    if not key:
        key = 'review' if (cols, rows, frames) == (5, 4, 20) else 'sport'
    if key in PROFILES:
        return PROFILES[key]
    for profile in PROFILES.values():
        if key in profile.aliases:
            return profile
    raise SystemExit(f'未知 profile：{name}（可选：{", ".join(PROFILES)}）')


def remove_boundary_debris(cell: np.ndarray, max_area_ratio: float = 0.08) -> np.ndarray:
    """清除切片边界上来自相邻格的小块残留（如相邻帧的眼镜腿/Z 字边缘），保留主体与格内独立小元素。"""
    out = cell.copy()
    h, w = out.shape[:2]
    solid = out[..., 3] > 0
    total = int(solid.sum())
    if total == 0:
        return out
    visited = np.zeros((h, w), dtype=bool)
    limit = max(12, int(total * max_area_ratio))
    for sy in range(h):
        for sx in range(w):
            if not solid[sy, sx] or visited[sy, sx]:
                continue
            q: deque[tuple[int, int]] = deque([(sy, sx)])
            visited[sy, sx] = True
            pixels: list[tuple[int, int]] = []
            touches_edge = False
            while q:
                y, x = q.popleft()
                pixels.append((y, x))
                if y == 0 or y == h - 1 or x == 0 or x == w - 1:
                    touches_edge = True
                for ny in range(max(0, y - 1), min(h, y + 2)):
                    for nx in range(max(0, x - 1), min(w, x + 2)):
                        if solid[ny, nx] and not visited[ny, nx]:
                            visited[ny, nx] = True
                            q.append((ny, nx))
            if touches_edge and len(pixels) < limit:
                ys, xs = zip(*pixels)
                out[list(ys), list(xs), 3] = 0
    return clean_low_alpha_noise(out)


def clean_low_alpha_noise(rgba: np.ndarray) -> np.ndarray:
    """统一清理低 alpha 杂点、孤立像素与 5×5 内不足 4 像素的微小噪点（不动 Z 字/眼睛高光等真实细节）。"""
    out = rgba.copy()
    h, w = out.shape[:2]
    alpha = out[..., 3].astype(np.int16)
    alpha[alpha < ALPHA_THRESHOLD] = 0

    for _ in range(2):
        solid = (alpha > 0).astype(np.int16)
        neighbor = np.zeros_like(solid)
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                if dy == 0 and dx == 0:
                    continue
                ys = slice(max(0, dy), h + min(0, dy))
                xs = slice(max(0, dx), w + min(0, dx))
                yd = slice(max(0, -dy), h + min(0, -dy))
                xd = slice(max(0, -dx), w + min(0, -dx))
                neighbor[yd, xd] += solid[ys, xs]
        isolated = (alpha > 0) & (neighbor <= 1)
        alpha[isolated] = 0

    solid = (alpha > 0).astype(np.int16)
    padded = np.pad(solid, 2)
    count5 = np.zeros_like(solid)
    for dy in range(-2, 3):
        for dx in range(-2, 3):
            count5 += padded[2 + dy:2 + dy + h, 2 + dx:2 + dx + w]
    speck = (alpha > 0) & (count5 < 4)
    alpha[speck] = 0
    out[..., 3] = np.clip(alpha, 0, 255).astype(np.uint8)
    return out


def remove_white_background(rgb: np.ndarray) -> np.ndarray:
    """从画布四边泛洪去掉与边缘连通的近白背景，返回 RGBA (uint8)。"""
    h, w, _ = rgb.shape
    arr = rgb.astype(np.int16)
    min_c = arr.min(axis=2)
    max_c = arr.max(axis=2)
    chroma = max_c - min_c
    candidate = (min_c >= BG_MIN_CHANNEL) & (chroma <= BG_MAX_CHROMA)
    # 源图最外圈常带轻微暖色/底色描边，固定按背景清理（素材网格四周本身有透明留白）。
    b = OUTER_BAND_PX
    candidate[:b, :] = True
    candidate[-b:, :] = True
    candidate[:, :b] = True
    candidate[:, -b:] = True

    bg = np.zeros((h, w), dtype=bool)
    dq: deque[tuple[int, int]] = deque()
    for x in range(w):
        for y in (0, h - 1):
            if candidate[y, x] and not bg[y, x]:
                bg[y, x] = True
                dq.append((y, x))
    for y in range(h):
        for x in (0, w - 1):
            if candidate[y, x] and not bg[y, x]:
                bg[y, x] = True
                dq.append((y, x))
    while dq:
        y, x = dq.popleft()
        if y > 0 and candidate[y - 1, x] and not bg[y - 1, x]:
            bg[y - 1, x] = True
            dq.append((y - 1, x))
        if y + 1 < h and candidate[y + 1, x] and not bg[y + 1, x]:
            bg[y + 1, x] = True
            dq.append((y + 1, x))
        if x > 0 and candidate[y, x - 1] and not bg[y, x - 1]:
            bg[y, x - 1] = True
            dq.append((y, x - 1))
        if x + 1 < w and candidate[y, x + 1] and not bg[y, x + 1]:
            bg[y, x + 1] = True
            dq.append((y, x + 1))

    alpha = np.where(bg, 0.0, 1.0)

    # 边界 1px 羽化：只处理与背景相邻、亮度较高且低彩度的前景像素（深色描边保持全不透明）。
    neighbor_bg = np.zeros((h, w), dtype=bool)
    neighbor_bg[1:, :] |= bg[:-1, :]
    neighbor_bg[:-1, :] |= bg[1:, :]
    neighbor_bg[:, 1:] |= bg[:, :-1]
    neighbor_bg[:, :-1] |= bg[:, 1:]
    edge = (~bg) & neighbor_bg
    soft = edge & (min_c >= BG_FEATHER_FLOOR) & (chroma <= 48)
    if soft.any():
        factor = np.clip((BG_MIN_CHANNEL - min_c) / float(BG_MIN_CHANNEL - BG_FEATHER_FLOOR), 0.0, 1.0)
        alpha = np.where(soft, np.maximum(factor, 0.15), alpha)

    out = np.empty((h, w, 4), dtype=np.uint8)
    out[..., :3] = rgb
    out[..., 3] = np.round(np.clip(alpha, 0.0, 1.0) * 255.0).astype(np.uint8)
    return clean_low_alpha_noise(out)


def load_source_rgba(src: Path) -> tuple[np.ndarray, str]:
    """读取源图：RGBA 真透明素材直接沿用 alpha；RGB/近白底素材走四边泛洪去背。"""
    im = Image.open(src)
    has_alpha_band = im.mode in ('RGBA', 'LA') or (im.mode == 'P' and 'transparency' in im.info)
    if has_alpha_band:
        rgba = np.asarray(im.convert('RGBA')).astype(np.uint8)
        transparent_ratio = float((rgba[..., 3] < 250).mean())
        if transparent_ratio > 0.02:
            return clean_low_alpha_noise(rgba), 'rgba-transparent'
    rgb = np.asarray(im.convert('RGB')).astype(np.uint8)
    return remove_white_background(rgb), 'flood-fill-near-white'


def alpha_bbox(rgba: np.ndarray) -> tuple[int, int, int, int] | None:
    ys, xs = np.where(rgba[..., 3] > 0)
    if len(xs) == 0:
        return None
    return int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())


def resize_rgba_premultiplied(cell: np.ndarray, new_w: int, new_h: int) -> np.ndarray:
    """预乘 alpha 的 LANCZOS 缩放：透明区域 RGB 不参与插值，避免角色边缘出现白边/黑边。"""
    arr = cell.astype(np.float32)
    a = arr[..., 3:4] / 255.0
    channels = [
        arr[..., 0] * a[..., 0],
        arr[..., 1] * a[..., 0],
        arr[..., 2] * a[..., 0],
        arr[..., 3],
    ]
    resized = [
        np.asarray(Image.fromarray(ch, mode='F').resize((new_w, new_h), Image.Resampling.LANCZOS), dtype=np.float32)
        for ch in channels
    ]
    alpha = np.clip(resized[3], 0.0, 255.0)
    rgb = np.zeros((new_h, new_w, 3), dtype=np.float32)
    mask = alpha > 0.5
    if mask.any():
        norm = alpha[mask, None] / 255.0
        rgb[mask] = np.clip(np.stack([resized[0], resized[1], resized[2]], axis=-1)[mask] / norm, 0.0, 255.0)
    out = np.zeros((new_h, new_w, 4), dtype=np.uint8)
    out[..., :3] = np.round(rgb).astype(np.uint8)
    out[..., 3] = np.round(alpha).astype(np.uint8)
    out[..., 3][out[..., 3] < ALPHA_THRESHOLD] = 0
    return out


def slice_source_cells(rgba: np.ndarray, cols: int, rows: int) -> list[np.ndarray]:
    """按 cols × rows 固定网格切片；用比例边界支持 1120×895 这类不能整除行数的源图。"""
    h, w = rgba.shape[:2]
    if h <= 0 or w <= 0:
        raise RuntimeError('源图尺寸为空')
    min_cell = min(w / cols, h / rows)
    if min_cell < 32:
        raise RuntimeError(f'源图单格尺寸过小：{w / cols:.1f}×{h / rows:.1f}')
    cells: list[np.ndarray] = []
    for r in range(rows):
        y0 = int(round(r * h / rows))
        y1 = int(round((r + 1) * h / rows))
        for c in range(cols):
            x0 = int(round(c * w / cols))
            x1 = int(round((c + 1) * w / cols))
            cells.append(rgba[y0:y1, x0:x1])
    return cells


def build_cells(
    source_cells: list[np.ndarray],
    profile: SleepProfile,
    cols: int,
    rows: int,
    frame_count: int,
) -> tuple[list[np.ndarray], float]:
    """全部帧统一全局缩放 + 逐帧内容底边对齐 baselineY、水平居中于单格中线。"""
    if len(source_cells) != frame_count:
        raise RuntimeError(f'切片数量不符：{len(source_cells)} != {frame_count}')

    crops: list[np.ndarray] = []
    max_w = 0
    max_h = 0
    for idx, region in enumerate(source_cells):
        bbox = alpha_bbox(region)
        if bbox is None:
            raise RuntimeError(f'第 {idx} 帧为空')
        x0, y0, x1, y1 = bbox
        crop = region[y0:y1 + 1, x0:x1 + 1]
        crops.append(crop)
        max_h = max(max_h, crop.shape[0])
        max_w = max(max_w, crop.shape[1])

    avail_w = profile.cell_w - 2 * profile.safe_margin_x
    avail_h = profile.baseline_y - profile.safe_margin_top + 1
    scale = min(avail_w / float(max_w), avail_h / float(max_h), 2.0)
    target_center_x = profile.cell_w / 2.0

    cells: list[np.ndarray] = []
    for idx, crop in enumerate(crops):
        ch, cw = crop.shape[:2]
        sw = max(1, int(math.floor(cw * scale)))
        sh = max(1, int(math.floor(ch * scale)))
        sw = min(sw, avail_w)
        sh = min(sh, avail_h)
        scaled = resize_rgba_premultiplied(crop, sw, sh)
        bbox = alpha_bbox(scaled)
        if bbox is None:
            raise RuntimeError(f'第 {idx} 帧缩放后为空')
        bx0, by0, bx1, by1 = bbox
        content = scaled[by0:by1 + 1, bx0:bx1 + 1]
        h, w = content.shape[:2]
        dst_x0 = int(round(target_center_x - w / 2.0))
        dst_y0 = profile.baseline_y - h + 1
        if dst_x0 < 0 or dst_x0 + w > profile.cell_w:
            raise RuntimeError(f'帧 {idx} 内容水平越界：dst_x0={dst_x0} w={w}')
        if dst_y0 < 0 or dst_y0 + h > profile.baseline_y + 1:
            raise RuntimeError(f'帧 {idx} 内容垂直越界：dst_y0={dst_y0} h={h}')
        cell = np.zeros((profile.cell_h, profile.cell_w, 4), dtype=np.uint8)
        cell[dst_y0:dst_y0 + h, dst_x0:dst_x0 + w] = content
        cells.append(cell)
    return cells, scale


def validate(cells: list[np.ndarray], profile: SleepProfile, cols: int, frame_count: int) -> dict:
    """构建期自检：尺寸、透明角、基线、居中、白底清理与内部白色保留、低 alpha 杂点、帧间差异。"""
    if len(cells) != frame_count:
        raise RuntimeError(f'帧数不符：{len(cells)} != {frame_count}')
    center_x = profile.cell_w / 2.0

    report: dict = {'frames': []}
    for idx, cell in enumerate(cells):
        alpha = cell[..., 3]
        ys, xs = np.where(alpha > 0)
        if len(xs) == 0:
            raise RuntimeError(f'帧 {idx} 为空')
        bottom = int(ys.max())
        if bottom != profile.baseline_y:
            raise RuntimeError(f'帧 {idx} 基线不符：{bottom} != {profile.baseline_y}')
        corners = [
            int(alpha[0, 0]), int(alpha[0, profile.cell_w - 1]),
            int(alpha[profile.cell_h - 1, 0]), int(alpha[profile.cell_h - 1, profile.cell_w - 1]),
        ]
        if any(corners):
            raise RuntimeError(f'帧 {idx} 四角未透明：{corners}')
        rgb = cell[..., :3].astype(np.int16)
        min_c = rgb.min(axis=2)
        chroma = rgb.max(axis=2) - min_c
        internal_white = int(((alpha >= 240) & (min_c >= 215) & (chroma <= 30)).sum())
        if internal_white < profile.min_internal_white_pixels:
            raise RuntimeError(f'帧 {idx} 内部白色疑似被误删：{internal_white}')
        low_alpha_noise = int(((alpha > 0) & (alpha < ALPHA_THRESHOLD)).sum())
        if low_alpha_noise:
            raise RuntimeError(f'帧 {idx} 残留低 alpha 杂点：{low_alpha_noise}')
        x0, x1 = int(xs.min()), int(xs.max())
        y0, y1 = int(ys.min()), bottom
        center_offset = round((x0 + x1) / 2.0 - center_x, 3)
        if abs(center_offset) > 1.0:
            raise RuntimeError(f'帧 {idx} 未水平居中：offset={center_offset}')
        report['frames'].append({
            'index': idx,
            'col': idx % cols,
            'row': idx // cols,
            'x': (idx % cols) * profile.cell_w,
            'y': (idx // cols) * profile.cell_h,
            'opaquePixels': int((alpha > ALPHA_THRESHOLD).sum()),
            'transparentRatio': round(float((alpha == 0).mean()), 4),
            'contentBBox': {'x0': x0, 'y0': y0, 'x1': x1, 'y1': y1},
            'contentHeight': int(y1 - y0 + 1),
            'contentWidth': int(x1 - x0 + 1),
            'centerOffsetX': center_offset,
            'baselineY': bottom,
            'internalWhitePixels': internal_white,
        })

    # 帧间差异（任意两帧 alpha/RGB 明显不同，避免重复帧导致“假动画”）
    diffs = []
    for i in range(frame_count):
        for j in range(i + 1, frame_count):
            a = cells[i].astype(np.int16)
            b = cells[j].astype(np.int16)
            changed = int(((np.abs(a[..., 3] - b[..., 3]) > 32) | (np.abs(a[..., :3] - b[..., :3]).max(axis=2) > 32)).sum())
            diffs.append({'pair': [i, j], 'changedPixels': changed})
            if changed < profile.min_any_pair_diff_pixels:
                raise RuntimeError(f'帧 {i} 与帧 {j} 过于相似：{changed}')
    adjacent = [
        next(d['changedPixels'] for d in diffs if d['pair'] == [i, i + 1]) for i in range(frame_count - 1)
    ]
    if any(n < profile.min_adjacent_diff_pixels for n in adjacent):
        raise RuntimeError(f'相邻帧差异过小：{adjacent}')
    report['minPairDiffPixels'] = min(d['changedPixels'] for d in diffs)
    report['adjacentDiffPixels'] = adjacent
    report['standingFrameContentHeight'] = report['frames'][0]['contentHeight']
    return report


def build_profile(
    profile: SleepProfile,
    src: Path | None = None,
    out_dir: Path | None = None,
    cols: int | None = None,
    rows: int | None = None,
    frames: int | None = None,
) -> dict:
    cols = cols or profile.cols
    rows = rows or profile.rows
    frame_count = frames or (cols * rows if (cols != profile.cols or rows != profile.rows) else profile.frame_count)
    if cols * rows != frame_count:
        raise RuntimeError(f'网格与帧数不符：{cols}×{rows} != {frame_count}')
    if len(profile.labels) != frame_count:
        labels = tuple(profile.labels[:frame_count]) + tuple(f'frame {i}' for i in range(len(profile.labels), frame_count))
    else:
        labels = profile.labels

    src = src or profile.default_src
    if out_dir is None:
        out_dir = DEFAULT_OUT_ROOT / profile.out_subdir if profile.out_subdir else DEFAULT_OUT_ROOT

    rgba, source_kind = load_source_rgba(src)
    source_cells = [remove_boundary_debris(cell) for cell in slice_source_cells(rgba, cols, rows)]
    cells, scale = build_cells(source_cells, profile, cols, rows, frame_count)
    report = validate(cells, profile, cols, frame_count)

    out_dir.mkdir(parents=True, exist_ok=True)
    sheet = np.zeros((profile.cell_h * rows, profile.cell_w * cols, 4), dtype=np.uint8)
    for idx, cell in enumerate(cells):
        r, c = divmod(idx, cols)
        sheet[r * profile.cell_h:(r + 1) * profile.cell_h, c * profile.cell_w:(c + 1) * profile.cell_w] = cell
        Image.fromarray(cell, mode='RGBA').save(out_dir / f'{profile.file_prefix}{idx}.png', optimize=True)
    Image.fromarray(sheet, mode='RGBA').save(out_dir / profile.sheet_name, optimize=True)

    enter_frames = list(profile.enter_frames)
    last_enter = enter_frames[-1]
    wake_order = list(range(last_enter, -1, -1))
    timing_ms = {
        'enterFrames': enter_frames,
        'enterFrameMs': profile.enter_frame_ms,
        'enterTotalMs': len(enter_frames) * profile.enter_frame_ms,
        'loopFrames': list(profile.loop_frames),
        'loopFrameMs': profile.loop_frame_ms,
        'loopTotalMs': len(profile.loop_frames) * profile.loop_frame_ms,
        'wakeFrameMs': profile.wake_frame_ms,
        'wakeOrder': wake_order,
        'wakeTotalMs': len(wake_order) * profile.wake_frame_ms,
    }
    if profile.extra_manifest.get('wakeFromCurrentFrame'):
        timing_ms['wakeMode'] = 'from-current-frame'
        timing_ms['wakeOrder'] = list(range(frame_count - 1, -1, -1))
        timing_ms['wakeTotalMs'] = frame_count * profile.wake_frame_ms
        timing_ms['wakeFromLastEnterTotalMs'] = len(wake_order) * profile.wake_frame_ms
    standing_height = report['standingFrameContentHeight']
    draw_height_ratio = round((176 / 200) * (profile.cell_h / float(standing_height)), 6)

    manifest = {
        'name': profile.name,
        'version': profile.version,
        'outfit': profile.outfit,
        'sheet': profile.sheet_name,
        'sheetSize': {'w': profile.cell_w * cols, 'h': profile.cell_h * rows},
        'cellSize': {'w': profile.cell_w, 'h': profile.cell_h},
        'columns': cols,
        'rows': rows,
        'frameCount': frame_count,
        'baselineY': profile.baseline_y,
        'anchor': {'x': 0.5, 'y': 1.0},
        'background': 'transparent RGBA PNG (alpha source or flood-fill from borders only)',
        'source': {
            'file': src.name,
            'kind': source_kind,
            'grid': f'{cols}x{rows}',
            'uniformScale': round(float(scale), 6),
        },
        'standingFrameContentHeight': standing_height,
        'drawHeightRatio': draw_height_ratio,
        'drawHeightRatioCalibration': 'idle visible height 176/200 = 0.88 * visualSize at frame 0',
        'frames': [
            {
                'index': i,
                'file': f'{profile.file_prefix}{i}.png',
                'col': i % cols,
                'row': i // cols,
                'x': (i % cols) * profile.cell_w,
                'y': (i // cols) * profile.cell_h,
                'label': labels[i],
            }
            for i in range(frame_count)
        ],
        'timingMs': timing_ms,
        'validation': report,
    }
    manifest.update(profile.extra_manifest)
    (out_dir / 'manifest.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    return manifest


def build(src: Path, out_dir: Path | None = None) -> dict:
    """兼容旧入口：默认按 sport 配置生成。"""
    return build_profile(PROFILES['sport'], src=src, out_dir=out_dir)


def main() -> None:
    parser = argparse.ArgumentParser(description='小析睡觉模式雪碧图去背、缩放并归一化（sport 4×4 / review 5×4）')
    parser.add_argument('--profile', choices=[*PROFILES, 'study'], default=None,
                        help='配置名：sport（默认，16 帧 4×4）或 review/study（20 帧 5×4）')
    parser.add_argument('--src', type=Path, default=None, help='原始素材路径（默认使用所选 profile 的 DEFAULT_SRC）')
    parser.add_argument('--out', type=Path, default=None, help='输出目录（默认使用所选 profile 的输出目录）')
    parser.add_argument('--cols', type=int, default=None, help='覆盖列数（review 为 5）')
    parser.add_argument('--rows', type=int, default=None, help='覆盖行数（review 为 4）')
    parser.add_argument('--frames', type=int, default=None, help='覆盖帧数（review 为 20）')
    args = parser.parse_args()
    profile = resolve_profile(args.profile, args.cols, args.rows, args.frames)
    manifest = build_profile(profile, args.src, args.out, args.cols, args.rows, args.frames)
    v = manifest['validation']
    print(f"profile={profile.name} sheet: {manifest['sheetSize']['w']}x{manifest['sheetSize']['h']} "
          f"cell: {manifest['cellSize']['w']}x{manifest['cellSize']['h']} "
          f"scale={manifest['source']['uniformScale']} kind={manifest['source']['kind']}")
    for f in v['frames']:
        print(f"frame {f['index']:2d}: opaque={f['opaquePixels']:6d} transparent={f['transparentRatio']:.3f} "
              f"bbox={f['contentBBox']} h={f['contentHeight']} baseline={f['baselineY']} "
              f"centerDx={f['centerOffsetX']} internalWhite={f['internalWhitePixels']}")
    print('adjacentDiffPixels:', v['adjacentDiffPixels'])
    print('minPairDiff:', v['minPairDiffPixels'], 'standingContentHeight:', v['standingFrameContentHeight'],
          'drawHeightRatio:', manifest['drawHeightRatio'])
    print('ALL_OK')


if __name__ == '__main__':
    main()

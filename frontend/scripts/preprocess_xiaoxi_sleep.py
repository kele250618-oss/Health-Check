#!/usr/bin/env python3
"""小析桌宠「休息 / 睡觉模式」8 帧雪碧图预处理脚本（PIL + numpy）。

输入：`C:/Users/ASUS/Desktop/1/xiaoxi_sleep_8frames.jpg`（可用 --src 覆盖）
     原图 1344×756、4 列 × 2 行、纯白背景（实际内容行/列与名义 336×378 网格并不完全对齐，
     脚本按去背后的白色间隙自动识别 4 列 × 2 行区域，再把每帧归一化到统一的 336×378 画布）。
输出：`frontend/public/assets/sleep/xiaoxi_sleep_sheet.png`（1344×756 RGBA，4×2 规范网格）
      `frontend/public/assets/sleep/sleep_0.png` ~ `sleep_7.png`（336×378 RGBA 单帧）
      `frontend/public/assets/sleep/manifest.json`（帧坐标、两段式时序与校验统计）

处理规则：
1. 仅从画布四边泛洪去除与边缘连通的近白背景（min(R,G,B) ≥ 236 且通道极差 ≤ 16），
   角色白色短裤、袜子、枕头、被子边缘与高光被深色描边包围，不会被误删；
2. 与背景相邻的浅色前景边缘按亮度做 1px 柔和羽化，并清理孤立 JPEG 噪点；
3. 8 帧统一画布 336×378，全部帧共用同一水平偏移（以第 0 帧 alpha 加权重心对齐画布中线 x=168），
   保留插画师原始的帧间相对位置；垂直方向把每帧内容底边对齐基线 y=370，保证站立/坐姿/躺姿
   的脚底与枕头被子落在同一地面线，切帧无位移抖动；
4. 帧序按从左到右、从上到下编号 0..7：
   0 抱被站立微笑 → 1 困倦打哈欠枕头出现 → 2 坐上枕头铺开被子 → 3 闭眼拉好被子 → 4 往枕头躺倒
   → 5 闭眼微笑飘 1 个 Z → 6 熟睡吸气 3 个 ZZZ → 7 熟睡呼气 ZZZ 变淡上飘。
"""

from __future__ import annotations

import argparse
import json
from collections import deque
from pathlib import Path

import numpy as np
from PIL import Image

CELL_W = 336
CELL_H = 378
COLS = 4
ROWS = 2
FRAME_COUNT = COLS * ROWS
BASELINE_Y = 370  # 内容底边基线（画布高 378，底部保留 8px 安全边距）
TARGET_CENTER_X = CELL_W / 2.0

BG_MIN_CHANNEL = 236
BG_MAX_CHROMA = 16
BG_FEATHER_FLOOR = 196
ALPHA_THRESHOLD = 24

ENTER_FRAMES = [0, 1, 2, 3, 4]
ENTER_FRAME_MS = 520
LOOP_FRAMES = [5, 6, 7]
LOOP_FRAME_MS = 800
WAKE_FRAME_MS = 250

DEFAULT_SRC = Path('C:/Users/ASUS/Desktop/1/xiaoxi_sleep_8frames.jpg')
DEFAULT_OUT = Path(__file__).resolve().parent.parent / 'public' / 'assets' / 'sleep'


def remove_white_background(rgb: np.ndarray) -> np.ndarray:
    """从画布四边泛洪去掉与边缘连通的近白背景，返回 RGBA (uint8)。"""
    h, w, _ = rgb.shape
    arr = rgb.astype(np.int16)
    min_c = arr.min(axis=2)
    max_c = arr.max(axis=2)
    chroma = max_c - min_c
    candidate = (min_c >= BG_MIN_CHANNEL) & (chroma <= BG_MAX_CHROMA)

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

    # 清理孤立 JPEG 噪点（8 邻域无其他前景的孤立像素）。
    solid = alpha > 0.5
    neighbor_solid = np.zeros((h, w), dtype=np.int16)
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            if dy == 0 and dx == 0:
                continue
            ys = slice(max(0, dy), h + min(0, dy))
            xs = slice(max(0, dx), w + min(0, dx))
            yd = slice(max(0, -dy), h + min(0, -dy))
            xd = slice(max(0, -dx), w + min(0, -dx))
            neighbor_solid[yd, xd] += solid[ys, xs].astype(np.int16)
    isolated = solid & (neighbor_solid == 0)
    alpha = np.where(isolated, 0.0, alpha)

    out = np.empty((h, w, 4), dtype=np.uint8)
    out[..., :3] = rgb
    out[..., 3] = np.round(np.clip(alpha, 0.0, 1.0) * 255.0).astype(np.uint8)
    return out


def axis_runs(mask: np.ndarray) -> list[tuple[int, int]]:
    """返回布尔投影中连续 True 的区间 [(start, end_inclusive), ...]。"""
    runs: list[tuple[int, int]] = []
    start: int | None = None
    for i, has in enumerate(mask):
        if has and start is None:
            start = i
        elif not has and start is not None:
            runs.append((start, i - 1))
            start = None
    if start is not None:
        runs.append((start, len(mask) - 1))
    return runs


def locate_grid(rgba: np.ndarray) -> tuple[list[tuple[int, int]], list[tuple[int, int]]]:
    """按去背后非透明像素的投影间隙识别 4 列 × 2 行区域。"""
    opaque = rgba[..., 3] > ALPHA_THRESHOLD
    col_runs = axis_runs(opaque.any(axis=0))
    row_runs = axis_runs(opaque.any(axis=1))
    if len(col_runs) != COLS or len(row_runs) != ROWS:
        raise RuntimeError(f'网格识别失败：列 {len(col_runs)} 行 {len(row_runs)}（期望 {COLS}×{ROWS}）')
    return col_runs, row_runs


def build_cells(rgba: np.ndarray) -> list[np.ndarray]:
    """切出 8 帧并归一化到 336×378（共产水平偏移 + 逐帧底边对齐基线）。"""
    col_runs, row_runs = locate_grid(rgba)

    # 逐帧最低 1 字：计算第 0 帧 alpha 加权重心，得到 8 帧共用的水平平移量。
    x0, x1 = col_runs[0]
    y0, y1 = row_runs[0]
    region0 = rgba[y0:y1 + 1, x0:x1 + 1]
    a0 = region0[..., 3].astype(np.float64)
    ys, xs = np.where(a0 > ALPHA_THRESHOLD)
    weights = a0[ys, xs]
    centroid_rel_x = float((xs * weights).sum() / weights.sum())
    shift_x = int(round(TARGET_CENTER_X - centroid_rel_x))

    cells: list[np.ndarray] = []
    for ry0, ry1 in row_runs:
        for cx0, cx1 in col_runs:
            region = rgba[ry0:ry1 + 1, cx0:cx1 + 1]
            opaque = region[..., 3] > 0
            ys, xs = np.where(opaque)
            if len(xs) == 0:
                raise RuntimeError('存在空帧')
            left, right = int(xs.min()), int(xs.max())
            top, bottom = int(ys.min()), int(ys.max())
            content = region[top:bottom + 1, left:right + 1]
            h, w, _ = content.shape
            dst_x0 = left + shift_x
            dst_y0 = BASELINE_Y - h + 1  # 末行非透明像素落在 y = BASELINE_Y
            if dst_x0 < 0 or dst_x0 + w > CELL_W:
                raise RuntimeError(f'帧内容水平越界：dst_x0={dst_x0} w={w}')
            if dst_y0 < 0 or dst_y0 + h > BASELINE_Y + 1:
                raise RuntimeError(f'帧内容垂直越界：dst_y0={dst_y0} h={h}')
            cell = np.zeros((CELL_H, CELL_W, 4), dtype=np.uint8)
            cell[dst_y0:dst_y0 + h, dst_x0:dst_x0 + w] = content
            cells.append(cell)
    return cells


def validate(cells: list[np.ndarray]) -> dict:
    """构建期自检：尺寸、透明角、基线、白底清理与内部白色保留、帧间差异。"""
    if len(cells) != FRAME_COUNT:
        raise RuntimeError(f'帧数不符：{len(cells)}')

    report: dict = {'frames': []}
    for idx, cell in enumerate(cells):
        alpha = cell[..., 3]
        ys, xs = np.where(alpha > 0)
        if len(xs) == 0:
            raise RuntimeError(f'帧 {idx} 为空')
        bottom = int(ys.max())
        if bottom != BASELINE_Y:
            raise RuntimeError(f'帧 {idx} 基线不符：{bottom} != {BASELINE_Y}')
        corners = [int(alpha[0, 0]), int(alpha[0, CELL_W - 1]), int(alpha[CELL_H - 1, 0]), int(alpha[CELL_H - 1, CELL_W - 1])]
        if any(corners):
            raise RuntimeError(f'帧 {idx} 四角未透明：{corners}')
        rgb = cell[..., :3].astype(np.int16)
        min_c = rgb.min(axis=2)
        chroma = rgb.max(axis=2) - min_c
        # 不透明、低彩度、高亮像素 = 角色/枕头/被子内部白色（若泛洪误删会接近 0）
        internal_white = int(((alpha >= 240) & (min_c >= 220) & (chroma <= 26)).sum())
        if internal_white < 400:
            raise RuntimeError(f'帧 {idx} 内部白色疑似被误删：{internal_white}')
        report['frames'].append({
            'index': idx,
            'col': idx % COLS,
            'row': idx // COLS,
            'opaquePixels': int((alpha > ALPHA_THRESHOLD).sum()),
            'transparentRatio': round(float((alpha == 0).mean()), 4),
            'contentBBox': {'x0': int(xs.min()), 'y0': int(ys.min()), 'x1': int(xs.max()), 'y1': int(ys.max())},
            'baselineY': bottom,
            'internalWhitePixels': internal_white,
        })

    # 帧间差异（任意两帧 alpha/RGB 明显不同，避免重复帧导致“假动画”）
    diffs = []
    for i in range(FRAME_COUNT):
        for j in range(i + 1, FRAME_COUNT):
            a = cells[i].astype(np.int16)
            b = cells[j].astype(np.int16)
            changed = int(((np.abs(a[..., 3] - b[..., 3]) > 32) | (np.abs(a[..., :3] - b[..., :3]).max(axis=2) > 32)).sum())
            diffs.append({'pair': [i, j], 'changedPixels': changed})
            if changed < 150:
                raise RuntimeError(f'帧 {i} 与帧 {j} 过于相似：{changed}')
    report['minPairDiffPixels'] = min(d['changedPixels'] for d in diffs if d['pair'][1] - d['pair'][0] != 4)
    report['adjacentDiffPixels'] = [
        next(d['changedPixels'] for d in diffs if d['pair'] == [i, i + 1]) for i in range(FRAME_COUNT - 1)
    ]
    return report


def build(src: Path, out_dir: Path) -> dict:
    rgb = np.asarray(Image.open(src).convert('RGB'))
    if rgb.shape[1] != CELL_W * COLS or rgb.shape[0] != CELL_H * ROWS:
        raise RuntimeError(f'源图尺寸不符：{rgb.shape[1]}×{rgb.shape[0]}（期望 {CELL_W * COLS}×{CELL_H * ROWS}）')
    rgba = remove_white_background(rgb)
    cells = build_cells(rgba)
    report = validate(cells)

    out_dir.mkdir(parents=True, exist_ok=True)
    sheet = np.zeros((CELL_H * ROWS, CELL_W * COLS, 4), dtype=np.uint8)
    for idx, cell in enumerate(cells):
        r, c = divmod(idx, COLS)
        sheet[r * CELL_H:(r + 1) * CELL_H, c * CELL_W:(c + 1) * CELL_W] = cell
        Image.fromarray(cell, mode='RGBA').save(out_dir / f'sleep_{idx}.png', optimize=True)
    Image.fromarray(sheet, mode='RGBA').save(out_dir / 'xiaoxi_sleep_sheet.png', optimize=True)

    timing_ms = {
        'enterFrames': ENTER_FRAMES,
        'enterFrameMs': ENTER_FRAME_MS,
        'enterTotalMs': len(ENTER_FRAMES) * ENTER_FRAME_MS,
        'loopFrames': LOOP_FRAMES,
        'loopFrameMs': LOOP_FRAME_MS,
        'loopTotalMs': len(LOOP_FRAMES) * LOOP_FRAME_MS,
        'wakeFrameMs': WAKE_FRAME_MS,
        'wakeOrder': [4, 3, 2, 1, 0],
        'wakeTotalMs': 5 * WAKE_FRAME_MS,
    }
    manifest = {
        'name': 'xiaoxi_sleep_8frames',
        'version': '1.0.0',
        'sheet': 'xiaoxi_sleep_sheet.png',
        'sheetSize': {'w': CELL_W * COLS, 'h': CELL_H * ROWS},
        'cellSize': {'w': CELL_W, 'h': CELL_H},
        'columns': COLS,
        'rows': ROWS,
        'frameCount': FRAME_COUNT,
        'baselineY': BASELINE_Y,
        'anchor': {'x': 0.5, 'y': 1.0},
        'background': 'transparent RGBA PNG (flood-fill from borders only)',
        'frames': [
            {'index': i, 'file': f'sleep_{i}.png', 'col': i % COLS, 'row': i // COLS,
             'label': label}
            for i, label in enumerate([
                '抱被站立微笑', '困倦打哈欠枕头出现', '坐上枕头铺开被子', '闭眼拉好被子',
                '往枕头躺倒', '闭眼微笑飘 1 个 Z', '熟睡吸气 3 个 ZZZ', '熟睡呼气 ZZZ 变淡上飘',
            ])
        ],
        'timingMs': timing_ms,
        'validation': report,
    }
    (out_dir / 'manifest.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    return manifest


def main() -> None:
    parser = argparse.ArgumentParser(description='小析睡觉模式 8 帧雪碧图去白底并归一化')
    parser.add_argument('--src', type=Path, default=DEFAULT_SRC)
    parser.add_argument('--out', type=Path, default=DEFAULT_OUT)
    args = parser.parse_args()
    manifest = build(args.src, args.out)
    v = manifest['validation']
    print(f"sheet: {manifest['sheetSize']['w']}x{manifest['sheetSize']['h']} cell: {manifest['cellSize']['w']}x{manifest['cellSize']['h']}")
    for f in v['frames']:
        print(f"frame {f['index']}: opaque={f['opaquePixels']} transparent={f['transparentRatio']:.3f} "
              f"bbox={f['contentBBox']} baseline={f['baselineY']} internalWhite={f['internalWhitePixels']}")
    print('adjacentDiffPixels:', v['adjacentDiffPixels'], 'minPairDiff:', v['minPairDiffPixels'])
    print('ALL_OK')


if __name__ == '__main__':
    main()

#!/usr/bin/env python3
"""小析桌宠「运动休闲 / 补水拉伸」8 张关键帧预处理脚本（PIL + numpy）。

运行时直接使用本脚本输出的 4×2 干净关键帧雪碧图 `xiaoxi_relax_sheet.png`（1344×756 RGBA，
单格 336×378，8 帧，脚底基线 y=370，锚点 0.5/1.0）与 `manifest.json`；
旧 40 帧 RIFE 补间 WebP 因存在水瓶/手部黑块穿模与白边残影已整体弃用（不再被前端加载）。
动作连续感改由前端渲染层在每帧内叠加 60fps 呼吸/落脚缓动/侧倾余摆实现，不做 alpha 交叉淡化。

输入：`C:/Users/ASUS/Desktop/1/xiaoxi_sport_relax_8frames.jpg`（可用 --src 覆盖）
     原图 1344×756、4 列 × 2 行、纯白背景。上排 0–3 为补水段，下排 4–7 为拉伸段；
     两排水瓶与脚底基线并不完全对齐，脚本按去背景后的投影自动识别 4×2 区域，
     再把每帧归一化到统一的 336×378 画布。
输出：`frontend/public/assets/relax/xiaoxi_relax_sheet.png`（1344×756 RGBA，4×2 规范网格）
      `frontend/public/assets/relax/relax_0.png` ~ `relax_7.png`（336×378 RGBA 单帧）
      `frontend/public/assets/relax/manifest_keyframes.json`（关键帧坐标、校验统计）

处理规则：
1. 仅从画布四边泛洪去除与边缘连通的近白背景（min(R,G,B) ≥ 236 且通道极差 ≤ 16），
   保留角色白色短裤/袜子、水瓶高光及内部白色；浅色前景边缘按亮度做 1px 羽化；
2. 8 帧共用同一水平偏移（以第 0 帧 alpha 加权重心对齐画布中线 x=168），保留帧间原始
   相对位置；垂直方向逐帧把内容底边（含落地的水瓶）对齐基线 y=370，保证切帧不上下跳；
3. 帧序按从左到右、从上到下编号 0..7，完整 8 帧序列 = 补水段 → 拉伸段；
   运行时逐帧时长为 [550, 1050, 750, 700, 600, 650, 700, 600] ms（合计 5600ms），
   播完由渲染层自动结束运动休闲模式（不再无限循环）。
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
MIN_COMPONENT_PIXELS = 18

DRINK_FRAMES = [0, 1, 2, 3]
STRETCH_FRAMES = [4, 5, 6, 7]
LOOP_FRAMES = DRINK_FRAMES + STRETCH_FRAMES
# 逐帧停留时长（ms，合计 5600）：与 frontend/src/config/xiaoxiSportRelax.ts 保持一致。
FRAME_DURATIONS_MS = [550, 1050, 750, 700, 600, 650, 700, 600]
LOOP_FRAME_MS = 700
TRANSITION_MS = 200
EXIT_MS = 180
BREATH_PERIOD_MS = 3200
BREATH_AMPLITUDE = 0.01

DEFAULT_SRC = Path('C:/Users/ASUS/Desktop/1/xiaoxi_sport_relax_8frames.jpg')
DEFAULT_OUT = Path(__file__).resolve().parent.parent / 'public' / 'assets' / 'relax'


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

    # 清理孤立 JPEG 噪点（8 邻域无其他前景的孤立像素）与过小噪点连通块。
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

    # 过小连通块（JPEG 块噪点）剔除；角色、水瓶高光与水滴状动作元素均保留。
    visited = np.zeros((h, w), dtype=bool)
    for sy in range(h):
        for sx in range(w):
            if alpha[sy, sx] <= 0.5 or visited[sy, sx]:
                continue
            stack = [(sy, sx)]
            visited[sy, sx] = True
            comp: list[tuple[int, int]] = []
            while stack:
                cy, cx = stack.pop()
                comp.append((cy, cx))
                for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    ny, nx = cy + dy, cx + dx
                    if 0 <= ny < h and 0 <= nx < w and not visited[ny, nx] and alpha[ny, nx] > 0.5:
                        visited[ny, nx] = True
                        stack.append((ny, nx))
            if len(comp) < MIN_COMPONENT_PIXELS:
                for cy, cx in comp:
                    alpha[cy, cx] = 0.0

    out = np.empty((h, w, 4), dtype=np.uint8)
    out[..., :3] = rgb
    out[..., 3] = np.round(np.clip(alpha, 0.0, 1.0) * 255.0).astype(np.uint8)
    return out


def locate_grid(rgba: np.ndarray) -> tuple[list[tuple[int, int]], list[tuple[int, int]]]:
    """返回 336×378 名义网格的 4 列 × 2 行区域。

    源图的补水段有手持水瓶、拉伸段有落地水瓶，局部帧内的水瓶与角色之间存在空隙，
    全局列投影会出现 5 段，不能直接按投影间隙切分；但 8 帧内容均落在名义 336×378
    网格内（后续 validate 会校验没有贴边裁切）。因此按名义网格切分更稳定。
    """
    col_runs = [(c * CELL_W, (c + 1) * CELL_W - 1) for c in range(COLS)]
    row_runs = [(r * CELL_H, (r + 1) * CELL_H - 1) for r in range(ROWS)]
    return col_runs, row_runs


def build_cells(rgba: np.ndarray) -> list[np.ndarray]:
    """切出 8 帧并归一化到 336×378（共用水平偏移 + 逐帧底边对齐基线）。"""
    col_runs, row_runs = locate_grid(rgba)

    # 以第 0 帧 alpha 加权重心求出 8 帧共用的水平平移量，保留帧间相对位移。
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
        if xs.min() == 0 or xs.max() == CELL_W - 1 or ys.min() == 0 or ys.max() == CELL_H - 1:
            raise RuntimeError(f'帧 {idx} 内容贴边，疑似跨格裁切：bbox=({xs.min()},{ys.min()})-({xs.max()},{ys.max()})')
        rgb = cell[..., :3].astype(np.int16)
        min_c = rgb.min(axis=2)
        chroma = rgb.max(axis=2) - min_c
        # 不透明、低彩度、高亮像素 = 角色衣袜/水瓶内部白色（若泛洪误删会接近 0）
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
        Image.fromarray(cell, mode='RGBA').save(out_dir / f'relax_{idx}.png', optimize=True)
    Image.fromarray(sheet, mode='RGBA').save(out_dir / 'xiaoxi_relax_sheet.png', optimize=True)

    timing_ms = {
        'playMode': 'once',
        'loopFrames': LOOP_FRAMES,
        'loopFrameMs': LOOP_FRAME_MS,
        'loopTotalMs': sum(FRAME_DURATIONS_MS),
        'frameDurationsMs': FRAME_DURATIONS_MS,
        'transitionMs': TRANSITION_MS,
        'exitMs': EXIT_MS,
        'breathPeriodMs': BREATH_PERIOD_MS,
        'breathAmplitude': BREATH_AMPLITUDE,
        'drinkFrames': DRINK_FRAMES,
        'stretchFrames': STRETCH_FRAMES,
    }
    manifest = {
        'name': 'xiaoxi_sport_relax_8frames',
        'version': '1.2.0',
        'sheet': 'xiaoxi_relax_sheet.png',
        'sheetSize': {'w': CELL_W * COLS, 'h': CELL_H * ROWS},
        'cellSize': {'w': CELL_W, 'h': CELL_H},
        'columns': COLS,
        'rows': ROWS,
        'frameCount': FRAME_COUNT,
        'baselineY': BASELINE_Y,
        'anchor': {'x': 0.5, 'y': 1.0},
        'background': 'transparent RGBA PNG (flood-fill from borders only)',
        'frames': [
            {'index': i, 'file': f'relax_{i}.png', 'col': i % COLS, 'row': i // COLS,
             'label': label, 'phase': 'drink' if i in DRINK_FRAMES else 'stretch'}
            for i, label in enumerate([
                '运动后站立，准备补水', '拿起水瓶', '举瓶补水', '喝完收起水瓶',
                '水瓶放在脚边，双臂上举拉伸', '侧向舒展肩颈', '换侧拉伸放松', '双臂收回，放松站立',
            ])
        ],
        'timingMs': timing_ms,
        'validation': report,
    }
    (out_dir / 'manifest_keyframes.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    return manifest


def main() -> None:
    parser = argparse.ArgumentParser(description='小析运动休闲 8 帧雪碧图去白底并归一化')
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

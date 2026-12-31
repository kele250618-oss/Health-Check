#!/usr/bin/env python3
"""小析桌宠 4 套穿搭精灵图构建脚本（PIL + numpy）。

输入：`C:/Users/ASUS/Desktop/1/小析二次元三视图与走路模板/`（可用 --src 覆盖）
      `docs/evidence/xiaoxi-blink-20261231/source/`（training/review/rest 闭眼眨眼帧，可用 --blink-dir 覆盖）
输出：`frontend/public/assets/outfits/<outfitId>/spritesheet_all.png`
      `frontend/public/assets/outfits/<outfitId>/manifest.json`
      `frontend/public/assets/outfits/outfits_manifest.json`

处理规则：
1. 纯白背景用「从四边泛洪」去背，只移除与画布边缘连通的近白像素，角色内部白色（卫衣/袜子/眼白）不受影响；
   边界 1px 做柔和 alpha 羽化并做预乘 alpha 缩放，避免白边光晕。
2. 每张 4 帧 / 5 帧长图按水平非透明投影切分（允许 1~2px 细缝合并，必要时按谷值补切），每帧独立等比缩放，
   同一张源图共用一个缩放系数，保证帧间相对起伏保留且不拉伸变形。
3. 全部帧写入统一 200×200 透明画布：内容底部对齐基线 y=189（参考 PetCanvasRenderer 的 189/200 脚底基线），
   水平按 alpha 加权重心对齐 x=100（底部中心脚底锚点 anchor = {x: 0.5, y: 1.0}）。
4. 4 套服装各新增 4 帧「鼠标点击/拖拽拎起」雪碧图（小析_{运动,训练,复习,休息}装_拎起状态_4帧.jpg）：
   - 帧序固定：lifted_1 惊讶抓起 → lifted_2 悬空左晃 → lifted_3 悬空右晃 → lifted_4 闭眼乖巧悬停；
   - 与地面帧相同泛洪去白底/羽化/水平投影切分/等比缩放与 200×200 基线画布，保证换装与拎起切换比例一致；
   - 清单在 `animations.lifted.anchor` 与顶层 `anchors.lifted` 单独记录顶部抓取锚点 {x:0.5,y:0.14}；
     其余地面状态保持底部中心锚点 anchor / anchors.ground = {x:0.5,y:1.0}，两者不混用。
5. 三态统一口径（4 套完全一致）：
   - 散步 idle/walk/lifted 均为 4 帧循环：walk_r / walk_l 8fps（125ms/帧，位移驱动 12.5px/帧）、
     idle 3.5fps、lifted 8fps（frameMs 120/100/100/100）；
   - 全部帧统一 200×200 画布、底部中心锚点 {x:0.5,y:1.0} 与脚底基线 y=189，
     保证散步 ↔ 待机 ↔ 拖拽 ↔ 换装切换零跳动；`anchors.lifted` 仅记录拎起抓取点元数据。
6. 缺省方向补全与表情统一：
   - 运动装表情统一为「闭口温柔微笑」：原 4 帧呼吸眨眼图第 1/2/4 帧为张嘴开口笑，
     仅把嘴部区域用同一长图第 3 帧（闭眼闭口微笑）做 2px 羽化移植，保留原始脸型、眼距、
     呼吸起伏、平板与眨眼动作，避免跨源替换导致眨眼瞬间脸型跳变；
   - 运动装 5 帧转身过渡改用闭口掉头素材按方向重组，消除张嘴帧；
   - training/review/rest 的 walk_l 由 walk_r 4 帧水平镜像生成；
   - training/review/rest 的 idle 取 5 帧建模雪碧图第 3 帧（纯正面）：idle_1/2/4 共用该单元格
     （呼吸感由绘制层绕脚底基线做 ±1.2% 呼吸），idle_3 为同穿搭配色重绘的闭眼眨眼帧（对齐 200 格、
     仅双眼区域变化、alpha 与正面帧一致），4 套穿搭统一为「正面 → 正面 → 闭眼眨眼 → 正面」4 帧循环；
   - training/review/rest 的 bump_* / turn_* 由 5 帧建模雪碧图的左/3-4左/正/3-4右/右帧映射生成；
     sport 的 bump_* / turn_* 取两张「触碰边界掉头」4 帧图。
7. 精灵图统一为 8 列 × 4 行（1600×800 RGBA），清单记录每个状态帧的单元格坐标、帧率、帧时长与状态锚点。
"""

from __future__ import annotations

import argparse
import json
from collections import deque
from dataclasses import dataclass
from pathlib import Path

import numpy as np
from PIL import Image

CELL = 200
BASELINE_Y = 189
TARGET_CONTENT_H = 176
MAX_CONTENT_W = 188
MIN_MARGIN_X = 2
COLS = 8
ROWS = 4
BG_MIN_CHANNEL = 236
BG_MAX_CHROMA = 16
BG_FEATHER_FLOOR = 196
ALPHA_THRESHOLD = 24
TOP_MARGIN = BASELINE_Y - TARGET_CONTENT_H + 1  # 14

OUTFIT_IDS = ['sport', 'training', 'review', 'rest']
OUTFIT_LABELS = {'sport': '运动装', 'training': '训练装', 'review': '复习装', 'rest': '休息装'}

# 源文件名（位于素材目录）
SRC = {
    'idle_sport': '小析_静止状态_4帧呼吸眨眼.jpg',
    'walk_r_sport': '小析_走路姿势模板_4帧.jpg',
    'walk_l_sport': '小析_走路姿势模板_朝左_4帧.jpg',
    'bump_r2l_sport': '小析_触碰边界掉头_右转左_4帧.jpg',
    'bump_l2r_sport': '小析_触碰边界掉头_左转右_4帧.jpg',
    'walk_r_training': '小析_训练装_走路姿势模板_4帧.jpg',
    'model5_training': '小析_训练装_建模雪碧图_5帧.jpg',
    'walk_r_review': '小析_复习装_走路姿势模板_4帧.jpg',
    'model5_review': '小析_复习装_建模雪碧图_5帧.jpg',
    'walk_r_rest': '小析_休息装_走路姿势模板_4帧.jpg',
    'model5_rest': '小析_休息装_建模雪碧图_5帧.jpg',
    'lifted_sport': '小析_运动装_拎起状态_4帧.jpg',
    'lifted_training': '小析_训练装_拎起状态_4帧.jpg',
    'lifted_review': '小析_复习装_拎起状态_4帧.jpg',
    'lifted_rest': '小析_休息装_拎起状态_4帧.jpg',
}

# 闭眼眨眼帧（training/review/rest 来源：由各自建模正面帧按同一闭眼样式重绘、对齐到 200×200 规范画布）。
BLINK_SRC = {
    'training': 'blink_training.png',
    'review': 'blink_review.png',
    'rest': 'blink_rest.png',
}
REPO_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_BLINK_DIR = REPO_ROOT / 'docs' / 'evidence' / 'xiaoxi-blink-20261231' / 'source'
ASSET_VERSION = '2.2.0'

TURN_FRAME_MS = [160, 130, 110, 120]  # bump_*_brake → bump_*_pivot → turn_front → turn_*
WALK_FPS = 8
IDLE_FPS = 3.5
TURN_FPS = 9
LIFTED_FPS = 8
LIFTED_FRAME_MS = [120, 100, 100, 100]
GROUND_ANCHOR = {'x': 0.5, 'y': 1.0}
LIFTED_ANCHOR = {'x': 0.5, 'y': 0.14}


@dataclass
class SheetFrames:
    """一张长图切出的多帧（每帧为紧裁后的 RGBA 数组）。"""

    name: str
    frames: list[np.ndarray]


# ---------------------------------------------------------------------------
# 去背与切分
# ---------------------------------------------------------------------------

def remove_white_background(rgb: np.ndarray) -> np.ndarray:
    """从画布四边泛洪去掉与边缘连通的近白背景，返回 RGBA (uint8)。

    - 仅当像素足够接近白色（min(R,G,B) >= 236 且通道极差 <= 16）才视为背景候选；
    - 只删除与边缘连通的候选像素，角色内部被深色描边包围的白色（卫衣/袜子/眼白/高光）不会被误扣；
    - 与背景相邻的前景边界像素按亮度做 1px 柔和羽化，降低 JPEG 压缩造成的白边锯齿。
    """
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

    # 边界 1px 羽化：仅处理与背景相邻、亮度较高且低彩度的前景像素（深色描边保持全不透明）。
    neighbor_bg = np.zeros((h, w), dtype=bool)
    neighbor_bg[1:, :] |= bg[:-1, :]
    neighbor_bg[:-1, :] |= bg[1:, :]
    neighbor_bg[:, 1:] |= bg[:, :-1]
    neighbor_bg[:, :-1] |= bg[:, 1:]
    edge = (~bg) & neighbor_bg
    soft = edge & (min_c >= BG_FEATHER_FLOOR) & (chroma <= 48)
    if soft.any():
        # min_c 从 236（白）→196（浅灰/浅色边）线性映射到 alpha 0 → 1
        factor = np.clip((BG_MIN_CHANNEL - min_c) / float(BG_MIN_CHANNEL - BG_FEATHER_FLOOR), 0.0, 1.0)
        alpha = np.where(soft, np.maximum(factor, 0.15), alpha)

    # 清理孤立小噪点（远离主体的 JPEG 杂点）：仅移除 alpha>0 且 8 邻域无其他前景的孤立像素。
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


def split_runs(column_counts: np.ndarray, expected: int) -> list[tuple[int, int]]:
    """按水平投影切分长图。

    1. 先按「非透明列」连续区间切分，并合并 ≤2px 的细缝（例如两帧头发/指尖几乎相接）；
    2. 按各区间宽度占比把期望帧数分摊到每个区间（每区间至少 1 帧）；
    3. 需要在一个区间内切成 k 帧时，按等分位置 target = a + L*j/k 在 ±35% 帧宽窗口内取投影谷值作为切点，
       避免「三帧黏连取中点正好切在中间那帧身上」的错误。
    """
    width = len(column_counts)
    runs: list[list[int]] = []
    start: int | None = None
    for x in range(width):
        has = column_counts[x] > 0
        if has and start is None:
            start = x
        elif not has and start is not None:
            runs.append([start, x - 1])
            start = None
    if start is not None:
        runs.append([start, width - 1])

    merged: list[list[int]] = []
    for run in runs:
        if merged and run[0] - merged[-1][1] - 1 <= 2:
            merged[-1][1] = run[1]
        else:
            merged.append(run[:])

    # 按宽度占比分摊期望帧数
    widths = [b - a + 1 for a, b in merged]
    total = float(sum(widths))
    alloc = [max(1, int(round(w * expected / total))) for w in widths]
    while sum(alloc) < expected:
        i = max(range(len(merged)), key=lambda k: widths[k] / alloc[k])
        alloc[i] += 1
    while sum(alloc) > expected:
        candidates = [k for k in range(len(merged)) if alloc[k] > 1]
        if not candidates:
            raise RuntimeError('无法把帧数分摊到投影区间')
        i = min(candidates, key=lambda k: widths[k] / alloc[k])
        alloc[i] -= 1

    result: list[tuple[int, int]] = []
    for (a, b), k in zip(merged, alloc):
        if k == 1:
            result.append((a, b))
            continue
        length = b - a + 1
        piece = length / float(k)
        piece_start = a
        for j in range(1, k):
            target = int(round(a + piece * j))
            win = max(8, int(piece * 0.35))
            lo = max(piece_start + 8, target - win)
            hi = min(b - 8, target + win)
            if hi <= lo:
                cut = target
            else:
                cut = lo + int(np.argmin(column_counts[lo:hi + 1]))
            result.append((piece_start, cut - 1))
            piece_start = cut + 1
        result.append((piece_start, b))

    if len(result) != expected:
        raise RuntimeError(f'切分数量不符：期望 {expected} 实际 {len(result)}')
    return result


def tight_crop(rgba: np.ndarray) -> np.ndarray:
    """裁掉 alpha ≤ 阈值的外围空白。"""
    mask = rgba[..., 3] > ALPHA_THRESHOLD
    ys, xs = np.where(mask)
    if len(ys) == 0:
        raise RuntimeError('空帧')
    return rgba[ys.min():ys.max() + 1, xs.min():xs.max() + 1]


def slice_sheet(path: Path, expected: int) -> list[np.ndarray]:
    """读图 → 去白底 → 水平投影切帧 → 紧裁，返回每帧 RGBA uint8。"""
    rgb = np.asarray(Image.open(path).convert('RGB'))
    rgba = remove_white_background(rgb)
    counts = (rgba[..., 3] > ALPHA_THRESHOLD).sum(axis=0)
    runs = split_runs(counts, expected)
    frames: list[np.ndarray] = []
    for x0, x1 in runs:
        # 左右各留 1 列缓冲，避免抗锯齿边缘被截断
        cx0 = max(0, x0 - 1)
        cx1 = min(rgba.shape[1] - 1, x1 + 1)
        frames.append(tight_crop(rgba[:, cx0:cx1 + 1]))
    return frames


# ---------------------------------------------------------------------------
# 归一化到 200×200 统一画布
# ---------------------------------------------------------------------------

def premultiplied_resize(img: Image.Image, size: tuple[int, int]) -> Image.Image:
    """预乘 alpha 的 LANCZOS 缩放：透明区域不参与 RGB 混合，杜绝白色/黑色描边光晕。"""
    arr = np.asarray(img).astype(np.float32)
    a = arr[..., 3:4] / 255.0
    pm = np.empty_like(arr)
    pm[..., :3] = arr[..., :3] * a
    pm[..., 3] = arr[..., 3]
    channels = [Image.fromarray(pm[..., i], mode='F').resize(size, Image.Resampling.LANCZOS) for i in range(4)]
    res = np.stack([np.asarray(c) for c in channels], axis=-1)
    out = np.zeros((size[1], size[0], 4), dtype=np.float32)
    ra = np.clip(res[..., 3], 0.0, 255.0)
    safe = np.where(ra > 1e-3, ra / 255.0, 1.0)
    out[..., :3] = np.clip(res[..., :3] / safe[..., None], 0.0, 255.0)
    out[..., 3] = ra
    return Image.fromarray(np.round(out).astype(np.uint8), mode='RGBA')


def normalize_sheet(frames: list[np.ndarray], name: str) -> list[Image.Image]:
    """把一张源图切出的全部帧等比归一化到 200×200 画布（同一源图共用缩放系数）。

    - 缩放系数 = min(TARGET_CONTENT_H / 该图最高帧高度, MAX_CONTENT_W / 该图最宽帧宽度)；
    - 内容底边（最底部非透明行）对齐 BASELINE_Y=189；
    - 水平按 alpha 加权重心对齐 x=100，超出边距时整体平移并钳制在 [MIN_MARGIN_X, CELL-MIN_MARGIN_X]。
    """
    max_h = max(f.shape[0] for f in frames)
    max_w = max(f.shape[1] for f in frames)
    scale = min(TARGET_CONTENT_H / float(max_h), MAX_CONTENT_W / float(max_w))
    cells: list[Image.Image] = []
    for crop in frames:
        h, w, _ = crop.shape
        new_w = max(1, int(round(w * scale)))
        new_h = max(1, int(round(h * scale)))
        resized = premultiplied_resize(Image.fromarray(crop, mode='RGBA'), (new_w, new_h))
        arr = np.asarray(resized).astype(np.float32)
        alpha = arr[..., 3]
        ys, xs = np.where(alpha > ALPHA_THRESHOLD)
        if len(xs) == 0:
            raise RuntimeError(f'{name}: 缩放后帧为空')
        # 按 alpha 加权重心水平居中
        weights = alpha[ys, xs]
        centroid_x = float((xs * weights).sum() / weights.sum())
        left = int(round(CELL / 2.0 - centroid_x))
        # 保持内容完整落在画布安全边距内
        content_left = xs.min() + left
        content_right = xs.max() + left
        if content_left < MIN_MARGIN_X:
            left += MIN_MARGIN_X - content_left
        if content_right > CELL - MIN_MARGIN_X:
            left -= content_right - (CELL - MIN_MARGIN_X)
        bottom_row = int(ys.max())
        top = BASELINE_Y - bottom_row  # 使最底部非透明行落在 y=189

        canvas = np.zeros((CELL, CELL, 4), dtype=np.uint8)
        src = np.asarray(resized)
        for sy in range(new_h):
            dy = sy + top
            if dy < 0 or dy >= CELL:
                continue
            dx0 = max(0, -left)
            dx1 = min(new_w, CELL - left)
            if dx1 <= dx0:
                continue
            canvas[dy, dx0 + left:dx1 + left] = src[sy, dx0:dx1]
        # 基线以下强制全透明，保证脚底不越过锚点基线
        canvas[BASELINE_Y + 1:, :, :] = 0
        cells.append(Image.fromarray(canvas, mode='RGBA'))
    return cells


def mirror_cell(cell: Image.Image) -> Image.Image:
    """绕 200×200 画布中轴水平镜像：锚点 x=100 与基线 y=189 保持不变。"""
    return cell.transpose(Image.Transpose.FLIP_LEFT_RIGHT)


def transplant_mouth(
    target: Image.Image,
    donor: Image.Image,
    box: tuple[int, int, int, int] = (88, 84, 112, 98),
    feather: int = 2,
) -> Image.Image:
    """把同归一化画布中 donor 的闭口微笑嘴部羽化移植到 target，只改嘴型不改脸型/眼睛/姿态。

    200×200 单元已统一底边基线 y=189、水平重心 x=100，同长图各帧脸部位置重合；
    选取纯肤色包围的嘴部小矩形（x 88..112, y 84..98）做 2px 预乘 alpha 渐变融合，
    无接缝且不影响腮红、眼睛和刘海。
    """
    dst = np.asarray(target).astype(np.float32)
    src = np.asarray(donor).astype(np.float32)
    x0, y0, x1, y1 = box
    h, w = y1 - y0, x1 - x0
    yy, xx = np.mgrid[0:h, 0:w]
    dist = np.minimum.reduce([xx, w - 1 - xx, yy, h - 1 - yy]).astype(np.float32)
    mask = np.clip(dist / float(feather), 0.0, 1.0)[..., None]

    d_patch = src[y0:y1, x0:x1].copy()
    t_patch = dst[y0:y1, x0:x1].copy()
    d_pm = d_patch.copy()
    t_pm = t_patch.copy()
    d_pm[..., :3] *= d_pm[..., 3:4] / 255.0
    t_pm[..., :3] *= t_pm[..., 3:4] / 255.0
    blended = d_pm * mask + t_pm * (1.0 - mask)
    out_a = np.clip(blended[..., 3:4], 0.0, 255.0)
    safe = np.where(out_a > 1e-3, out_a / 255.0, 1.0)
    blended[..., :3] = np.clip(blended[..., :3] / safe, 0.0, 255.0)
    dst[y0:y1, x0:x1] = np.concatenate([blended[..., :3], out_a], axis=-1)
    return Image.fromarray(np.round(dst).astype(np.uint8), mode='RGBA')


def load_blink_cell(blink_dir: Path, outfit: str) -> Image.Image:
    """读取某套穿搭的闭眼眨眼帧（已按 200×200 规范画布对齐，与正面帧同基线/同水平重心）。"""
    path = blink_dir / BLINK_SRC[outfit]
    if not path.exists():
        raise FileNotFoundError(path)
    cell = Image.open(path).convert('RGBA')
    if cell.size != (CELL, CELL):
        raise RuntimeError(f'{outfit}: 眨眼帧画布应为 {CELL}x{CELL}，实际 {cell.size}')
    return cell


def validate_blink_frame(front: Image.Image, blink: Image.Image, outfit: str) -> dict:
    """校验眨眼帧相对正面帧只在双眼区域变化：alpha 一致、变化像素集中在眼带、幅度足够。"""
    f = np.asarray(front).astype(np.int16)
    b = np.asarray(blink).astype(np.int16)
    if not np.array_equal(f[..., 3], b[..., 3]):
        raise RuntimeError(f'{outfit}: 眨眼帧 alpha 通道与正面帧不一致')
    diff = np.abs(f[..., :3] - b[..., :3]).max(axis=2)
    ys, xs = np.where(diff > 20)
    if len(ys) < 150:
        raise RuntimeError(f'{outfit}: 眨眼帧变化像素过少 {len(ys)}（疑似未闭眼）')
    if xs.min() < 64 or xs.max() > 140 or ys.min() < 56 or ys.max() > 96:
        raise RuntimeError(
            f'{outfit}: 眨眼帧变化越出眼部区域 x=[{xs.min()},{xs.max()}] y=[{ys.min()},{ys.max()}]'
        )
    return {
        'changedPixels': int(len(ys)),
        'bbox': [int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())],
        'meanDelta': round(float(diff[diff > 20].mean()), 2),
    }


# ---------------------------------------------------------------------------
# 4 套穿搭的帧映射
# ---------------------------------------------------------------------------

def build_outfit(outfit: str, src_dir: Path, blink_dir: Path) -> tuple[dict[str, Image.Image], dict]:
    """返回 (frame_name -> 200×200 RGBA, 动画清单)。重复帧复用同一 Image 对象（同单元格）。"""
    cells: dict[str, Image.Image] = {}

    def load_sheet(key: str, expected: int) -> list[Image.Image]:
        path = src_dir / SRC[key]
        if not path.exists():
            raise FileNotFoundError(path)
        return normalize_sheet(slice_sheet(path, expected), key)

    if outfit == 'sport':
        # 表情统一：原 4 帧呼吸眨眼图是同一源图（脸型/眼距/呼吸起伏一致），
        # 仅把第 1/2/4 帧的张嘴开口笑替换为第 3 帧闭眼闭口微笑的嘴部，保留眨眼动作与原有比例。
        idle = load_sheet('idle_sport', 4)
        blink_closed = idle[2]
        idle = [transplant_mouth(cell, blink_closed) if i != 2 else cell for i, cell in enumerate(idle)]
        walk_r = load_sheet('walk_r_sport', 4)
        walk_l = load_sheet('walk_l_sport', 4)
        bump_r = load_sheet('bump_r2l_sport', 4)  # [bump_r_brake, bump_r_pivot, turn_front, turn_l]
        bump_l = load_sheet('bump_l2r_sport', 4)  # [bump_l_brake, bump_l_pivot, front_dup, turn_r]
        for i, cell in enumerate(idle, 1):
            cells[f'idle_{i}'] = cell
        for i, cell in enumerate(walk_r, 1):
            cells[f'walk_r_{i}'] = cell
        for i, cell in enumerate(walk_l, 1):
            cells[f'walk_l_{i}'] = cell
        cells['bump_r_brake'] = bump_r[0]
        cells['bump_r_pivot'] = bump_r[1]
        cells['turn_front'] = bump_r[2]
        cells['turn_l'] = bump_r[3]
        cells['bump_l_brake'] = bump_l[0]
        cells['bump_l_pivot'] = bump_l[1]
        cells['turn_r'] = bump_l[3]
        # 5 帧转身过渡全部复用闭口微笑掉头素材（不再使用开口笑的 5 帧转身图）：
        # 右→左：右正侧 → 3/4右 → 正 → 3/4左 → 左正侧；左→右反向。
        r2l = [bump_r[0], bump_r[1], bump_r[2], bump_l[1], bump_l[0]]
        l2r = [bump_l[0], bump_l[1], bump_r[2], bump_r[1], bump_r[0]]
        for i, cell in enumerate(r2l, 1):
            cells[f'turn_r2l_{i}'] = cell
        for i, cell in enumerate(l2r, 1):
            cells[f'turn_l2r_{i}'] = cell
        idle_frames = [f'idle_{i}' for i in range(1, 5)]
        idle_fps = IDLE_FPS
    else:
        walk_r = load_sheet(f'walk_r_{outfit}', 4)
        model = load_sheet(f'model5_{outfit}', 5)  # [左正侧, 3/4左, 正, 3/4右, 右正侧]
        for i, cell in enumerate(walk_r, 1):
            cells[f'walk_r_{i}'] = cell
        for i, cell in enumerate(walk_r, 1):
            cells[f'walk_l_{i}'] = mirror_cell(cell)
        left_side, left_34, front, right_34, right_side = model
        # idle 4 帧：1/2/4 共用 5 帧建模图第 3 帧（纯正面），呼吸感由绘制层绕脚底基线做轻微纵向缩放实现；
        # 第 3 帧（与 sport 的 idle_3 同位）为闭眼眨眼帧，统一 4 套穿搭的待机眨眼节奏。
        blink = load_blink_cell(blink_dir, outfit)
        cells['idle_1'] = front
        cells['idle_2'] = front
        cells['idle_3'] = blink
        cells['idle_4'] = front
        cells['turn_front'] = front
        # 右边界掉头（右 → 3/4右 → 正 → 3/4左）；左边界掉头反向（左 → 3/4左 → 正 → 3/4右）
        cells['bump_r_brake'] = right_side
        cells['bump_r_pivot'] = right_34
        cells['turn_l'] = left_34
        cells['bump_l_brake'] = left_side
        cells['bump_l_pivot'] = left_34
        cells['turn_r'] = right_34
        for i, cell in enumerate([right_side, right_34, front, left_34, left_side], 1):
            cells[f'turn_r2l_{i}'] = cell
        for i, cell in enumerate([left_side, left_34, front, right_34, right_side], 1):
            cells[f'turn_l2r_{i}'] = cell
        idle_frames = [f'idle_{i}' for i in range(1, 5)]
        idle_fps = IDLE_FPS

    # 4 帧拎起雪碧图：与地面帧同一套去背/切分/等比归一化（200×200、底边对齐 y=189），
    # 帧序 0 惊讶抓起 → 1 悬空左晃 → 2 悬空右晃 → 3 闭眼乖巧悬停；锚点由清单单独配置为顶部抓取点。
    lifted = load_sheet(f'lifted_{outfit}', 4)
    for i, cell in enumerate(lifted, 1):
        cells[f'lifted_{i}'] = cell

    animations = {
        'idle': {'frames': idle_frames, 'fps': idle_fps, 'loop': True, 'kind': 'idle'},
        'walk_r': {'frames': [f'walk_r_{i}' for i in range(1, 5)], 'fps': WALK_FPS, 'loop': True, 'kind': 'walk'},
        'walk_l': {'frames': [f'walk_l_{i}' for i in range(1, 5)], 'fps': WALK_FPS, 'loop': True, 'kind': 'walk'},
        'bump_turn_right': {
            'frames': ['bump_r_brake', 'bump_r_pivot', 'turn_front', 'turn_l'],
            'frameMs': TURN_FRAME_MS, 'fps': TURN_FPS, 'loop': False, 'kind': 'turn',
            'note': '右边界掉头：bump_r_brake → bump_r_pivot → turn_front → turn_l',
        },
        'bump_turn_left': {
            'frames': ['bump_l_brake', 'bump_l_pivot', 'turn_front', 'turn_r'],
            'frameMs': TURN_FRAME_MS, 'fps': TURN_FPS, 'loop': False, 'kind': 'turn',
            'note': '左边界掉头：bump_l_brake → bump_l_pivot → turn_front → turn_r',
        },
        'turn_right_to_left': {
            'frames': [f'turn_r2l_{i}' for i in range(1, 6)],
            'fps': TURN_FPS, 'loop': False, 'kind': 'turn',
            'note': '5 帧转身：右正侧 → 3/4右 → 正 → 3/4左 → 左正侧',
        },
        'turn_left_to_right': {
            'frames': [f'turn_l2r_{i}' for i in range(1, 6)],
            'fps': TURN_FPS, 'loop': False, 'kind': 'turn',
            'note': '5 帧转身：左正侧 → 3/4左 → 正 → 3/4右 → 右正侧',
        },
        'lifted': {
            'frames': [f'lifted_{i}' for i in range(1, 5)],
            'fps': LIFTED_FPS,
            'frameMs': LIFTED_FRAME_MS,
            'loop': True,
            'kind': 'lifted',
            'anchor': dict(LIFTED_ANCHOR),
            'note': '0 惊讶抓起 → 1 悬空左晃 → 2 悬空右晃 → 3 闭眼乖巧悬停',
        },
    }
    return cells, animations


# ---------------------------------------------------------------------------
# 打包与校验
# ---------------------------------------------------------------------------

def validate_cell(cell: Image.Image) -> None:
    arr = np.asarray(cell)
    if arr.shape != (CELL, CELL, 4):
        raise RuntimeError(f'画布尺寸错误: {arr.shape}')
    alpha = arr[..., 3]
    if (alpha[BASELINE_Y + 1:] != 0).any():
        raise RuntimeError('基线以下出现非透明像素')
    ys, xs = np.where(alpha > ALPHA_THRESHOLD)
    if len(ys) == 0:
        raise RuntimeError('空帧')
    if ys.max() != BASELINE_Y:
        raise RuntimeError(f'脚底基线未对齐: bottom={ys.max()} expected={BASELINE_Y}')
    if xs.min() < MIN_MARGIN_X or xs.max() > CELL - MIN_MARGIN_X:
        raise RuntimeError(f'水平边距越界: x=[{xs.min()},{xs.max()}]')


def validate_sport_mouth(cells: dict[str, Image.Image]) -> dict[str, float]:
    """校验运动装 idle 睁眼帧与闭眼帧的嘴部闭口微笑一致（防止表情回退到张嘴）。"""
    # 仅校验羽化后的核心嘴部区域，排除 2px 过渡边缘；张嘴与闭口的像素差异远大于阈值 4.0
    y0, y1, x0, x1 = 86, 96, 90, 110
    donor = np.asarray(cells['idle_3']).astype(np.int16)[y0:y1, x0:x1, :3]
    mae: dict[str, float] = {}
    for key in ('idle_1', 'idle_2', 'idle_4'):
        patch = np.asarray(cells[key]).astype(np.int16)[y0:y1, x0:x1, :3]
        diff = float(np.abs(patch - donor).mean())
        mae[key] = round(diff, 3)
        if diff > 4.0:
            raise RuntimeError(f'{key}: 嘴部与闭口微笑基准不一致 MAE={diff:.2f}')
    return mae


def validate_three_states(cells: dict[str, Image.Image], animations: dict, outfit: str) -> None:
    """校验 4 套散步 / 待机 / 拖拽三态帧数、帧率、锚点与基准一致。"""
    for anim, fps in (('idle', IDLE_FPS), ('walk_r', WALK_FPS), ('walk_l', WALK_FPS), ('lifted', LIFTED_FPS)):
        spec = animations[anim]
        expected = [f'{anim}_{i}' for i in range(1, 5)]
        if spec['frames'] != expected:
            raise RuntimeError(f'{outfit}/{anim}: 帧序列不一致 {spec["frames"]} != {expected}')
        if abs(float(spec['fps']) - fps) > 1e-6:
            raise RuntimeError(f'{outfit}/{anim}: 帧率不一致 {spec["fps"]} != {fps}')
        if anim == 'lifted' and len({id(cells[name]) for name in expected}) != 4:
            raise RuntimeError(f'{outfit}: lifted 需要 4 个独立帧')
    if animations['lifted']['frameMs'] != LIFTED_FRAME_MS:
        raise RuntimeError(f'{outfit}: lifted 帧时长不一致')
    if animations['lifted']['anchor'] != LIFTED_ANCHOR:
        raise RuntimeError(f'{outfit}: lifted 抓取锚点不一致')
    if GROUND_ANCHOR != {'x': 0.5, 'y': 1.0} or LIFTED_ANCHOR != {'x': 0.5, 'y': 0.14}:
        raise RuntimeError('锚点常量与清单规范不一致')
    # 待机眨眼：4 套穿搭统一由 idle_3 承担闭眼眨眼帧。
    if outfit == 'sport':
        if len({id(cells[name]) for name in ('idle_1', 'idle_2', 'idle_3', 'idle_4')}) != 4:
            raise RuntimeError(f'{outfit}: idle 需要 4 个独立帧')
    else:
        if cells['idle_1'] is not cells['idle_2'] or cells['idle_1'] is not cells['idle_4']:
            raise RuntimeError(f'{outfit}: idle_1/2/4 应共用建模正面帧')
        if cells['idle_3'] is cells['idle_1']:
            raise RuntimeError(f'{outfit}: idle_3 必须为独立闭眼眨眼帧')


def build(src_dir: Path, out_root: Path, blink_dir: Path) -> dict:
    out_root.mkdir(parents=True, exist_ok=True)
    report: dict = {'outfits': {}, 'files': []}
    root_outfits: dict[str, dict] = {}

    for outfit in OUTFIT_IDS:
        cells, animations = build_outfit(outfit, src_dir, blink_dir)
        for cell in cells.values():
            validate_cell(cell)
        validate_three_states(cells, animations, outfit)
        blink_report = validate_blink_frame(cells['idle_1'], cells['idle_3'], outfit) if outfit != 'sport' else None

        # 按唯一对象（同单元格只写一次）顺序分配 8×4 网格位置
        unique: list[tuple[str, Image.Image]] = []
        index_by_id: dict[int, int] = {}
        frame_slot: dict[str, int] = {}
        for name, cell in cells.items():
            key = id(cell)
            if key not in index_by_id:
                index_by_id[key] = len(unique)
                unique.append((name, cell))
            frame_slot[name] = index_by_id[key]
        if len(unique) > COLS * ROWS:
            raise RuntimeError(f'{outfit}: 唯一帧数 {len(unique)} 超出 {COLS}x{ROWS} 网格')

        sheet = Image.new('RGBA', (CELL * COLS, CELL * ROWS), (0, 0, 0, 0))
        frame_meta: dict[str, dict] = {}
        for slot, (_, cell) in enumerate(unique):
            col, row = slot % COLS, slot // COLS
            sheet.paste(cell, (col * CELL, row * CELL))
        for name, slot in frame_slot.items():
            col, row = slot % COLS, slot // COLS
            frame_meta[name] = {'col': col, 'row': row}

        outfit_dir = out_root / outfit
        outfit_dir.mkdir(parents=True, exist_ok=True)
        sheet_path = outfit_dir / 'spritesheet_all.png'
        sheet.save(sheet_path, 'PNG', optimize=True)

        # 校验回读的精灵图：尺寸、透明通道、非空单元格数量
        back = np.asarray(Image.open(sheet_path).convert('RGBA'))
        if back.shape != (CELL * ROWS, CELL * COLS, 4):
            raise RuntimeError(f'{outfit}: 精灵图尺寸异常 {back.shape}')
        filled_cells = sum(
            1 for slot in range(len(unique))
            if (back[(slot // COLS) * CELL:(slot // COLS + 1) * CELL,
                     (slot % COLS) * CELL:(slot % COLS + 1) * CELL, 3] > ALPHA_THRESHOLD).any()
        )
        if filled_cells != len(unique):
            raise RuntimeError(f'{outfit}: 写入单元格数不符 {filled_cells} != {len(unique)}')
        transparent_ratio = float((back[..., 3] == 0).mean())

        manifest = {
            'outfitId': outfit,
            'label': OUTFIT_LABELS[outfit],
            'version': ASSET_VERSION,
            'source': '小析二次元三视图与走路模板',
            'spritesheet': './spritesheet_all.png',
            'anchor': dict(GROUND_ANCHOR),
            'anchors': {
                'ground': dict(GROUND_ANCHOR),
                'lifted': dict(LIFTED_ANCHOR),
            },
            'baselineY': BASELINE_Y,
            'cellWidth': CELL,
            'cellHeight': CELL,
            'columns': COLS,
            'rows': ROWS,
            'frameCount': len(cells),
            'uniqueCells': len(unique),
            'fps': {'idle': IDLE_FPS, 'walk': WALK_FPS, 'turn': TURN_FPS, 'lifted': LIFTED_FPS},
            'frames': frame_meta,
            'animations': animations,
        }
        manifest_path = outfit_dir / 'manifest.json'
        manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')

        report['outfits'][outfit] = {
            'sheet': str(sheet_path),
            'size': list(sheet.size),
            'mode': 'RGBA',
            'frameCount': len(cells),
            'uniqueCells': len(unique),
            'transparentRatio': round(transparent_ratio, 4),
            'anchors': {'ground': dict(GROUND_ANCHOR), 'lifted': dict(LIFTED_ANCHOR)},
            'liftedFrames': [f'lifted_{i}' for i in range(1, 5)],
            'idleBlinkFrame': None,
            'animations': {k: v['frames'] for k, v in animations.items()},
        }
        if outfit == 'sport':
            report['outfits'][outfit]['mouthMae'] = validate_sport_mouth(cells)
            report['outfits'][outfit]['idleBlinkFrame'] = 'idle_3'
        else:
            report['outfits'][outfit]['blinkFrame'] = blink_report
            report['outfits'][outfit]['idleBlinkFrame'] = 'idle_3'
        report['files'] += [str(sheet_path), str(manifest_path)]

        root_outfits[outfit] = {
            'id': outfit,
            'label': OUTFIT_LABELS[outfit],
            'spritesheet': f'./{outfit}/spritesheet_all.png',
            'manifest': f'./{outfit}/manifest.json',
            'cellWidth': CELL,
            'cellHeight': CELL,
            'columns': COLS,
            'rows': ROWS,
            'frames': len(cells),
        }

    root_manifest = {
        'version': ASSET_VERSION,
        'source': '小析二次元三视图与走路模板',
        'anchor': dict(GROUND_ANCHOR),
        'anchors': {
            'ground': dict(GROUND_ANCHOR),
            'lifted': dict(LIFTED_ANCHOR),
        },
        'baselineY': BASELINE_Y,
        'scaleMode': 'aspectFit',
        'cellWidth': CELL,
        'cellHeight': CELL,
        'columns': COLS,
        'rows': ROWS,
        'defaultOutfitId': 'sport',
        'fps': {'idle': IDLE_FPS, 'walk': WALK_FPS, 'turn': TURN_FPS, 'lifted': LIFTED_FPS},
        'outfits': root_outfits,
    }
    root_path = out_root / 'outfits_manifest.json'
    root_path.write_text(json.dumps(root_manifest, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    report['files'].append(str(root_path))
    return report


def main() -> None:
    parser = argparse.ArgumentParser(description='Build XiaoXi 4-outfit spritesheets and manifests.')
    default_src = Path(r'C:/Users/ASUS/Desktop/1/小析二次元三视图与走路模板')
    default_out = Path(__file__).resolve().parent.parent / 'public' / 'assets' / 'outfits'
    parser.add_argument('--src', type=Path, default=default_src)
    parser.add_argument('--blink-dir', type=Path, default=DEFAULT_BLINK_DIR,
                        help='training/review/rest 闭眼眨眼帧目录（默认 docs/evidence/xiaoxi-blink-20261231/source）')
    parser.add_argument('--out', type=Path, default=default_out)
    parser.add_argument('--report', type=Path, default=None, help='可选：写入 JSON 构建报告')
    args = parser.parse_args()

    report = build(args.src, args.out, args.blink_dir)
    if args.report:
        args.report.parent.mkdir(parents=True, exist_ok=True)
        args.report.write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    for outfit, info in report['outfits'].items():
        print(
            f"[{outfit}] {info['size'][0]}x{info['size'][1]} {info['mode']} "
            f"frames={info['frameCount']} cells={info['uniqueCells']} transparent={info['transparentRatio']:.1%}"
        )
        for anim, frames in info['animations'].items():
            print(f"    {anim}: {' -> '.join(frames)}")
    print('outfits_manifest.json:', args.out / 'outfits_manifest.json')


if __name__ == '__main__':
    main()

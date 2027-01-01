#!/usr/bin/env python3
"""小析训练装动作素材（挥手 8 帧 / 摸头 16 帧）画风/体型/配色归一脚本（PIL + numpy）。

问题（实测）：
- `wave_training_8f.png`、`headpat_training.png` 来自后补训练装生成图，相比其余三套穿搭与训练装待机：
  - 角色整体偏窄（头部/上身宽度约 157 vs 173，约 -9%），挥手时角色明显“变瘦”；
  - 站立内容高 312–314 / 314，其余三套 317–319 / 316；
  - 不透明像素均色偏暗偏暖（头区均色低 7–13）。
本脚本仅做几何与色彩归一（不重绘角色）：
- 以同穿搭 `idle_1` 的不透明像素均色/对比度为目标做逐通道仿射匹配；
- 以其余三套穿搭对应动作的“上部 26% 最大行宽（头/肩宽）”均值为宽度目标，按脚底中心为锚做横向归一；
- 站立内容高对齐声明值（挥手 317 / 摸头 316），脚底基线与脚底中心保持不变（既有逐帧校准不失效）。

用法：
    python frontend/scripts/normalize_xiaoxi_training_actions.py [--dry-run]
原图备份到 docs/evidence/xiaoxi-style-unify-20270101/before/。
"""

from __future__ import annotations

import argparse
import json
import shutil
from pathlib import Path

import numpy as np
from PIL import Image

REPO_ROOT = Path(__file__).resolve().parents[2]
PUBLIC = REPO_ROOT / 'frontend' / 'public'
ACTIONS = PUBLIC / 'characters' / 'xiaoxi' / 'actions'
HEADPATS = PUBLIC / 'characters' / 'xiaoxi' / 'headpats'
OUTFITS = PUBLIC / 'assets' / 'outfits'
EVIDENCE = REPO_ROOT / 'docs' / 'evidence' / 'xiaoxi-style-unify-20270101'
BACKUP = EVIDENCE / 'before'

NORMALIZE = [
    {'kind': 'wave', 'path': ACTIONS / 'wave_training_8f.png', 'frames': 8, 'targetHeight': 317},
    {'kind': 'headpat', 'path': HEADPATS / 'headpat_training.png', 'frames': 16, 'targetHeight': 316},
]
REF_KINDS = {
    'wave': [(ACTIONS / f'wave_{o}_8f.png', 8) for o in ('sport', 'review', 'rest')],
    'headpat': [(HEADPATS / f'headpat_{o}.png', 16) for o in ('sport', 'review', 'rest')],
}


def frame_metrics(a: np.ndarray) -> dict:
    """a: HxWx4 RGBA cell。"""
    alpha = a[:, :, 3]
    mask = alpha > 16
    ys, xs = np.where(mask)
    top, bottom = int(ys.min()), int(ys.max())
    x0, x1 = int(xs.min()), int(xs.max())
    h = bottom - top + 1
    # 上部 26% 最大行宽（头/肩，挥手/摸头时避开下方手臂/腿）
    search_end = top + max(1, int(round(h * 0.26)))
    best_w = 0
    for y in range(top, search_end):
        row = np.where(alpha[y] > 16)[0]
        if len(row):
            best_w = max(best_w, int(row.max() - row.min() + 1))
    # 脚底中心：内容底部 10 行 alpha>24 像素的 x 均值
    foot_mask = np.zeros_like(mask)
    foot_mask[max(top, bottom - 9):bottom + 1, :] = alpha[max(top, bottom - 9):bottom + 1, :] > 24
    fys, fxs = np.where(foot_mask)
    foot_cx = float(fxs.mean()) if len(fxs) else float((x0 + x1) / 2)
    opaque = alpha > 128
    rgb = a[:, :, :3][opaque].astype(np.float64)
    return {
        'x0': x0, 'x1': x1, 'top': top, 'bottom': bottom, 'h': h, 'upperW': best_w,
        'footCx': foot_cx, 'mean': rgb.mean(axis=0), 'std': rgb.std(axis=0), 'opaque': int(opaque.sum()),
    }


def split_frames(im: Image.Image, count: int) -> list[np.ndarray]:
    w = im.width // count
    arr = np.asarray(im.convert('RGBA'))
    return [arr[:, i * w:(i + 1) * w, :].copy() for i in range(count)]


def idle_color_target() -> tuple[np.ndarray, np.ndarray]:
    man = json.loads((OUTFITS / 'training' / 'manifest.json').read_text(encoding='utf-8'))
    pos = man['frames']['idle_1']
    cw, ch = man['cellWidth'], man['cellHeight']
    sheet = np.asarray(Image.open(OUTFITS / 'training' / 'spritesheet_all.png').convert('RGBA'))
    cell = sheet[pos['row'] * ch:(pos['row'] + 1) * ch, pos['col'] * cw:(pos['col'] + 1) * cw, :]
    opaque = cell[:, :, 3] > 128
    rgb = cell[:, :, :3][opaque].astype(np.float64)
    return rgb.mean(axis=0), rgb.std(axis=0)


def color_match(a: np.ndarray, tgt_mean: np.ndarray, tgt_std: np.ndarray) -> np.ndarray:
    out = a.astype(np.float64).copy()
    m = out[:, :, 3] > 0
    rgb = out[:, :, :3][m]
    cur_mean = rgb.mean(axis=0)
    cur_std = rgb.std(axis=0)
    scale = np.where(cur_std > 1e-3, tgt_std / np.maximum(cur_std, 1e-3), 1.0)
    # 限幅避免极端对比度放大
    scale = np.clip(scale, 0.8, 1.25)
    matched = (rgb - cur_mean) * scale + tgt_mean
    out[:, :, :3][m] = np.clip(matched, 0, 255)
    return np.clip(out, 0, 255).astype(np.uint8)


def geometric_normalize(a: np.ndarray, kx: float, ky: float) -> np.ndarray:
    """以脚底中心/底边为锚，对内容做 kx/ky 缩放，放回等大透明格。"""
    cell_h, cell_w = a.shape[:2]
    m = frame_metrics(a)
    content = a[m['top']:m['bottom'] + 1, m['x0']:m['x1'] + 1, :]
    new_w = max(1, int(round(content.shape[1] * kx)))
    new_h = max(1, int(round(content.shape[0] * ky)))
    resized = np.asarray(Image.fromarray(content, 'RGBA').resize((new_w, new_h), Image.LANCZOS)).copy()
    # 缩放后新脚底中心在裁剪内容中的 x（相对内容左缘）
    foot_inside = (m['footCx'] - m['x0'] + 0.5) * (new_w / content.shape[1])
    left = int(round(m['footCx'] - foot_inside))
    bottom = min(cell_h - 1, m['bottom'])
    top = bottom - new_h + 1
    if top < 0:
        # 超出顶部时按比例回退（不应发生）
        raise ValueError(f'缩放后内容超出单元格顶部: top={top}')
    canvas = np.zeros_like(a)
    x0 = max(0, left)
    x1 = min(cell_w, left + new_w)
    src_x0 = x0 - left
    canvas[top:top + new_h, x0:x1, :] = resized[:, src_x0:src_x0 + (x1 - x0), :]
    return canvas


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument('--dry-run', action='store_true')
    args = parser.parse_args()
    EVIDENCE.mkdir(parents=True, exist_ok=True)
    BACKUP.mkdir(parents=True, exist_ok=True)

    idle_mean, idle_std = idle_color_target()
    report = {'idleTarget': {'mean': [round(float(v), 2) for v in idle_mean], 'std': [round(float(v), 2) for v in idle_std]}, 'items': {}}
    for spec in NORMALIZE:
        kind, path, count, target_h = spec['kind'], spec['path'], spec['frames'], spec['targetHeight']
        im = Image.open(path).convert('RGBA')
        frames = split_frames(im, count)
        before = [frame_metrics(f) for f in frames]

        # 参考目标：其余三套穿搭的上部宽度均值、站立内容高最小值
        ref_upper, ref_min_h = [], []
        for ref_path, ref_count in REF_KINDS[kind]:
            ref_frames = split_frames(Image.open(ref_path).convert('RGBA'), ref_count)
            ref_m = [frame_metrics(f) for f in ref_frames]
            ref_upper.append(np.mean([m['upperW'] for m in ref_m]))
            ref_min_h.append(min(m['h'] for m in ref_m))
        target_upper = float(np.mean(ref_upper))
        target_stand_h = target_h
        cur_upper = float(np.mean([m['upperW'] for m in before]))
        cur_stand_h = float(min(m['h'] for m in before))
        kx = target_upper / cur_upper
        ky = target_stand_h / cur_stand_h
        # 限制缩放幅度（安全检查）
        if not (0.85 <= kx <= 1.25 and 0.9 <= ky <= 1.15):
            raise ValueError(f'{kind}: 归一比例异常 kx={kx:.3f} ky={ky:.3f}')

        # 先按统一 kx/ky 做几何归一（保持帧间一致），再做逐帧色彩匹配（以整组统计更稳）
        geo = [geometric_normalize(f, kx, ky) for f in frames]
        # 用几何归一后的整组不透明像素均值与 idle 目标做整体仿射匹配
        all_rgb = np.concatenate([g[:, :, :3][g[:, :, 3] > 128] for g in geo], axis=0).astype(np.float64)
        cur_mean, cur_std = all_rgb.mean(axis=0), all_rgb.std(axis=0)
        scale = np.clip(np.where(cur_std > 1e-3, idle_std / np.maximum(cur_std, 1e-3), 1.0), 0.8, 1.25)
        normalized = []
        for g in geo:
            out = g.astype(np.float64).copy()
            mm = out[:, :, 3] > 0
            rgb = out[:, :, :3][mm]
            out[:, :, :3][mm] = np.clip((rgb - cur_mean) * scale + idle_mean, 0, 255)
            normalized.append(np.clip(out, 0, 255).astype(np.uint8))
        after = [frame_metrics(f) for f in normalized]

        sheet = np.concatenate(normalized, axis=1)
        info = {
            'file': str(path.relative_to(REPO_ROOT)).replace('\\', '/'),
            'scale': {'kx': round(kx, 4), 'ky': round(ky, 4)},
            'targets': {'upperW': round(target_upper, 1), 'standingHeight': target_stand_h},
            'before': {
                'upperWMean': round(cur_upper, 1), 'standingHeightMin': round(cur_stand_h, 1),
                'heightRange': [min(m['h'] for m in before), max(m['h'] for m in before)],
                'meanRGB': [round(float(v), 1) for v in np.concatenate([f[:, :, :3][f[:, :, 3] > 128] for f in frames]).mean(axis=0)],
                'footCx': [round(m['footCx'], 1) for m in before],
            },
            'after': {
                'upperWMean': round(float(np.mean([m['upperW'] for m in after])), 1),
                'standingHeightMin': round(float(min(m['h'] for m in after)), 1),
                'heightRange': [min(m['h'] for m in after), max(m['h'] for m in after)],
                'meanRGB': [round(float(v), 1) for v in np.concatenate([f[:, :, :3][f[:, :, 3] > 128] for f in normalized]).mean(axis=0)],
                'footCx': [round(m['footCx'], 1) for m in after],
                'footCxMaxDrift': round(float(max(abs(a['footCx'] - b['footCx']) for a, b in zip(before, after))), 2),
                'bottomInvariant': all(a['bottom'] == b['bottom'] for a, b in zip(before, after)),
            },
        }
        report['items'][kind] = info
        print(kind, json.dumps(info, ensure_ascii=False))
        if not args.dry_run:
            backup_path = BACKUP / path.name
            if not backup_path.exists():
                shutil.copy2(path, backup_path)
            Image.fromarray(sheet, 'RGBA').save(path, format='PNG', optimize=True)

    (EVIDENCE / 'training-actions-normalize-report.json').write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print('report ->', EVIDENCE / 'training-actions-normalize-report.json')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())

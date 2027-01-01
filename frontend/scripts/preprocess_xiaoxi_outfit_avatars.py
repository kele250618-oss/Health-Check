#!/usr/bin/env python3
"""小析四套穿搭 × 四态头像（idle / happy / remind / rest）统一构建脚本（PIL + numpy）。

背景：问候气泡、抽屉品牌位、戳一戳气泡、对话头像/回复表情此前统一使用
`static/assistant/xiaoxi-{idle,happy,remind,rest}.png`（来源为运动装 4 帧行动流素材），
当小析切换到训练装/复习装/休息装时，头像仍是运动装旧批次素材，与当前穿搭桌宠画风/服装不一致。
本脚本沿用 `preprocess_xiaoxi_avatars.py` 的圆形徽章规范，改为按当前穿搭的 Q 版主素材族生成：

- idle   ← 当前穿搭图集 `idle_1`（睁眼正面微笑）
- happy  ← 当前穿搭 `wave_<pack>_8f.png` 第 5 格（0-based f4，挥手笑）
- remind ← 当前穿搭图集 `lifted_1`（睁眼抬手/警觉）
- rest   ← 当前穿搭图集 `idle_3`（闭眼休息）

输出：`frontend/public/static/assistant/outfits/<pack>/xiaoxi-<state>.png`（512×512 RGBA，圆外透明）。
同时保留原有 `static/assistant/xiaoxi-*.png` 作为未知穿搭的兜底。

用法：
    python frontend/scripts/preprocess_xiaoxi_outfit_avatars.py
"""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

REPO_ROOT = Path(__file__).resolve().parents[2]
FRONTEND_PUBLIC = REPO_ROOT / 'frontend' / 'public'
DEFAULT_OUT_DIR = FRONTEND_PUBLIC / 'static' / 'assistant' / 'outfits'
DEFAULT_EVIDENCE_DIR = REPO_ROOT / 'docs' / 'evidence' / 'xiaoxi-style-unify-20270101'

CANVAS = 512
MASK_DIAMETER = 464
ALPHA_THRESHOLD = 30
STATES = ['idle', 'happy', 'remind', 'rest']
PACKS = ['sport', 'training', 'review', 'rest']
PACK_ALIASES = {'sport': 'sport', 'default-sport': 'sport', 'training': 'training', 'review': 'review', 'study': 'review', 'rest': 'rest'}


def load_atlas_cell(pack: str, frame_key: str) -> Image.Image:
    base = FRONTEND_PUBLIC / 'assets' / 'outfits' / pack
    manifest = json.loads((base / 'manifest.json').read_text(encoding='utf-8'))
    pos = manifest['frames'][frame_key]
    cw, ch = manifest['cellWidth'], manifest['cellHeight']
    sheet = Image.open(base / 'spritesheet_all.png').convert('RGBA')
    return sheet.crop((pos['col'] * cw, pos['row'] * ch, (pos['col'] + 1) * cw, (pos['row'] + 1) * ch))


def load_action_cell(pack: str, frame_index: int) -> Image.Image:
    sheet = Image.open(FRONTEND_PUBLIC / 'characters' / 'xiaoxi' / 'actions' / f'wave_{pack}_8f.png').convert('RGBA')
    return sheet.crop((frame_index * 192, 0, (frame_index + 1) * 192, 448))


def build_sources(pack: str) -> dict[str, dict]:
    return {
        'idle': {'image': load_atlas_cell(pack, 'idle_1'), 'desc': 'outfit atlas idle_1 正面睁眼'},
        'happy': {'image': load_action_cell(pack, 4), 'desc': 'outfit wave_8f f4 挥手开心'},
        'remind': {'image': load_atlas_cell(pack, 'lifted_1'), 'desc': 'outfit atlas lifted_1 抬头警觉'},
        'rest': {'image': load_atlas_cell(pack, 'idle_3'), 'desc': 'outfit atlas idle_3 闭眼休息'},
    }


def analyse_head(im: Image.Image) -> dict:
    """在角色内容顶部 26% 高度内（仅头部区域，避开挥手/拎起时举起的手臂）找横向跨度最大的一行。"""
    arr = np.array(im)
    alpha = arr[:, :, 3] > ALPHA_THRESHOLD
    ys = np.where(alpha.any(axis=1))[0]
    if len(ys) == 0:
        raise ValueError('空图层')
    top, bottom = int(ys.min()), int(ys.max())
    content_h = bottom - top + 1
    search_end = min(im.height, top + max(1, int(round(content_h * 0.26))))
    best = {'w': 0, 'y': top, 'cx': im.width / 2}
    for y in range(top, search_end):
        xs = np.where(alpha[y])[0]
        if len(xs) == 0:
            continue
        w = int(xs.max() - xs.min())
        if w > best['w']:
            best = {'w': w, 'y': y, 'cx': (int(xs.min()) + int(xs.max())) / 2}
    return {'top': top, 'bottom': bottom, 'contentHeight': content_h, 'headWidth': best['w'], 'headY': best['y'], 'centerX': float(best['cx'])}


def build_circular_mask() -> Image.Image:
    scale = 4
    big = Image.new('L', (CANVAS * scale, CANVAS * scale), 0)
    pad = (CANVAS * scale - MASK_DIAMETER * scale) // 2
    ImageDraw.Draw(big).ellipse((pad, pad, CANVAS * scale - pad, CANVAS * scale - pad), fill=255)
    return big.resize((CANVAS, CANVAS), Image.LANCZOS)


def build_avatar(source: Image.Image, mask: Image.Image, zoom: float = 1.36, top_gap: float = 0.09) -> tuple[Image.Image, dict]:
    head = analyse_head(source)
    side = int(round(head['headWidth'] * zoom))
    top = int(round(head['top'] - top_gap * side))
    left = int(round(head['centerX'] - side / 2))
    sq = Image.new('RGBA', (side, side), (0, 0, 0, 0))
    sq.paste(source, (0 - left, 0 - top), source)
    big = sq.resize((CANVAS, CANVAS), Image.LANCZOS)
    arr = np.array(big).astype(np.float32)
    mask_arr = np.array(mask).astype(np.float32) / 255.0
    arr[:, :, 3] = np.clip(arr[:, :, 3] * mask_arr, 0, 255)
    out = Image.fromarray(arr.astype(np.uint8), 'RGBA')
    alpha = np.array(out)[:, :, 3]
    disc_area = float((mask_arr > 0.5).sum())
    opaque = int((alpha >= 128).sum())
    outside = mask_arr == 0
    outside_max_alpha = int(alpha[outside].max()) if outside.any() else 0
    corners = [int(alpha[0, 0]), int(alpha[0, CANVAS - 1]), int(alpha[CANVAS - 1, 0]), int(alpha[CANVAS - 1, CANVAS - 1])]
    if outside_max_alpha != 0:
        raise ValueError(f'圆形蒙版外存在非透明像素 max alpha={outside_max_alpha}')
    if max(corners) != 0:
        raise ValueError(f'四角必须透明，实际 {corners}')
    if not (0.45 <= opaque / disc_area <= 0.98):
        raise ValueError(f'有效像素占比异常 {opaque / disc_area:.3f}')
    info = {
        'headWidth': head['headWidth'],
        'contentHeight': head['contentHeight'],
        'cropSide': side,
        'cropTop': top,
        'cropLeft': left,
        'opaquePixels': opaque,
        'opaqueRatioInDisc': round(opaque / disc_area, 4),
        'outsideMaxAlpha': outside_max_alpha,
        'cornersAlpha': corners,
    }
    return out, info


def sha256_short(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()[:12]


def build_preview(out_paths: dict[str, dict[str, Path]], evidence_dir: Path) -> None:
    cell, gap = 168, 8
    width = len(STATES) * (cell + gap) + gap
    height = len(PACKS) * (cell + gap) + gap
    sheet = Image.new('RGB', (width, height), (255, 255, 255))
    for r, pack in enumerate(PACKS):
        for c, state in enumerate(STATES):
            im = Image.open(out_paths[pack][state]).convert('RGBA').resize((cell - 16, cell - 16), Image.LANCZOS)
            tile = Image.new('RGB', (cell, cell), (233, 241, 239))
            tile.paste(im, (8, 8), im)
            sheet.paste(tile, (gap + c * (cell + gap), gap + r * (cell + gap)))
    sheet.save(evidence_dir / 'outfit-avatars-preview.png')


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument('--out-dir', default=str(DEFAULT_OUT_DIR))
    parser.add_argument('--evidence-dir', default=str(DEFAULT_EVIDENCE_DIR))
    args = parser.parse_args()
    out_dir = Path(args.out_dir)
    evidence_dir = Path(args.evidence_dir)
    evidence_dir.mkdir(parents=True, exist_ok=True)

    mask = build_circular_mask()
    report = {'canvas': CANVAS, 'maskDiameter': MASK_DIAMETER, 'packs': {}, 'sources': 'outfit atlas idle_1/lifted_1/idle_3 + wave_<pack>_8f f4'}
    out_paths: dict[str, dict[str, Path]] = {}
    for pack in PACKS:
        pack_dir = out_dir / pack
        pack_dir.mkdir(parents=True, exist_ok=True)
        out_paths[pack] = {}
        report['packs'][pack] = {}
        sources = build_sources(pack)
        hashes = set()
        for state in STATES:
            avatar, info = build_avatar(sources[state]['image'], mask)
            path = pack_dir / f'xiaoxi-{state}.png'
            avatar.save(path, format='PNG', optimize=True)
            out_paths[pack][state] = path
            info['source'] = sources[state]['desc']
            info['bytes'] = path.stat().st_size
            info['sha256_12'] = sha256_short(path)
            hashes.add(info['sha256_12'])
            report['packs'][pack][state] = info
            print(f"{pack}/{state}: {path.stat().st_size}B sha={info['sha256_12']} opaque={info['opaquePixels']} ({info['opaqueRatioInDisc']}) headW={info['headWidth']} side={info['cropSide']}")
        if len(hashes) != len(STATES):
            raise ValueError(f'{pack}: 四态头像存在重复文件')

    build_preview(out_paths, evidence_dir)
    report['preview'] = 'outfit-avatars-preview.png'
    (evidence_dir / 'outfit-avatars-build-report.json').write_text(
        json.dumps(report, ensure_ascii=False, indent=2) + '\n', encoding='utf-8'
    )
    print('report ->', evidence_dir / 'outfit-avatars-build-report.json')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())

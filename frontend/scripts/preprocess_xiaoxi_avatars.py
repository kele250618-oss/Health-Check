#!/usr/bin/env python3
"""小析助手四态头像（idle / happy / remind / rest）构建脚本（PIL + numpy）。

背景：`frontend/public/static/assistant/xiaoxi-{idle,happy,remind,rest}.png` 仍是旧版半身插画，
与当前网页端小析桌宠（Q 版 4 套穿搭 / 行动流素材）画风不一致。本脚本统一改为新版 Q 版头像：
从现有高分辨率 Q 版运行期素材中裁出「头肩」并套圆形徽章蒙版，输出 512×512 RGBA 透明 PNG。

来源（均为当前运行期素材，未新造素材）：
- idle   ← public/characters/xiaoxi/actions/neutral_wave_4f.png 第 1 格（正面睁眼微笑）
- happy  ← public/characters/xiaoxi/actions/happy_4f.png 第 3 格（眯眼大笑、举手）
- remind ← public/characters/xiaoxi/actions/angry_pout_4f.png 第 2 格（叉腰鼓脸认真提醒）
- rest   ← public/assets/relax/relax_2.png（休息装闭眼喝水叹气）

规范：
- 画布 512×512，RGBA 透明底；
- 只保留圆形徽章直径 464（90.625%，对齐 64px 品牌头像 3px padding 后 58px 内圆），圆外 alpha 全 0；
- 以头部最大宽度为基准裁头肩（zoom 1.36 / rest 1.24 让各态头部视觉大小一致），头顶留约 8% 呼吸空间；
- 不修改旧图内容、不改任何布局/接口，仅替换 public 静态资源（配合 ASSISTANT_MASCOT_ASSET_VERSION 清缓存）。

用法：
    python frontend/scripts/preprocess_xiaoxi_avatars.py
可选参数：--out-dir、--evidence-dir。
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
DEFAULT_OUT_DIR = FRONTEND_PUBLIC / 'static' / 'assistant'
DEFAULT_EVIDENCE_DIR = REPO_ROOT / 'docs' / 'evidence' / 'xiaoxi-avatar-unify-20261231'

CANVAS = 512
MASK_DIAMETER = 464
ALPHA_THRESHOLD = 30
STATES = ['idle', 'happy', 'remind', 'rest']

# 源图、切格序号（横向 336×756 四格精灵图为 0..3；单图 relax 为 None）、头肩缩放系数
SOURCES = {
    'idle': {
        'path': 'characters/xiaoxi/actions/neutral_wave_4f.png',
        'cell': 0,
        'cellWidth': 336,
        'cellHeight': 756,
        'zoom': 1.36,
        'desc': 'neutral_wave 正面睁眼微笑',
    },
    'happy': {
        'path': 'characters/xiaoxi/actions/happy_4f.png',
        'cell': 2,
        'cellWidth': 336,
        'cellHeight': 756,
        'zoom': 1.36,
        'desc': 'happy 眯眼大笑举手',
    },
    'remind': {
        'path': 'characters/xiaoxi/actions/angry_pout_4f.png',
        'cell': 1,
        'cellWidth': 336,
        'cellHeight': 756,
        'zoom': 1.36,
        'desc': 'angry_pout 叉腰鼓脸认真提醒',
    },
    'rest': {
        'path': 'assets/relax/relax_2.png',
        'cell': None,
        'cellWidth': None,
        'cellHeight': None,
        'zoom': 1.24,
        'desc': 'relax 闭眼喝水休息',
    },
}


def load_source(spec: dict) -> Image.Image:
    im = Image.open(FRONTEND_PUBLIC / spec['path']).convert('RGBA')
    if spec['cell'] is not None:
        w, h = spec['cellWidth'], spec['cellHeight']
        i = spec['cell']
        im = im.crop((i * w, 0, (i + 1) * w, h))
    return im


def analyse_head(im: Image.Image) -> dict:
    """在角色内容顶部起 300 行内找横向跨度最大的一行，作为头部宽度与水平中心。"""
    arr = np.array(im)
    alpha = arr[:, :, 3] > ALPHA_THRESHOLD
    ys = np.where(alpha.any(axis=1))[0]
    top = int(ys.min())
    search_end = min(im.height, top + 300)
    best = {'w': 0, 'y': top, 'cx': im.width / 2}
    for y in range(top, search_end):
        xs = np.where(alpha[y])[0]
        if len(xs) == 0:
            continue
        w = int(xs.max() - xs.min())
        if w > best['w']:
            best = {'w': w, 'y': y, 'cx': (int(xs.min()) + int(xs.max())) / 2}
    return {'top': top, 'headWidth': best['w'], 'headY': best['y'], 'centerX': float(best['cx'])}


def build_circular_mask() -> Image.Image:
    scale = 4
    big = Image.new('L', (CANVAS * scale, CANVAS * scale), 0)
    pad = (CANVAS * scale - MASK_DIAMETER * scale) // 2
    ImageDraw.Draw(big).ellipse(
        (pad, pad, CANVAS * scale - pad, CANVAS * scale - pad), fill=255
    )
    return big.resize((CANVAS, CANVAS), Image.LANCZOS)


def build_avatar(state: str, mask: Image.Image) -> tuple[Image.Image, dict]:
    spec = SOURCES[state]
    src = load_source(spec)
    head = analyse_head(src)
    side = int(round(head['headWidth'] * spec['zoom']))
    top = int(round(head['top'] - 0.08 * side))
    left = int(round(head['centerX'] - side / 2))

    # 从透明源图裁出 side×side 头肩方块（越界部分自动为透明）
    sq = Image.new('RGBA', (side, side), (0, 0, 0, 0))
    sq.paste(src, (0 - left, 0 - top), src)

    big = sq.resize((CANVAS, CANVAS), Image.LANCZOS)
    arr = np.array(big).astype(np.float32)
    mask_arr = np.array(mask).astype(np.float32) / 255.0
    arr[:, :, 3] = np.clip(arr[:, :, 3] * mask_arr, 0, 255)
    out = Image.fromarray(arr.astype(np.uint8), 'RGBA')

    alpha = np.array(out)[:, :, 3]
    disc_area = float((mask_arr > 0.5).sum())
    opaque = int((alpha >= 128).sum())
    # 圆外必须完全透明（容许抗锯齿 1px 过渡）
    outside = mask_arr == 0
    outside_max_alpha = int(alpha[outside].max()) if outside.any() else 0
    corners = [int(alpha[0, 0]), int(alpha[0, CANVAS - 1]), int(alpha[CANVAS - 1, 0]), int(alpha[CANVAS - 1, CANVAS - 1])]
    if outside_max_alpha != 0:
        raise ValueError(f'{state}: 圆形蒙版外存在非透明像素 max alpha={outside_max_alpha}')
    if max(corners) != 0:
        raise ValueError(f'{state}: 四角必须透明，实际 {corners}')
    if not (0.5 <= opaque / disc_area <= 0.98):
        raise ValueError(f'{state}: 有效像素占比异常 {opaque / disc_area:.3f}')
    info = {
        'state': state,
        'source': 'frontend/public/' + spec['path'],
        'sourceCell': spec['cell'],
        'desc': spec['desc'],
        'zoom': spec['zoom'],
        'headWidth': head['headWidth'],
        'headTop': head['top'],
        'cropSide': side,
        'cropTop': top,
        'cropLeft': left,
        'canvas': CANVAS,
        'maskDiameter': MASK_DIAMETER,
        'opaquePixels': opaque,
        'opaqueRatioInDisc': round(opaque / disc_area, 4),
        'outsideMaxAlpha': outside_max_alpha,
        'cornersAlpha': corners,
    }
    return out, info


def sha256_short(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()[:12]


def build_preview(out_paths: dict[str, Path], evidence_dir: Path) -> None:
    """生成「旧版 / 新版 / 实机小尺寸」对比预览图。"""
    before_dir = evidence_dir / 'before'
    cell = 280
    gap = 8
    width = len(STATES) * (cell + gap) + gap
    row_h = cell + gap
    sheet = Image.new('RGB', (width, row_h * 2 + 180), (255, 255, 255))

    def paste_img(im: Image.Image, x: int, y: int, size: int, circle_bg=None):
        tile = Image.new('RGBA', (size, size), (0, 0, 0, 0))
        if circle_bg:
            d = ImageDraw.Draw(tile)
            d.ellipse((0, 0, size - 1, size - 1), fill=circle_bg)
        scaled = im.resize((size, size), Image.LANCZOS)
        tile.alpha_composite(scaled)
        sheet.paste(tile, (x, y), tile)

    for row, source_name in enumerate(['before', 'after']):
        for col, state in enumerate(STATES):
            path = before_dir / f'xiaoxi-{state}.png' if source_name == 'before' else out_paths[state]
            im = Image.open(path).convert('RGBA')
            tile_bg = Image.new('RGB', (cell, cell), (233, 241, 239) if source_name == 'after' else (247, 248, 248))
            preview = im.resize((cell - 16, cell - 16), Image.LANCZOS)
            tile_bg.paste(preview, (8, 8), preview)
            sheet.paste(tile_bg, (gap + col * (cell + gap), gap // 2 + row * row_h))
    # 第三行：新版头像在真实尺寸（64 / 52 / 38 / 34）圆形容器中的观感
    x = gap
    for state in STATES:
        im = Image.open(out_paths[state]).convert('RGBA')
        for size in (64, 52, 38, 34):
            y = row_h * 2 + (180 - size) // 2
            paste_img(im, x, y, size, circle_bg=(233, 241, 239, 255) if size != 52 else None)
            x += size + 14
        x += 24
    sheet.save(evidence_dir / 'preview-avatar-unify.png')


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument('--out-dir', default=str(DEFAULT_OUT_DIR))
    parser.add_argument('--evidence-dir', default=str(DEFAULT_EVIDENCE_DIR))
    args = parser.parse_args()

    out_dir = Path(args.out_dir)
    evidence_dir = Path(args.evidence_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    evidence_dir.mkdir(parents=True, exist_ok=True)

    mask = build_circular_mask()
    report = {'canvas': CANVAS, 'maskDiameter': MASK_DIAMETER, 'states': {}}
    out_paths: dict[str, Path] = {}
    hashes: dict[str, str] = {}
    for state in STATES:
        avatar, info = build_avatar(state, mask)
        path = out_dir / f'xiaoxi-{state}.png'
        avatar.save(path, format='PNG', optimize=True)
        out_paths[state] = path
        hashes[state] = sha256_short(path)
        info['bytes'] = path.stat().st_size
        info['sha256_12'] = hashes[state]
        report['states'][state] = info
        print(f"{state}: {path.name} {path.stat().st_size}B sha={hashes[state]} "
              f"opaque={info['opaquePixels']} ({info['opaqueRatioInDisc']}) crop={info['cropSide']} top={info['cropTop']} left={info['cropLeft']}")

    if len(set(hashes.values())) != len(hashes):
        raise ValueError('四态头像存在重复文件')
    report['uniqueHashes'] = len(set(hashes.values())) == len(hashes)

    build_preview(out_paths, evidence_dir)
    report['preview'] = 'preview-avatar-unify.png'
    (evidence_dir / 'build-report.json').write_text(
        json.dumps(report, ensure_ascii=False, indent=2) + '\n', encoding='utf-8'
    )
    print('report ->', evidence_dir / 'build-report.json')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())



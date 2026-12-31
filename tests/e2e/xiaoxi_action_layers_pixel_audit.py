"""像素级复核 idle_1 vs wave 8 帧：脚底基线、脚底中心、头中心；并输出拼接联系表。"""
from pathlib import Path
import json
import numpy as np
from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parents[2] / 'docs' / 'evidence' / 'xiaoxi-action-layers-20270101'
PACKS = ['sport', 'training', 'review', 'rest']
THR = 64


def metrics(path: Path):
    img = Image.open(path).convert('RGBA')
    arr = np.array(img)
    alpha = arr[:, :, 3] > THR
    ys, xs = np.where(alpha)
    if len(xs) == 0:
        return None
    minx, maxx, miny, maxy = int(xs.min()), int(xs.max()), int(ys.min()), int(ys.max())
    h = maxy - miny + 1
    # 头部：内容高度 5%–35% 行范围，逐行取 alpha>THR 的左右边界中心后平均
    head_rows = range(miny + int(round(h * 0.05)), miny + max(1, int(round(h * 0.35))))
    head_centers = []
    for y in head_rows:
        rxs = np.where(alpha[y])[0]
        if len(rxs):
            head_centers.append((rxs.min() + rxs.max()) / 2.0)
    # 脚底：底部 8% 内容高度（至少 4 行）
    foot_top = max(miny, maxy - max(3, int(round(h * 0.08))) + 1)
    foot_centers = []
    foot_widths = []
    for y in range(foot_top, maxy + 1):
        rxs = np.where(alpha[y])[0]
        if len(rxs):
            foot_centers.append((rxs.min() + rxs.max()) / 2.0)
            foot_widths.append(rxs.max() - rxs.min() + 1)
    return {
        'bbox': [minx, miny, maxx, maxy],
        'w': maxx - minx + 1,
        'h': h,
        'headCenterX': round(float(np.mean(head_centers)), 2) if head_centers else None,
        'footCenterX': round(float(np.mean(foot_centers)), 2) if foot_centers else None,
        'footBottomY': maxy,
        'footWidth': round(float(np.mean(foot_widths)), 2) if foot_widths else None,
    }


report = {}
for pack in PACKS:
    calm = metrics(OUT / f'calm-{pack}.png')
    frames = []
    for i in range(8):
        p = OUT / f'wave-{pack}-f{i}.png'
        m = metrics(p) if p.exists() else None
        frames.append({'frame': i, **m} if m else None)
    valid = [f for f in frames if f]
    foot_bottoms = [f['footBottomY'] for f in valid]
    foot_centers = [f['footCenterX'] for f in valid]
    head_centers = [f['headCenterX'] for f in valid]
    report[pack] = {
        'calm': calm,
        'frames': frames,
        'footBottomY': {'min': min(foot_bottoms), 'max': max(foot_bottoms), 'calm': calm['footBottomY'], 'maxDeltaFromCalm': max(abs(v - calm['footBottomY']) for v in foot_bottoms)},
        'footCenterXRange': round(max(foot_centers) - min(foot_centers), 2),
        'headCenterXRange': round(max(head_centers) - min(head_centers), 2),
        'headCenterDeltaFromCalmMax': round(max(abs(f['headCenterX'] - calm['headCenterX']) for f in valid), 2),
        'footCenterDeltaFromCalmMax': round(max(abs(f['footCenterX'] - calm['footCenterX']) for f in valid), 2),
    }

# 联系表：每行 calm idle_1 + wave f0..f7，统一放大 2 倍便于人眼复核
scale = 2
cell_w = 160 * scale
cell_h = 170 * scale
sheet = Image.new('RGB', (cell_w * 9, cell_h * 4), (245, 247, 246))
draw = ImageDraw.Draw(sheet)
for row, pack in enumerate(PACKS):
    names = [f'calm-{pack}.png'] + [f'wave-{pack}-f{i}.png' for i in range(8)]
    for col, name in enumerate(names):
        p = OUT / name
        if not p.exists():
            continue
        im = Image.open(p).convert('RGBA').resize((cell_w, cell_h), Image.Resampling.NEAREST)
        bg = Image.new('RGBA', im.size, (245, 247, 246, 255))
        bg.alpha_composite(im)
        sheet.paste(bg.convert('RGB'), (col * cell_w, row * cell_h))
        draw.text((col * cell_w + 6, row * cell_h + 6), 'calm' if col == 0 else f'f{col - 1}', fill=(20, 60, 56))
sheet.save(OUT / 'contact-calm-vs-wave.png')

(OUT / 'pixel-audit.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
print(json.dumps({pack: {
    'calm': report[pack]['calm'],
    'footBottomY': report[pack]['footBottomY'],
    'footCenterXRange': report[pack]['footCenterXRange'],
    'headCenterXRange': report[pack]['headCenterXRange'],
    'footCenterDeltaFromCalmMax': report[pack]['footCenterDeltaFromCalmMax'],
    'headCenterDeltaFromCalmMax': report[pack]['headCenterDeltaFromCalmMax'],
    'frameHeads': [f['headCenterX'] for f in report[pack]['frames'] if f],
    'frameFeet': [f['footCenterX'] for f in report[pack]['frames'] if f],
} for pack in PACKS}, ensure_ascii=False, indent=2))

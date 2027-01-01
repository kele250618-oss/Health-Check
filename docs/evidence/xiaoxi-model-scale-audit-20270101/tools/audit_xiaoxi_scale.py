import json, os, math
import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = r'C:\Users\ASUS\Desktop\Health Check\frontend\public'
OUT = r'C:\Users\ASUS\AppData\Local\Temp\xiaoxi_scale_audit'
os.makedirs(OUT, exist_ok=True)
ALPHA = 20
IDLE_RATIO = 0.88

def bbox_metrics(cell, threshold=ALPHA):
    arr = np.array(cell.convert('RGBA'))
    a = arr[..., 3]
    ys, xs = np.where(a > threshold)
    if len(xs) == 0:
        return None
    x0, x1, y0, y1 = int(xs.min()), int(xs.max()), int(ys.min()), int(ys.max())
    h, w = y1 - y0 + 1, x1 - x0 + 1
    area = int((a > threshold).sum())
    # head-region proxy: widest contiguous opaque run in top 35% rows (ignores detached side props)
    top_end = min(y1, y0 + max(3, int(round(h * 0.35))))
    max_run = 0
    for yy in range(y0, top_end + 1):
        row = a[yy] > threshold
        # contiguous runs
        padded = np.concatenate(([False], row, [False]))
        diffs = np.diff(padded.astype(np.int8))
        starts = np.where(diffs == 1)[0]
        ends = np.where(diffs == -1)[0]
        for s, e in zip(starts, ends):
            if e - s > max_run:
                max_run = int(e - s)
    # foot band center (bottom 8% rows)
    band_y0 = max(y0, y1 - max(2, int(round(h * 0.08))) + 1)
    fy, fx = np.where(a[band_y0:y1 + 1] > threshold)
    foot_x = float(fx.mean()) if len(fx) else float((x0 + x1) / 2)
    # alpha centroid x
    cy, cx = np.where(a > threshold)
    centroid_x = float(cx.mean()) if len(cx) else foot_x
    return dict(x0=x0, y0=y0, x1=x1, y1=y1, w=w, h=h, area=area, top_band_run=max_run, foot_x=round(foot_x, 2), centroid_x=round(centroid_x, 2))

def load_sheet(rel):
    return Image.open(os.path.join(ROOT, rel)).convert('RGBA')

def cells_horizontal(img, fw, fh, n):
    return [img.crop((i * fw, 0, (i + 1) * fw, fh)) for i in range(n)]

def cells_grid(img, fw, fh, cols, rows):
    return [img.crop(((i % cols) * fw, (i // cols) * fh, (i % cols + 1) * fw, (i // cols + 1) * fh)) for i in range(cols * rows)]

report = {}

# ---------- Outfits ----------
outfits = {}
for outfit in ['sport', 'training', 'review', 'rest']:
    img = load_sheet(f'assets/outfits/{outfit}/spritesheet_all.png')
    man = json.load(open(os.path.join(ROOT, f'assets/outfits/{outfit}/manifest.json'), encoding='utf-8'))
    frames = {}
    for key, pos in man['frames'].items():
        cell = img.crop((pos['col'] * 200, pos['row'] * 200, (pos['col'] + 1) * 200, (pos['row'] + 1) * 200))
        m = bbox_metrics(cell)
        if m:
            frames[key] = m
    outfits[outfit] = frames
report['outfits'] = outfits

# ---------- Action flows ----------
def action_specs():
    return {
        'neutral_wave': ('characters/xiaoxi/actions/neutral_wave_4f.png', 336, 756, 4, 1.096),
        'happy': ('characters/xiaoxi/actions/happy_4f.png', 336, 756, 4, 1.165),
        'angry_pout': ('characters/xiaoxi/actions/angry_pout_4f.png', 336, 756, 4, 1.044),
        'sad': ('characters/xiaoxi/actions/sad_4f.png', 336, 756, 4, 1.016),
        'wave_sport': ('characters/xiaoxi/actions/wave_sport_8f.png', 192, 448, 8, 1.2437),
        'wave_training': ('characters/xiaoxi/actions/wave_training_8f.png', 192, 448, 8, 1.2437),
        'wave_review': ('characters/xiaoxi/actions/wave_review_8f.png', 192, 448, 8, 1.2437),
        'wave_rest': ('characters/xiaoxi/actions/wave_rest_8f.png', 192, 448, 8, 1.2437),
        'cheer': ('characters/xiaoxi/actions/cheer_8f.png', 192, 448, 8, 1.146),
        'headpat_sport': ('characters/xiaoxi/headpats/headpat_sport.png', 192, 448, 16, 0.88*448/316),
        'headpat_training': ('characters/xiaoxi/headpats/headpat_training.png', 192, 448, 16, 0.88*448/316),
        'headpat_review': ('characters/xiaoxi/headpats/headpat_review.png', 192, 448, 16, 0.88*448/317),
        'headpat_rest': ('characters/xiaoxi/headpats/headpat_rest.png', 192, 448, 16, 0.88*448/317),
    }

actions = {}
for name, (rel, fw, fh, n, ratio) in action_specs().items():
    img = load_sheet(rel)
    frames = []
    for i, c in enumerate(cells_horizontal(img, fw, fh, n)):
        m = bbox_metrics(c)
        if m is None:
            frames.append(None); continue
        # rendered at visualSize 128
        vis = 128.0
        s = vis * ratio / fh
        m2 = dict(m)
        m2['rendered_h'] = round(m['h'] * s, 2)
        m2['rendered_w'] = round(m['w'] * s, 2)
        m2['height_vs_idle'] = round((m['h'] * s) / (0.88 * vis), 4)
        m2['width_vs_idle'] = round((m['w'] * s) / (0.88 * vis), 4)
        m2['headrun_rendered'] = round(m['top_band_run'] * s, 2)
        frames.append(m2)
    actions[name] = frames
report['actions'] = actions

# ---------- Sleep sheets ----------
sleep_sheets = {
    'sport': ('assets/sleep/xiaoxi_sleep_sheet.png', 336, 378, 4, 4, 0.88*378/313),
    'review': ('assets/sleep/review/xiaoxi_sleep_review_sheet.png', 224, 224, 5, 4, 0.88*224/210),
    'rest': ('assets/sleep/rest/xiaoxi_sleep_sheet.png', 336, 378, 4, 2, 0.88*378/367),
    'training': ('assets/sleep/training.png', 384, 512, 4, 2, 0.88*512/443),
}
sleep = {}
for name, (rel, fw, fh, cols, rows, ratio) in sleep_sheets.items():
    img = load_sheet(rel)
    frames = []
    for i, c in enumerate(cells_grid(img, fw, fh, cols, rows)):
        m = bbox_metrics(c)
        if m is None:
            frames.append(None); continue
        vis = 128.0
        s = vis * ratio / fh
        m2 = dict(m)
        m2['rendered_h'] = round(m['h'] * s, 2)
        m2['rendered_w'] = round(m['w'] * s, 2)
        m2['height_vs_idle'] = round((m['h'] * s) / (0.88 * vis), 4)
        m2['width_vs_idle'] = round((m['w'] * s) / (0.88 * vis), 4)
        m2['headrun_rendered'] = round(m['top_band_run'] * s, 2)
        frames.append(m2)
    sleep[name] = frames
report['sleep'] = sleep

# ---------- Relax ----------
relax = []
img = load_sheet('assets/relax/xiaoxi_relax_sheet.png')
for i, c in enumerate(cells_grid(img, 336, 378, 4, 2)):
    m = bbox_metrics(c)
    if m is None:
        relax.append(None); continue
    vis = 128.0
    s = vis * (0.88*378/340) / 378
    m2 = dict(m)
    m2['rendered_h'] = round(m['h'] * s, 2)
    m2['rendered_w'] = round(m['w'] * s, 2)
    m2['height_vs_idle'] = round((m['h'] * s) / (0.88 * vis), 4)
    m2['width_vs_idle'] = round((m['w'] * s) / (0.88 * vis), 4)
    m2['headrun_rendered'] = round(m['top_band_run'] * s, 2)
    relax.append(m2)
report['relax'] = relax

with open(os.path.join(OUT, 'metrics.json'), 'w', encoding='utf-8') as f:
    json.dump(report, f, ensure_ascii=False, indent=2)

# Print concise tables
def print_frames(label, frames, keys=('h','w','height_vs_idle','width_vs_idle','headrun_rendered','foot_x')):
    print(f'\n== {label} ==')
    for i, m in enumerate(frames):
        if not m:
            print(i, 'EMPTY'); continue
        print(f"{i:2d}: " + ' '.join(f"{k}={m.get(k)}" for k in keys))

print('OUTFITS idle/lifted')
for o, frames in outfits.items():
    print(f'\n-- {o} --')
    for k in ['idle_1','idle_3','lifted_1','lifted_2','lifted_3','lifted_4','walk_r_1','walk_r_2','walk_r_3','walk_r_4','turn_front']:
        if k in frames:
            m = frames[k]
            print(f"{k:16s} h={m['h']:3d} w={m['w']:3d} x0={m['x0']:3d} x1={m['x1']:3d} y0={m['y0']:3d} y1={m['y1']:3d} headrun={m['top_band_run']:3d} footx={m['foot_x']}")
print('\nACTION FLOWS')
for name, frames in actions.items():
    print_frames(name, frames, ('h','w','rendered_h','rendered_w','height_vs_idle','width_vs_idle','headrun_rendered'))
print('\nSLEEP')
for name, frames in sleep.items():
    print_frames(name, frames, ('h','w','rendered_h','rendered_w','height_vs_idle','width_vs_idle','headrun_rendered'))
print_frames('RELAX', relax, ('h','w','rendered_h','rendered_w','height_vs_idle','width_vs_idle','headrun_rendered'))

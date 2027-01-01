import json, os, math
import numpy as np
import cv2
from PIL import Image, ImageDraw, ImageFont

ROOT = r'C:\Users\ASUS\Desktop\Health Check\frontend\public'
OUT = r'C:\Users\ASUS\AppData\Local\Temp\xiaoxi_scale_audit'
os.makedirs(OUT, exist_ok=True)
VIS = 128.0
TILE_W, TILE_H = 310, 390
BASE_Y = 355
SCALE = 2.2
ALPHA = 20

def font(sz=14):
    for p in [r'C:\Windows\Fonts\msyh.ttc', r'C:\Windows\Fonts\segoeui.ttf']:
        if os.path.exists(p):
            try: return ImageFont.truetype(p, sz)
            except Exception: pass
    return ImageFont.load_default()

F = font(13)
F_SM = font(11)

def load(rel):
    return Image.open(os.path.join(ROOT, rel)).convert('RGBA')

def split_h(img, fw, fh, n):
    return [img.crop((i*fw, 0, (i+1)*fw, fh)) for i in range(n)]

def split_grid(img, fw, fh, cols, rows):
    return [img.crop(((i%cols)*fw, (i//cols)*fh, (i%cols+1)*fw, (i//cols+1)*fh)) for i in range(cols*rows)]

def largest_cc_metrics(cell, thr=ALPHA):
    arr = np.array(cell)
    mask = (arr[..., 3] > thr).astype(np.uint8)
    n, labels, stats, cents = cv2.connectedComponentsWithStats(mask, 8)
    if n <= 1:
        return None
    # choose component with max area
    idx = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
    x, y, w, h, area = [int(v) for v in stats[idx]]
    comp = (labels == idx)
    # row widths of the main component
    widths = comp.sum(axis=1)
    ys = np.where(widths > 0)[0]
    top = int(ys.min())
    # head width: max contiguous horizontal run within top 40% of main bbox, near horizontal center
    # Use row at 18%, 24%, 30% of bbox height and max contiguous run around centroid x
    cx = int(round(cents[idx][0]))
    samples = []
    for frac in (0.16, 0.22, 0.28, 0.34):
        yy = min(h - 1, int(round(h * frac)))
        row = comp[y + yy]
        # contiguous run containing or nearest cx
        if not row[cx]:
            # nearest True
            idxs = np.where(row)[0]
            if len(idxs) == 0: samples.append(0); continue
            nx = idxs[np.argmin(np.abs(idxs - cx))]
        else:
            nx = cx
        l = nx
        while l > 0 and row[l-1]: l -= 1
        r = nx
        while r < row.shape[0]-1 and row[r+1]: r += 1
        samples.append(int(r - l + 1))
    top_run_max = 0
    for yy in range(h):
        row = comp[y + yy]
        if not row.any(): continue
        padded = np.concatenate(([False], row, [False]))
        d = np.diff(padded.astype(np.int8))
        starts = np.where(d == 1)[0]; ends = np.where(d == -1)[0]
        if len(starts):
            top_run_max = max(top_run_max, int((ends - starts).max()))
    # head sample: median of row runs at 22-28% height
    head_med = float(np.median(samples[1:3])) if len(samples) >= 3 else 0.0
    return dict(x=x, y=y, w=w, h=h, area=area, head_med=head_med, row_runs=samples, max_run=top_run_max, cx=float(cents[idx][0]))

def make_tile(cell, sx_scale, sx_anchor_x, sx_anchor_y, label, sub='', ref_line=True, tile_w=TILE_W, tile_h=TILE_H, zoom=SCALE):
    # cell is cropped source with frameW/H; rendered using scale sx_scale, anchored to BASE_Y at anchor ratio
    fw, fh = cell.size
    out = Image.new('RGBA', (tile_w, tile_h), (246, 248, 247, 255))
    d = ImageDraw.Draw(out)
    if ref_line:
        d.line([(8, BASE_Y), (tile_w-8, BASE_Y)], fill=(200, 80, 80, 130), width=1)
    # source scaled to target pixels at zoom
    target_w = max(1, int(round(fw * sx_scale * zoom)))
    target_h = max(1, int(round(fh * sx_scale * zoom)))
    scaled = cell.resize((target_w, target_h), Image.Resampling.LANCZOS)
    px = int(round(tile_w/2 - fw * sx_scale * zoom * sx_anchor_x))
    py = int(round(BASE_Y - fh * sx_scale * zoom * sx_anchor_y))
    out.alpha_composite(scaled, (px, py))
    d = ImageDraw.Draw(out)
    d.rectangle([0,0,tile_w-1,tile_h-1], outline=(218,226,224,255), width=1)
    d.text((6, 4), label, fill=(20,40,36,255), font=F)
    if sub:
        d.text((6, tile_h - 16), sub, fill=(70,90,86,255), font=F_SM)
    return out

def save_sheet(tiles, cols, path, title=''):
    rows = math.ceil(len(tiles)/cols)
    sheet = Image.new('RGBA', (cols*TILE_W, rows*TILE_H + (26 if title else 0)), (255,255,255,255))
    d = ImageDraw.Draw(sheet)
    if title:
        d.text((8, 5), title, fill=(20,40,36,255), font=font(16))
    y0 = 26 if title else 0
    for i, t in enumerate(tiles):
        sheet.alpha_composite(t, ((i%cols)*TILE_W, y0 + (i//cols)*TILE_H))
    sheet.convert('RGB').save(path)
    return sheet.size

# Reference idle per outfit at live scale (cell 200, scale=VIS/200, anchor 0.5, baseline 189/200)
def idle_tile(outfit):
    img = load(f'assets/outfits/{outfit}/spritesheet_all.png')
    cell = img.crop((0,0,200,200))
    label = f'idle {outfit}'
    return make_tile(cell, VIS/200, 0.5, 189/200, label, 'baseline 176/200')

# Action flows
specs = [
    ('neutral_wave', 'characters/xiaoxi/actions/neutral_wave_4f.png', 336, 756, 4, 1.096, 'sport'),
    ('happy', 'characters/xiaoxi/actions/happy_4f.png', 336, 756, 4, 1.165, 'sport'),
    ('angry_pout', 'characters/xiaoxi/actions/angry_pout_4f.png', 336, 756, 4, 1.044, 'sport'),
    ('sad', 'characters/xiaoxi/actions/sad_4f.png', 336, 756, 4, 1.016, 'sport'),
    ('wave_sport', 'characters/xiaoxi/actions/wave_sport_8f.png', 192, 448, 8, 1.2437, 'sport'),
    ('wave_training', 'characters/xiaoxi/actions/wave_training_8f.png', 192, 448, 8, 1.2437, 'training'),
    ('wave_review', 'characters/xiaoxi/actions/wave_review_8f.png', 192, 448, 8, 1.2437, 'review'),
    ('wave_rest', 'characters/xiaoxi/actions/wave_rest_8f.png', 192, 448, 8, 1.2437, 'rest'),
    ('cheer', 'characters/xiaoxi/actions/cheer_8f.png', 192, 448, 8, 1.146, 'sport'),
    ('headpat_sport', 'characters/xiaoxi/headpats/headpat_sport.png', 192, 448, 16, 0.88*448/316, 'sport'),
    ('headpat_training', 'characters/xiaoxi/headpats/headpat_training.png', 192, 448, 16, 0.88*448/316, 'training'),
    ('headpat_review', 'characters/xiaoxi/headpats/headpat_review.png', 192, 448, 16, 0.88*448/317, 'review'),
    ('headpat_rest', 'characters/xiaoxi/headpats/headpat_rest.png', 192, 448, 16, 0.88*448/317, 'rest'),
]
for name, rel, fw, fh, n, ratio, outfit in specs:
    img = load(rel)
    cells = split_h(img, fw, fh, n)
    sc = VIS * ratio / fh
    tiles = [idle_tile(outfit)]
    stats_out = []
    for i, c in enumerate(cells):
        m = largest_cc_metrics(c)
        sub = ''
        if m:
            m['rendered_main_h'] = round(m['h'] * sc, 2)
            m['height_vs_idle'] = round(m['rendered_main_h'] / (0.88*VIS), 4)
            m['rendered_head_w'] = round(m['head_med'] * sc, 2)
            sub = f"h {m['height_vs_idle']:.3f}  head {m['rendered_head_w']:.1f}"
            stats_out.append(m)
        tiles.append(make_tile(c, sc, 0.5, 1.0, f'{name} f{i}', sub))
    cols = 5 if n <= 4 else 6
    save_sheet(tiles, cols, os.path.join(OUT, f'{name}.png'), f'{name}  ({fw}x{fh} x {n}, ratio {ratio:.4f})')
    print('\n', name, 'ratio', round(ratio,4))
    for i, m in enumerate(stats_out):
        print(f" f{i:02d}: main bbox {m['w']}x{m['h']} (rendH {m['rendered_main_h']} = {m['height_vs_idle']:.3f}x idle) headW ~{m['rendered_head_w']} runs={m['row_runs']} area={m['area']}")

# Sleep sheets
sleep_specs = [
    ('sleep_sport', 'assets/sleep/xiaoxi_sleep_sheet.png', 336, 378, 4, 4, 0.88*378/313, 'sport'),
    ('sleep_review', 'assets/sleep/review/xiaoxi_sleep_review_sheet.png', 224, 224, 5, 4, 0.88*224/210, 'review'),
    ('sleep_rest', 'assets/sleep/rest/xiaoxi_sleep_sheet.png', 336, 378, 4, 2, 0.88*378/367, 'rest'),
    ('sleep_training', 'assets/sleep/training.png', 384, 512, 4, 2, 0.88*512/443, 'training'),
]
for name, rel, fw, fh, cols, rows, ratio, outfit in sleep_specs:
    img = load(rel)
    cells = split_grid(img, fw, fh, cols, rows)
    sc = VIS * ratio / fh
    tiles = [idle_tile(outfit)]
    stats_out = []
    for i, c in enumerate(cells):
        m = largest_cc_metrics(c)
        sub = ''
        if m:
            m['rendered_main_h'] = round(m['h'] * sc, 2)
            m['height_vs_idle'] = round(m['rendered_main_h'] / (0.88*VIS), 4)
            m['rendered_head_w'] = round(m['head_med'] * sc, 2)
            sub = f"h {m['height_vs_idle']:.3f}  head {m['rendered_head_w']:.1f}"
            stats_out.append(m)
        tiles.append(make_tile(c, sc, 0.5, 1.0, f'{name} f{i}', sub))
    save_sheet(tiles, 5, os.path.join(OUT, f'{name}.png'), f'{name} ({fw}x{fh}, ratio {ratio:.4f})')
    print('\n', name, 'ratio', round(ratio,4))
    for i, m in enumerate(stats_out):
        print(f" f{i:02d}: main bbox {m['w']}x{m['h']} (rendH {m['rendered_main_h']} = {m['height_vs_idle']:.3f}x idle) headW ~{m['rendered_head_w']} runs={m['row_runs']} area={m['area']}")

# Relax 8f
img = load('assets/relax/xiaoxi_relax_sheet.png')
cells = split_grid(img, 336, 378, 4, 2)
ratio = 0.88*378/340
sc = VIS * ratio / 378
tiles = [idle_tile('sport')]
for i, c in enumerate(cells):
    m = largest_cc_metrics(c)
    sub = ''
    if m:
        m['rendered_main_h'] = round(m['h']*sc, 2)
        m['height_vs_idle'] = round(m['rendered_main_h']/(0.88*VIS), 4)
        m['rendered_head_w'] = round(m['head_med']*sc, 2)
        sub = f"h {m['height_vs_idle']:.3f}  head {m['rendered_head_w']:.1f}"
    tiles.append(make_tile(c, sc, 0.5, 370/378, f'relax f{i}', sub))
save_sheet(tiles, 5, os.path.join(OUT, 'relax.png'), f'relax 8f (336x378, ratio {ratio:.4f})')
print('\nrelax ratio', round(ratio,4))
for i, c in enumerate(cells):
    m = largest_cc_metrics(c)
    sc2 = VIS * ratio / 378
    print(f" f{i}: main bbox {m['w']}x{m['h']} (rendH {round(m['h']*sc2,2)} = {round(m['h']*sc2/(0.88*VIS),3)}x idle) headW ~{round(m['head_med']*sc2,2)} runs={m['row_runs']} area={m['area']}")

# Outfit idle/lifted/walk compare for each outfit
for outfit in ['sport','training','review','rest']:
    img = load(f'assets/outfits/{outfit}/spritesheet_all.png')
    man = json.load(open(os.path.join(ROOT, f'assets/outfits/{outfit}/manifest.json'), encoding='utf-8'))
    tiles = []
    for key in ['idle_1','idle_3','lifted_1','lifted_2','lifted_3','lifted_4','walk_r_1','walk_r_2','walk_r_3','walk_r_4']:
        pos = man['frames'].get(key)
        if not pos: continue
        c = img.crop((pos['col']*200, pos['row']*200, (pos['col']+1)*200, (pos['row']+1)*200))
        m = largest_cc_metrics(c)
        sub = f"h {m['h']} w {m['w']}" if m else ''
        tiles.append(make_tile(c, VIS/200, 0.5, 189/200, key, sub))
    save_sheet(tiles, 5, os.path.join(OUT, f'outfit_{outfit}.png'), f'outfit {outfit} 200x200')
    print('\noutfit', outfit)
    for key in ['idle_1','idle_3','lifted_1','lifted_2','lifted_3','lifted_4','walk_r_1','walk_r_2','walk_r_3','walk_r_4','turn_front']:
        pos = man['frames'].get(key)
        if not pos: continue
        c = img.crop((pos['col']*200, pos['row']*200, (pos['col']+1)*200, (pos['row']+1)*200))
        m = largest_cc_metrics(c)
        print(f" {key:12s}: main {m['w']}x{m['h']} headW~{m['head_med']} runs={m['row_runs']} area={m['area']}")
print('\nSaved contact sheets to', OUT)

import sys, json, shutil
from pathlib import Path
TMP = Path(r"C:\Users\ASUS\Desktop\Health Check\.tmp-relax-interp")
sys.path.insert(0, r"C:\Users\ASUS\Desktop\Health Check\.tmp-pydeps")
sys.path.insert(0, str(TMP / "rife_run"))
import numpy as np
import torch
import cv2
from PIL import Image
from train_log.IFNet_HDv3 import IFNet

OUT = TMP / "seq"
OUT.mkdir(parents=True, exist_ok=True)
CELl_W, CELL_H = 336, 378

sd = torch.load(TMP / "rife_run" / "flownet.pkl", map_location="cpu", weights_only=False)
net = IFNet()
net.load_state_dict({k.replace("module.", ""): v for k, v in sd.items()}, strict=False)
net.eval()

keyframes = [np.asarray(Image.open(TMP / f"clean_{i}.png").convert("RGBA")) for i in range(8)]

def infer(im0, im1, t):
    h, w = im0.shape[:2]
    ph = ((h - 1) // 64 + 1) * 64
    pw = ((w - 1) // 64 + 1) * 64
    a = torch.from_numpy(im0).permute(2, 0, 1).unsqueeze(0).float()
    b = torch.from_numpy(im1).permute(2, 0, 1).unsqueeze(0).float()
    a = torch.nn.functional.pad(a, (0, pw - w, 0, ph - h))
    b = torch.nn.functional.pad(b, (0, pw - w, 0, ph - h))
    with torch.no_grad():
        _, _, merged = net(torch.cat((a, b), 1), t, [16, 8, 4, 2, 1])
    return np.clip(merged[-1][0].permute(1, 2, 0).cpu().numpy()[:h, :w], 0, 1)

def defringe_rgba(rgba, passes=5, alpha_thresh=245):
    a = rgba.astype(np.float32)
    alpha = a[:, :, 3]
    rgb = a[:, :, :3].copy()
    known = alpha >= alpha_thresh
    out = rgb.copy()
    for _ in range(passes):
        acc = np.zeros_like(out); cnt = np.zeros(alpha.shape, dtype=np.float32)
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                if dx == 0 and dy == 0: continue
                sk = np.zeros_like(known); so = np.zeros_like(out)
                ys0, ys1 = max(0, dy), alpha.shape[0] + min(0, dy)
                xs0, xs1 = max(0, dx), alpha.shape[1] + min(0, dx)
                yd0, yd1 = max(0, -dy), alpha.shape[0] + min(0, -dy)
                xd0, xd1 = max(0, -dx), alpha.shape[1] + min(0, -dx)
                so[yd0:yd1, xd0:xd1] = out[ys0:ys1, xs0:xs1]
                sk[yd0:yd1, xd0:xd1] = known[ys0:ys1, xs0:xs1]
                acc += so * sk[..., None]; cnt += sk
        fill = (~known) & (cnt > 0) & (alpha > 0)
        out[fill] = acc[fill] / cnt[fill][:, None]
        known = known | fill
    res = rgba.copy()
    res[:, :, :3] = np.clip(out, 0, 255).astype(np.uint8)
    return res

def cleanup_alpha(rgba):
    out = rgba.copy()
    a = out[:, :, 3]
    a[a >= 242] = 255
    a[a <= 4] = 0
    out[out[:, :, 3] == 0, :3] = 0
    # remove tiny isolated components and fill tiny holes
    binm = (out[:, :, 3] > 18).astype(np.uint8)
    n, labels, stats, _ = cv2.connectedComponentsWithStats(binm, 8)
    if n > 1:
        keep = np.zeros_like(binm)
        for j in range(1, n):
            if stats[j, cv2.CC_STAT_AREA] >= 16:
                keep[labels == j] = 1
        if keep.sum() > 0:
            out[(binm == 1) & (keep == 0)] = 0
    return defringe_rgba(out, passes=5)

def rife_interp(A, B, t):
    a = A.astype(np.float32) / 255.0; b = B.astype(np.float32) / 255.0
    alA, alB = a[:, :, 3], b[:, :, 3]
    rgbA, rgbB = a[:, :, :3], b[:, :, :3]
    aA = np.repeat(alA[:, :, None], 3, axis=2); aB = np.repeat(alB[:, :, None], 3, axis=2)
    alpha = np.clip(infer(aA, aB, t)[:, :, 0], 0, 1)
    premA = rgbA * alA[:, :, None]; premB = rgbB * alB[:, :, None]
    out_black = infer(premA, premB, t)
    safe = np.maximum(alpha, 1e-3)
    rgb = np.clip(out_black / safe[:, :, None], 0, 1)
    out = np.zeros((A.shape[0], A.shape[1], 4), dtype=np.uint8)
    out[:, :, :3] = (rgb * 255).astype(np.uint8)
    out[:, :, 3] = (alpha * 255).astype(np.uint8)
    return cleanup_alpha(out)

def make_lean_frames(base):
    # split character (largest component) vs fixed props (bottle, etc.)
    mask = (base[:, :, 3] > 40).astype(np.uint8)
    n, labels, stats, _ = cv2.connectedComponentsWithStats(mask, 8)
    order = sorted(range(1, n), key=lambda j: stats[j, cv2.CC_STAT_AREA], reverse=True)
    char_label = order[0]
    char_mask = (labels == char_label)
    # dilate slightly so we keep soft edge pixels of the character
    char_soft = cv2.dilate(char_mask.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0
    char = base.copy(); char[~char_soft] = 0
    props = base.copy(); props[char_soft] = 0
    # clean props: keep components >= 16 px
    pbin = (props[:, :, 3] > 18).astype(np.uint8)
    n2, lab2, st2, _ = cv2.connectedComponentsWithStats(pbin, 8)
    keep = np.zeros_like(pbin)
    for j in range(1, n2):
        if st2[j, cv2.CC_STAT_AREA] >= 16:
            keep[lab2 == j] = 1
    props[(pbin == 1) & (keep == 0)] = 0
    angles = [0, 4, 8, 8, 4, 0, -4, -8, -8, -4, 0]
    frames = []
    for ang in angles:
        M = cv2.getRotationMatrix2D((CELl_W / 2, 370), -ang, 1.0)  # positive ang leans right visually
        warped = cv2.warpAffine(char, M, (CELl_W, CELL_H), flags=cv2.INTER_LINEAR,
                                borderMode=cv2.BORDER_CONSTANT, borderValue=(0, 0, 0, 0))
        out = warped.copy()
        # overlay props where prop exists (bottle stays planted on ground)
        pm = props[:, :, 3] > 0
        out[pm] = props[pm]
        frames.append(cleanup_alpha(out))
    return frames

# transitions
T01 = [rife_interp(keyframes[0], keyframes[1], t) for t in np.linspace(1 / 5, 4 / 5, 4)]
T12 = [rife_interp(keyframes[1], keyframes[2], t) for t in np.linspace(1 / 5, 4 / 5, 4)]
T23 = [rife_interp(keyframes[2], keyframes[3], t) for t in np.linspace(1 / 5, 4 / 5, 4)]
T34 = [rife_interp(keyframes[3], keyframes[4], t) for t in np.linspace(1 / 6, 5 / 6, 5)]
T47 = [rife_interp(keyframes[4], keyframes[7], t) for t in np.linspace(1 / 7, 6 / 7, 6)]
LEAN = make_lean_frames(keyframes[4])

seq = []
meta = []

def add(frame, stage, dur):
    seq.append(frame)
    meta.append({"index": len(seq) - 1, "stage": stage, "durationMs": int(dur)})

add(keyframes[0], "stand-ready", 550)
for i, m in enumerate(T01): add(m, f"to-pick-{i+1}", 65)
add(keyframes[1], "pick-bottle", 250)
for i, m in enumerate(T12): add(m, f"to-drink-{i+1}", 65)
add(keyframes[2], "drink", 1050)
for i, m in enumerate(T23): add(m, f"to-putdown-{i+1}", 65)
add(keyframes[3], "put-down", 250)
for i, m in enumerate(T34): add(m, f"to-arms-up-{i+1}", 65)
add(keyframes[4], "arms-up", 350)
lean_durs = [120, 100, 100, 100, 90, 80, 90, 100, 100, 100, 125]
for i, (fr, d) in enumerate(zip(LEAN, lean_durs)): add(fr, f"stretch-lean-{i}", d)
for i, m in enumerate(T47): add(m, f"to-relax-{i+1}", 65)
add(keyframes[7], "relax", 550)

assert len(seq) == 40, len(seq)
assert sum(m["durationMs"] for m in meta) == 5600, sum(m["durationMs"] for m in meta)
print("sequence frames:", len(seq), "total ms:", sum(m["durationMs"] for m in meta))

for i, fr in enumerate(seq):
    Image.fromarray(fr, "RGBA").save(OUT / f"relax_seq_{i:02d}.png", optimize=True)

# compose sheet 8 cols x 5 rows
cols, rows = 8, 5
sheet = np.zeros((CELL_H * rows, CELl_W * cols, 4), dtype=np.uint8)
for i, fr in enumerate(seq):
    r, c = divmod(i, cols)
    sheet[r * CELL_H:(r + 1) * CELL_H, c * CELl_W:(c + 1) * CELl_W] = fr
sheet_img = Image.fromarray(sheet, "RGBA")
sheet_img.save(OUT / "sheet.png", optimize=True)
sheet_img.save(OUT / "sheet.webp", quality=92, method=6)
print("sheet png bytes", (OUT / "sheet.png").stat().st_size, "webp bytes", (OUT / "sheet.webp").stat().st_size)

# stats & ASCII quality checks
def white_stats(fr):
    a = fr[:, :, 3].astype(np.int16); rgb = fr[:, :, :3].astype(np.int16)
    semi = (a > 8) & (a < 240)
    nw = semi & (rgb.min(axis=2) >= 200) & ((rgb.max(axis=2) - rgb.min(axis=2)) <= 28)
    return int(semi.sum()), int(nw.sum())
for i in [0, 5, 10, 21, 22, 24, 33, 39]:
    print("frame", i, meta[i]["stage"], meta[i]["durationMs"], "semi/white", white_stats(seq[i]))
for i in range(len(seq)):
    sw = white_stats(seq[i])[1]
    if sw > 40:
        print("WARN white fringe", i, meta[i]["stage"], sw)

def ascii_alpha(fr, w=44, h=28):
    a = fr[:, :, 3].astype(np.float32)
    small = cv2.resize(a, (w, h), interpolation=cv2.INTER_AREA)
    chars = " .:-=+*#%@"
    return "\n".join("".join(chars[min(9, int(small[y, x] / 255.0 * 9.99))] for x in range(w)) for y in range(h))

for idx in [2, 7, 13, 18, 24, 36]:
    print(f"--- frame {idx} {meta[idx]['stage']} ---")
    print(ascii_alpha(seq[idx]))

json.dump({"frames": meta, "totalMs": 5600, "sheet": {"cols": cols, "rows": rows, "cellWidth": CELl_W, "cellHeight": CELL_H}}, open(OUT / "seq_meta.json", "w", encoding="utf-8"), ensure_ascii=False, indent=2)
print("DONE")

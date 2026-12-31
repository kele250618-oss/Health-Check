import sys
from pathlib import Path
sys.path.insert(0, r"C:\Users\ASUS\Desktop\Health Check\.tmp-pydeps")
import numpy as np, cv2
from PIL import Image
ROOT = Path(r"C:\Users\ASUS\Desktop\Health Check")
SEQ = ROOT / ".tmp-relax-interp" / "seq"
# Remove translucent ground-bottle component during 3->4 transition (frames 17-20);
# the opaque bottle appears at keyframe 4 (index 21).
for i in [17, 18, 19, 20]:
    p = SEQ / f"relax_seq_{i:02d}.png"
    im = Image.open(p).convert("RGBA"); a = np.asarray(im).copy()
    mask = (a[:, :, 3] > 18).astype(np.uint8)
    n, labels, stats, _ = cv2.connectedComponentsWithStats(mask, 8)
    removed = 0
    for j in range(1, n):
        x, y, w, h, area = [int(v) for v in stats[j]]
        if x >= 200 and y >= 280 and 400 <= area <= 4000:
            a[labels == j] = 0
            removed += 1
    Image.fromarray(a, "RGBA").save(p, optimize=True)
    print("frame", i, "removed bottle comps", removed)
# recompose sheet
frames = [np.asarray(Image.open(SEQ / f"relax_seq_{i:02d}.png").convert("RGBA")) for i in range(40)]
sheet = np.zeros((378 * 5, 336 * 8, 4), dtype=np.uint8)
for i, fr in enumerate(frames):
    r, c = divmod(i, 8)
    sheet[r * 378:(r + 1) * 378, c * 336:(c + 1) * 336] = fr
Image.fromarray(sheet, "RGBA").save(SEQ / "sheet.png", optimize=True)
Image.fromarray(sheet, "RGBA").save(SEQ / "sheet.webp", quality=92, method=6)
print("sheet rebuilt", (SEQ / "sheet.png").stat().st_size, (SEQ / "sheet.webp").stat().st_size)

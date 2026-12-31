import json, shutil, hashlib
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(r"C:\Users\ASUS\Desktop\Health Check")
TMP = ROOT / ".tmp-relax-interp"
SRC = TMP / "seq"
PUB = ROOT / "frontend" / "public" / "assets" / "relax"
EV = ROOT / "docs" / "evidence" / "xiaoxi-sport-relax-20261231"

meta = json.loads((SRC / "seq_meta.json").read_text(encoding="utf-8"))
frames_meta = meta["frames"]
labels = {
    "stand-ready": "运动后站立，准备补水",
    "pick-bottle": "拿起水瓶",
    "drink": "举瓶补水",
    "put-down": "喝完收起水瓶",
    "arms-up": "水瓶放在脚边，双臂上举拉伸",
    "relax": "双臂收回，放松站立",
}
def label_for(stage, i):
    base = stage.split("-")
    if stage.startswith("to-pick"): return f"补间：站立→拿起水瓶 #{i}"
    if stage.startswith("to-drink"): return f"补间：拿起水瓶→举瓶补水 #{i}"
    if stage.startswith("to-putdown"): return f"补间：举瓶补水→收起水瓶 #{i}"
    if stage.startswith("to-arms-up"): return f"补间：收起水瓶→双臂上举 #{i}"
    if stage.startswith("to-relax"): return f"补间：双臂上举→放松站立 #{i}"
    if stage.startswith("stretch-lean-"):
        li = int(stage.rsplit("-", 1)[1])
        ang = [0, 4, 8, 8, 4, 0, -4, -8, -8, -4, 0][li]
        return f"举臂侧向拉伸（身体倾斜 {ang:+d}°）" if ang else "举臂回正"
    return labels.get(stage, stage)

# white/alpha validation
def stats(path):
    a = np.asarray(Image.open(path).convert("RGBA"))
    al = a[:, :, 3].astype(np.int16); rgb = a[:, :, :3].astype(np.int16)
    semi = (al > 8) & (al < 240)
    nw = semi & (rgb.min(axis=2) >= 200) & ((rgb.max(axis=2) - rgb.min(axis=2)) <= 28)
    return {"opaquePixels": int((al > 200).sum()), "semiPixels": int(semi.sum()), "semiWhitePixels": int(nw.sum())}

frames_out = []
max_sw = 0
for m in frames_meta:
    idx = m["index"]
    r, c = divmod(idx, 8)
    p = SRC / f"relax_seq_{idx:02d}.png"
    st = stats(p)
    max_sw = max(max_sw, st["semiWhitePixels"])
    frames_out.append({
        "index": idx, "col": c, "row": r, "stage": m["stage"], "durationMs": m["durationMs"],
        "label": label_for(m["stage"], idx), **st,
    })

keyframes_out = []
for i, lab in enumerate(["运动后站立，准备补水", "拿起水瓶", "举瓶补水", "喝完收起水瓶",
                         "水瓶放在脚边，双臂上举拉伸", "侧向舒展肩颈", "换侧拉伸放松", "双臂收回，放松站立"]):
    keyframes_out.append({"index": i, "file": f"relax_{i}.png", "label": lab, **stats(TMP / f"clean_{i}.png")})

durations = [f["durationMs"] for f in frames_out]
manifest = {
    "name": "xiaoxi_sport_relax_anim_40f",
    "version": "2.0.0",
    "sheet": "xiaoxi_relax_anim_sheet.webp",
    "sheetSize": {"w": 2688, "h": 1890},
    "cellSize": {"w": 336, "h": 378},
    "columns": 8,
    "rows": 5,
    "frameCount": len(frames_out),
    "baselineY": 370,
    "anchor": {"x": 0.5, "y": 1.0},
    "background": "transparent RGBA; white fringe removed by color decontamination",
    "keyframeSheet": "xiaoxi_relax_sheet.png",
    "keyframes": keyframes_out,
    "frames": frames_out,
    "timingMs": {
        "playMode": "once",
        "loopFrameMs": 140,
        "loopTotalMs": sum(durations),
        "frameDurationsMs": durations,
        "transitionMode": "rife-inbetween",
        "transitionFrames": {"toPick": 4, "toDrink": 4, "toPutdown": 4, "toArmsUp": 5, "toRelax": 6},
        "stretchLeanFrames": 11,
    },
    "synthesis": {
        "sourceKeyframes": 8,
        "usedKeyframes": [0, 1, 2, 3, 4, 7],
        "replacedSideStretchKeyframes": [5, 6],
        "sideStretch": "frame 4 arms-up character rotated +-8 deg around foot anchor; ground bottle kept fixed",
        "inbetween": "Practical-RIFE 4.26 (RIFE_HDv3 / flownet.pkl), alpha channel interpolated separately, premultiplied RGB over black; frames color-decontaminated",
    },
    "validation": {
        "maxSemiWhitePixels": max_sw,
        "framesOverWhiteThreshold": [f["index"] for f in frames_out if f["semiWhitePixels"] > 40],
    },
}
(PUB / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

# runtime sheet
shutil.copy2(SRC / "sheet.webp", PUB / "xiaoxi_relax_anim_sheet.webp")
# evidence frames
(EV / "anim").mkdir(parents=True, exist_ok=True)
for i in range(len(frames_out)):
    shutil.copy2(SRC / f"relax_seq_{i:02d}.png", EV / "anim" / f"relax_seq_{i:02d}.png")
shutil.copy2(SRC / "sheet.png", EV / "anim" / "xiaoxi_relax_anim_sheet.png")
print("manifest written; frames", len(frames_out), "total", sum(durations), "maxSemiWhite", max_sw)
print("webp", (PUB / "xiaoxi_relax_anim_sheet.webp").stat().st_size, "sha", hashlib.sha256((PUB / "xiaoxi_relax_anim_sheet.webp").read_bytes()).hexdigest()[:12])
print("png", (EV / "anim" / "xiaoxi_relax_anim_sheet.png").stat().st_size, "sha", hashlib.sha256((EV / "anim" / "xiaoxi_relax_anim_sheet.png").read_bytes()).hexdigest()[:12])

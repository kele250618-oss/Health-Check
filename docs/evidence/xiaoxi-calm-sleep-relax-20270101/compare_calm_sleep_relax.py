# -*- coding: utf-8 -*-
"""检查小析「运动休闲(relax)」「休息/睡觉(sleep)」8 帧雪碧图与「安静陪伴(calm → rest 穿搭 idle_1)」
在真实绘制比例下的大小与风格是否一致。

只读 frontend/public 下的资源，不改动任何图片；输出 metrics.json 与 compare-calm-sleep-relax.png。

对齐口径（与 XiaoXiRigCanvas.vue 现有实现一致）：
- 安静陪伴：200×200 格、baselineY=189、显示尺寸 = visualSize（PET_VISUAL_SIZE=128 × scale 1），
  rest 穿搭 idle_1 内容高 176px → 屏幕内容高 = 176/200 × 128 = 112.64px；
- 睡觉 / 运动休闲：336×378 格、baselineY=370，绘制高 = round(visualSize × (176/200) × (378 / 第0帧内容高))，
  即第 0 帧站立姿态内容高按待机 176/200 对齐（sleep 367、relax 340）。
"""

from __future__ import annotations

import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[3]
PUBLIC = ROOT / "frontend" / "public"
EVIDENCE = Path(__file__).resolve().parent

IDLE_CELL = 200
IDLE_BASELINE = 189
CELL_W, CELL_H = 336, 378
BASELINE_Y = 370
VISUAL = 128
ALPHA_THR = 16
IDLE_CONTENT_H_REF = 176  # rest 穿搭 idle_1 内容高（待机 176/200 比例基准）
SLEEP_FRAME0_H = 367
RELAX_FRAME0_H = 340

SLEEP_RATIO = (IDLE_CONTENT_H_REF / IDLE_CELL) * (CELL_H / SLEEP_FRAME0_H)
RELAX_RATIO = (IDLE_CONTENT_H_REF / IDLE_CELL) * (CELL_H / RELAX_FRAME0_H)

OUTFITS = ["sport", "training", "review", "rest"]


# ----------------------------------------------------------------------------- helpers
def alpha_mask(image: Image.Image, thr: int = ALPHA_THR) -> np.ndarray:
    return np.array(image.convert("RGBA"))[:, :, 3] > thr


def bbox_of(mask: np.ndarray):
    ys, xs = np.where(mask)
    if len(xs) == 0:
        return None
    return int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1


def head_center_x(mask: np.ndarray, bb) -> float:
    x0, y0, x1, y1 = bb
    h = y1 - y0
    centers = []
    for frac in (0.10, 0.14, 0.18, 0.22, 0.26, 0.30):
        y = min(mask.shape[0] - 1, int(round(y0 + h * frac)))
        row = np.where(mask[y])[0]
        if len(row):
            centers.append((row.min() + row.max()) / 2.0)
    return float(np.median(centers))


def head_width(mask: np.ndarray, bb) -> int:
    x0, y0, x1, y1 = bb
    h = y1 - y0
    widths = []
    for y in range(y0, min(y1, y0 + int(round(h * 0.45)))):
        row = np.where(mask[y])[0]
        if len(row):
            widths.append(int(row.max() - row.min() + 1))
    return int(np.percentile(widths, 95)) if widths else 0


def resize_rgba_premultiplied(image: Image.Image, size: tuple[int, int]) -> Image.Image:
    arr = np.array(image.convert("RGBA"), dtype=np.float32)
    alpha = arr[:, :, 3:4] / 255.0
    prem = arr[:, :, :3] * alpha
    chans = []
    for c in range(3):
        ch = Image.fromarray(prem[:, :, c], mode="F").resize(size, Image.Resampling.LANCZOS)
        chans.append(np.array(ch, dtype=np.float32))
    a_im = Image.fromarray(arr[:, :, 3], mode="F").resize(size, Image.Resampling.LANCZOS)
    a_new = np.clip(np.array(a_im, dtype=np.float32), 0.0, 255.0)
    factor = np.maximum(a_new / 255.0, 1e-6)
    rgb = np.stack([np.where(a_new > 0.5, chans[c] / factor, 0.0) for c in range(3)], axis=-1)
    out = np.dstack([np.clip(rgb, 0.0, 255.0), a_new]).astype(np.uint8)
    return Image.fromarray(out, "RGBA")


def palette_hist(image: Image.Image, alpha_min: int = 128, bins: int = 16) -> np.ndarray:
    arr = np.array(image.convert("RGBA"))
    mask = arr[:, :, 3] >= alpha_min
    pix = arr[:, :, :3][mask].astype(np.int32)
    q = pix * bins // 256
    idx = (q[:, 0] * bins + q[:, 1]) * bins + q[:, 2]
    hist = np.bincount(idx, minlength=bins ** 3).astype(np.float64)
    total = hist.sum()
    return hist / total if total > 0 else hist


def hist_intersection(h1: np.ndarray, h2: np.ndarray) -> float:
    return float(np.minimum(h1, h2).sum())


def normalized_silhouette(mask: np.ndarray, bb, target_h: int = 176) -> np.ndarray:
    """裁出内容区并按内容高缩放到统一高度（宽等比），用于跨资源剪影重合度比较。"""
    x0, y0, x1, y1 = bb
    crop = Image.fromarray((mask[y0:y1, x0:x1] * 255).astype(np.uint8), "L")
    h = y1 - y0
    w = max(1, int(round((x1 - x0) * target_h / h)))
    return np.array(crop.resize((w, target_h), Image.Resampling.NEAREST)) > 127


def silhouette_iou(a: np.ndarray, b: np.ndarray) -> float:
    h = max(a.shape[0], b.shape[0])
    w = max(a.shape[1], b.shape[1])
    ca, cb = np.zeros((h, w), bool), np.zeros((h, w), bool)
    # 底边、水平中心对齐
    ax = (w - a.shape[1]) // 2
    bx = (w - b.shape[1]) // 2
    ca[h - a.shape[0]:, ax:ax + a.shape[1]] = a
    cb[h - b.shape[0]:, bx:bx + b.shape[1]] = b
    union = np.logical_or(ca, cb).sum()
    return float(np.logical_and(ca, cb).sum() / union) if union else 0.0


def load_idle_cell(pack: str) -> Image.Image:
    manifest = json.loads((PUBLIC / "assets/outfits" / pack / "manifest.json").read_text(encoding="utf-8"))
    fr = manifest["frames"]["idle_1"]
    atlas = Image.open(PUBLIC / "assets/outfits" / pack / "spritesheet_all.png").convert("RGBA")
    return atlas.crop((fr["col"] * IDLE_CELL, fr["row"] * IDLE_CELL,
                       fr["col"] * IDLE_CELL + IDLE_CELL, fr["row"] * IDLE_CELL + IDLE_CELL))


def draw_rect_for(ratio: float, visual_size: float):
    height = max(1, round(visual_size * ratio))
    width = max(1, round(height * CELL_W / CELL_H))
    return width, height


def analyze_sheet(kind: str, ratio: float, anchor_x: float, anchor_y: float) -> dict:
    folder = PUBLIC / "assets" / kind
    sheet_path = folder / f"xiaoxi_{kind}_sheet.png"
    sheet = Image.open(sheet_path).convert("RGBA")
    spec_ok = sheet.size == (CELL_W * 4, CELL_H * 2)
    dw, dh = draw_rect_for(ratio, VISUAL)
    rx = round(anchor_x - dw / 2)
    ry = round(anchor_y - dh * BASELINE_Y / CELL_H)
    frames = []
    for i in range(8):
        col, row = i % 4, i // 4
        cell = sheet.crop((col * CELL_W, row * CELL_H, (col + 1) * CELL_W, (row + 1) * CELL_H))
        per_path = folder / f"{kind}_{i}.png"
        per = Image.open(per_path).convert("RGBA")
        per_same = per.size == cell.size and np.array_equal(np.array(cell), np.array(per))
        mask = alpha_mask(cell)
        bb = bbox_of(mask)
        x0, y0, x1, y1 = bb
        sx, sy = dw / CELL_W, dh / CELL_H
        frames.append({
            "frame": i,
            "bbox": [x0, y0, x1, y1],
            "contentW": x1 - x0,
            "contentH": y1 - y0,
            "bottomY": y1 - 1,
            "touchesEdge": bool(x0 == 0 or x1 == CELL_W or y0 == 0 or y1 == CELL_H),
            "perFramePngMatchesSheet": bool(per_same),
            "perFrameSize": list(per.size),
            "renderedContentH": round((y1 - y0) * sy, 2),
            "renderedContentW": round((x1 - x0) * sx, 2),
            "renderedTop": round(ry + y0 * sy, 2),
            "renderedBottom": round(ry + y1 * sy, 2),
            "headCenterCanvasX": round(rx + head_center_x(mask, bb) * sx, 2),
            "headWidthCanvas": round(head_width(mask, bb) * sx, 2),
        })
    return {
        "sheet": str(sheet_path.relative_to(ROOT)).replace("\\", "/"),
        "sheetSize": list(sheet.size),
        "sheetMode": Image.open(sheet_path).mode,
        "sheetSpecOk": bool(spec_ok),
        "drawHeightRatio": round(ratio, 6),
        "drawRectAtVisual128": {"x": rx, "y": ry, "width": dw, "height": dh},
        "frames": frames,
    }


def render_tile(render_fn, anchor_x: float, anchor_y: float, w: int = 132, h: int = 168) -> Image.Image:
    canvas = Image.new("RGBA", (w, h), (244, 246, 245, 255))
    render_fn(canvas, anchor_x, anchor_y)
    return canvas


def main() -> None:
    # ---------------- 安静陪伴（rest 穿搭 idle_1）
    idle_cells = {pack: load_idle_cell(pack) for pack in OUTFITS}
    idle_rest = idle_cells["rest"]
    idle_mask = alpha_mask(idle_rest)
    idle_bb = bbox_of(idle_mask)
    idle_h = idle_bb[3] - idle_bb[1]
    idle_w = idle_bb[2] - idle_bb[0]
    idle_scale = VISUAL / IDLE_CELL
    idle_anchor_x, idle_anchor_y = 1231.5, 708.35
    idle_head = head_center_x(idle_mask, idle_bb)
    idle_head_w = head_width(idle_mask, idle_bb)
    calm = {
        "outfit": "rest",
        "frame": "idle_1",
        "cell": [IDLE_CELL, IDLE_CELL],
        "baselineY": IDLE_BASELINE,
        "bbox": list(idle_bb),
        "contentW": idle_w,
        "contentH": idle_h,
        "renderedContentH": round(idle_h * idle_scale, 2),
        "renderedContentW": round(idle_w * idle_scale, 2),
        "renderedTop": round(idle_anchor_y - VISUAL * IDLE_BASELINE / IDLE_CELL + idle_bb[1] * idle_scale, 2),
        "renderedBottom": round(idle_anchor_y - VISUAL * IDLE_BASELINE / IDLE_CELL + idle_bb[3] * idle_scale, 2),
        "headCenterCanvasX": round(idle_anchor_x - VISUAL / 2 + idle_head * idle_scale, 2),
        "headWidthCanvas": round(idle_head_w * idle_scale, 2),
        "headWidthOverContentH": round(idle_head_w / idle_h, 4),
    }

    sleep = analyze_sheet("sleep", SLEEP_RATIO, idle_anchor_x, idle_anchor_y)
    relax = analyze_sheet("relax", RELAX_RATIO, idle_anchor_x, idle_anchor_y)

    # ---------------- 大小对齐（第 0 帧站立姿态 vs 安静陪伴）
    def align_block(sheet: dict) -> dict:
        f0 = sheet["frames"][0]
        rect = sheet["drawRectAtVisual128"]
        baseline_dev = abs((rect["y"] + rect["height"] * BASELINE_Y / CELL_H) - calm["renderedBottom"])
        return {
            "frame0HeightDeltaPx": round(f0["renderedContentH"] - calm["renderedContentH"], 2),
            "frame0HeightRatio": round(f0["renderedContentH"] / calm["renderedContentH"], 4),
            "frame0WidthDeltaPx": round(f0["renderedContentW"] - calm["renderedContentW"], 2),
            "frame0TopDeltaPx": round(f0["renderedTop"] - calm["renderedTop"], 2),
            "frame0BottomDeltaPx": round(f0["renderedBottom"] - calm["renderedBottom"], 2),
            "frame0HeadWidthDeltaPx": round(f0["headWidthCanvas"] - calm["headWidthCanvas"], 2),
            "frame0HeadCenterXDeltaPx": round(f0["headCenterCanvasX"] - calm["headCenterCanvasX"], 2),
            "footBaselineDeviationPx": round(baseline_dev, 2),
            "heightWithin1px": abs(f0["renderedContentH"] - calm["renderedContentH"]) <= 1.0,
        }

    # 多 display size 下的第 0 帧渲染高度偏差（visualSize 128 是默认值，另列 96/160 说明取整稳定）
    def height_delta_at(visual_size: float) -> dict:
        idle_h_px = idle_h / IDLE_CELL * visual_size
        out = {}
        for name, ratio, fh in (("sleep", SLEEP_RATIO, SLEEP_FRAME0_H), ("relax", RELAX_RATIO, RELAX_FRAME0_H)):
            _, dh = draw_rect_for(ratio, visual_size)
            rendered = fh / CELL_H * dh
            out[name] = {"idlePx": round(idle_h_px, 2), "renderedPx": round(rendered, 2),
                         "deltaPx": round(rendered - idle_h_px, 2)}
        return out

    # ---------------- 风格指标
    style = {}
    idle_hist = palette_hist(idle_rest)
    idle_sil = normalized_silhouette(idle_mask, idle_bb)
    silhouette = {"baselineOtherOutfitIdle": {}, "sleepFrame0": None, "relaxFrame0": None, "sleepVsRelaxFrame0": None}
    for pack in OUTFITS:
        if pack == "rest":
            continue
        m = alpha_mask(idle_cells[pack])
        bb = bbox_of(m)
        silhouette["baselineOtherOutfitIdle"][pack] = round(silhouette_iou(idle_sil, normalized_silhouette(m, bb)), 4)

    for kind, ratio, sheet in (("sleep", SLEEP_RATIO, sleep), ("relax", RELAX_RATIO, relax)):
        folder = PUBLIC / "assets" / kind
        f0_img = Image.open(folder / f"{kind}_0.png").convert("RGBA")
        f0_mask = alpha_mask(f0_img)
        f0_bb = bbox_of(f0_mask)
        silhouette[f"{kind}Frame0"] = round(silhouette_iou(idle_sil, normalized_silhouette(f0_mask, f0_bb)), 4)
        style[f"{kind}Frame0PaletteIntersection"] = round(hist_intersection(idle_hist, palette_hist(f0_img)), 4)
        style[f"{kind}Frame0HeadWidthOverContentH"] = round(head_width(f0_mask, f0_bb) / (f0_bb[3] - f0_bb[1]), 4)
        # 逐帧调色板与安静陪伴的相似度
        style[f"{kind}FramePaletteIntersection"] = [
            round(hist_intersection(idle_hist, palette_hist(Image.open(folder / f"{kind}_{i}.png").convert("RGBA"))), 4)
            for i in range(8)
        ]
    relax_mask = alpha_mask(Image.open(PUBLIC / "assets/relax/relax_0.png").convert("RGBA"))
    sleep_mask = alpha_mask(Image.open(PUBLIC / "assets/sleep/rest/sleep_0.png").convert("RGBA"))
    silhouette["sleepVsRelaxFrame0"] = round(
        silhouette_iou(normalized_silhouette(sleep_mask, bbox_of(sleep_mask)),
                       normalized_silhouette(relax_mask, bbox_of(relax_mask))), 4)
    # 安静陪伴 vs 其它穿搭待机（作为“同一套画风、不同服装”的基准相似度）
    style["baselineOtherOutfitIdlePaletteIntersection"] = {
        pack: round(hist_intersection(idle_hist, palette_hist(idle_cells[pack])), 4)
        for pack in OUTFITS if pack != "rest"
    }

    checks = {
        "sleepSheetSpecOk": sleep["sheetSpecOk"],
        "relaxSheetSpecOk": relax["sheetSpecOk"],
        "sleepPerFramePngParity": all(f["perFramePngMatchesSheet"] for f in sleep["frames"]),
        "relaxPerFramePngParity": all(f["perFramePngMatchesSheet"] for f in relax["frames"]),
        "sleepNoEdgeClipping": not any(f["touchesEdge"] for f in sleep["frames"]),
        "relaxNoEdgeClipping": not any(f["touchesEdge"] for f in relax["frames"]),
        "sleepBaselineAligned": all(f["bottomY"] == BASELINE_Y for f in sleep["frames"]),
        "relaxBaselineAligned": all(f["bottomY"] == BASELINE_Y for f in relax["frames"]),
        **{f"sleep_{k}": v for k, v in align_block(sleep).items() if k != "heightWithin1px"},
        **{f"relax_{k}": v for k, v in align_block(relax).items() if k != "heightWithin1px"},
    }

    # 运动休闲 40 帧补间动画图（manifest 2.0.0 起运行时实际绘制源，8×5 格 336×378）：仅核对首格尺寸/身高口径
    anim_block = None
    anim_path = PUBLIC / "assets" / "relax" / "xiaoxi_relax_anim_sheet.webp"
    if anim_path.exists():
        anim_img = Image.open(anim_path).convert("RGBA")
        cell0 = anim_img.crop((0, 0, CELL_W, CELL_H))
        m0 = alpha_mask(cell0)
        bb0 = bbox_of(m0)
        _, dh = draw_rect_for(RELAX_RATIO, VISUAL)
        beyond = []
        max_last = 0
        for idx in range(40):
            cx, cy = idx % 8, idx // 8
            mm = alpha_mask(anim_img.crop((cx * CELL_W, cy * CELL_H, (cx + 1) * CELL_W, (cy + 1) * CELL_H)))
            ys = np.where(mm.any(axis=1))[0]
            if len(ys) == 0:
                continue
            last = int(ys.max())
            max_last = max(max_last, last)
            if last > BASELINE_Y:
                beyond.append({"frame": idx, "lastRow": last, "rowsBelowBaseline": last - BASELINE_Y})
        anim_block = {
            "sheet": str(anim_path.relative_to(ROOT)).replace("\\", "/"),
            "size": list(anim_img.size),
            "cell": [CELL_W, CELL_H],
            "columns": 8,
            "rows": 5,
            "frameCount": 40,
            "frame0Bbox": list(bb0),
            "frame0MatchesKeyframe0Bbox": list(bb0) == relax["frames"][0]["bbox"],
            "frame0RenderedContentH": round((bb0[3] - bb0[1]) / CELL_H * dh, 2),
            "frame0HeightDeltaPx": round((bb0[3] - bb0[1]) / CELL_H * dh - calm["renderedContentH"], 2),
            "framesWithContentBelowBaseline": beyond,
            "maxRowsBelowBaseline": max(0, max_last - BASELINE_Y),
            "minMarginToCellBottomRows": (CELL_H - 1) - max_last,
        }

    metrics = {
        "visualSize": VISUAL,
        "alphaThreshold": ALPHA_THR,
        "calm": calm,
        "sleep": sleep,
        "relax": relax,
        "relaxAnimSheet": anim_block,
        "sizeAlignment": {"sleep": align_block(sleep), "relax": align_block(relax),
                          "byVisualSize": {str(v): height_delta_at(v) for v in (96, 128, 160, 192)}},
        "style": {"silhouetteIoU": silhouette, **style},
        "checks": checks,
        "allOk": all([
            sleep["sheetSpecOk"], relax["sheetSpecOk"],
            all(f["perFramePngMatchesSheet"] for f in sleep["frames"]),
            all(f["perFramePngMatchesSheet"] for f in relax["frames"]),
            not any(f["touchesEdge"] for f in sleep["frames"]),
            not any(f["touchesEdge"] for f in relax["frames"]),
            all(f["bottomY"] == BASELINE_Y for f in sleep["frames"]),
            all(f["bottomY"] == BASELINE_Y for f in relax["frames"]),
            align_block(sleep)["heightWithin1px"], align_block(relax)["heightWithin1px"],
            abs(align_block(sleep)["frame0HeadCenterXDeltaPx"]) <= 2.0,
            abs(align_block(relax)["frame0HeadCenterXDeltaPx"]) <= 2.0,
            silhouette["sleepFrame0"] >= 0.70, silhouette["relaxFrame0"] >= 0.70,
            style["sleepFrame0PaletteIntersection"] >= 0.65, style["relaxFrame0PaletteIntersection"] >= 0.65,
            anim_block is None or (anim_block["frame0MatchesKeyframe0Bbox"] and abs(anim_block["frame0HeightDeltaPx"]) <= 1.0
                                   and anim_block["minMarginToCellBottomRows"] >= 1),
        ]),
    }
    (EVIDENCE / "metrics.json").write_text(json.dumps(metrics, ensure_ascii=False, indent=2), encoding="utf-8")

    # ---------------- 对照图：同一 visualSize=128 参考站位的真实比例渲染
    TILE_W, TILE_H, ANCHOR_X, ANCHOR_Y = 132, 168, 66.0, 158.0
    sheet_img = Image.new("RGB", (TILE_W * 9, TILE_H * 2), (244, 246, 245))
    draw = ImageDraw.Draw(sheet_img)

    def paste_idle(canvas: Image.Image, ax: float, ay: float) -> None:
        size = VISUAL
        scaled = resize_rgba_premultiplied(idle_rest, (size, size))
        canvas.alpha_composite(scaled, dest=(round(ax - size / 2), round(ay - size * IDLE_BASELINE / IDLE_CELL)))

    def paste_sheet_frame(kind: str, frame_index: int):
        ratio = SLEEP_RATIO if kind == "sleep" else RELAX_RATIO
        folder = PUBLIC / "assets" / kind

        def fn(canvas: Image.Image, ax: float, ay: float) -> None:
            dw, dh = draw_rect_for(ratio, VISUAL)
            rect_x, rect_y = round(ax - dw / 2), round(ay - dh * BASELINE_Y / CELL_H)
            frame = Image.open(folder / f"{kind}_{frame_index}.png").convert("RGBA")
            scaled = resize_rgba_premultiplied(frame, (dw, dh))
            canvas.alpha_composite(scaled, dest=(rect_x, rect_y))

        return fn

    for col, label in enumerate(["calm (rest idle_1)"] + [f"sleep {i}" for i in range(8)]):
        tile = render_tile(paste_idle if col == 0 else paste_sheet_frame("sleep", col - 1), ANCHOR_X, ANCHOR_Y, TILE_W, TILE_H)
        sheet_img.paste(tile.convert("RGB"), (col * TILE_W, 0))
        draw.text((col * TILE_W + 6, 5), label, fill=(20, 60, 56))
    for col, label in enumerate(["calm (rest idle_1)"] + [f"relax {i}" for i in range(8)]):
        tile = render_tile(paste_idle if col == 0 else paste_sheet_frame("relax", col - 1), ANCHOR_X, ANCHOR_Y, TILE_W, TILE_H)
        sheet_img.paste(tile.convert("RGB"), (col * TILE_W, TILE_H))
        draw.text((col * TILE_W + 6, TILE_H + 5), label, fill=(20, 60, 56))
    # 底部锚线（脚底基线）参考
    for row in range(2):
        y = row * TILE_H + round(ANCHOR_Y)
        draw.line([(0, y), (TILE_W * 9, y)], fill=(206, 222, 218), width=1)
    sheet_img.save(EVIDENCE / "compare-calm-sleep-relax.png")

    print(json.dumps({
        "allOk": metrics["allOk"],
        "calm": calm,
        "sizeAlignment": metrics["sizeAlignment"],
        "relaxAnimSheet": anim_block,
        "style": metrics["style"],
        "checks": checks,
    }, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()

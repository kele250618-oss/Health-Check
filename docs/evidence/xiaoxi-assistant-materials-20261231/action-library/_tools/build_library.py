# -*- coding: utf-8 -*-
"""整理「小析助手的行动流素材库」。

从源目录（Desktop/1/小析二次元三视图与走路模板）读取原图，按
穿搭 -> 动作分类 复制到本素材库，并生成 manifest.json 与 README.md。

只读源目录，不移动/改名源文件，避免破坏
frontend/scripts/preprocess_xiaoxi_outfits.py 的默认输入路径。
"""
from __future__ import annotations

import hashlib
import json
import shutil
from datetime import datetime
from pathlib import Path

from PIL import Image

SRC_DIR = Path(r"C:/Users/ASUS/Desktop/1/小析二次元三视图与走路模板")
LIB_DIR = Path(__file__).resolve().parent.parent
RUNTIME_SCRIPT = Path(r"C:/Users/ASUS/Desktop/Health Check/frontend/scripts/preprocess_xiaoxi_outfits.py")

OUTFITS = [
    ("sport", "运动装", "01_运动装_sport", "轻便运动"),
    ("training", "训练装", "02_训练装_training", "打卡训练"),
    ("review", "复习装", "03_复习装_review", "复盘复习"),
    ("rest", "休息装", "04_休息装_rest", "休息恢复"),
]

CATEGORIES = {
    "reference": ("01_外观参考", "外观参考"),
    "idle": ("02_待机眨眼", "待机眨眼"),
    "walk": ("03_散步行走", "散步行走"),
    "turn": ("04_转身掉头", "转身掉头"),
    "lifted": ("05_拎起悬空", "拎起悬空"),
    "sleep": ("06_休息睡觉", "休息睡觉"),
}

# 文件名 -> (outfit, category, frames, runtime_key, 说明)
ASSETS = {
    # ---------------- 运动装 sport ----------------
    "小析_正面.jpg": ("sport", "reference", "单图", None, "运动装标准正面（闭口温柔微笑），白底原图"),
    "小析_正面_脸部修整版.png": ("sport", "reference", "单图", None, "透明底修整正面（眼距收窄、脸型更圆润），适合头像/参考"),
    "小析_侧面.jpg": ("sport", "reference", "单图", None, "右侧面参考"),
    "小析_背面.jpg": ("sport", "reference", "单图", None, "背面参考"),
    "小析_俯视图.jpg": ("sport", "reference", "单图", None, "俯视参考"),
    "小析_底视图.jpg": ("sport", "reference", "单图", None, "底视参考"),
    "小析_头顶建模图.jpg": ("sport", "reference", "单图", None, "仅头部正交俯视建模参考"),
    "小析_侧身建模图.jpg": ("sport", "reference", "2 视图", None, "左右双侧身正交建模参考"),
    "小析_全身中立站姿_微侧3-4_透明底.png": ("sport", "reference", "单图", None, "透明底全身中立站姿（微侧 3/4 视角），最新外观参考"),
    "小析_静止状态_单图.jpg": ("sport", "idle", "单图", None, "亮眼开口微笑版静止站立"),
    "小析_静止状态_4帧呼吸眨眼.jpg": ("sport", "idle", "4 帧", "idle_sport", "待机呼吸眨眼循环（待机→吸气→眨眼呼气→恢复）"),
    "小析_走路姿势模板_4帧.jpg": ("sport", "walk", "4 帧", "walk_r_sport", "朝右散步循环（walk_r）"),
    "小析_走路姿势模板_朝左_4帧.jpg": ("sport", "walk", "4 帧", "walk_l_sport", "朝左散步循环（walk_l）"),
    "小析_触碰边界掉头_右转左_4帧.jpg": ("sport", "turn", "4 帧", "bump_r2l_sport", "触碰右边界掉头（撞墙微惊→3/4→正→朝左）"),
    "小析_触碰边界掉头_左转右_4帧.jpg": ("sport", "turn", "4 帧", "bump_l2r_sport", "触碰左边界掉头（撞墙微惊→3/4→正→朝右）"),
    "小析_转身帧图_5帧.jpg": ("sport", "turn", "5 帧", None, "平滑转身过渡（左→3/4左→正→3/4右→右）；备用，未进入构建脚本"),
    "小析_转身帧图_5帧_基于最新原图.jpg": ("sport", "turn", "5 帧", None, "基于最新原图的平滑转身过渡；备用，未进入构建脚本"),
    "小析_运动装_拎起状态_4帧.jpg": ("sport", "lifted", "4 帧", "lifted_sport", "鼠标点击/拖拽拎起悬空晃动（惊吓抓起→左晃→右晃→闭眼乖巧）"),
    # ---------------- 训练装 training ----------------
    "小析_训练装_建模雪碧图_5帧.jpg": ("training", "turn", "5 帧", "model5_training", "闭口温柔微笑版转身建模（左→3/4左→正→3/4右→右）"),
    "小析_训练装_走路姿势模板_4帧.jpg": ("training", "walk", "4 帧", "walk_r_training", "与运动装同帧率/同基线的朝右散步循环"),
    "小析_训练装_拎起状态_4帧.jpg": ("training", "lifted", "4 帧", "lifted_training", "鼠标点击/拖拽拎起悬空晃动"),
    # ---------------- 复习装 review ----------------
    "小析_复习装_建模雪碧图_5帧.jpg": ("review", "turn", "5 帧", "model5_review", "闭口温柔微笑版转身建模（左→3/4左→正→3/4右→右）"),
    "小析_复习装_走路姿势模板_4帧.jpg": ("review", "walk", "4 帧", "walk_r_review", "与运动装同帧率/同基线的朝右散步循环"),
    "小析_复习装_拎起状态_4帧.jpg": ("review", "lifted", "4 帧", "lifted_review", "鼠标点击/拖拽拎起悬空晃动"),
    # ---------------- 休息装 rest ----------------
    "小析_休息装_建模雪碧图_5帧.jpg": ("rest", "turn", "5 帧", "model5_rest", "闭口温柔微笑版转身建模（左→3/4左→正→3/4右→右）"),
    "小析_休息装_走路姿势模板_4帧.jpg": ("rest", "walk", "4 帧", "walk_r_rest", "与运动装同帧率/同基线的朝右散步循环"),
    "小析_休息装_拎起状态_4帧.jpg": ("rest", "lifted", "4 帧", "lifted_rest", "鼠标点击/拖拽拎起悬空晃动"),
    "小析_休息模式_睡觉呼吸zzZ_4帧.jpg": ("rest", "sleep", "4 帧", None, "休息模式睡觉循环（拿被子→坐上枕头盖被→熟睡呼吸 z→熟睡呼吸 zzZ）；待接入构建脚本"),
}

OUTFIT_BY_ID = {oid: (label, dirname, desc) for oid, label, dirname, desc in OUTFITS}


def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def build() -> dict:
    src_files = sorted(p.name for p in SRC_DIR.iterdir() if p.is_file())
    unknown = [n for n in src_files if n not in ASSETS and n != "README_服装与状态标注.md"]
    missing = sorted(n for n in ASSETS if not (SRC_DIR / n).is_file())
    if unknown:
        raise SystemExit(f"源目录存在未登记文件：{unknown}")
    if missing:
        raise SystemExit(f"源目录缺少已登记文件：{missing}")

    # 清理旧分类目录（仅限本库生成的穿搭目录），确保多次构建结果一致
    for _, _, dirname, _ in OUTFITS:
        target = LIB_DIR / dirname
        if target.exists():
            shutil.rmtree(target)

    assets = []
    for filename, (oid, cid, frames, runtime_key, note) in ASSETS.items():
        src = SRC_DIR / filename
        cdir = CATEGORIES[cid][0]
        outfit_dir = OUTFIT_BY_ID[oid][1]
        dest = LIB_DIR / outfit_dir / cdir / filename
        dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(src, dest)
        with Image.open(src) as im:
            width, height = im.size
            mode = im.mode
        assets.append(
            {
                "file": filename,
                "outfit": oid,
                "outfit_label": OUTFIT_BY_ID[oid][0],
                "category": cid,
                "category_label": CATEGORIES[cid][1],
                "category_dir": cdir,
                "frames": frames,
                "description": note,
                "runtime_key": runtime_key,
                "integrated": runtime_key is not None,
                "width": width,
                "height": height,
                "mode": mode,
                "size_bytes": src.stat().st_size,
                "sha256": sha256(src),
                "relative_path": dest.relative_to(LIB_DIR).as_posix(),
                "source_path": src.as_posix(),
            }
        )

    # 保留原标注说明，便于对照
    note_dir = LIB_DIR / "99_原始标注说明"
    note_dir.mkdir(exist_ok=True)
    shutil.copy2(
        SRC_DIR / "README_服装与状态标注.md",
        note_dir / "README_服装与状态标注.md",
    )

    manifest = {
        "name": "小析助手的行动流素材库",
        "version": 1,
        "generated_at": datetime.now().astimezone().isoformat(timespec="seconds"),
        "source_dir": SRC_DIR.as_posix(),
        "source_preserved": True,
        "runtime_preprocess_script": RUNTIME_SCRIPT.as_posix(),
        "counts": {
            "total": len(assets),
            "integrated": sum(1 for a in assets if a["integrated"]),
            "reference_or_pending": sum(1 for a in assets if not a["integrated"]),
        },
        "outfits": [
            {
                "id": oid,
                "label": label,
                "dir": dirname,
                "description": desc,
                "total": sum(1 for a in assets if a["outfit"] == oid),
                "integrated": sum(1 for a in assets if a["outfit"] == oid and a["integrated"]),
            }
            for oid, label, dirname, desc in OUTFITS
        ],
        "categories": [
            {"id": cid, "label": CATEGORIES[cid][1], "dir": CATEGORIES[cid][0]}
            for cid in ["reference", "idle", "walk", "turn", "lifted", "sleep"]
        ],
        "assets": assets,
    }
    (LIB_DIR / "manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    (LIB_DIR / "README.md").write_text(render_readme(manifest, assets), encoding="utf-8")
    return manifest


def md_escape(text: str) -> str:
    return text.replace("|", "\\|")


def render_readme(manifest: dict, assets: list[dict]) -> str:
    counts = manifest["counts"]
    lines: list[str] = []
    lines.append("# 小析助手的行动流素材库\n")
    lines.append(
        "> 整理日期：2026-12-31。本目录是从源素材目录 `Desktop/1/小析二次元三视图与走路模板` "
        "复制整理出的**分类素材库副本**；源目录保持原样，`frontend/scripts/preprocess_xiaoxi_outfits.py` "
        "的默认输入路径不受影响。\n"
    )
    lines.append("## 一览\n")
    lines.append(f"- 素材总数：**{counts['total']} 张**（4 套穿搭、6 类动作/参考）")
    lines.append(f"- 已接入构建脚本：**{counts['integrated']} 张**")
    lines.append(f"- 仅作参考 / 待接入：**{counts['reference_or_pending']} 张**")
    lines.append("- 机器可读清单：`manifest.json`（含尺寸、SHA-256、源路径、构建映射键）")
    lines.append("- 原标注备份：`99_原始标注说明/README_服装与状态标注.md`\n")

    lines.append("## 目录结构\n")
    lines.append("```text")
    lines.append("小析助手的行动流素材库/")
    lines.append("├── README.md")
    lines.append("├── manifest.json")
    lines.append("├── 99_原始标注说明/")
    lines.append("│   └── README_服装与状态标注.md")
    lines.append("├── _tools/")
    lines.append("│   └── build_library.py")
    for oi, (oid, label, dirname, desc) in enumerate(OUTFITS):
        outfit_branch = "└──" if oi == len(OUTFITS) - 1 else "├──"
        subcats = []
        for cid in ["reference", "idle", "walk", "turn", "lifted", "sleep"]:
            n = sum(1 for a in assets if a["outfit"] == oid and a["category"] == cid)
            if n:
                subcats.append((CATEGORIES[cid][0], n))
        lines.append(f"{outfit_branch} {dirname}/")
        indent = "    " if oi == len(OUTFITS) - 1 else "│   "
        for i, (sub, n) in enumerate(subcats):
            branch = "└──" if i == len(subcats) - 1 else "├──"
            lines.append(f"{indent}{branch} {sub}/  （{n} 张）")
    lines.append("```\n")

    lines.append("## 穿搭总览\n")
    lines.append("| 穿搭 | 目录 | 风格 | 素材数 | 已接入构建 |")
    lines.append("| :--- | :--- | :--- | ---: | ---: |")
    for o in manifest["outfits"]:
        lines.append(
            f"| {o['label']} `{o['id']}` | `{o['dir']}/` | {o['description']} | {o['total']} | {o['integrated']} |"
        )
    lines.append("")

    for oid, label, dirname, desc in OUTFITS:
        o_assets = [a for a in assets if a["outfit"] == oid]
        lines.append(f"## {label}（`{oid}` · {desc}）\n")
        lines.append("| 分类 | 文件 | 帧数 | 尺寸 | 用途说明 | 构建脚本映射 |")
        lines.append("| :--- | :--- | :---: | :---: | :--- | :--- |")
        for a in o_assets:
            mapping = f"`{a['runtime_key']}`" if a["runtime_key"] else "—（未接入）"
            lines.append(
                f"| {a['category_label']} | `{md_escape(a['file'])}` | {a['frames']} | "
                f"{a['width']}×{a['height']} | {md_escape(a['description'])} | {mapping} |"
            )
        lines.append("")

    lines.append("## 接入状态\n")
    lines.append(f"### 已接入 `preprocess_xiaoxi_outfits.py`（{counts['integrated']} 张）\n")
    lines.append(
        "运动装待机、左右散步、左右边界掉头、四套拎起，以及训练/复习/休息装的 `model5_*` "
        "转身建模与朝右散步帧，会被构建脚本切帧并写入 `frontend/public/assets/outfits/<outfit>/spritesheet_all.png`。\n"
    )
    lines.append(f"### 仅参考 / 待接入（{counts['reference_or_pending']} 张）\n")
    for a in assets:
        if not a["integrated"]:
            lines.append(f"- `{a['file']}`：{a['description']}")
    lines.append("")

    lines.append("## 帧数与朝向约定\n")
    lines.append("- **4 帧**：待机呼吸眨眼、左右散步循环、边界掉头、拎起悬空、睡觉呼吸，均为横向排列的长图（切帧由预处理脚本完成）。")
    lines.append("- **5 帧**：转身过渡，顺序为「左 → 3/4 左 → 正 → 3/4 右 → 右」。")
    lines.append("- **单图 / 2 视图 / 多视图**：外观与建模参考，白底无文字（`正面_脸部修整版.png` 为透明底）。")
    lines.append("- 散步与转身类素材的脚底基线统一为 `y = 189` 左右（详见 `preprocess_xiaoxi_outfits.py` 的 `BASELINE_Y`），切帧锚点 `(0.5, 1.0)`。\n")

    lines.append("## 维护说明\n")
    lines.append("1. **源目录是唯一事实来源**：更新素材时先改 `Desktop/1/小析二次元三视图与走路模板`，再运行 `python _tools/build_library.py` 重建本库（会重新复制并刷新 `manifest.json`）。")
    lines.append("2. 新增/改名素材需同步更新 `_tools/build_library.py` 中的 `ASSETS` 表；未登记文件会让脚本报错提醒，避免遗漏。")
    lines.append("3. 本库只做分类与索引，不参与运行时加载；真正被前端加载的是 `frontend/public/assets/outfits/` 下的精灵图。")
    lines.append(f"4. 构建脚本核验：样本来自源目录的 {counts['total']} 张原图，复制后逐文件校验 SHA-256 与尺寸写入 `manifest.json`。\n")
    return "\n".join(lines)


if __name__ == "__main__":
    m = build()
    print(json.dumps({"total": m["counts"]["total"], "integrated": m["counts"]["integrated"], "reference_or_pending": m["counts"]["reference_or_pending"]}, ensure_ascii=False))

# -*- coding: utf-8 -*-
"""Build archive manifest / SHA256SUMS and verify archive against source.

Usage:
    python tools/build_manifest.py

The script is read-only towards the source tree. It refreshes manifest.json
and SHA256SUMS.txt in the archive root.
"""

from __future__ import annotations

import datetime as dt
import hashlib
import json
from pathlib import Path

SOURCE_ROOT = Path(r"C:/Users/ASUS/Desktop/1")
WORKSPACE = Path(r"C:/Users/ASUS/Desktop/Health Check")
ARCHIVE = Path(__file__).resolve().parents[1]

TEMPLATE_DIR = SOURCE_ROOT / "小析二次元三视图与走路模板"
ACTION_LIBRARY = SOURCE_ROOT / "小析助手的行动流素材库"
EXTRAS = [
    "小析_开心喜乐_4帧_1344x756_透明底.png",
    "小析_开心喜乐_4帧_1344x756_透明底_v2.png",
    "小析_认真提醒可爱生气_4帧_1344x756_透明底.png",
    "小析_低落难过_4帧_1344x756_透明底.png",
    "小析_全身动作序列_4帧_1344x756_透明底.png",
]


def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def files_under(root: Path) -> list[Path]:
    return sorted(p for p in root.rglob("*") if p.is_file())


def rel_posix(path: Path, root: Path) -> str:
    return path.relative_to(root).as_posix()


def main() -> int:
    # (archive relative dir, source file list, source root for relative names)
    groups: dict[str, list[tuple[Path, str]]] = {
        "action-library": [
            (p, rel_posix(p, ACTION_LIBRARY)) for p in files_under(ACTION_LIBRARY)
        ],
        "action-extras": [(TEMPLATE_DIR / name, name) for name in EXTRAS],
        "model-repair-acceptance": [
            (p, rel_posix(p, SOURCE_ROOT / "小析模型修复验收_20261231"))
            for p in files_under(SOURCE_ROOT / "小析模型修复验收_20261231")
        ],
        "volume-polish": [
            (p, rel_posix(p, SOURCE_ROOT / "小析立体感完善_20261231"))
            for p in files_under(SOURCE_ROOT / "小析立体感完善_20261231")
        ],
        "sleep-source": [
            (SOURCE_ROOT / "xiaoxi_sleep_8frames.jpg", "xiaoxi_sleep_8frames.jpg")
        ],
        "live2d-delivery": [
            (
                SOURCE_ROOT
                / "langcore-live2d-studio"
                / "src"
                / "characters"
                / "xiaoxi"
                / "pack.json",
                "pack.json",
            )
        ],
    }

    archive_groups: dict[str, dict] = {}
    mismatches: list[dict] = []
    checked = 0
    for group, entries in groups.items():
        dest_dir = ARCHIVE / group
        dest_files = {
            rel_posix(p, dest_dir): p for p in files_under(dest_dir)
        }
        expected = {rel for _, rel in entries}
        for source, rel in entries:
            checked += 1
            target = dest_files.get(rel)
            if target is None:
                mismatches.append(
                    {"group": group, "file": rel, "problem": "missing in archive"}
                )
                continue
            source_hash, target_hash = sha256(source), sha256(target)
            if source_hash != target_hash:
                mismatches.append(
                    {
                        "group": group,
                        "file": rel,
                        "problem": "sha256 mismatch",
                        "source_sha256": source_hash,
                        "archive_sha256": target_hash,
                    }
                )
        for rel, target in dest_files.items():
            if rel not in expected:
                mismatches.append(
                    {
                        "group": group,
                        "file": rel,
                        "problem": "extra file not present in source",
                        "archive_sha256": sha256(target),
                    }
                )
        archive_groups[group] = {
            "source_files": len(entries),
            "archive_files": len(dest_files),
            "bytes": sum(p.stat().st_size for p in dest_files.values()),
        }

    # Confirm the 33 template images = 28 library images + 5 extras.
    template_images = sorted(
        p.name for p in TEMPLATE_DIR.iterdir() if p.suffix.lower() in {".png", ".jpg"}
    )
    library_images = sorted(
        p.name
        for p in ACTION_LIBRARY.rglob("*")
        if p.is_file() and p.suffix.lower() in {".png", ".jpg"}
    )
    archived_template_images = sorted(library_images + EXTRAS)
    template_complete = template_images == archived_template_images

    # Runtime action files built from source action PNGs (must be byte-identical).
    action_sources = {
        "neutral_3quarter.png": ARCHIVE
        / "action-library"
        / "01_运动装_sport"
        / "01_外观参考"
        / "小析_全身中立站姿_微侧3-4_透明底.png",
        "neutral_wave_4f.png": ARCHIVE
        / "action-extras"
        / "小析_全身动作序列_4帧_1344x756_透明底.png",
        "happy_4f.png": ARCHIVE
        / "action-extras"
        / "小析_开心喜乐_4帧_1344x756_透明底_v2.png",
        "sad_4f.png": ARCHIVE
        / "action-extras"
        / "小析_低落难过_4帧_1344x756_透明底.png",
        "angry_pout_4f.png": ARCHIVE
        / "action-extras"
        / "小析_认真提醒可爱生气_4帧_1344x756_透明底.png",
    }
    actions_runtime = []
    for name, source in action_sources.items():
        runtime = (
            WORKSPACE
            / "frontend"
            / "public"
            / "characters"
            / "xiaoxi"
            / "actions"
            / name
        )
        actions_runtime.append(
            {
                "runtime_file": rel_posix(runtime, WORKSPACE),
                "source_file": rel_posix(source, ARCHIVE),
                "runtime_sha256": sha256(runtime),
                "source_sha256": sha256(source),
                "match": sha256(runtime) == sha256(source),
            }
        )

    # Outfit spritesheets (processed, not byte-identical to source images).
    outfits_dir = WORKSPACE / "frontend" / "public" / "assets" / "outfits"
    outfits_manifest = json.loads(
        (outfits_dir / "outfits_manifest.json").read_text(encoding="utf-8")
    )
    outfits_runtime = []
    for outfit_id, outfit in outfits_manifest["outfits"].items():
        sheet = outfits_dir / outfit_id / "spritesheet_all.png"
        outfit_manifest = outfits_dir / outfit_id / "manifest.json"
        outfits_runtime.append(
            {
                "outfit": outfit_id,
                "label": outfit["label"],
                "spritesheet": rel_posix(sheet, WORKSPACE),
                "sha256": sha256(sheet),
                "bytes": sheet.stat().st_size,
                "frames": outfit["frames"],
                "manifest_version": json.loads(
                    outfit_manifest.read_text(encoding="utf-8")
                ).get("version"),
            }
        )

    # Live2D rig: runtime copy must be identical to the accepted studio pack.
    rig_ws = WORKSPACE / "frontend" / "public" / "characters" / "xiaoxi" / "rig.json"
    rig_src = (
        SOURCE_ROOT
        / "langcore-live2d-studio"
        / "public"
        / "characters"
        / "xiaoxi"
        / "rig.json"
    )
    rig_data = json.loads(rig_ws.read_text(encoding="utf-8"))
    parts_ws = sorted(
        p.name
        for p in (
            WORKSPACE / "frontend" / "public" / "characters" / "xiaoxi" / "parts"
        ).iterdir()
        if p.is_file()
    )
    parts_src = sorted(
        p.name
        for p in (
            SOURCE_ROOT
            / "langcore-live2d-studio"
            / "public"
            / "characters"
            / "xiaoxi"
            / "parts"
        ).iterdir()
        if p.is_file()
    )
    parts_identical = parts_ws == parts_src and all(
        sha256(
            WORKSPACE
            / "frontend"
            / "public"
            / "characters"
            / "xiaoxi"
            / "parts"
            / name
        )
        == sha256(
            SOURCE_ROOT
            / "langcore-live2d-studio"
            / "public"
            / "characters"
            / "xiaoxi"
            / "parts"
            / name
        )
        for name in parts_ws
    )

    sleep_manifest = json.loads(
        (
            WORKSPACE / "frontend" / "public" / "assets" / "sleep" / "manifest.json"
        ).read_text(encoding="utf-8")
    )
    sleep_sheet = (
        WORKSPACE / "frontend" / "public" / "assets" / "sleep" / "xiaoxi_sleep_sheet.png"
    )
    sleep_source = ARCHIVE / "sleep-source" / "xiaoxi_sleep_8frames.jpg"

    # Action-library status: 15 build-integrated + neutral_3quarter action + sleep 4f superseded.
    library_manifest = json.loads(
        (ARCHIVE / "action-library" / "manifest.json").read_text(encoding="utf-8")
    )
    library_integrated = [a for a in library_manifest["assets"] if a.get("integrated")]
    library_pending = [a for a in library_manifest["assets"] if not a.get("integrated")]
    superseded = {
        "小析_休息模式_睡觉呼吸zzZ_4帧.jpg": "由同源 8 帧睡觉雪碧图（xiaoxi_sleep_8frames.jpg）取代并已接入",
    }
    still_unused = []
    for asset in library_pending:
        if asset["file"] == "小析_全身中立站姿_微侧3-4_透明底.png":
            continue  # used by neutral_3quarter.png
        if asset["file"] in superseded:
            continue  # superseded by the 8-frame sleep sheet
        still_unused.append(asset["file"])
    extras_used = {
        "小析_全身动作序列_4帧_1344x756_透明底.png": "neutral_wave_4f.png",
        "小析_开心喜乐_4帧_1344x756_透明底_v2.png": "happy_4f.png",
        "小析_低落难过_4帧_1344x756_透明底.png": "sad_4f.png",
        "小析_认真提醒可爱生气_4帧_1344x756_透明底.png": "angry_pout_4f.png",
    }
    unused_template_images = [
        name for name in EXTRAS if name not in extras_used
    ] + still_unused + list(superseded)

    manifest = {
        "name": "小析助手素材归档与接入核对",
        "version": 1,
        "generated_at": dt.datetime.now(dt.timezone(dt.timedelta(hours=8))).isoformat(
            timespec="seconds"
        ),
        "source_root": SOURCE_ROOT.as_posix(),
        "archive_root": "docs/evidence/xiaoxi-assistant-materials-20261231",
        "archive_groups": archive_groups,
        "verification": {
            "source_files_checked": checked,
            "archive_files_checked": sum(
                g["archive_files"] for g in archive_groups.values()
            ),
            "archive_matches_source": not mismatches,
            "mismatches": mismatches,
            "template_images": len(template_images),
            "template_images_complete": template_complete,
        },
        "template_image_map": {
            "library": len(library_images),
            "extras": len(EXTRAS),
            "missing": sorted(set(template_images) - set(archived_template_images)),
            "extra": sorted(set(archived_template_images) - set(template_images)),
        },
        "runtime": {
            "actions": actions_runtime,
            "actions_all_match": all(a["match"] for a in actions_runtime),
            "outfits": outfits_runtime,
            "rig": {
                "rig_json": rel_posix(rig_ws, WORKSPACE),
                "rig_json_sha256": sha256(rig_ws),
                "source_rig_json_sha256": sha256(rig_src),
                "rig_json_matches_source": sha256(rig_ws) == sha256(rig_src),
                "rig_parts_referenced": len(rig_data.get("parts", [])),
                "part_files": len(parts_ws),
                "parts_match_source": parts_identical,
                "pack_json_archived": "live2d-delivery/pack.json",
                "pack_json_sha256": sha256(ARCHIVE / "live2d-delivery" / "pack.json"),
            },
            "sleep": {
                "source": "sleep-source/xiaoxi_sleep_8frames.jpg",
                "source_sha256": sha256(sleep_source),
                "runtime_sheet": rel_posix(sleep_sheet, WORKSPACE),
                "runtime_sheet_sha256": sha256(sleep_sheet),
                "manifest_version": sleep_manifest.get("version"),
                "frame_count": sleep_manifest.get("frameCount"),
                "sheet_size": sleep_manifest.get("sheetSize"),
                "cell_size": sleep_manifest.get("cellSize"),
            },
        },
        "action_library_status": {
            "library_images": len(library_manifest["assets"]),
            "build_integrated": len(library_integrated),
            "runtime_action_used_but_library_marked_pending": [
                "小析_全身中立站姿_微侧3-4_透明底.png"
            ],
            "library_now_used": len(library_integrated) + 1,
            "superseded": superseded,
            "remaining_reference_or_unused": still_unused,
            "extras": {
                "total": len(EXTRAS),
                "used_by_runtime": extras_used,
                "unused": [name for name in EXTRAS if name not in extras_used],
            },
            "template_images_total": len(template_images),
            "template_images_used": len(template_images)
            - len(unused_template_images),
            "template_images_unused": len(unused_template_images),
            "template_unused_names": unused_template_images,
        },
        "excluded_from_archive": [
            {
                "path": "C:/Users/ASUS/Desktop/1/langcore-live2d-studio",
                "reason": "完整的第三方 Live2D Studio 工程（11,847 个文件）；本次只取小析角色包中与工作区运行期相关的 rig/pack 信息。工作区 frontend/public/characters/xiaoxi 已含 same rig 与 74 个部件。",
            },
            {
                "path": "C:/Users/ASUS/Desktop/1/2",
                "reason": "Live2D 建模原始分层 PNG 与 3,566 个 QA/过程中间文件（3,602 个文件）；终版结果已体现在 rig 部件与两份验收报告中，不重复搬运过程文件。",
            },
            {
                "path": "C:/Users/ASUS/Desktop/1/小析二次元三视图与走路模板",
                "reason": "33 张模板图已由 action-library（28 张）+ action-extras（5 张）完整覆盖，标注说明含在 action-library/99_原始标注说明 中。",
            },
        ],
        "notes": [
            "归档副本按源文件字节原样复制；action-library 自身 README/manifest 中的绝对源路径保留原样，其“未接入”状态为生成时点口径，当前实际状态见 action_library_status。",
            "frontend/public/assets/outfits 的 4 张精灵图为构建脚本加工产物，按清单版本与文件哈希记录，不做字节级源映射。",
            "frontend/public/characters/xiaoxi/actions 的 5 张图片与源动作 PNG 字节一致。",
        ],
    }

    (ARCHIVE / "manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )

    lines = []
    for path in sorted(p for p in ARCHIVE.rglob("*") if p.is_file()):
        rel = rel_posix(path, ARCHIVE)
        if rel in {"manifest.json", "SHA256SUMS.txt"}:
            continue
        lines.append(f"{sha256(path)}  {rel}")
    (ARCHIVE / "SHA256SUMS.txt").write_text("\n".join(lines) + "\n", encoding="utf-8")

    print(
        json.dumps(
            {
                "ok": not mismatches,
                "source_files_checked": checked,
                "archive_material_files": sum(
                    g["archive_files"] for g in archive_groups.values()
                ),
                "template_complete": template_complete,
                "runtime_actions_match": all(a["match"] for a in actions_runtime),
                "rig_matches_source": sha256(rig_ws) == sha256(rig_src),
                "parts_match_source": parts_identical,
                "mismatches": mismatches,
                "library_integrated_total": len(library_integrated) + 1,
                "template_used": manifest["action_library_status"][
                    "template_images_used"
                ],
                "template_unused": manifest["action_library_status"][
                    "template_images_unused"
                ],
                "sha256sums_lines": len(lines),
            },
            ensure_ascii=False,
            indent=2,
        )
    )
    return 0 if not mismatches and template_complete else 1


if __name__ == "__main__":
    raise SystemExit(main())

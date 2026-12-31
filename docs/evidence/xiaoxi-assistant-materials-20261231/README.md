# 小析助手素材检查与工作区整合（2026-12-31）

## 1. 来源与范围

来源目录：`C:/Users/ASUS/Desktop/1/`。本次将其中的**小析助手相关素材**检查后归档进本目录，并逐项核对当时的工作区资源。

| 源目录/文件 | 源文件数 | 本次处理 |
| --- | ---: | --- |
| `小析助手的行动流素材库/` | 32 | 整库归档 → `action-library/`（28 张素材图 + 标注备份 + 构建脚本 + manifest/README） |
| `小析二次元三视图与走路模板/` | 34 | 33 张图已全部覆盖：28 张在 `action-library/`，5 张透明底动作图 → `action-extras/`；标注 README 在 `action-library/99_原始标注说明/` |
| `小析模型修复验收_20261231/` | 20 | 整包归档 → `model-repair-acceptance/`（验收报告、指标 JSON、15 张验收图、终版 GIF、静止图） |
| `小析立体感完善_20261231/` | 5 | 整包归档 → `volume-polish/`（4 张验收图 + 验收说明） |
| `xiaoxi_sleep_8frames.jpg` | 1 | 归档 → `sleep-source/`（睡觉 8 帧雪碧图源图） |
| Studio `public/characters/xiaoxi/rig.json` + `parts/*` | 75 | 终版 Live2D 快照归档 → `live2d-delivery/rig/`（44 个引用部件 / 74 个部件文件） |
| Studio `src/characters/xiaoxi/pack.json` | 1 | 归档 → `live2d-delivery/pack.json`（Studio 当前 live 版本） |
| `2/qa/after_volume_snapshot/pack.json` | 1 | 归档 → `live2d-delivery/pack.volume-snapshot.json`（立体感验收时的渲染配置版本） |
| `langcore-live2d-studio/`（其余 11,771 文件） | — | 不整体搬运（独立 Live2D Studio 工程，非本项目运行时依赖） |
| `2/`（其余 3,601 文件） | — | 不搬运（建模分层 PNG 与 QA/过程中间文件） |

> 源目录中没有名为「小析助手素材」的独立文件夹；本次按实际存在的小析助手相关目录（行动流素材库、三视图/走路模板、两份 20261231 验收包、睡觉源图、Studio 小析终版角色包）执行核对与整合。

## 2. 归档目录

```text
docs/evidence/xiaoxi-assistant-materials-20261231/
├── README.md                      本文
├── manifest.json                  机器可读：归档清单、哈希、运行期映射、接入状态与首次核对记录
├── SHA256SUMS.txt                 归档内 142 个文件的 SHA-256（含本 README 与工具脚本）
├── action-library/                源「小析助手的行动流素材库」整库快照（32 文件）
├── action-extras/                 模板目录中未进素材库的 5 张透明底动作图
├── model-repair-acceptance/       源「小析模型修复验收_20261231」整包（20 文件）
├── volume-polish/                 源「小析立体感完善_20261231」整包（5 文件）
├── sleep-source/                  睡觉 8 帧源图
├── live2d-delivery/
│   ├── pack.json                  Studio live pack（当前工作区来源版本）
│   ├── pack.volume-snapshot.json  立体感验收快照 pack
│   └── rig/                       终版 rig.json + parts/（74 个 PNG）
└── tools/build_manifest.py        归档核对与 manifest/SHA256SUMS 生成脚本
```

归档素材共 **140 个文件**，加上 README 与工具脚本后，`SHA256SUMS.txt` 覆盖 142 个文件（不含 `manifest.json` 与 `SHA256SUMS.txt` 自身）。

## 3. 核对结果

| 检查项 | 结果 |
| --- | --- |
| 归档副本 vs 源文件 | **140/140 文件逐一 SHA-256 一致，0 缺失 / 0 多余 / 0 不一致** |
| 归档图像可读性 | **130/130 张** PNG/JPG/GIF 经 Pillow `verify()` 通过；素材库 28 张的宽高/色彩模式与自身 manifest 全部一致 |
| 模板图覆盖 | 模板目录 33 张图 = 素材库 28 + 扩展 5，**缺失 0 / 多余 0** |
| 运行期行动流图片 | `frontend/public/characters/xiaoxi/actions/` 5 张与源 PNG **逐字节一致** |
| 运行期四套穿搭 | `frontend/public/assets/outfits/{sport,training,review,rest}/spritesheet_all.png` 均在，清单版本均为 **2.1.0** |
| Live2D 终版快照 | 归档 rig 与 Studio 终版 **SHA-256 一致**（`5799938f949e…`）；44 个引用部件、74 个部件文件全部一致 |
| Live2D 首次运行期核对 | **18:53 核对时**工作区 `rig.json`/部件与 Studio 终版一致；之后并行会话清除了旧 rig，见 §3.3 |
| 运行期睡觉资源 | `frontend/public/assets/sleep/` 8 帧清单 1.0.0；sheet 哈希 `aade3c2a6ce4…`，8 帧 / 1344×756 / 单元格 336×378 |
| 定向测试 | 4 个测试文件 / **38 项通过**（行动流配置、行动流状态机、穿搭、睡觉） |

完整数值见 `manifest.json`；逐文件哈希见 `SHA256SUMS.txt`。

### 3.1 行动流：源图 → 运行期

| 运行期文件 | 源图 | 一致性 |
| --- | --- | --- |
| `neutral_3quarter.png` | `action-library/01_运动装_sport/01_外观参考/小析_全身中立站姿_微侧3-4_透明底.png` | SHA-256 一致 |
| `neutral_wave_4f.png` | `action-extras/小析_全身动作序列_4帧_1344x756_透明底.png` | SHA-256 一致 |
| `happy_4f.png` | `action-extras/小析_开心喜乐_4帧_1344x756_透明底_v2.png` | SHA-256 一致 |
| `sad_4f.png` | `action-extras/小析_低落难过_4帧_1344x756_透明底.png` | SHA-256 一致 |
| `angry_pout_4f.png` | `action-extras/小析_认真提醒可爱生气_4帧_1344x756_透明底.png` | SHA-256 一致 |

### 3.2 四套穿搭精灵图（构建产物，不做字节级源对应）

| 穿搭 | 版本 | 帧数 | 文件 | SHA-256 前 12 位 |
| --- | --- | ---: | --- | --- |
| 运动装 sport | 2.1.0 | 33 | `spritesheet_all.png`（745,137 B） | `9436c6c78940` |
| 训练装 training | 2.1.0 | 33 | `spritesheet_all.png`（512,520 B） | `ca11e7de3b9c` |
| 复习装 review | 2.1.0 | 33 | `spritesheet_all.png`（532,341 B） | `71c7c14d20d3` |
| 休息装 rest | 2.1.0 | 33 | `spritesheet_all.png`（512,592 B） | `ea7f33b2109f` |

### 3.3 Live2D 终版、运行期变化与 pack 差异

- **终版快照**：归档 `live2d-delivery/rig/` 来自 Studio `public/characters/xiaoxi/`，`rig.json` 与 `parts/` 逐一哈希匹配源；`rig.json` 引用 44 个部件，目录下 74 个部件 PNG（含各状态变体）。两份验收包所述修复（双袖口、手表/平板跟随、遮挡、袜口、嘴部重影、眼距、颈部、体积光影）均落在该快照中。
- **首次核对**：`manifest.json` 的 `initial_check` 记录 18:53 时工作区 `frontend/public/characters/xiaoxi/rig.json` 与 Studio 终版 SHA-256 一致（`5799938f949e…`），且 74 个部件文件一致。
- **核对期间的变化**：约 18:57 并行会话清理旧资源，工作区 `rig.json`、`parts/`、`avatar.png`、`walk.png` 被删除（`git status` 显示 D）；当前运行期不再包含旧 Live2D rig。`XiaoXiRigCanvas.vue` 已是纯穿搭精灵图渲染，`xiaoxiRigRenderer.ts` 不再被可见组件引用。**该删除不是本归档任务所为**；本目录保留终版快照，避免验收证据与模型来源脱节。
- **pack 差异（未修改来源）**：立体感验收报告称 `src/characters/xiaoxi/pack.json` 已含 `light` / `neckShadow` / `backHairShadow`；实测 Studio live pack（14:38）只有 `lashBend` / `smileBend` / `frontHairUnified` / `bangsShadow`，上述三项只存在于 `2/qa/after_volume_snapshot/pack.json`（13:09）。两份 pack 均已归档，`manifest.json` 的 `runtime.live2d_packs` 记录字段与哈希；未改写 Studio 或工作区任何来源文件。

## 4. 检查发现

1. 源目录没有精确名为「小析助手素材」的文件夹；实际相关素材分布在 §1 所列目录，已按职责分组归档。
2. 素材库自带 README/manifest 生成于 18:07，未反映 18:18 之后的行动流接入与 18:30 之后的 8 帧睡觉接入；当前状态以本文 §5 与 `manifest.json` 为准。
3. 立体感验收报告与 Studio live pack 不一致（见 §3.3），属于来源侧的配置差异；本次只做证据归档，不擅自修改 Studio。
4. 工作区 Live2D rig 在核对期间被并行会话删除；运行期实际使用的是四套穿搭精灵图、行动流 PNG 与 8 帧睡觉雪碧图，不依赖该 rig。

## 5. 素材使用状态

模板目录 33 张图中，**20 张已进入运行期，13 张未使用**：

- **已用（20）**：素材库 manifest 标记已构建的 15 张（待机/左右散步/边界掉头/四套拎起/三套建模雪碧图与走路）+ 作为 `neutral_3quarter.png` 使用的全身中立站姿 1 张 + 扩展动作 4 张（`neutral_wave` / `happy` v2 / `sad` / `angry_pout`）。
- **未用（13）**：
  - 8 张外观参考：`小析_正面.jpg`、`小析_正面_脸部修整版.png`、`小析_侧面.jpg`、`小析_背面.jpg`、`小析_俯视图.jpg`、`小析_底视图.jpg`、`小析_头顶建模图.jpg`、`小析_侧身建模图.jpg`；
  - `小析_静止状态_单图.jpg`；
  - 2 张备用转身图：`小析_转身帧图_5帧.jpg`、`小析_转身帧图_5帧_基于最新原图.jpg`；
  - `小析_开心喜乐_4帧_1344x756_透明底.png`（v1，未使用；运行期使用 v2）；
  - `小析_休息模式_睡觉呼吸zzZ_4帧.jpg`（已由 8 帧睡觉雪碧图取代并接入）。

行动库 28 张图的当前状态：15 张构建接入 + 1 张 `neutral_3quarter` = **16 张运行期已用**；其余 12 张中 1 张睡觉 4 帧被 8 帧版取代，11 张为参考或备用。

## 6. 复现与校验

```powershell
# 重新核对源目录并刷新 manifest.json / SHA256SUMS.txt
python docs/evidence/xiaoxi-assistant-materials-20261231/tools/build_manifest.py
```

脚本对源目录只读，按分组比较源/归档文件的相对路径与 SHA-256，并核对模板图覆盖、5 张行动流图片、Live2D 快照、睡觉源图与运行期产物；退出码 0 表示归档与当前可用证据一致。脚本会保留上一次的 `initial_check`（18:53 运行期 rig 核对）不被后续刷新覆盖。

当前预期输出要点：`archive_ok=true`、`source_files_checked=140`、`template_complete=true`、`runtime_actions_match=true`、`archive_parts_match_source=true`、`runtime_rig_present_now=false`（并行清理后）、`live_pack_has_volume_render_fields=false`、`snapshot_pack_has_volume_render_fields=true`。

归档完整性可在 Git Bash/WSL 中运行 `sha256sum -c SHA256SUMS.txt`；`SHA256SUMS.txt` 覆盖素材、验收文件、README 与工具脚本（不含 `manifest.json` 与它自身）。

## 7. 本次边界

- 只新增本归档目录并追加 `docs/progress.md`、`docs/test-record.md`；未修改业务代码、依赖、数据库、权限、评分或运行期资源。
- 未拷贝 Live2D Studio 的其余工程代码，也未搬运 `2/` 的原始分层/QA 过程文件；仅保留终版 rig、pack 与验收归档。
- 核对期间并行会话的改动（旧 rig 删除、`.gitignore`、行动流新增 sad/angry 等）不属于本任务，未回退或覆盖。
- 未提交、未推送；未重跑浏览器 E2E（运行期资源未由本任务改动，仅有哈希核对与定向单测）。

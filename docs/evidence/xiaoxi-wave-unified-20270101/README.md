# 小析「底图统一版」4 套招手雪碧图替换与无头浏览器校验（2027-01-01）

## 背景

用户提供了统一底图、统一节奏、统一身高基准的 4 套 8 帧透明底招手雪碧图（`1536×448`，8 格 192×448，脚底贴 y=447，人物高度 316–319px），要求替换本工作区前端中旧版/变形的招手素材并做无头浏览器校验。此前工作区的 wave 变体（00:46 由 calm 归一化脚本产出）站立帧内容高 360/364 且各套不一致，属于待替换的变形素材。

## 替换内容（全部与源逐字节一致，SHA-256 校验通过）

| 目标文件（`frontend/public/characters/xiaoxi/actions/`） | 源（`C:\Users\ASUS\Desktop\1\小析二次元三视图与走路模板\`） |
| --- | --- |
| `wave_sport_8f.png` | `小析_卫衣招手_底图统一_8帧_1536x448_透明底.png` |
| `wave_training_8f.png` | `小析_训练装_底图统一_招手_8帧_1536x448_透明底.png` |
| `wave_review_8f.png` | `小析_复习装_底图统一_招手_8帧_1536x448_透明底.png` |
| `wave_rest_8f.png` | `小析_休息装_底图统一_招手_8帧_1536x448_透明底.png` |
| `wave_8f.png`（默认回退） | 卫衣版（同 sport） |

配置同步：`frontend/src/config/xiaoxiActionFlow.ts` 的 wave `visualHeightRatio` 由 `1.095`（旧站立帧 360/448）改为 **`1.2437`**（新站立帧 317/448：0.88 × 448 ÷ 317），保证招手站立身高与安静陪伴 idle（0.88 × visualSize = 112.64px @128）一致。`xiaoxiActionFlow.test.ts` 断言同步更新。

## 新素材 QA（对替换后目标文件实测）

- 均为 1536×448 RGBA、四角 alpha=0、无裁边（x_min>0、x_max<191、y_min>0）、全帧 y_max=447。
- 逐帧高度：sport 317–318、training 316–318、review 317–319、rest 317–318；跨套同帧极差 ≤1px。
- 脚部质心（α≥128 加权、底部 24px）相对 96.0 最大偏移 0.62–0.96px（≤1.0）。
- 工具：`C:\Users\ASUS\Desktop\1\_xiaoxi_wave_4pack_unified_qa.py`（结果 `_xiaoxi_wave_4pack_unified_qa_result.json`、拼图 `_xiaoxi_wave_4pack_unified_contact_sheet.png`）。

## 无头浏览器校验（`tests/e2e/xiaoxi_wave_outfit_size_verify.mjs`，Edge headless + Vite dev + mock API）

输出目录改至 `docs/evidence/xiaoxi-wave-unified-20270101/`（report.json + 4 张截图）。在原 8 项断言基础上新增 4 项：

1. `spriteIsUnifiedVersion`：页面内 fetch 服务端 PNG，f0 内容高 = 317±2（页内 canvas 回读有 ±1~2 alpha 舍入差；旧版 360/364 可显著区分）。实测 318/318/319/318。
2. `scaleMatchesUnifiedRatio`：wave 绘制缩放 = 128 × 1.2437 ÷ 448 ≈ 0.355343，四套实测一致。
3. `idleBboxOk` / `waveHeightMatchesIdle`：同屏画布 α>128 包围盒，待机（安静陪伴）58–63×112–113，招手帧 61×112–113，高差 ≤3px（大部分为 0）。
4. 汇总项 `unifiedSpritesServedForAll4`、`waveHeightMatchesIdleForAll4`。

结果：**allOk=true**，7 项汇总检查全过（按服装正确取图、帧序 0→7 完整、播放一次回 idle、动作锁生效、四套缩放一致、0 失败请求、0 console error）。

## 回归

- 定向 Vitest：`xiaoxiActionFlow.test.ts` 10 项通过。
- `npm run typecheck` exit 0；`npm run build` exit 0。

## 说明

- 旧版变形素材已全部被覆盖； calm 归一化中间产物（`docs/evidence/xiaoxi-wave-calm-unify-20270101/`、`style-consistency/backup-old-wave/`）、旧版 e2e 证据（`xiaoxi-wave-outfit-size-20261231/`）与 Desktop/1 根目录旧 QA 脚本及 `xiaoxi_wave_8frames.jpg` 已于 2027-01-01 01:44 经确认后送入回收站清理。
- 代码中仅引用 `wave_{outfit}_8f.png` 与 `wave_8f.png`，无旧素材引用。

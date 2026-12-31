# 小析 4 套穿搭待机眨眼帧统一（2026-12-31）

## 问题与根因

- 待机 `idle` 是 4 帧循环（3.5fps，每帧约 286ms）；4 套穿搭中只有 **运动装 sport** 的源素材是「4 帧呼吸眨眼」整图（`小析_静止状态_4帧呼吸眨眼.jpg`），第 3 帧自带闭眼动作。
- **训练装 training / 复习装 review / 休息装 rest** 的源素材包只有 1 张「5 帧建模雪碧图」（左 / 3⁄4 左 / 正面 / 3⁄4 右 / 右，全部睁眼），没有闭眼帧；旧版 `preprocess_xiaoxi_outfits.py` 把这三套的 `idle_1..4` 全部指向建模正面单元格，靠 `XiaoXiRigCanvas` 的 `staticIdle` 呼吸（绕脚底基线 ±1.2% 纵向缩放）撑待机动作，所以这三套只有呼吸、没有眨眼帧。

## 修复内容

1. **补齐 3 张闭眼眨眼帧**（`source/blink_{training,review,rest}.png`，200×200 RGBA，已对齐规范画布：脚底基线 y=189、水平重心 x=100）：
   - 以各穿搭自己的建模正面帧为底图，仅对双眼区域重绘为闭眼（样式参考运动装眨眼帧：柔和下弯的深棕色睫毛线 + 眼睑淡肤色过渡）；复习装保留圆形细框眼镜，镜框/镜片高光不动。
   - 用 AI 局部编辑生成 800/1536 中间图（`raw/gen_*.png`），再按非眼部区域对齐回原 200×200 正面的坐标；对「原正面 vs 闭眼稿」求差得到眼部蒙版（膨胀 + 高斯羽化），**只替换眼部像素**，其余像素与 alpha 通道逐像素保持原正面帧不变。
   - 构建脚本内置校验：`alpha` 与正面帧逐像素一致；变化像素 ≥150；变化范围必须落在眼带 `x∈[64,140], y∈[56,96]` 内（实测 441～582 px，bbox 见 `build-report.json`）。
2. **接入 4 帧待机循环**（`frontend/scripts/preprocess_xiaoxi_outfits.py`）：
   - `training/review/rest`：`idle_1` / `idle_2` / `idle_4` 仍共用建模正面帧，`idle_3` = 闭眼眨眼帧（与 sport 的 `idle_3` 同拍）；
   - 4 套穿搭统一为「正面 → 正面 → 闭眼眨眼 → 正面」4 帧 @3.5fps 循环，眨眼帧每次循环停留 1 帧（约 286ms），与运动装节奏一致；
   - `staticIdle`（`idle_1` 与 `idle_2` 同格）仍为 `true`，training/review/rest 绘制层的 ±1.2% 呼吸继续生效 → 这三套从「纯呼吸」变为「呼吸 + 眨眼」。
   - 新增 `--blink-dir` 参数（默认 `docs/evidence/xiaoxi-blink-20261231/source`）；构建时校验 `idle_3` 必须为独立帧、`idle_1/2/4` 共用正面帧。
   - 资源版本 `2.1.0 → 2.2.0`（根清单 / 4 套清单 / `XIAO_XI_OUTFIT_ASSET_VERSION` 同步），避免浏览器沿用旧缓存清单与精灵图。
3. 代码/测试同步：`frontend/src/config/xiaoxiOutfits.ts` 版本与注释；`frontend/src/config/__tests__/xiaoxiOutfits.test.ts` 增加「4 套穿搭 `idle_3` 与 `idle_1` 不同格；非运动装 `idle_1=idle_2=idle_4=turn_front`」。

## 产物与哈希

| 运行期文件（`frontend/public/assets/outfits/`） | 版本 | 唯一单元格 | 大小（bytes） | SHA-256 前 12 位 |
| --- | --- | --- | --- | --- |
| `sport/spritesheet_all.png` | 2.2.0 | 23 | 745,137 | `9436c6c78940`（与 2.1.0 字节一致） |
| `training/spritesheet_all.png` | 2.2.0 | 18（+1 眨眼帧） | 519,469 | `2acf210096c1` |
| `review/spritesheet_all.png` | 2.2.0 | 18（+1 眨眼帧） | 540,167 | `49cdab47b8e2` |
| `rest/spritesheet_all.png` | 2.2.0 | 18（+1 眨眼帧） | 519,617 | `349983d3a606` |

- 眨眼帧源文件：`source/blink_training.png`（36,122 B，`ced1ee1bdf30`）、`source/blink_review.png`（38,449 B，`c8b939bf61d3`）、`source/blink_rest.png`（36,559 B，`670e3e9f6edd`）。
- AI 局部编辑中间稿：`raw/gen_training.png`、`raw/gen_review.png`、`raw/gen_rest.png`（1536×1536 白底）。
- 构建报告：`build-report.json`（`blinkFrame.changedPixels / bbox / meanDelta`、`idleBlinkFrame: idle_3`）。
- 预览：`preview-idle-cycles.png`（4 套 × idle_1..4 对照）、`preview-eye-closeup.png`（三套睁眼/闭眼局部放大）、`preview_idle_{outfit}.gif`（4 帧循环动画）。

## 复核记录

- 重建后 `sport/spritesheet_all.png` 与 2.1.0 完全同哈希（`9436c6c78940`）；`training/review/rest` 仅新增 1 个单元格（18 cells，8×4 网格未超限），其余帧坐标保持紧凑队列前移不变（`idle_1/2/4` 仍为 `col 0,row 1`，`idle_3` 为 `col 1,row 1`）。
- 4 套清单 `version=2.2.0`、`uniqueCells`：sport 23 / 其余 18；`frames.idle_3` 与 `frames.idle_1` 不同格，`animations.idle.frames = idle_1..4`。
- 本地 vite dev（`127.0.0.1:5173`）已直接读到 `training/manifest.json` `version=2.2.0`、`idle_3=(1,1)`。
- 单元测试：`npx vitest run src/config/__tests__/xiaoxiOutfits.test.ts` 9/9 通过；全量 `npm test` 95/96 文件通过（841 项中 840 项通过），唯一失败为无关的 `src/__tests__/router.test.ts` 既有用例在机器高负载下 30s 超时，空闲后单跑 `router.test.ts --testTimeout=180000` 9/9 通过（5.03s）。
- 类型检查/构建：`npm run build`（含 `vue-tsc --noEmit`）exit 0（23.89s）；`dist/assets/outfits/training/manifest.json` 已为 `version=2.2.0`、`idle_3=(1,1)`。
- `preview-eye-closeup.png` 人工复核：三套闭眼睫毛线清晰、无原睁眼残留、无 `Alpha` 溢出；复习装眼镜框/高光完整，嘴型/腮红/刘海与正面帧一致。

## 边界

- 仅修改小析桌宠穿搭资产、`preprocess_xiaoxi_outfits.py`、`xiaoxiOutfits.ts` 注释/版本、`xiaoxiOutfits.test.ts` 与本文档目录；未改后端接口、数据库、评分逻辑、权限、AI 抽屉布局，未新增依赖，未提交/推送。
- `training/review/rest` 的闭眼帧是对各自正面待机帧的眼部重绘（非源包自带原画）；呼吸起伏仍为绘制层程序化缩放（±1.2%），未新增独立身体起伏帧。

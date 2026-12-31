# 小析运动休闲 40 帧连贯动画（喝水 → 举臂侧向拉伸 → 放松，2027-01-01）

> **历史版本说明（2027-01-01 02:34 更新）**：本目录记录的是 40 帧 RIFE 补间 + 整身侧倾方案。该方案在实机录屏中发现侧倾帧双脚随整身旋转/平移出现穿模与抽搐，
> 运行时已切换为 8 帧干净关键帧方案（`sport-relax-clean-v3-20270101`，`xiaoxi_relax_sheet.png`，manifest 3.0.0）；
> 当前运行时与最新验收请见 `docs/evidence/xiaoxi-relax-foot-fix-20270101/` 与 `docs/evidence/xiaoxi-relax-sleep-fix-20270101/`。
> 本目录保留为源素材、40 帧补间 before/after 对照与合成脚本归档；`xiaoxi_relax_anim_sheet.webp` 已不再被运行时请求。


> 2026-12-31 23:20～23:35：由「420ms 无限循环」改为「700ms 一轮一次性、播完自动退出」。
> 2026-12-31 23:36～23:52：增加逐帧时长、200ms 交叉淡化、穿搭淡入淡出与轻呼吸。
> 2027-01-01 00:30～01:05：用户反馈「喝口水拉伸一下，动画效果不连贯，有白影，做成连贯的动画」。
> 本轮改为 **40 帧连续动画**：关键帧去白边 + RIFE 逐对补间 + 举臂侧倾拉伸；**彻底移除 alpha 交叉淡化/穿搭垫底/呼吸缩放**，
> 每帧全不透明绘制，消除叠影与半透明白影；所有穿搭统一播放这套喝水/拉伸动画，播完自动恢复当前穿搭。

## 1. 问题定位（为什么“不连贯/有白影”）

1. **关键帧太稀疏**：素材只有 8 帧，3→4、4→5、5→6 姿势跨度大；700ms 逐格硬切+200ms 交叉淡化只能得到“叠影翻页”，不可能连贯。
2. **白边/白影**：8 帧素材来自白底 JPG，边缘残留半透明白像素（`semiWhite` 每帧 **309–480** 像素；作为对照，四套穿搭精灵仅 0–17）。交叉淡化时两层白边叠加，页面浅色背景下就是明显的白影/白边。
3. **非休息装动作被替换**：并行接入的“穿搭一致”路由把非休息装的运动休闲改成当前穿搭程序化轻呼吸+水滴（`idle_1 ↔ lifted_4` 跳变、白色水滴高光），既不是真正喝水/拉伸，也不连贯。
4. **进入/退出垫底淡化**：从当前穿搭淡入到休息装运动休闲帧、再淡出回穿搭，本身就会产生白衣服的叠影。

## 2. 方案与合成过程

- **关键帧去白边**：对 8 张关键帧做边缘颜色去污（从高不透明像素向半透明边缘传播颜色），关键帧 `semiWhite` 从 309–480 降到 **0–32**。
- **RIFE 补间**：使用 Practical-RIFE 4.26（`RIFE_HDv3` / `flowNet.pkl`；权重来自 HuggingFace `hzwer/RIFE` 的 `RIFEv4.26_0921.zip`）在相邻关键帧间生成补间：
  - `0→1` 4 帧、`1→2` 4 帧、`2→3` 4 帧、`3→4` 5 帧、`4→7` 6 帧；
  - alpha 通道用 RIFE 单独插值（灰度三通道），RGB 以预乘黑底插值后按 alpha 还原，再统一去白边/清噪点；
  - `3→4` 中间帧的半透明落地水瓶改为移除（水面/水瓶高光残影），由关键帧 4 的实心水瓶直接出现。
- **拉伸段重排**：保留关键帧 4“双臂上举”，删除跨度过大的 5/6 两帧；对关键帧 4 的**角色主体**绕脚底锚点做 `0→+8°→0→-8°→0` 缓动侧倾（11 帧），地面水瓶保持不动，形成“举臂左右侧向拉伸”；末帧回到关键帧 4 姿态后接 `4→7` 补间与关键帧 7 收势。
- **40 帧时序**（`manifest.timingMs.frameDurationsMs`，合计 **5600ms**）：

| 段 | 帧数 | 时长 |
| --- | ---: | --- |
| 站立准备（关键帧 0） | 1 | 550ms |
| 拿起水瓶补间 + 关键帧 1 | 4 + 1 | 4×65 + 250ms |
| 举瓶补水补间 + 关键帧 2 | 4 + 1 | 4×65 + 1050ms |
| 收起水瓶补间 + 关键帧 3 | 4 + 1 | 4×65 + 250ms |
| 举臂补间 + 关键帧 4 | 5 + 1 | 5×65 + 350ms |
| 举臂左右侧倾拉伸 | 11 | 1105ms（120/100/100/100/90/80/90/100/100/100/125） |
| 收势补间 + 关键帧 7 | 6 + 1 | 6×65 + 550ms |

- **运行时素材**：
  - `frontend/public/assets/relax/xiaoxi_relax_anim_sheet.webp`：8 列 × 5 行、2688×1890、单格 336×378，40 帧，**749,534 B**（SHA-256 `738ae4bd0c82…`）；WebP 仅运行时使用，首屏加载更轻；
  - `frontend/public/assets/relax/manifest.json`：`2.0.0`，`frames[40]`（col/row/stage/durationMs/白边统计）、`timingMs`、`synthesis`、`validation`；
  - 8 张关键帧 `relax_0..7.png` 与关键帧图 `xiaoxi_relax_sheet.png` 已替换为去白边版本（`semiWhite` 0–32），保留为素材源/预览；若重跑 `preprocess_xiaoxi_relax.py` 会输出 `manifest_keyframes.json`（该脚本不再覆盖运行时 manifest；其原始去背结果仍需由合成流程继续去白边）。
  - 40 帧 PNG、关键帧图 PNG 归档在 `anim/`；合成脚本归档在 `tools/`（`build_relax_seq.py`、`fix_bottle.py`、`build_manifest.py`；需自行准备 RIFE 4.26 权重与 torch，脚本内路径为本次工作目录）。

## 3. 前端接入

- `frontend/src/config/xiaoxiSportRelax.ts`
  - `XIAO_XI_SPORT_RELAX_SHEET` 指向新 WebP（8×5、40 帧）；`XIAO_XI_SPORT_RELAX_FRAME_DURATIONS_MS` 与 manifest 完全一致；
  - `XiaoXiSportRelaxAnimator` 改为按 40 帧顺序表推进的一次性状态机（`frameIndex` 直接为雪碧图格号 0..39；`frameDurationMs` / `frameElapsedMs` / `cycleElapsedMs` / `isFinished`）；5600ms 后 `finished`，`reset` 后才可重播；不再有 `previousFrameIndex/transitionProgress/exitProgress`；
  - `resolveXiaoXiSportRelaxFrameCell` 按 8 列映射（帧 39 → col 7 / row 4）；`resolveXiaoXiSportRelaxFrameDuration` 读逐帧时长；`resolveXiaoXiSportRelaxRequested` 仍只认 `activityMode='leisure'` 或 `framePreset='sport_relax'`，睡眠/休息优先。
- `frontend/src/components/XiaoXiRigCanvas.vue`
  - 运动休闲分支只做整帧绘制（阴影 + `drawImage` 单帧），**不做交叉淡化/穿搭垫底/呼吸变换**，每帧 alpha=1；
  - **所有穿搭**统一用这套 40 帧素材（真正喝水→举臂→侧倾拉伸→放松）；仅当素材尚未加载时才回退当前穿搭程序化 relax 姿态；不再按 `resolveXiaoXiFixedActionSource(...,'relax')` 走休息装专属或程序化分支；
  - 一轮播完自动静默退出 `leisure` / `sport_relax` 预设，回到当前穿搭待机/巡逻；拖拽/拎起/行走/转身/睡眠仍让位并重置；
  - 加载失败/未就绪时不会半帧混合，不会出现旧图与穿搭叠影。
- `frontend/src/composables/useXiaoXiPet.ts`：`setFramePreset(..., { silent: true })` 保持不变，用于自动结束时静默清除预设。

## 4. 验证

| 检查 | 结果 |
| --- | --- |
| 白边/去污校验 | 关键帧 `semiWhite` 309–480 → **0–32**；40 帧动画 `semiWhite` 最大 **96**（仅帧 9/11/12/16/36/37 的水滴/瓶口高光，无白色轮廓/半透明大块）；manifest `validation.maxSemiWhitePixels=96` |
| 动画资源 | 40 帧 PNG 逐帧存在、单格 336×378；运行时 WebP 2688×1890、749,534 B；旧 8 帧关键帧图 1344×756 保留 |
| 定向单测 | `xiaoxiSportRelax` 8 项通过（布局/时长/去白边/帧序/白边校验/requested/绘制矩形/40 帧状态机） |
| 全量单测 | Vitest **102 文件 / 887 项通过** |
| 类型检查 / 构建 | `vue-tsc --noEmit` exit 0；`vite build` exit 0（19.75s；构建期间有并行会话在跑测试/构建，`dist` 目录可能被其并行构建刷新，以源码 public 资源与 dev server 实测为准） |
| 实机验收 `xiaoxi_sport_relax_verify.mjs` | Edge headless 1280×720 + Vite dev + mock `/api`：**27 项 checks 全 true**、`ALL_OK=true`、`badResponses=[]`、`consoleErrors=[]` |
| 手动模式 | 帧序严格 `0..39` 一轮；完整帧间隔与 manifest 逐帧时长一致（对比帧 1..38，容差 ±max(40ms,30%)；实测均值 119ms）；5.6s 后 `data-activity-mode=none`，无第二轮；`relaxDrawCount=330`、`minAlpha=1`、`noCrossfade=true`、`noOutfitUnderlay=true` |
| 预设路径 | `sport_relax` 预设同样只播 `0..39` 一轮；`presetNoCrossfade=true`；播完预设自动清回 `auto`、`activity=none`、无通用动作图、恢复穿搭 |
| 来源/几何/退出 | 绘制源仅 `Bitmap:2688x1890`（新 WebP）；请求仅 `/assets/relax/xiaoxi_relax_anim_sheet.webp`；源格严格 336×378；矩形恒为 `1177,586,111,125`、整数、比例一致；退出后不再出现 2688×1890 帧，恢复 1600×800 当前穿搭 |
| 兼容回归 | `xiaoxi_outfit_no_bleed_verify.mjs` `ALL_OK=true`（7 阶段、0 旧 rig、0 错误）；`xiaoxi_calm_sleep_relax_size_verify.mjs` `allOk=true`（calm/sleep/relax 像素大小一致，新 WebP 被正确识别） |
| 证据 | 本目录 `report.json`、3 张实机截图、`anim/`（40 帧 PNG + 关键帧图 PNG）、`preview/`（GIF、40 帧联系表、去白边关键帧 0–7 与关键帧图）、`tools/`、`source/` |

说明：`preview/relax-loop.gif` 由 40 帧按逐帧时长生成；GIF 时长精度为 10ms 且会合并 2 组相邻完全相同帧（40→38 帧、约 5480ms），仅作预览，运行时以 manifest 精确时长 5600ms 为准。`xiaoxi_calm_sleep_relax_size_verify.mjs` 已兼容 2688×1890 与 1344×756 两种解压源。

## 5. 边界与取舍

- **穿搭取舍（重要）**：喝水→拉伸的原始素材只有**休息装**一套；为同时满足“真正的喝水/拉伸 + 连贯 + 无白边/叠影”，本版让所有穿搭在运动休闲期间临时使用这套休息装 40 帧动画，播完自动回到当前穿搭。若必须全程保持当前所选穿搭，需要为运动/训练/复习装分别补一套同动作素材（或接受程序化简化动作，无法使用本目录 8 帧原画）。
- 仅验证 Edge headless 1280×720；Firefox/Safari 与真机未测。
- RIFE 4.26 权重与 torch 不随仓库提交；`tools/` 归档了合成脚本，按需复现。原始 8 帧素材归档在 `source/` 与关键帧文件。
- 未改后端/数据库/权限/评分；未新增运行时依赖；未执行 commit/push。

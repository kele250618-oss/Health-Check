# 小析「运动休闲」脚部穿模 / 抽搐修复验收（2027-01-01）

## 问题与根因

- 用户录屏（294×290，30fps，20.63s）在约 18.5–20.2s 的「双臂上举左右侧向拉伸」段出现双脚交替下沉、鞋底被压进灰色阴影/地面线、左右抽动。
- 根因在旧版运行时素材 `frontend/public/assets/relax/xiaoxi_relax_anim_sheet.webp`（40 帧，8×5，单格 336×378，基线 `y=370`）：
  - 该雪碧图的侧倾帧由 `make_lean_frames()` 把整张角色（含双腿、双脚）绕脚底锚点 `(168, 370)` 旋转 `±8°` 生成，每帧仅 80–125ms；
  - 逐帧 alpha 实测：水平帧底边 `y=370`，但 **帧 23/24/25/26 右脚底边依次到 371/373/373/371，帧 28/29/30/31 左脚底边依次到 372/375/375/372**（低于基线最多 5px），低于 `y=370` 的像素数最多 77 个；整身旋转同时让双脚随身体左右平移；
  - Canvas 以 `baselineRatio=370/378` 对齐脚底锚点，越线像素直接画到阴影与锚点下方，连续快速交替即表现为「穿模 + 脚部抽搐」。
- 对照证据：`before-after-lean-frames.png` 上排为旧 40 帧雪碧图帧 24（+8°，鞋底越线到 373）与帧 29（-8°，越线到 375）；下排为现用干净关键帧 5/6（脚底贴线 y=370）。

## 当前修复（运行时已切换为 8 帧干净关键帧）

- `frontend/src/config/xiaoxiSportRelax.ts`：`XIAO_XI_SPORT_RELAX_ASSET_VERSION = 'sport-relax-clean-v3-20270101'`，改用 `/assets/relax/xiaoxi_relax_sheet.png?v=...`（4×2，1344×756，单格 336×378，基线 370，锚点 `{x:0.5,y:1.0}`），一次性 8 帧逐帧时长 `[550,1050,750,700,600,650,700,600]`（合计 5600ms），不再请求/绘制旧 40 帧整身旋转图。
- 侧向拉伸改由专用干净关键帧承担：`relax_5.png`（右倾拉伸）、`relax_6.png`（左倾拉伸）为双脚平放站姿；8 张关键帧（`relax_0..7.png`）alpha 实测底边全部严格为 `y=370`（`y>=371` 无 alpha 像素）。
- `frontend/src/components/XiaoXiRigCanvas.vue` 的 `drawSportRelaxFrame()` 单层全不透明绘制 8 帧关键帧并叠加受限的 60fps 呼吸/缓动微动（幅度上限：偏移 < 4% visualSize、旋转 < 0.04rad、缩放 0.96–1.04），围绕脚底锚点绘制，无 RIFE 残留帧、无 alpha 交叉淡化叠影。
- `frontend/public/assets/relax/manifest.json` 升为 `3.0.0`（clean-keyframes），`xiaoxi_relax_sheet.png` 在 `frontend/public` 与 `frontend/dist/assets/relax` 中一致（894,018 B）。

## 实测验收（`tests/e2e/xiaoxi_relax_foot_fix_verify.mjs`，Edge headless 1280×720 + Vite dev + mock `/api`）

报告：`report.json`，**`allOk=true`**（12/12 项 checks 全 true，0 console error，0 bad response）：

| 项目 | 实测结果 |
|---|---|
| 资源来源 | 仅请求 `/assets/relax/xiaoxi_relax_sheet.png`（200）；未请求旧 `xiaoxi_relax_anim_sheet.webp`，`Bitmap:2688x1890` 绘制次数 = 0 |
| 播放序列 | 严格 `0→1→2→3→4→5→6→7` 单轮，帧 0 只出现 1 次（不循环） |
| 逐帧停留 | `534, 1052, 752, 701, 601, 651, 701` ms（期望 `550,1050,750,700,600,650,700`，均在容差内） |
| 真实画布脚底基线 | 117 次逐帧 alpha>128 像素采样（排除阴影）：字符底边相对脚底锚点最大向下偏差 **0.857 CSS px**（整像素栅格化取整量），无穿入阴影以下 |
| 侧倾帧脚底稳定 | 帧 5 采样 14 次底边范围 **0 px**；帧 6 采样 15 次底边范围 **0 px**（旧版为逐帧 ±1.7–1.9 CSS px 交替跳动） |
| 实机关键帧留档 | `relax-frame4.png`～`relax-frame7.png`（1280×720 原画布 toDataURL）；联系表 `live-canvas-frames-4-7.png` |

补充校验：
- `cd frontend && npx vitest run src/config/__tests__/xiaoxiSportRelax.test.ts --maxWorkers=1`：**9/9 通过**；
- `cd frontend && npx vue-tsc --noEmit`：exit 0；
- `cd frontend && npm run build`：exit 0（28.12s，含 `dist/assets/relax/xiaoxi_relax_sheet.png`）。

## 文件清单

- `tests/e2e/xiaoxi_relax_foot_fix_verify.mjs`：本轮新增实机验收脚本
- `docs/evidence/xiaoxi-relax-foot-fix-20270101/report.json`：逐帧采样与断言结果
- `docs/evidence/xiaoxi-relax-foot-fix-20270101/before-after-lean-frames.png`：旧 40 帧旋转帧（上）vs 新干净关键帧（下），红线为 y=370 基线
- `docs/evidence/xiaoxi-relax-foot-fix-20270101/live-canvas-frames-4-7.png`：实机画布帧 4–7 裁切联系表（红线为实测脚底锚点 708.3 CSS px）
- `docs/evidence/xiaoxi-relax-foot-fix-20270101/relax-frame4.png`～`relax-frame7.png`：实机画布原始 PNG
- 运行时：`frontend/src/config/xiaoxiSportRelax.ts`、`frontend/src/components/XiaoXiRigCanvas.vue`、`frontend/public/assets/relax/{xiaoxi_relax_sheet.png,relax_0..7.png,manifest.json}`（沿用并行工作区已完成的 8 帧干净关键帧切换，本轮未回退旧版 40 帧素材）

## 边界

- 仅在 Edge headless 1280×720 复测，未测 Firefox/Safari/真机；
- 未改后端 API、数据库、评分、权限或 AI 抽屉布局，未新增项目依赖，未提交/推送。

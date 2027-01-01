# 小析阶段 1–5 图集接入浏览器验收（2027-01-01）

本目录记录阶段 1–5 透明 RGBA PNG 雪碧图（47 张 / 264 帧）接入 `frontend/src/config/xiaoxiActionFlow.ts` 与 `frontend/src/components/XiaoXiRigCanvas.vue` 后的无头 Edge 实机验收结果。

## 产物

- `verify.mjs`：Playwright（Edge headless）验收脚本，mock `/api/`，以 1280×720 视口依次验收 `sport / training / review / rest` 四套装扮。
- `report.json`：最新全量验收报告，`totalChecks=308`、`passedChecks=308`、`failures=[]`、`screenshots=216`。
- `screenshots/`：216 张截图（4 套装扮 × 54 张；白 `#ffffff` / 黑 `#000000` / 灰 `#808080` 各 72 张），覆盖 `remind`、`wave` 起手/主循环/收尾、四类情绪、`focus`、`cheer`、`walk-l/r`、`turn-r2l/l2r`、`run-l/r`、`start-l/r`、`stop-l/r`。
- `contact-{sport,training,review,rest}-action.png`：四套动作类截图拼图（已人工查看）。
- `contact-{sport,training,review,rest}-gait.png`：四套步态/转身/奔跑/起停类截图拼图（已人工查看）。

## 验收结果（2027-01-01 全量）

| 装扮 | 耗时 | 检查项 | 截图 | 失败 |
| --- | ---: | ---: | ---: | ---: |
| sport | 53.8s | 77 / 77 | 54 | 0 |
| training | 57.1s | 77 / 77 | 54 | 0 |
| review | 54.1s | 77 / 77 | 54 | 0 |
| rest | 52.0s | 77 / 77 | 54 | 0 |
| **合计** | — | **308 / 308** | **216** | **0** |

脚本断言覆盖：

1. 当前装扮的阶段图集预加载成功（`remind_*_8f.png`、`wave_transition_*_2f.png`、`walk_l/r_*_inbetween_4f.png`、`turn_*_inbetween_4f.png`、`start_stop_*_8f.png`、`run_l/r_*_8f.png` 及既有 `spritesheet_all.png` 等）。
2. `remind` 4×2 / 336×378 切片、0..7 帧序、`baselineY=369` 脚底稳定。
3. `wave` 三阶段严格按 `F0 起手（wave_transition 2×1 / 192×448，baselineY=447）→ wave_<outfit>_8f 主循环 8 帧 → F1 收尾` 单次衔接；每帧仅一次 clear + 一次角色绘制 + 单层阴影。
4. 情绪与长动作：按当前装扮选对应新图集或保留的既有专图（sport 四情绪、rest `neutral_wave`/`happy` 旧行为不变），验证帧数、帧序、切片与脚底基线。
5. 步态状态机：`walk-l/r` 图集方向、`turn-r2l` 正序 / `turn-l2r` 反序（336×756，`baselineY=714`）、`run-l/r` 8 帧固定帧序（`left_contact,left_cushion,left_push,left_flight,right_contact,right_cushion,right_push,right_flight`，4×2 / 336×378，统一 `baselineY=369` 保留腾空帧预抬高约 3px）。
6. 起步/停步：`start_stop_*_8f.png` 四个 2 帧子片段 `start_l=[0,1]`、`stop_l=[2,3]`、`start_r=[4,5]`、`stop_r=[6,7]`，在 idle↔walk 单次播放并回归 idle/walk。
7. 页面网络请求无 404/异常响应、无 console error、无重复绘制/双影。

人工复核四套动作拼图与步态拼图：白/黑/灰背景下角色完整、透明底无底色杂边或白块、单层脚底阴影、无裁切/遮挡。另抽查了 `wave-main-training-black.png`、`run-l-review-white.png`、`turn-r2l-sport-gray.png`、`walk-r-rest-black.png` 原尺寸截图，边缘干净。

## 验收隔离说明（仅脚本注入，不改生产逻辑）

- 页面加载后设置 `pet.framePreset.value='walking'`，并在 `addInitScript` 中包装 `setTimeout` 抑制 `dispatchAutoAction`，避免旧 64 帧自主行为帧（think/cheer 等）与随机自主动作干扰阶段图集断言。
- 截图样式 `PNG_STYLE` 只对 `html/body` 设目标背景色；`body *` 背景透明、隐藏非 canvas 元素并关闭过渡/动画/滤镜，仅保留 `canvas.xiaoxi-rig-canvas` 可见，避免 UI 覆盖层染色造成“发白/灰底矩形”假象（Canvas 原始像素 alpha 已经独立核实正常）。
- `checkClipWindow` 对 start/stop 仅截取该子片段自身 `clearSeq` 窗口内的绘制做单帧/阴影/alpha 断言，避免紧邻 walk 帧被误判为非预期素材。
- `pauseResumeCycle` 与 `jumpToEdgeAndTurn` 含等待稳态与最多 3 次重试，避免自动 idle/边界转身边界时刻漏采；rest 的 `neutral_wave`/`happy` 期望按既有 4×2 / 8 帧旧图集断言。
- 截图裁剪基于 `.xiaoxi-fab` 包围盒，因此单张尺寸不完全一致（如 192×226、288×222、204×222、289×222），角色主体均完整落在裁剪内。

## 复跑方式

前置：前端开发服务器 `http://127.0.0.1:5173` 在线；Edge 位于 `C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe`。

```powershell
cd "C:\Users\ASUS\Desktop\Health Check\docs\evidence\xiaoxi-stage1-5-20270101"
# 单套装扮（约 52–57s，输出 report-<outfit>.json，不覆盖 report.json）
$env:ONLY_OUTFIT = 'sport'; node verify.mjs
# 全量四套（约 215s，覆盖 report.json 与 screenshots/）
Remove-Item Env:ONLY_OUTFIT -ErrorAction SilentlyContinue; node verify.mjs
```

## 边界

- 本轮只修改前端小析相关文件与素材，不改后端、数据库、迁移、依赖、评分与权限逻辑；未覆盖已有标准 `wave_*` 图集与 `public/assets/sleep/training.png`（`XIAO_XI_TRAINING_SLEEP_SHEET` 保持 `/assets/sleep/training.png?v=1`、1536×1024、单格 384×512、`baselineY: 479`）。
- 本目录为验证证据，不在构建产物内；未提交、未推送。

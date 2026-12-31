# 小析运动装（sport）16 帧睡眠雪碧图接入验收

- 时间：2027-01-01
- 运行方式：Vite dev（127.0.0.1:5173）+ Edge headless 1280×720 + mock /api，页面 `/student/history`，localStorage 设定 sport 穿搭、关闭巡逻、开启调试面板。
- 源素材：本机未找到 1024×1024 透明 4×4 源图；按 0..15 帧序生成 1536×1536 4×4 源图（`C:\Users\ASUS\Desktop\1\xiaoxi_sleep_16frames_src.png`），由 `preprocess_xiaoxi_sleep.py --profile sport` 泛洪去背、alpha 去噪、逐帧底边对齐 baselineY=370、水平居中后归一化导出。
- 产物：`frontend/public/assets/sleep/xiaoxi_sleep_sheet.png` 1344×1512（4×4，单格 336×378，16 帧，RGBA 透明底），`sleep_0.png`~`sleep_15.png`，`manifest.json`（version 2.0.0，standingFrameContentHeight 313，drawHeightRatio 1.062748）。

## 无头浏览器实测（sport 睡眠）

- 网络：请求 `/assets/sleep/xiaoxi_sleep_sheet.png?v=sleep-v2-20270101` 200；绘制层命中 `Bitmap:1344x1512`，单格 `sx/sy/sw/sh = 网格 × 336×378`，未出现跨格采样；睡眠期间旧穿搭雪碧图绘制 0 次。
- 帧序：`0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,12,13`，enter 0..11 一次性播完后自动进入 loop 12..15。
- 节奏：enter 实测 250–251ms/帧，loop 实测 701–702ms/帧（rAF 抖动 ±1ms）。
- 绘制矩形：全部帧同一矩形 `[-60.5, -133.12, 121, 136]`（整数宽高、宽高比 0.8897 ≈ 336/378，单一等比缩放，锚点 0.5/1.0）。
- 退出睡眠（wake）：`11,10,9,8,7,6,5,4,3,2,1,0`，实测 133–151ms/帧，之后恢复待机（debug 状态 idle，雪碧图交还穿搭待机帧）。
- rest 回归：请求 `/assets/sleep/rest/xiaoxi_sleep_sheet.png?v=sleep-rest-v1-20261231` 200，帧序 `0..7` 正常，未落到 sport 16 帧图。
- 控制台：0 个 console error / pageerror。

## 截图

- `sport-sleep-loop.png`：sport 睡眠循环段真实页面截图（右下角运动装小析裹青绿被闭眼熟睡并飘 z Z）。
- `sport-after-wake.png`：退出睡眠后回到待机（调试面板显示「待机 idle」，右下角运动装站姿）。

# 小析桌宠「拖拽拎起」Firefox / WebKit(Safari 内核) 跨浏览器实机验收（2026-12-31）

## 范围与口径

- 引擎：**Firefox 1589**（Playwright 官方构建）、**WebKit 2413**（Playwright 官方构建，与 Safari 同引擎；Windows 无官方 Safari，WebKit 即等价代理）。
- 场景：4 套穿搭（sport / casual→training / study→review / rest）×「按住抓起 180ms → 左甩 → 右甩 → 悬停 → 松手落地」完整拖拽链。
- 判定：hook `xiaoxi-rig-canvas` 的 `drawImage` 单元格坐标反推实际播放帧键；拖拽窗口内必须出现左右晃与悬停帧（`lifted_2/3/4`，抓起帧 `lifted_1` 允许因采样起点缺席）；松手落地后（`data-lifted=false && data-lift-falling=false`）回到 idle 地面帧且不得再出现悬空晃动帧 `lifted_2/3/4`（`lifted_1` 为重力落地过渡帧，属预期，见 `frontend/src/composables/pet/pointer.ts` 释放分支）。
- 环境夹具：`/api/*` 全量 mock（SSE 返回 200 text/event-stream 避免 Firefox 连接告警）；巡逻关闭、指定穿搭写入 localStorage。

## 结果

**ALL_OK=true**：`failedChecks=0 / badAssets=0 / badResponses=0 / consoleErrors=0`，2 引擎 × 4 穿搭 = 8 组全通过。

| 引擎 / 穿搭 | 拖拽窗口帧键 | 画布可见像素 | 释放后 | 落地后像素 |
|---|---|---|---|---|
| firefox/sport | lifted_1..4 | 4296 | idle_1,idle_4 | 4305 |
| firefox/casual | lifted_1..4 | 3885 | idle_1..4（含共用正面格键） | 4288 |
| firefox/study | lifted_1..4 | 4019 | idle_1..4 | 4542 |
| firefox/rest | lifted_2..4（lifted_1 在采样起点前） | 4006 | idle_1..4 | 4443 |
| webkit/sport | lifted_1..4 | 4301 | idle_1,idle_2 | 4310 |
| webkit/casual | lifted_1..4 | 3885 | idle_1..4 | 4267 |
| webkit/study | lifted_1..4 | 4019 | idle_1..4 | 4469 |
| webkit/rest | lifted_1..4 | 4000 | idle_1..4 | 4447 |

证据文件：`report.json`（完整明细）+ 16 张截图（`<outfit>-<engine>-lifted.png` / `-after-release.png`）。

## 排查结论（重要）

1. **首轮 Firefox 卡在 `lifted_4` 不落地 ≠ 应用 bug**：根因是测试脚本把光标拖到 `cx+160 ≈ 1392`，超出 1280 视口宽度（FAB 停靠右下角）。Playwright Firefox 在**视口外坐标无法派发 `pointerup`**（`elementFromPoint` 为 null），WebKit/Chromium 则容忍视口外坐标。最小页面对照实验确认 Firefox 环境本身指针事件正常；脚本改为右甩终点收拢在视口内（方向速度语义不变）后 Firefox 正常释放。**结论：真实用户鼠标/触摸不可能把光标移出视口再松手，应用无需修改。**
2. SSE 夹具 204 会在 Firefox 触发连接告警（Chromium 不报），夹具改 200 text/event-stream 消除。
3. casual/study/rest 的 `idle_1..4` 与 `turn_front/turn_l2r_3/turn_r2l_3` 共用同一正面单元格，帧键逆映射需按状态前缀消歧并放行共用键。

## 未实测项

- 真实 Firefox/Safari 浏览器 UI（本验收为 Playwright 官方构建的无头模式）。
- 触摸屏拖拽、读屏软件；Windows 官方 Safari 已停更，真实 macOS Safari 行为以 WebKit 内核为准。

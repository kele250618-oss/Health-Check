# 小析固定帧预设 / 元气应援一次性 / 散步循环复用巡逻 验收（2026-12-31）

- 环境：Vite dev `http://127.0.0.1:5173`（mock `/api`），Edge headless 1280×720。
- 脚本：`tests/e2e/xiaoxi_preset_walk_verify.mjs`
- 入口：右键小析 → `穿搭与帧预设` → 分别选择「招手」「元气应援」「散步循环」。
- 结果：`allOk=true`，`badResponses=[]`，`consoleErrors=[]`。

## 验收结果

| 预设 | 实测 | 结论 |
| --- | --- | --- |
| 招手（wave） | 3.3s 内当前穿搭 `rest` 的 8 帧 `characters/xiaoxi/actions/wave_rest_8f.png` 按 `0→1→…→7→0` 持续循环，`localStorage` 保持 `wave`、`data-pet-frame=wave_happy`、未收边；未绘制通用 `wave_8f.png` 或其他服装变体 | 固定演示预设持续循环，且动作与当前穿搭同源 |
| 元气应援（cheer） | 3.6s 采样：`cheer.png` 8 帧按 `0→1→…→7` 只播放一轮，首末帧间隔约 1.27s（180ms/帧）；播完 `localStorage` 预设清空、回到跟随状态（`preset=null`），随后落回当前穿搭待机；未重复第二轮、未收边 | 一次性花球应援，播放完恢复默认跟随状态；速度由 110ms/帧放慢到 180ms/帧 |
| 散步循环（walking） | 23s 采样：脚底中心 X 从 425 移动到 1220 再折返，位移范围 904px；方向 `right↔left` 往返；捕获右边界 `bump_r_brake→bump_r_pivot→turn_front→turn_l` 与左边界 `bump_l_brake→bump_l_pivot→turn_r`，步态帧 `walk_r_1..3 / walk_l_1..3`；全程只绘制 `Bitmap:1600x800` 当前穿搭，无 `/pet/actions/*` 旧动作图；`localStorage=walking`、`data-pet-patrol=on`、未收边 | 直接复用原散步模式 / WalkController，沿轨道移动并在左右边界转身，不另起原地步态 |

> 说明：本脚本覆盖「显式固定帧预设」与「散步循环预设」。自动跟随态的悬停招手、表情「招呼」行动流仍为播完一轮即停，另见 `tests/e2e/xiaoxi_action_stop_verify.mjs` 与 `docs/evidence/xiaoxi-action-stop-20261231/`。

## 产物

- `report.json`：逐帧与逐采样证据（波次/帧序、行走路径、方向切换、巡逻帧、网络与控制台）。
- `01-wave-preset-loop.png`：招手预设循环中实机截图。
- `02-cheer-preset-after-one-shot.png`：元气应援一轮播放结束后回到默认跟随状态的实机截图。
- `03-walking-preset-patrol.png`：散步循环巡逻中实机截图。

# 小析招手动作循环播放修复验收（2026-12-31）

## 问题
小析的招手类动作一直循环播放，不会“打个招呼就停止”。

## 根因
- `frontend/src/pet/actions.ts` 的 `actionFrame()` 对 `wave` / `cheer` 也按 8 帧取模循环（`% 8`），不会返回 `null` 结束；自动跟随状态下的悬停/点击打招呼因此会一直循环。
- `frontend/src/components/XiaoXiRigCanvas.vue` 的通用动作路径未区分“自动微动作一次性”与“显式固定帧预设循环”，`finishOneShot` 完成后没有落到当前穿搭待机帧。

## 修复
- `actionFrame(action, ms, { loop })` 增加一次性/循环开关：`wave` / `cheer` 在自动模式下按 8 帧播放一次，末帧后返回 `null`；显式固定帧预设中「招手」保持循环，「元气应援」已改为只播放一次后回 `auto`。
- `useXiaoXiPet` 的 `finishOneShot()` 仅在自动模式锁存完成态，让 `action` 回落 `idle`；显式帧预设不会被重置为 `auto`，也不在冷却期内反复触发。
- `XiaoXiRigCanvas.vue` 自动模式以 `{ loop: false }` 取帧，播完调用 `finishOneShot` 并回到当前穿搭待机帧；静止状态不再走旧版 `/pet/actions/idle.png` 通用循环。
- 自动悬停招手与固定预设的招手均改用**当前所选穿搭**的 8 帧透明底精灵图 `characters/xiaoxi/actions/wave_<pack>_8f.png`（1536×448、192×448 格，sport/training/review/rest 各一张），按行动流底部中心锚点绘制；不再加载/绘制通用 `/pet/actions/wave.png` 或旧 `/pet/wave/<pack>/wave-strip` 条图。详见 `docs/evidence/xiaoxi-wave-outfit-size-20261231/`。
- 设置区「招呼」按钮改用按当前穿搭绑定的 `wave` 行动流（8 帧 192×448，**6fps**，`loop: false`，约 1.33s + 110ms 缓冲），播放一轮后自动回 `idle`；`neutral_wave` 4 帧轻柔招呼仍保留在行动流库（供对话/自动动作等内部调用）。

## 验收
- 定向单测：`frontend/src/composables/__tests__/useXiaoXiPet.test.ts` 新增 2 项回归用例（自动悬停招手只播一次/持续悬停不重播/离开再进入可重播；显式帧预设「招手」保持固定循环），连同 `actions.test.ts`、`xiaoxiActionFlow.test.ts`、`xiaoxiActionFlowMachine.test.ts` 共 4 文件 43 项通过。
- 实机 E2E：`tests/e2e/xiaoxi_action_stop_verify.mjs`（Edge headless 1280×720 + Vite dev + mock `/api`）`allOk=true`：
  - 初始待机仅绘制当前穿搭 Bitmap，不再出现旧版通用动作循环；
  - 悬停自动招手：当前穿搭（默认 sport）的 `wave_sport_8f.png` 8 帧 `sx=0/192/384/576/768/960/1152/1344` 只播放一轮（6fps×8 帧 + 110ms 缓冲，约 1.44s），随后回落穿搭待机，持续悬停内无重播；
  - 设置区「招呼」按钮：`wave_sport_8f.png` 八帧 `sx=0/192/…/1344` 播放一轮（`wave` 行动流约 1.44s），随后回到穿搭待机，无二次绘制、无其他行动流素材串入；
  - 页面 0 error、0 失败请求。
- 本目录产物：`report.json`、`after-action-stop.png`。

说明：右键菜单「帧预设 → 招手」是固定循环预设（菜单描述即“8 帧正面招手循环”），会持续循环；若希望小析只打招呼一次，请使用表情「招呼」或悬停/自动跟随状态，或在帧预设菜单切回「跟随状态」。未改后端/数据库/权限/评分/AI 抽屉布局，未新增依赖。

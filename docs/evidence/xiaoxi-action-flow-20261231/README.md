# 小析行动流库接入验证（2026-12-31）

- 环境：Vite dev `http://127.0.0.1:5173`（mock `/api`），Edge headless 1280×720。
- 脚本：`tests/e2e/xiaoxi_action_flow_verify.mjs`
- 结果：`allOk=true`，六条行动流均通过：
  - 4 帧一次性：`neutral_wave`（5fps，800ms）、`happy`（6fps，666.7ms）、`angry_pout`（5fps，800ms）、`sad`（4fps，1000ms）；源切片 `sx=0/336/672/1008`、`sy=0`、`sw=336`、`sh=756`，目标 336×756 + `ctx.scale(s,s)` 等比；首次触发接受、播放中连点被动作锁拒绝（`locked`）、播完回 `idle`、冷却 350ms 内 `cooldown` 拒绝、冷却后可重播；
  - 8 帧一次性：`wave`（8fps，1000ms，`wave_8f.png`，sx=0/192/…/1344，sw=192/sh=448）；
  - 8 帧循环：`cheer`（8fps，`loop:true`，`cheer_8f.png`，sx=0/192/…/1344，sw=192/sh=448）：1.75s 采样 105 次绘制，完整 `0→…→1344→0` 回绕；播放中连点被动作锁拒绝；`stop()` 后回 `idle` 并可复播；
  - 6 张行动流 PNG 均 200，`requests404=[]`，`consoleErrors=[]`。
- 文件：`verify-live.json`（逐帧绘制记录）、`summary.json`、6 张 `live-*-playing.png`（含 `live-wave-playing.png`、`live-cheer-playing.png`）。
- 备注：`neutral_3quarter.png` 为中立站姿参考资源（清单 `XIAO_XI_ACTION_NEUTRAL` / `neutral` 字段），不参与行动流播放加载，故网络断言为 6 个行动流 PNG 请求。

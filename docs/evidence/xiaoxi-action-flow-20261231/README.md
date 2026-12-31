# 小析行动流库接入验证（2026-12-31）

- 环境：Vite dev `http://127.0.0.1:5173`（mock `/api`），Edge headless 1280×720。
- 脚本：`tests/e2e/xiaoxi_action_flow_verify.mjs`
- 结果：`allOk=true`，四条行动流 `neutral_wave`（5fps，800ms）、`happy`（6fps，666.7ms）、`angry_pout`（5fps，800ms）与 `sad`（4fps，1000ms）均：
  - 首次触发接受、播放中连点被动作锁拒绝（`locked`）；
  - 实际 `drawImage` 源切片严格为 `sx=0/336/672/1008`、`sy=0`、`sw=336`、`sh=756`（4 帧全部用到，不跨格）；
  - 目标固定 336×756 单格 + `ctx.scale(s,s)` 等比缩放（不拉伸）；
  - 播完自动回 `idle`；冷却期内再点被拒（`cooldown`，350ms）；冷却结束后可再次触发；
  - 四张行动流 PNG 均 200，`requests404=[]`，`consoleErrors=[]`。
- 文件：`verify-live.json`（逐帧绘制记录）、`summary.json`、`live-neutral_wave-playing.png`、`live-happy-playing.png`、`live-angry_pout-playing.png`、`live-sad-playing.png`。
- 备注：`neutral_3quarter.png` 为中立站姿参考资源（清单 `XIAO_XI_ACTION_NEUTRAL` / `neutral` 字段），不参与行动流播放加载，故网络断言为 4 个行动流 PNG 请求。

# 小析「打卡完成」自动应援一次性播放 验收（2026-12-31）

- 环境：Vite dev `http://127.0.0.1:5173`（mock `/api`），Edge headless 1280×720。
- 脚本：`tests/e2e/xiaoxi_auto_cheer_verify.mjs`
- 触发：页面加载后派发业务事件 `xiaoxi:pet-event` → `{ type: 'check-in-done' }`（与打卡完成按钮广播一致）。
- 结果：`allOk=true`，`badResponses=[]`，`consoleErrors=[]`。

## 验收结果

| 项目 | 实测 | 结论 |
| --- | --- | --- |
| 自动应援帧序 | 默认运动装下可见画布 `/characters/xiaoxi/actions/cheer_8f.png`（192×448/格，花球、点赞、挥手）仅 `0→1→…→7` 一轮（`cheerSeq=[0,1,2,3,4,5,6,7]`，87 次绘制，首末跨度 1436ms ≈ 8×180ms） | 自动触发的「元气应援 / 花球应援」只播一轮，不回绕；使用新花球版精灵图 |
| 播后回落 | 末帧后 `overlayAction` 回 `idle`，画布切回当前穿搭 `Bitmap`（末帧后 165 次 Bitmap 绘制）；之后 1.2s 以上无 cheer 二次绘制 | 播完即停并回到跟随/待机，不重播 |
| 其他来源 | 采样期内只有 `characters/xiaoxi/actions/cheer_8f.png` 与当前穿搭 Bitmap，无 `/pet/actions/cheer.png` 或旧 idle/其他动作图串入 | 无异常动作循环 |
| 错误 | 0 pageerror、0 失败请求 | 通过 |

> 右键菜单「帧预设 → 元气应援」在运动装下也走 `cheer_8f.png` 一次性播放（8 帧 × 180ms）后回 `auto`；休息装保留休息装整段图，训练/复习装走当前穿搭程序化姿态（服装一致优先）。本脚本验证的是自动/业务触发的一次性应援。自动悬停招手与表情「招呼」行动流另见 `docs/evidence/xiaoxi-action-stop-20261231/`。

## 产物

- `report.json`：逐采样、逐帧绘制与网络/控制台记录。
- `01-auto-cheer-after-one-pass.png`：应援结束回到当前穿搭后的实机截图。

# 小析「悬停中摸摸头 / 拖拽打断」专项回归验收（2027-01-01）

验收脚本：`tests/e2e/xiaoxi_hover_pat_drag_verify.mjs`  
运行方式：`node tests/e2e/xiaoxi_hover_pat_drag_verify.mjs`（Edge headless 1280×720 + Vite dev 5173 + mock API）  
结果：`report.json`，**16/16 项检查全 true**，`errors=[]`、`badResponses=[]`。截图：`A-pat-while-hover-idle.png`、`B1-after-drag-drop.png`。

## 背景与修复

专项测试 R3「摸摸头结束后自然回到待机/巡逻」时发现两条未覆盖路径：

1. **双击摸头时鼠标保持悬停（正常双击路径）**：悬停会把 `requestedAction` 映射为 `wave`；摸摸头结束时 `selectedNow === 'wave'`，旧逻辑落到「非 idle、不淡出」，随后从 0 补播一整轮 8 帧招手（约 1.1s）才回待机，且没有 R3 新增的 120ms 淡出收尾。
   - 修复（`frontend/src/components/XiaoXiRigCanvas.vue`）：摸头末帧结束后，若 `selectedNow === 'wave'` 且 `framePreset === 'auto'`（悬停/问候触发的单次招手），调用 `finishOneShot('wave')` 标记本次招手已完成，再走 `canExitFade` 淡出回待机；显式「招手」帧预设不在此取消（其兜底定时器仍会按时收回 auto）。
2. **悬停招手途中拎起拖拽**：拖拽期间 `hovering` 是否因 `mouseleave` 清除取决于 FAB 跟随指针的时序；未清除时落点后会从头补播整轮招手，既会遮挡 R3 的松手回正收尾，又导致「落点是否招手」时有时无。
   - 修复：`isDragging || lifted || liftFalling` 期间若当前为 auto 悬停/问候单次招手，同样 `finishOneShot('wave')` 标记完成；落点后直接回待机并完整播放回正衰减；鼠标离开后重新悬停仍会正常触发一轮招手。

## 场景与结果

| 场景 | 断言 | 实测要点 |
| --- | --- | --- |
| A. 悬停中双击摸头（鼠标不离开） | `headpatAll16FramesWhileHovering`、`headpatExitFadeWhileHovering`、`noWaveReplayAfterHeadpat`、`headpatReturnsToIdle` | 16 帧 `sx=0..2880` 全到齐（128 次绘制，约 2.15s 含收尾）；收尾 7 帧 alpha `0.86→0.03` 淡出；摸头后 0 次 wave 绘制；最终 `overlayAction=idle`、`petAction=idle` |
| A2. 再次双击（仍悬停） | `secondHeadpatStillPlays`、`secondHeadpatNoWaveReplay` | 第二次仍完整 16 帧 + 7 帧淡出（`0.86→0.03`），摸头后 0 次 wave |
| A3. 离开再悬停 | `rehoverStillWavesOnce` | 重新悬停只播一轮 `wave_sport_8f.png` 8 帧（`sx=0,192,…,1344`，58 次绘制，约 0.95s），随后回 idle，无摸头 |
| B1. 悬停招手途中拖拽 | `dragSuppressesHoverWave`、`noWaveAfterDrop`、`releaseSwayDecaysToZero`、`noGhostAtOldPosition`、`dragRehoverStillWavesOnce` | 拖拽期间 0 次 wave/摸头绘制；落点后 0 次 wave、约 108–109 次 outfit 绘制；回正旋转约 `0.035→0.027→…→0.0005→0`（7 帧非零）平滑衰减；落点附近 alpha 包围盒匹配新位置；离开再悬停仍 8 帧招手一次 |
| B2. 摸摸头途中拖拽 | `headpatClearedOnDrag`、`headpatInterruptNoWaveAfterDrop`、`headpatInterruptSwayDecays`、`headpatInterruptNoGhost` | 拖拽前摸头已播到第 3 帧（`sx=0,192,384`）；拎起后摸头立即清除（0 次摸头/0 次 wave）；落点后 0 次 wave、约 93–95 次 outfit；回正旋转约 `0.034→…→0.0005→0`；无残影 |

## 回归（同一工作区，修复后全部通过）

- 全量 Vitest：**103 文件 / 920 项通过**；`vue-tsc --noEmit` exit 0；`npm run build` exit 0（12.17s）。
- `xiaoxi_transition_smoothness_verify.mjs`：20/20 `allOk`（B 段松手回正 outfit 绘制由 22 次增至 46 次、非零旋转由 15 帧增至 21 帧，因落点不再被补播 wave 打断）。
- E2E 回归 11 条 exit 0：`xiaoxi_action_stop_verify`、`xiaoxi_action_flow_verify`、`xiaoxi_headpat_verify`、`xiaoxi_headpat_button_verify`、`xiaoxi_sleep_verify`、`xiaoxi_outfit_no_bleed_verify`、`xiaoxi_wave_jitter_verify`、`xiaoxi_action_layers_verify`、`xiaoxi_walk_sync_verify`、`xiaoxi_outfit_all_verify`、`xiaoxi_outfit_all_verify --relax`。
- 诊断补充（非提交脚本）：DPR=2 拖拽 360px 后移动期间 0 次全屏清屏（最大局部清屏 586,496 / 3,686,400 物理像素），旧位置无残影；`resize` 与页面隐藏/恢复各触发全屏清屏，隐藏时画布 alpha=0、恢复后无残影；表情按钮「招呼/开心/生气/难过」各自只播对应素材一轮并回 idle，播放期间四按钮禁用、连点被动作锁拒绝。

边界：仅 Edge headless 1280×720；未改后端/数据库/权限/评分/AI 抽屉布局；未提交/推送。

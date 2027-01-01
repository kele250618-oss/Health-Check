# 小析动画过渡流畅度专项验收（R1–R5，2027-01-01）

验收脚本：`tests/e2e/xiaoxi_transition_smoothness_verify.mjs`  
运行方式：`node tests/e2e/xiaoxi_transition_smoothness_verify.mjs`（Edge headless 1280×720 + Vite dev 5173 + mock API）  
结果：`report.json`，**20/20 项检查全 true**，`errors=[]`、`badResponses=[]`。

| 场景 | 断言 | 实测要点 |
| --- | --- | --- |
| A. 摸摸头素材晚到 | `headpatWaitsForAsset`、`headpatStartsAtFrame0`、`headpatAll16Frames`、`headpatExitFade` | 扣住 `headpat_sport.png` 600ms：等待期仅画 idle（0 次摸头绘制）；放行后首帧 `sx=0`、16 帧齐全；收尾 7 帧 alpha 0.86→0.03 淡出 |
| B. 拎起→松手 / 脏矩形 | `liftSwayActiveBeforeRelease`、`liftSwayDecaysAfterRelease`、`dirtyClearNotFullDuringMove`、`noGhostAtOldPosition` | 悬停晃动旋转 13 次；松手后 21 帧非零旋转（最大 0.045rad）逐步回正；移动期间 0 次全屏清屏、最大局部清屏 132,714px（全屏 921,600px）；拖到新位置后旧位置无残留 alpha |
| C. 行动流 wave → selected wave | `waveHandoffAccepted`、`waveHandoffPlayed`、`waveHandoffNoTransitionReplay`、`waveHandoffNoSmoothingReset` | 行动流 wave 结束瞬间仍悬停：61 次 wave 绘制、8 个源格全部覆盖；交接期间 0 次 idle 入场重播、0 次 `sx=0` 重置，重心不二次重置 |
| D. 放瓶 + 水杯淡入淡出 | `relaxPlacementFourSteps`、`relaxPlacementFootAligned`、`relaxBottleFadeIn`、`relaxBottleFadeOut`、`relaxDirtyClearOnly` | 四步 `sx=39/361/670/976` 齐全；放瓶/相邻主帧脚底中心差 0.28px；第 4 帧 overlay alpha 0.03→1、第 7 帧 1→0.03 对称；0 次全屏清屏 |
| E. 睡觉→唤醒 | `sleepWakeFramesPlayed`、`sleepWakeNoSettlePulse`、`sleepWakeReturnsToOutfit` | 唤醒帧回落到 0 后回穿搭；wake 帧缩放 1.000（无逐帧 0.985 settle 脉冲） |

回归（同一工作区）：`xiaoxi_headpat_verify` allOk；`xiaoxi_sleep_verify` ALL_OK；`xiaoxi_outfit_all_verify --relax` 20/20；`xiaoxi_outfit_no_bleed_verify` ALL_OK；`xiaoxi_wave_jitter_verify` allOk（四套脚底摆幅 0.50–0.51px）；`xiaoxi_action_layers_verify` allOk；`xiaoxi_action_flow_verify` allOk；`xiaoxi_walk_sync_verify` ALL_OK；`xiaoxi_outfit_all_verify` ALL_OK；全量 Vitest 103 文件/920 项；`vue-tsc --noEmit` 与 `vite build` 通过。

边界：仅 Edge headless 1280×720；未改后端/数据库/权限/评分；未提交/推送。

> 后续修复（2027-01-01 15:20～15:40）：专项测试发现「鼠标保持悬停时双击摸头」会在摸头后补播整轮 wave 且无淡出收尾，以及「悬停招手途中拖拽」落点后是否补播 wave 取决于 mouseleave 时序（会遮挡松手回正）。已在 `XiaoXiRigCanvas.vue` 中对被摸头/拎起打断的 auto 单次招手调用 `finishOneShot('wave')` 标记完成，落点/摸头结束后直接回待机并保留淡出与回正。本目录 B 段因此更新为 21 帧非零旋转（原 15 帧）；新增回归 `tests/e2e/xiaoxi_hover_pat_drag_verify.mjs`（16/16），证据 `docs/evidence/xiaoxi-hover-pat-drag-20270101/`。

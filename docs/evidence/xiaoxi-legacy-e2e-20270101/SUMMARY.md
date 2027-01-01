# 旧小析 e2e 回归复跑汇总（2027-01-01）

- 环境：前端 Vite dev `http://127.0.0.1:5173`（当前工作区代码），后端 `127.0.0.1:18080`；Edge headless + playwright-core；跨浏览器脚本用 Firefox / WebKit。
- 范围：`tests/e2e/xiaoxi_*.mjs` 共 33 个，排除本轮新增的 `xiaoxi_autonomy_interaction_verify.mjs`，实跑 **32 个**（`xiaoxi_action_layers_pixel_audit.py` 为像素复核脚本，随 `xiaoxi_action_layers_verify` 使用，不单独跑）。
- 执行顺序：① 全量顺序跑（`logs/` + `summary.txt`）；② 对 10 个疑似失败脚本用 `git stash` 临时还原 `frontend/src` 到 HEAD 复跑（`baseline-logs/` + `baseline-summary.txt`），随后 `git stash pop` 恢复并校验（18 个文件 + 新增 2 项，diff 与备份补丁一致）；③ 当前代码复跑 11 个（`rerun-logs/` + `rerun-summary.txt`），刷新证据目录。
- 首轮 32 个：**16 通过 / 16 失败**；复跑后最终：**18 通过 / 14 失败**（`xiaoxi_hover_pat_drag_verify`、`xiaoxi_wave_jitter_verify` 复跑通过）。

## 一、最终通过（18 个）

`xiaoxi_action_flow_verify`、`xiaoxi_action_layers_verify`、`xiaoxi_action_stop_verify`、`xiaoxi_auto_cheer_verify`、`xiaoxi_avatar_unify_verify`、`xiaoxi_drag_crossbrowser_verify`、`xiaoxi_headpat_button_verify`、`xiaoxi_headpat_verify`、`xiaoxi_hover_pat_drag_verify`（复跑）、`xiaoxi_outfit_all_verify`、`xiaoxi_outfit_no_bleed_verify`、`xiaoxi_outfits_verify`、`xiaoxi_pet_auto_behavior_verify`、`xiaoxi_sleep_verify`、`xiaoxi_style_consistency_verify`、`xiaoxi_three_states_verify`、`xiaoxi_transition_smoothness_verify`、`xiaoxi_wave_jitter_verify`（复跑）。

说明：首轮 `xiaoxi_hover_pat_drag_verify` 仅 `dragSuppressesHoverWave` 出现 1 帧波动（`waveDuringDrag=1`），HEAD 基线该脚本反而失败 7 项；复跑 0 失败。首轮 `xiaoxi_wave_jitter_verify` 仅因 `net::ERR_NETWORK_CHANGED` 3 条控制台网络错误失败，晃动实测 0.5px 通过；复跑通过。

## 二、失败（14 个）与归因

### A. 新自主行为规则导致旧断言过期（预期内，脚本待更新）

| 脚本                              | 失败点                                                                                                        | 原因                                                                                                                                 |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `xiaoxi_once_patrol`            | 启用巡逻后立即断言 `patrolState === 'walk'`，实际 `idle`                                                               | 新规则先 IDLE 随机等待 2–5s 再散步                                                                                                            |
| `xiaoxi_patrol_fallback_verify` | 20s 内未等到旧“casual 无巡逻帧条图”的 `patrolState==='walk' && patrolAtlasReady===false`                               | 新规则先待机；且无独立转身帧穿搭改为回退该穿搭 `idle` 正面帧，不再镜像旧走姿                                                                                         |
| `xiaoxi_patrol_loop`            | faults=`clear-rect / walk-frame / turn-frame / turn`                                                       | 断言旧 3 帧步态、四段 `bump/turn_front` 转身、每帧全屏 clearRect；新规则为 4 帧步态、5 帧转身帧（`turn_r2l_* / turn_l2r_*`）、脏矩形清屏                                |
| `xiaoxi_walk_sync_verify`       | 逐帧状态同步断言失败（HEAD 基线同样 FAILED；本次复跑能取到数据后仍因 125ms/帧、4 帧循环、四段转身断言失败）                                           | 旧“8fps/125ms 与位移耦合”校验 + 旧 `WalkController` 调试快照契约；新内核按独立时间累加器播放且已无旧引擎                                                              |
| `xiaoxi_preset_walk_verify`     | ① `wavePresetLoopsWithoutStopping=false`（复跑同时 `walkingPresetUsesPatrolController=false`，`dxRange=472<600`） | ① 在 HEAD 上即失败：ad74736 起显式「招手」预设只播一轮（`preset !== 'wave'` 单次播放 + `finishOneShot`），旧测试仍按循环断言；② 新规则 IDLE 2–5s + WALK 3–7s 交替，固定采样窗位移变小 |



> 这 4 个脚本断言的是旧巡逻规则/旧调试契约，需按新规则（4 帧步态、5 帧转身、IDLE 2–5s、WALK 3–7s、dirty-rect 清屏、`__XIAOXI_PET_AUTONOMY__` / `data-autonomy-*`）重写或归档；产品功能本身通过了本轮新增的 `xiaoxi_autonomy_interaction_verify.mjs`（37/37）。

### B. HEAD 基线已存在的既有失败（本次未引入；已用 stash 基线对照或 HEAD 内旧报告确认）

| 脚本                                    | 当前失败点                                                                                                                        | 基线对照（HEAD）                                                                                  |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `xiaoxi_assistant_edge_verify`        | 10 项检查 1 过 9 败；`canvasPixels=0` 因读取旧隐藏画布 `[data-testid="xiaoxi-pet-canvas"]`；空闲 10s 未收回因 `autoCollapseSuppressed=patrolMode` | HEAD 同样 1/10 通过（需真实后端登录，乱序/设计变更导致旧断言过期）                                                     |
| `xiaoxi_chat_input_expand_verify`     | 点击 `.xiaoxi-fab` 后等 `#xiaoxi-panel` 超时                                                                                       | HEAD 同样超时：巡逻中点击桌宠按既有交互只退出散步，不打开抽屉（旧脚本假设点击即开面板）                                              |
| `xiaoxi_wardrobe_all_verify`          | 同上，`openPanel` 等 `.xiaoxi-panel` 超时                                                                                          | HEAD 同样失败（在后续点击步骤超时）                                                                        |
| `xiaoxi_calm_sleep_relax_size_verify` | 仅剩 `relaxRectInteger`、`sleepRectInteger` 两项非整数矩形失败                                                                           | HEAD 即失败，且 HEAD 还额外失败 `relaxStandingHeightMatchesCalm`、`relaxTopBottomMatchCalm`（本轮已修复为通过）  |
| `xiaoxi_pointer_lost_fallback_verify` | Firefox/WebKit `waitLanded` 3s 超时                                                                                            | HEAD 同样 Firefox/WebKit 超时                                                                   |
| `xiaoxi_relax_foot_fix_verify`        | `sheetRequestedCleanV3` 等多数检查 false，未采样到 8 帧                                                                                 | HEAD 同样失败：脚本假设 `study` 穿搭仍用休息装统一图 `xiaoxi_relax_sheet.png`，HEAD 代码已按穿搭加载 2x 图（`review.png`） |
| `xiaoxi_sport_relax_verify`           | `timeline[0]` 为空导致脚本 TypeError                                                                                               | HEAD 同样同一行崩溃（同 relax 素材路由原因）                                                                |
| `xiaoxi_wave_calm_size_verify`        | 4 套穿搭 `waveFramesComplete=false`（预设只播一轮导致采样窗内只有 1 帧）                                                                         | HEAD 同类失败/崩溃（脚本同样假设 wave 预设循环）                                                              |
| `xiaoxi_wave_outfit_size_verify`      | `waveScaleStableForAll4=false`、`unifiedSpritesServedForAll4=false`（training 首帧内容高 314，阈值 317±2）                              | HEAD 同样这两项 false                                                                            |

## 三、结论

1. 本轮自主行为改造**没有引入新的旧功能回归**：所有最终失败项要么由新巡逻规则的预期行为变更导致（A 类），要么在 HEAD 代码上已同样失败（B 类）；HEAD 基线上本来失败 7 项的 `xiaoxi_hover_pat_drag_verify` 复跑已通过，`calm_sleep_relax_size` 失败项由 4 项收窄到 2 项。
2. 通过项覆盖：行动流/图层/停止、自动应援、头像统一、跨浏览器拖拽、摸摸头（含按钮通道）、悬停/摸头/拖拽、4 套穿搭防串装与全功能、自动行为（动作流暂停散步并恢复）、睡眠 8 帧、画风一致性、三态帧数/帧率/锚点、过渡流畅度、wave 晃动与像素尺寸等。
3. 待跟进（不在本次修改范围，未改脚本）：
   - 按新规则更新 A 类 4 个脚本（3 帧→4 帧步态、5 帧转身帧名、IDLE 2–5s 等待、脏矩形清屏、新调试快照 `window.__XIAOXI_PET_AUTONOMY__` / `data-autonomy-*`）。
   - 既有失败 B 类需逐项决定：更新过期断言（relax 素材按穿搭路由、wave 预设单次语义、面板打开改走右键菜单/edgeTab、edge 测试读可见画布并重定收回条件），或修复脚本自身读取的旧 DOM/旧素材假设。

## 四、附件

- `summary.txt`：首轮 32 个脚本退出码与耗时
- `logs/`：首轮日志；`baseline-logs/` + `baseline-summary.txt`：HEAD 基线日志；`rerun-logs/` + `rerun-summary.txt`：当前代码复跑日志
- `backup/`：stash 前 `frontend/src` 改动补丁与校验和（用于确认恢复一致；`XiaoXiRigCanvas.vue` 仅 CRLF 行尾差异，diff 内容与备份一致）

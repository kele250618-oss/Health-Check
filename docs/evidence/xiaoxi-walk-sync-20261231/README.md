# 小析散步「帧率-动作-位移」同步修复与实机验证（2026-12-31 17:55～18:12）

## 问题现象

用户反馈：小析桌宠（新 4 套穿搭精灵图）散步时「帧率动作对不上，不跟手不跟脚」。

修复前用 Edge headless 真实页面 hook `xiaoxi-rig-canvas.drawImage`（读 `(col,row)` 映射回帧键）8s 探针结果：

- 绘制帧只有 `walk_l_1..4` 四帧在循环，但切换节奏约 15fps（121 次切帧 / 8s）；
- 每帧停留（dwell）均值 **66.2ms**（min 15.6ms / max 84.8ms），不是素材的 125ms/帧（8fps）；
- 相邻帧切换的真实位移在 **1.68 / 8.33 / 6.68px** 之间抖动；
- 帧序出现 `l2 l3 l4 l1 l2 l1…` 式倒帧闪烁（1→2→3→2 的 3 拍往返序列被硬映射到 4 帧）。

## 根因

`frontend/src/config/xiaoxiOutfits.ts` 旧的 `resolveXiaoXiOutfitWalkColumn()` 把 `WalkController` 的 3 拍循环
（`walk_r_1→2→3→2`，100ms/拍、3 拍=300ms）按 `t=(beat+elapsed/120)/3` 重映射到 4 帧、8fps 的新精灵图：

- 每帧停留被压到 75ms（4 帧/300ms ≈ 13fps），既不是 8fps（125ms/帧），每帧位移也不是 12.5px；
- 3 拍序列 `1 2 3 2` 映射到 4 帧时出现 `4→2` 式倒帧，视觉上闪腿；
- 100px/s 的巡航速度对应素材 8fps 应为 **12.5px/帧**，旧映射与速度脱钩，表现为「不跟脚」。

## 修复

- `frontend/src/config/xiaoxiOutfits.ts`
  - 删除 `XIAO_XI_OUTFIT_WALK_BEATS` 与旧的 3 拍→4 帧重映射 `resolveXiaoXiOutfitWalkColumn()`；
  - 新增 `XIAO_XI_OUTFIT_WALK_FPS = 8`、`XIAO_XI_OUTFIT_WALK_STRIDE_PX = ASSISTANT_PET_WALK_SPEED / 8 = 12.5`；
  - 行走帧相位改由**真实位移**驱动：`col = floor(distancePx / 12.5) % 4`，`walk_r_1..4` / `walk_l_1..4` 正向循环；走 100px 正好 8 帧（24 帧素材循环 = 300px）；起步/减速段步频随地面速度自动变慢，不滑步也不原地快倒腿；
  - 缺位移数据时用 125ms/帧的时间兜底；新增 `resolveXiaoXiOutfitWalkStridePx()` / `resolveXiaoXiOutfitWalkFrameMs()` / `resolveXiaoXiOutfitWalkColumnByDistance()` / `resolveXiaoXiOutfitWalkColumnByTime()`，显示帧选项改为 `walkDistancePx / walkElapsedMs / walkFps`（位移优先于时间）。
- `frontend/src/components/XiaoXiRigCanvas.vue`
  - 行走分支传入 `patrolDistanceAccumulated`（WalkController 在 walk 态累计的真实位移，转身/停步清零）、`walkElapsedMs` 与清单 `animations.walk_r.fps`；
  - 位置/状态/朝向仍唯一来自 WalkController，渲染层不推进坐标。
- `frontend/src/config/__tests__/xiaoxiOutfits.test.ts`
  - 原「3 拍→4 帧映射」用例替换为「行走 4 帧由真实位移驱动：每 12.5px 切一帧（100px/s ÷ 8fps），均匀循环、无倒帧/闪帧」，含连续位移扫描无倒退、时间兜底 125ms/帧、非法输入钳制；拖拽/休息/睡眠用例同步改用新选项。

## 实机验证方法

新增 `tests/e2e/xiaoxi_walk_sync_verify.mjs`（Edge headless 真实页面 + Vite dev `127.0.0.1:5173`，`/api/*` 用固定夹具响应）：

1. 在页面初始化脚本里 hook `CanvasRenderingContext2D.prototype.drawImage`，仅处理可见 Canvas `.xiaoxi-rig-canvas` 上 1600×800 图集的绘制，读 `(col,row)` 按各套 `manifest.json` 反推正在播放的帧键，并同帧记录 `window.__xiaoxiPetLiving.engine.getSnapshot()` 的 `patrolState / direction / patrolX / patrolDistanceAccumulated / patrolVx`；
2. 4 套 canonical 穿搭（sport / casual→training / study→review / rest）各连续采样 5s，校验帧序、每帧停留、每帧位移；
3. sport 在 1280×720 下跑完整往返（最多 40s，取 2 次完整转身 + 700ms 尾段），校验转身四段帧序、转身期 x 固定、总时长、翻面后首帧、全程位移一致性；
4. 采样首帧（启用采样时正在播放的半截帧）不计入 dwell，避免残差误报。

## 实机结果（`result.json`，`ALL_OK=true`，`errors=[]`）

### 4 套穿搭 5s 行走采样（9 项 checks 全 true）

| 穿搭 | 巡航 dwell 均值 | dwell min–max | 每帧位移均值 | 每帧位移范围 | 帧序 | 倒帧 / 短停留 |
| --- | --- | --- | --- | --- | --- | --- |
| sport | 125ms | 116–134ms | 12.5px | 11.68–13.36px | `walk_l_2 l_3 l_4 l_1 …` | 0 / 0 |
| casual（training） | 125ms | 117–134ms | 12.5px | 11.68–13.37px | 同上 | 0 / 0 |
| study（review） | 125ms | 117–134ms | 12.5px | 11.68–13.36px | 同上 | 0 / 0 |
| rest | 125ms | 117–134ms | 12.5px | 11.67–13.38px | 同上 | 0 / 0 |

- 帧序严格 `1→2→3→4→1` 正向循环（`forwardCyclicOnly=true`、`badSequenceCount=0`、`shortDwell=0`）；
- 对比修复前：dwell 66.2ms → **125ms**，每帧位移 1.68/8.33/6.68px 抖动 → **12.5px ± 0.9px**（rAF 60Hz 量化误差范围内）。

### sport 完整往返（9 项 checks 全 true）

- 左边界转身 `BUMP_TURN_LEFT`：`bump_l_brake → bump_l_pivot → turn_front → turn_r`，182/117/117/118ms = 534ms，`xSpread=0`；
- 右边界转身 `BUMP_TURN_RIGHT`：`bump_r_brake → bump_r_pivot → turn_front → turn_l`，167/133/118/116ms = 534ms，`xSpread=0`；
- 转身后首帧：`turn_r → walk_r_1`（direction=1，x=268.49）、`turn_l → walk_l_1`（direction=-1，x=1171.04），从新方向第 1 帧起步，无半截相位；
- 全程每帧位移均值 **12.49px**（11.68–13.38px），无倒帧、无短停留、无越界异常点。

### 实机画面条（`sport-walk-8frames-sheet.png`）

取自可见 Canvas 绘制完成后的连续 8 帧真实画面（2x 画布裁切）：`l_1 x=1218 → l_2 1207 → l_3 1195 → l_4 1182 → l_1 1170 → l_2 1157 → l_3 1145 → l_4 1132`，
相邻切帧位移 11/12/13/12/13/12/13px ≈ 12.5px，4 帧一循环走两轮，方向、步态与位移一一对应。

## 证据文件

| 文件 | 说明 |
| --- | --- |
| `result.json` | 实机验收完整报告（4 套 × checks/序列/dwell/位移样本 + 往返转身/翻面首帧/状态序列 + 9+9 项检查） |
| `sport-walk-frames.json` | 连续 8 帧的 dataURL（2x 画布裁切）与帧标签 |
| `sport-frame-1..8.png` | 上述 8 帧单帧 PNG（300×344，底部标帧键与画布 x） |
| `sport-walk-8frames-sheet.png` | 8 帧 4×2 合成条图（带标题与采样条件说明） |
| `01-sport-walk-live.png` | 行走中 FAB 周边实机截图 |
| `02-sport-roundtrip-live.png` | 完整往返结束后 FAB 周边实机截图 |

## 单测与说明

- 本轮修改时：`xiaoxiOutfits.test.ts` 6 项通过；全量 `vitest run` 93 文件 / 808 项通过；`vue-tsc --noEmit` exit 0。收尾时再次单跑 `xiaoxiOutfits.test.ts`：**9 项通过**（并行会话合入三态/lifted 用例后的当前套件）。
- 验证注意：headless 2x 画布或同机并行跑重测试时，rAF 采样间隔变粗会把切帧观测逐帧量化成 67/183ms、10.0–15.0px 的假「短停留/越界」；时序断言需在 1x 且无并发重负载下执行（脚本中已注释）。
- 未改后端、数据库、权限与评分；未提交代码。

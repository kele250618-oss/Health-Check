# 小析巡逻动画一致性核验（GIF 预览 vs Canvas 实现，2026-12-31 02:30～02:48）

## 核验方式

- 真实页面 `http://127.0.0.1:5173/student/history`（Edge headless 1280×720，接口夹具，`xiaoxi.pet.patrol.v1=on`、`xiaoxi.pet.wardrobeOutfit.v1=sport`、`xiaoxi.pet.debug.v1=1`）。
- 逐 rAF 采样 20.5s / 1208 帧，覆盖完整 `minX → maxX → minX` 闭环（BUMP_TURN_LEFT → WALK_RIGHT → BUMP_TURN_RIGHT → WALK_LEFT）、一次 321ms 主线程卡顿、一次 450ms 标签页隐藏/恢复。
- 原始数据：`trace-1280.json`（`result` 摘要 + `samples` 原始逐帧记录）；帧锚点对照图：`frames-anchor-line.png`。

## 4 项对齐排查结果

| # | 诊断项 | 实测结果 | 结论 |
| --- | --- | --- | --- |
| 1 | 状态帧表与切换重置（`PetAnimationFSM.ts` / `WalkController`） | WALK_LEFT 9.32s 内渲染帧严格 `walk_l_1→walk_l_2→walk_l_3` 循环 26 轮；WALK_RIGHT 严格 `walk_r_1→2→3`；BUMP_TURN_LEFT 严格 `bump_l_brake→bump_l_pivot→turn_front→turn_r`；BUMP_TURN_RIGHT 严格 `bump_r_brake→bump_r_pivot→turn_front→turn_l`。进入 WALK 首帧 `frameIndex=0`、`walkElapsedMs=0`（修复后为结转零头 ≤16ms）；`patrolFrameGuardOk=false` 采样数 0。状态切换瞬间画布滞后 1 个 rAF 帧（4/1208 采样，最大 17.2ms），不是重复/漏帧。 | 通过 |
| 2 | 位移与转向触发（边界逻辑） | 两段转身期间 `xSpread=0.00`（x 恒为 268 / 1172）、`vx=0`、朝向保持旧值；转身结束后的首个 WALK 采样才翻面；靠近边界时 x 单调（左向递减、右向递增），无“先倒退再转身”。转身阶段耗时（相对首个 bump 帧）`0 / 167 / 300 / 400ms`，与配置 `0 / 160 / 290 / 400ms` 在 rAF 量化（16.7ms）内；总时长 533.2 / 534.2ms = 520ms 向上取整到 32 个 rAF 帧（533.3ms）。 | 通过 |
| 3 | 裁切框、基线与阴影（`PetCanvasRenderer.vue` / `renderer.ts` / manifest） | 13 张源帧内容底行均为 y=189（alpha>40），与 manifest `baselineY=189`、`frameKeys` 顺序一致；sheet 2600×200。运行时 `patrolDrawRect.top` 恒 -91、`footBaselineY` 恒 -0.28（局部坐标，等价场景脚底 y=712 恒定）、`boxBottom − snap.y = 0`、`boxX − patrolX ≤ 0.01`、非整数对齐绘制 0 次、清屏矩形=逻辑×DPR、alpha=1/composite=source-over 全部满足；13 帧 `anchorOffsetX` 逐帧生效（-2.1…4.1）。阴影为素材烘焙层，与角色同一 `drawImage`（随 anchorOffsetX 同步平移），换向不镜像预烘焙帧。 | 通过 |
| 4 | dt 钳制与帧率（时间步进） | 主线程 busy 321ms：跨缺口 `Δx=-4.88px`（≤50ms×100px/s=5px），仅推进 1 个渲染帧 `walk_l_1→walk_l_2`；隐藏 450ms：状态 idle、x 保持 1121.47 不动、画布非透明像素 0，恢复后首个 walk 采样 x=1121.32（Δ0.15px，无瞬移/连跳）；rAF 平均 58.6fps，步行帧停留均值 120.3ms（中位 116.9ms，159 次间隔）≈ 配置 120ms，3 帧循环均值 364.2ms ≈ 配置 360ms（60Hz 下 21.6→22 个 rAF 帧）。 | 通过 |

补充说明（第 3 项阴影）：素材本身把柔和脚影烘在每帧里，其中心相对锚点随步态有约 ±3px（源 200px 单位，屏显 ≈1.4px）摆动，支撑脚中心与阴影差随迈步前后脚自然变化；未再叠加第二层 Canvas 阴影，避免双阴影。

## 本轮改动

1. `frontend/src/pet/walkController.ts`：转身在本次 `dt` 内提前结束的剩余时间（≤50ms）结转给下一段散步（`simulateWalk(leftover)`），消除每次转身把 rAF 帧长零头丢掉造成的行走相位累计滞后。修复前 `walk_l_1` 在转身结束后重新从 0 计 120ms；修复后转身结束当拍即带真实已过时间（如 8ms），下一帧切换仍落在真实 520→120ms 网格上。
2. `frontend/src/components/PetCanvasRenderer.vue`：开发调试日志 `[XiaoXi][patrol]` 补充 `sequenceLength / firstFrame / lastFrame / frameElapsedMs`（诊断步骤 1 要求的帧序列长度、首尾帧名与 elapsed），仍只在 debug + DEV 下节流输出。
3. 单测：`walkController.test.ts` 新增 16ms 非整除帧长结转回归；`PetCanvasRenderer.test.ts` 调试日志断言补字段。定向 `vitest` 14 文件 / 144 项通过；全量 91 文件 / 789 项通过；`vue-tsc --noEmit` 0 错；`vite build` 成功。
4. 实机复验：`xiaoxi_patrol_loop.mjs` 1280/1440/390 三视口 `faults=[]`、`errors=[]`；`xiaoxi_patrol_fallback_verify.mjs` `ALL_OK`（含新调试字段）；本次采样 `trace-1280.json` `errors=[]`。

## 小析助手面板占用比例

`frontend/src/components/XiaoXiAssistant.vue`：面板宽度由固定 `min(388px, calc(100vw - 24px))` 改为 `clamp(360px, 28vw, 440px)`（`max-width: calc(100vw - 24px)` 保留；<768px 媒体查询仍左右 8px 铺满），高度/顶距/内部结构不变。

| 视口 | 面板宽 | 宽占视口 | 面板高 | 高占视口 | 内部内容溢出 |
| --- | --- | --- | --- | --- | --- |
| 1920×1080 | 440 | 22.9% | 916 | 84.8% | 无 |
| 1440×900 | 403 | 28.0% | 736 | 81.8% | 无 |
| 1280×720 | 360 | 28.1% | 556 | 77.2% | 无 |
| 1024×768 | 360 | 35.2% | 688 | 89.6% | 无 |
| 1440×900 深色 | 403 | 28.0% | 736 | 81.8% | 无 |

截图：`../ui-check-20261230/xiaoxi-panel-ratio/now-*.png`（修复后各视口）。

## 与 GIF 预览对照的行为提醒

- 只有“散步模式 = 开”（`xiaoxi.pet.patrol.v1=on`，右键小析/换装面板开启）才走 GIF 式的**连续往返闭环**：`WALK_* 3 帧 → BUMP_TURN_* 4 帧 → 反向 WALK_*`，触边才转身。
- 默认（未设置，`patrolPreference=null`）为“自动散步”：随机步距 120–420px、到达非边界目标后驻留 6.5s、驻留结束后 50% 温和反向（2 帧 turn_front/turn_*），不会走到边界，因此视觉节奏与 GIF 演示片段不同并非帧表/时序错误。

## 未验证 / 边界

- 仅 Edge headless 1280×720 采样（三视口回归由 `xiaoxi_patrol_loop.mjs` 覆盖）；未测 Firefox/Safari、真实高刷屏（120Hz）与缩放 125%/200%。
- 素材包内 GIF 预览文件不在仓库内，无法逐帧比对 GIF 原始延迟；以上以 `manifest.json` / `XIAOXI_PATROL_SEQUENCE` 配置为准。
- 非运动装回退（casual/study/rest）的 3 拍映射 `walk_1/walk_2/walk_1` 会在 3→1 拍处重复 walk_1（既有设计与单测约定，本轮未改）。

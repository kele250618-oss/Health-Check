# 小析桌宠行为大脑 + 帧率实测证据（2026-12-30 18:14～18:31，lead）

> 需求来源：[docs/小析_浏览器桌宠与小程序兼容_需求与优化提示词.md](../../小析_浏览器桌宠与小程序兼容_需求与优化提示词.md)、[docs/小析桌宠防重复与自然行为状态机需求.md](../../小析桌宠防重复与自然行为状态机需求.md)
> 脚本：`tests/e2e/xiaoxi_pet_behavior_fps_verify.mjs`（Edge headless，真实登录 `student_b` + 5173/18080 开发栈；关闭散步、`framePreset=auto` 以观察安静待机行为）。
> 原始结果：[result.json](result.json)（**57 项检查**：1440×900、390×844 各 27 项 + 重复触发锁存专项 3 项；0 失败、0 未捕获错误；最新一次运行 2026-12-30 18:42:17～18:43:46）。

## 一、实现摘要（仅前端 UI/行为，不改后端/评分/权限/DB）

- 新增纯 TS 行为大脑 `frontend/src/utils/petBehavior.ts`（不引用 window/document/localStorage；时钟、随机数、定时器均可注入）：
  - 16 动作元数据表（idle/walk_a·b·c/run/happy/angry/sad/surprised/doubt/greet/analyze/point_tip/hydrate/exhausted/fall_or_sleep）：基础权重、cooldownMs（25–90s）、durationMs、标签、64 帧与拟真图集姿态键；
  - `ActionSelector`：加权轮盘赌 + 单动作冷却 + 历史窗口 3（最近 3 个 One-shot 权重 0）+ 无候选返回 null 兜底 idle；
  - `PetBehaviorMachine`：安静期 8–20s → 抽 1 个不重复 One-shot → 播完回归 idle；拖拽(100)/点击互动(90)/待办提醒(80)/天气提醒(75)/睡眠(70) 高优先级打断；`pause/resume` 供后台标签页与小程序的 onHide/onShow 复用；
  - 文案映射：6 条问候、4 条待办模板（`{count}`）、5 类天气 × 3 条（雨/雪冷/高温/雾霾/默认）、睡眠 `zzZ...`、4 条关怀语；只输出 `{ action, frame, pose, direction, bubble, durationMs, source, priority }`。
- 接入：
  - `useXiaoXiPet.ts`：安静待机时才运行行为机（走路/思考/睡眠/悬停/点击/弹层/活动模式/预设/后台标签页自动暂停并保留剩余时长）；`rawFrame` 消费行为帧；拖拽、点击/悬停、休息模式（睡眠）与天气/待办提醒接入高优先级打断；卸载清理状态机与监听；DEV 暴露 `window.__XIAOXI_PET_BEHAVIOR__` 验收钩子（仅开发环境）。
  - `PetCanvasRenderer.vue`：空闲态优先渲染 `pet.behaviorPose`；**修复“反复触发同一动作”根因**——一次性环境动作（greet_chat / emotions_happy / emotions_negative / exhausted_hydrate）播完回归 idle 后锁存，触发条件不变时不再重复进入（此前持续悬停/休闲/开心期间每 1.2–1.4s 重播一次）；后台标签页 `document.hidden` 时跳过推进与绘制，`visibilitychange` 重置时钟防跳帧。
  - `useAssistantCompanion.ts` + `XiaoXiAssistant.vue`：定时天气/待办提醒在互动卡片弹出前触发 `onReminder` → `pet.interruptReminder(...)`，由行为机接管帧与气泡；`XiaoXiPetLiving.vue` 调试轮询在后台暂停。
  - `XiaoXiPetOverlay.vue`：`.xiaoxi-fab` 暴露 `data-behavior-state` / `data-behavior-action` 供验收。
- 渲染优化核对：`@keyframes` 审计显示所有 `xiaoxi-*` 关键帧仅使用 `transform` / `opacity` / `translate`（E2E 扫描 15 个关键帧，0 个非合成属性）；菜单按钮保留颜色 transition（非桌宠位移动画、不触发 reflow）。

## 二、单元/集成测试

| 测试 | 结果 |
| --- | --- |
| `src/utils/__tests__/petBehavior.test.ts`（新增） | **26 项通过**：16 动作元数据与帧/姿态存在性；连续 20 次随机动作零相邻重复且最近 3 项不重复；history 权重 0；冷却生效/到期恢复；候选为空返回 null 兜底 idle；安静期 8–20s 上下界；自动循环 240s 多次动作无相邻重复；兜底 `onIdle`；拖拽/点击/睡眠/待办/天气打断优先级、文案映射、不连播；pause/resume 安静期与动作期；停止/重启；源码无宿主对象与 import 扫描 |
| `src/composables/__tests__/useXiaoXiPet.test.ts`（+3 → 15） | **15 项通过**：安静期 8s 后自动抽 happy（frame `pom_cheer` / pose `happy_wave`）、播完回归 idle；天气提醒打断自动动作并播报映射气泡；休息模式中待办提醒唤醒并接管（先 520ms 苏醒过渡再 `chart_pitch`）；visibilitychange 后台暂停、30s 不抽动作、回前台按剩余安静期续跑 |
| 前端全量 `npm test -- --run` | **84 文件 / 707 项通过**（18:30，含并行会话新增用例） |
| `npm run typecheck` | 退出码 **0** |
| `npm run build` | 退出码 **0**（`✓ built in 13.64s`） |

## 三、真实浏览器验收（`tests/e2e/xiaoxi_pet_behavior_fps_verify.mjs`，**57/57** 通过，0 errors）

两个视口各 27 项检查 + 重复触发锁存专项 3 项；均使用 Canvas 主视觉（`living=true`，`canvasPixels>0`）、关闭散步、桌宠待机。

| 指标 | 1440×900 | 390×844 |
| --- | --- | --- |
| 待机连续动画 FPS（rAF，2.4s） | **59.9 fps**（144 帧 / 2414ms；p50 16.7ms，p95 16.8ms，max 16.9ms，长帧 0，掉帧 0%） | **59.9 fps**（144 帧 / 2406ms；p50 16.7ms，p95 16.8ms，max 16.8ms，长帧 0，0%） |
| 动作播放期 FPS（rAF，0.9s） | **59.9 fps**（54 帧 / 913ms；p95 16.8ms，max 16.8ms） | **59.9 fps**（54 帧 / 905ms；p95 16.8ms，max 16.9ms） |
| 连续 6 次自动动作（forceAuto） | greet→greet_talk、doubt→think_q、exhausted→pant_bend、point_tip→chart_pitch、analyze→lens_scan、happy→pom_cheer；相邻重复 **0** | greet→greet_talk、hydrate→drink_bottle、happy→pom_cheer、analyze→lens_scan、surprised→shock_jump、angry→pout_tap；相邻重复 **0** |
| 历史/冷却 | history = `[point_tip, analyze, happy]`（≤3、无重复）；6 个动作均进入冷却表 | history = `[analyze, surprised, angry]`；6 个动作均进入冷却表 |
| 安静期实测 | 动作结束后等待 **7626ms** 仍 quiet、无新动作（≥8s 设计下界） | 等待 **7609ms** 仍 quiet、无新动作 |
| 天气提醒打断 | 动作 `point_tip` / 帧 `chart_pitch` / 姿态 `report_board`；气泡“外面在下雨，出门记得带伞，训练可以改到室内～”；`interrupted` | 同上；气泡“下雨啦，小析提醒你带好雨具、注意保暖～” |
| 待办提醒（3 项） | 同帧/姿态；气泡“记得看看今天的待办，小析陪你一起完成～”；history 含 `point_tip` | 气泡“离今日目标还差一点，3 项待办等你完成～”；history 含 `point_tip` |
| 后台标签页 | `visibilitychange(hidden=true)` → 行为机 `paused`、属性 `data-behavior-state=paused`、`forceAuto()` 返回 null；回前台恢复 `quiet` | 同上 |
| 关键帧审计 | 15 个 `xiaoxi-*` keyframes，非 transform/opacity/translate 属性 **0** | 同左 |
| 页面/控制台错误 | 0 | 0 |

### 重复动作根因修复专项（独立 debug 上下文，采样真实 Canvas FSM 状态）

`window.__xiaoxiPetLiving.engine.getSnapshot()` 每 180ms 采样（`repeatLatch` 字段）：

| 场景 | 采样 | 结果（修复后） | 修复前行为 |
| --- | --- | --- | --- |
| 持续悬停 5.2s | 28 次 | `greet_chat` 仅进入 **1 次**：poses `happy_wave → star_eyes… → idle/ok_sparkle` | `greet_chat` 非循环、1.4s 播完即回归 idle，但 `ambient()` 因仍悬停再次请求 → 每 ~1.4s 重播 |
| 运动休闲模式 5.4s | 28 次 | `exhausted_hydrate` 仅进入 **1 次**：poses `hydrate → yawn_stretch… → idle/ok_sparkle` | 同上，`exhausted_hydrate` 每 ~1.4s 循环重播 |

修复：`PetCanvasRenderer.advance()` 新增 `ambientLatch`——一次性环境动作（greet_chat / emotions_happy / emotions_negative / exhausted_hydrate）自然播完回归 idle 后锁存；只有触发条件变化、重置、拖拽、进入睡眠链时才解锁。

### 截图（帧图切换与打断现场）

- `1440x900-01-idle.png`：待机（Canvas 主视觉 + 地面阴影）
- `1440x900-02-auto-greet.png`、`1440x900-03-auto-doubt.png`：自动动作帧切换（`greet` / `think_q`）
- `1440x900-04-weather-reminder.png`、`1440x900-05-todo-reminder.png`：天气/待办提醒打断现场（动作帧 + 头顶气泡）
- `390x844-01-idle.png`、`390x844-02-auto-greet.png`、`390x844-03-auto-hydrate.png`、`390x844-04-weather-reminder.png`、`390x844-05-todo-reminder.png`：390 窄屏同套场景

## 四、验收脚本备注（非产品行为）

- 桌面端无操作 10 秒会收成右侧箭头（既有策略），箭头态下桌宠行为机会暂停；脚本用「聚焦→失焦命中层」（`wakePet`）复位归边计时且不触发悬停气泡/交互打断，保证动作与 FPS 采样在桌宠可见态进行。
- 问候卡片会自动弹出并暂停行为机；脚本先点关闭按钮，再以 Esc 兜底（窄屏/淡入期间点击可能失效），随后才采样。
- 采样过程中并行会话仍在编辑桌宠素材/组件（v6 穿搭），若页面被热更新重载会重新弹问候卡片；`wakePet` 已含 Esc 兜底与状态重试。

## 五、边界

- 仅 Edge headless（Chromium，软件合成）：59.9fps 为 rAF 帧间隔实测，不代表低端机/真机/120Hz 屏；未测真实 GPU 占用、内存与长时间（>1h）稳定性。
- 未做 Firefox/Safari、真机触屏拖拽/长按、深色主题、真实读屏/200% 缩放。
- 模型不能直接“看”截图；帧切换与气泡以 DOM 属性、Canvas 像素采样、rAF 数值与截图为证，建议人工目视上述 PNG。
- 行为机纯模块未直接接入微信小程序工程（本仓库无小程序端），仅保证无 window/document/localStorage 依赖、定时器/随机/时钟可注入，供后续复用。
- 仅改前端桌宠行为/渲染与测试/文档；未改后端 API、评分、权限、数据库；未提交/推送（共享工作区仍有并行改动）。

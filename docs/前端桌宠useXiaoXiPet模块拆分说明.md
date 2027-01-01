# 前端桌宠 `useXiaoXiPet.ts` 模块拆分说明（2026-12-30）

> 目标：在不改变对外暴露 `XiaoXiPetApi`、全部现有测试行为与运行行为的前提下，将约 108 KB / 2,869 行的 `frontend/src/composables/useXiaoXiPet.ts` 按职责拆分为 `frontend/src/composables/pet/` 下的子模块；`useXiaoXiPet.ts` 保留为唯一聚合导出入口。
> 本轮未改后端、未改 AI 抽屉布局、未提交/推送。原文件备份：`_work/useXiaoXiPet.before-split.ts`（仅用于对照/回滚）。

## 1. 拆分前评估与约束

- `useXiaoXiPet.ts` 是单一闭包总控：约 2,869 行 / 109,966 B，内部共享约 50 个 ref/状态、多个 `watch`、`useMascotPet` 基础状态机、64 帧动作机、穿搭、行为大脑、气泡、拖拽重力、菜单、闹钟、位置/巡逻/归边/停靠/显隐等；所有能力高度依赖共享闭包状态。
- 拆分策略：**保持主文件为状态组合根（composition root）+ 聚合导出入口**；按职责把可封闭的状态/算法/交互迁入 `pet/*`，模块通过显式 `context`（refs + 回调）协作，模块之间不互相 import（仅依赖 `persistence` / `types` 或外部 utils），彻底避免循环依赖。
- 关键约束：
  1. `XiaoXiPetApi`、`XiaoXiPetOptions`、`XiaoXiTransitionOptions`、导出类型与返回对象字段保持**完全不变**（`XiaoXiPet.test.ts` / `useXiaoXiPet.test.ts` / `XiaoXiAssistant.test.ts` 等 746 项测试原样通过）。
  2. 保持运行行为：存储 key/默认值、文案轮换与冷却、气泡定位算法、拖拽阈值/重力曲线/回弹、侧边箭头落点、停靠/隐藏/恢复、`visibilitychange`、行为机打断/暂停/提醒、**watcher 注册顺序**均与拆分前一致。
  3. 不引入新依赖、不改后端/评分/权限/抽屉布局。

## 2. 拆分结果

| 文件 | 行数 | 大小 | 职责 |
| --- | ---: | ---: | --- |
| `frontend/src/composables/useXiaoXiPet.ts` | 1,620 | 61,428 B | 聚合入口 + 状态组合根：视口/缩放/位置基础 refs、`useMascotPet`、穿搭状态、64 帧动作机与循环、动作触发器、菜单、alwaysOnTop、生命周期与返回 API |
| `frontend/src/composables/pet/placement.ts` | 631 | 24,178 B | 位置与巡逻停靠钳制（patrol / clamp / edgeTab / scale / dock / hide） |
| `frontend/src/composables/pet/pointer.ts` | 692 | 25,228 B | 拖拽与指针交互（drag / hover / click / 双击 / 落栏重力回弹 / 戳一戳） |
| `frontend/src/composables/pet/bubbles.ts` | 169 | 6,842 B | 气泡队列、自动收起、冷却表、定位（`say` / hover / pat / click 文案选择） |
| `frontend/src/composables/pet/behaviorBridge.ts` | 217 | 8,885 B | 行为大脑桥接（`PetBehaviorMachine` + `visibilitychange` + 提醒打断 + 面板问候） |
| `frontend/src/composables/pet/reminders.ts` | 234 | 8,413 B | 提醒队列 / 闹钟（倒计时、到点气泡、系统通知、持久化读写调用） |
| `frontend/src/composables/pet/persistence.ts` | 63 | 3,200 B | 持久化边界（localStorage 读写函数收口、初始站位解析、last-x 防抖常量） |
| `frontend/src/composables/pet/types.ts` | 7 | 553 B | 轻量共享类型（`PetBubbleKind`、`PetInteractionInterrupt`） |

**体量变化**：主文件 109,966 B / 2,869 行 → **61428 B / 1620 行（−44.1% 字节 / −43.4% 行）**；总代码量 109,966 B → 61428 + 77,949（子模块）= 139,274 B（新增模块边界/类型/注释约 +29 KB，属拆分成本，运行 bundle 不变）。

## 3. 函数/状态归属表

### 3.1 `pet/persistence.ts`（持久化读写 / localStorage keys）
- 收口并转出既有读写函数（同函数、同 key、同默认值，无新增/改名 key）：
  - 位置 / last-x：`loadAssistantPosition` / `saveAssistantPosition` / `loadAssistantPetLastX` / `saveAssistantPetLastX`
  - 缩放 / 闹钟 / 最上层：`loadAssistantPetScale` / `saveAssistantPetScale` / `loadAssistantPetAlarm` / `saveAssistantPetAlarm` / `loadAssistantAlwaysOnTop` / `saveAssistantAlwaysOnTop`
  - 活动模式：`loadXiaoXiPetActivityMode` / `saveXiaoXiPetActivityMode`
  - 穿搭 / 手动标记：`loadXiaoXiWardrobeOutfit` / `saveXiaoXiWardrobeOutfit` / `loadXiaoXiWardrobeManual` / `saveXiaoXiWardrobeManual`
  - 帧预设：`loadXiaoXiFramePreset` / `saveXiaoXiFramePreset`
- `LAST_X_SAVE_DEBOUNCE_MS`（350ms）
- `resolveInitialPetPosition(viewport, size)`：原初始化「已保存完整位置 → last-x + 右下安全角 → 右下安全角 → 钳制」逻辑。
- 说明：巡逻/隐藏偏好仍由 `useMascotPet` 自身持久化，未重复读写；`localStorage` key 常量仍由 `utils/assistant*` / `config/*` 定义。

### 3.2 `pet/placement.ts`（位置与巡逻停靠钳制）
- 巡逻节奏：`clearPatrolCycleTimers`、`schedulePatrolWalk`、`patrolCycleEligible`、`watch([patrolCycleEligible, interactionPaused])`；`patrolIdle` ref 由主文件持有并注入（`paused` 需要）。
- 派生位置/样式：`patrolStyleActive`、`visualPosition`、`visualSize`、`fabDocked`、`fabStyle`、`fabClassNames`、`setLastEdgeY`、`petTrackLeft`、`activeBounds`。
- 初始化：巡逻锚点按已保存站位（横坐标 + 任意高度）进入水平巡逻轨道；隐藏态恢复为右侧边缘标签（`isAssistantPatrolEnabled` 分支与落点，巡逻悬浮时与角色脚底对齐）。
- 钳制/操作：`restoreHomeStaging`、`clampPositionToViewport`、`setScale`、`togglePatrolMode`、`collapseToEdge`、`returnFromEdge`、`dockToCorner`、`hidePet`、`restorePet`。
- 视口/观察：`handleWindowResize`、`observeMainBounds`、`watch(base.patrolMode)`、`watch(base.hidden)`、last-x 防抖 watch、`window resize` 监听、`dispose`（清巡逻/last-x 定时器、保存 last-x、断开 ResizeObserver、移除 resize）。
- 与 pointer 的协作：通过 `getPointer()` 前向调用 `cancelSettle` / `disarmDoubleClick` / `clearHoldTimer` / `cancelActiveDrag` / `leaveHoverState`（运行期调用，初始化阶段不依赖 pointer）。

### 3.3 `pet/pointer.ts`（拖拽与指针交互）
- 自由落点与微回弹：`landing`、`clearLandingTimer`、`triggerLandingBounce`、`cancelSettle`、`settleLiftedInPlace`（松手/取消后停留在当前落点，任意高度自由悬浮；巡逻模式以落点为新高度继续水平散步，并同步本站位记忆；不再强制坠回底部停靠栏）。
- 拖拽：`dragState`、`clearDragClickGuard`、`cleanupDragListeners`、`clearHoldTimer`、`cancelActiveDrag`、`onPointerDown`、`onPointerMove`、`onPointerUp`、`onTouchEnd`（侧边箭头拖出/上下拖/轻触打开）。
- 双击摸摸头：`ClickWindow`、`currentHitRect`、`insideClickWindow`、`disarmDoubleClick`、`triggerPatFromDoubleClick`、`onSecondPointer`、`onSecondClick`、`armDoubleClick`。
- 点击/悬停/聚焦：`onClick`、`onHoverStart`、`onHoverEnd`、`onFocus`、`onBlur`、`leaveHoverState`、悬停暂停计时（150ms debounce）、`clickHappy`（ref 仍由主文件持有，保持原「未触发」行为）。
- 动作触发：`pat`、`greetOnClick`、`registerPoke`、`triggerDizzySpin`。
- `dispose`：取消 settle/landing/拖拽/双击/悬停计时与监听。

### 3.4 `pet/bubbles.ts`（气泡与提示队列）
- 状态：`bubbleVisible` / `bubbleText` / `bubbleKind` / `bubbleStyle`。
- 队列：`say`（edge 态抑制）、`clearBubbleTimer`、`dismissBubble`、`sayWithCooldown`（key 冷却表）。
- 文案轮换/冷却：`nextHoverLine(canShow)` + `resetHoverCooldown`（hover 7s 冷却/2.4s 展示，归边归零）、`nextPatMessage`（wave_happy/heart_hands 交替 + 摸摸头冷却）、`nextClickGreeting`（单击 3s 冷却 + 文案轮换）。
- `bubbleStyle`：与原算法一致（左右/上下候选、视口 8px 安全边、232/150 宽约束）。

### 3.5 `pet/behaviorBridge.ts`（行为大脑桥接 + visibilitychange）
- 状态：`behaviorDirective` / `behaviorState` / `behaviorAction` / `behaviorPose`。
- 行为机：`createPetBehaviorMachine`（`now: ctx.now`、onStateChange/onQuietScheduled/onAction/onIdle）。
- `behaviorEligible`（安静待机/可见/无浮层/无活动模式/无外部帧/预设 auto/idle）与 `watch`（停止→start、暂停→resume、其他→pause）。
- `behaviorForceAuto`、`behaviorSnapshot`、`interruptReminder`（天气/待办提醒，休息中先唤醒恢复）。
- `onPageVisibilityChange` + `document.visibilitychange` 监听（维护主文件 `pageHidden` ref，`dispose` 移除）。
- 面板打开问候 watch（`panelOpen`/`drawerOpen` 由闭→开时 `wakeFromRestMode` + `greet_talk`）。
- `behaviorMachine` 轻量门面：保留 `interrupt({kind})` / `resolveInterrupt(kind)` / `stateValue` / `forceAuto`，让位移/指针/活动模式/归边等现有调用不变。
- 关键顺序：提供 `attach()`，由主文件在帧/睡眠 watch 注册**之后**调用，保持与拆分前相同的 watcher 顺序（否则「休息中待办提醒唤醒」会被误判 ineligible 而进入 paused；已由 `useXiaoXiPet.test.ts` 行为大脑用例锁定）。

### 3.6 `pet/reminders.ts`（提醒队列 / 闹钟）
- 状态：`alarm`、`alarmNow`、`alarmText`、`notificationState`；`alarmDialogOpen` 由主文件持有并注入（paused/行为机/placement 共用）。
- 定时器：`alarmTimer` / `alarmTickTimer`、`scheduleAlarmTimer`、`fireAlarm`、`ensureAlarmTick`、`clearAlarmTimer`、`clearAlarmTick`。
- 行为：`openAlarmDialog`、`closeAlarmDialog`、`setAlarmInMinutes`、`setAlarmAtTime`、`clearAlarm`、`requestNotificationPermission`、`pushSystemNotification`、`formatAlarmCountdown`（内部）、`init`、`dispose`。
- 到点：`say('alarm', ...)`、系统 Notification、`xiaoxi:alarm` 事件、`onAlarmFire` 回调，均与原实现一致。

### 3.7 `pet/types.ts`
- `PetBubbleKind`（主文件以 `XiaoXiPetBubbleKind` 别名继续导出）、`PetInteractionInterrupt`。

### 3.8 保留在 `useXiaoXiPet.ts` 的部分
- 共享状态 refs 与 `useMascotPet` 基础状态机、视口/缩放基础计算、`paused`/`interactionPaused`。
- 穿搭（4 套）选择/预加载/建议（`setWardrobeOutfit` / `suggestWardrobeOutfit`）、`wakeFromRestMode`。
- 64 帧动作机：`framePreset`、`activeCue`/cue 队列、`playCues`/`playCue`/`transitionTo`/`playBridgeChain`、`chatSubmit*`、循环定时器、`rawFrame`/`frame`/`frameMeta`/`wardrobeAction`/`wardrobeFrame`、睡眠/苏醒过渡与 zzZ 提醒循环。
- 业务动作触发：`setActivityMode` / `setFramePreset` / `triggerGreet` / `triggerAiThinking` / `triggerChatSubmit` / `triggerChatResponse` / `triggerHappy` / `triggerPointTip` / `triggerAlert` / `triggerExhausted` / `triggerHydrate` / `triggerCheckInDone` / `triggerReportReady` / `triggerLowScore` / `triggerHeavyLoad` 等。
- 右键菜单（open/close/outside/Esc/scroll/clamp）、`alwaysOnTop`、`focusPet`、元素 setter、生命周期与 API 组装。
- 这些属于后续可选拆分（`frames.ts` / `wardrobe.ts` / `actions.ts` / `menu.ts`）；本轮按用户给出的 5 个职责域完成拆分并优先保证行为等价与回归全绿。

## 4. 依赖方向与无环确认

```
useXiaoXiPet.ts（聚合入口 / 组合根）
 ├─→ pet/placement.ts ──→ pet/persistence.ts ──→ @/utils/assistant*, @/config/*
 │                     └→ pet/types.ts
 ├─→ pet/pointer.ts ────→ pet/types.ts
 ├─→ pet/bubbles.ts ────→ pet/types.ts
 ├─→ pet/behaviorBridge.ts ─→ pet/types.ts
 ├─→ pet/reminders.ts ──→ pet/persistence.ts, pet/types.ts
 ├─→ pet/persistence.ts
 └─→ pet/types.ts
```

- 所有 `pet/*` 子模块**只被 `useXiaoXiPet.ts` 引用**（`placement/reminders` 额外引用 `persistence`；各模块引用 `types`）；`persistence.ts`、`types.ts` 不引用任何 `pet/*`。
- **无模块相互 import**：placement ↔ pointer 的交互通过主文件注入的 `getPointer()` 前向回调完成（仅运行期调用，初始化阶段不触发），不形成静态循环。
- **运行期无循环初始化**：`placement` 的回调（`say`/`dismissBubble`/`resetHoverCooldown`/`resolveBehaviorClick`/`closeMenu`/`closeAlarmDialog`/`clampMenuPosition`）均以闭包延迟到调用时解析；初始站位/巡逻/隐藏恢复与 last-x watch 均不触发这些回调。
- `behavior.attach()` 在帧/睡眠 watch 之后调用，显式保持 watcher 注册顺序。

## 5. API 与行为保持

- `XiaoXiPetApi`、`XiaoXiPetOptions`、`XiaoXiTransitionOptions`、导出类型：**零改动**；`useXiaoXiPet()` 返回对象字段与语义不变（`landing`、`pat`、`registerPoke`、`triggerDizzySpin`、`onPointerDown/onTouchEnd/onClick/onHoverStart/onHoverEnd/onFocus/onBlur`、`setScale/togglePatrolMode/collapseToEdge/returnFromEdge/dockToCorner/hidePet/restorePet`、`setAlarm*/openAlarmDialog/closeAlarmDialog/...` 等均保留）。
- 未改 `useMascotPet`、`XiaoXiAssistant`、`XiaoXiPetOverlay`、`petBehavior`、`assistant*`/`config/*` 与任何测试断言。
- 仅新增 `pet/*` 文件并重写 `useXiaoXiPet.ts` 内部组织；无运行时依赖/打包内容变化（`pet/*` 均被主入口引用，bundle 逻辑等价）。

## 6. 实跑结果

| 验证 | 结果 |
| --- | --- |
| 全量测试（`pnpm run test`，等价 `npm test`；本环境无 npm CLI） | **88 文件 / 746 项通过**（首跑 28.90s / 复跑 66.47s，并行负载波动） |
| `useXiaoXiPet.test.ts` + `XiaoXiAssistant.test.ts`（行为/交互核心） | **82 项通过**（16 + 66） |
| 类型检查（`pnpm run typecheck` / `vue-tsc --noEmit`） | exit 0 |
| 构建（`pnpm run build`：`vue-tsc --noEmit && vite build`） | exit 0（首跑 15.39s / 复跑 14.40s） |
| 边缘侧边栏 E2E（`xiaoxi_assistant_edge_verify.mjs`） | **34 / 34 通过**，0 错误 |
| 拟真动画 E2E（`xiaoxi_pet_living_verify.mjs`） | 60 / 62 通过：睡眠/拖拽跌落/排队再抓/打断/持久化/离线/1920/reduced 等全部通过；2 项「图集加载失败回退」失败来自并行会话对 `PetCanvasRenderer.vue` 的未提交改动（`startRenderLoop` 要求 `renderer.hasAtlas`，图集失败时不启动循环 → 无程序化回退、状态机不推进），**不在本次拆分改动的文件中**，拆分前该场景即可能受该并行改动影响。 |

> 备注：本运行环境无 `npm` 可执行文件，使用随运行时分发的 `pnpm` 执行同一 `package.json` 脚本（`test`/`typecheck`/`build`）。后续如需继续瘦身，可将残留的 64 帧动作机/穿搭/业务触发/菜单拆为 `frames.ts`/`wardrobe.ts`/`actions.ts`/`menu.ts`；另建议单独修复并行会话的图集失败回退回归。

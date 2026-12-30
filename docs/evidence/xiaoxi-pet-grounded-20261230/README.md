# 小析全身落地桌宠 · 验收证据（2026-12-30）

> 修复“半身贴纸悬浮 / 徽标与睡帽硬贴 / 无脚底阴影与行走”问题，把小析升级为**全身落地、可交互的 Web 桌面宠物**。
> 采集：2026-12-30 16:23～16:25（Asia/Shanghai）；环境：Edge headless（Chromium）+ 真实登录 `student_a` + 本地前端 5173 / 后端 18080。
> 本轮仅改前端渲染/交互与测试，**未改后端接口、评分规则、权限与 AI 抽屉布局**；未提交/推送。

## 1. 结果总览

| 验证项 | 实际结果 |
| --- | --- |
| 真实浏览器验收 | `node tests/e2e/xiaoxi_pet_grounded_verify.mjs`：**76 / 76 检查通过，0 失败、0 脚本错误**（1280×720、1920×1080、500×800 边界翻面、1440×900 reduced-motion、帧失败回退） |
| 前端全量单测 | `cd frontend && node node_modules/vitest/vitest.mjs run --maxWorkers=2`：**73 文件 / 606 项通过**，exit 0 |
| 类型检查 / 构建 | `vue-tsc --noEmit` exit 0；`vite build --outDir ../.runtime/xiaoxi-pet-build --emptyOutDir` exit 0（13.31s） |
| 证据文件 | `result.json`（76 项明细与实测值）、20 张实机截图、2 张总览拼图、本 README |

## 2. 问题修复对照

| 原问题 | 修复与实测 |
| --- | --- |
| 半身/头部图片横向悬浮，没有脚、行走帧、地面阴影 | 桌宠改为 **64 张独立全身 PNG 逐帧 `<img>`**（`frames-64/r0c0..r7c7.png`，320×320，脚底基线统一 y≈300），`object-fit: contain` + `object-position: 50% 100%`（bottom）；FAB 容器 `align-items: flex-end`，底边严格锚定地面基线：巡逻停靠带 `bottom = 视口高 - 8`，安全角 `bottom = 视口高 - 12`。实测 1280×720：`img 320×320 → contain`、FAB `(1172, 616, 96×96)`、`bottom = 712 = 720 - 8`；1920×1080：`(1812, 976)`、`bottom = 1072 = 1080 - 8`。 |
| 没有地面阴影 / 不随动作变化 | `.xiaoxi-pet__shadow` 柔和椭圆渐变阴影位于脚底（`bottom: 2.2%`、`width 50%`、`height 8.5%`、径向渐变 + blur）；新增步态脉动 `xiaoxi-shadow-step`（walk 0.42s / run 0.28s）与呼吸脉动 `xiaoxi-shadow-breathe`（idle/睡眠 3.8s），随帧元数据缩放/变淡。实测：行走 `animationName=xiaoxi-shadow-step-*`（0.42s）；休息睡眠 `xiaoxi-shadow-breathe-sleep-*`（4.8s）；`prefers-reduced-motion` 下 `animationName=none`。 |
| 紫色睡帽 + 圆形“休”徽标硬贴在角色上 | 移除 `XiaoXiMascot` 中全部徽标/配饰 SVG 叠层（`.xiaoxi-mascot__badge`、`__pet-badge`、`__accessory`、`__prop--nightcap/moon/headband/glasses/...`）；桌宠、问候、对话头像均不再叠加任何“休/运/复”圆徽标或帽子。状态改用专属全身帧表达：`sleep_pillow/sleep_blanket/nod_doze`（含被子/枕头三阶段）、`pom_cheer/wave_happy/heart_hands`、`think_q/lens_scan/memo_chat` 等。实测页面 `badge/accessory/prop` 计数 **0**；休息套装 + 配饰开启 + 问候展示时仍为 **0**。 |
| 缺少 `idle / walk1 / walk2 / sleep / happy / thinking` 状态帧 | 内部 64 帧语义键收敛为六类状态：`idle→idle`；`walk1/walk2→walk_1..walk_4`（交替循环）；`sleep→sleep_pillow / sleep_blanket / nod_doze`；`happy→pom_cheer / wave_happy / heart_hands`；`thinking→think_q / lens_scan / memo_chat`；加载失败先回退默认 `idle`（`r0c0`），`idle` 也失败则显示文字“小析”。实测行走帧集合 `['walk_1','walk_2','walk_3','walk_4']`。 |

## 3. 交互与状态机实测

### 3.1 行走 / 翻面 / 自动停步 / 暂停

- **translate3d 定位**：FAB `style.transform = translate3d(x, y, 0) scale(s)`（`left/top: 0`、`transform-origin: top left`、`will-change: transform`）；不再用 `left/top` 逐帧位移。实测行走 `x` 从 1125 → 1114 → 1104 … 单调递减；`data-pet-x/y` 同步暴露坐标供测试/无障碍读取。
- **边界翻面**：`.xiaoxi-pet__facing` 在 `direction=left` 时加 `is-flipped` 并应用 `scaleX(-1)`；500×800 实测：朝左行走时 `facing` 含 `is-flipped`、computed `matrix(-1, …)`；拖到左边界松手落地后自动翻面朝右，`is-flipped` 移除且 `x` 从 60.1 → 106.0 继续增大行走。
- **短巡逻 + 自然停步**：`PATROL_WALK_MS=4200` 后进入 `patrolIdle`（`data-patrol-idle=true`，状态/帧回到 `idle`，坐标保持），`PATROL_IDLE_MS=2100` 后恢复行走；实测 1280 采样到 `idle` 稳定 13 个采样点（≈2s）且随后恢复 `walk`。
- **自动暂停**：悬停/聚焦（离开延迟 150ms 恢复）、拖拽/落地动画、右键菜单打开、AI 抽屉打开、闹钟弹层、活动态（休息/休闲）、侧边箭头、苏醒过渡均暂停；实测悬停与菜单打开期间 `x` 位移 ≤0.8px。
- **拖拽落地**：拖拽中坐标严格钳制在视口内（`dragging/fall_air` 帧）；松手后重力回落到地面基线（`bottom=712`；1.25× 时 `(294.7, 592, 120×120)`，`bottom=712`），落点/横坐标持久化；再次拖到右下角越界也会回到 `bottom=1072`、`right≤1908`。
- **缩放**：`0.75× / 1.0× / 1.25×` 三档；1.25× → 120×120，底边仍锚定 712/1072；刷新后保持（`xiaoxi.pet.scale.v1`）。1.5× 仅保留历史存储兼容，不在菜单出现。

### 3.2 反馈气泡（替代静态徽标）

| 触发 | 气泡 | 自动收起 / 冷却 | 实测 |
| --- | --- | --- | --- |
| 悬停/聚焦 | 短句（如“嗨，我是小析～今天也要记得补水哦。”），`kind=hover` | 2.4s / 7s | 气泡 (660.7, 638, 232×55.2) 在视口内；移开后自动消失；`frame=wave_happy` |
| 单击 | 短问候（“嗨，我是小析～今天也要一起加油！”等轮换），`kind=chat`；**同时打开 AI 抽屉**（菜单“打开对话”也可打开） | 2.2s / 3s | 气泡 (828, 626, 232×36.6) 在抽屉打开时仍可见、不裁切；抽屉打开 / 桌宠隐藏；2.3s 后消失 |
| 双击摸摸头 | 摸摸头短句 + 腮红 + happy/挥手帧；第二击收回刚打开抽屉 | 2.6s / 4s | `state=react`、`frame=wave_happy`、`kind=pat`；气泡 (828, 626, 232×55.2)；4s 冷却内不重复弹文案 |
| 休息模式 | `zzZ… 小析先眯一会儿，你也记得好好休息～`，`kind=info`；睡眠期间每 9s 续一次，单次 3s 自动收起 | 3s 自动收起 | `frame=sleep_pillow`，气泡含 `zzZ`、`眯一会儿`；3s 后消失；再次点“休息模式”唤醒并恢复非睡眠帧 |

> 说明：点击桌宠仍保留“打开对话”主路径（并在抽屉打开时于右下保留 2.2s 短问候气泡）；右键菜单首项“打开对话”是独立入口。若希望“单击只问候不开抽屉”，可改为仅由菜单/键盘打开——当前实现以不破坏已有抽屉快捷入口为准。

### 3.3 右键菜单（必需项齐全，另保留原有高级项）

实测 11 项（`data-action`）：

| 必需项（本轮要求） | 其它保留项（原需求，置于其后/不影响必需项） |
| --- | --- |
| **打开对话**（main）→ 打开 AI 抽屉 | 闹钟设定（alarm） |
| **散步模式**（patrol，✓ 开/关，持久化） | 运动休闲（leisure） |
| **休息模式**（rest，✓，睡眠 + zzZ，持久化） | 最上层显示（top，✓，z-index 2100 + 宿主 hook） |
| **重设大小**（size）→ 0.75× / 1.0× / 1.25× 子菜单 | 穿搭与帧预设（preset → 套装/帧预设子菜单） |
| **隐藏**（hide）→ 恢复入口 + `hidden=1` 持久化 | 互动与换装（companion）、停靠到角落（dock） |

- 实测标签：`['打开对话','闹钟设定','重设大小','散步模式','运动休闲','休息模式','最上层显示','穿搭与帧预设','互动与换装','停靠到角落','隐藏']`；必需 5 项与 3 档缩放均通过；菜单 (775, 313, 272×399) 在视口内；贴右下角菜单仍在视口内。
- 关闭规则：点击外部、Esc、页面滚动均关闭（三条路径逐一实测）；菜单内滚动不误关；打开菜单暂停巡逻。
- 缩放子菜单实测 `['0.75','1','1.25']` 三档，无 1.5。
- 隐藏：FAB `display=none`、恢复入口出现、`hidden=1`；刷新后保持隐藏；点击恢复入口重新出现并清除持久化。
- 抽屉：fixed 浮层，1280 主内容 1024→1024、1920 主内容 1328→1328；单滚动容器（`.xiaoxi-panel__body`）；桌宠隐藏；关闭后恢复散步。

### 3.4 防遮挡与单滚动

| 视口 | 停靠栏 / 主内容让出 | 页尾实测 | 桌宠/阴影 |
| --- | --- | --- | --- |
| 1280×720 | 112px / `padding-bottom: 112px` | `contentBottom 608 ≤ dockTop 608`，核心内容重叠 0 | 停靠带内 `(1172, 616, 96×96, bottom 712)` |
| 1920×1080 | 112px / `padding-bottom: 112px` | `contentBottom 967.8 ≤ dockTop 968`，核心内容重叠 0 | `(1812, 976, 96×96, bottom 1072)` |
| 500×800（窄屏） | 默认无停靠栏/不占位；安全角 `(404, 692)`、`bottom=788=800-12` | — | 显式开散步后占 112px，翻面后 `(106, 696, bottom 792=800-8)` |

### 3.5 prefers-reduced-motion

实测 1440×900、`reducedMotion: reduce`：不自动散步、`body` 无 `assistant-patrol-on`、`padding-bottom: 0px`、无停靠栏；阴影 `animationName=none`；1.2s 位置保持 1344→1344；显式点击“散步模式”仅记录 `patrol=on` 偏好，仍 `state=idle`、不产生位移；睡眠 ZZZ/呼吸/哈欠动画同时关闭。

### 3.6 帧加载失败回退（`onerror` → 默认图）

| 场景 | 实测 |
| --- | --- |
| 行走帧（`r0c1..r0c4`）全部加载失败 | 回退默认 `idle`（`r0c0`）：`renderMode=fallback`、`data-frame=idle`、`img.src=r0c0.png`、`naturalWidth>0`，无破图 |
| 全部 64 帧加载失败 | `renderMode=text`，显示文字占位“小析”，无破图图标 |
| 休息套装 + 配饰开启 + 问候展示 | 页面 `badge/accessory/prop` 计数 0；桌宠仍为 `frames-64` 全身 PNG（非半身贴图） |

## 4. 截图索引

**总览**：`00-grounded-overview.png`（1280 实机 12 图）、`00-wide-edge-reduced.png`（宽屏/翻面/reduced-motion/状态 8 图）。

- 1280×720：`1280-hover-greeting-bubble.png`、`1280-context-menu.png`、`1280-size-submenu.png`、`1280-rest-zzz-bubble.png`、`1280-pat-bubble.png`、`1280-drag-settled.png`、`1280-click-greeting-bubble.png`、`1280-drawer-open.png`、`1280-page-end.png`、`1280-fallback-idle.png`、`1280-fallback-text.png`、`1280-rest-outfit-no-badge.png`、`1280-idle-pause-or-walk.png`、`1280-hidden-restore.png`。
- 1920×1080：`1920-walk-dock.png`、`1920-page-end.png`、`1920-menu-at-edge.png`、`1920-drawer-open.png`。
- 边界/动态偏好：`500-edge-flip.png`、`1440-reduced-motion.png`。

## 5. 复跑命令

```powershell
# 1) 前端单测 / 类型 / 构建
cd frontend
node node_modules/vitest/vitest.mjs run --maxWorkers=2     # 73 files / 606 tests
node node_modules/vue-tsc/bin/vue-tsc.js --noEmit          # exit 0
node node_modules/vite/bin/vite.js build --outDir ../.runtime/xiaoxi-pet-build --emptyOutDir

# 2) 真实浏览器验收（需 5173 前端 + 18080 后端已启动）
cd ..
node tests/e2e/xiaoxi_pet_grounded_verify.mjs              # 76/76
# 可按场景单跑：$env:E2E_ONLY='1280' | '1920' | 'flip' | 'reduce' | 'fallback'
```

## 6. 实现文件与决策说明

- **渲染**：`frontend/src/components/XiaoXiPet.vue`（64 帧逐帧 `<img>`、`object-fit: contain` + bottom、翻转层只作用于 facing、地面阴影脉动、睡眠三阶段被子/枕头/ZZZ/哈欠、失败回退链）；`frontend/src/config/xiaoxiFrames64.ts` / `xiaoxiFrames64Urls.ts`（64 帧语义、资源、循环、桥接）。
- **状态机**：`frontend/src/composables/useXiaoXiPet.ts`（translate3d 坐标、巡逻 4.2s/2.1s 节律、悬停/拖拽/菜单/抽屉暂停、拖拽重力、缩放、气泡冷却、睡眠 zzZ 间隔、点击问候、菜单/闹钟/置顶持久化）；`useMascotPet.ts`（底边轨道、转向暂停、睡眠计时）。
- **叠层/菜单**：`frontend/src/components/XiaoXiPetOverlay.vue`（无边框 FAB、固定钳制气泡、菜单与 3 档缩放、隐藏恢复、底部停靠带）。
- **去除叠层**：`frontend/src/components/XiaoXiMascot.vue`（保留半身四态头像与穿衣数据标记，但不再渲染圆徽标/配饰 SVG；`data-outfit/data-accessories` 仅作数据属性）；`XiaoXiWardrobe.vue` 的换装/配饰入口仍在“互动与换装”中保留偏好存储。
- **文案/存储**：`frontend/src/utils/assistantWardrobe.ts`（`MASCOT_CLICK_GREETINGS`、`MASCOT_SLEEP_BUBBLE_TEXT`、3 档菜单常量等）。
- **测试**：`XiaoXiPet.test.ts`（10）、`useXiaoXiPet.test.ts`（12，含巡逻自然停步、点击问候/zzZ 冷却）、`XiaoXiMascot.test.ts`（14，含无徽标/帽子叠层）、`xiaoxiFrames.test.ts`（6，3 档缩放）、`XiaoXiAssistant.test.ts`（64，translate3d 坐标改读 `data-pet-x/y`）等；新增 `tests/e2e/xiaoxi_pet_grounded_verify.mjs`。

**设计取舍 / 边界**：
- 保留 64 帧全身动作图而非退回旧的 12 帧半身图集：idle/walk/sleep/happy/thinking 六类语义完整覆盖且更细腻；行走保留 4 帧（walk_1..walk_4），满足“walk1/walk2 交替”的同时步态更自然；六类状态映射见 §2。
- 菜单保留原需求的闹钟/置顶/穿搭/换装/停靠等高级项，放在必需 5 项之外；若需严格 5 项可隐藏这些条目而不影响本轮验收。
- 单击问候 + 打开对话并存：保留既有“点小析开抽屉”高效入口，同时满足“click/pat 短问候气泡”；如需单击只问候，可去掉 `onClick` 中的 `options.onOpenMain?.()` 并仅由菜单/键盘打开。
- 1.5× 保留为历史存储兼容，菜单仅三档；1.25× 为最大档，减少 1.5× 超高造成的遮挡。
- 仅测 Edge headless（Chromium）与 1280/1920/500/1440 视口；未跑 Firefox/Safari、真机触屏、深色主题与人工逐像素目视；系统通知/真实 Electron/Tauri 置顶不在本任务范围（原有实现与 hook 保留，未改动）。
- 桌面宠物仍保留原 10 秒归边、自定义站位、闹钟、最上层 hook 等行为；其回归由既有 606 项单测覆盖；本轮新增 76 项浏览器验收覆盖新需求。未提交/推送。

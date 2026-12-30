# 小析桌宠交互升级（桌面宠物 Overlay）验收证据 · 2026-12-30

> **后续迭代**：2026-12-30 晚些时候已升级为全身落地桌宠（64 帧逐帧 PNG、无徽标/睡帽叠层、地面阴影脉动、自然停步、点击/zzZ 气泡、3 档缩放、休息模式）；本目录为上一轮“桌面悬浮层”历史证据，最新验收见 `docs/evidence/xiaoxi-pet-grounded-20261230/`。


> 采集：2026-12-30 15:53～15:54（Asia/Shanghai）。真实 `http://127.0.0.1:5173` 前端 + `http://127.0.0.1:18080` 后端，Edge headless，真实登录 `student_a`，桌面档（`xiaoxi.ui.skin.v1=cartoon`）。  
> 范围：仅前端 UI/偏好与动画，不改后端接口、DB、权限、评分规则；AI 抽屉仍为右侧浮层、不挤压主内容。  
> 设计/验收：[小析桌宠交互与桌面行为_需求与验收.md](../../小析桌宠交互与桌面行为_需求与验收.md)；脚本：[xiaoxi_pet_desktop_verify.mjs](../../../tests/e2e/xiaoxi_pet_desktop_verify.mjs)；原始数据：[result.json](result.json)。

## 1. 结果总览

- `node tests/e2e/xiaoxi_pet_desktop_verify.mjs`：**80 / 80 项检查通过，0 失败，0 pageerror/console error**；覆盖 **1280×720**、**1920×1080** 与 2 组资源缺失回退场景。
- 前端全量：**73 文件 / 597 项通过**；`vue-tsc --noEmit` exit 0；`vite build` exit 0（10.91s）。
- 截图：15 张实机 + 2 张拼图（[00-desktop-overview.png](00-desktop-overview.png)、[00-wide-and-fallback.png](00-wide-and-fallback.png)）。

## 2. 功能与实现对照

| 需求 | 实现与实测 |
| --- | --- |
| **无边框悬浮容器**：fixed、GPU `translate3d`、缩放持久化 | `.xiaoxi-fab` 固定定位，内联 `left/top` + `transform: translate3d(0,0,0) scale(s)`、`will-change: transform`；缩放档 0.75/1/1.25/1.5（`xiaoxi.pet.scale.v1`）。1280 实测 1.25×：96→120px、刷新保持；1920 实测 1.5×：144px 且在安全轨道内。 |
| **坐标/弹层钳制**：拖拽、窗口缩放、各类弹层不裁切 | 拖拽越界实测（左上/右下）始终保留在视口内；菜单在右下角自动钳制（1280：x=694..966、y=347..712；1920 贴角同验）；气泡固定层按桌宠侧边/上下自动选择并钳制；闹钟弹层在视口居中；窗口缩放由 `ResizeObserver + window.resize` 重算轨道/位置（单测覆盖）。 |
| **悬停/摸摸头 + 语音气泡**：happy/blush、短句、冷却、自动收起；完整对话仍在抽屉 | 悬停：happy 动作帧（`chat_greet`）+ 腮红叠层 + 短语气泡（如“嗨，我是小析～今天也要记得补水哦。”）+ tooltip“小析 · 运动装”+ 暂停巡逻；气泡 2.4s 自动收起、7s 冷却（实测冷却内不重弹，冷却后恢复）。摸摸头/双击：`wave_happy→heart_hands` 动作帧、`react→happy→idle`、2.6s 气泡、4s 冷却（冷却内仅表情不弹文案）；实测气泡在视口内（x=697.6, y=626, w=232）。完整问答/分析仍只在抽屉。 |
| **自定义右键菜单** | 图标+文案+状态/快捷键提示的紧凑菜单；实测 11 项：**主菜单**（打开 AI 抽屉，hint“打开对话 / AI 抽屉”）、**闹钟设定**、**重设大小**（0.75/1/1.25/1.5，当前项 ✓）、**散步模式**、运动休闲、拿出被子睡觉（休息模式）、切换穿搭、**最上层显示**、互动与换装、停靠到角落、隐藏。开菜单暂停巡逻（500ms 位移 0）；**点击外部、Esc、页面滚动**均关闭（三种路径逐一实测）；页面滚动时菜单内部滚动不误关。 |
| **闹钟设定** | 轻量弹层：5/15/30/60 分钟预设、指定时间（HH:mm）、提醒内容（≤40 字）、当前闹钟与倒计时、通知权限说明、“开启闹钟/取消闹钟/关闭”。持久化 `xiaoxi.pet.alarm.v1`；到点后清除持久化 + 页内气泡（`data-kind=alarm`）+ `xiaoxi:alarm` 事件 + 浏览器 `Notification`（已授权时；无权限/不支持自动降级页内气泡，不报错）。实测：预设 5 分钟写入、时间约 5 分钟后、再次打开显示当前/倒计时、取消清理、指定时间创建、注入到点闹钟后刷新 → 气泡出现且事件派发。 |
| **最上层显示** | 切换 `.xiaoxi-root--top`（`z-index: 36 → 2100`），持久化 `xiaoxi.pet.topTier.v1`；同时调用宿主置顶 hook：`window.__xiaoxiSetAlwaysOnTop(on)`，缺失时尝试 Tauri `getCurrentWindow().setAlwaysOnTop`，并广播 `xiaoxi:always-on-top` 事件。实测开启 → 2100 + hook 调用 + 持久化；刷新后保持并重新应用；关闭 → 36 + 清理存储 + hook(false)。 |
| **散步模式** | 宽屏（≥1280）默认进入底部 112px 安全停靠栏；关闭 → 移除停靠栏与底部占位、落回安全角、`patrol=off`；再开启 → 停靠栏/占位恢复、`walk1↔walk2` 交替、暂停/恢复正确；`prefers-reduced-motion` 强制不移动。 |
| **防遮挡 + 单滚动** | 1280：主内容 `padding-bottom:112px`、页尾 `contentBottom 608 ≤ dockTop 608`、核心元素重叠 0；1920：`padding-bottom:112px`、页尾 `contentBottom 967.8 ≤ dockTop 968`、重叠 0。抽屉 `position:fixed` 右侧浮层；打开前后 `.main` 宽度 **1024→1024**（1280）/ **1328→1328**（1920）零挤压；抽屉内滚动容器数 ≤1；桌宠在抽屉打开时隐藏、关闭后恢复。 |
| **拖拽与重力落回** | 拖拽期间临时移开以查看被挡住的分数/表格，坐标严格钳制在视口内；松手后按参考行为重力回到底部安全停靠栏（巡逻/自由均落回，带 `fall_air` 过渡与落点持久化；1280 落点 (1148,592)、右下距边 12/8；1920 同样；刷新保留落点）。侧边箭头（10s 空闲归边）仍可上下拖动并保持自定义 home 站位。 |
| **资源安全** | 12 帧全身雪碧图（`xiaoxi-pet-sheet.png`，3×4，`background-size:300% 400%`，当前版本 `v=20261230-align1`）；`onerror` 链：当前帧/图集 → idle 预切片 → 文字“小析”（**永不出现破图**）。实测：图集缺失 → idle 预切片（`data-render-mode=slice`，无破图）；图集+idle 切片同时缺失 → 文字占位（`data-render-mode=text`）；2 个场景均 0 破图。内部 64 帧语义状态机经 `toXiaoXiSpriteFrame` 映射到 12 帧出口（idle/walk1/walk2/run/chat_greet/ask_doubt/analyze/point_tip/hydrate/happy/exhausted/sleep），状态覆盖 idle、walk、happy、thinking（`lens_scan/think_q`，单测覆盖）、sleep 等。 |

## 3. 关键实测值（1280×720 / 1920×1080）

| 场景 | 实测 |
| --- | --- |
| 1280 初始 | 停靠栏 112、`main padding-bottom:112px`、桌宠 (1172,616,96×96)、`data-frame=idle`、`renderMode=sprite`、`translate3d(0,0,0) scale(1)` |
| 1280 散步 | 关闭问候后 `walk`、walk1/walk2 交替、x 在 [268,1172]、y=616 |
| 1280 悬停 | `data-pet-sprite=happy`、frame `chat_greet`、腮红可见、气泡 (854.1,638,232×55.2) 在视口内、tooltip opacity 1、暂停；2.4s 自动收起；7s 冷却内不重弹 |
| 1280 菜单 | 11 项（含全部必需项 + 中文项名）；开菜单暂停；outside/Esc/scroll 均关闭 |
| 1280 抽屉 | fixed、主内容 1024→1024、单滚动容器、桌宠隐藏；关闭后恢复 walk |
| 1280 缩放 | 1.25× → 120px、`scale(1.25)`、`xiaoxi.pet.scale.v1=1.25`、刷新保持；1.5× 在 1920 验证为 144px |
| 1280 最上层 | z-index 36→2100、`__xiaoxiSetAlwaysOnTop(true)` 被调用、事件派发、刷新保持 |
| 1280 拖拽 | 拖 TL/BR 期间钳制在视口内；松手落回底部安全停靠带 (1148,592,120×120)，right=1268、bottom=712；位置持久化；刷新保持；贴边菜单/气泡不裁切 |
| 1280 闹钟 | 5 分钟预设落库、倒计时/当前闹钟显示、取消清理、指定时间创建、到点页内气泡 + 事件 + 清除存储 |
| 1280 摸摸头 | 双击收回抽屉、frame `chat_greet`、腮红、气泡 kind=pat 位于视口内；2.6s 收起；4s 冷却内不弹文案；冷却后恢复 |
| 1920 | 停靠栏 112、桌宠 y=976、轨道左界=main.x+12=268、右界=1908；页尾 967.8≤968 且重叠 0；1.5× 144px；拖拽落回底部安全停靠带；菜单/气泡/闹钟不裁切；抽屉 1328→1328、单滚动 |
| 资源回退 | 图集缺失→idle 预切片无破图；图集+idle 切片缺失→文字占位无破图 |

## 4. 截图清单

- 总览：[00-desktop-overview.png](00-desktop-overview.png)（9 图）、[00-wide-and-fallback.png](00-wide-and-fallback.png)（6 图）。
- 1280：`1280-hover-happy-bubble.png`、`1280-context-menu.png`、`1280-size-submenu.png`、`1280-alarm-dialog.png`、`1280-alarm-fired.png`、`1280-pat-happy-bubble.png`、`1280-drawer-open.png`、`1280-page-end.png`、`1280-drag-clamped.png`、`1280-sprite-fallback-slice.png`、`1280-sprite-fallback-text.png`。
- 1920：`1920-walk-dock.png`、`1920-page-end.png`、`1920-menu-at-edge.png`、`1920-drawer-open.png`。

## 5. 验证命令

```powershell
# 前端类型检查 / 构建
cd frontend
node node_modules/vue-tsc/bin/vue-tsc.js --noEmit
node node_modules/vite/bin/vite.js build --outDir ../.runtime/xiaoxi-pet-build --emptyOutDir

# 全量单测（73 文件 / 597 项）
node node_modules/vitest/vitest.mjs run --maxWorkers=2

# 真实浏览器验收（80 项，1280×720 + 1920×1080 + 资源回退）
cd ..
node tests/e2e/xiaoxi_pet_desktop_verify.mjs
```

## 6. 边界与说明

- 仅 Edge headless（Chromium）1280×720 / 1920×1080；未做 Firefox/Safari、真机触屏长按、深色主题 E2E 与人工逐像素目视（截图可人工复核）。
- 浏览器系统通知：headless 未授予 `Notification` 权限，实际走页内气泡替代路径；授权后的系统通知由 `pushSystemNotification` 负责，权限/能力缺失时静默降级。
- 拖拽“允许移开查看被挡内容”与参考行为折中：拖拽期间可自由移开（严格钳制），松手后重力回到底部安全停靠栏，避免长时间把桌宠停在分数/表格上；自定义 home 站位在开关抽屉/归边箭头时保持（见 `xiaoxi-position-keep-20261230`）。
- 1.5× 时角色高 144px，底部与 112px 停靠带对齐（顶部高出 32px），主内容仍让出 112px；菜单/气泡/闹钟始终钳制在视口内。
- 悬停/摸摸头的 happy 动作帧在 12 帧出口映射为 `chat_greet`（挥手招呼）+ 外层腮红；“摸摸头后 happy 动作帧”检查在 900ms 后进入 `happy` 帧（由 react/happy 状态映射）。
- 并行会话在共享工作区同时完成了 12 帧雪碧图/64 帧内部状态机、10 秒归边、自定义站位、散步帧对齐与 64 帧动作资源预加载；本证据为合并后最终状态在 15:53～15:54 的实测。相关证据：`xiaoxi-pet-sprite-20261230`、`xiaoxi-pet-walk-align-20261230`、`xiaoxi-pet-sleep-walk-20261230`、`xiaoxi-position-keep-20261230`、`xiaoxi-idle-10s-20261230`。
- 未执行 `git commit/push`；所有改动仍在工作区。

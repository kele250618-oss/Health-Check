# 小析桌宠：安全停靠栏散步 + 换装 + 摸摸头（2026-12-30）

> 采集时间：2026-12-30 13:28～13:38（Asia/Shanghai）  
> 范围：仅 Web 前端（`frontend/`）。未改后端接口、评分规则、权限、数据库；未改 `desktop/`（Tauri 悬浮球与通知）。  
> 实测：真实 `http://127.0.0.1:5173` 前端 + `http://127.0.0.1:18080` 后端，Edge headless，真实登录 `student_a`；1440×900 / 1920×1080 / 390×844 / 500×800（边界反向）与 1440×900 `prefers-reduced-motion`。  
> 设计/验收文档：[小析桌宠散步与换装_需求与验收.md](../../小析桌宠散步与换装_需求与验收.md)；脚本：[xiaoxi_pet_wardrobe_verify.mjs](../../../tests/e2e/xiaoxi_pet_wardrobe_verify.mjs)；原始数据：[result.json](result.json)。

## 1. 实现摘要

| 文件 | 说明 |
| --- | --- |
| `frontend/src/utils/assistantWardrobe.ts` | 状态/套装/配饰/巡逻常量与类型、localStorage 读写（`xiaoxi.pet.outfit.v1` / `accessories.v1` / `patrol.v1` / `hidden.v1`）、四套预设（运动装/训练装/复习装/休息装）、`isAssistantPatrolEnabled`（减少动态效果优先、宽屏≥1280 自动开、窄屏默认关、显式偏好覆盖）、立绘解析与默认套装回退、`resolvePetMascotState` |
| `frontend/src/composables/useMascotPet.ts` | 桌宠状态机 `idle/walk/thinking/happy/sleep/react`；rAF 约束巡逻（轨道 `[main.left+12, width-96-12]`，y=`height-96-8`，64px/s，到边反向）；`paused` 注入（抽屉/拖动/悬停/弹层/归边/页面隐藏）；`prefers-reduced-motion` 监听；摸头 `react(900ms)→happy(1.5s)` 与 4s 冷却/2.6s 气泡；120s 空闲睡眠；换装/配饰/散步/隐藏持久化；`dispose()` 清理 rAF/定时器/监听 |
| `frontend/src/components/XiaoXiWardrobe.vue` | 嵌入右键互动弹层的紧凑控件：4 套换装卡片、配饰开关、桌面散步开关（按宽屏/窄屏/显式/减少动态效果显示不同说明）、停靠到角落、隐藏小析 |
| `frontend/src/components/XiaoXiMascot.vue` | 新增 `outfit`/`accessories` 属性；SVG 配饰（头带/眼镜/睡帽/月亮/哨子/哑铃/记录板）与套装徽标叠加（`data-outfit`、`data-accessories`）；失败链：套装专属图 → 默认套装同状态图 → `idle` → 文字“小析” |
| `frontend/src/components/XiaoXiAssistant.vue` | 底部安全停靠栏 `.xiaoxi-pet-dock` 与 `body.assistant-patrol-on`；散步定位/拖动吸附/抽屉暂停与恢复；悬停 tooltip（`小析 · <套装>`）与暂停；双击摸摸头（320ms 命中区 + 第二击收回刚打开抽屉 + 冷却气泡）；隐藏/恢复胶囊；停靠；右键弹层集成；显式散步抑制自动归边 |
| `frontend/src/layouts/AppLayout.vue` | `body.assistant-patrol-on .main { padding-bottom: 112px }`；不改主内容宽度/不挤压卡片与表格 |
| 测试 | 新增 `assistantWardrobe.test.ts`(7)、`useMascotPet.test.ts`(11)、`XiaoXiWardrobe.test.ts`(4)；扩展 `XiaoXiMascot.test.ts`(+2，共 12)、`XiaoXiAssistant.test.ts`(+4，共 62) |

## 2. 实跑验收结果（全部通过）

| 场景 | 关键断言（实测值） |
| --- | --- |
| 1440×900 默认散步 | `body.assistant-patrol-on`；`.main` 底部 `padding-bottom:112px`；停靠栏 112px（y=788）；桌宠 96×96，y=796 完全在栏内；6 次采样 x 1241→1126 持续左移且始终在 `[268,1332]`；`data-pet-state=walk`、`data-direction=left` |
| 悬停 | `::after` 内容 `小析 · 运动装`，opacity `0→1`；桌宠暂停在 x=1102.2 不动，状态 `idle`；移开后继续左移 |
| 打开 AI 抽屉 | 桌宠 `display:none`、状态 `idle`、停靠栏保留；关闭后回到停靠栏（x 1073→1025，y=796）并继续散步 |
| 右键换装/配饰/持久化 | 4 套预设；切训练装后 FAB/立绘 `data-outfit=training`、localStorage=`training`、徽标“训”、头带+哑铃；关配饰 `data-accessories=off` 且持久化；刷新后仍为训练装 + 配饰开启 |
| 停靠/隐藏/恢复 | 停靠后 `patrol=off`、`padding-bottom:0`、桌宠 (1344,792) 右下安全角；隐藏后 FAB `display:none`、恢复胶囊 74×36、`hidden=1`；点击恢复后 FAB 可见、`hidden` 清除 |
| 1920×1080 | 停靠栏 112px、桌宠 y=976 在栏内（栏顶 968）；滚到页尾 `.content` 底边 967.8 ≤ 968，页尾与核心元素交叠数 **0** |
| 390×844 小屏 | 默认无停靠栏/无底部留白；FAB 84×84 贴右下（right=390、bottom=832＝844−12）；无横向溢出；右键弹层完整在视口内；换复习装持久化；显式开启散步后出现 112px 停靠栏（y=752 ≥ 732）、`padding-bottom:112px`、无横向溢出 |
| 500×800 边界反向 | 显式散步从 (350.3,696) 左移；39 次采样内到达左边界 x=24.8 时 `data-direction` 由 `left→right`，700ms 后 x=70.8 继续右移；全程 `x∈[12,392]`、y=696 在栏内（栏顶 688） |
| 双击摸摸头 + 冷却 | 单击开抽屉；320ms 内第二击命中桌宠：抽屉收回、状态 `react`、气泡“嘿嘿，摸摸头～…”出现在停靠带内（x=1005.6,y=820,w=232,h=55.2，y∈[788,900]）；2.6s 气泡自动收起；4s 冷却内再双击仅 `react` 不弹气泡；冷却后再次弹出 |
| reduced-motion（1440） | 无 `assistant-patrol-on`/停靠栏/`padding-bottom`；桌宠在右下安全角 (1344,792) 且 1.2s 内位置不变、状态 `idle`、无走路动画类；弹层说明“已遵循系统‘减少动态效果’，不移动”；显式开启后偏好保存为 `on` 但仍不移动，并提示“已开启桌面散步偏好；系统‘减少动态效果’开启期间不会移动” |

**自动化结果**
- `vitest run`（前端全量）：**69 文件 / 566 项通过**，exit 0（63.46s）。
- 定向：`XiaoXiAssistant` 62 + `XiaoXiMascot` 12 + `XiaoXiWardrobe` 4 + `useMascotPet` 11 + `assistantWardrobe` 7 + `assistant`/`assistantPosition` 等 = 121 项通过。
- `vue-tsc --noEmit` exit 0；`vite build --outDir ../.runtime/xiaoxi-pet-build --emptyOutDir` exit 0（10.76s）。
- `node tests/e2e/xiaoxi_pet_wardrobe_verify.mjs` exit 0；6 场景 **50/50 项检查通过**，0 pageerror，0 相关 console error。

## 3. 截图

- 桌面 9 图总览：[00-desktop-overview.png](00-desktop-overview.png)；小屏/边界 4 图总览：[00-mobile-and-edge.png](00-mobile-and-edge.png)。
- 1440：`1440-walk-dock.png`、`1440-score-area-with-dock.png`、`1440-drawer-open.png`、`1440-wardrobe-popover.png`、`1440-outfit-training.png`、`1440-pat-bubble.png`、`1440-docked-corner.png`、`1440-hidden-restore-chip.png`、`1440-reduced-motion.png`、`1440-reduced-motion-after-toggle.png`。
- 1920：`1920-walk-dock.png`、`1920-page-end-dock.png`。
- 390/500：`390-safe-corner.png`、`390-wardrobe-popover.png`、`390-patrol-dock.png`、`500-flip-at-edge.png`。

## 4. 边界与说明

- 仅 Edge headless（Chromium）4 视口 + 减少动态效果；未做 Firefox/Safari、真机触屏双击/长按、深色主题 E2E 与人工逐像素目视（当前环境模型不能读图，截图可人工打开复核）。
- 双击摸摸头采用「首次点击立即开抽屉 + 320ms 内命中区第二击判为摸摸头并收回抽屉」；如要“双击完全不打开抽屉”，需引入单击延迟并调整既有点击测试。
- 未改后端/接口/数据库/评分；`desktop/` Tauri 未改。并行会话已将包含本功能中间快照的文件提交到 `eb0d3a5`；本目录证据来自其后工作区的收尾版本（含停止栏 CSS、调试清理与测试补充）。
- 未执行 `git commit/push`（本次收尾改动仍在工作区）。

## 5. Lead 补充验收：1280×720 / 1920×1080（2026-12-30 13:45～13:47）

原 E2E 覆盖 1440 / 1920 / 390 / 500 与 reduced-motion，未单独覆盖 **1280×720**（恰好是默认开启散步的断点）。lead 在稳定源码窗口（13:37 收尾后）独立复验两个视口，脚本 [lead-1280-1920/lead-pet-1280-check.cjs](lead-1280-1920/lead-pet-1280-check.cjs)、结果 [lead-1280-1920/result.json](lead-1280-1920/result.json)：

| 断言（每视口 17 项，两视口均通过） | 1280×720 | 1920×1080 |
| --- | --- | --- |
| 停靠栏预留 | `padding-bottom:112px`、dock 高 112 | 同左 |
| 桌宠在停靠带内可见 | 96×96，`y=616`，dock 顶 608 | 96×96，`y=976`，dock 顶 968 |
| 默认巡逻 | `data-pet-state=walk`，6 次采样持续移动且在 `[main.left+12, width-96-12]` 内、y 固定 | 同左 |
| 页尾不遮挡 | 滚到底后 `.content` 底边 ≤ dock 顶 | 同左 |
| 抽屉 `position:fixed` 且不挤压 | 打开前后 `.main` / `.content` 宽度与 left 完全一致；面板完整在视口内；桌宠 `display:none` | 同左 |
| 关闭恢复散步 | 关闭后桌宠 `display:flex`、`state=walk`、仍在停靠带内；相对悬停暂停时 x 位移 ≤80px（实际约 30–50px） | 同左 |
| 换装与持久化 | 右键弹层选训练装 → FAB/立绘 `data-outfit=training`、`localStorage=xiaoxi.pet.outfit.v1=training`；刷新后仍为训练装且桌宠可见 | 同左 |
| 横向溢出 / 页面错误 | 0 / 0 | 0 / 0 |

说明：自动化点击移动中的桌宠时需先悬停暂停（真实用户鼠标移到桌宠即触发 hover 暂停），否则 Playwright 等待元素稳定期间桌宠会继续走动甚至触发 30 秒归边；上述脚本已按真实交互先悬停再点击。截图：`lead-1280-1920/1280x720-{walk,page-end,drawer-open,outfit-training,reloaded}.png` 与 `1920x1080-*`。

**Lead 全量复核（同窗口）**：`npm run typecheck` 0；`npm test -- --run` **69 文件 / 566 项通过**；`npm run build` 0（11.77s）；原 E2E 6 场景 50/50 通过（`_work/xiaoxi-pet-verify.log`、`result.json`）；源码无 `[DEBUG]` / `console.log` 残留；`frontend/src`、`frontend/public` 中 `halo / 贴纸 / 白边 / mascot-umbrella / sticker` 旧静态白边贴纸引用为 0（13:12 已去除四态 PNG 白边，当前 4 张 PNG 为清理后版本）。

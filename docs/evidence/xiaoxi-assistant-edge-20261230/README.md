# 智能助手收回侧边栏（右侧边缘标签）修复验收（2026-12-30）

> 反馈：「智能助手收回的侧边栏还是有问题」。本轮在真实浏览器复现并修复了桌宠空闲/面板静置收回为右侧边缘标签后的 4 类问题；验证 1280×720 / 1920×1080 / 390×844 / reduced-motion。
> 采集：2026-12-30 18:57～18:58（Asia/Shanghai），Edge headless + 真实登录 `student_b`，前端 5173 + 后端 18080。证据：`result.json`（34 项）、11 张实机截图、`00-edge-overview.png` 总览。

## 1. 复现到的问题（修复前实测）

收回侧边栏后（10s 空闲/面板静置自动收回）DOM/计算样式显示：

| # | 现象 | 修复前实测 |
| --- | --- | --- |
| 1 | **底部停靠栏/空白条未释放**：已收成小箭头，但页面底部仍保留 112px 巡逻安全停靠栏、轨道线，主内容仍 `padding-bottom:112px` | `body: assistant-patrol-on`、`.xiaoxi-pet-dock` 存在（y=608,h=112）、`.main` padding-bottom 112px |
| 2 | **箭头悬浮在旧停靠栏顶部**：位置沿用桌宠 top，离底 48px，既不在底部安全线也不与桌宠脚底对齐 | 1280 下 rect `(1250,616,30×56)`，bottom=672，gapBottom=48 |
| 3 | **悬停收回箭头弹出桌宠气泡**：hover 时出现大号 `嗨，我是小析～今天也要记得补水哦。`（232×55）并进入 `--hovering`，与收起态工具提示重复；点击展开后气泡还可能残留进抽屉（FAB 隐藏后不触发 mouseleave） | hover 时 `.xiaoxi-pet-bubble` 出现（x=942,y=618）；点击后 panel 打开时 bubble 仍为 true |
| 4 | 箭头观感偏弱、缺少收起态 tooltip：`opacity:.7` + `primary-soft` 背景贴右缘，几乎只剩细箭；原 tooltip `left:50%` 会向右越出视口且被 `display:none` 禁用 | 背景 `rgb(233,241,239)`、opacity 0.7；edge `::after` display:none |

## 2. 修复内容

**文件**
- `frontend/src/composables/useXiaoXiPet.ts`
- `frontend/src/components/XiaoXiAssistant.vue`
- `frontend/src/components/XiaoXiPetOverlay.vue`
- 测试：`frontend/src/components/__tests__/XiaoXiAssistant.test.ts`（更新归边位置断言 + 新增巡逻归边用例）、`frontend/src/pet/__tests__/renderMath.test.ts`（同步 idle 单帧循环配置）
- 新增 E2E：`tests/e2e/xiaoxi_assistant_edge_verify.mjs`

**行为修改**
1. **释放停靠栏/占位**：`assistant-patrol-on` 与 `.xiaoxi-pet-dock` 仅在 `patrolMode && !hidden && !edgeTab` 时生效；收回/隐藏后移除 body class、隐藏停靠栏并让 `.main` 的 112px 底部让位归零（`XiaoXiAssistant.vue` watch 增加 `pet.edgeTab`；`XiaoXiPetOverlay.vue` dock `v-if` 增加 `!pet.edgeTab`）。
2. **贴底对齐**：`collapseToEdge()` 改为：
   - 巡逻中：`edgeY = viewport.height - 56 - 8`（1280 → 656/bottom 712；1920 → 1016/bottom 1072）；
   - 自由站位/窄屏：`edgeY = homePosition.y + size.height - 56`（与桌宠脚底对齐；390×844 → bottom 832=844-12）；
   - 仍保留箭头上下拖动后的 `lastEdgeY` 记忆，不改写本体站位；`clampPositionToViewport`/`setScale` 对边缘标签改用 `30×56` 尺寸钳制，允许贴到底部安全线。
3. **悬停/气泡隔离**：
   - `onHoverStart/onFocus/onHoverEnd/onBlur`：`edgeTab` 时直接返回，不进入 hover 态、不弹 hover 气泡、不触发悬停打断；
   - `say()` 在 `edgeTab` 时统一丢弃任何业务/提醒/悬停气泡（不会把气泡贴在侧边箭头上）；
   - `collapseToEdge()` 清理 hover 残留（`hovering/clearHoverLeaveTimer/hoverPatrolHold`），并解除可能遗留的 hover 打断；
   - 点击箭头展开时清理 hover 态、hover 气泡与停顿计时，再 `restoreHomeStaging()`，避免气泡/悬停动画带进抽屉。
4. **标签观感与 tooltip**：
   - 收起标签改为实心卡片（`--color-bg-surface` + 主色边框 + 右侧投影、opacity 0.94），左侧加细握把，箭头 19px；hover/focus 时主色浅底 + opacity 1；
   - 启用收起态 tooltip：文案 `展开小析`，定位到标签左侧垂直居中（`right: calc(100% + 8px)`、`translate(0,50%)`），不再被右缘裁切；菜单/问候打开时仍隐藏。

## 3. 验证结果

| 验证 | 结果 |
| --- | --- |
| 新增边缘专项 E2E | `node tests/e2e/xiaoxi_assistant_edge_verify.mjs`：**34 / 34 通过，0 错误**（`result.json`） |
| 前端单测 | **85 文件 / 718 项通过**（`XiaoXiAssistant.test.ts` 65 项，含新增「巡逻中空闲归边：释放底部停靠栏并贴底，悬停不再弹气泡；点击箭头展开后恢复巡逻停靠」；`useXiaoXiPet.test.ts` 16 项含归边气泡隔离） |
| 类型检查 | `vue-tsc --noEmit` exit 0 |
| 回归（本轮重跑） | 桌宠拟真动画 E2E `xiaoxi_pet_living_verify.mjs` **62/62 通过**（说明停靠栏/归边改动未破坏睡眠/拖拽/跌落/同步链路）；`vite build` exit 0（12.70s） |

**E2E 实测关键值**
- 1280：收回前 `patrol-on`、dock 112、pad 112、Canvas 绘制；收回后 `body` 无 patrol-on、dock=null、pad 0px、Canvas 像素 0；标签 `(1250,656,30×56)`、right=1280、bottom=712、gap=8；背景为不透明卡片、opacity≈0.94。
- 悬停：`bubble=null`、`hovering=false`；tooltip `content="展开小析"`、`display=block`、`opacity=1`、位于标签左侧（right≈37px）；标签背景高亮为 `--color-primary-soft`。
- 点击标签：抽屉打开、FAB `display:none`、无气泡；关闭后恢复巡逻（非箭头）、dock 112、pad 112、Canvas 像素>0、bottom=712。
- 面板静置 10s：抽屉关闭 + 标签贴底 + 停靠栏/占位释放 + 无气泡。
- 标签上下拖动：向上 120px 后保持贴右/收回态/不误开面板/不恢复停靠栏；拖动后单击仍可展开抽屉，Esc 正常返回。
- 1920：标签 bottom=1072（gap=8），无停靠栏/占位；悬停/点击/关闭恢复与 1280 一致。
- 390×844：默认不巡逻，标签 bottom=832（gap=12）、right=390，无气泡/无占位；点击打开、Esc 恢复右下角桌宠。
- reduced-motion：不巡逻/无停靠栏；空闲仍收回贴底（bottom=888=900-12），悬停无气泡、tooltip 可用，点击可展开、关闭恢复。
- 全程 `pageerror`/关键 console error = 0。
- 注：最终态同时包含并行会话的行走控制器（`walkController`）改动；本修复在合并后状态复跑通过（85 文件/718 项单测、edge 34/34、living 62/62、build exit 0）。

## 4. 截图

- `00-edge-overview.png`（总览）
- 1280：`1280-01-edge-idle.png`、`1280-02-edge-hover.png`、`1280-03-edge-click-panel.png`、`1280-04-edge-close-returned.png`、`1280-05-panel-idle-collapsed.png`
- 1920：`1920-01-edge-idle.png`、`1920-02-edge-hover.png`、`1920-03-edge-panel.png`、`1920-04-edge-returned.png`
- 窄屏/动态偏好：`390-01-edge-idle.png`、`1440-01-reduced-edge.png`

## 5. 复跑

```powershell
node tests/e2e/xiaoxi_assistant_edge_verify.mjs              # 34/34（默认全部场景）
# 单场景：$env:E2E_ONLY='1280' | '1920' | '390' | 'reduce'
cd frontend
node node_modules/vitest/vitest.mjs run src/components/__tests__/XiaoXiAssistant.test.ts   # 65 项
node node_modules/vitest/vitest.mjs run --maxWorkers=2                                      # 84 文件 / 709 项
node node_modules/vue-tsc/bin/vue-tsc.js --noEmit
```

## 6. 手工验收

1. 打开 `http://127.0.0.1:5173`（宽屏默认巡逻），静置 10 秒：桌宠收为右下侧边标签，**底部 112px 停靠栏与页面底空白同时消失**，标签贴底。
2. 鼠标移到标签上：仅标签高亮 + 左侧“展开小析”黑色 tooltip；**不再弹“嗨，我是小析…”气泡**。
3. 点击标签：抽屉打开；关闭后桌宠回到巡逻并恢复底部停靠栏。
4. 抽屉内不操作静置 10 秒：抽屉自动关闭并收为贴底标签（无停靠栏）。
5. 上下拖动标签：改变高度、不改写桌宠原站位；拖动后单击仍能打开抽屉。
6. 窄屏（390）与系统“减少动态效果”：标签贴右下安全线、无气泡；点击展开/关闭正常。
